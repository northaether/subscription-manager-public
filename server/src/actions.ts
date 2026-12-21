import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, eq, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { resolveServiceIcon } from "./icon";
import * as schema from "./schema";

const categoryShape = z.object({
  id: z.number(),
  name: z.string(),
  color: z.string(),
  isFallback: z.boolean(),
  subscriptionCount: z.number(),
});

const paymentRouteShape = z.object({
  id: z.number(),
  name: z.string(),
  kind: z.enum(["credit_card", "apple", "other"]),
  subscriptionCount: z.number(),
});

const subscriptionShape = z.object({
  id: z.number(),
  name: z.string(),
  categoryId: z.number(),
  category: z.string(),
  categoryColor: z.string(),
  cycle: z.enum(["monthly", "yearly"]),
  amount: z.number(),
  renewalDate: z.string().nullable(),
  status: z.enum(["active", "paused"]),
  autoRenew: z.boolean(),
  memo: z.string(),
  paymentRouteId: z.number().nullable(),
  paymentRoute: z.string().nullable(),
  paymentRouteKind: z.enum(["credit_card", "apple", "other"]).nullable(),
  contractUrl: z.string().nullable(),
  iconUrl: z.string().nullable(),
  iconBlobKey: z.string().nullable(),
  iconDomain: z.string().nullable(),
});

const fieldsShape = {
  name: z.string().trim().min(1, "サービス名を入力してください").max(80),
  categoryId: z.number().int().positive(),
  cycle: z.enum(["monthly", "yearly"]),
  amount: z.number().int().min(0).max(100_000_000),
  renewalDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "更新日は日付で入力してください")
    .nullable(),
  status: z.enum(["active", "paused"]),
  autoRenew: z.boolean().optional(),
  memo: z.string().trim().max(300),
  paymentRouteId: z.number().int().positive().nullable().optional(),
  contractUrl: z
    .string()
    .trim()
    .max(500)
    .refine((value) => {
      try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
      } catch {
        return false;
      }
    }, "契約画面URLは https:// から始まるURLで入力してください")
    .nullable()
    .optional(),
  iconBlobKey: z.string().max(200).nullable().optional(),
  iconDomain: z.string().max(200).nullable().optional(),
};

type Fields = z.infer<z.ZodObject<typeof fieldsShape>>;

const categoryFieldsShape = {
  name: z
    .string()
    .trim()
    .min(1, "分類名を入力してください")
    .max(30, "分類名は30文字までです"),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "色は #rrggbb 形式で指定してください"),
};

const paymentRouteFieldsShape = {
  name: z
    .string()
    .trim()
    .min(1, "支払い経路名を入力してください")
    .max(60, "支払い経路名は60文字までです"),
  kind: z.enum(["credit_card", "apple", "other"]),
};

async function requirePaymentRoute(ctx: Ctx, paymentRouteId: number | null) {
  if (paymentRouteId === null) return null;
  const [route] = await ctx
    .db<typeof schema>()
    .select()
    .from(schema.paymentRoutes)
    .where(eq(schema.paymentRoutes.id, paymentRouteId));
  if (!route) {
    throw new Error("選んだ支払い経路が見つかりませんでした。選び直してください。");
  }
  return route;
}

async function assertPaymentRouteNameFree(
  ctx: Ctx,
  name: string,
  exceptId?: number,
) {
  const rows = await ctx
    .db<typeof schema>()
    .select({ id: schema.paymentRoutes.id })
    .from(schema.paymentRoutes)
    .where(eq(schema.paymentRoutes.name, name));
  if (rows.some((row) => row.id !== exceptId)) {
    throw new Error(`「${name}」という支払い経路は既にあります。別の名前を入力してください。`);
  }
}

async function requireCategory(ctx: Ctx, categoryId: number) {
  const [category] = await ctx
    .db<typeof schema>()
    .select()
    .from(schema.categories)
    .where(eq(schema.categories.id, categoryId));
  if (!category) {
    throw new Error("選んだ分類が見つかりませんでした。分類を選び直してください。");
  }
  return category;
}

async function assertCategoryNameFree(
  ctx: Ctx,
  name: string,
  exceptId?: number,
) {
  const rows = await ctx
    .db<typeof schema>()
    .select({ id: schema.categories.id })
    .from(schema.categories)
    .where(eq(schema.categories.name, name));
  if (rows.some((row) => row.id !== exceptId)) {
    throw new Error(`「${name}」という分類は既にあります。別の名前を入力してください。`);
  }
}

async function resolveIconFields(
  ctx: Ctx,
  fields: Fields,
  existing?: { name: string; iconBlobKey: string | null; iconDomain: string | null },
): Promise<{ iconBlobKey: string | null; iconDomain: string | null }> {
  if (fields.iconBlobKey !== undefined) {
    const key =
      fields.iconBlobKey && fields.iconBlobKey.startsWith("icons/")
        ? fields.iconBlobKey
        : null;
    return { iconBlobKey: key, iconDomain: key ? (fields.iconDomain ?? null) : null };
  }
  if (existing && existing.name === fields.name && existing.iconBlobKey) {
    return { iconBlobKey: existing.iconBlobKey, iconDomain: existing.iconDomain };
  }
  const icon = await resolveServiceIcon(ctx, fields.name);
  return {
    iconBlobKey: icon?.blobKey ?? null,
    iconDomain: icon?.domain ?? null,
  };
}

export const Actions = {
  listCategories: defineAction({
    description:
      "分類をすべて返す（名前・色・所属サービス数付き）。isFallback の分類は削除できない受け皿で、分類削除時の移動先になる。",
    request: z.object({}),
    response: z.object({ categories: z.array(categoryShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const [categoryRows, subscriptionRows] = await Promise.all([
        db
          .select()
          .from(schema.categories)
          .orderBy(asc(schema.categories.sortOrder), asc(schema.categories.id)),
        db
          .select({ categoryId: schema.subscriptions.categoryId })
          .from(schema.subscriptions),
      ]);
      const counts = new Map<number, number>();
      for (const row of subscriptionRows) {
        counts.set(row.categoryId, (counts.get(row.categoryId) ?? 0) + 1);
      }
      return {
        categories: categoryRows.map((row) => ({
          id: row.id,
          name: row.name,
          color: row.color,
          isFallback: row.isFallback,
          subscriptionCount: counts.get(row.id) ?? 0,
        })),
      };
    },
  }),

  addCategory: defineAction({
    description: "分類を1つ追加する。color は #rrggbb 形式。",
    request: z.object(categoryFieldsShape),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      await assertCategoryNameFree(ctx, args.name);
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select({ sortOrder: schema.categories.sortOrder })
        .from(schema.categories);
      const sortOrder =
        existing.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1;
      const [inserted] = await db
        .insert(schema.categories)
        .values({ name: args.name, color: args.color.toLowerCase(), sortOrder })
        .returning({ id: schema.categories.id });
      if (!inserted) throw new Error("分類の追加に失敗しました。もう一度お試しください。");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  updateCategory: defineAction({
    description:
      "分類の名前と色を変更する。所属サービスすべてに反映される。color は #rrggbb 形式。",
    request: z.object({
      id: z.number().int().positive(),
      ...categoryFieldsShape,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await requireCategory(ctx, args.id);
      await assertCategoryNameFree(ctx, args.name, args.id);
      await ctx
        .db<typeof schema>()
        .update(schema.categories)
        .set({
          name: args.name,
          color: args.color.toLowerCase(),
          updatedAt: new Date(),
        })
        .where(eq(schema.categories.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteCategory: defineAction({
    description:
      "分類を削除する。所属サービスは受け皿分類（初期値では「その他」）へ移す。受け皿分類自体は削除できない。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({
      ok: z.boolean(),
      movedCount: z.number(),
      fallbackName: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const category = await requireCategory(ctx, args.id);
      const [fallback] = await db
        .select()
        .from(schema.categories)
        .where(eq(schema.categories.isFallback, true));
      if (!fallback) {
        throw new Error("移動先の分類が見つかりませんでした。削除を中止しました。");
      }
      if (category.isFallback || category.id === fallback.id) {
        throw new Error(
          `「${category.name}」は分類を削除したときの移動先なので、削除できません。名前や色は変更できます。`,
        );
      }
      const members = await db
        .select({ id: schema.subscriptions.id })
        .from(schema.subscriptions)
        .where(eq(schema.subscriptions.categoryId, args.id));
      await db.batch([
        db
          .update(schema.subscriptions)
          .set({ categoryId: fallback.id, updatedAt: new Date() })
          .where(eq(schema.subscriptions.categoryId, args.id)),
        db
          .delete(schema.categories)
          .where(eq(schema.categories.id, args.id)),
      ]);
      ctx.invalidateQueries();
      return { ok: true, movedCount: members.length, fallbackName: fallback.name };
    },
  }),

  listPaymentRoutes: defineAction({
    description:
      "支払い経路（クレジットカードの種類、Apple経由など）をすべて返す（種別・紐付くサービス数付き）。",
    request: z.object({}),
    response: z.object({ paymentRoutes: z.array(paymentRouteShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const [routeRows, subscriptionRows] = await Promise.all([
        db
          .select()
          .from(schema.paymentRoutes)
          .orderBy(
            asc(schema.paymentRoutes.sortOrder),
            asc(schema.paymentRoutes.id),
          ),
        db
          .select({ paymentRouteId: schema.subscriptions.paymentRouteId })
          .from(schema.subscriptions),
      ]);
      const counts = new Map<number, number>();
      for (const row of subscriptionRows) {
        if (row.paymentRouteId !== null) {
          counts.set(row.paymentRouteId, (counts.get(row.paymentRouteId) ?? 0) + 1);
        }
      }
      return {
        paymentRoutes: routeRows.map((row) => ({
          id: row.id,
          name: row.name,
          kind: row.kind,
          subscriptionCount: counts.get(row.id) ?? 0,
        })),
      };
    },
  }),

  addPaymentRoute: defineAction({
    description:
      "支払い経路を1つ追加する。kind は credit_card（クレジットカード）/ apple（Apple経由）/ other（その他）。",
    request: z.object(paymentRouteFieldsShape),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      await assertPaymentRouteNameFree(ctx, args.name);
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select({ sortOrder: schema.paymentRoutes.sortOrder })
        .from(schema.paymentRoutes);
      const sortOrder =
        existing.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1;
      const [inserted] = await db
        .insert(schema.paymentRoutes)
        .values({ name: args.name, kind: args.kind, sortOrder })
        .returning({ id: schema.paymentRoutes.id });
      if (!inserted) throw new Error("支払い経路の追加に失敗しました。もう一度お試しください。");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  updatePaymentRoute: defineAction({
    description:
      "支払い経路の名前と種別を変更する。紐付くサービスすべてに反映される。",
    request: z.object({
      id: z.number().int().positive(),
      ...paymentRouteFieldsShape,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await requirePaymentRoute(ctx, args.id);
      await assertPaymentRouteNameFree(ctx, args.name, args.id);
      await ctx
        .db<typeof schema>()
        .update(schema.paymentRoutes)
        .set({ name: args.name, kind: args.kind, updatedAt: new Date() })
        .where(eq(schema.paymentRoutes.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deletePaymentRoute: defineAction({
    description:
      "支払い経路を削除する。紐付いていたサービスの支払い経路は未設定に戻る。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean(), unsetCount: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const route = await requirePaymentRoute(ctx, args.id);
      if (!route) throw new Error("対象の支払い経路が見つかりませんでした。");
      const members = await db
        .select({ id: schema.subscriptions.id })
        .from(schema.subscriptions)
        .where(eq(schema.subscriptions.paymentRouteId, args.id));
      await db.batch([
        db
          .update(schema.subscriptions)
          .set({ paymentRouteId: null, updatedAt: new Date() })
          .where(eq(schema.subscriptions.paymentRouteId, args.id)),
        db
          .delete(schema.paymentRoutes)
          .where(eq(schema.paymentRoutes.id, args.id)),
      ]);
      ctx.invalidateQueries();
      return { ok: true, unsetCount: members.length };
    },
  }),

  listSubscriptions: defineAction({
    description:
      "登録済みのサブスクリプションをすべて一覧で返す（分類名・分類色・アイコンURL付き）。",
    request: z.object({}),
    response: z.object({ subscriptions: z.array(subscriptionShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const [rows, categoryRows, routeRows] = await Promise.all([
        db
          .select()
          .from(schema.subscriptions)
          .orderBy(asc(schema.subscriptions.name)),
        db.select().from(schema.categories),
        db.select().from(schema.paymentRoutes),
      ]);
      const categoryById = new Map(categoryRows.map((row) => [row.id, row]));
      const routeById = new Map(routeRows.map((row) => [row.id, row]));
      const fallback = categoryRows.find((row) => row.isFallback);
      const subscriptions = await Promise.all(
        rows.map(async (row) => {
          const category = categoryById.get(row.categoryId) ?? fallback;
          const route =
            row.paymentRouteId !== null
              ? routeById.get(row.paymentRouteId)
              : undefined;
          return {
            id: row.id,
            name: row.name,
            categoryId: row.categoryId,
            category: category?.name ?? "その他",
            categoryColor: category?.color ?? "#78716c",
            cycle: row.cycle,
            amount: row.amount,
            renewalDate: row.renewalDate,
            status: row.status,
            autoRenew: row.autoRenew,
            memo: row.memo,
            paymentRouteId: route ? row.paymentRouteId : null,
            paymentRoute: route?.name ?? null,
            paymentRouteKind: route?.kind ?? null,
            contractUrl: row.contractUrl,
            iconUrl: row.iconBlobKey
              ? await ctx.blobs.getUrl(row.iconBlobKey)
              : null,
            iconBlobKey: row.iconBlobKey,
            iconDomain: row.iconDomain,
          };
        }),
      );
      return { subscriptions };
    },
  }),

  findIcon: defineAction({
    description:
      "サービス名から公式サイトのアイコン（favicon）を探して保存し、プレビュー用URLとblobキーを返す。見つからなければ null を返す。",
    request: z.object({
      name: z.string().trim().min(1, "サービス名を入力してください").max(80),
    }),
    response: z.object({
      iconUrl: z.string().nullable(),
      iconBlobKey: z.string().nullable(),
      iconDomain: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const icon = await resolveServiceIcon(ctx, args.name);
      return {
        iconUrl: icon?.url ?? null,
        iconBlobKey: icon?.blobKey ?? null,
        iconDomain: icon?.domain ?? null,
      };
    },
  }),

  addSubscription: defineAction({
    description:
      "サブスクリプションを1件登録する。cycle は monthly（月額）か yearly（年額）、amount は円、categoryId は listCategories の分類ID、renewalDate は次回更新日 YYYY-MM-DD（不明なら null）、autoRenew は自動更新かどうか（省略時は true）、paymentRouteId は listPaymentRoutes の支払い経路ID（未設定なら null）、contractUrl は契約画面のURL（未登録なら null）。iconBlobKey を省略するとサービス名からアイコンを自動取得する。",
    request: z.object(fieldsShape),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const {
        iconBlobKey: _omitKey,
        iconDomain: _omitDomain,
        autoRenew,
        paymentRouteId,
        contractUrl,
        ...fields
      } = args;
      await requireCategory(ctx, args.categoryId);
      await requirePaymentRoute(ctx, paymentRouteId ?? null);
      const icon = await resolveIconFields(ctx, args);
      const db = ctx.db<typeof schema>();
      const [inserted] = await db
        .insert(schema.subscriptions)
        .values({
          ...fields,
          autoRenew: autoRenew ?? true,
          paymentRouteId: paymentRouteId ?? null,
          contractUrl: contractUrl ?? null,
          ...icon,
        })
        .returning({ id: schema.subscriptions.id });
      if (!inserted) throw new Error("登録に失敗しました。もう一度お試しください。");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  updateSubscription: defineAction({
    description:
      "既存のサブスクリプションの内容を更新する。autoRenew は自動更新かどうか、paymentRouteId は支払い経路ID（未設定に戻すなら null）、contractUrl は契約画面のURL（未登録に戻すなら null）で、いずれも省略時は既存の値を維持する。iconBlobKey を省略し名前が変わった場合はアイコンを取り直す。",
    request: z.object({ id: z.number().int().positive(), ...fieldsShape }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const {
        id,
        iconBlobKey: _omitKey,
        iconDomain: _omitDomain,
        autoRenew,
        paymentRouteId,
        contractUrl,
        ...fields
      } = args;
      const db = ctx.db<typeof schema>();
      const [existing] = await db
        .select()
        .from(schema.subscriptions)
        .where(eq(schema.subscriptions.id, id));
      if (!existing) throw new Error("対象のサービスが見つかりませんでした。");
      await requireCategory(ctx, args.categoryId);
      await requirePaymentRoute(
        ctx,
        paymentRouteId === undefined ? existing.paymentRouteId : paymentRouteId,
      );
      const icon = await resolveIconFields(ctx, args, existing);
      const updated = await db
        .update(schema.subscriptions)
        .set({
          ...fields,
          autoRenew: autoRenew ?? existing.autoRenew,
          paymentRouteId:
            paymentRouteId === undefined
              ? existing.paymentRouteId
              : paymentRouteId,
          contractUrl:
            contractUrl === undefined ? existing.contractUrl : contractUrl,
          ...icon,
          updatedAt: new Date(),
        })
        .where(eq(schema.subscriptions.id, id))
        .returning({ id: schema.subscriptions.id });
      if (updated.length === 0) throw new Error("対象のサービスが見つかりませんでした。");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  refreshMissingIcons: defineAction({
    description:
      "アイコンが未取得のサブスクリプションについて、サービス名からアイコンを取得して保存する。",
    request: z.object({}),
    response: z.object({ updated: z.number(), total: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.subscriptions)
        .where(isNull(schema.subscriptions.iconBlobKey))
        .orderBy(asc(schema.subscriptions.id))
        .limit(30);
      let updated = 0;
      for (const row of rows) {
        const icon = await resolveServiceIcon(ctx, row.name);
        if (!icon) continue;
        await db
          .update(schema.subscriptions)
          .set({
            iconBlobKey: icon.blobKey,
            iconDomain: icon.domain,
            updatedAt: new Date(),
          })
          .where(eq(schema.subscriptions.id, row.id));
        updated += 1;
      }
      if (updated > 0) ctx.invalidateQueries();
      return { updated, total: rows.length };
    },
  }),

  listPlanPrices: defineAction({
    description:
      "プラン料金比較（ChatGPT・Claudeなど）のサービス別プラン料金・最終確認日・出典URLをすべて返す。",
    request: z.object({}),
    response: z.object({
      services: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          checkedDate: z.string(),
          sourceUrls: z.array(z.string()),
          plans: z.array(
            z.object({
              id: z.number(),
              planName: z.string(),
              cycle: z.enum(["monthly", "yearly"]),
              amount: z.number(),
              currency: z.enum(["JPY", "USD"]),
              note: z.string(),
              isCurrent: z.boolean(),
            }),
          ),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const [serviceRows, sourceRows, planRows] = await Promise.all([
        db
          .select()
          .from(schema.planServices)
          .orderBy(asc(schema.planServices.sortOrder), asc(schema.planServices.id)),
        db
          .select()
          .from(schema.planServiceSources)
          .orderBy(
            asc(schema.planServiceSources.sortOrder),
            asc(schema.planServiceSources.id),
          ),
        db
          .select()
          .from(schema.planPrices)
          .orderBy(asc(schema.planPrices.sortOrder), asc(schema.planPrices.id)),
      ]);
      return {
        services: serviceRows.map((service) => ({
          id: service.id,
          name: service.name,
          checkedDate: service.checkedDate,
          sourceUrls: sourceRows
            .filter((row) => row.serviceId === service.id)
            .map((row) => row.url),
          plans: planRows
            .filter((row) => row.serviceId === service.id)
            .map((row) => ({
              id: row.id,
              planName: row.planName,
              cycle: row.cycle,
              amount: row.amount,
              currency: row.currency,
              note: row.note,
              isCurrent: row.isCurrent,
            })),
        })),
      };
    },
  }),

  updatePlanPrices: defineAction({
    description:
      "プラン料金比較の1サービス分を丸ごと差し替える（なければ新規作成）。serviceName で対象を指定し、checkedDate は最終確認日 YYYY-MM-DD、sourceUrls は出典URL、plans は全プラン（planName・cycle monthly/yearly・amount は通貨単位の料金で年払いは年額・currency JPY/USD・note 補足・isCurrent は現在の契約プランで最大1つ）。公式料金を確認して定期更新する用途。",
    request: z.object({
      serviceName: z.string().trim().min(1, "サービス名を入力してください").max(60),
      checkedDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "最終確認日は日付で入力してください"),
      sourceUrls: z
        .array(
          z
            .string()
            .trim()
            .max(500)
            .refine((value) => {
              try {
                const url = new URL(value);
                return url.protocol === "http:" || url.protocol === "https:";
              } catch {
                return false;
              }
            }, "出典URLは https:// から始まるURLで入力してください"),
        )
        .max(5),
      plans: z
        .array(
          z.object({
            planName: z
              .string()
              .trim()
              .min(1, "プラン名を入力してください")
              .max(60),
            cycle: z.enum(["monthly", "yearly"]),
            amount: z.number().min(0).max(10_000_000),
            currency: z.enum(["JPY", "USD"]),
            note: z.string().trim().max(200),
            isCurrent: z.boolean(),
          }),
        )
        .max(30),
    }),
    response: z.object({ ok: z.boolean(), serviceId: z.number() }),
    async handler(ctx, args) {
      if (args.plans.filter((plan) => plan.isCurrent).length > 1) {
        throw new Error("現在の契約プランは1つだけ選んでください。");
      }
      const db = ctx.db<typeof schema>();
      const [existing] = await db
        .select()
        .from(schema.planServices)
        .where(eq(schema.planServices.name, args.serviceName));
      let serviceId: number;
      if (existing) {
        serviceId = existing.id;
        await db
          .update(schema.planServices)
          .set({ checkedDate: args.checkedDate, updatedAt: new Date() })
          .where(eq(schema.planServices.id, serviceId));
      } else {
        const all = await db
          .select({ sortOrder: schema.planServices.sortOrder })
          .from(schema.planServices);
        const sortOrder =
          all.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1;
        const [inserted] = await db
          .insert(schema.planServices)
          .values({
            name: args.serviceName,
            checkedDate: args.checkedDate,
            sortOrder,
          })
          .returning({ id: schema.planServices.id });
        if (!inserted) throw new Error("プラン料金の保存に失敗しました。もう一度お試しください。");
        serviceId = inserted.id;
      }
      const statements: BatchItem<"sqlite">[] = [
        db
          .delete(schema.planServiceSources)
          .where(eq(schema.planServiceSources.serviceId, serviceId)),
        db
          .delete(schema.planPrices)
          .where(eq(schema.planPrices.serviceId, serviceId)),
      ];
      if (args.sourceUrls.length > 0) {
        statements.push(
          db.insert(schema.planServiceSources).values(
            args.sourceUrls.map((url, index) => ({
              serviceId,
              url,
              sortOrder: index,
            })),
          ),
        );
      }
      if (args.plans.length > 0) {
        statements.push(
          db.insert(schema.planPrices).values(
            args.plans.map((plan, index) => ({
              serviceId,
              planName: plan.planName,
              cycle: plan.cycle,
              amount: plan.amount,
              currency: plan.currency,
              note: plan.note,
              isCurrent: plan.isCurrent,
              sortOrder: index,
            })),
          ),
        );
      }
      const [first, ...rest] = statements;
      if (first) await db.batch([first, ...rest]);
      ctx.invalidateQueries();
      return { ok: true, serviceId };
    },
  }),

  deletePlanPrices: defineAction({
    description:
      "プラン料金比較から1サービス分（プラン・出典・最終確認日）を削除する。",
    request: z.object({
      serviceName: z.string().trim().min(1).max(60),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [existing] = await db
        .select()
        .from(schema.planServices)
        .where(eq(schema.planServices.name, args.serviceName));
      if (!existing) throw new Error("対象のサービスが見つかりませんでした。");
      await db.batch([
        db
          .delete(schema.planServiceSources)
          .where(eq(schema.planServiceSources.serviceId, existing.id)),
        db
          .delete(schema.planPrices)
          .where(eq(schema.planPrices.serviceId, existing.id)),
        db
          .delete(schema.planServices)
          .where(eq(schema.planServices.id, existing.id)),
      ]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  refreshPlanPrices: defineAction({
    description:
      "プラン料金比較の全サービス（ChatGPT・Claude・Netflix（LINE経由含む）・iCloud+・Spotify）の公式料金をエージェントに調べさせ、比較表を最新化するタスクを開始する。完了まで数分かかり、結果は updatePlanPrices で反映される。",
    request: z.object({}),
    response: z.object({ started: z.literal(true), taskId: z.string() }),
    async handler(ctx): Promise<{ started: true; taskId: string }> {
      const parts = new Intl.DateTimeFormat("ja-JP", {
        timeZone: "Asia/Tokyo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(new Date());
      const part = (type: string) =>
        parts.find((p) => p.type === type)?.value ?? "";
      const today = `${part("year")}-${part("month")}-${part("day")}`;
      const result = await ctx.agent.spawnTask(
        [
          "サブスクリプション管理スペースのプラン料金比較表を、最新の公式料金で更新してください。",
          "",
          "対象サービス（全5件）:",
          "- ChatGPT",
          "- Claude",
          "- Netflix（直接契約と、LINE経由＝LYPプレミアム with Netflix の両方）",
          "- iCloud+",
          "- Spotify",
          "",
          "手順:",
          "1. まず listPlanPrices アクションで現在の登録内容（プラン構成・料金・注記・現在の契約プランのハイライト・出典）を確認してください。",
          "2. 各サービスの日本向けプラン料金をWebで調べてください。公式の料金ページを最優先し、税込表示で確認してください。公式ページで確認できない場合のみ、信頼できる二次情報を使ってください。料金を推測で作らないでください。",
          `3. 確認できたサービスは1件ずつ updatePlanPrices アクションで丸ごと差し替えてください。checkedDate は今日 ${today}、sourceUrls は実際に確認した出典URL（公式優先、最大5件）、plans は全プラン（planName・cycle は monthly/yearly・amount は通貨単位の料金で年払いは年額・currency は JPY/USD・note は補足・isCurrent は現在の契約プランで最大1つ）です。`,
          "4. 現在の契約プランのハイライト（isCurrent）は必ず維持してください。プラン名が変わっていたら対応するプランに付け替え、対応が判断できない場合は現在の契約プランの行を既存のまま残してください。",
          "5. 既存の注記（税込請求額、App Store経由の料金、旧プランの自動移行、年払いの旧条件など）は、事実が変わっていない限り維持し、変わっていたら新しい事実に合わせて書き換えてください。プランの並び順や通貨の使い分け（例: ClaudeはWeb契約がUSD・App Store日本がJPY）も既存の構成に合わせてください。",
          "6. 料金に変更がなかったサービスも、checkedDate と sourceUrls だけを最新にして updatePlanPrices で保存してください（料金・構成・注記はそのまま）。",
          "7. どうしても確認できなかったサービスは更新せず、既存データをそのまま残してください。他のサービスの更新は止めないでください。",
          "",
          "すべて終わったら、サービスごとに「変更あり（内容）／変更なし／確認できず未更新」を簡潔にまとめて最終回答に書いてください。",
        ].join("\n"),
        {
          expectsAction: "updatePlanPrices",
          dedupeKey: "plan-prices-refresh",
        },
      );
      if (!result.ok) {
        throw new Error(
          "更新を開始できませんでした。時間をおいて、もう一度お試しください。",
        );
      }
      return { started: true, taskId: result.taskId };
    },
  }),

  planPriceRefreshStatus: defineAction({
    description:
      "refreshPlanPrices で開始した料金更新タスクの状態（queued / running / completed / failed / not_found）を返す。",
    request: z.object({ taskId: z.string().trim().min(1).max(200) }),
    response: z.object({
      status: z.enum(["queued", "running", "completed", "failed", "not_found"]),
      message: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const status = await ctx.agent.status(args.taskId);
      return {
        status: status.status,
        message: status.failureReason ?? status.statusMessage ?? null,
      };
    },
  }),

  deleteSubscription: defineAction({
    description: "サブスクリプションを1件削除する。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.subscriptions)
        .where(eq(schema.subscriptions.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
