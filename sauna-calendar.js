// サ活カレンダーの月グリッド計算（純粋関数）。週は日曜始まり。
export function dateKeyOf(year, month, day) {
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

export function localDateKey(isoString) {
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

export function shiftMonth(year, month, delta) {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}
