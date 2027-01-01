import test from "node:test";
import assert from "node:assert/strict";
import * as now from "../functions/api/now.js";

function storage() {
  const values = new Map();
  return { values, get: async (key) => (values.has(key) ? JSON.parse(values.get(key)) : null), put: async (key, value) => values.set(key, value) };
}
const call = (kv, method, path, body, token = "a".repeat(64)) => ({
  env: { SAINCHO_FACILITIES: kv },
  request: new Request(`https://example.test/api/${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }),
});

test("今日のようす：報告が出て、押し直しは上書き、別の人は追加、個人の情報は返さない", async () => {
  const kv = storage();
  assert.equal((await now.onRequestPost(call(kv, "POST", "now", { facilityId: "f1", crowd: 2 }))).status, 201);
  const again = await (await now.onRequestPost(call(kv, "POST", "now", { facilityId: "f1", crowd: 1, water: 0 }))).json();
  assert.equal(again.today.length, 1);
  assert.equal(again.today[0].c, 1);
  assert.equal(again.today[0].w, 0);
  const other = await (await now.onRequestPost(call(kv, "POST", "now", { facilityId: "f1", crowd: 3 }, "b".repeat(64)))).json();
  assert.equal(other.today.length, 2);
  const text = await (await now.onRequestGet(call(kv, "GET", "now?facilityId=f1"))).text();
  assert.ok(!/"o"/.test(text));
  const recent = await (await now.onRequestGet(call(kv, "GET", "now?recent=1"))).json();
  assert.deepEqual(recent.recent.map((r) => r.id), ["f1"]);
  assert.ok(!("o" in recent.recent[0]));
});

test("今日のようす：おかしな値・鍵なしは受け付けない", async () => {
  const kv = storage();
  for (const body of [{ facilityId: "f1" }, { facilityId: "f1", crowd: 4 }, { facilityId: "f1", crowd: "2" }, { facilityId: "_recent", crowd: 1 }, { crowd: 1 }]) assert.equal((await now.onRequestPost(call(kv, "POST", "now", body))).status, 400);
  assert.equal((await now.onRequestPost(call(kv, "POST", "now", { facilityId: "f1", crowd: 1 }, ""))).status, 401);
  assert.equal([...kv.values.keys()].filter((k) => k.startsWith("now:")).length, 0);
});

test("今日のようす：傾向は3件以上で出す。時間帯は日本時間", async () => {
  const kv = storage(), t = Date.now() - 2 * 24 * 60 * 60 * 1000;
  kv.values.set("now:v1:f2", JSON.stringify([1, 2, 3].map((c, i) => ({ t: t - i, c, w: null, o: String(i) }))));
  const got = await (await now.onRequestGet(call(kv, "GET", "now?facilityId=f2"))).json();
  assert.equal(got.today.length, 0);
  assert.equal(got.trend.reduce((a, x) => a + x.n, 0) >= 3, true);
  assert.equal(now.slotOf(Date.UTC(2027, 0, 1, 9, 0)), "平日の夜");
  assert.equal(now.slotOf(Date.UTC(2027, 0, 1, 23, 0)), "土日の朝");
});
