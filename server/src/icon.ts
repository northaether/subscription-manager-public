
import { z, type Ctx } from "@hatch/space-sdk";

export interface ResolvedIcon {
  blobKey: string;
  url: string;
  domain: string;
}

export function normalizeServiceName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s・･\-_/.’'+＋()（）[\]]/g, "");
}

const KNOWN_DOMAINS: Record<string, string> = {
  netflix: "netflix.com",
  ネットフリックス: "netflix.com",
  spotify: "spotify.com",
  スポティファイ: "spotify.com",
  youtube: "youtube.com",
  youtubepremium: "youtube.com",
  youtubemusic: "music.youtube.com",
  ユーチューブ: "youtube.com",
  primevideo: "primevideo.com",
  amazonprimevideo: "primevideo.com",
  amazonprime: "amazon.co.jp",
  アマゾンプライム: "amazon.co.jp",
  プライムビデオ: "primevideo.com",
  disney: "disneyplus.com",
  disneyplus: "disneyplus.com",
  ディズニープラス: "disneyplus.com",
  hulu: "hulu.jp",
  フールー: "hulu.jp",
  abema: "abema.tv",
  アベマ: "abema.tv",
  dazn: "dazn.com",
  ダゾーン: "dazn.com",
  unext: "video.unext.jp",
  ユーネクスト: "video.unext.jp",
  dアニメストア: "animestore.docomo.ne.jp",
  applemusic: "music.apple.com",
  アップルミュージック: "music.apple.com",
  appletv: "tv.apple.com",
  audible: "audible.co.jp",
  オーディブル: "audible.co.jp",
  kindleunlimited: "amazon.co.jp",
  キンドル: "amazon.co.jp",
  wowow: "wowow.co.jp",
  スカパー: "skyperfectv.co.jp",
  tver: "tver.jp",
  ティーバー: "tver.jp",
  fod: "fod.fujitv.co.jp",
  lemino: "lemino.docomo.ne.jp",
  レミーノ: "lemino.docomo.ne.jp",
  twitch: "twitch.tv",
  chatgpt: "chatgpt.com",
  openai: "openai.com",
  claude: "claude.ai",
  クロード: "claude.ai",
  gemini: "gemini.google.com",
  perplexity: "perplexity.ai",
  github: "github.com",
  copilot: "github.com",
  notion: "notion.so",
  ノーション: "notion.so",
  dropbox: "dropbox.com",
  ドロップボックス: "dropbox.com",
  icloud: "icloud.com",
  アイクラウド: "icloud.com",
  googleone: "one.google.com",
  グーグルワン: "one.google.com",
  googledrive: "drive.google.com",
  microsoft365: "microsoft.com",
  マイクロソフト365: "microsoft.com",
  office365: "microsoft.com",
  msoffice365: "microsoft.com",
  msoffice: "microsoft.com",
  newspicks: "newspicks.com",
  ニュースピックス: "newspicks.com",
  happyscale: "happyscale.app",
  ハッピースケール: "happyscale.app",
  adobe: "adobe.com",
  アドビ: "adobe.com",
  canva: "canva.com",
  キャンバ: "canva.com",
  slack: "slack.com",
  スラック: "slack.com",
  zoom: "zoom.us",
  ズーム: "zoom.us",
  todoist: "todoist.com",
  evernote: "evernote.com",
  エバーノート: "evernote.com",
  figma: "figma.com",
  "1password": "1password.com",
  ワンパスワード: "1password.com",
  linkedin: "linkedin.com",
  x: "x.com",
  xpremium: "x.com",
  twitter: "x.com",
  line: "line.me",
  linemusic: "music.line.me",
  instagram: "instagram.com",
  facebook: "facebook.com",
  threads: "threads.net",
  discord: "discord.com",
  nintendo: "nintendo.com",
  ニンテンドー: "nintendo.com",
  playstation: "playstation.com",
  プレイステーション: "playstation.com",
  xbox: "xbox.com",
  steam: "store.steampowered.com",
  日経: "nikkei.com",
  日本経済新聞: "nikkei.com",
  朝日新聞: "asahi.com",
  読売新聞: "yomiuri.co.jp",
  毎日新聞: "mainichi.jp",
  産経新聞: "sankei.com",
  nhk: "nhk.or.jp",
  amazon: "amazon.co.jp",
  アマゾン: "amazon.co.jp",
  rakuten: "rakuten.co.jp",
  楽天: "rakuten.co.jp",
  yahoo: "yahoo.co.jp",
  ヤフー: "yahoo.co.jp",
  paypay: "paypay.ne.jp",
  ペイペイ: "paypay.ne.jp",
  mercari: "mercari.com",
  メルカリ: "mercari.com",
  fitbit: "fitbit.com",
  フィットビット: "fitbit.com",
  strava: "strava.com",
  ストラバ: "strava.com",
  garmin: "garmin.com",
  ガーミン: "garmin.com",
  duolingo: "duolingo.com",
  apple: "apple.com",
  google: "google.com",
};

const KNOWN_KEYS_BY_LENGTH = Object.keys(KNOWN_DOMAINS).sort(
  (a, b) => b.length - a.length,
);

function knownDomain(name: string): string | null {
  const normalized = normalizeServiceName(name);
  if (!normalized) return null;
  const exact = KNOWN_DOMAINS[normalized];
  if (exact) return exact;
  for (const key of KNOWN_KEYS_BY_LENGTH) {
    if (key.length >= 3 && normalized.startsWith(key)) {
      return KNOWN_DOMAINS[key] ?? null;
    }
  }
  return null;
}

const NON_OFFICIAL_HOSTS = [
  "wikipedia.org",
  "amazon.co.jp",
  "amazon.com",
  "rakuten.co.jp",
  "apps.apple.com",
  "play.google.com",
  "youtube.com",
  "x.com",
  "twitter.com",
  "facebook.com",
  "instagram.com",
  "note.com",
  "qiita.com",
  "zenn.dev",
];

function isPublicHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(host) || !host.includes(".")) return false;
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    return false;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false;
  return true;
}

interface SearchCandidate {
  domain: string;
  faviconUrl: string | null;
}

async function verifyDomain(
  domain: string,
  name: string,
  corroboration = "",
): Promise<string | null> {
  const clean = domain.toLowerCase().replace(/^www\./, "").replace(/\/$/, "");
  if (!isPublicHostname(clean)) return null;
  if (corroboration.toLowerCase().includes(clean)) return clean;
  const normalized = normalizeServiceName(name);
  const core = normalized.replace(
    /(プレミアム|プラス|ファミリー|パーソナル|premium|plus|pro|sync|personal|family|me|365)+$/,
    "",
  );
  const asciiName = (core.length >= 3 ? core : normalized).replace(
    /[^a-z0-9]/g,
    "",
  );
  if (
    asciiName.length >= 4 &&
    clean.replace(/[^a-z0-9]/g, "").includes(asciiName)
  ) {
    return clean;
  }
  try {
    const response = await fetch(`https://${clean}/`, {
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
      headers: { accept: "text/html,*/*;q=0.5" },
    });
    if (!response.ok) return null;
    const finalHost = new URL(response.url).hostname
      .toLowerCase()
      .replace(/^www\./, "");
    if (!isPublicHostname(finalHost)) return null;
    const html = (await response.text()).slice(0, 300_000);
    const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    const siteNameMatch = html.match(
      /property=["']og:site_name["'][^>]*content=["']([^"']*)["']/i,
    );
    const haystack = normalizeServiceName(
      `${titleMatch?.[1] ?? ""} ${siteNameMatch?.[1] ?? ""}`,
    );
    if (
      (normalized.length >= 2 && haystack.includes(normalized)) ||
      (core.length >= 3 && haystack.includes(core))
    ) {
      return finalHost;
    }
    return null;
  } catch {
    return null;
  }
}

async function searchDomain(
  ctx: Ctx,
  name: string,
): Promise<SearchCandidate | null> {
  const response = await ctx.tool.web_search(`${name} 公式サイト`, {
    language_code: "ja",
    timeout_secs: 20,
  });
  const results = response.content.results ?? [];

  const candidates: (SearchCandidate & { title: string; snippet: string })[] = [];
  for (const result of results) {
    if (!result.url || candidates.length >= 10) continue;
    let host: string;
    try {
      host = new URL(result.url).hostname.toLowerCase();
    } catch {
      continue;
    }
    if (!isPublicHostname(host)) continue;
    if (NON_OFFICIAL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
      continue;
    }
    const domain = host.replace(/^www\./, "");
    if (/\.(go|gov|ac|ed)\.[a-z]{2}$/.test(domain) || domain.endsWith(".gov")) {
      continue;
    }
    if (candidates.some((c) => c.domain === domain)) continue;
    candidates.push({
      domain,
      faviconUrl: result.favicon_url,
      title: result.title ?? "",
      snippet: (result.snippet ?? "").slice(0, 600),
    });
  }

  const listing = candidates
    .map((c, i) => `${i}: ${c.title} | ${c.domain} | ${c.snippet}`)
    .join("\n");
  let picked: { index: number; domain: string | null };
  try {
    picked = await ctx.inference.complete(
      [
        `サービス「${name}」の公式サイトを探しています。`,
        "次の検索結果のうち、そのサービス自体の公式サイトであるものの番号を index に選んでください。",
        "紹介記事、プレスリリース、比較・おすすめサイト、ニュース、アプリストアは公式サイトではありません。",
        "公式サイトが候補に無い場合は index を -1 にし、代わりに公式ドメインを確信できる場合のみ domain に入れてください（例: moneyforward.com）。確信が無ければ domain は null にしてください。",
        "",
        listing || "(検索結果なし)",
      ].join("\n"),
      {
        schema: z.object({
          index: z.number().int(),
          domain: z.string().nullable(),
        }),
        timeout_secs: 30,
      },
    );
  } catch {
    return null;
  }

  const chosen = candidates[picked.index];
  if (chosen) {
    return { domain: chosen.domain, faviconUrl: chosen.faviconUrl };
  }
  if (picked.domain) {
    const verified = await verifyDomain(picked.domain, name, listing);
    if (verified) return { domain: verified, faviconUrl: null };
  }
  return null;
}

type ImageKind = { contentType: string; extension: string };

function sniffImage(bytes: Uint8Array): ImageKind | null {
  if (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { contentType: "image/png", extension: "png" };
  }
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  if (
    bytes.length > 6 &&
    bytes[0] === 0x47 && 
    bytes[1] === 0x49 && 
    bytes[2] === 0x46 
  ) {
    return { contentType: "image/gif", extension: "gif" };
  }
  if (
    bytes.length > 12 &&
    bytes[0] === 0x52 && 
    bytes[1] === 0x49 && 
    bytes[2] === 0x46 && 
    bytes[3] === 0x46 && 
    bytes[8] === 0x57 && 
    bytes[9] === 0x45 && 
    bytes[10] === 0x42 && 
    bytes[11] === 0x50 
  ) {
    return { contentType: "image/webp", extension: "webp" };
  }
  return null;
}

const MAX_ICON_BYTES = 1024 * 1024;

async function fetchIconBytes(
  url: string,
): Promise<{ bytes: Uint8Array; kind: ImageKind } | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || !isPublicHostname(parsed.hostname)) {
    return null;
  }
  try {
    const response = await fetch(parsed.toString(), {
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
      headers: { accept: "image/png,image/jpeg,image/gif,image/webp,*/*;q=0.5" },
    });
    if (!response.ok) return null;
    const finalHost = new URL(response.url).hostname;
    if (!isPublicHostname(finalHost)) return null;
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength < 50 || buffer.byteLength > MAX_ICON_BYTES) return null;
    const bytes = new Uint8Array(buffer);
    const kind = sniffImage(bytes);
    if (!kind) return null;
    return { bytes, kind };
  } catch {
    return null;
  }
}

async function hashSuffix(bytes: Uint8Array): Promise<string> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)]
      .slice(0, 6)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return `${bytes.length}`;
  }
}

export async function resolveServiceIcon(
  ctx: Ctx,
  name: string,
): Promise<ResolvedIcon | null> {
  try {
    const trimmed = name.trim();
    if (!trimmed) return null;

    let domain = knownDomain(trimmed);
    let searchFaviconUrl: string | null = null;
    if (!domain) {
      const found = await searchDomain(ctx, trimmed);
      if (!found) return null;
      domain = found.domain;
      searchFaviconUrl = found.faviconUrl;
    }

    const candidates = [
      `https://${domain}/apple-touch-icon.png`,
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`,
      ...(searchFaviconUrl ? [searchFaviconUrl] : []),
      `https://${domain}/favicon.png`,
    ];

    for (const candidate of candidates) {
      const fetched = await fetchIconBytes(candidate);
      if (!fetched) continue;
      const suffix = await hashSuffix(fetched.bytes);
      const blobKey = `icons/${domain}-${suffix}.${fetched.kind.extension}`;
      await ctx.blobs.put(blobKey, fetched.bytes, {
        contentType: fetched.kind.contentType,
      });
      const url = await ctx.blobs.getUrl(blobKey);
      return { blobKey, url, domain };
    }
    return null;
  } catch {
    return null;
  }
}
