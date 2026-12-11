// サ活カレンダーの月グリッド計算（純粋関数）。週は日曜始まり。
export function dateKeyOf(year, month, day) {
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

export function localDateKey(isoString) {
  if (typeof isoString !== "string" || !isoString) return "";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  return dateKeyOf(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

// counts: Map<dateKey, number>。戻り値は { year, month, weeks } で、
// 各セルは { day, dateKey, count }（当月以外のセルは null）。
export function buildCalendarMonth(year, month, counts) {
  const firstWeekday = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    const key = dateKeyOf(year, month, day);
    cells.push({ day, dateKey: key, count: counts?.get(key) || 0 });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return { year, month, weeks };
}

// activity: Map<dateKey, Array<{ facility }>>。対象月の合計・施設数・県数を返す。
export function summarizeMonth(activity, year, month) {
  const prefix = `${year}-${String(month).padStart(2, "0")}-`;
  let total = 0;
  const facilities = new Set();
  const prefectures = new Set();
  const entries = activity instanceof Map
    ? activity
    : (activity && typeof activity === "object" ? Object.entries(activity) : []);
  for (const [key, items] of entries) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key)) || !String(key).startsWith(prefix) || !Array.isArray(items)) continue;
    // 存在しない日付（2027-02-29 等）は数えない
    const [ky, km, kd] = String(key).split("-").map(Number);
    const probe = new Date(ky, km - 1, kd);
    if (probe.getFullYear() !== ky || probe.getMonth() !== km - 1 || probe.getDate() !== kd) continue;
    total += items.length;
    for (const item of items) {
      const facility = item?.facility;
      if (!facility?.id) continue;
      facilities.add(facility.id);
      if (facility.prefecture) prefectures.add(facility.prefecture);
    }
  }
  return { total, facilityCount: facilities.size, prefectureCount: prefectures.size };
}

export function shiftMonth(year, month, delta) {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}
