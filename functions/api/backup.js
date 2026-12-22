// 記録の自動バックアップ。ランキング登録のメールアドレス（ハッシュ化して照合）に
// 紐づけて、端末内の記録（サ印など）を KV へ保存する。
// - 保存（POST /api/backup）：登録トークン（Bearer）の所有者のみ。トークンの
//   ハッシュが一致しない既存バックアップは上書きできない。
// - 復元（POST /api/backup/restore）：メールアドレスとニックネームが登録と
//   一致した場合に記録を返し、所有権を呼び出し側の新しいトークンへ移す
//   （端末変更・ドメイン変更でトークンを失っても、同じアドレスで再登録すれば
//   記録とランキングの管理権限が戻る）。ニックネームはランキングで公開される
//   情報であり、秘密情報としては扱わない。試行はレート制限で抑える。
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
    return json({ error: "backup-ownership-required" }, 403);
  }
  // バックアップは縮小させない。既存のバックアップよりサ印が少ない保存が来たら
  // （移行直後など端末側の記録が一時的に空のケース）、合算してから保存する
  // （2026-12-22、空のバックアップで復元を案内してしまった事故への対策）。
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
  const nickname = cleanText(body?.nickname, 16);
  if (!email || !nickname) return json({ found: false }, 200);

  const emailHash = await sha256(email);
  const key = `backup:v1:${emailHash}`;
  const record = await storage.get(key, "json").catch(() => null);
  // アドレスとニックネームのどちらが違うかは返さない（登録の有無を判別させない）。
  if (!record || record.nickname !== nickname || !record.state) return json({ found: false }, 200);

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

const MERGE_MAP_FIELDS = ["visited", "wishlist", "favorites", "facilityMemos", "facilityReviews", "visitLogs", "nearbyNotificationLog"];

function mergeStates(baseState, incomingState) {
  const baseVisited = baseState?.visited && typeof baseState.visited === "object" ? Object.keys(baseState.visited).length : 0;
  const incomingVisited = incomingState?.visited && typeof incomingState.visited === "object" ? Object.keys(incomingState.visited).length : 0;
  if (incomingVisited >= baseVisited) return incomingState;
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
