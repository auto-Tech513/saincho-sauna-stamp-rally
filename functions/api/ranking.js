const KV_KEY = "ranking:v1";
const MAX_RANKING_ENTRIES = 5000;
const PUBLIC_LIMIT = 10;
const MAX_SINGLE_UPDATE_GAIN = 200;
const MAX_STAMPS = 5000;
const MAX_SHARED_FACILITIES = 1000;
import { checkRateLimit, rateLimitHeaders, ownershipHash } from "./_shared.js";
const TITLE_MILESTONES = [
  { count: 0, title: "湯けむり準備中" },
  { count: 1, title: "はじめの一湯" },
  { count: 5, title: "新米サウナー" },
  { count: 20, title: "初級サウナー" },
  { count: 50, title: "中級サウナー" },
  { count: 100, title: "上級サウナー" },
  { count: 250, title: "玄人サウナー" },
  { count: 400, title: "プロサウナー" },
  { count: 600, title: "名人サウナー" },
  { count: 800, title: "達人サウナー" },
  { count: 1000, title: "永世サウナー" },
  { count: 2000, title: "神人サウナー" },
];

export async function onRequestGet(context) {
  const storage = getStorage(context.env);
  if (!storage) return json({ entries: [], configured: false }, 200);
  const entries = await readEntries(storage);
  // 参加者1名分の押印施設一覧は、本人が開示している場合だけ返す。
  // 非開示・未登録は同じ応答にして、登録の有無を判別できないようにする。
  const participantId = cleanId(new URL(context.request.url).searchParams.get("participant") || "");
  if (participantId) {
    const entry = entries.find((item) => item.id === participantId);
    if (entry && entry.shareStamps) {
      return json({
        configured: true,
        participant: {
          id: entry.id,
          nickname: entry.nickname,
          stamps: entry.stamps,
          title: getTitle(entry.stamps),
          shareStamps: true,
          facilityIds: entry.facilityIds,
        },
      }, 200);
    }
    return json({ configured: true, participant: { shareStamps: false, facilityIds: [] } }, 200);
  }
  return json({ entries: publicEntries(entries), configured: true }, 200);
}

export async function onRequestPost(context) {
  const storage = getStorage(context.env);
  if (!storage) return json({ error: "ranking-storage-not-configured" }, 503);
  const ownerHash = await ownershipHash(context.request);
  if (!ownerHash) return json({ error: "registration-token-required" }, 401);
  const rateLimit = await checkRateLimit(storage, context.request, "ranking-post", { limit: 20, windowSeconds: 600 });
  if (!rateLimit.ok) return json({ error: "rate-limited" }, 429, rateLimitHeaders(rateLimit));

  let body;
  try {
    body = await context.request.json();
  } catch {
    return json({ error: "invalid-json" }, 400);
  }

  const candidate = await normalizeCandidate(body);
  if (!candidate) return json({ error: "invalid-profile" }, 400);

  const entries = await readEntries(storage);
  const current = entries.find((entry) => entry.id === candidate.id || entry.emailHash === candidate.emailHash);
  const ownershipMismatch = current && (current.emailHash !== candidate.emailHash || current.id !== candidate.id || (current.ownerHash && current.ownerHash !== ownerHash));
  let recovered = false;
  if (ownershipMismatch) {
    // 登録時のメールアドレスを再入力した本人向けの復活経路（2026-12-22 オーナー指示
    // 「ランキング登録のアドレスにデータを紐付け」「再度入れるとデータが復活」）。
    // アドレスのハッシュが一致する場合だけ、所有権を新しい登録情報へ移す。
    // ドメイン変更・端末変更で登録トークンと参加IDが変わっても、同じアドレスで
    // 登録し直せばランキング登録がそのまま引き継がれる。
    if (body?.recover !== true || current.emailHash !== candidate.emailHash) {
      return json({ error: "profile-ownership-required" }, 403);
    }
    const recoverLimit = await checkRateLimit(storage, context.request, "ranking-recover", { limit: 10, windowSeconds: 600 });
    if (!recoverLimit.ok) return json({ error: "rate-limited" }, 429, rateLimitHeaders(recoverLimit));
    recovered = true;
  }
  if (current && !recovered && candidate.stamps - current.stamps > MAX_SINGLE_UPDATE_GAIN) {
    return json({ error: "stamp-growth-too-large", maxGain: MAX_SINGLE_UPDATE_GAIN }, 400);
  }
  // サ印数はサーバー側の登録値を下限として保持する（通常同期・復活の共通）。
  // 端末側の記録が一時的に空の状態で同期しても、登録済みの数が減ることはない
  // （2026-12-22、移行直後の空の端末からの同期で登録が0件になった事故への対策）。
  // 増加分は通常の上限で頭打ちにする。
  // 本人が押印を取り消した分だけは、下限も同じ数だけ動かす（取り消したのに数と一覧に
  // 残り続ける不具合への対策）。同じ登録情報の端末からの申告だけを使う。
  const removedShift = current && !recovered ? candidate.removedCount - (current.removedCount || 0) : 0;
  const floor = current ? Math.max(0, current.stamps - removedShift) : 0;
  const effectiveStamps = current
    ? Math.min(Math.max(candidate.stamps, floor), current.stamps + MAX_SINGLE_UPDATE_GAIN)
    : candidate.stamps;
  const removedIds = new Set(candidate.removedIds);
  const withoutCurrent = entries.filter((entry) => entry.id !== candidate.id && entry.emailHash !== candidate.emailHash);
  const next = [
    ...withoutCurrent,
    {
      id: candidate.id,
      nickname: candidate.nickname,
      emailHash: candidate.emailHash,
      ownerHash,
      stamps: effectiveStamps,
      title: getTitle(effectiveStamps),
      updatedAt: new Date().toISOString(),
      // 押印施設の開示は本人の明示的なオプトインがある場合だけ。
      // オフにした場合は一覧を保持しない（以前の一覧もここで消える）。
      // 公開一覧も登録済みと合算する（空・一部だけの端末からの同期で
      // 登録済みの一覧が消える・縮むのを防ぐ。サ印数の下限保持と同方針）。
      shareStamps: candidate.shareStamps,
      ...(candidate.shareStamps ? { facilityIds: cleanFacilityIds([...(current?.facilityIds || []).filter((id) => !removedIds.has(id)), ...candidate.facilityIds]) } : {}),
      ...(candidate.removedCount ? { removedCount: candidate.removedCount } : {}),
    },
  ].sort(sortEntries).slice(0, MAX_RANKING_ENTRIES);

  await storage.put(KV_KEY, JSON.stringify(next));
  return json({ entries: publicEntries(next), configured: true }, 200);
}

function getStorage(env) {
  return env.SAINCHO_RANKINGS || env.SAINCHO_FACILITIES || env.SAUNA_FACILITIES || null;
}

async function readEntries(storage) {
  const value = await storage.get(KV_KEY, "json");
  if (!Array.isArray(value)) return [];
  return value.map(normalizeStoredEntry).filter(Boolean).sort(sortEntries);
}

async function normalizeCandidate(value) {
  if (!value || typeof value !== "object") return null;
  const nickname = cleanText(value.nickname, 16);
  const email = cleanEmail(value.email);
  const participantId = cleanId(value.participantId);
  const rawStamps = Number(value.stamps);
  if (!Number.isFinite(rawStamps) || rawStamps < 0 || rawStamps > MAX_STAMPS) return null;
  const stamps = Math.floor(rawStamps);
  if (!nickname || !email) return null;
  const emailHash = await sha256(email);
  // 開示は shareStamps が真かつ facilityIds が配列のときだけ成立する。
  // それ以外は一覧を送ってきても破棄する。
  const shareStamps = value.shareStamps === true && Array.isArray(value.facilityIds);
  return {
    id: participantId || `rank-${emailHash.slice(0, 18)}`,
    nickname,
    emailHash,
    stamps,
    shareStamps,
    facilityIds: shareStamps ? cleanFacilityIds(value.facilityIds) : [],
    removedIds: shareStamps ? cleanFacilityIds(value.removedIds) : [],
    removedCount: cleanRemovedCount(value.removedCount),
  };
}

function cleanRemovedCount(value) {
  return Math.max(0, Math.min(MAX_STAMPS, Math.floor(Number(value) || 0)));
}

function cleanFacilityIds(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const result = [];
  for (const item of value) {
    const id = cleanId(item);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    if (result.length >= MAX_SHARED_FACILITIES) break;
  }
  return result;
}

function normalizeStoredEntry(value) {
  if (!value || typeof value !== "object") return null;
  const id = cleanId(value.id);
  const nickname = cleanText(value.nickname, 16);
  const emailHash = typeof value.emailHash === "string" && /^[a-f0-9]{64}$/.test(value.emailHash) ? value.emailHash : "";
  const stamps = Math.max(0, Math.min(MAX_STAMPS, Math.floor(Number(value.stamps) || 0)));
  if (!id || !nickname) return null;
  // 読み出し側でも再検証する: 開示フラグが無いエントリは一覧を持たないものとして扱う。
  const shareStamps = value.shareStamps === true && Array.isArray(value.facilityIds);
  return {
    id,
    nickname,
    emailHash,
    ownerHash: typeof value.ownerHash === "string" ? value.ownerHash : "",
    stamps,
    title: getTitle(stamps),
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : "",
    ...(cleanRemovedCount(value.removedCount) ? { removedCount: cleanRemovedCount(value.removedCount) } : {}),
    shareStamps,
    facilityIds: shareStamps ? cleanFacilityIds(value.facilityIds) : [],
  };
}

function publicEntries(entries) {
  return entries.sort(sortEntries).slice(0, PUBLIC_LIMIT).map((entry) => ({
    id: entry.id,
    nickname: entry.nickname,
    stamps: entry.stamps,
    title: getTitle(entry.stamps),
    updatedAt: entry.updatedAt,
    // 一覧そのものは TOP10 の応答に含めない（軽さのため）。
    // 開示している参加者だけフラグを立て、一覧は個別取得で返す。
    ...(entry.shareStamps ? { shareStamps: true } : {}),
  }));
}

function sortEntries(a, b) {
  return b.stamps - a.stamps || String(a.updatedAt).localeCompare(String(b.updatedAt)) || a.nickname.localeCompare(b.nickname, "ja");
}

function getTitle(count) {
  return TITLE_MILESTONES.reduce((current, milestone) => (
    count >= milestone.count ? milestone : current
  ), TITLE_MILESTONES[0]).title;
}

function cleanText(value, maxLength) {
  return String(value ?? "").normalize("NFKC").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function cleanEmail(value) {
  const email = String(value ?? "").normalize("NFKC").trim().toLowerCase().slice(0, 80);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

function cleanId(value) {
  return String(value ?? "").normalize("NFKC").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
}

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function json(payload, status, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}
