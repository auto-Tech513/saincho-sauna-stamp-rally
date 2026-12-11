import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import vm from "node:vm";
import {webcrypto} from "node:crypto";
import * as nearby from "../nearby.js";
import * as tourPlan from "../tour-plan.js";
import * as myGoal from "../my-goal.js";
import * as saunaCalendar from "../sauna-calendar.js";
import * as recentlyViewed from "../recently-viewed.js";
import * as evidence from "../facility-evidence.js";

const source=(await readFile(new URL("../app.js",import.meta.url),"utf8"))
  .replace(/^import\s*\{[\s\S]*?from "\.\/nearby.js";/,"")
  .replace(/^import[^\n]*from "\.\/facility-evidence.js";/m, "")
  .replace(/^import[^\n]*from "\.\/phrase.js";/m, "")
  .replace(/^import[^\n]*from "\.\/tour-plan.js";/m, "")
  .replace(/^import[^\n]*from "\.\/my-goal.js";/m, "")
  .replace(/^import[^\n]*from "\.\/sauna-calendar.js";/m, "")
  .replace(/^import[^\n]*from "\.\/recently-viewed.js";/m, "")
  .replace(/\ninit\(\);/,"\n");
const context=vm.createContext({...nearby,...evidence,URL,URLSearchParams,crypto:webcrypto,performance,console,setTimeout,clearTimeout,HTMLElement:class {},MutationObserver:class { constructor(){} observe(){} disconnect(){} },localStorage:{getItem:()=>null},location:{hostname:"localhost",pathname:"/",protocol:"http:",port:"4173"},window:{matchMedia:()=>({matches:false})},document:{querySelector:()=>({}),querySelectorAll:()=>[]}});
vm.runInContext(source,context);
vm.runInContext('appModulesReady=true;',context);
const search=(name,query)=>vm.runInContext(`matchesSearchBlob(buildSearchBlob([${JSON.stringify(name)}]),createSearchNeedles(${JSON.stringify(query)}))`,context);

test("facility spelling variants and separators return the intended name",()=>{
  for(const query of ["サウナモンキー","さうなもんきー","Sauna monkey","SAUNA　MONKEY","ｻｳﾅﾓﾝｷｰ"]){assert.ok(search("SAUNA MONKEY",query),query);}
  for(const query of ["湯〜とぴあ宝","湯ーとピア宝","ゆーとぴあ宝","湯～とぴあ 宝"]){assert.ok(search("湯～とぴあ宝",query),query);}
  assert.ok(search("SAUNACHELIN 2025","さうなしゅらん"));
  assert.equal(search("SAUNA MONKEY","存在しない施設"),false);
});
test("romaji queries match mixed kanji and kana facility names",()=>{
  assert.ok(search("天然温泉アーバンクア SPA＆LIVING","abankua"));
  assert.ok(search("天然温泉アーバンクア SPA＆LIVING","onsen"));
  assert.ok(search("ウェルビー栄","uerubi"));
  assert.ok(search("ウェルビー栄","werubi"));
  assert.equal(search("天然温泉アーバンクア SPA＆LIVING","chatgpt"),false);
});
test("equipment is not inferred from a city or poetic facility name",()=>{
  const result=vm.runInContext('getFacilityFeatures({id:"forest",name:"森と川のサウナ",city:"温泉町",trait:"wood",features:[]})',context);
  assert.equal(result.length,0);
});
test("a specific facility name is not expanded into a generic hotel category",()=>{
  const query = "ホテルモントレエーデルホフ札幌";
  assert.ok(search("ホテルモントレエーデルホフ札幌 カルロビ・バリ・スパ", query));
  assert.equal(search("ホテルエミシア札幌 スパアルパ", query), false);
  assert.equal(search("プレミアホテル-CABIN-札幌", query), false);
  assert.ok(search("セルフロウリュ", "loyly"));
});
test("a broad search does not get trapped in the first prefecture",()=>{
  vm.runInContext('PREFECTURES=[{name:"北海道"},{name:"愛知県"}]; selectedPrefecture="愛知県"; facilitySearchCache=[{facility:{prefecture:"北海道"},haystack:buildSearchBlob(["サウナ北海道"])},{facility:{prefecture:"愛知県"},haystack:buildSearchBlob(["サウナ愛知"])}]; moveToSearchPrefecture("サウナ");',context);
  assert.equal(vm.runInContext('selectedPrefecture',context),"全国");
});
test("a successful ranking read does not hide a failed registration",async()=>{
  context.fetch=async()=>({ok:true,json:async()=>({configured:true,entries:[]})});
  context.AbortSignal=AbortSignal;
  await vm.runInContext('renderLeaderboard=()=>{}; rankingWriteError="登録送信に失敗"; loadRanking()',context);
  assert.equal(vm.runInContext('rankingLastError',context),"登録送信に失敗");
});

test("compact result actions keep map and review labels unambiguous",()=>{
  const unknownMap=vm.runInContext('renderMapRouteLink({id:"unknown",name:"住所未確認のサウナ",prefecture:"愛知県"},{compact:true})',context);
  assert.match(unknownMap,/<span>地図<\/span>/);
  assert.match(unknownMap,/aria-label="Google Mapsで住所未確認のサウナを地図で探す"/);
  const shares=vm.runInContext('renderFacilityShareButtons({id:"test"},{includeReview:false})',context);
  assert.match(shares,/share-facility-native/);
  assert.match(shares,/Xでおすすめ/);
  assert.doesNotMatch(shares,/jump-reviews/);
  const detailShares=vm.runInContext('renderFacilityShareButtons({id:"test"})',context);
  assert.match(detailShares,/jump-reviews/);
});

test("a failed search preparation releases stale-result protection and allows retry", async () => {
  vm.runInContext(`
    el.facilityList = { inert: false, setAttribute(name, value) { this[name] = value; } };
    el.searchResultsStatus = { textContent: "" };
    facilitySearchCache = null;
    ensureFacilitySearchRecords = () => Promise.reject(new Error("test preparation failure"));
    console = { ...console, error() {} };
  `, context);
  assert.equal(await vm.runInContext('applySearchValue("ホテル")', context), false);
  assert.equal(vm.runInContext('el.facilityList.inert', context), false);
  assert.equal(vm.runInContext('el.facilityList["aria-busy"]', context), "false");
  assert.match(vm.runInContext('el.searchResultsStatus.textContent', context), /もう一度検索/);
});

test("visit date and export date use the local calendar day around midnight", () => {
  assert.equal(vm.runInContext('getLocalDateInputValue({getTime:()=>Date.parse("2026-10-18T16:30:00Z"),getTimezoneOffset:()=>-540})', context), "2026-10-19");
  assert.equal(vm.runInContext('getLocalDateInputValue({getTime:()=>Date.parse("2026-10-19T01:30:00Z"),getTimezoneOffset:()=>420})', context), "2026-10-18");
});

test("saunachelin award queries resolve to the tagged facilities only", () => {
  for (const [query, year] of [["サウナシュラン", 0], ["さうなしゅらん", 0], ["saunachelin", 0], ["SAUNACHELIN", 0], ["サウナシェラン", 0], ["サウナシュラン2025", 2025], ["saunachelin 2024", 2024], ["シュラン", 0], ["しゅらん", 0], ["サウナシュラン2025年", 2025]]) {
    assert.equal(vm.runInContext(`getSaunachelinAwardYear(${JSON.stringify(query)})`, context), year, query);
  }
  for (const query of ["サウナ", "サウナ東京", "サウナシュラン20255", "ホテル", "サウナシュラン年", "ミシュラン"]) {
    assert.equal(vm.runInContext(`getSaunachelinAwardYear(${JSON.stringify(query)})`, context), null, query);
  }
  vm.runInContext(`
    selectedPrefecture = "全国";
    activeFilter = "all";
    selectedFeatureFilters = new Set();
    facilitySearchCache = [
      { facility: { id: "award2025", prefecture: "東京都", tags: ["SAUNACHELIN 2025"] }, features: [], haystack: buildSearchBlob(["受賞サウナ"]) },
      { facility: { id: "award2024", prefecture: "愛知県", tags: ["SAUNACHELIN 2024"] }, features: [], haystack: buildSearchBlob(["受賞サウナ愛知"]) },
      { facility: { id: "plain", prefecture: "東京都", tags: [] }, features: [], haystack: buildSearchBlob(["SAUNA"]) },
    ];
    searchTerm = "サウナシュラン";
    searchNeedles = createSearchNeedles("サウナシュラン");
  `, context);
  assert.deepEqual([...vm.runInContext(`getFilteredFacilities().map((f) => f.id)`, context)], ["award2025", "award2024"]);
  vm.runInContext(`searchTerm = "saunachelin2025"; searchNeedles = createSearchNeedles("saunachelin2025");`, context);
  assert.deepEqual([...vm.runInContext(`getFilteredFacilities().map((f) => f.id)`, context)], ["award2025"]);
  vm.runInContext(`searchTerm = "シュラン"; searchNeedles = createSearchNeedles("シュラン");`, context);
  assert.deepEqual([...vm.runInContext(`getFilteredFacilities().map((f) => f.id)`, context)], ["award2025", "award2024"]);
  // Card badge: winners show their years, hall-of-fame is marked, others show nothing
  assert.match(vm.runInContext(`renderSaunachelinAwardBadge({ id: "x1", tags: ["SAUNACHELIN 2018", "SAUNACHELIN 2019"] })`, context), /SAUNACHELIN 2018・2019 受賞/);
  assert.match(vm.runInContext(`renderSaunachelinAwardBadge({ id: "si-tokyo-67270", tags: ["SAUNACHELIN 2023"] })`, context), /殿堂入り/);
  assert.equal(vm.runInContext(`renderSaunachelinAwardBadge({ id: "x2", tags: [] })`, context), "");
  // Official-site link: labelled as a destination, not a category stamp
  const officialBadge = vm.runInContext(`renderFacilitySourceBadge({ source: "公式", officialUrl: "https://example.com/", sourceUrl: "https://example.com/" })`, context);
  assert.match(officialBadge, />公式サイト↗</);
  assert.match(officialBadge, /href="https:\/\/example\.com\/"/);
  const sourceOnlyBadge = vm.runInContext(`renderFacilitySourceBadge({ source: "SaunaTime", officialUrl: "", sourceUrl: "https://saunatime.jp/saunas/15/" })`, context);
  assert.doesNotMatch(sourceOnlyBadge, /公式サイト/);
  assert.match(sourceOnlyBadge, />SaunaTime</);
});
test("facility photo link points to a Google Maps search and photo-less facilities use the SVG fallback", () => {
  const link = vm.runInContext(`renderFacilityPhotoLink({ id: "photo-1", name: "テストの湯", prefecture: "富山県", city: "富山市" })`, context);
  assert.match(link, />写真を見る（Googleマップ）↗</);
  assert.match(link, /href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=/);
  assert.match(link, /data-photo-link/);
  assert.match(link, /data-id="photo-1"/);
  const photo = vm.runInContext(`getFacilityPhoto({ id: "photo-2", name: "プレースホルダの湯", prefecture: "富山県" })`, context);
  assert.equal(photo.isFallback, true);
});

test("place names typed in hiragana, katakana or romaji match the kanji place (official readings only)", async () => {
  const readings = await import("../search-readings.js");
  const { PREFECTURES: allPrefectures } = await import("../data.js");
  const readingSource = await readFile(new URL("../search-readings.js", import.meta.url), "utf8");
  assert.match(readingSource, /https:\/\/www\.soumu\.go\.jp\/main_content\/000925835\.xlsx/);
  assert.match(readingSource, /取得日\s+\d{4}-\d{2}-\d{2}/);
  assert.equal(readings.PLACE_READINGS_SOURCE.page, "https://www.soumu.go.jp/denshijiti/code.html");
  const names = new Set(readings.PLACE_READINGS.split("|").map((entry) => entry.split(":")[1]));
  for (const pref of allPrefectures) assert.ok(names.has(pref.name), `${pref.name} has a reading`);
  vm.runInContext(`placeReadingIndex = buildPlaceReadingIndex(${JSON.stringify(readings.PLACE_READINGS)}); PREFECTURES = ${JSON.stringify(allPrefectures)};`, context);
  try {
    for (const query of ["しんじゅく", "シンジュク", "ｼﾝｼﾞｭｸ", "しんじゅくく", "shinjuku", "しんじゅ"]) {
      assert.ok(search("東京都新宿区西新宿1-1", query), query);
    }
    for (const query of ["ほっかいどう", "ホッカイドウ", "hokkaido", "さっぽろ", "サッポロ"]) {
      assert.ok(search("北海道札幌市中央区南3条西", query), query);
    }
    assert.ok(search("大阪府大阪市北区", "おおさか"));
    assert.ok(search("大阪府大阪市北区", "オオサカ"));
    assert.equal(search("東京都港区芝公園", "しんじゅく"), false);
    assert.equal(search("北海道札幌市中央区", "おおさか"), false);
    // 1文字・1字だけ残る地名は広げない（「北区」→「北」、「津市」→「津」）
    assert.deepEqual([...vm.runInContext(`findPlaceNamesByReading("つ")`, context)], []);
    assert.ok(!vm.runInContext(`findPlaceNamesByReading("きた")`, context).includes("北"));
    // 漢字の検索語は読みで広げない
    assert.deepEqual([...vm.runInContext(`findPlaceNamesByReading("新宿")`, context)], []);
    // 都道府県の候補は読みの先頭2文字から
    assert.deepEqual([...vm.runInContext(`findPrefectureSuggestions("ほっ").map((p) => p.name)`, context)], ["北海道"]);
    assert.ok(vm.runInContext(`findPrefectureSuggestions("おおさか").map((p) => p.name)`, context).includes("大阪府"));
    // 施設名そのものの読みは持たない（ひらがな・カタカナの相互変換は従来どおり）
    assert.ok(search("ゴクラク湯", "ごくらく"));
  } finally {
    vm.runInContext(`placeReadingIndex = null;`, context);
  }
});
