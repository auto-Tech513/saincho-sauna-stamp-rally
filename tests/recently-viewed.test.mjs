import test from "node:test";
import assert from "node:assert/strict";
import { parseRecentViews, pushRecentView, RECENT_VIEWS_LIMIT } from "../recently-viewed.js";

const T = (s) => `2026-12-${String(s).padStart(2, "0")}T10:00:00.000Z`;

test("pushRecentView は先頭へ追加し、同一施設は繰り上げる", () => {
  let list = pushRecentView([], "a", T(1));
  list = pushRecentView(list, "b", T(2));
  list = pushRecentView(list, "a", T(3));
  assert.deepEqual(list.map((e) => e.id), ["a", "b"]);
  assert.equal(list[0].at, T(3));
});

test("pushRecentView は上限で切り捨てる", () => {
  let list = [];
  for (let i = 0; i < RECENT_VIEWS_LIMIT + 5; i++) list = pushRecentView(list, `f${i}`, T(1));
  assert.equal(list.length, RECENT_VIEWS_LIMIT);
  assert.equal(list[0].id, `f${RECENT_VIEWS_LIMIT + 4}`);
});

test("不正な入力は無視する", () => {
  assert.deepEqual(pushRecentView([], "", T(1)), []);
  assert.deepEqual(pushRecentView([], "a", "not-a-date"), []);
  assert.deepEqual(parseRecentViews("not json"), []);
  assert.deepEqual(parseRecentViews(null), []);
  assert.deepEqual(parseRecentViews([{ id: "a", at: "bad" }, null]), []);
  assert.deepEqual(parseRecentViews([{ id: 5, at: T(1) }]), []);
  assert.deepEqual(pushRecentView([], 123, T(1)), []);
  assert.deepEqual(pushRecentView([], "a", T(1), 0), []);
  assert.deepEqual(pushRecentView([], "a", T(1), -3), []);
  assert.equal(pushRecentView([], "a", T(1), null).length, 1);
  assert.equal(pushRecentView([], "a", T(1), "").length, 1);
  let many = [];
  for (let i = 0; i < 25; i++) many = pushRecentView(many, `g${i}`, T(1), 25);
  assert.equal(many.length, 20);
  assert.equal(parseRecentViews([{ id: "a", at: "2026-12-11T10:00:00+09:00" }])[0].at, "2026-12-11T01:00:00.000Z");
  assert.deepEqual(parseRecentViews([{ id: "a", at: ["2026-12-11"] }]), []);
});

test("parseRecentViews は重複を先勝ちで除き順序を保つ", () => {
  const raw = JSON.stringify([
    { id: "a", at: T(3) }, { id: "b", at: T(2) }, { id: "a", at: T(1) },
  ]);
  assert.deepEqual(parseRecentViews(raw).map((e) => e.id), ["a", "b"]);
});
