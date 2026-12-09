import test from "node:test";
import assert from "node:assert/strict";
import { goalProgress, clampGoalStamps, clampGoalPrefs } from "../my-goal.js";

test("未設定の目標は set:false で進捗ゼロ", () => {
  assert.deepEqual(goalProgress(5, 0), { current: 5, target: 0, percent: 0, remaining: 0, achieved: false, set: false });
  assert.equal(goalProgress(5, -3).set, false);
  assert.equal(goalProgress(5, "abc").set, false);
});

test("進捗率と残りを計算する", () => {
  const p = goalProgress(3, 10);
  assert.equal(p.percent, 30);
  assert.equal(p.remaining, 7);
  assert.equal(p.achieved, false);
});

test("達成と超過は 100% で頭打ち", () => {
  assert.equal(goalProgress(10, 10).achieved, true);
  const over = goalProgress(25, 10);
  assert.equal(over.percent, 100);
  assert.equal(over.remaining, 0);
  assert.equal(over.achieved, true);
});

test("目標値のクランプ（湯数 0〜9999、県数 0〜47）", () => {
  assert.equal(clampGoalStamps(12000), 9999);
  assert.equal(clampGoalStamps(-5), 0);
  assert.equal(clampGoalStamps(12.9), 12);
  assert.equal(clampGoalPrefs(60), 47);
  assert.equal(clampGoalPrefs("8"), 8);
  assert.equal(clampGoalPrefs(null), 0);
});
