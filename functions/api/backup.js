// 記録の自動バックアップ。ランキング登録のメールアドレス（ハッシュ化して照合）に
// 紐づけて、端末内の記録（サ印など）を KV へ保存する。本人確認の鍵は登録時の
// メールアドレス（オーナー指示 2026-12-22「登録時のアドレスにデータを紐付け、
// 再度入れるとデータが復活」）。ニックネームは端末ごとに表記が揺れ得るため
// 照合には使わない（ランキングで公開される情報でもある）。
// - 保存（POST /api/backup）：登録トークン（Bearer）の所有者が保存する。
//   トークンが変わった端末からは、recover 指定がある場合に限り所有権を移して
//   保存を受け付ける（保存内容は常時合算され、既存分が消えることはない）。
// - 復元（action:"restore"）：メールアドレスが一致すれば記録を返し、所有権を
//   呼び出し側の新しいトークンへ移す（バックアップ本体とランキング登録の両方）。
//   試行はレート制限で抑える。
const MAX_STATE_BYTES = 400000;
const MAX_STAMPS = 5000;
import { checkRateLimit, rateLimitHeaders, ownershipHash } from "./_shared.js";

// Pages Functions のファイルルーティングでは /api/backup/restore はこの
// ファイルに届かないため、復元も同じエンドポイントで action 指定にする。
export async function onRequestPost(context) {
  const storage = getStorage(context.env);
  if (!storage) return json({ error: "backup-storage-not-configured" }, 503);
  let body;
  try {
    body = await context.request.json();
  } catch {
    return json({ error: "invalid-json" }, 400);
  }
  if (body?.action === "restore") return handleRestore(context, storage, body);
  return handleSave(context, storage, body);
}

async function handleSave(context, storage, body) {
  const ownerHash = await ownershipHash(context.request);
  if (!ownerHash) return json({ error: "registration-token-required" }, 401);
  const rateLimit = await checkRateLimit(storage, context.request, "backup-post", { limit: 30, windowSeconds: 600 });
  if (!rateLimit.ok) return json({ error: "rate-limited" }, 429, rateLimitHeaders(rateLimit));

  const email = cleanEmail(body?.email);
  const nickname = cleanText(body?.nickname, 16);
  if (!email || !nickname) return json({ error: "invalid-profile" }, 400);
  const state = sanitizeState(body?.state);
  if (!state) return json({ error: "invalid-state" }, 400);

  const emailHash = await sha256(email);
  const key = `backup:v1:${emailHash}`;
  const existing = await storage.get(key, "json").catch(() => null);
  if (existing && existing.ownerHash && existing.ownerHash !== ownerHash) {
    // 別の端末・ドメインで作られたバックアップへの保存は、登録時のメール
    // アドレスによる復活指定がある場合だけ所有権を移して受け付ける。
    if (body?.recover !== true) {
      return json({ error: "backup-ownership-required" }, 403);
    }
    const recoverLimit = await checkRateLimit(storage, context.request, "backup-recover", { limit: 10, windowSeconds: 600 });
    if (!recoverLimit.ok) return json({ error: "rate-limited" }, 429, rateLimitHeaders(recoverLimit));
  }
  // バックアップは縮小させない。保存のたびに既存と合算してから保存する
  // （2026-12-22、空のバックアップで復元を案内してしまった事故への対策。
  // 件数が既存以上でも中身が別の集合なら、丸ごと置き換えると既存分が消えるため、
  // 件数によらず常に合算する）。
  const mergedState = existing?.state ? mergeStates(existing.state, state) : state;
  const record = { ownerHash, nickname, state: mergedState, updatedAt: new Date().toISOString() };
  await storage.put(key, JSON.stringify(record));
  return json({ saved: true, updatedAt: record.updatedAt }, 200);
}

async function handleRestore(context, storage, body) {
  const ownerHash = await ownershipHash(context.request);
  if (!ownerHash) return json({ error: "registration-token-required" }, 401);
  const rateLimit = await checkRateLimit(storage, context.request, "backup-restore", { limit: 10, windowSeconds: 600 });
  if (!rateLimit.ok) return json({ error: "rate-limited" }, 429, rateLimitHeaders(rateLimit));

  const email = cleanEmail(body?.email);
  if (!email) return json({ found: false }, 200);

  const emailHash = await sha256(email);
  const key = `backup:v1:${emailHash}`;
  const record = await storage.get(key, "json").catch(() => null);
  // 照合はメールアドレスのみ（ニックネームは端末ごとに表記が揺れるため使わない）。
  // 登録の有無を判別させないよう、不一致の理由は返さない。
  if (!record || !record.state) return json({ found: false }, 200);

  // 所有権を新しいトークンへ移す（バックアップ本体とランキング登録の両方）。
  record.ownerHash = ownerHash;
  record.updatedAt = new Date().toISOString();
  await storage.put(key, JSON.stringify(record));
  await transferRankingOwnership(storage, emailHash, ownerHash);
  return json({ found: true, state: record.state, updatedAt: record.updatedAt }, 200);
}

async function transferRankingOwnership(storage, emailHash, ownerHash) {
  const raw = await storage.get("ranking:v1", "json").catch(() => null);
  if (!Array.isArray(raw)) return;
  let changed = false;
  const next = raw.map((entry) => {
    if (entry && entry.emailHash === emailHash && entry.ownerHash !== ownerHash) {
      changed = true;
      return { ...entry, ownerHash };
    }
    return entry;
  });
  if (changed) await storage.put("ranking:v1", JSON.stringify(next));
}

const MERGE_MAP_FIELDS = ["visited", "wishlist", "favorites", "facilityMemos", "facilityReviews", "visitLogs", "nearbyNotificationLog", "joinedCommunityEvents"];

function mergeStates(baseState, incomingState) {
  const merged = { ...baseState };
  for (const [key, value] of Object.entries(incomingState || {})) {
    if (value !== undefined && value !== "" && value !== null) merged[key] = value;
  }
  for (const field of MERGE_MAP_FIELDS) {
    const baseMap = baseState?.[field];
    const incomingMap = incomingState?.[field];
    if ((baseMap && typeof baseMap === "object") || (incomingMap && typeof incomingMap === "object")) {
      merged[field] = { ...(baseMap || {}), ...(incomingMap || {}) };
    }
  }
  const baseCustom = Array.isArray(baseState?.customFacilities) ? baseState.customFacilities : [];
  const incomingCustom = Array.isArray(incomingState?.customFacilities) ? incomingState.customFacilities : [];
  if (baseCustom.length || incomingCustom.length) {
    const seen = new Set();
    merged.customFacilities = [...baseCustom, ...incomingCustom].filter((item) => {
      const id = item && item.id;
      if (!id) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }
  // 本人が取り消した押印は、合算しても戻さない。取り消しより後に押し直した分は残す。
  const removed = {};
  for (const source of [baseState?.removedStamps, incomingState?.removedStamps]) {
    if (!source || typeof source !== "object" || Array.isArray(source)) continue;
    for (const [id, at] of Object.entries(source)) if (typeof at === "string" && at > (removed[id] || "")) removed[id] = at;
  }
  for (const [id, at] of Object.entries(removed)) {
    const stamp = merged.visited?.[id];
    if (!stamp) continue;
    if (String(stamp.at || "") > at) delete removed[id];
    else delete merged.visited[id];
  }
  if (Object.keys(removed).length) merged.removedStamps = removed;
  else delete merged.removedStamps;
  return merged;
}

function sanitizeState(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  let serialized;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return null;
  }
  if (!serialized || serialized.length > MAX_STATE_BYTES) return null;
  const visited = value.visited;
  if (visited !== undefined) {
    if (!visited || typeof visited !== "object" || Array.isArray(visited)) return null;
    if (Object.keys(visited).length > MAX_STAMPS) return null;
  }
  return value;
}

function getStorage(env) {
  return env.SAINCHO_RANKINGS || env.SAINCHO_FACILITIES || env.SAUNA_FACILITIES || null;
}

function cleanText(value, maxLength) {
  return String(value ?? "").normalize("NFKC").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function cleanEmail(value) {
  const email = String(value ?? "").normalize("NFKC").trim().toLowerCase().slice(0, 80);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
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
