import test from "node:test";
import assert from "node:assert/strict";
import { buildCalendarMonth, dateKeyOf, localDateKey, shiftMonth, summarizeMonth } from "../sauna-calendar.js";

test("2026年2月（1日が日曜）は先行空白なしで始まる", () => {
  const cal = buildCalendarMonth(2026, 2, new Map());
  assert.equal(cal.weeks[0][0].day, 1);
  assert.equal(cal.weeks.flat().filter(Boolean).length, 28);
});

test("件数が該当日に載る", () => {
  const counts = new Map([["2026-12-09", 3], ["2026-12-25", 1]]);
  const cal = buildCalendarMonth(2026, 12, counts);
  const flat = cal.weeks.flat().filter(Boolean);
  assert.equal(flat.find((c) => c.day === 9).count, 3);
  assert.equal(flat.find((c) => c.day === 25).count, 1);
  assert.equal(flat.find((c) => c.day === 10).count, 0);
  assert.equal(flat.find((c) => c.day === 9).dateKey, "2026-12-09");
});

test("週は7セル単位で、末尾は空白で埋まる", () => {
  const cal = buildCalendarMonth(2026, 12, new Map());
  for (const week of cal.weeks) assert.equal(week.length, 7);
});

test("localDateKey は ISO 文字列をローカル日付へ変換する", () => {
  const key = localDateKey("2026-12-09T01:23:45.000Z");
  assert.match(key, /^2026-12-0[89]$/); // タイムゾーンで前後どちらか
  assert.equal(localDateKey("not-a-date"), "");
  assert.equal(localDateKey(null), "");
  assert.equal(localDateKey(0), "");
  assert.equal(localDateKey(""), "");
  assert.equal(dateKeyOf(2026, 1, 5), "2026-01-05");
});

test("summarizeMonth は当月だけを合算し施設・県を重複なく数える", () => {
  const f = (id, prefecture) => ({ facility: { id, prefecture } });
  const activity = new Map([
    ["2026-12-05", [f("a", "愛知県"), f("a", "愛知県")]],
    ["2026-12-07", [f("b", "岐阜県")]],
    ["2026-11-30", [f("c", "愛知県")]],
    ["2027-12-01", [f("d", "三重県")]],
  ]);
  assert.deepEqual(summarizeMonth(activity, 2026, 12), { total: 3, facilityCount: 2, prefectureCount: 2 });
  const invalid = new Map([["2027-02-29", [f("x", "愛知県")]], ["2028-02-29", [f("y", "愛知県")]]]);
  assert.deepEqual(summarizeMonth(invalid, 2027, 2), { total: 0, facilityCount: 0, prefectureCount: 0 });
  assert.deepEqual(summarizeMonth(invalid, 2028, 2), { total: 1, facilityCount: 1, prefectureCount: 1 });
  const plain = { "2026-12-05": [f("a", "愛知県")], "2026-12-1": [f("b", "岐阜県")], "2026-12-05-zz": [f("c", "岐阜県")] };
  assert.deepEqual(summarizeMonth(plain, 2026, 12), { total: 1, facilityCount: 1, prefectureCount: 1 });
  assert.deepEqual(summarizeMonth(new Map(), 2026, 12), { total: 0, facilityCount: 0, prefectureCount: 0 });
  assert.deepEqual(summarizeMonth(null, 2026, 12), { total: 0, facilityCount: 0, prefectureCount: 0 });
});

test("shiftMonth は年をまたぐ", () => {
  assert.deepEqual(shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth(2026, 1, -1), { year: 2025, month: 12 });
  assert.deepEqual(shiftMonth(2026, 6, 0), { year: 2026, month: 6 });
});
