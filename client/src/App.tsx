import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, setFailureNoticeText } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import {
CATEGORY_COLOR_PALETTE,
PAYMENT_ROUTE_KIND_LABELS,
STATUS_LABELS,
daysUntil,
formatPlanAmount,
formatYen,
isCountedInTotal,
isExpired,
monthlyAmount,
planMonthlyAmount,
nextRenewal,
readableOnColor,
renewalLabel,
type Category,
type PaymentRoute,
type PlanPrice,
type PlanService,
type Subscription,
} from "./lib";

const FIELDS = actionFields<typeof Actions>();

setFailureNoticeText(() => "保存に失敗しました。通信状況を確認して、もう一度お試しください。");

type SortKey = "renewal" | "amount" | "name";
type StatusFilter = "all" | Subscription["status"] | "expired";
type AutoRenewFilter = "all" | "auto" | "manual";

export function App() {
  const queryClient = useQueryClient();
  const subs = useQuery({
    queryKey: ["subscriptions"],
    queryFn: () => api.listSubscriptions({}),
  });
  const cats = useQuery({
    queryKey: ["categories"],
    queryFn: () => api.listCategories({}),
  });
  const routes = useQuery({
    queryKey: ["paymentRoutes"],
    queryFn: () => api.listPaymentRoutes({}),
  });
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
    void queryClient.invalidateQueries({ queryKey: ["categories"] });
    void queryClient.invalidateQueries({ queryKey: ["paymentRoutes"] });
  };

  const [editing, setEditing] = useState<Subscription | "new" | null>(null);
  const [managingCategories, setManagingCategories] = useState(false);
  const [managingPaymentRoutes, setManagingPaymentRoutes] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [view, setView] = useState<"list" | "comparison">("list");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<number | "all">("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [autoRenewFilter, setAutoRenewFilter] = useState<AutoRenewFilter>("all");
  const [sort, setSort] = useState<SortKey>("renewal");

  const all = useMemo(() => subs.data?.subscriptions ?? [], [subs.data]);
  const categories = useMemo(() => cats.data?.categories ?? [], [cats.data]);
  const paymentRoutes = useMemo(
    () => routes.data?.paymentRoutes ?? [],
    [routes.data],
  );
  const active = useMemo(() => all.filter((s) => s.status === "active"), [all]);
  const expired = useMemo(() => all.filter(isExpired), [all]);
  const counted = useMemo(() => all.filter(isCountedInTotal), [all]);
  const pausedCount = all.filter((s) => s.status === "paused").length;
  const monthlyTotal = counted.reduce((sum, s) => sum + monthlyAmount(s), 0);

  const upcoming = useMemo(
    () =>
      active
        .map((sub) => ({ sub, next: nextRenewal(sub) }))
        .filter(
          (x): x is { sub: Subscription; next: Date } =>
            x.next !== null && daysUntil(x.next) >= 0,
        )
        .sort((a, b) => a.next.getTime() - b.next.getTime()),
    [active],
  );
  const dueSoon = upcoming.filter(
    (x) => x.sub.autoRenew && daysUntil(x.next) <= 30,
  );
  const dueSoonTotal = dueSoon.reduce((sum, x) => sum + x.sub.amount, 0);

  const byCategory = useMemo(() => {
    const map = new Map<
      number,
      { name: string; color: string; monthly: number; count: number }
    >();
    for (const sub of counted) {
      const entry = map.get(sub.categoryId) ?? {
        name: sub.category,
        color: sub.categoryColor,
        monthly: 0,
        count: 0,
      };
      entry.monthly += monthlyAmount(sub);
      entry.count += 1;
      map.set(sub.categoryId, entry);
    }
    return [...map.entries()]
      .map(([categoryId, v]) => ({ categoryId, ...v }))
      .sort((a, b) => b.monthly - a.monthly);
  }, [counted]);
  const maxCategoryMonthly = byCategory[0]?.monthly ?? 0;

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = all.filter((sub) => {
      if (categoryFilter !== "all" && sub.categoryId !== categoryFilter) return false;
      if (statusFilter === "expired" && !isExpired(sub)) return false;
      if (statusFilter === "active" && !isCountedInTotal(sub)) return false;
      if (statusFilter === "paused" && sub.status !== "paused") return false;
      if (autoRenewFilter === "auto" && !sub.autoRenew) return false;
      if (autoRenewFilter === "manual" && sub.autoRenew) return false;
      if (
        query &&
        !`${sub.name} ${sub.category} ${sub.memo} ${sub.paymentRoute ?? ""}`
          .toLowerCase()
          .includes(query)
      )
        return false;
      return true;
    });
    const sorted = [...filtered];
    if (sort === "amount") {
      sorted.sort((a, b) => monthlyAmount(b) - monthlyAmount(a));
    } else if (sort === "name") {
      sorted.sort((a, b) => a.name.localeCompare(b.name, "ja"));
    } else {
      sorted.sort((a, b) => {
        const na = nextRenewal(a)?.getTime() ?? Number.POSITIVE_INFINITY;
        const nb = nextRenewal(b)?.getTime() ?? Number.POSITIVE_INFINITY;
        return na - nb;
      });
    }
    return sorted;
  }, [all, search, categoryFilter, statusFilter, autoRenewFilter, sort]);

  const presentCategories = categories.filter((c) =>
    all.some((s) => s.categoryId === c.id),
  );

  const missingIconCount = all.filter((s) => !s.iconUrl).length;
  const refreshIcons = useMutation({
    mutationFn: async () => await api.refreshMissingIcons({}),
    onSuccess: ({ updated, total }) => {
      setNotice(
        updated > 0
          ? `アイコンを${updated}件取得しました。${
              total > updated ? `（${total - updated}件は見つかりませんでした）` : ""
            }`
          : "アイコンが見つかりませんでした。サービス名を公式の表記にすると見つかりやすくなります。",
      );
      invalidate();
    },
    onError: () => setNotice("アイコンの取得に失敗しました。もう一度お試しください。"),
  });

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-3xl px-4 pb-32">
        
        <div className="sticky top-2 z-10 mt-3 flex items-center justify-between">
          {view === "comparison" ? (
            <button
              type="button"
              onClick={() => setView("list")}
              className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold shadow-sm"
            >
              ← サービス一覧
            </button>
          ) : (
            <span aria-hidden />
          )}
          <button
            type="button"
            aria-label="メニュー"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] shadow-sm"
          >
            <svg
              aria-hidden
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>

        
        {view === "list" && (
        <section
          aria-label="合計"
          className="mt-4 rounded-3xl bg-[var(--accent)] p-5 text-[var(--on-accent)] shadow-sm"
        >
          <p className="text-sm opacity-80">月額換算の合計（契約中）</p>
          <p className="mt-1 text-4xl font-bold tabular-nums">
            {formatYen(monthlyTotal)}
            <span className="ml-1 text-base font-medium opacity-80">/月</span>
          </p>
          <p className="mt-2 text-sm tabular-nums opacity-90">
            年額換算 {formatYen(monthlyTotal * 12)}
          </p>
          <p className="mt-1 text-sm tabular-nums opacity-90">
            契約中{counted.length}件 / 停止・解約{pausedCount}件
            {expired.length > 0 &&
              ` / 期限切れ${expired.length}件（合計に含めていません）`}
          </p>
          {dueSoon.length > 0 && (
            <p className="mt-1 text-sm tabular-nums opacity-90">
              直近30日の請求 {formatYen(dueSoonTotal)}（{dueSoon.length}件）
            </p>
          )}
          {upcoming.length > 0 && (
            <div className="mt-4 border-t border-white/25 pt-3">
              <p className="text-xs font-semibold tracking-wide opacity-80">
                次の更新
              </p>
              
              <ul className="mt-1 grid grid-cols-[auto_minmax(0,1fr)_auto_auto] gap-x-2">
                {upcoming.slice(0, 3).map(({ sub, next }) => {
                  const days = daysUntil(next);
                  return (
                    <li
                      key={sub.id}
                      className="col-span-4 grid grid-cols-subgrid items-center py-0.5 text-sm"
                    >
                      <ServiceIcon
                        name={sub.name}
                        color={sub.categoryColor}
                        iconUrl={sub.iconUrl}
                        sizeClass="h-6 w-6 rounded-lg p-0.5 text-[11px]"
                      />
                      <span className="min-w-0 truncate font-medium">
                        {sub.name}
                      </span>
                      <span className="whitespace-nowrap text-right tabular-nums opacity-90">
                        {next.getMonth() + 1}/{next.getDate()}・
                        {days === 0 ? "今日" : days === 1 ? "明日" : `あと${days}日`}
                      </span>
                      <span className="whitespace-nowrap text-right font-semibold tabular-nums">
                        {sub.autoRenew ? (
                          formatYen(sub.amount)
                        ) : (
                          <span className="text-xs font-medium opacity-90">
                            自動更新なし
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
        )}

        
        {view === "list" && expired.length > 0 && (
          <section
            aria-label="期限切れの注意"
            className="mt-4 rounded-2xl bg-[var(--warn-bg)] px-4 py-3 shadow-sm"
          >
            <p className="text-sm font-bold text-[var(--warn)]">
              期限切れ {expired.length}件
            </p>
            <p className="mt-1 text-sm leading-relaxed">
              {expired.map((sub, index) => (
                <span key={sub.id}>
                  {index > 0 && "、"}
                  <button
                    type="button"
                    aria-label={`${sub.name}を編集`}
                    onClick={() => setEditing(sub)}
                    className="font-semibold underline decoration-dotted underline-offset-2"
                  >
                    {sub.name}
                  </button>
                </span>
              ))}
              は期限を過ぎています。更新したら期限を書き換え、終了したら停止・解約にしてください。期限切れ分は合計に含めていません。
            </p>
          </section>
        )}

        {notice && (
          <p
            role="status"
            className="mt-4 rounded-xl bg-[var(--surface)] px-4 py-3 text-sm shadow-sm"
          >
            {notice}
          </p>
        )}

        {view === "list" && (subs.isPending || cats.isPending) && (
          <p className="py-10 text-center text-[var(--dim)]">読み込み中…</p>
        )}
        {view === "list" && (subs.error || cats.error) && (
          <div className="mt-6 rounded-2xl bg-[var(--surface)] p-5 text-center shadow-sm">
            <p className="text-sm">一覧を読み込めませんでした。</p>
            <button
              type="button"
              onClick={() => {
                void subs.refetch();
                void cats.refetch();
              }}
              className="mt-3 rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--on-accent)]"
            >
              再読み込み
            </button>
          </div>
        )}

        {view === "comparison" && <PlanPriceComparison />}

        {view === "list" && subs.data && cats.data && all.length === 0 && (
          <section className="mt-6 rounded-3xl bg-[var(--surface)] p-6 text-center shadow-sm">
            <p className="text-lg font-semibold">まだ登録がありません</p>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-[var(--dim)]">
              動画配信、クラウド、AIツールなど、毎月・毎年払っているサービスを登録すると、
              月額換算の合計と次の更新日がここに並びます。サービス名を入れると、アイコンも自動で拾ってきます。
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => setEditing("new")}
                className="rounded-full bg-[var(--accent)] px-6 py-3 font-semibold text-[var(--on-accent)]"
              >
                最初のサービスを登録
              </button>
              <button
                type="button"
                onClick={() => setManagingCategories(true)}
                className="rounded-full border border-[var(--border)] px-6 py-3 font-semibold"
              >
                分類を編集
              </button>
            </div>
          </section>
        )}

        {view === "list" && all.length > 0 && (
          <>
            
            {byCategory.length > 0 && (
              <section aria-label="分類別の内訳" className="mt-6">
                <h2 className="text-base font-bold">分類別の月額換算</h2>
                <ul className="mt-3 space-y-2 rounded-3xl bg-[var(--surface)] p-4 shadow-sm">
                  {byCategory.map(({ categoryId, name, color, monthly, count }) => (
                    <li key={categoryId}>
                      <button
                        type="button"
                        aria-label={`${name}で絞り込む`}
                        onClick={() =>
                          setCategoryFilter(
                            categoryFilter === categoryId ? "all" : categoryId,
                          )
                        }
                        className="block w-full rounded-xl px-2 py-1.5 text-left"
                      >
                        <span className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="flex items-center gap-2 font-medium">
                            <span
                              aria-hidden
                              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: color }}
                            />
                            {name}
                            <span className="text-xs text-[var(--dim)]">{count}件</span>
                          </span>
                          <span className="tabular-nums font-semibold">
                            {formatYen(monthly)}/月
                          </span>
                        </span>
                        <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
                          <span
                            className="block h-full rounded-full"
                            style={{
                              width: `${maxCategoryMonthly > 0 ? (monthly / maxCategoryMonthly) * 100 : 0}%`,
                              backgroundColor: color,
                            }}
                          />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            
            <section aria-label="一覧" className="mt-8">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <h2 className="text-base font-bold whitespace-nowrap">
                  サービス一覧
                  <span className="ml-2 text-sm font-medium text-[var(--dim)]">
                    {visible.length}件
                  </span>
                </h2>
                <span className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-sm text-[var(--dim)]">
                  並び順
                  <select
                    aria-label="並び順"
                    value={sort}
                    onChange={(e) => setSort(e.target.value as SortKey)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--text)]"
                  >
                    <option value="renewal">更新日が近い順</option>
                    <option value="amount">月額換算が高い順</option>
                    <option value="name">名前順</option>
                  </select>
                </label>
                </span>
              </div>

              {missingIconCount > 0 && (
                <button
                  type="button"
                  onClick={() => refreshIcons.mutate()}
                  disabled={refreshIcons.isPending}
                  className="mt-3 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold disabled:opacity-50"
                >
                  {refreshIcons.isPending
                    ? "アイコンを取得中…（少し時間がかかります）"
                    : `アイコン未取得 ${missingIconCount}件をまとめて取得`}
                </button>
              )}

              <input
                type="search"
                aria-label="サービス名で検索"
                placeholder="サービス名・メモで検索"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="mt-3 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-base"
              />

              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="分類で絞り込む">
                <FilterChip
                  label="すべての分類"
                  selected={categoryFilter === "all"}
                  onClick={() => setCategoryFilter("all")}
                />
                {presentCategories.map((category) => (
                  <FilterChip
                    key={category.id}
                    label={category.name}
                    color={category.color}
                    selected={categoryFilter === category.id}
                    onClick={() => setCategoryFilter(category.id)}
                  />
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="状態で絞り込む">
                {(
                  [
                    ["all", "すべての状態"],
                    ["active", "契約中"],
                    ["expired", "期限切れ"],
                    ["paused", "停止・解約"],
                  ] as [StatusFilter, string][]
                ).map(([value, label]) => (
                  <FilterChip
                    key={value}
                    label={label}
                    selected={statusFilter === value}
                    onClick={() => setStatusFilter(value)}
                  />
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="自動更新で絞り込む">
                {(
                  [
                    ["all", "すべての更新方法"],
                    ["auto", "自動更新"],
                    ["manual", "自動更新なし"],
                  ] as [AutoRenewFilter, string][]
                ).map(([value, label]) => (
                  <FilterChip
                    key={value}
                    label={label}
                    selected={autoRenewFilter === value}
                    onClick={() => setAutoRenewFilter(value)}
                  />
                ))}
              </div>

              {visible.length === 0 ? (
                <p className="mt-6 rounded-2xl bg-[var(--surface)] p-5 text-center text-sm text-[var(--dim)] shadow-sm">
                  条件に合うサービスがありません。絞り込みを変えてみてください。
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {visible.map((sub) => (
                    <SubscriptionRow
                      key={sub.id}
                      sub={sub}
                      onEdit={() => setEditing(sub)}
                    />
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
                行をタップすると編集できます。自動更新のものは更新日が過ぎると周期分くり上げて表示し、
                自動更新なしのものは期限を過ぎると「期限切れ」になり、合計から外れます。
              </p>
            </section>
          </>
        )}
      </main>

      {view === "list" && all.length > 0 && (
        <button
          type="button"
          onClick={() => setEditing("new")}
          className="fixed right-4 bottom-safe-offset-4 z-10 rounded-full bg-[var(--accent)] px-6 py-3.5 font-semibold text-[var(--on-accent)] shadow-lg"
        >
          ＋ サービスを追加
        </button>
      )}

      {menuOpen && (
        <HamburgerMenu
          view={view}
          onClose={() => setMenuOpen(false)}
          onShowList={() => {
            setView("list");
            setMenuOpen(false);
          }}
          onShowComparison={() => {
            setView("comparison");
            setMenuOpen(false);
          }}
          onManagePaymentRoutes={() => {
            setMenuOpen(false);
            setManagingPaymentRoutes(true);
          }}
          onManageCategories={() => {
            setMenuOpen(false);
            setManagingCategories(true);
          }}
        />
      )}

      {managingPaymentRoutes && (
        <PaymentRouteManager
          paymentRoutes={paymentRoutes}
          onClose={() => setManagingPaymentRoutes(false)}
          onChanged={(message) => {
            setNotice(message);
            invalidate();
          }}
        />
      )}

      {managingCategories && (
        <CategoryManager
          categories={categories}
          onClose={() => setManagingCategories(false)}
          onChanged={(message) => {
            setNotice(message);
            invalidate();
          }}
          onDeleted={(deletedId) => {
            if (categoryFilter === deletedId) setCategoryFilter("all");
          }}
        />
      )}

      {editing !== null && (
        <SubscriptionForm
          key={editing === "new" ? "new" : editing.id}
          initial={editing === "new" ? null : editing}
          categories={categories}
          paymentRoutes={paymentRoutes}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            setNotice(message);
            invalidate();
          }}
        />
      )}
    </div>
  );
}

function HamburgerMenu({
  view,
  onClose,
  onShowList,
  onShowComparison,
  onManagePaymentRoutes,
  onManageCategories,
}: {
  view: "list" | "comparison";
  onClose: () => void;
  onShowList: () => void;
  onShowComparison: () => void;
  onManagePaymentRoutes: () => void;
  onManageCategories: () => void;
}) {
  const items: {
    label: string;
    description: string;
    current?: boolean;
    onClick: () => void;
  }[] = [
    {
      label: "サービス一覧",
      description: "登録済みサービスの一覧と合計",
      current: view === "list",
      onClick: onShowList,
    },
    {
      label: "料金比較表",
      description: "ChatGPT・Claude・Netflix・iCloud+・Spotifyのプラン料金を比較",
      current: view === "comparison",
      onClick: onShowComparison,
    },
    {
      label: "支払い経路の登録",
      description: "クレジットカードの種類やApple経由などを登録",
      onClick: onManagePaymentRoutes,
    },
    {
      label: "分類を編集",
      description: "分類の追加・名前変更・色変更・削除",
      onClick: onManageCategories,
    },
  ];
  return (
    <div
      className="fixed inset-0 z-30 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label="メニュー"
      onClick={onClose}
    >
      <div
        className="h-full w-72 max-w-[85vw] overflow-y-auto bg-[var(--surface)] p-5 pb-safe text-[var(--text)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">メニュー</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="メニューを閉じる"
            className="rounded-full bg-[var(--bg)] px-3.5 py-1.5 text-sm font-medium"
          >
            閉じる
          </button>
        </div>
        <ul className="mt-5 space-y-2.5">
          {items.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                onClick={item.onClick}
                aria-current={item.current ? "page" : undefined}
                className="block w-full rounded-2xl bg-[var(--bg)] px-4 py-3.5 text-left"
              >
                <span className="flex items-center justify-between gap-2 font-bold">
                  {item.label}
                  {item.current && (
                    <span className="text-xs font-semibold text-[var(--dim)]">
                      表示中
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-[var(--dim)]">
                  {item.description}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

type PlanRefreshTask = { taskId: string; startedAt: number };

const PLAN_REFRESH_STORAGE_KEY = "planPriceRefreshTask";
const PLAN_REFRESH_TIMEOUT_MS = 20 * 60 * 1000;

function readStoredRefreshTask(): PlanRefreshTask | null {
  try {
    const raw = localStorage.getItem(PLAN_REFRESH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlanRefreshTask>;
    if (
      typeof parsed.taskId !== "string" ||
      typeof parsed.startedAt !== "number" ||
      Date.now() - parsed.startedAt > PLAN_REFRESH_TIMEOUT_MS
    ) {
      localStorage.removeItem(PLAN_REFRESH_STORAGE_KEY);
      return null;
    }
    return { taskId: parsed.taskId, startedAt: parsed.startedAt };
  } catch {
    return null;
  }
}

function PlanPriceComparison() {
  const queryClient = useQueryClient();
  const [editingService, setEditingService] = useState<PlanService | "new" | null>(
    null,
  );
  const [notice, setNotice] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [refreshTask, setRefreshTask] = useState<PlanRefreshTask | null>(
    readStoredRefreshTask,
  );
  const refreshing = refreshTask !== null;

  const plans = useQuery({
    queryKey: ["planPrices"],
    queryFn: () => api.listPlanPrices({}),
    refetchInterval: refreshing ? 10_000 : false,
  });

  const refresh = useMutation({
    mutationFn: () => api.refreshPlanPrices({}),
    onSuccess: (result) => {
      const task = { taskId: result.taskId, startedAt: Date.now() };
      setRefreshTask(task);
      setNotice("");
      setRefreshError("");
      try {
        localStorage.setItem(PLAN_REFRESH_STORAGE_KEY, JSON.stringify(task));
      } catch {
      }
    },
    onError: () => {
      setRefreshError(
        "更新を開始できませんでした。時間をおいて、もう一度お試しください。",
      );
    },
  });

  const refreshTaskId = refreshTask?.taskId ?? null;
  const refreshStatus = useQuery({
    queryKey: ["planPriceRefreshStatus", refreshTaskId],
    queryFn: () => api.planPriceRefreshStatus({ taskId: refreshTaskId ?? "" }),
    enabled: refreshTaskId !== null,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "completed" || status === "failed" ? false : 5_000;
    },
  });

  useEffect(() => {
    if (!refreshTask) return;
    const status = refreshStatus.data?.status;
    const elapsed = Date.now() - refreshTask.startedAt;
    const finish = () => {
      setRefreshTask(null);
      try {
        localStorage.removeItem(PLAN_REFRESH_STORAGE_KEY);
      } catch {
      }
      void queryClient.invalidateQueries({ queryKey: ["planPrices"] });
    };
    if (status === "completed") {
      finish();
      setNotice("料金を最新に更新しました。最終確認日と出典をご確認ください。");
    } else if (status === "failed" || (status === "not_found" && elapsed > 60_000)) {
      finish();
      setRefreshError(
        "料金の更新に失敗しました。既存の料金はそのまま残っています。時間をおいて、もう一度お試しください。",
      );
    } else if (elapsed > PLAN_REFRESH_TIMEOUT_MS) {
      finish();
      setNotice(
        "更新に時間がかかっています。完了すると最終確認日が新しくなります。しばらくしてから画面を開き直してください。",
      );
    }
  }, [refreshTask, refreshStatus.data, refreshStatus.dataUpdatedAt, queryClient]);
  const services = plans.data?.services ?? [];
  const [selectedService, setSelectedService] = useState<string>(
    () => localStorage.getItem("planPriceService") ?? "",
  );
  const effectiveService =
    selectedService === "__all__" ||
    services.some((service) => service.name === selectedService)
      ? selectedService
      : (services[0]?.name ?? "__all__");
  const visibleServices =
    effectiveService === "__all__"
      ? services
      : services.filter((service) => service.name === effectiveService);

  return (
    <section aria-label="プラン料金比較" className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="text-base font-bold whitespace-nowrap">プラン料金比較</h2>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => refresh.mutate()}
            disabled={refreshing || refresh.isPending}
            className="rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap text-[var(--on-accent)] disabled:opacity-50"
          >
            {refreshing || refresh.isPending ? "更新中…" : "今すぐ更新"}
          </button>
          <button
            type="button"
            onClick={() => setEditingService("new")}
            className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap"
          >
            サービスを追加
          </button>
        </div>
      </div>

      {refreshing && (
        <p
          role="status"
          className="mt-3 flex items-center gap-2 rounded-xl bg-[var(--surface)] px-4 py-3 text-sm shadow-sm"
        >
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)] motion-safe:animate-pulse"
          />
          全サービスの公式料金を調べています。数分かかることがあります。完了すると自動で反映されます。
        </p>
      )}
      {refreshError && (
        <p
          role="alert"
          className="mt-3 rounded-xl bg-[var(--warn-bg)] px-4 py-3 text-sm font-medium"
        >
          {refreshError}
        </p>
      )}

      {notice && (
        <p
          role="status"
          className="mt-3 rounded-xl bg-[var(--surface)] px-4 py-3 text-sm shadow-sm"
        >
          {notice}
        </p>
      )}

      {plans.isPending && (
        <p className="py-6 text-center text-sm text-[var(--dim)]">読み込み中…</p>
      )}
      {plans.error && (
        <div className="mt-4 rounded-2xl bg-[var(--surface)] p-5 text-center shadow-sm">
          <p className="text-sm">プラン料金を読み込めませんでした。</p>
          <button
            type="button"
            onClick={() => void plans.refetch()}
            className="mt-3 rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--on-accent)]"
          >
            再読み込み
          </button>
        </div>
      )}
      {plans.data && services.length === 0 && (
        <p className="mt-4 rounded-2xl bg-[var(--surface)] p-5 text-center text-sm text-[var(--dim)] shadow-sm">
          プラン料金がまだ登録されていません。「サービスを追加」から登録できます。
        </p>
      )}

      {services.length > 0 && (
        <div className="mt-4 flex items-center gap-2">
          <label
            htmlFor="plan-service-select"
            className="shrink-0 text-sm font-semibold"
          >
            サービス
          </label>
          <select
            id="plan-service-select"
            aria-label="表示するサービスを選ぶ"
            value={effectiveService}
            onChange={(e) => {
              setSelectedService(e.target.value);
              localStorage.setItem("planPriceService", e.target.value);
            }}
            className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold shadow-sm"
          >
            {services.map((service) => (
              <option key={service.id} value={service.name}>
                {service.name}
              </option>
            ))}
            <option value="__all__">すべて</option>
          </select>
        </div>
      )}

      <div className="mt-4 space-y-4">
        {visibleServices.map((service) => (
          <PlanServiceCard
            key={service.id}
            service={service}
            onEdit={() => setEditingService(service)}
          />
        ))}
      </div>

      {services.length > 0 && (
        <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
          差額は月額換算で、現在の契約プランと同じ通貨のプラン同士で比べています（通貨が違うプランは「—」）。
        </p>
      )}

      {editingService !== null && (
        <PlanPriceEditor
          key={editingService === "new" ? "new" : editingService.id}
          initial={editingService === "new" ? null : editingService}
          onClose={() => setEditingService(null)}
          onSaved={(message) => {
            setEditingService(null);
            setNotice(message);
            void queryClient.invalidateQueries({ queryKey: ["planPrices"] });
          }}
        />
      )}
    </section>
  );
}

function PlanServiceCard({
  service,
  onEdit,
}: {
  service: PlanService;
  onEdit: () => void;
}) {
  const current = service.plans.find((plan) => plan.isCurrent);
  const checked = service.checkedDate.replaceAll("-", "/");
  return (
    <article
      aria-label={`${service.name}のプラン料金`}
      className="rounded-3xl bg-[var(--surface)] p-4 shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-base font-bold">{service.name}</h4>
          <p className="mt-0.5 text-xs tabular-nums text-[var(--dim)]">
            最終確認日 {checked}
          </p>
          {service.sourceUrls.length > 0 && (
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {service.sourceUrls.map((url, index) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`${service.name}の出典${index + 1}を開く`}
                  className="font-semibold text-[var(--accent)] underline"
                >
                  出典: {sourceHost(url)}
                </a>
              ))}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onEdit}
          aria-label={`${service.name}のプラン料金を編集`}
          className="shrink-0 rounded-full bg-[var(--bg)] px-3.5 py-1.5 text-sm font-semibold"
        >
          編集
        </button>
      </div>

      {service.plans.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--dim)]">プランが未登録です。</p>
      ) : (
        <table className="mt-3 w-full table-fixed border-collapse text-xs leading-tight tabular-nums sm:text-[13px]">
          <colgroup>
            <col style={{ width: "34%" }} />
            <col style={{ width: "24%" }} />
            <col style={{ width: "21%" }} />
            <col style={{ width: "21%" }} />
          </colgroup>
          <thead>
            <tr className="text-[var(--dim)]">
              <th scope="col" className="px-1 py-1.5 text-left font-semibold">
                プラン
              </th>
              <th scope="col" className="px-1 py-1.5 text-right font-semibold">
                料金
              </th>
              <th scope="col" className="px-1 py-1.5 text-right font-semibold">
                月額換算
              </th>
              <th scope="col" className="px-1 py-1.5 text-right font-semibold">
                差額
              </th>
            </tr>
          </thead>
          <tbody>
            {service.plans.map((plan) => {
              const monthly = planMonthlyAmount(plan);
              const diff =
                current && !plan.isCurrent && plan.currency === current.currency
                  ? monthly - planMonthlyAmount(current)
                  : null;
              return (
                <tr
                  key={plan.id}
                  className={`border-t border-[var(--border)] ${
                    plan.isCurrent ? "bg-[var(--warn-bg)] font-semibold" : ""
                  }`}
                >
                  <td className="px-1 py-2 align-top break-words">
                    {plan.planName}
                    {plan.isCurrent && (
                      <span className="ml-1.5 inline-block rounded-full bg-[var(--accent)] px-2 py-0.5 align-middle text-[10px] font-bold whitespace-nowrap text-[var(--on-accent)]">
                        現在の契約
                      </span>
                    )}
                    {plan.note && (
                      <span className="mt-0.5 block text-[11px] font-normal text-[var(--dim)]">
                        {plan.note}
                      </span>
                    )}
                  </td>
                  <td className="px-1 py-2 text-right align-top whitespace-nowrap">
                    {formatPlanAmount(plan.amount, plan.currency)}
                    <span className="text-[var(--dim)]">
                      /{plan.cycle === "monthly" ? "月" : "年"}
                    </span>
                  </td>
                  <td className="px-1 py-2 text-right align-top font-semibold whitespace-nowrap">
                    {formatPlanAmount(monthly, plan.currency)}
                  </td>
                  <td className="px-1 py-2 text-right align-top whitespace-nowrap">
                    {plan.isCurrent
                      ? "—"
                      : diff === null
                        ? "—"
                        : `${diff > 0 ? "+" : diff < 0 ? "−" : "±"}${formatPlanAmount(Math.abs(diff), plan.currency)}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </article>
  );
}

function sourceHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

type PlanDraft = {
  planName: string;
  cycle: PlanPrice["cycle"];
  amount: string;
  currency: PlanPrice["currency"];
  note: string;
  isCurrent: boolean;
};

function PlanPriceEditor({
  initial,
  onClose,
  onSaved,
}: {
  initial: PlanService | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [serviceName, setServiceName] = useState(initial?.name ?? "");
  const [checkedDate, setCheckedDate] = useState(
    initial?.checkedDate ??
      new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" }),
  );
  const [sourceText, setSourceText] = useState(
    (initial?.sourceUrls ?? []).join("\n"),
  );
  const [drafts, setDrafts] = useState<PlanDraft[]>(
    initial && initial.plans.length > 0
      ? initial.plans.map((plan) => ({
          planName: plan.planName,
          cycle: plan.cycle,
          amount: String(plan.amount),
          currency: plan.currency,
          note: plan.note,
          isCurrent: plan.isCurrent,
        }))
      : [
          {
            planName: "",
            cycle: "monthly",
            amount: "",
            currency: "JPY",
            note: "",
            isCurrent: false,
          },
        ],
  );
  const [error, setError] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const save = useMutation({
    mutationFn: async (args: {
      serviceName: string;
      checkedDate: string;
      sourceUrls: string[];
      plans: {
        planName: string;
        cycle: PlanPrice["cycle"];
        amount: number;
        currency: PlanPrice["currency"];
        note: string;
        isCurrent: boolean;
      }[];
    }) => await api.updatePlanPrices(args),
    onSuccess: (_data, args) =>
      onSaved(`「${args.serviceName}」のプラン料金を保存しました。`),
    onError: (err) =>
      setError(
        err instanceof Error && err.message
          ? err.message
          : "保存に失敗しました。もう一度お試しください。",
      ),
  });

  const remove = useMutation({
    mutationFn: async () => {
      if (!initial) return { ok: true };
      return await api.deletePlanPrices({ serviceName: initial.name });
    },
    onSuccess: () => onSaved(`「${initial?.name ?? ""}」のプラン料金を削除しました。`),
    onError: () => setError("削除に失敗しました。もう一度お試しください。"),
  });

  const updateDraft = (index: number, patch: Partial<PlanDraft>) =>
    setDrafts((prev) =>
      prev.map((draft, i) => {
        if (patch.isCurrent === true && i !== index) {
          return { ...draft, isCurrent: false };
        }
        return i === index ? { ...draft, ...patch } : draft;
      }),
    );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const name = serviceName.trim();
    if (!name) {
      setError("サービス名を入力してください。");
      return;
    }
    if (!checkedDate) {
      setError("最終確認日を入力してください。");
      return;
    }
    const sourceUrls = sourceText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    for (const url of sourceUrls) {
      let valid = false;
      try {
        const parsed = new URL(url);
        valid = parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        valid = false;
      }
      if (!valid) {
        setError("出典URLは https:// から始まるURLで、1行に1つ入力してください。");
        return;
      }
    }
    const plans: {
      planName: string;
      cycle: PlanPrice["cycle"];
      amount: number;
      currency: PlanPrice["currency"];
      note: string;
      isCurrent: boolean;
    }[] = [];
    for (const draft of drafts) {
      if (!draft.planName.trim() && !draft.amount.trim() && !draft.note.trim()) {
        continue;
      }
      const amount = Number(draft.amount.replace(/[,\s]/g, ""));
      if (!draft.planName.trim()) {
        setError("プラン名を入力してください（空の行は保存されません）。");
        return;
      }
      if (draft.amount.trim() === "" || !Number.isFinite(amount) || amount < 0) {
        setError(`「${draft.planName.trim()}」の料金を0以上の数字で入力してください。`);
        return;
      }
      plans.push({
        planName: draft.planName.trim(),
        cycle: draft.cycle,
        amount,
        currency: draft.currency,
        note: draft.note.trim(),
        isCurrent: draft.isCurrent,
      });
    }
    setError("");
    save.mutate({ serviceName: name, checkedDate, sourceUrls, plans });
  };

  const inputClass =
    "w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-base text-[var(--text)]";
  const labelClass = "block text-sm font-semibold";

  return (
    <div
      className="fixed inset-0 z-20 flex items-end justify-center bg-black/45 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={initial ? `${initial.name}のプラン料金を編集` : "プラン料金のサービスを追加"}
    >
      <form
        onSubmit={submit}
        className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe text-[var(--text)] shadow-xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {initial ? `${initial.name}のプラン料金` : "プラン料金を追加"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="rounded-full bg-[var(--bg)] px-3.5 py-1.5 text-sm font-medium"
          >
            閉じる
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {!initial && (
            <div>
              <label htmlFor="plan-service-name" className={labelClass}>
                サービス名
              </label>
              <input
                id="plan-service-name"
                aria-label="サービス名"
                {...FIELDS.updatePlanPrices.serviceName}
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                placeholder="例: ChatGPT、Claude"
                className={`${inputClass} mt-1.5`}
              />
            </div>
          )}
          <div>
            <label htmlFor="plan-checked-date" className={labelClass}>
              最終確認日
            </label>
            <input
              id="plan-checked-date"
              type="date"
              aria-label="最終確認日"
              value={checkedDate}
              onChange={(e) => setCheckedDate(e.target.value)}
              className={`${inputClass} mt-1.5 tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="plan-source-urls" className={labelClass}>
              出典URL（1行に1つ）
            </label>
            <textarea
              id="plan-source-urls"
              aria-label="出典URL"
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="https://…"
              rows={2}
              className={`${inputClass} mt-1.5 text-sm`}
            />
          </div>

          <div>
            <span className={labelClass}>プラン</span>
            <div className="mt-2 space-y-3">
              {drafts.map((draft, index) => (
                <fieldset
                  key={index}
                  className="rounded-2xl border border-[var(--border)] p-3.5"
                >
                  <legend className="px-1 text-xs font-semibold text-[var(--dim)]">
                    プラン{index + 1}
                  </legend>
                  <label
                    htmlFor={`plan-name-${index}`}
                    className="block text-xs font-semibold"
                  >
                    プラン名
                  </label>
                  <input
                    id={`plan-name-${index}`}
                    aria-label={`プラン${index + 1}の名前`}
                    value={draft.planName}
                    onChange={(e) =>
                      updateDraft(index, { planName: e.target.value })
                    }
                    placeholder="例: Plus、Pro（月払い）"
                    className={`${inputClass} mt-1`}
                  />
                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    <div>
                      <label
                        htmlFor={`plan-amount-${index}`}
                        className="block text-xs font-semibold"
                      >
                        料金
                      </label>
                      <input
                        id={`plan-amount-${index}`}
                        aria-label={`プラン${index + 1}の料金`}
                        inputMode="decimal"
                        value={draft.amount}
                        onChange={(e) =>
                          updateDraft(index, { amount: e.target.value })
                        }
                        placeholder="3000"
                        className={`${inputClass} mt-1 tabular-nums`}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`plan-currency-${index}`}
                        className="block text-xs font-semibold"
                      >
                        通貨
                      </label>
                      <select
                        id={`plan-currency-${index}`}
                        aria-label={`プラン${index + 1}の通貨`}
                        value={draft.currency}
                        onChange={(e) =>
                          updateDraft(index, {
                            currency: e.target.value as PlanPrice["currency"],
                          })
                        }
                        className={`${inputClass} mt-1`}
                      >
                        <option value="JPY">円</option>
                        <option value="USD">ドル</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor={`plan-cycle-${index}`}
                        className="block text-xs font-semibold"
                      >
                        周期
                      </label>
                      <select
                        id={`plan-cycle-${index}`}
                        aria-label={`プラン${index + 1}の周期`}
                        value={draft.cycle}
                        onChange={(e) =>
                          updateDraft(index, {
                            cycle: e.target.value as PlanPrice["cycle"],
                          })
                        }
                        className={`${inputClass} mt-1`}
                      >
                        <option value="monthly">月額</option>
                        <option value="yearly">年額</option>
                      </select>
                    </div>
                  </div>
                  <label
                    htmlFor={`plan-note-${index}`}
                    className="mt-2.5 block text-xs font-semibold"
                  >
                    補足（任意）
                  </label>
                  <input
                    id={`plan-note-${index}`}
                    aria-label={`プラン${index + 1}の補足`}
                    value={draft.note}
                    onChange={(e) => updateDraft(index, { note: e.target.value })}
                    placeholder="例: 税込、日本では消費税込み$22請求"
                    className={`${inputClass} mt-1`}
                  />
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <label
                      htmlFor={`plan-current-${index}`}
                      className="flex cursor-pointer items-center gap-2 text-sm font-medium"
                    >
                      <input
                        id={`plan-current-${index}`}
                        type="radio"
                        name="plan-current"
                        aria-label={`プラン${index + 1}を現在の契約にする`}
                        checked={draft.isCurrent}
                        onChange={() => updateDraft(index, { isCurrent: true })}
                        style={{ width: 20, height: 20, minHeight: 0 }}
                        className="shrink-0 accent-[var(--accent)]"
                      />
                      現在の契約
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setDrafts((prev) => prev.filter((_, i) => i !== index))
                      }
                      aria-label={`プラン${index + 1}を削除`}
                      className="rounded-full px-3 py-1.5 text-sm font-semibold text-[var(--danger)]"
                    >
                      この行を削除
                    </button>
                  </div>
                </fieldset>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setDrafts((prev) => [
                    ...prev,
                    {
                      planName: "",
                      cycle: "monthly",
                      amount: "",
                      currency: "JPY",
                      note: "",
                      isCurrent: false,
                    },
                  ])
                }
                className="rounded-full border border-[var(--border)] px-4 py-2 text-sm font-semibold"
              >
                ＋ プラン行を追加
              </button>
              {drafts.some((draft) => draft.isCurrent) && (
                <button
                  type="button"
                  onClick={() =>
                    setDrafts((prev) =>
                      prev.map((draft) => ({ ...draft, isCurrent: false })),
                    )
                  }
                  className="rounded-full px-4 py-2 text-sm font-semibold text-[var(--dim)]"
                >
                  現在の契約を解除
                </button>
              )}
            </div>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl bg-[var(--warn-bg)] px-4 py-3 text-sm font-medium"
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={save.isPending}
          className="mt-5 w-full rounded-full bg-[var(--accent)] py-3.5 font-bold text-[var(--on-accent)] disabled:opacity-50"
        >
          {save.isPending ? "保存中…" : "プラン料金を保存"}
        </button>

        {initial &&
          (confirmingDelete ? (
            <div className="mt-4 rounded-2xl bg-[var(--warn-bg)] p-4">
              <p className="text-sm font-medium">
                「{initial.name}」のプラン料金比較を削除しますか？この操作は取り消せません。
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => remove.mutate()}
                  disabled={remove.isPending}
                  className="flex-1 rounded-full bg-[var(--danger)] py-2.5 font-semibold text-white disabled:opacity-50"
                >
                  {remove.isPending ? "削除中…" : "削除する"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="flex-1 rounded-full bg-[var(--surface)] py-2.5 font-semibold"
                >
                  やめる
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="mt-3 w-full rounded-full py-2.5 font-semibold text-[var(--danger)]"
            >
              このサービスの比較を削除
            </button>
          ))}
      </form>
    </div>
  );
}

function PaymentRouteManager({
  paymentRoutes,
  onClose,
  onChanged,
}: {
  paymentRoutes: PaymentRoute[];
  onClose: () => void;
  onChanged: (message: string) => void;
}) {
  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<PaymentRoute["kind"]>("credit_card");
  const [error, setError] = useState("");

  const errorMessage = (err: unknown, fallbackText: string) =>
    err instanceof Error && err.message ? err.message : fallbackText;

  const add = useMutation({
    mutationFn: async () =>
      await api.addPaymentRoute({ name: newName.trim(), kind: newKind }),
    onSuccess: () => {
      const name = newName.trim();
      setNewName("");
      setError("");
      onChanged(`支払い経路「${name}」を追加しました。`);
    },
    onError: (err) =>
      setError(
        errorMessage(err, "支払い経路の追加に失敗しました。もう一度お試しください。"),
      ),
  });

  const submitNew = () => {
    if (!newName.trim()) {
      setError("新しい支払い経路名を入力してください。");
      return;
    }
    setError("");
    add.mutate();
  };

  const inputClass =
    "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-base text-[var(--text)]";

  return (
    <div
      className="fixed inset-0 z-20 flex items-end justify-center bg-black/45 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="支払い経路の登録"
    >
      <div className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe text-[var(--text)] shadow-xl sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">支払い経路の登録</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="rounded-full bg-[var(--bg)] px-3.5 py-1.5 text-sm font-medium"
          >
            閉じる
          </button>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
          クレジットカードの種類やApple経由など、どの経路で払っているかを登録します。
          各サービスの追加・編集画面で選べるようになります。
          経路を削除すると、紐付いていたサービスは未設定に戻ります。
        </p>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl bg-[var(--warn-bg)] px-4 py-3 text-sm font-medium"
          >
            {error}
          </p>
        )}

        <section
          aria-label="新しい支払い経路を追加"
          className="mt-5 rounded-2xl bg-[var(--bg)] p-4"
        >
          <label htmlFor="new-route-name" className="block text-sm font-semibold">
            新しい支払い経路
          </label>
          <input
            id="new-route-name"
            aria-label="新しい支払い経路名"
            {...FIELDS.addPaymentRoute.name}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="例: ダミーカードA、Apple経由、銀行口座振替"
            className={`${inputClass} mt-2`}
          />
          <label
            htmlFor="new-route-kind"
            className="mt-3 block text-sm font-semibold"
          >
            種別
          </label>
          <select
            id="new-route-kind"
            aria-label="新しい支払い経路の種別"
            value={newKind}
            onChange={(e) => setNewKind(e.target.value as PaymentRoute["kind"])}
            className={`${inputClass} mt-1.5`}
          >
            {(
              Object.entries(PAYMENT_ROUTE_KIND_LABELS) as [
                PaymentRoute["kind"],
                string,
              ][]
            ).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={submitNew}
            disabled={add.isPending}
            className="mt-3 w-full rounded-full bg-[var(--accent)] py-3 font-bold text-[var(--on-accent)] disabled:opacity-50"
          >
            {add.isPending ? "追加中…" : "この支払い経路を追加"}
          </button>
        </section>

        {paymentRoutes.length === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--dim)]">
            まだ支払い経路がありません。上の欄から追加してください。
          </p>
        ) : (
          <ul className="mt-5 space-y-3">
            {paymentRoutes.map((route) => (
              <PaymentRouteRow
                key={route.id}
                route={route}
                onChanged={(message) => {
                  setError("");
                  onChanged(message);
                }}
                onError={(message) => setError(message)}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function PaymentRouteRow({
  route,
  onChanged,
  onError,
}: {
  route: PaymentRoute;
  onChanged: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [name, setName] = useState(route.name);
  const [kind, setKind] = useState<PaymentRoute["kind"]>(route.kind);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const dirty = name.trim() !== route.name || kind !== route.kind;

  const save = useMutation({
    mutationFn: async () =>
      await api.updatePaymentRoute({ id: route.id, name: name.trim(), kind }),
    onSuccess: () =>
      onChanged(
        name.trim() !== route.name
          ? `支払い経路「${route.name}」を「${name.trim()}」に変更しました。`
          : `支払い経路「${route.name}」の種別を変更しました。`,
      ),
    onError: (err) =>
      onError(
        err instanceof Error && err.message
          ? err.message
          : "支払い経路の変更に失敗しました。もう一度お試しください。",
      ),
  });

  const remove = useMutation({
    mutationFn: async () => await api.deletePaymentRoute({ id: route.id }),
    onSuccess: ({ unsetCount }) =>
      onChanged(
        unsetCount > 0
          ? `支払い経路「${route.name}」を削除し、${unsetCount}件を未設定に戻しました。`
          : `支払い経路「${route.name}」を削除しました。`,
      ),
    onError: (err) =>
      onError(
        err instanceof Error && err.message
          ? err.message
          : "支払い経路の削除に失敗しました。もう一度お試しください。",
      ),
  });

  const submitSave = () => {
    if (!name.trim()) {
      onError("支払い経路名を入力してください。");
      return;
    }
    save.mutate();
  };

  return (
    <li className="rounded-2xl border border-[var(--border)] p-4">
      <div className="flex items-center gap-2.5">
        <label className="sr-only" htmlFor={`route-name-${route.id}`}>
          {route.name}の名前
        </label>
        <input
          id={`route-name-${route.id}`}
          aria-label={`${route.name}の名前`}
          {...FIELDS.addPaymentRoute.name}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-base font-medium"
        />
        <span className="shrink-0 text-sm tabular-nums text-[var(--dim)]">
          {route.subscriptionCount}件
        </span>
      </div>
      <label
        htmlFor={`route-kind-${route.id}`}
        className="mt-3 block text-sm font-semibold"
      >
        種別
      </label>
      <select
        id={`route-kind-${route.id}`}
        aria-label={`${route.name}の種別`}
        value={kind}
        onChange={(e) => setKind(e.target.value as PaymentRoute["kind"])}
        className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-base"
      >
        {(
          Object.entries(PAYMENT_ROUTE_KIND_LABELS) as [
            PaymentRoute["kind"],
            string,
          ][]
        ).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={submitSave}
          disabled={!dirty || save.isPending}
          aria-label={`${route.name}の変更を保存`}
          className="flex-1 rounded-full bg-[var(--accent)] py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-40"
        >
          {save.isPending ? "保存中…" : "変更を保存"}
        </button>
        <button
          type="button"
          onClick={() => setConfirmingDelete(true)}
          aria-label={`${route.name}を削除`}
          className="rounded-full px-4 py-2.5 font-semibold text-[var(--danger)]"
        >
          削除
        </button>
      </div>
      {confirmingDelete && (
        <div className="mt-3 rounded-2xl bg-[var(--warn-bg)] p-4">
          <p className="text-sm font-medium">
            支払い経路「{route.name}」を削除しますか？
            {route.subscriptionCount > 0
              ? `紐付いている${route.subscriptionCount}件は未設定に戻ります。`
              : "紐付いているサービスはありません。"}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => remove.mutate()}
              disabled={remove.isPending}
              className="flex-1 rounded-full bg-[var(--danger)] py-2.5 font-semibold text-white disabled:opacity-50"
            >
              {remove.isPending ? "削除中…" : "削除する"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="flex-1 rounded-full bg-[var(--surface)] py-2.5 font-semibold"
            >
              やめる
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function ServiceIcon({
  name,
  color,
  iconUrl,
  sizeClass,
}: {
  name: string;
  color: string;
  iconUrl: string | null;
  sizeClass: string;
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [iconUrl]);
  if (iconUrl && !broken) {
    return (
      <img
        src={iconUrl}
        alt=""
        aria-hidden
        onError={() => setBroken(true)}
        className={`${sizeClass} shrink-0 border border-[var(--border)] bg-white object-contain`}
      />
    );
  }
  const initial = [...name.trim()][0]?.toUpperCase() ?? "?";
  return (
    <span
      aria-hidden
      className={`${sizeClass} flex shrink-0 items-center justify-center font-bold`}
      style={{ backgroundColor: color, color: readableOnColor(color) }}
    >
      {initial}
    </span>
  );
}

function FilterChip({
  label,
  color,
  selected,
  onClick,
}: {
  label: string;
  color?: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium ${
        selected
          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
          : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
      }`}
    >
      {color && (
        <span
          aria-hidden
          className="inline-block h-2 w-2 rounded-full"
          style={{
            backgroundColor: color,
            boxShadow: selected ? "0 0 0 1.5px rgba(255,255,255,0.85)" : undefined,
          }}
        />
      )}
      {label}
    </button>
  );
}

function SubscriptionRow({
  sub,
  onEdit,
}: {
  sub: Subscription;
  onEdit: () => void;
}) {
  const next = nextRenewal(sub);
  const days = next ? daysUntil(next) : null;
  const expired = isExpired(sub);
  const soon =
    sub.status === "active" && days !== null && days >= 0 && days <= 7;
  const inactive = sub.status !== "active";
  const hasFooter = Boolean(sub.paymentRoute || sub.contractUrl);
  return (
    <li
      className={`rounded-2xl bg-[var(--surface)] shadow-sm ${
        inactive ? "opacity-60" : ""
      }`}
    >
      <button
        type="button"
        onClick={onEdit}
        aria-label={`${sub.name}を編集`}
        className={`block w-full p-4 text-left ${hasFooter ? "pb-1.5" : ""}`}
      >
        <span className="flex items-start justify-between gap-3">
          <ServiceIcon
            name={sub.name}
            color={sub.categoryColor}
            iconUrl={sub.iconUrl}
            sizeClass="h-11 w-11 rounded-xl p-1 text-lg"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-bold">{sub.name}</span>
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span
                className="rounded-full px-2 py-0.5 text-xs font-semibold"
                style={{
                  backgroundColor: sub.categoryColor,
                  color: readableOnColor(sub.categoryColor),
                }}
              >
                {sub.category}
              </span>
              <span className="rounded-full bg-[var(--bg)] px-2 py-0.5 text-xs font-medium text-[var(--dim)]">
                {sub.cycle === "monthly" ? "月額" : "年額"}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                  sub.autoRenew
                    ? "bg-[var(--bg)] text-[var(--dim)]"
                    : "bg-[var(--warn-bg)] text-[var(--warn)]"
                }`}
              >
                {sub.autoRenew ? "自動更新" : "自動更新なし"}
              </span>
              {inactive && (
                <span className="rounded-full bg-[var(--bg)] px-2 py-0.5 text-xs font-semibold text-[var(--dim)]">
                  {STATUS_LABELS[sub.status]}
                </span>
              )}
              {expired && (
                <span className="rounded-full bg-[var(--warn-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--warn)]">
                  期限切れ
                </span>
              )}
            </span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-lg font-bold tabular-nums">
              {formatYen(sub.amount)}
              <span className="text-xs font-medium text-[var(--dim)]">
                /{sub.cycle === "monthly" ? "月" : "年"}
              </span>
            </span>
            {sub.cycle === "yearly" && (
              <span className="block text-xs tabular-nums text-[var(--dim)]">
                月換算 {formatYen(monthlyAmount(sub))}
              </span>
            )}
          </span>
        </span>
        <span
          className={`mt-2.5 block text-sm tabular-nums ${
            soon || expired
              ? "font-semibold text-[var(--warn)]"
              : "text-[var(--dim)]"
          }`}
        >
          {`${sub.autoRenew ? "次回更新" : "期限"} ${renewalLabel(sub)}`}
          {soon && (sub.autoRenew ? "・まもなく更新" : "・まもなく期限")}
        </span>
        {sub.memo && (
          <span className="mt-1 block text-sm text-[var(--dim)]">{sub.memo}</span>
        )}
      </button>
      {hasFooter && (
        <div className="flex items-center justify-between gap-3 px-4 pb-3">
          {sub.paymentRoute ? (
            <span className="min-w-0 truncate text-xs text-[var(--dim)]">
              支払い:{" "}
              <span className="font-semibold text-[var(--text)]">
                {sub.paymentRoute}
              </span>
            </span>
          ) : (
            <span aria-hidden />
          )}
          {sub.contractUrl && (
            <a
              href={sub.contractUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`${sub.name}の契約画面を開く`}
              className="flex shrink-0 items-center gap-1 rounded-full bg-[var(--bg)] px-3 py-1.5 text-xs font-semibold"
            >
              契約画面
              <svg
                aria-hidden
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M7 17L17 7M9 7h8v8" />
              </svg>
            </a>
          )}
        </div>
      )}
    </li>
  );
}

function SubscriptionForm({
  initial,
  categories,
  paymentRoutes,
  onClose,
  onSaved,
}: {
  initial: Subscription | null;
  categories: Category[];
  paymentRoutes: PaymentRoute[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [categoryId, setCategoryId] = useState<number>(
    initial?.categoryId ?? categories[0]?.id ?? 0,
  );
  const selectedCategory =
    categories.find((c) => c.id === categoryId) ?? categories[0];
  const [cycle, setCycle] = useState<Subscription["cycle"]>(initial?.cycle ?? "monthly");
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [renewalDate, setRenewalDate] = useState(initial?.renewalDate ?? "");
  const [status, setStatus] = useState<Subscription["status"]>(initial?.status ?? "active");
  const [autoRenew, setAutoRenew] = useState(initial?.autoRenew ?? true);
  const [paymentRouteId, setPaymentRouteId] = useState<number | null>(
    initial?.paymentRouteId ?? null,
  );
  const [contractUrl, setContractUrl] = useState(initial?.contractUrl ?? "");
  const [memo, setMemo] = useState(initial?.memo ?? "");
  const [error, setError] = useState("");

  type IconInfo = { url: string; blobKey: string; domain: string | null };
  const [icon, setIcon] = useState<IconInfo | null>(
    initial?.iconUrl && initial.iconBlobKey
      ? { url: initial.iconUrl, blobKey: initial.iconBlobKey, domain: initial.iconDomain }
      : null,
  );
  const [iconStatus, setIconStatus] = useState<
    "idle" | "loading" | "found" | "notfound" | "cleared"
  >(initial?.iconBlobKey ? "found" : "idle");
  const [iconForName, setIconForName] = useState(initial?.name ?? "");
  const searchedForRef = useRef<string | null>(
    initial?.iconBlobKey ? initial.name : null,
  );
  const iconRequestRef = useRef(0);

  const fetchIcon = (forName: string) => {
    const requestId = ++iconRequestRef.current;
    setIconStatus("loading");
    api
      .findIcon({ name: forName })
      .then((result) => {
        if (iconRequestRef.current !== requestId) return;
        setIconForName(forName);
        if (result.iconUrl && result.iconBlobKey) {
          setIcon({
            url: result.iconUrl,
            blobKey: result.iconBlobKey,
            domain: result.iconDomain,
          });
          setIconStatus("found");
        } else {
          setIcon(null);
          setIconStatus("notfound");
        }
      })
      .catch(() => {
        if (iconRequestRef.current !== requestId) return;
        setIconForName(forName);
        setIcon(null);
        setIconStatus("notfound");
      });
  };

  useEffect(() => {
    const trimmed = name.trim();
    if (trimmed.length < 2) return;
    if (searchedForRef.current === trimmed) return;
    const timer = setTimeout(() => {
      searchedForRef.current = trimmed;
      fetchIcon(trimmed);
    }, 700);
    return () => clearTimeout(timer);
  }, [name]);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const save = useMutation({
    mutationFn: async (fields: {
      name: string;
      categoryId: number;
      cycle: Subscription["cycle"];
      amount: number;
      renewalDate: string | null;
      status: Subscription["status"];
      autoRenew: boolean;
      paymentRouteId: number | null;
      contractUrl: string | null;
      memo: string;
      iconBlobKey?: string | null;
      iconDomain?: string | null;
    }) =>
      initial
        ? await api.updateSubscription({ id: initial.id, ...fields })
        : await api.addSubscription(fields),
    onSuccess: (_data, fields) =>
      onSaved(
        initial
          ? `「${fields.name}」を更新しました。`
          : `「${fields.name}」を登録しました。`,
      ),
    onError: () => setError("保存に失敗しました。もう一度お試しください。"),
  });

  const remove = useMutation({
    mutationFn: async () => {
      if (!initial) return { ok: true };
      return await api.deleteSubscription({ id: initial.id });
    },
    onSuccess: () => onSaved(`「${initial?.name ?? ""}」を削除しました。`),
    onError: () => setError("削除に失敗しました。もう一度お試しください。"),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("サービス名を入力してください。");
      return;
    }
    const amountValue = Number(amount.replace(/[,\s]/g, ""));
    if (amount.trim() === "" || !Number.isFinite(amountValue) || amountValue < 0) {
      setError("金額を0以上の数字で入力してください。");
      return;
    }
    const trimmedContractUrl = contractUrl.trim();
    if (trimmedContractUrl) {
      let valid = false;
      try {
        const url = new URL(trimmedContractUrl);
        valid = url.protocol === "http:" || url.protocol === "https:";
      } catch {
        valid = false;
      }
      if (!valid) {
        setError("契約画面URLは https:// から始まるURLで入力してください。");
        return;
      }
    }
    setError("");
    const trimmedName = name.trim();
    const iconFields =
      iconForName === trimmedName && iconStatus === "found" && icon
        ? { iconBlobKey: icon.blobKey, iconDomain: icon.domain }
        : iconForName === trimmedName &&
            (iconStatus === "notfound" || iconStatus === "cleared")
          ? { iconBlobKey: null, iconDomain: null }
          : {};
    save.mutate({
      name: trimmedName,
      categoryId: selectedCategory?.id ?? categoryId,
      cycle,
      amount: Math.round(amountValue),
      renewalDate: renewalDate || null,
      status,
      autoRenew,
      paymentRouteId,
      contractUrl: trimmedContractUrl || null,
      memo: memo.trim(),
      ...iconFields,
    });
  };

  const inputClass =
    "w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-base text-[var(--text)]";
  const labelClass = "block text-sm font-semibold";

  return (
    <div
      className="fixed inset-0 z-20 flex items-end justify-center bg-black/45 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={initial ? "サービスを編集" : "サービスを追加"}
    >
      <form
        onSubmit={submit}
        className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe text-[var(--text)] shadow-xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {initial ? "サービスを編集" : "サービスを追加"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="rounded-full bg-[var(--bg)] px-3.5 py-1.5 text-sm font-medium"
          >
            閉じる
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor="sub-name" className={labelClass}>
              サービス名
            </label>
            <input
              id="sub-name"
              {...FIELDS.addSubscription.name}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例: Netflix、iCloud+、ChatGPT"
              className={`${inputClass} mt-1.5`}
            />
            <div className="mt-2.5 flex items-center gap-3 rounded-xl bg-[var(--bg)] px-3 py-2.5">
              <ServiceIcon
                name={name.trim() || "?"}
                color={selectedCategory?.color ?? "#78716c"}
                iconUrl={iconStatus === "cleared" ? null : (icon?.url ?? null)}
                sizeClass="h-10 w-10 rounded-xl p-1 text-base"
              />
              <p className="min-w-0 flex-1 text-sm text-[var(--dim)]" role="status">
                {iconStatus === "loading"
                  ? "アイコンを探しています…"
                  : iconStatus === "found" && icon
                    ? `${icon.domain ?? "公式サイト"} のアイコン`
                    : iconStatus === "notfound"
                      ? "アイコンが見つかりませんでした。頭文字で表示します。"
                      : iconStatus === "cleared"
                        ? "アイコンなし（頭文字で表示）"
                        : "サービス名を入れると、アイコンを自動で探します。"}
              </p>
              <span className="flex shrink-0 flex-col gap-1">
                <button
                  type="button"
                  disabled={name.trim().length < 2 || iconStatus === "loading"}
                  onClick={() => {
                    const trimmed = name.trim();
                    searchedForRef.current = trimmed;
                    fetchIcon(trimmed);
                  }}
                  className="rounded-full bg-[var(--surface)] px-3 py-1 text-xs font-semibold disabled:opacity-50"
                >
                  {iconStatus === "found" ? "再取得" : "アイコンを探す"}
                </button>
                {iconStatus === "found" && (
                  <button
                    type="button"
                    onClick={() => {
                      searchedForRef.current = name.trim();
                      setIconForName(name.trim());
                      setIcon(null);
                      setIconStatus("cleared");
                    }}
                    className="rounded-full px-3 py-1 text-xs font-semibold text-[var(--dim)]"
                  >
                    使わない
                  </button>
                )}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sub-category" className={labelClass}>
                分類
              </label>
              <select
                id="sub-category"
                value={selectedCategory?.id ?? ""}
                onChange={(e) => setCategoryId(Number(e.target.value))}
                className={`${inputClass} mt-1.5`}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sub-status" className={labelClass}>
                状態
              </label>
              <select
                id="sub-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as Subscription["status"])}
                className={`${inputClass} mt-1.5`}
              >
                <option value="active">契約中</option>
                <option value="paused">停止・解約</option>
              </select>
            </div>
          </div>

          <div>
            <span className={labelClass}>支払い周期</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2" role="group" aria-label="支払い周期">
              {(
                [
                  ["monthly", "月額（毎月）"],
                  ["yearly", "年額（毎年）"],
                ] as [Subscription["cycle"], string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={cycle === value}
                  onClick={() => setCycle(value)}
                  className={`rounded-xl border px-3 py-2.5 font-semibold ${
                    cycle === value
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
                      : "border-[var(--border)] bg-[var(--bg)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <label
            htmlFor="sub-auto-renew"
            className="flex cursor-pointer items-start gap-3 rounded-xl bg-[var(--bg)] px-3.5 py-3"
          >
            <input
              id="sub-auto-renew"
              type="checkbox"
              aria-label="自動更新"
              checked={autoRenew}
              onChange={(e) => setAutoRenew(e.target.checked)}
              style={{ width: 20, height: 20, minHeight: 0 }}
              className="mt-0.5 shrink-0 accent-[var(--accent)]"
            />
            <span>
              <span className="block text-sm font-semibold">自動更新</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-[var(--dim)]">
                {autoRenew
                  ? "更新日に自動で課金されて継続します。"
                  : "自動では更新されません。期限が来たら終了します（続ける場合は手動で再契約）。"}
              </span>
            </span>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sub-amount" className={labelClass}>
                金額（円{cycle === "monthly" ? "／月" : "／年"}）
              </label>
              <input
                id="sub-amount"
                inputMode="numeric"
                {...FIELDS.addSubscription.amount}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="例: 1490"
                className={`${inputClass} mt-1.5 tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="sub-renewal" className={labelClass}>
                {autoRenew ? "次回更新日" : "期限（終了日）"}
              </label>
              <input
                id="sub-renewal"
                type="date"
                value={renewalDate}
                onChange={(e) => setRenewalDate(e.target.value)}
                className={`${inputClass} mt-1.5 tabular-nums`}
              />
            </div>
          </div>
          <p className="-mt-2 text-xs leading-relaxed text-[var(--dim)]">
            {autoRenew
              ? "更新日が分からなければ空欄で大丈夫です。過ぎた日付を入れても、次回分にくり上げて表示します。"
              : "期限が分からなければ空欄で大丈夫です。期限を過ぎると「期限切れ」と表示します。"}
            {renewalDate && (
              <button
                type="button"
                onClick={() => setRenewalDate("")}
                className="ml-2 font-semibold text-[var(--accent)] underline"
              >
                未設定にする
              </button>
            )}
          </p>

          <div>
            <label htmlFor="sub-payment-route" className={labelClass}>
              支払い経路（任意）
            </label>
            <select
              id="sub-payment-route"
              aria-label="支払い経路"
              value={paymentRouteId ?? ""}
              onChange={(e) =>
                setPaymentRouteId(
                  e.target.value === "" ? null : Number(e.target.value),
                )
              }
              className={`${inputClass} mt-1.5`}
            >
              <option value="">未設定</option>
              {paymentRoutes.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.name}（{PAYMENT_ROUTE_KIND_LABELS[route.kind]}）
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]">
              {paymentRoutes.length === 0
                ? "支払い経路は、右上のメニューの「支払い経路の登録」から追加できます。"
                : "新しい経路は、右上のメニューの「支払い経路の登録」から追加できます。"}
            </p>
          </div>

          <div>
            <label htmlFor="sub-contract-url" className={labelClass}>
              契約画面URL（任意）
            </label>
            <input
              id="sub-contract-url"
              type="url"
              inputMode="url"
              aria-label="契約画面URL"
              {...FIELDS.addSubscription.contractUrl}
              value={contractUrl}
              onChange={(e) => setContractUrl(e.target.value)}
              placeholder="例: https://example.com/account"
              className={`${inputClass} mt-1.5`}
            />
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]">
              マイページや契約管理ページのURLを入れると、一覧の行から開けるようになります。
            </p>
          </div>

          <div>
            <label htmlFor="sub-memo" className={labelClass}>
              メモ（任意）
            </label>
            <input
              id="sub-memo"
              {...FIELDS.addSubscription.memo}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="例: 家族プラン、年払い割引あり"
              className={`${inputClass} mt-1.5`}
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-[var(--warn-bg)] px-4 py-3 text-sm font-medium">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={save.isPending}
          className="mt-5 w-full rounded-full bg-[var(--accent)] py-3.5 font-bold text-[var(--on-accent)] disabled:opacity-50"
        >
          {save.isPending ? "保存中…" : initial ? "変更を保存" : "登録する"}
        </button>

        {initial &&
          (confirmingDelete ? (
            <div className="mt-4 rounded-2xl bg-[var(--warn-bg)] p-4">
              <p className="text-sm font-medium">
                「{initial.name}」を削除しますか？この操作は取り消せません。
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => remove.mutate()}
                  disabled={remove.isPending}
                  className="flex-1 rounded-full bg-[var(--danger)] py-2.5 font-semibold text-white disabled:opacity-50"
                >
                  {remove.isPending ? "削除中…" : "削除する"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="flex-1 rounded-full bg-[var(--surface)] py-2.5 font-semibold"
                >
                  やめる
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="mt-3 w-full rounded-full py-2.5 font-semibold text-[var(--danger)]"
            >
              このサービスを削除
            </button>
          ))}
      </form>
    </div>
  );
}

function CategoryManager({
  categories,
  onClose,
  onChanged,
  onDeleted,
}: {
  categories: Category[];
  onClose: () => void;
  onChanged: (message: string) => void;
  onDeleted: (deletedId: number) => void;
}) {
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState<string>("#0f766e");
  const [error, setError] = useState("");
  const fallback = categories.find((c) => c.isFallback);

  const errorMessage = (err: unknown, fallbackText: string) =>
    err instanceof Error && err.message ? err.message : fallbackText;

  const add = useMutation({
    mutationFn: async () =>
      await api.addCategory({ name: newName.trim(), color: newColor }),
    onSuccess: () => {
      const name = newName.trim();
      setNewName("");
      setError("");
      onChanged(`分類「${name}」を追加しました。`);
    },
    onError: (err) =>
      setError(errorMessage(err, "分類の追加に失敗しました。もう一度お試しください。")),
  });

  const submitNew = () => {
    if (!newName.trim()) {
      setError("新しい分類名を入力してください。");
      return;
    }
    setError("");
    add.mutate();
  };

  return (
    <div
      className="fixed inset-0 z-20 flex items-end justify-center bg-black/45 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="分類を編集"
    >
      <div className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe text-[var(--text)] shadow-xl sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">分類を編集</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="rounded-full bg-[var(--bg)] px-3.5 py-1.5 text-sm font-medium"
          >
            閉じる
          </button>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
          名前や色を変えると、その分類のサービスすべてに反映されます。
          分類を削除すると、所属サービスは
          {fallback ? `「${fallback.name}」` : "受け皿の分類"}へ移ります。
        </p>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl bg-[var(--warn-bg)] px-4 py-3 text-sm font-medium"
          >
            {error}
          </p>
        )}

        
        <section
          aria-label="新しい分類を追加"
          className="mt-5 rounded-2xl bg-[var(--bg)] p-4"
        >
          <label htmlFor="new-category-name" className="block text-sm font-semibold">
            新しい分類
          </label>
          <div className="mt-2 flex items-center gap-2.5">
            <span
              aria-hidden
              className="h-6 w-6 shrink-0 rounded-full"
              style={{ backgroundColor: newColor }}
            />
            <input
              id="new-category-name"
              aria-label="新しい分類名"
              {...FIELDS.addCategory.name}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="例: クレジットカード、保険"
              className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-base"
            />
          </div>
          <ColorPicker
            labelPrefix="新しい分類"
            color={newColor}
            onChange={setNewColor}
          />
          <button
            type="button"
            onClick={submitNew}
            disabled={add.isPending}
            className="mt-3 w-full rounded-full bg-[var(--accent)] py-3 font-bold text-[var(--on-accent)] disabled:opacity-50"
          >
            {add.isPending ? "追加中…" : "この分類を追加"}
          </button>
        </section>

        
        {categories.length === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--dim)]">読み込み中…</p>
        ) : (
          <ul className="mt-5 space-y-3">
            {categories.map((category) => (
              <CategoryRow
                key={category.id}
                category={category}
                fallbackName={fallback?.name ?? "その他"}
                onChanged={(message) => {
                  setError("");
                  onChanged(message);
                }}
                onDeleted={onDeleted}
                onError={(message) => setError(message)}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function CategoryRow({
  category,
  fallbackName,
  onChanged,
  onDeleted,
  onError,
}: {
  category: Category;
  fallbackName: string;
  onChanged: (message: string) => void;
  onDeleted: (deletedId: number) => void;
  onError: (message: string) => void;
}) {
  const [name, setName] = useState(category.name);
  const [color, setColor] = useState(category.color);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const dirty =
    name.trim() !== category.name ||
    color.toLowerCase() !== category.color.toLowerCase();

  const save = useMutation({
    mutationFn: async () =>
      await api.updateCategory({ id: category.id, name: name.trim(), color }),
    onSuccess: () =>
      onChanged(
        name.trim() !== category.name
          ? `分類「${category.name}」を「${name.trim()}」に変更しました。`
          : `分類「${category.name}」の色を変更しました。`,
      ),
    onError: (err) =>
      onError(
        err instanceof Error && err.message
          ? err.message
          : "分類の変更に失敗しました。もう一度お試しください。",
      ),
  });

  const remove = useMutation({
    mutationFn: async () => await api.deleteCategory({ id: category.id }),
    onSuccess: ({ movedCount, fallbackName: movedTo }) => {
      onDeleted(category.id);
      onChanged(
        movedCount > 0
          ? `分類「${category.name}」を削除し、${movedCount}件を「${movedTo}」へ移しました。`
          : `分類「${category.name}」を削除しました。`,
      );
    },
    onError: (err) =>
      onError(
        err instanceof Error && err.message
          ? err.message
          : "分類の削除に失敗しました。もう一度お試しください。",
      ),
  });

  const submitSave = () => {
    if (!name.trim()) {
      onError("分類名を入力してください。");
      return;
    }
    save.mutate();
  };

  return (
    <li className="rounded-2xl border border-[var(--border)] p-4">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden
          className="h-6 w-6 shrink-0 rounded-full"
          style={{ backgroundColor: color }}
        />
        <label className="sr-only" htmlFor={`category-name-${category.id}`}>
          {category.name}の名前
        </label>
        <input
          id={`category-name-${category.id}`}
          aria-label={`${category.name}の名前`}
          {...FIELDS.addCategory.name}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-base font-medium"
        />
        <span className="shrink-0 text-sm tabular-nums text-[var(--dim)]">
          {category.subscriptionCount}件
        </span>
      </div>
      <ColorPicker
        labelPrefix={category.name}
        color={color}
        onChange={setColor}
      />
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={submitSave}
          disabled={!dirty || save.isPending}
          aria-label={`${category.name}の変更を保存`}
          className="flex-1 rounded-full bg-[var(--accent)] py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-40"
        >
          {save.isPending ? "保存中…" : "変更を保存"}
        </button>
        {category.isFallback ? (
          <span className="px-2 text-xs leading-snug text-[var(--dim)]">
            削除時の移動先のため
            <br />
            削除できません
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmingDelete(true)}
            aria-label={`${category.name}を削除`}
            className="rounded-full px-4 py-2.5 font-semibold text-[var(--danger)]"
          >
            削除
          </button>
        )}
      </div>
      {confirmingDelete && (
        <div className="mt-3 rounded-2xl bg-[var(--warn-bg)] p-4">
          <p className="text-sm font-medium">
            分類「{category.name}」を削除しますか？
            {category.subscriptionCount > 0
              ? `所属する${category.subscriptionCount}件は「${fallbackName}」へ移ります。`
              : "所属するサービスはありません。"}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => remove.mutate()}
              disabled={remove.isPending}
              className="flex-1 rounded-full bg-[var(--danger)] py-2.5 font-semibold text-white disabled:opacity-50"
            >
              {remove.isPending ? "削除中…" : "削除する"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="flex-1 rounded-full bg-[var(--surface)] py-2.5 font-semibold"
            >
              やめる
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function ColorPicker({
  labelPrefix,
  color,
  onChange,
}: {
  labelPrefix: string;
  color: string;
  onChange: (color: string) => void;
}) {
  return (
    <div className="mt-3">
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label={`${labelPrefix}の色`}
      >
        {CATEGORY_COLOR_PALETTE.map((paletteColor) => {
          const selected = color.toLowerCase() === paletteColor;
          return (
            <button
              key={paletteColor}
              type="button"
              aria-label={`${labelPrefix}の色を ${paletteColor} にする`}
              aria-pressed={selected}
              onClick={() => onChange(paletteColor)}
              className={`h-8 w-8 shrink-0 rounded-full border border-black/10 ${
                selected
                  ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--surface)]"
                  : ""
              }`}
              style={{ backgroundColor: paletteColor }}
            />
          );
        })}
        <label className="ml-1 flex items-center gap-2 text-sm text-[var(--dim)]">
          自由な色
          <input
            type="color"
            aria-label={`${labelPrefix}の自由な色`}
            value={color}
            onChange={(e) => onChange(e.target.value)}
            className="h-9 w-12 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5"
          />
        </label>
      </div>
    </div>
  );
}
