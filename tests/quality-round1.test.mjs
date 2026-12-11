import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import * as nearby from "../nearby.js";
import * as tourPlan from "../tour-plan.js";
import * as myGoal from "../my-goal.js";
import * as saunaCalendar from "../sauna-calendar.js";
import * as recentlyViewed from "../recently-viewed.js";
import * as evidence from "../facility-evidence.js";

const source = (await readFile(new URL("../app.js", import.meta.url), "utf8"))
  .replace(/^import\s*\{[\s\S]*?from "\.\/nearby.js";/, "")
  .replace(/^import[^\n]*from "\.\/facility-evidence.js";/m, "")
  .replace(/^import[^\n]*from "\.\/phrase.js";/m, "")
  .replace(/^import[^\n]*from "\.\/tour-plan.js";/m, "")
  .replace(/^import[^\n]*from "\.\/my-goal.js";/m, "")
  .replace(/^import[^\n]*from "\.\/sauna-calendar.js";/m, "")
  .replace(/^import[^\n]*from "\.\/recently-viewed.js";/m, "")
  .replace(/\ninit\(\);/, "\n");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
function harness() {
  let failWrite = false, geoCalls = 0;
  const writes = [], status = { textContent: "" };
  const context = vm.createContext({ ...nearby, ...evidence, ...tourPlan, ...myGoal, ...saunaCalendar, ...recentlyViewed, URL, URLSearchParams, crypto: webcrypto, performance, console, AbortSignal, HTMLElement: class {}, MutationObserver: class { constructor(){} observe(){} disconnect(){} },
    localStorage: { getItem: () => null, setItem: (key, value) => { if (failWrite) throw new Error("QuotaExceededError"); writes.push({ key, value }); } },
    location: { hostname: "localhost", pathname: "/", protocol: "http:", port: "8788" },
    window: { matchMedia: () => ({ matches: false }), setTimeout, clearTimeout },
    navigator: { geolocation: { getCurrentPosition: resolve => { geoCalls++; resolve({ coords: {} }); } } },
    document: { querySelector: () => status, querySelectorAll: () => [] },
  });
  vm.runInContext(source, context);
  vm.runInContext('invalidateFacilityCaches=()=>{}; renderAll=()=>{}; showToast=()=>{}; el.settingsDialog={open:false};', context);
  return { context, writes, status, run: code => vm.runInContext(code, context), fail: () => { failWrite = true; }, geoCalls: () => geoCalls };
}
function payload(state = {}) {
  return JSON.stringify({ app: "saincho", version: 1, state: { visited: { sample: { at: "2026-10-22T00:00:00Z" } }, wishlist: {}, favorites: {}, customFacilities: [], ...state } });
}

test("foreign JSON, future versions, malformed maps and prototype keys cannot replace records", () => {
  const h = harness();
  h.run('state.visited.keep={at:"2026-10-22T00:00:00Z"}');
  for (const text of ['{}', '[]', '{"state":{}}', payload().replace('"version":1', '"version":2'), payload({ visited: [] }), payload({ visited: { invalid: true } }), '{"__proto__":{}}']) {
    h.context.text = text;
    assert.throws(() => h.run('parseRecordBackup(text)'));
  }
  assert.equal(h.run('Boolean(state.visited.keep)'), true);
  assert.equal(h.writes.length, 0);
});

test("valid backup keeps private notes and visits without importing permission or an active check-in", () => {
  const h = harness();
  h.context.text = payload({ facilityMemos: { sample: { text: "非公開メモ", updatedAt: "2026-10-22" } }, nearbyNotifications: true, locationConsentVersion: 1, activeCheckin: { facilityId: "sample", startedAt: "2026-10-22T00:00:00Z" } });
  assert.equal(h.run('parseRecordBackup(text).facilityMemos.sample.text'), "非公開メモ");
  assert.equal(h.run('parseRecordBackup(text).nearbyNotifications'), false);
  assert.equal(h.run('parseRecordBackup(text).locationConsentVersion'), 0);
  assert.equal(h.run('parseRecordBackup(text).activeCheckin'), null);
});

test("storage failure leaves live records untouched", () => {
  const h = harness();
  h.run('state.visited.keep={at:"2026-10-22T00:00:00Z"}');
  h.fail();
  assert.throws(() => h.run('commitRecordReplacement(createState())'));
  assert.equal(h.run('Boolean(state.visited.keep)'), true);
});

test("cancelled import does not write and explains that records were retained", async () => {
  const h = harness();
  h.context.backupText = payload();
  h.run('confirmRecordAction=async()=>false;');
  await h.run('importState({target:{files:[{size:100,name:"backup.json",text:async()=>backupText}],value:"selected"}})');
  assert.equal(h.writes.length, 0);
  assert.match(h.status.textContent, /キャンセル/);
});

test("geolocation cannot run before explanatory consent", async () => {
  const h = harness();
  h.run('confirmRecordAction=async()=>false;');
  await assert.rejects(h.run('getCurrentPosition()'));
  assert.equal(h.geoCalls(), 0);
  h.run('confirmRecordAction=async()=>true;');
  await h.run('getCurrentPosition()');
  assert.equal(h.geoCalls(), 1);
});

test("backup controls are adjacent, confirmations are labelled and restore is not destructive by default", () => {
  // バックアップは記録ビュー最下部の <details class="record-backup"> に移設済み。
  // 位置ではなく、同じブロック内に書き出し/読み込みが揃っていることを確認する。
  const backupStart = html.indexOf('<details class="record-backup"');
  const section = html.slice(backupStart, html.indexOf('id="backupStatus"', backupStart));
  assert.match(section, /id="exportButton"/);
  assert.match(section, /id="importInput"/);
  assert.match(html, /id="recordConfirmDialog" aria-labelledby="recordConfirmTitle" aria-describedby="recordConfirmDescription"/);
  assert.match(html, /value="cancel" autofocus/);
  assert.match(source, /公開済みの口コミ・募集・ランキング/);
});

test("cards use real independent links and every product-card renderer discloses advertising", () => {
  assert.doesNotMatch(source, /data-detail-card=[^\n]*role="link"/);
  assert.match(source, /class="facility-title-link" href=/);
  for (const name of ["renderGearCard", "renderGuideGearCard", "renderArticleGearItem", "renderCompactGearLink"]) {
    const body = source.slice(source.indexOf(`function ${name}(`)).split("\nfunction ")[0];
    assert.match(body, /PR・広告リンク/);
  }
  assert.match(source, /el\.settingsDialog\.showModal\(\)/);
});

test("backup hint shows only after the first stamp and only until dismissed", () => {
  const h = harness();
  assert.equal(h.run("shouldShowBackupHint(0, false)"), false);
  assert.equal(h.run("shouldShowBackupHint(1, false)"), true);
  assert.equal(h.run("shouldShowBackupHint(3, false)"), true);
  assert.equal(h.run("shouldShowBackupHint(1, true)"), false);
});

test("dismissing the backup hint persists the flag and hides the hint without touching records", () => {
  const h = harness();
  h.run('state.visited.keep={at:"2026-10-22T00:00:00Z"}');
  h.run("dismissBackupHint()");
  assert.equal(h.writes.some((w) => w.key === "saincho-backup-hint-dismissed-v1" && /^\d{10,}$/.test(w.value)), true);
  assert.equal(h.run("el.backupHint.hidden"), true);
  assert.equal(h.run("Boolean(state.visited.keep)"), true);
});

test("facility cards render no address line when the facility has no address", () => {
  const h = harness();
  assert.equal(h.run('renderFacilityAddress({ name: "x", prefecture: "北海道", city: "札幌市" })'), "");
  const withAddress = h.run('renderFacilityAddress({ name: "x", prefecture: "北海道", city: "札幌市", address: "〒060-0001 北海道札幌市中央区北1条西1丁目1" })');
  assert.equal(withAddress.includes("北1条西1丁目1"), true);
});

test("restricted facilities get the tenant-only status and are not stamp actions", () => {
  const h = harness();
  assert.equal(h.run('getFacilityStatus({ status: "restricted" }).badge'), "テナント専用");
  assert.equal(h.run('getFacilityStatus({ status: "restricted" }).action'), "一般利用不可");
  assert.equal(h.run('getFacilityStatus({})'), null);
});

test("special award years render as 特別賞, regular years as 受賞", () => {
  const h = harness();
  const special = h.run('renderSaunachelinAwardBadge({ id: "manual-fukuoka-reboot", tags: ["SAUNACHELIN 2026"], specialAwardYears: [2026] })');
  assert.equal(special.includes("SAUNACHELIN 2026 特別賞"), true);
  const regular = h.run('renderSaunachelinAwardBadge({ id: "x", tags: ["SAUNACHELIN 2026"] })');
  assert.equal(regular.includes("SAUNACHELIN 2026 受賞"), true);
  const mixed = h.run('renderSaunachelinAwardRow({ id: "x", tags: ["SAUNACHELIN 2025", "SAUNACHELIN 2026"], specialAwardYears: [2026] })');
  assert.equal(mixed.includes("2025年 受賞／2026年 特別賞"), true);
});

test("guide source check dates format per article with a safe fallback", () => {
  const h = harness();
  assert.equal(h.run('formatJaDate("2026-11-11")'), "2026年11月11日");
  assert.equal(h.run('formatJaDate("2026-11-04")'), "2026年11月4日");
  assert.equal(h.run('formatJaDate("")'), "2026年11月4日");
});

test("closed facility cards hide the wishlist button unless already wished", () => {
  const h = harness();
  const closed = h.run('renderFacilityCard({ id: "closed-1", name: "閉店館", prefecture: "福井県", city: "敦賀市", status: "closed", tags: [] })');
  assert.equal(closed.includes('data-action="wishlist"'), false);
  assert.equal(closed.includes("閉店"), true);
  const open = h.run('renderFacilityCard({ id: "open-1", name: "営業館", prefecture: "福井県", city: "敦賀市", tags: [] })');
  assert.equal(open.includes('data-action="wishlist"'), true);
});

test("unvisited cards fold activity and review actions into more-actions", () => {
  const h = harness();
  const card = h.run('renderFacilityCard({ id: "fold-1", name: "未訪問館", prefecture: "福井県", city: "敦賀市", tags: [] })');
  const [visiblePart, foldPart] = card.split('<details class="card-more-actions">');
  assert.equal(visiblePart.includes('data-action="open-activity"'), false);
  assert.equal(visiblePart.includes('data-action="jump-reviews"'), false);
  assert.equal(visiblePart.includes('data-action="stamp"'), true);
  assert.equal(foldPart.includes('data-action="open-activity"'), true);
  assert.equal(foldPart.includes('data-action="jump-reviews"'), true);
  assert.equal(foldPart.includes("その他の操作"), true);
});

test("visited cards keep the activity action visible and fold only reviews", () => {
  const h = harness();
  h.run('state.visited["fold-2"] = { at: "2026-11-11T00:00:00.000Z" }');
  const card = h.run('renderFacilityCard({ id: "fold-2", name: "訪問済館", prefecture: "福井県", city: "敦賀市", tags: [] })');
  const [visiblePart, foldPart] = card.split('<details class="card-more-actions">');
  assert.equal(visiblePart.includes('data-action="open-activity"'), true);
  assert.equal(visiblePart.includes('data-action="jump-reviews"'), false);
  assert.equal(foldPart.includes('data-action="jump-reviews"'), true);
  assert.equal(foldPart.includes('data-action="open-activity"'), false);
});

test("passport tile labels distinguish excluded facilities from unvisited ones", () => {
  const h = harness();
  assert.equal(h.run('getStampTileDateLabel({ status: "closed" }, null)'), "閉店・押印対象外");
  assert.equal(h.run('getStampTileDateLabel({ status: "restricted" }, null)'), "テナント専用・押印対象外");
  assert.equal(h.run('getStampTileDateLabel({ status: "suspended" }, null)'), "臨時休業・押印対象外");
  assert.equal(h.run('getStampTileDateLabel({}, null)'), "未押印");
  const visitedClosed = h.run('getStampTileDateLabel({ status: "closed" }, { at: "2026-11-01T00:00:00.000Z" })');
  assert.equal(visitedClosed.endsWith("（閉店）"), true);
  const visitedOpen = h.run('getStampTileDateLabel({}, { at: "2026-11-01T00:00:00.000Z" })');
  assert.equal(visitedOpen.includes("（"), false);
});

test("wishlist cannot be newly added for closed or restricted facilities", () => {
  const h = harness();
  assert.equal(h.run('canAddWishlist({ status: "closed" })'), false);
  assert.equal(h.run('canAddWishlist({ status: "restricted" })'), false);
  assert.equal(h.run('canAddWishlist({ status: "suspended" })'), true);
  assert.equal(h.run('canAddWishlist({})'), true);
});

test("restricted facilities hide the wishlist button on cards like closed ones", () => {
  const h = harness();
  const card = h.run('renderFacilityCard({ id: "restricted-1", name: "専用館", prefecture: "福岡県", city: "中央区", status: "restricted", tags: [] })');
  assert.equal(card.includes('data-action="wishlist"'), false);
  const open = h.run('renderFacilityCard({ id: "open-2", name: "営業館", prefecture: "福岡県", city: "中央区", tags: [] })');
  assert.equal(open.includes('data-action="wishlist"'), true);
});

test("first steps card shows only right after the very first stamp", () => {
  const h = harness();
  assert.equal(h.run('shouldShowFirstSteps(0, false)'), false);
  assert.equal(h.run('shouldShowFirstSteps(1, false)'), true);
  assert.equal(h.run('shouldShowFirstSteps(1, true)'), false);
  assert.equal(h.run('shouldShowFirstSteps(2, false)'), false);
});
