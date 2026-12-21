import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const categories = sqliteTable("categories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  color: text("color").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  isFallback: integer("is_fallback", { mode: "boolean" })
    .notNull()
    .default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const paymentRoutes = sqliteTable("payment_routes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  kind: text("kind", { enum: ["credit_card", "apple", "other"] })
    .notNull()
    .default("other"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const subscriptions = sqliteTable("subscriptions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  categoryId: integer("category_id")
    .notNull()
    .references(() => categories.id),
  cycle: text("cycle", { enum: ["monthly", "yearly"] }).notNull(),
  amount: integer("amount").notNull(),
  renewalDate: text("renewal_date"),
  status: text("status", { enum: ["active", "paused"] })
    .notNull()
    .default("active"),
  autoRenew: integer("auto_renew", { mode: "boolean" }).notNull().default(true),
  memo: text("memo").notNull().default(""),
  paymentRouteId: integer("payment_route_id").references(
    () => paymentRoutes.id,
  ),
  contractUrl: text("contract_url"),
  iconBlobKey: text("icon_blob_key"),
  iconDomain: text("icon_domain"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const planServices = sqliteTable("plan_services", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  checkedDate: text("checked_date").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const planServiceSources = sqliteTable("plan_service_sources", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  serviceId: integer("service_id")
    .notNull()
    .references(() => planServices.id),
  url: text("url").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const planPrices = sqliteTable("plan_prices", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  serviceId: integer("service_id")
    .notNull()
    .references(() => planServices.id),
  planName: text("plan_name").notNull(),
  cycle: text("cycle", { enum: ["monthly", "yearly"] })
    .notNull()
    .default("monthly"),
  amount: real("amount").notNull(),
  currency: text("currency", { enum: ["JPY", "USD"] })
    .notNull()
    .default("JPY"),
  note: text("note").notNull().default(""),
  isCurrent: integer("is_current", { mode: "boolean" }).notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
