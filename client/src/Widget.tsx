import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import {
  daysUntil,
  formatYen,
  isCountedInTotal,
  isExpired,
  monthlyAmount,
  nextRenewal,
  readableOnColor,
  type Subscription,
} from "./lib";
import { useWidgetBox, useWidgetSize, WidgetFrame } from "./widget-kit";
import type { WidgetSize } from "./widget-kit";

export function Widget() {
  return (
    <WidgetFrame>
      <WidgetContent />
    </WidgetFrame>
  );
}

function WidgetContent() {
  const size = useWidgetSize();
  const box = useWidgetBox();
  const subs = useQuery({
    queryKey: ["subscriptions"],
    queryFn: () => api.listSubscriptions({}),
  });

  const all = subs.data?.subscriptions ?? [];
  const active = all.filter((s) => s.status === "active");
  const counted = all.filter(isCountedInTotal);
  const expiredCount = all.filter(isExpired).length;
  const monthlyTotal = counted.reduce((sum, s) => sum + monthlyAmount(s), 0);
  const upcoming = active
    .map((sub) => ({ sub, next: nextRenewal(sub) }))
    .filter(
      (x): x is { sub: Subscription; next: Date } =>
        x.next !== null && daysUntil(x.next) >= 0,
    )
    .sort((a, b) => a.next.getTime() - b.next.getTime());

  const compact = size === "small" || size === "watch" || size === "watch_round";
  const dense = size === "medium";
  const rowCount =
    size === "large" ? 6 : dense ? 3 : size === "watch_round" ? 1 : 2;
  const rows = upcoming.slice(0, rowCount);
  const amountText = subs.isPending ? "¥–" : formatYen(monthlyTotal);
  const fontSize = amountFontSize(amountText, box.width, size, box.height);

  return (
    <div
        className="widget-column widget-text widget-fill"
        style={{ gap: dense ? 3 : compact ? 5 : 6, justifyContent: "flex-start" }}
      >
        <div
          className="widget-row"
          style={{ justifyContent: "space-between", gap: 8 }}
        >
          <span
            className="widget-truncate"
            style={{
              fontSize: dense ? 11 : compact ? 11.5 : 12,
              lineHeight: dense ? 1.2 : compact ? 1.25 : 1.3,
              fontWeight: 700,
              letterSpacing: "0.02em",
              color: "var(--widget-dim)",
            }}
          >
            Muse サブスク管理
          </span>
          {!compact && counted.length > 0 && (
            <span
              style={{
                flex: "none",
                fontSize: 11,
                lineHeight: 1.2,
                fontWeight: 600,
                color: "var(--widget-dim)",
              }}
            >
              契約中 {counted.length}件
            </span>
          )}
        </div>

        <div
          className="widget-row"
          style={{
            alignItems: "baseline",
            gap: 3,
            whiteSpace: "nowrap",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <span
            style={{
              fontSize,
              lineHeight: 1.05,
              fontWeight: 700,
              letterSpacing: "-0.02em",
            }}
          >
            {amountText}
          </span>
          <span
            className="widget-dim"
            style={{ fontSize: Math.max(12, Math.round(fontSize * 0.4)), fontWeight: 500 }}
          >
            /Month
          </span>
        </div>

        {subs.isPending ? (
          <p className="widget-note widget-dim" style={{ margin: 0 }}>
            読み込み中…
          </p>
        ) : active.length === 0 ? (
          <p className="widget-note widget-dim" style={{ margin: 0 }}>
            契約中はまだありません
          </p>
        ) : rows.length === 0 ? (
          <p className="widget-note widget-dim" style={{ margin: 0 }}>
            {expiredCount > 0
              ? `期限切れ ${expiredCount}件（合計に含めていません）`
              : "更新日・期限が未設定です"}
          </p>
        ) : (
          <ul
            style={{
              listStyle: "none",
              margin: 0,
              padding: 0,
              flex: size === "large" ? "1 1 0" : undefined,
              display: "flex",
              flexDirection: "column",
              justifyContent: size === "large" ? "space-evenly" : undefined,
            }}
          >
            {rows.map(({ sub, next }) => (
              <li
                key={sub.id}
                className="widget-row"
                style={{
                  gap: compact ? 6 : dense ? 7 : 8,
                  paddingBlock: compact ? 4 : dense ? 2.5 : 6,
                }}
              >
                <ServiceIcon sub={sub} px={compact || dense ? 20 : 26} />
                {compact ? (
                  <span className="widget-column widget-fill" style={{ gap: 0 }}>
                    <span
                      className="widget-truncate"
                      style={{ fontSize: 11.5, lineHeight: 1.35, fontWeight: 700 }}
                    >
                      {sub.name}
                    </span>
                    <Deadline sub={sub} next={next} compact />
                  </span>
                ) : (
                  <>
                    <span
                      className="widget-truncate widget-fill"
                      style={{
                        fontSize: dense ? 14 : 15,
                        lineHeight: dense ? 1.3 : 1.35,
                        fontWeight: 700,
                      }}
                    >
                      {sub.name}
                    </span>
                    <Deadline sub={sub} next={next} dense={dense} />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

function Deadline({
  sub,
  next,
  compact = false,
  dense = false,
}: {
  sub: Subscription;
  next: Date;
  compact?: boolean;
  dense?: boolean;
}) {
  const days = daysUntil(next);
  const when = days === 0 ? "今日" : days === 1 ? "明日" : `あと${days}日`;
  const label = compact
    ? `${sub.autoRenew ? "更新" : "期限"}${next.getMonth() + 1}/${next.getDate()} ${
        days <= 1 ? when : `${days}日後`
      }`
    : `${sub.autoRenew ? "更新" : "期限"} ${next.getMonth() + 1}/${next.getDate()}・${when}`;
  return (
    <span
      className="widget-truncate"
      style={{
        flex: "none",
        fontSize: compact ? 11 : dense ? 11.5 : 12,
        lineHeight: dense ? 1.3 : 1.35,
        fontVariantNumeric: "tabular-nums",
        color: days <= 7 ? "var(--widget-warn)" : "var(--widget-dim)",
        fontWeight: days <= 7 ? 700 : 500,
      }}
    >
      {label}
    </span>
  );
}

function ServiceIcon({ sub, px }: { sub: Subscription; px: number }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [sub.iconUrl]);
  const style = {
    width: px,
    height: px,
    borderRadius: Math.round(px * 0.28),
    flex: "none" as const,
  };
  if (sub.iconUrl && !broken) {
    return (
      <img
        src={sub.iconUrl}
        alt=""
        aria-hidden
        onError={() => setBroken(true)}
        style={{
          ...style,
          objectFit: "contain",
          backgroundColor: "#ffffff",
          border: "1px solid var(--widget-line)",
          padding: 2,
          boxSizing: "border-box",
        }}
      />
    );
  }
  return (
    <span
      aria-hidden
      style={{
        ...style,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: sub.categoryColor,
        color: readableOnColor(sub.categoryColor),
        fontSize: Math.round(px * 0.48),
        fontWeight: 700,
      }}
    >
      {[...sub.name.trim()][0]?.toUpperCase() ?? "?"}
    </span>
  );
}

function amountFontSize(
  text: string,
  boxWidth: number,
  size: WidgetSize,
  boxHeight: number,
): number {
  const max = size === "large" ? 44 : size === "medium" ? 36 : 30;
  const available = size === "watch_round" ? boxWidth * 0.7 : boxWidth - 48;
  const mainEm = [...text].reduce(
    (sum, ch) => sum + (ch === "," ? 0.32 : ch === "¥" ? 0.62 : 0.58),
    0,
  );
  const totalEm = mainEm + 1.25;
  let fontSize = Math.min(max, Math.floor(available / totalEm));
  if (size === "medium") {
    const heightCap = Math.floor((boxHeight - 122) / 1.05);
    fontSize = Math.min(fontSize, heightCap);
  }
  return Math.max(18, fontSize);
}
