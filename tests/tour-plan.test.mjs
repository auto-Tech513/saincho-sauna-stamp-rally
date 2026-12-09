import test from "node:test";
import assert from "node:assert/strict";
import { buildTourPlan, orderTourStops } from "../tour-plan.js";

// 「行きたい」巡回プラン：県別グループ化と最寄りチェーンの並びを固定する。
const TOKYO = { lat: 35.68, lng: 139.69 };
const facility = (id, prefecture, lat, lng) => ({
  id, name: id, prefecture,
  ...(lat === undefined ? {} : { lat, lng }),
});

test("県ごとにまとまり、県の並びは指定順に従う", () => {
  const plan = buildTourPlan([
    facility("b", "神奈川県", 35.44, 139.64),
    facility("a", "東京都", TOKYO.lat, TOKYO.lng),
    facility("c", "東京都", 35.71, 139.78),
  ], ["東京都", "神奈川県"]);
  assert.deepEqual(plan.groups.map((g) => g.prefecture), ["東京都", "神奈川県"]);
  assert.equal(plan.totalStops, 3);
  assert.equal(plan.locatedStops, 3);
});

test("最寄りチェーンで近い順につながる", () => {
  const stops = orderTourStops([
    facility("start", "東京都", TOKYO.lat, TOKYO.lng),
    facility("far", "東京都", 35.71, 139.78),
    facility("near", "東京都", 35.69, 139.70),
  ]);
  assert.deepEqual(stops.map((s) => s.facility.id), ["start", "near", "far"]);
  assert.equal(stops[0].legKm, null);
  assert.ok(stops[1].legKm < stops[2].legKm);
});

test("座標のない施設は末尾に距離なしで付く", () => {
  const stops = orderTourStops([
    facility("no-coords", "東京都"),
    facility("a", "東京都", TOKYO.lat, TOKYO.lng),
    facility("b", "東京都", 35.69, 139.70),
  ]);
  assert.deepEqual(stops.map((s) => s.facility.id), ["a", "b", "no-coords"]);
  assert.equal(stops[2].legKm, null);
});

test("lat/lng が null や空文字の施設は座標なしとして扱う", () => {
  const stops = orderTourStops([
    { id: "null-coords", name: "null-coords", prefecture: "東京都", lat: null, lng: null },
    { id: "empty-coords", name: "empty-coords", prefecture: "東京都", lat: "", lng: "" },
    facility("a", "東京都", TOKYO.lat, TOKYO.lng),
    facility("b", "東京都", 35.69, 139.70),
  ]);
  assert.deepEqual(stops.map((s) => s.facility.id), ["a", "b", "null-coords", "empty-coords"]);
  assert.equal(stops[2].legKm, null);
  assert.equal(stops[3].legKm, null);
});

test("空入力と県名なしでも壊れない", () => {
  const empty = buildTourPlan([], ["東京都"]);
  assert.deepEqual(empty.groups, []);
  assert.equal(empty.totalStops, 0);
  const plan = buildTourPlan([facility("x", "", TOKYO.lat, TOKYO.lng)], []);
  assert.equal(plan.groups[0].prefecture, "その他");
  assert.equal(plan.totalDistanceKm, 0);
});
