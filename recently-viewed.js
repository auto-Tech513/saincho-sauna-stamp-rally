// 最近見た施設の履歴（純粋関数）。端末内 localStorage に { id, at } の配列で持つ。
export const RECENT_VIEWS_LIMIT = 20;

function cleanEntry(entry) {
  if (!entry || typeof entry !== "object") return null;
  if (typeof entry.id !== "string") return null;
  const id = entry.id.trim();
  const at = String(entry.at || "");
  if (!id || Number.isNaN(new Date(at).getTime())) return null;
  return { id, at };
}

export function parseRecentViews(raw) {
  let list = raw;
  if (typeof raw === "string") {
    try { list = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of list) {
    const clean = cleanEntry(entry);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    out.push(clean);
    if (out.length >= RECENT_VIEWS_LIMIT) break;
  }
  return out;
}

export function pushRecentView(list, id, atIso, limit = RECENT_VIEWS_LIMIT) {
  if (typeof id !== "string") return parseRecentViews(list);
  const cleanId = id.trim();
  const at = String(atIso || "");
  if (!cleanId || Number.isNaN(new Date(at).getTime())) return parseRecentViews(list);
  const cap = Number.isNaN(Math.floor(Number(limit))) ? RECENT_VIEWS_LIMIT : Math.floor(Number(limit));
  if (cap <= 0) return [];
  const rest = parseRecentViews(list).filter((entry) => entry.id !== cleanId);
  return [{ id: cleanId, at }, ...rest].slice(0, cap);
}
