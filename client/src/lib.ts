import type { ApiResponse } from "./api";
import type { api } from "./api";

export type Subscription = ApiResponse<
  typeof api,
  "listSubscriptions"
>["subscriptions"][number];

export type Category = ApiResponse<
  typeof api,
  "listCategories"
>["categories"][number];

export type PaymentRoute = ApiResponse<
  typeof api,
  "listPaymentRoutes"
>["paymentRoutes"][number];

export type PlanService = ApiResponse<
  typeof api,
  "listPlanPrices"
>["services"][number];

export type PlanPrice = PlanService["plans"][number];

export function formatPlanAmount(amount: number, currency: PlanPrice["currency"]): string {
  if (currency === "JPY") return formatYen(amount);
  const rounded = Math.round(amount * 100) / 100;
  const text = Number.isInteger(rounded)
    ? rounded.toLocaleString("en-US")
    : rounded.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
  return `$${text}`;
}

export function planMonthlyAmount(plan: PlanPrice): number {
  return plan.cycle === "monthly" ? plan.amount : plan.amount / 12;
}

export const PAYMENT_ROUTE_KIND_LABELS: Record<PaymentRoute["kind"], string> =
  {
    credit_card: "クレジットカード",
    apple: "Apple経由",
    other: "その他",
  };

export function shortPaymentRouteName(name: string | null): string {
  if (!name) return "—";
  if (name === "Apple経由") return "Apple";
  if (name.startsWith("ダミーカードA")) return "ダミーカードA";
  if (name.startsWith("ダミーカードB")) return "ダミーカードB";
  if (name.startsWith("ダミーカードB")) return "ダミーカードB";
  const shortened = name
    .replace(/クレジットカード$/, "")
    .replace(/ゴールドカード$/, "")
    .replace(/カード$/, "")
    .replace(/経由$/, "");
  return shortened || name;
}

export const CATEGORY_COLOR_PALETTE = [
  "#c2410c",
  "#b91c1c",
  "#be185d",
  "#a21caf",
  "#7c3aed",
  "#3730a3",
  "#1d4ed8",
  "#0369a1",
  "#0e7490",
  "#0f766e",
  "#15803d",
  "#4d7c0f",
  "#a16207",
  "#b45309",
  "#92400e",
  "#475569",
  "#78716c",
  "#1e2a4a",
] as const;

export function readableOnColor(hex: string): string {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (!match?.[1]) return "#ffffff";
  const value = Number.parseInt(match[1], 16);
  const r = (value >> 16) & 0xff;
  const g = (value >> 8) & 0xff;
  const b = value & 0xff;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#1e2a4a" : "#ffffff";
}

export const STATUS_LABELS: Record<Subscription["status"], string> = {
  active: "契約中",
  paused: "停止・解約",
};

export function monthlyAmount(sub: Subscription): number {
  return sub.cycle === "monthly" ? sub.amount : sub.amount / 12;
}

export function formatYen(value: number): string {
  return `¥${Math.round(value).toLocaleString("ja-JP")}`;
}

function parseDate(value: string): Date {
  return new Date(`${value}T00:00:00`);
}

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function nextRenewal(sub: Subscription): Date | null {
  if (!sub.renewalDate) return null;
  const base = parseDate(sub.renewalDate);
  if (Number.isNaN(base.getTime())) return null;
  if (!sub.autoRenew) return base;
  const today = startOfToday();
  if (base >= today) return base;

  const day = base.getDate();
  const stepMonths = sub.cycle === "monthly" ? 1 : 12;
  let cursor = new Date(base.getFullYear(), base.getMonth(), 1);
  for (let i = 0; i < 1200; i += 1) {
    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + stepMonths, 1);
    const lastDay = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const candidate = new Date(
      cursor.getFullYear(),
      cursor.getMonth(),
      Math.min(day, lastDay),
    );
    if (candidate >= today) return candidate;
  }
  return null;
}

export function daysUntil(date: Date): number {
  const ms = date.getTime() - startOfToday().getTime();
  return Math.round(ms / 86_400_000);
}

export function isExpired(sub: Subscription): boolean {
  if (sub.status !== "active" || sub.autoRenew) return false;
  const next = nextRenewal(sub);
  return next !== null && daysUntil(next) < 0;
}

export function isCountedInTotal(sub: Subscription): boolean {
  return sub.status === "active" && !isExpired(sub);
}

export function formatDate(date: Date): string {
  const weekday = ["日", "月", "火", "水", "木", "金", "土"][date.getDay()] ?? "";
  return `${date.getMonth() + 1}/${date.getDate()}（${weekday}）`;
}

export function renewalLabel(sub: Subscription): string {
  const next = nextRenewal(sub);
  if (!next) return sub.autoRenew ? "更新日 未設定" : "期限 未設定";
  const days = daysUntil(next);
  if (days < 0) return `${formatDate(next)}・期限切れ`;
  const when =
    days === 0 ? "今日" : days === 1 ? "明日" : `あと${days}日`;
  return `${formatDate(next)}・${when}`;
}
