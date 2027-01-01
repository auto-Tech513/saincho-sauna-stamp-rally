// 「今日のようす」：行った人が、混み具合と水風呂を1タップで残す（2027-01-01）。
// 自由記入は受け付けない（選択肢の番号だけ）。個人を特定できる情報は返さない。
import { checkRateLimit, rateLimitHeaders, ownershipHash } from "./_shared.js";

const KV_PREFIX = "now:v1:";
const RECENT_KEY = "now:v1:_recent";
const MAX_PER_FACILITY = 300;
const MAX_RECENT = 40;
const REPLACE_MS = 30 * 60 * 1000; // 同じ人が30分以内に押し直したら、上書きにする
const DAY_MS = 24 * 60 * 60 * 1000;
const TREND_DAYS = 90;
const TREND_MIN = 3; // 傾向は3件以上たまってから出す

export async function onRequestGet(context) {
  const storage = getStorage(context.env);
  if (!storage) return json({ configured: false }, 200);
  const params = new URL(context.request.url).searchParams;
  const now = Date.now();
  if (params.get("recent")) {
    const recent = await readList(storage, RECENT_KEY);
    return json({ configured: true, recent: recent.filter((r) => r.id && now - r.t < DAY_MS).map(({ id, t, c, w }) => ({ id, t, c, w })) }, 200, { "cache-control": "public, max-age=60" });
  }
  const facilityId = cleanId(params.get("facilityId"));
  if (!facilityId) return json({ error: "facility-id-required" }, 400);
  return json(summary(await readList(storage, KV_PREFIX + facilityId), now), 200);
}

export async function onRequestPost(context) {
  const storage = getStorage(context.env);
  if (!storage) return json({ error: "now-storage-not-configured" }, 503);
  const ownerHash = await ownershipHash(context.request);
  if (!ownerHash) return json({ error: "token-required" }, 401);
  let body;
  try { body = await context.request.json(); } catch { return json({ error: "invalid-json" }, 400); }
  const facilityId = cleanId(body?.facilityId);
  const c = level(body?.crowd, 3), w = level(body?.water, 2);
  if (!facilityId || facilityId === "_recent" || c === null) return json({ error: "invalid-report" }, 400);
  const limit = await checkRateLimit(storage, context.request, "now-post", { limit: 10, windowSeconds: 600 });
  if (!limit.ok) return json({ error: "rate-limited" }, 429, rateLimitHeaders(limit));

  const now = Date.now(), o = ownerHash.slice(0, 24), report = { t: now, c, w, o };
  const keep = (r) => !(r.o === o && now - r.t < REPLACE_MS);
  const list = [report, ...(await readList(storage, KV_PREFIX + facilityId)).filter(keep)].slice(0, MAX_PER_FACILITY);
  await storage.put(KV_PREFIX + facilityId, JSON.stringify(list));
  const recent = [{ ...report, id: facilityId }, ...(await readList(storage, RECENT_KEY)).filter((r) => r.id !== facilityId && now - r.t < DAY_MS)].slice(0, MAX_RECENT);
  await storage.put(RECENT_KEY, JSON.stringify(recent));
  return json(summary(list, now), 201);
}

function summary(list, now) {
  const today = list.filter((r) => now - r.t < DAY_MS).slice(0, 12).map(({ t, c, w }) => ({ t, c, w }));
  const groups = new Map();
  for (const r of list) {
    if (now - r.t > TREND_DAYS * DAY_MS) continue;
    const key = slotOf(r.t), g = groups.get(key) || { n: 0, sum: 0 };
    g.n += 1; g.sum += r.c; groups.set(key, g);
  }
  const trend = [...groups].filter(([, g]) => g.n >= TREND_MIN).map(([slot, g]) => ({ slot, n: g.n, level: Math.round((g.sum / g.n) * 10) / 10 }));
  return { configured: true, today, trend, total: list.length };
}

// 日本時間の「平日／土日」×「朝・昼・夜・深夜」
export function slotOf(time) {
  const jst = new Date(time + 9 * 60 * 60 * 1000), day = jst.getUTCDay(), hour = jst.getUTCHours();
  const part = hour < 5 ? "深夜" : hour < 11 ? "朝" : hour < 17 ? "昼" : "夜";
  return `${day === 0 || day === 6 ? "土日" : "平日"}の${part}`;
}

async function readList(storage, key) {
  const value = await storage.get(key, "json").catch(() => null);
  return Array.isArray(value) ? value.filter((r) => r && Number.isFinite(r.t) && level(r.c, 3) !== null) : [];
}

function level(value, max) {
  return Number.isInteger(value) && value >= 0 && value <= max ? value : null;
}

function getStorage(env) {
  return env.SAINCHO_REVIEWS || env.SAINCHO_FACILITIES || env.SAUNA_FACILITIES || null;
}

function cleanId(value) {
  return String(value ?? "").normalize("NFKC").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 120);
}

function json(payload, status, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extraHeaders },
  });
}
