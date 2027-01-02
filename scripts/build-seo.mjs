import { SENTO_CHECKED, SENTO_FEES, SENTO_NEXT } from "../sento-fees.js";
import { createHash } from "node:crypto";
import * as dataSource from "../data.js";
import * as contentSource from "../content.js";
import * as newsSource from "../news.js";
import * as evidenceSource from "../facility-evidence.js";
import { execFile } from "node:child_process";
import { promises as fs, readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { DATASET_META, PREFECTURES, SEED_FACILITIES } from "../data.js";
import { GEAR_PRODUCTS, GUIDE_FAQS, SAMESHI_SPOTS, SAUNA_ARTICLES, SAUNA_REFERENCES } from "../content.js";
import { renderFollowUp, NEWS_CATEGORIES, SAUNA_GLOSSARY, SAUNA_NEWS, getPublishedNews, renderNewsBlocks, renderParagraph, renderSaunaTerms, renderSmartList, renderZukai } from "../news.js";
import { adultPrice, openHours, buildPriceIndex, groupInsightHtml, insightOf, insightHtml, isGym } from "./facility-insight.mjs";
import { getSameFacilityKey, FACILITY_EVIDENCE, applyFacilityEvidence, getFacilityEvidence, getMissingEvidenceFields, getVerifiedFeatures, isFitnessFacility, splitPostalCodeFromAddress } from "../facility-evidence.js";
import { haversineDistanceKm } from "../nearby.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const execFileAsync = promisify(execFile);
const OUT = path.join(ROOT, "public");
const APP_URL = "https://saincho.jp";
const OG_IMAGE = `${APP_URL}/assets/saincho-og-v2.png`;
const OFFICIAL_BLOG_URL = "https://saincho-official.hatenablog.com/";
const OFFICIAL_X_URL = "https://x.com/saincho_jp";
const FACILITY_FAQ_CATEGORIES = [
  ["営業時間", ["営業時間", "施設営業時間", "開館時間"]],
  ["料金", ["料金", "入浴料金", "入浴料", "入館料", "利用料金", "サウナ料金", "料金（入泉料）", "利用料"]],
  ["定休日", ["定休日", "休館日", "休業日", "休日"]],
  ["泉質", ["泉質"]],
  ["利用条件", ["利用条件"]],
  ["営業状況", null], // ラベルが「営業状況」で始まるもの
  // 設備・電話は公式照合済みfactとして本文表示済みだがFAQ対象外だったため、
  // FAQが2件に届かない施設ページ（2026-12-23実測409件中282件）が残っていた。
  // 末尾に置くことで、既に6件そろっているページのFAQ構成は変わらない。
  ["設備", ["設備"]],
  ["電話", ["電話", "電話番号"]],
];
const INDEXNOW_KEY = createHash("sha256").update(APP_URL).digest("hex").slice(0, 32);
const CHUNK_SIZE = 2500;
const ASSET_FILES = [
  "assets/saincho-header-ritual.webp",
  "assets/saincho-og-v2.png",
  "assets/achievement-mascot.webp",
  "assets/sauna-hero.webp",
  "assets/screenshot-mobile.png",
  "assets/sameshi-sprite-v1.webp",
  "assets/saincho-gear-editorial-v1.jpg",
  "assets/japan-map-mobile.svg",
];
const ICON_FILES = [
  "icons/apple-touch-icon.png",
  "icons/favicon-16.png",
  "icons/favicon-32.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-512-maskable.png",
  "icons/icon-source.png",
  "icons/saincho-icon-1024.png",
];
const HIDDEN_TAGS = new Set([
  "SaunaTime掲載",
  "サウナイキタイ掲載",
  "県別スターター",
  "県別30件補強",
  "県別50件補強",
  "ユーザー指定追加",
  "みんなの追加",
  "指定リスト",
  "地域照合",
  "指定リスト/地域照合",
  "設備未確認",
  "営業要確認",
  "要確認",
  "注目",
  "名店",
  "自然",
  "街サウナ",
  "温浴",
]);

const PREF_SLUG = new Map(PREFECTURES.map((pref) => [pref.name, pref.slug]));
const { facilities: CANONICAL_FACILITIES, aliases: FACILITY_ALIASES } = dedupeFacilitiesForSeo(SEED_FACILITIES.map(applyFacilityEvidence));
const SEARCHABLE_FACILITIES = CANONICAL_FACILITIES.filter((facility) => !isFitnessFacility(facility));
const PREF_FACILITY_COUNTS = new Map();
for (const facility of SEARCHABLE_FACILITIES) {
  PREF_FACILITY_COUNTS.set(facility.prefecture, (PREF_FACILITY_COUNTS.get(facility.prefecture) || 0) + 1);
}
// トップの数字の帯の定義（2026-11-26 オーナー指示で実データに統一。運営・データ方針ページにも同じ定義を掲載）:
// 掲載施設 = 台帳のシード総数（SEED_FACILITIES.length。重複統合前）
// 公式照合済み = 公式照合プロファイルの総数（FACILITY_EVIDENCE.length。監査 audit-data の
// officialProfilesWithFieldEvidence と同じ定義で、検索対象に限定しない）
// ヒーローの「候補」とメタ説明は通常検索の対象（SEARCHABLE_FACILITIES）を指し、帯とは別定義。
const LISTED_FACILITIES_COUNT = SEED_FACILITIES.length;
const VERIFIED_PROFILES_COUNT = FACILITY_EVIDENCE.length;
function getFacilityLastmod(facility) {
  const dates = [facility.sourceCheckedAt, facility.addressCheckedAt, ...((getFacilityEvidence(facility)?.facts || []).map((fact) => fact.checkedAt))].filter(Boolean).sort();
  // 施設ページに質問と答え・近くの施設を常に出すようにした日（2027-01-02。その前は「図で見る」を足した 2026-12-31）。ページの中身が変わったので、最終更新日もそれより前にはしない
  const added = getFacilityEvidence(facility) || facility.lat ? "2027-01-02" : "";
  return [dates.at(-1) || LASTMOD.data, added].filter(Boolean).sort().at(-1);
}
// Relative labels ("確認からN日経過" / "本日確認") must NOT be baked in at build time:
// they go stale the next day and start claiming a freshness the page does not have
// (critical audit J, 2026-11-07). Emit an empty placeholder span instead; a small
// inline script in wrapSsr fills it at view time. Without JS only the absolute
// date is shown, which is never false.
function daysElapsedLabel(date) {
  if (!date) return "";
  return `<span data-elapsed-since="${escapeAttr(date)}"></span>`;
}
// 出どころ（住所の出典・各確認日・公式URLの取得元・照合方式）を混ぜずに項目別に表示する。
// 旧実装は複数の日付を「参照元の確認日」1行に統合し、公式照合日を参照元確認日と表示する取り違えがあった。
function renderProvenanceRows(facility, evidence) {
  const rows = [];
  const address = getAddress(facility);
  if (address && facility.addressSource) {
    rows.push(`<div><dt>住所の出典</dt><dd>${escapeHtml(facility.addressSource)}${facility.addressCheckedAt ? `（確認日 <time datetime="${escapeAttr(facility.addressCheckedAt)}">${escapeHtml(facility.addressCheckedAt)}</time>${daysElapsedLabel(facility.addressCheckedAt)}）` : ""}</dd></div>`);
  } else if (address && facility.addressCheckedAt) {
    rows.push(`<div><dt>住所の確認日</dt><dd><time datetime="${escapeAttr(facility.addressCheckedAt)}">${escapeHtml(facility.addressCheckedAt)}</time>${daysElapsedLabel(facility.addressCheckedAt)}</dd></div>`);
  }
  if (facility.sourceCheckedAt) {
    rows.push(`<div><dt>参照元の確認日</dt><dd><time datetime="${escapeAttr(facility.sourceCheckedAt)}">${escapeHtml(facility.sourceCheckedAt)}</time>${daysElapsedLabel(facility.sourceCheckedAt)}</dd></div>`);
  }
  if (facility.officialUrl && facility.officialUrlSource) {
    rows.push(`<div><dt>公式URLの取得元</dt><dd>${escapeHtml(facility.officialUrlSource)}</dd></div>`);
  }
  if (evidence) {
    rows.push(`<div><dt>公式情報の照合方式</dt><dd>${evidence.method === "official-labeled-fields" ? "公式ページの項目別掲載値を取得して照合" : "公式ページを項目別に照合"}</dd></div>`);
  }
  return rows.join("");
}
// note が住所そのもの（または施設名だけ）の場合は紹介文として出さない（住所の二重表示の是正）。
const SAUNACHELIN_HALL_OF_FAME_IDS = new Set(["manual-aichi-wellbe-sakae", "st-kumamoto-82", "st-kanagawa-4", "official-saga-mifuneyama-rakan", "st-nagano-4544", "sc2025-ochiairo", "si-hokkaido-4521", "si-tokyo-67270"]);

function formatJaDate(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ""));
  if (!match) return "2026年11月4日";
  return `${Number(match[1])}年${Number(match[2])}月${Number(match[3])}日`;
}

function saunachelinAwardYears(facility) {
  return (facility.tags || [])
    .map((tag) => /^saunachelin\s+(20\d{2})$/i.exec(String(tag).trim()))
    .filter(Boolean)
    .map((match) => Number(match[1]))
    .sort((a, b) => a - b);
}

function saunachelinAwardText(facility, years) {
  const specials = new Set(facility.specialAwardYears || []);
  const regular = years.filter((year) => !specials.has(year));
  const special = years.filter((year) => specials.has(year));
  const parts = [];
  if (regular.length) parts.push(`${regular.join("・")}年 受賞`);
  if (special.length) parts.push(`${special.join("・")}年 特別賞`);
  return parts.join("／");
}

function saunachelinAwardRow(facility) {
  const years = saunachelinAwardYears(facility);
  if (!years.length) return "";
  const ids = [facility.id, ...(facility.legacyIds || [])];
  const hallOfFame = ids.some((id) => SAUNACHELIN_HALL_OF_FAME_IDS.has(id));
  return `<div><dt>サウナシュラン</dt><dd>${saunachelinAwardText(facility, years)}（TTNE主催）${hallOfFame ? "／殿堂入り" : ""} <a href="https://www.saunachelin.com/" rel="noreferrer">公式サイト</a></dd></div>`;
}

function displayNote(facility) {
  const note = String(facility.note || "").trim();
  if (!note) return "";
  const squash = (value) => String(value).replace(/\s+/g, "");
  const address = getAddress(facility);
  if (address) {
    const addressCore = address.startsWith(facility.prefecture) ? address.slice(facility.prefecture.length) : address;
    if (squash(note) === squash(address) || squash(note) === squash(addressCore)) return "";
  }
  if (squash(note) === squash(facility.name || "")) return "";
  return note;
}
const INDEXABLE_FACILITIES = CANONICAL_FACILITIES.filter(isIndexableFacility);
// city には「名古屋市西区浅間」のように住所の残りが混ざる値があるため、市区町村の単位まで正規化してグループ化する。
// 市区町村名を取り出す。名前の途中に「市・町・村」を含む自治体（四日市市・十日町市・東村山市など）や、
// 「西村山郡」「余市郡」のような郡名を、最初の「市・町・村」で切らない（2026-12-28）
const MUNICIPALITY_WITH_INNER_SUFFIX = /^(?:四日市市|廿日市市|野々市市|東村山市|武蔵村山市|羽村市|十日町市|大町市|田村市|大村市|余市町|上市町|下市町|玉村町|大町町)/;
function municipalityOf(text) {
  const district = text.match(/^(.+?郡)(?!市)/)?.[1] || "";
  const rest = text.slice(district.length);
  const known = rest.match(MUNICIPALITY_WITH_INNER_SUFFIX);
  if (known) return district + known[0];
  const plain = rest.match(/^(.+?(?:市|町|村))/);
  return plain ? district + plain[1] : "";
}
function cityKeyOf(facility) {
  const head = String(facility.city || "").split(/\s/)[0];
  if (!head) return "";
  const ward = head.match(/^(.+?区)/);
  if (ward) return ward[1];
  return municipalityOf(head) || head;
}
// city 欄が空の施設は、同市ピアの対象から漏れて被リンクが都道府県ページの
// 1件だけになっていた（2026-12-27 実測で fac0 の大半がこの型）。住所欄には
// 市区町村が明記されているため、ピアのグループ化キーに限り住所から補う。
// 表示用の cityKeyOf 自体は変えない（サ飯マッチング等の既存挙動を維持）。
function cityKeyFromAddress(facility) {
  const raw = String(facility.address || "").replace(/^〒\s*\d{3}[-−‐－ー]?\d{4}\s*/, "").replace(/\s+/g, "");
  const rest = raw.startsWith(facility.prefecture || "") ? raw.slice((facility.prefecture || "").length) : raw;
  const ward = rest.match(/^(.+?市.+?区)/);
  if (ward) return ward[1];
  const city = municipalityOf(rest);
  if (city) return city;
  const wardOnly = rest.match(/^(.+?区)/);
  return wardOnly ? wardOnly[1] : "";
}
function cityKeyForPeers(facility) {
  return cityKeyOf(facility) || cityKeyFromAddress(facility);
}
// 都道府県ページの見出し用。市だけで登録された政令指定都市の施設は、住所にある区まで分ける
function cityKeyForPref(facility) {
  const key = cityKeyForPeers(facility);
  if (!key.endsWith("市")) return key;
  const fromAddress = cityKeyFromAddress(facility);
  return fromAddress.startsWith(key) && fromAddress.endsWith("区") ? fromAddress : key;
}
// 市区ごとの一覧ページ（/area/<県>/<市区>/）。政令指定都市は市でまとめ、東京23区は区ごと。
// 掲載が少ない市区は、県ページの見出しで足りるため作らない（内容の薄いページを増やさない）
const AREA_MIN_FACILITIES = 8;
const AREA_FEATURES = [["個室", "個室サウナがある施設"], ["温泉付き", "温泉も楽しめる施設"], ["宿泊可", "泊まれる施設"], ["貸切可", "貸切にできる施設"], ["男女共用", "男女で一緒に利用できる施設"]];
const areaNameOf = (key) => key.replace(/^(.+?市).+区$/, "$1").replace(/^.+?郡(?=.+[町村]$)/, "");
const areaCityOf = (facility) => areaNameOf(cityKeyForPref(facility));
const AREA_PAGES = [];
for (const pref of PREFECTURES) {
  const groups = new Map();
  for (const facility of INDEXABLE_FACILITIES) {
    if (facility.prefecture !== pref.name || facility.status === "closed") continue;
    const city = areaCityOf(facility);
    if (!/[市区町村]$/.test(city)) continue;
    if (!groups.has(city)) groups.set(city, []);
    groups.get(city).push(facility);
  }
  for (const [city, facilities] of [...groups].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "ja"))) {
    if (facilities.length >= AREA_MIN_FACILITIES) AREA_PAGES.push({ pref, city, facilities, route: `/area/${pref.slug}/${encodeURIComponent(city)}/` });
  }
}
const AREA_PAGE_BY_KEY = new Map(AREA_PAGES.map((area) => [`${area.pref.name}|${area.city}`, area]));
const areaPageOf = (facility) => AREA_PAGE_BY_KEY.get(`${facility.prefecture}|${areaCityOf(facility)}`);
const CITY_PEERS = new Map();
for (const peer of INDEXABLE_FACILITIES) {
  if (peer.status) continue;
  const cityKey = cityKeyForPeers(peer);
  if (!cityKey) continue;
  const key = `${peer.prefecture}|${cityKey}`;
  if (!CITY_PEERS.has(key)) CITY_PEERS.set(key, []);
  CITY_PEERS.get(key).push(peer);
}
const COORD_FACILITIES_BY_PREF = new Map();
for (const peer of INDEXABLE_FACILITIES) {
  if (peer.status) continue;
  const lat = Number(peer.lat);
  const lng = Number(peer.lng);
  if (!(lat >= 20 && lat <= 46 && lng >= 122 && lng <= 154)) continue;
  if (!COORD_FACILITIES_BY_PREF.has(peer.prefecture)) COORD_FACILITIES_BY_PREF.set(peer.prefecture, []);
  COORD_FACILITIES_BY_PREF.get(peer.prefecture).push({ facility: peer, lat, lng });
}
// 被リンク保証（2026-12-27）：関係リンク（同市ピア＋近隣5件）から1件も
// リンクされない indexable 施設が実測で415件あったため、座標のある施設に
// ついては最寄り施設の「近くのサウナ」リストへ追加して保証する。見出し・
// 書式は従来どおりで、追加は1施設あたり最大5件（距離順）まで。
// 2027-01-01：0件だけでなく、2件以下の施設（実測744件）も3件までそろえる。座標が無い
// などで足りない施設は、同じ県の施設ページの「同じ県のほかのサウナ」で受ける（PREF_WEAK）。
const NEARBY_EXTRA = new Map();
const PREF_WEAK = new Map();
const PREF_ORDER = new Map();
const MIN_INBOUND = 3;
{
  const relationsInbound = new Map();
  const NEAR5 = new Map();
  const bump = (id) => relationsInbound.set(id, (relationsInbound.get(id) || 0) + 1);
  for (const source of CANONICAL_FACILITIES) {
    const key = cityKeyForPeers(source);
    const cityList = key ? (CITY_PEERS.get(`${source.prefecture}|${key}`) || []) : [];
    const selfIndex = cityList.findIndex((peer) => peer.id === source.id);
    const others = cityList.filter((peer) => peer.id !== source.id);
    if (others.length) {
      Array.from({ length: Math.min(5, others.length) }, (_, offset) => others[((selfIndex < 0 ? 0 : selfIndex) + offset) % others.length])
        .forEach((peer) => bump(peer.id));
    }
    const lat = Number(source.lat);
    const lng = Number(source.lng);
    if (lat >= 20 && lat <= 46 && lng >= 122 && lng <= 154) {
      (COORD_FACILITIES_BY_PREF.get(source.prefecture) || [])
        .filter((entry) => entry.facility.id !== source.id)
        .map((entry) => ({ facility: entry.facility, km: haversineDistanceKm(lat, lng, entry.lat, entry.lng) }))
        .sort((a, b) => a.km - b.km)
        .slice(0, 5)
        .forEach((entry) => {
          bump(entry.facility.id);
          if (!NEAR5.has(source.id)) NEAR5.set(source.id, new Set());
          NEAR5.get(source.id).add(entry.facility.id);
        });
    }
  }
  const extraCandidates = [];
  for (const facility of INDEXABLE_FACILITIES) {
    if (facility.status) continue;
    const need = MIN_INBOUND - (relationsInbound.get(facility.id) || 0);
    if (need <= 0) continue;
    const lat = Number(facility.lat);
    const lng = Number(facility.lng);
    if (!(lat >= 20 && lat <= 46 && lng >= 122 && lng <= 154)) continue;
    const sources = (COORD_FACILITIES_BY_PREF.get(facility.prefecture) || [])
      .filter((entry) => entry.facility.id !== facility.id)
      .map((entry) => ({ facility: entry.facility, km: haversineDistanceKm(lat, lng, entry.lat, entry.lng) }))
      .sort((a, b) => a.km - b.km)
      .slice(0, 12);
    if (sources.length) extraCandidates.push({ targetId: facility.id, need, sources, km: sources[0].km });
  }
  extraCandidates.sort((a, b) => a.km - b.km);
  const extraCountBySource = new Map();
  for (const candidate of extraCandidates) {
    // 最寄り施設の追加枠（5件）が埋まっている場合は、次に近い施設へ回す。
    // もともと近隣5件でリンクしている施設は、数がふえないので飛ばす。
    let left = candidate.need;
    for (const source of candidate.sources) {
      if (left <= 0) break;
      const id = source.facility.id;
      if ((extraCountBySource.get(id) || 0) >= 5 || (NEAR5.get(id) || new Set()).has(candidate.targetId)) continue;
      extraCountBySource.set(id, (extraCountBySource.get(id) || 0) + 1);
      if (!NEARBY_EXTRA.has(id)) NEARBY_EXTRA.set(id, new Set());
      NEARBY_EXTRA.get(id).add(candidate.targetId);
      relationsInbound.set(candidate.targetId, (relationsInbound.get(candidate.targetId) || 0) + 1);
      left -= 1;
    }
  }
  for (const facility of INDEXABLE_FACILITIES) {
    const pref = facility.prefecture;
    if (!PREF_ORDER.has(pref)) PREF_ORDER.set(pref, new Map());
    PREF_ORDER.get(pref).set(facility.id, PREF_ORDER.get(pref).size);
    if (facility.status || (relationsInbound.get(facility.id) || 0) >= MIN_INBOUND) continue;
    if (!PREF_WEAK.has(pref)) PREF_WEAK.set(pref, []);
    PREF_WEAK.get(pref).push(facility);
  }
}
// 実在するサウナスタンプラリー・御朱印企画の掲載データ（意図ページと県ページの単一データ源）。
// 掲載条件: 主催者公式で期間と内容を確認できた主要企画のみ。endDate が公開情報で
// 確定できない企画は入れない（開催状態を誤らないため）。開催状態は静的HTMLに焼かず、
// 表示時点の判定（wrapSsr の data-event-start/end スクリプト）に任せる。
// 出典の生存と期間変更は月1回再確認する（鮮度点検に相乗り）。
const SAUNA_EVENTS = [
  {
    id: "saukatsu-rally-8",
    name: "第8回 サウ活スタンプラリー",
    organizer: "株式会社名起通信社",
    officialUrl: "https://sau-katu.meikitsushinsya.com/",
    area: "東海エリアのサウナ・温泉71店舗",
    prefecture: "",
    startDate: "2026-11-01",
    endDate: "2027-02-28",
    howTo: "サウ活LINE公式アカウントを友だち登録し、対象店舗のポスターのQRコードを読み取ってスタンプを集めます。ほっこり・いやし・ととのいの3コースがあり、1店舗で1ポイント、3ポイント・5ポイント・コース全店舗の23または24ポイントで抽選に応募できます。応募してもポイントは減りません。",
    goshuin: false,
    checkedAt: "2026-12-07",
  },
  {
    id: "nifty-ofuro2026",
    name: "おふろへ行こう2026 ニフティ温泉 デジタルスタンプラリー",
    organizer: "ニフティライフスタイル",
    officialUrl: "https://onsen.nifty.com/campaign/stamprally-ofuro2026/",
    area: "全国（対象100施設以上）",
    prefecture: "",
    startDate: "2026-08-03",
    endDate: "2026-11-30",
    howTo: "対象施設にあるQRコードでスタンプを集めます。3個・5個で抽選、15個で全員プレゼントがあります。",
    goshuin: false,
    checkedAt: "2026-12-06",
  },
  {
    id: "kumamoto-gosaincho",
    name: "御サ印帳",
    organizer: "熊本国際観光コンベンション協会",
    officialUrl: "https://kumamoto-icb.or.jp/",
    area: "熊本県（配布場所21か所）",
    prefecture: "熊本県",
    startDate: "2026-10-01",
    endDate: "2027-03-12",
    howTo: "配布場所で冊子を受け取り、熊本の対象サウナで御サ印を集めます。集めた数に応じて抽選プレゼントに応募できます（応募期間は2027年3月12日まで）。本サイト「サ印帳」とは別の企画です。",
    goshuin: true,
    checkedAt: "2026-11-15",
  },
  {
    id: "nagoya-yugoin-2026",
    name: "サウNA GO!! 湯朱印めぐり",
    organizer: "名古屋観光コンベンションビューロー",
    officialUrl: "",
    area: "名古屋市内15施設",
    prefecture: "愛知県",
    startDate: "2026-01-26",
    endDate: "2026-03-23",
    howTo: "対象の温浴施設を利用すると、各施設オリジナルの湯朱印がもらえました。",
    goshuin: true,
    checkedAt: "2026-11-08",
  },
  {
    id: "hoshino-sauna-collection-2026",
    name: "星野リゾートサウナコレクション",
    organizer: "星野リゾート",
    officialUrl: "https://www.mapion.co.jp/news/release/000000028.000134192-all/",
    area: "全国9施設",
    prefecture: "",
    startDate: "2026-04-01",
    endDate: "2027-02-28",
    howTo: "対象施設の宿泊者限定のスタンプラリー。各施設の専用POPのコードを読み取り、LINEのショップカード機能でスタンプを集めます。参加は無料（宿泊料は別）。スタンプ数に応じて限定ステッカーや銭湯タオルがもらえ、5個で宿泊券の抽選応募権があります。",
    goshuin: false,
    checkedAt: "2026-12-06",
  },
];
const SAMESHI_BY_PREF = new Map();
for (const spot of SAMESHI_SPOTS) {
  if (!SAMESHI_BY_PREF.has(spot.prefecture)) SAMESHI_BY_PREF.set(spot.prefecture, []);
  SAMESHI_BY_PREF.get(spot.prefecture).push(spot);
}
function renderSameshiBlock(facility) {
  const spots = SAMESHI_BY_PREF.get(facility.prefecture) || [];
  if (!spots.length) return "";
  const cityHead = cityKeyOf(facility);
  const matched = spots.filter((spot) => cityHead && (cityHead === spot.area || cityHead.startsWith(spot.area) || spot.area.startsWith(cityHead)));
  const ordered = [...matched, ...spots.filter((spot) => !matched.includes(spot))];
  const items = ordered.map((spot) => `<li><a href="${escapeAttr(spot.url)}" rel="noopener">${escapeHtml(spot.spot)}</a>${spot.area ? `（${escapeHtml(spot.area)}）` : ""}${spot.menu ? `：${escapeHtml(spot.menu)}` : ""}${matched.includes(spot) ? " ※この施設と同じエリアの候補" : ""}</li>`).join("");
  return `
    <h2>${escapeHtml(facility.prefecture)}のサ飯候補</h2>
    <p>同じ都道府県内で運営が確認しているサ飯候補です。施設からの距離は掲載していません（スポット側に座標がないため）。</p>
    <ul class="ssr-list">${items}</ul>
    <p><a href="/sameshi/">サ飯スポットの一覧を見る</a></p>`;
}
function renderFacilityRelations(facility) {
  const sections = [];
  const cityKey = cityKeyForPeers(facility);
  // 同市ピアは「自施設の次から5件」を循環で取る。自施設が先頭固定の窓から漏れて
  // 被リンク0になる施設（実測155件）をなくすため。本数・書式は従来どおり最大5件。
  const cityList = CITY_PEERS.get(`${facility.prefecture}|${cityKey}`) || [];
  const selfIndex = cityList.findIndex((peer) => peer.id === facility.id);
  const others = cityList.filter((peer) => peer.id !== facility.id);
  const peers = others.length
    ? Array.from({ length: Math.min(5, others.length) }, (_, offset) => others[((selfIndex < 0 ? 0 : selfIndex) + offset) % others.length])
    : [];
  if (peers.length) {
    sections.push(`
    <h2>${escapeHtml(cityKey)}のほかのサウナ（個別ページがある施設）</h2>
    <ul class="ssr-list">${peers.map((peer) => `<li><a href="/facility/${encodeURIComponent(peer.id)}/">${escapeHtml(peer.name)}</a>${getAddress(peer) ? ` <span>${escapeHtml(getAddress(peer))}</span>` : ""}</li>`).join("")}</ul>`);
  }
  const lat = Number(facility.lat);
  const lng = Number(facility.lng);
  if (lat >= 20 && lat <= 46 && lng >= 122 && lng <= 154) {
    const sortedNearby = (COORD_FACILITIES_BY_PREF.get(facility.prefecture) || [])
      .filter((entry) => entry.facility.id !== facility.id)
      .map((entry) => ({ facility: entry.facility, km: haversineDistanceKm(lat, lng, entry.lat, entry.lng) }))
      .sort((a, b) => a.km - b.km);
    const nearby = sortedNearby.slice(0, 5);
    const extraIds = NEARBY_EXTRA.get(facility.id);
    if (extraIds) {
      for (const entry of sortedNearby) {
        if (extraIds.has(entry.facility.id) && !nearby.some((item) => item.facility.id === entry.facility.id)) nearby.push(entry);
      }
      nearby.sort((a, b) => a.km - b.km);
    }
    if (nearby.length) {
      sections.push(`
    <h2>近くのサウナ（直線距離）</h2>
    <ul class="ssr-list">${nearby.map((entry) => `<li><a href="/facility/${encodeURIComponent(entry.facility.id)}/">${escapeHtml(entry.facility.name)}</a> <span>約${entry.km.toFixed(1)}km</span></li>`).join("")}</ul>
    <p><small>距離は掲載座標同士の直線距離です。道路距離や所要時間ではありません。</small></p>`);
    }
  }
  const weak = PREF_WEAK.get(facility.prefecture) || [];
  const order = PREF_ORDER.get(facility.prefecture)?.get(facility.id);
  if (weak.length && order !== undefined) {
    const shown = new Set([facility.id, ...peers.map((peer) => peer.id)]);
    const picks = [];
    for (let k = 0; k < weak.length && picks.length < 4; k += 1) {
      const item = weak[(order * 4 + k) % weak.length];
      if (!shown.has(item.id)) { shown.add(item.id); picks.push(item); }
    }
    if (picks.length) {
      sections.push(`
    <h2>${escapeHtml(facility.prefecture)}のほかのサウナ</h2>
    <ul class="ssr-list">${picks.map((item) => `<li><a href="/facility/${encodeURIComponent(item.id)}/">${escapeHtml(item.name)}</a>${getAddress(item) ? ` <span>${escapeHtml(getAddress(item))}</span>` : ""}</li>`).join("")}</ul>`);
    }
  }
  return sections.join("");
}
// 記事ごとの図解（content/zukai.json。本文と照合済み）を記事データに差し込む。ここで入れると、静的ページと、アプリ内で開いた記事の両方に出る
{
  const zukai = JSON.parse(await read("content/zukai.json").catch(() => "{}"));
  for (const article of SAUNA_ARTICLES) if (zukai[`g:${article.title}`]) article.zukai = zukai[`g:${article.title}`];
  for (const article of SAUNA_NEWS) {
    const entries = zukai[`/news/${article.slug}/`];
    if (!entries || !Array.isArray(article.body)) continue;
    let order = -1;
    article.body = article.body.flatMap((block) => {
      if (block.type !== "h2") return [block];
      order += 1;
      return [block, ...entries.filter((entry) => entry.at === order).map((entry) => ({ type: "zukai", z: entry.z }))];
    });
  }
}
const ARTICLE_ROUTES = SAUNA_ARTICLES.map((article, index) => ({
  article,
  route: `/guide/${encodeURIComponent(`${index + 1}-${slugify(article.title)}`)}/`,
}));
const PUBLISHED_NEWS = getPublishedNews(SAUNA_NEWS, jstToday());

// 施設ページから関連記事への逆リンク用インデックス（2026-12-23 第7段）。
// ニュース側は facilityIds（全件解決済み）を反転し、ガイド側は本文の実名言及を
// 全文照合で検証した割り当て（scripts/guide-facility-links.json）だけを使う。
const NEWS_BY_FACILITY = new Map();
for (const article of PUBLISHED_NEWS) {
  for (const facilityId of article.facilityIds || []) {
    if (!NEWS_BY_FACILITY.has(facilityId)) NEWS_BY_FACILITY.set(facilityId, []);
    NEWS_BY_FACILITY.get(facilityId).push(article);
  }
}
for (const list of NEWS_BY_FACILITY.values()) {
  list.sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
}
import { buildFindPages, FINDS, tattooRule } from "./find-pages.mjs";
const GUIDE_SEARCH = JSON.parse(readFileSync(new URL("../content/guide-search.json", import.meta.url), "utf8"));
const GUIDE_FACILITY_LINKS = JSON.parse(readFileSync(new URL("./guide-facility-links.json", import.meta.url), "utf8"));
const GUIDES_BY_FACILITY = new Map();
for (const link of GUIDE_FACILITY_LINKS.links || []) {
  if (!GUIDES_BY_FACILITY.has(link.facilityId)) GUIDES_BY_FACILITY.set(link.facilityId, []);
  GUIDES_BY_FACILITY.get(link.facilityId).push(link);
}

function renderFacilityRelatedArticles(facility) {
  const news = (NEWS_BY_FACILITY.get(facility.id) || []).slice(0, 5);
  const guides = (GUIDES_BY_FACILITY.get(facility.id) || []).slice(0, 5);
  if (!news.length && !guides.length) return "";
  const items = [
    ...news.map((article) => `<li><a href="/news/${encodeURIComponent(article.slug)}/">${escapeHtml(article.title)}</a>${article.publishedAt ? ` <span>${escapeHtml(article.publishedAt)}</span>` : ""}</li>`),
    ...guides.map((link) => `<li><a href="${escapeAttr(link.url)}">${escapeHtml(link.title)}</a> <span>ガイド</span></li>`),
  ];
  return `
    <h2>${escapeHtml(facility.name)}の関連ニュース・ガイド</h2>
    <ul class="ssr-list">${items.join("")}</ul>`;
}
// サイト全体のFAQ/Dataset/OfferCatalog構造化データはトップのみに置き、
// 下層ページでは WebSite / Organization の最小グラフに差し替える。
const SUBPAGE_SITE_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${APP_URL}/#website`,
      url: `${APP_URL}/`,
      name: "サ印帳",
      inLanguage: "ja-JP",
      publisher: { "@id": `${APP_URL}/#organization` },
    },
    {
      "@type": "Organization",
      "@id": `${APP_URL}/#organization`,
      name: "サ印帳",
      url: `${APP_URL}/`,
      logo: `${APP_URL}/icons/icon-512.png`,
      publishingPrinciples: `${APP_URL}/about/`,
      sameAs: [OFFICIAL_BLOG_URL, OFFICIAL_X_URL],
    },
  ],
};

await rotatePreviousOutput();
await fs.mkdir(OUT, { recursive: true });
const LASTMOD = {
  site: await getGitLastModified(["index.html", "app.js", "styles.css", "scripts/build-seo.mjs"]),
  data: await getGitLastModified(["data.js", "facility-evidence.js", "official-page-evidence.js"]),
  content: await getGitLastModified(["content.js"]),
  news: await getGitLastModified(["news.js"]),
};

// app.js の isStaticContentPath と同じ範囲
const STATIC_CONTENT_ROUTE = /^\/(?:(?:guide|news)\/[^/]+|area\/[^/]+\/[^/]+|find(?:\/[^/]+){0,2}|new-saunas|nenmatsu-nenshi|calc|sento-ryokin|privacy)\/$/;
// 大きな配列は、JavaScript の式のままより JSON.parse の方が端末での読み取りが速い。値は変えない。
function packArrays(source, values) {
  let out = source;
  for (const [name, value] of Object.entries(values)) {
    const head = `export const ${name} = [`;
    const start = out.indexOf(head);
    const end = out.indexOf("\n];", start);
    if (start < 0 || end < 0) throw new Error(`packArrays: ${name} が見つかりません`);
    const json = JSON.stringify(value);
    if (JSON.stringify(JSON.parse(json)) !== json) throw new Error(`packArrays: ${name} を JSON にできません`);
    const text = json.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
    out = `${out.slice(0, start)}export const ${name} = JSON.parse('${text}');${out.slice(end + 3)}`;
  }
  return out;
}
async function squeeze(source, loader) {
  try {
    const { transform } = await import("esbuild");
    return (await transform(source, { loader, charset: "utf8", legalComments: "none", minifyWhitespace: true, minifySyntax: false, minifyIdentifiers: loader === "js" })).code;
  } catch (error) {
    console.warn(`圧縮を省略: ${error.message}`);
    return source;
  }
}

// フッターの「姉妹サイトで読まれているページ」（content/sister-picks.json を毎日作り直す）
const SISTER_PICKS = JSON.parse(readFileSync(new URL("../content/sister-picks.json", import.meta.url), "utf8")).items;
const sourceIndex = (await read("index.html")).replace("<!--SISTER_PICKS-->", () => `<details class="site-foot-pref site-foot-sis">
              <summary>姉妹サイトで読まれているページ<i aria-hidden="true"></i></summary>
              <dl>${SISTER_PICKS.map((item) => `<div><dt>${escapeHtml(item.site)}</dt><dd><a href="${escapeAttr(item.href)}">${escapeHtml(item.label)}</a></dd></div>`).join("")}</dl>
            </details>`);
const sourceStyles = await squeeze(await read("styles.css"), "css");
const sourceData = packArrays(await read("data.js"), { PREFECTURES: dataSource.PREFECTURES, SEED_FACILITIES: dataSource.SEED_FACILITIES });
const sourceContent = packArrays(await read("content.js"), { GEAR_PRODUCTS: contentSource.GEAR_PRODUCTS, SAMESHI_SPOTS: contentSource.SAMESHI_SPOTS, SAUNA_ARTICLES: contentSource.SAUNA_ARTICLES });
const sourceNews = packArrays(await read("news.js"), { SAUNA_NEWS: newsSource.SAUNA_NEWS });
const sourcePopular = await read("content/popular-pages.json");
const sourceNearby = await read("nearby.js");
const sourcePhrase = await read("phrase.js");
const sourceTourPlanRaw = await read("tour-plan.js");
const sourceMyGoal = await read("my-goal.js");
const sourceSaunaCalendar = await read("sauna-calendar.js");
const sourceRecentlyViewed = await read("recently-viewed.js");
const sourceReadings = await read("search-readings.js");
const sourceOfficialEvidence = await read("official-page-evidence.js");
const officialEvidenceFile = `official-page-evidence.${hash(sourceOfficialEvidence)}.js`;
const sourceEvidence = packArrays(await read("facility-evidence.js"), { CURATED_FACILITY_EVIDENCE: evidenceSource.CURATED_FACILITY_EVIDENCE }).replace('from "./official-page-evidence.js";', `from "./${officialEvidenceFile}";`);
const sourceSw = await read("sw.js");
const dataFile = `data.${hash(sourceData)}.js`;
const contentFile = `content.${hash(sourceContent)}.js`;
const newsFile = `news.${hash(sourceNews)}.js`;
// トップの帯が使う分だけ（公開日の新しい12件と、これから公開される記事）。本文・出典などは入れない
const railNewsItems = SAUNA_NEWS.filter((article) => article.status === "published").sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug));
const railNewsFrom = (getPublishedNews(SAUNA_NEWS)[11] || railNewsItems.at(-1)).publishedAt;
const sourceNewsRail = `export const NEWS_CATEGORIES = ${JSON.stringify(NEWS_CATEGORIES)};\nexport ${getPublishedNews.toString()}\nexport const SAUNA_NEWS = ${JSON.stringify(railNewsItems.filter((article) => article.publishedAt >= railNewsFrom).map(({ body, sources, points, caution, action, lead, searchTitle, facilityIds, ...rest }) => rest))};\n`;
const newsRailFile = `news-rail.${hash(sourceNewsRail)}.js`;
const stylesFile = `styles.${hash(sourceStyles)}.css`;
const nearbyFile = `nearby.${hash(sourceNearby)}.js`;
const phraseFile = `phrase.${hash(sourcePhrase)}.js`;
const sourceTourPlan = sourceTourPlanRaw.replace('from "./nearby.js";', `from "./${nearbyFile}";`);
const tourPlanFile = `tour-plan.${hash(sourceTourPlan)}.js`;
const myGoalFile = `my-goal.${hash(sourceMyGoal)}.js`;
const saunaCalendarFile = `sauna-calendar.${hash(sourceSaunaCalendar)}.js`;
const recentlyViewedFile = `recently-viewed.${hash(sourceRecentlyViewed)}.js`;
const readingsFile = `search-readings.${hash(sourceReadings)}.js`;
const evidenceFile = `facility-evidence.${hash(sourceEvidence)}.js`;
let evidenceNames = [];
const sourceApp = await read("app.js");
const appSource = await squeeze((await read("app.js"))
  .replace("const AREA_PAGE_CITIES = {};", `const AREA_PAGE_CITIES = ${JSON.stringify(Object.fromEntries(PREFECTURES.map((pref) => [pref.name, AREA_PAGES.filter((area) => area.pref === pref).map((area) => area.city)]).filter(([, list]) => list.length)))};`)
  .replace('from "./nearby.js";', `from "./${nearbyFile}";`)
  .replace('from "./phrase.js";', `from "./${phraseFile}";`)
  .replace('from "./tour-plan.js";', `from "./${tourPlanFile}";`)
  .replace('from "./my-goal.js";', `from "./${myGoalFile}";`)
  .replace('from "./sauna-calendar.js";', `from "./${saunaCalendarFile}";`)
  .replace('from "./recently-viewed.js";', `from "./${recentlyViewedFile}";`)
  .replace(/^import \{ ([^}]+) \} from "\.\/facility-evidence\.js";/m, (_, names) => {
    const stubs = { applyFacilityEvidence: "(facility) => facility", getFacilityEvidence: "() => null", getSameFacilityKey: "() => \"\"", getVerifiedFeatures: "() => []", getMissingEvidenceFields: "() => []", isFitnessFacility: "() => false", splitPostalCodeFromAddress: "(address) => ({ streetAddress: address.trim() })" };
    evidenceNames = names.split(",").map((name) => name.trim());
    return `let ${evidenceNames.map((name) => { if (!stubs[name]) throw new Error(`facility-evidence: ${name} の初期値がありません`); return `${name} = ${stubs[name]}`; }).join(", ")};`;
  })
  .replace("  const version = encodeURIComponent(APP_BUILD_ID);\n  const [dataModule, contentModule] = await Promise.all([\n", () => `  const version = encodeURIComponent(APP_BUILD_ID);\n  const [evidenceModule, dataModule, contentModule] = await Promise.all([\n    importWithTimeout("./${evidenceFile}", DATA_IMPORT_TIMEOUT_MS, "施設の確認情報"),\n`)
  .replace("  invalidateFacilityCaches();\n  appModulesReady = true;\n", () => `  ({ ${evidenceNames.join(", ")} } = evidenceModule);\n  invalidateFacilityCaches();\n  appModulesReady = true;\n`)
  .replace('const DATA_MODULE_PATH = "./data.js";', `const DATA_MODULE_PATH = "./${dataFile}";`)
  .replace('const CONTENT_MODULE_PATH = "./content.js";', `const CONTENT_MODULE_PATH = "./${contentFile}";`)
  .replace('const NEWS_MODULE_PATH = "./news.js";', `const NEWS_MODULE_PATH = "./${newsFile}";`)
  .replace('const NEWS_RAIL_MODULE_PATH = "./news.js#rail";', `const NEWS_RAIL_MODULE_PATH = "./${newsRailFile}";`)
  .replace('const PLACE_READINGS_MODULE_PATH = "./search-readings.js";', `const PLACE_READINGS_MODULE_PATH = "./${readingsFile}";`), "js");
if (!appSource.includes(evidenceFile)) throw new Error("施設の確認情報の読み込みが app に入っていません");
const appFile = `app.${hash(appSource)}.js`;

await write(dataFile, sourceData);
await write(contentFile, sourceContent);
await write(newsFile, sourceNews);
if (!appSource.includes(newsRailFile)) throw new Error("ニュース帯の小さいファイルが app に入っていません");
await write(newsRailFile, sourceNewsRail);
await write(stylesFile, sourceStyles);
await write(nearbyFile, sourceNearby);
await write(phraseFile, sourcePhrase);
await write(tourPlanFile, sourceTourPlan);
await write(myGoalFile, sourceMyGoal);
await write(saunaCalendarFile, sourceSaunaCalendar);
await write(recentlyViewedFile, sourceRecentlyViewed);
await write(readingsFile, sourceReadings);
await write(officialEvidenceFile, sourceOfficialEvidence);
await write(evidenceFile, sourceEvidence);
await write(appFile, appSource);
await write("sauna-calc.js", await read("sauna-calc.js"));
await write("sento-calc.js", await read("sento-calc.js"));
await write("net-search.js", await read("net-search.js"));
await write("fold.js", await read("fold.js")); // スマホで長い一覧をたたむ
await write("omikuji.js", await read("omikuji.js")); // 2027年元日だけのおみくじ
await write("omakase.json", JSON.stringify([
  ...getPublishedNews(SAUNA_NEWS).slice(0, 120).map((article) => [`/news/${article.slug}/`, article.title, NEWS_CATEGORIES[article.category] || "ニュース"]),
  ...ARTICLE_ROUTES.map(({ route, article }) => [route, article.title, "サウナ入門"]),
]));
await write("version.json", JSON.stringify({ app: appFile, styles: stylesFile }));
const shellModules = [appFile, stylesFile, dataFile, contentFile, nearbyFile, phraseFile, tourPlanFile, myGoalFile, saunaCalendarFile, recentlyViewedFile, readingsFile, evidenceFile, officialEvidenceFile];
const builtSw = sourceSw
  .replace(/const CACHE_NAME = "[^"]+";/, `const CACHE_NAME = "saincho-${hash(sourceSw + shellModules.join(":"))}";`)
  .replace(/"\.\/(?:app|styles|data|content|nearby|phrase|tour-plan|my-goal|sauna-calendar|recently-viewed|search-readings|facility-evidence|official-page-evidence)\.(?:js|css)",\n/g, "")
  .replace("const APP_SHELL_ASSETS = [", `const APP_SHELL_ASSETS = [\n${shellModules.map(file => `  "./${file}",`).join("\n")}`);
await write("sw.js", builtSw);
await write(`${INDEXNOW_KEY}.txt`, INDEXNOW_KEY);

await copyFile("manifest.webmanifest");
await write("llms.txt", renderLlmsTxt(await read("llms.txt")));
await write("llms-full.txt", renderLlmsFullTxt());
await write("migrate-export/index.html", migrateExportHtml());
await write("migrate-import/index.html", migrateImportHtml());
await copyFile("google4f1c271dfaceddbb.html");
await copyFile("ads.txt");
await copyAssetFiles(ASSET_FILES);
for (const name of await fs.readdir(path.join(ROOT, "assets", "news")).catch(() => [])) {
  if (name !== "manifest.json") await copyFile(`assets/news/${name}`);
}
for (const name of await fs.readdir(path.join(ROOT, "assets", "og", "facility")).catch(() => [])) {
  if (name !== "manifest.json") await copyFile(`assets/og/facility/${name}`);
}
// ガイドごとのOG画像（共通のOG部品で描いたもの）。無いガイドは共通画像のまま
const GUIDE_OG_FILES = new Set(await fs.readdir(path.join(ROOT, "assets", "og", "guide")).catch(() => []));
for (const name of GUIDE_OG_FILES) await copyFile(`assets/og/guide/${name}`);
await copyFile("assets/og/sento-ryokin.png");
await copyAssetFiles(ICON_FILES);
await copyFile("_headers");
await write("_redirects", [
  ...[...FACILITY_ALIASES.entries()].map(([aliasId, canonical]) =>
    `/facility/${encodeURIComponent(aliasId)}/ /facility/${encodeURIComponent(canonical.id)}/ 301`
  ),
  "https://saincho-sauna-stamp-rally.pages.dev/* https://saincho.jp/:splat 301",
  "/api/* /api/:splat 200",
  "",
].join("\n"));

// 年末年始の一覧へのフッターの道は、時期が過ぎたら出さない
const NEW_YEAR_LINK = /\s*<li><a href="\/nenmatsu-nenshi\/">[^<]*<\/a><\/li>/;
const template = (jstToday() > "2027-01-07" ? sourceIndex.replace(NEW_YEAR_LINK, "") : sourceIndex)
  .replace(/href="\.\/styles\.css\?v=[^"]+"/, `href="./${stylesFile}"`)
  .replace(/src="\.\/app\.js\?v=[^"]+"/, `src="./${appFile}"`)
  .replaceAll("__CATALOG_FACILITIES__", SEARCHABLE_FACILITIES.length.toLocaleString("en-US"))
  .replaceAll("__CATALOG_LISTED__", LISTED_FACILITIES_COUNT.toLocaleString("en-US"))
  .replaceAll("__CATALOG_VERIFIED__", VERIFIED_PROFILES_COUNT.toLocaleString("en-US"));

// トップの「検索でよく見られているページ」。元データは運用側が週1回、検索の実測から作り直す（content/popular-pages.json）
const POPULAR_PAGES = (() => {
  const items = JSON.parse(sourcePopular).items.slice(0, 24);
  if (items.length < 4) return "";
  return `<section class="link-index popular-pages" aria-labelledby="popularPagesTitle">
            <h2 class="facility-h3" id="popularPagesTitle"><span class="facility-h3-title">よく検索されるテーマ</span></h2>
            <ul class="link-index-list link-index-wide">${items.map((item) => `<li><a href="${escapeAttr(item.path)}">${escapeHtml(item.label)}</a></li>`).join("")}</ul>
          </section>`;
})();

const urls = [];
let generatedPages = 0;
await emitPage("/", { ...pageMeta("サ印帳 | 全国サウナスタンプラリー・サ活記録アプリ", `全国${SEARCHABLE_FACILITIES.length}件のサウナ候補（重複統合後・通常検索の対象）から行った施設を押印。サウナ検索、サウナ御朱印、サ活記録、県別マスター、ランキング、サ飯、Gearをスマホで使える無料PWAです。件数の内訳は運営・データ方針ページに掲載。`), lastmod: LASTMOD.site, breadcrumb: [["サ印帳", APP_URL]] }, renderHomeSsr());
{
  // 「サウナ スタンプラリー」「サウナ 御朱印」で探す人の知りたいこと＝いま参加できる企画。件数と期間はデータから出す
  const today = jstToday();
  const live = SAUNA_EVENTS.filter((event) => event.endDate >= today && (!event.startDate || event.startDate <= today)).sort((a, b) => a.endDate.localeCompare(b.endDate));
  const until = (event) => `${event.name}（${Number(event.endDate.slice(0, 4))}年${Number(event.endDate.slice(5, 7))}月${Number(event.endDate.slice(8, 10))}日まで）`;
  const month = `${Number(today.slice(0, 4))}年${Number(today.slice(5, 7))}月`;
  await emitStaticRoute("/sauna-stamp-rally/", live.length ? `サウナスタンプラリー【${month}】開催中の企画${live.length}件と始め方 | サ印帳` : "サウナスタンプラリーをスマホで楽しむ | サ印帳", `${live.length ? `${month}に参加できるサウナのスタンプラリーは、${live.map(until).join("、")}。` : ""}対象・参加方法・特典を公式情報で確認して掲載。期間なしで続けられる無料のサ印帳の始め方も分かります。`, renderSearchIntentSsr("stamp-rally"), LASTMOD.content);
  const seal = live.filter((event) => event.goshuin);
  await emitStaticRoute("/sauna-goshuin/", "サウナの御朱印・湯朱印・御サ印帳とは？もらえる企画と集め方 | サ印帳", `サウナの御朱印（湯朱印・御サ印帳）は、施設や地域の企画で配られる訪問の印です。${seal.length ? `いま参加できるのは${seal.map(until).join("、")}。` : ""}もらえる場所、紙の御朱印帳との違い、スマホで残すサ印の使い方をまとめました。`, renderSearchIntentSsr("goshuin"), LASTMOD.content);
}
await emitStaticRoute("/gear/", "サウナグッズ30カテゴリを比較｜ハット・マット・水分補給 | サ印帳", "サウナハット、サウナマット、水分補給、サウナバッグなど、サウナ前後に役立つ30カテゴリのGearをAmazon・楽天のレビュー検索導線で比較できます。気になるカテゴリから各モールへ移動して、レビューや価格を見比べられます。", renderGearSsr(), LASTMOD.content, { breadcrumb: [["サ印帳", APP_URL], ["Gear", `${APP_URL}/gear/`]] });
await emitStaticRoute("/guide/", `サウナの入り方・水風呂・持ち物・マナー｜初心者向け入門${SAUNA_ARTICLES.length}本 | サ印帳`, `初めてのサウナでも迷いにくい入り方、安全な入浴の目安、マナー、水分補給、持ち物、サ活メモの残し方まで、${SAUNA_ARTICLES.length}記事の入門ガイドで順番に確認できます。記事は1本ごとにテーマが完結しているので、知りたいところから読み始められます。`, renderGuideSsr(SAUNA_ARTICLES), LASTMOD.content, { breadcrumb: [["サ印帳", APP_URL], ["サウナ入門", `${APP_URL}/guide/`]] });
await emitStaticRoute("/pref/", "都道府県からサウナを探す | サ印帳", "全国47都道府県のサウナを県ごとに整理した一覧ページです。各県のページでは市区町村別の施設一覧、公式情報で確認できた施設の個別ページ、県内のスタンプラリー企画を確認できます。県別の収集状況はサ印ページで確認でき、県マスターを目指す記録づくりにも使えます。", renderPrefIndexSsr(), LASTMOD.content, { breadcrumb: [["サ印帳", APP_URL], ["都道府県からサウナを探す", `${APP_URL}/pref/`]] });
await emitStaticRoute("/news/", "サウナニュース【サウニュ〜】新店・リニューアル・イベント情報 | サ印帳", "サウナの新店、リニューアル、イベント、受賞、閉店のニュースを、施設や主催者の公式発表にもとづいて毎日伝えるサ印帳のニュースページです。各記事には対象施設の個別ページへのリンクがあり、施設の詳細確認にも使えます。", renderNewsIndexSsr(), LASTMOD.news);
for (const article of PUBLISHED_NEWS) {
  const heroUrl = `${APP_URL}/assets/news/${article.slug}-hero.webp`;
  await emitPage(`/news/${article.slug}/`, {
    ...pageMeta(newsPageTitle(article.searchTitle || article.title), newsDescription(article)),
    lastmod: article.updatedAt,
    type: "article",
    image: `${APP_URL}/assets/news/${article.slug}-og.png`,
    imageAlt: article.heroAlt,
    pageImage: heroUrl,
  }, renderNewsArticleSsr(article, heroUrl));
}
await emitStaticRoute("/ranking/", "サウナの訪問数ランキングと称号 | サ印帳", "行ったサウナの数（サ印数）で称号が上がる、サ印帳の参加型ランキング。1湯「はじめの一湯」から2000湯「神人サウナー」までの称号一覧と参加方法を掲載。公開されるのはニックネーム・サ印数・称号のみです。", renderRankingSsr());
await emitStaticRoute("/passport/", "サ印 | サ印帳", "全国と都道府県別のサ印の収集状況を確認できるサ印帳の記録ページです。県マスターまでの進み具合、獲得した称号、押印済みの施設の一覧を一目で振り返れます。称号は1湯から2000湯まで段階があり、集めたサ印の数が次の称号までの目安になります。", renderGenericSsr("サ印", "全国・県別のサ印進捗と称号を確認できます。"), LASTMOD.site, { breadcrumb: [["サ印帳", APP_URL], ["サ印", `${APP_URL}/passport/`]] });
await emitStaticRoute("/conquest/", "都道府県制覇 | サ印帳", "行ったサウナの都道府県をタイルマップで塗りつぶして記録するサ印帳のページです。塗った都道府県の数と、県ごとの訪問施設数を地図と数字の両方で確認できます。まだ行っていない都道府県も一目で分かり、次のサ活の行き先選びに役立ちます。", renderGenericSsr("都道府県制覇", "訪問した都道府県の塗りつぶしと、県ごとの訪問済み施設数を確認できます。"), LASTMOD.site, { breadcrumb: [["サ印帳", APP_URL], ["都道府県制覇", `${APP_URL}/conquest/`]] });
await emitStaticRoute("/map/", "ピン地図 | サ印帳", "座標を確認できた全国のサウナ施設を地図のピンで表示。訪問済み・行きたい施設を色分けし、ピンから施設ページへ移動できます。座標は国土交通省の位置参照情報をもとに付けており、大字・町丁目レベルの代表点は「おおよその位置」として区別して表示します。", renderGenericSsr("ピン地図", "座標を確認できた施設を地図にピン表示します。座標は『位置参照情報』（国土交通省、令和7年版）を編集・加工して利用しています。大字・町丁目レベルの代表点は「おおよその位置」として区別して表示します。"), LASTMOD.site, { breadcrumb: [["サ印帳", APP_URL], ["ピン地図", `${APP_URL}/map/`]] });
await emitStaticRoute("/add/", "サウナを追加 | サ印帳", "サ印帳の候補にないサウナを、都道府県、住所、特徴つきで自分用に登録できるページです。登録した施設にもサ印を押して記録でき、みんなの候補として共有する設定も選べます。登録は無料で、追加した施設は自分のサ印帳にそのまま加わります。", renderGenericSsr("候補にないサウナを追加", "施設名、都道府県、住所、特徴を追加して、自分と他のユーザーのサウナ探索を育てられます。"), LASTMOD.site, { breadcrumb: [["サ印帳", APP_URL], ["サウナを追加", `${APP_URL}/add/`]] });
await emitStaticRoute("/sameshi/", "サ飯｜サウナ後に食べたい一食を都道府県別に探す | サ印帳", "サウナーに人気のサ飯候補を都道府県別に確認できるサ印帳のページです。施設の個別ページからは周辺の飲食店検索にもつながり、サウナ後の一食まで含めてサ活を計画できます。施設を探す流れの中で、そのまま食事の候補まで決められます。", renderGenericSsr("サ飯", "都道府県別のサ飯候補と、施設周辺の飲食店検索でサウナ後の一食を探せます。"), LASTMOD.content, { breadcrumb: [["サ印帳", APP_URL], ["サ飯", `${APP_URL}/sameshi/`]] });
await emitStaticRoute("/community/", "サウナ仲間・サ活募集を都道府県別に探す | サ印帳", "都道府県別のサ活募集を作成・確認できるサ印帳のコミュニティページです。日時と集合場所を指定して仲間を募る形で、連絡先や位置情報を公開せずに参加予定だけを共有できます。都道府県ごとに募集を探せるので、近くのサ活仲間を見つけやすくなっています。", renderGenericSsr("サ活コミュニティ", "都道府県、日時、集合場所を指定してサ活仲間を募集できます。連絡先や位置情報は公開しません。"), LASTMOD.site, { breadcrumb: [["サ印帳", APP_URL], ["サ活コミュニティ", `${APP_URL}/community/`]] });
await emitStaticRoute("/stay/", "サウナ付きの宿・サウナ合宿先を探す | サ印帳", "サウナ付きの宿や遠征先を探すためのサ印帳の専用ページです。日帰り施設の詳細とは分けて、泊まりでサウナを楽しむ宿泊先選びの比較導線をまとめています。サウナ付きの宿は施設一覧とは別枠で整理しているので、遠征の計画を立てやすくなっています。", renderGenericSsr("サウナ合宿先", "Airbnbなどのサウナ付き宿を、施設詳細とは別ページで比較できます。"), LASTMOD.site, { breadcrumb: [["サ印帳", APP_URL], ["サウナ合宿先", `${APP_URL}/stay/`]] });
await emitStaticRoute("/contact/", "掲載・お問い合わせ | サ印帳", "サウナ施設、旅館、民泊、飲食店の事業者向けに、広告バナー、プレミアム個別ページ、サ飯送客、サウナ合宿先掲載の相談を受け付けるサ印帳のお問い合わせページです。掲載内容の修正や権利に関する連絡もこちらからどうぞ。", renderGenericSsr("掲載・お問い合わせ", "広告掲載、プレミアム個別ページ、内容修正、権利連絡、サ飯掲載の相談窓口です。"), LASTMOD.site, { breadcrumb: [["サ印帳", APP_URL], ["掲載・お問い合わせ", `${APP_URL}/contact/`]] });
await emitStaticRoute("/about/", "運営・データ方針 | サ印帳", "サ印帳の施設データの確認基準と出典の扱い、更新方法、広告・アフィリエイトの方針、プライバシー、内容修正の窓口を公開しているページです。掲載施設の住所掲載率など、データの内訳も数字で示しています。施設情報は公式ページでの確認を基本とし、確認できない項目はその旨が分かる形で掲載しています。", renderAboutSsr(), LASTMOD.site, { breadcrumb: [["サ印帳", APP_URL], ["運営・データ方針", `${APP_URL}/about/`]] });
await emitStaticRoute("/calc/", "サウナの回数券・月会員は何回で得？元が取れる回数を計算 | サ印帳", "サウナや銭湯の回数券・月会員が、月に何回行けば得になるかを計算できます。1回の料金と月に行く回数を入れるだけで、毎回払う・回数券・月会員のうちいちばん安いものと、1年でいくら変わるかが分かります。料金と月会費から元が取れる回数の早見表つき。登録なし・無料で使えます。", renderCalcSsr(), "2026-12-31", { breadcrumb: [["サ印帳", APP_URL], ["回数券・月会員の計算", `${APP_URL}/calc/`]] });
{
  const s = sentoStats(), day = `${s.latestDay.slice(0, 4)}年${Number(s.latestDay.slice(5, 7))}月`;
  const list = (items) => items.map((fee) => fee.name).join("・");
  await emitStaticRoute("/sento-ryokin/", `銭湯の料金 47都道府県一覧【${day}】${list(s.latest)}が値上げ | サ印帳`, `銭湯の入浴料金を47都道府県の表と色分けの地図で見られます。大人がいちばん高いのは${list(s.top)}の${s.top[0].adult}円、安いのは${s.low.name}の${s.low.adult}円。${formatJaDate(s.latestDay)}に${list(s.latest)}で上がりました。中人・小人の料金、いつから変わったか、家族の人数での計算もできます。料金は全国の銭湯組合と県の公表で確認しています。`, renderSentoSsr(), SENTO_CHECKED, { image: `${APP_URL}/assets/og/sento-ryokin.png`, imageAlt: "銭湯の大人料金を47都道府県で色分けした地図", breadcrumb: [["サ印帳", APP_URL], ["銭湯の入浴料金", `${APP_URL}/sento-ryokin/`]] });
}
await emitStaticRoute("/privacy/", "プライバシーポリシー | サ印帳", "サ印帳のプライバシーポリシー。記録は端末内保存が基本であること、ランキング登録時の自動バックアップの仕組み、広告 Cookie と Google Analytics の利用、バックアップ削除と問い合わせの窓口を説明します。", renderPrivacySsr(), LASTMOD.site, { breadcrumb: [["サ印帳", APP_URL], ["プライバシーポリシー", `${APP_URL}/privacy/`]] });

// 条件から探す（/find/）。会員制のジムは、だれでも入れる施設と混ざると探しにくいので除く
const FIND = buildFindPages({
  facilities: INDEXABLE_FACILITIES.filter((facility) => !facility.status && !isFitnessFacility(facility) && !isGym(facility) && !/FIT-?EASY|フィットイージー|フィットネス|スポーツクラブ|ティップネス|コナミスポーツ|ジェクサー|ルネサンス|HOTTERS24/i.test(facility.name)),
  prefs: PREFECTURES, evidenceOf: getFacilityEvidence, cityOf: areaCityOf, factsOf: areaFacts, addressOf: getAddress, appUrl: APP_URL,
  breadcrumb: breadcrumbJsonLd, wrap: wrapSsr, share: (title, url) => sharePanel(title, url), guideRoute: (index) => ARTICLE_ROUTES[Number(index)]?.route,
});
for (const pref of PREFECTURES) {
  const facilities = CANONICAL_FACILITIES.filter((facility) => facility.prefecture === pref.name && !isFitnessFacility(facility));
  const checkedCount = facilities.filter((facility) => getFacilityEvidence(facility)).length;
  // 題名と説明文では、区をまとめて「名古屋市」のように市の単位で数える（東京23区は区のまま）
  const cityCounts = new Map();
  for (const facility of facilities.filter(isIndexableFacility)) {
    const city = cityKeyForPref(facility).replace(/^(.+?市).+区$/, "$1");
    if (city) cityCounts.set(city, (cityCounts.get(city) || 0) + 1);
  }
  const topCities = [...cityCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja")).slice(0, 3);
  const featureCount = (name) => facilities.filter((facility) => (facility.features || []).includes(name)).length;
  const featureText = ["温泉付き", "個室", "セルフロウリュ", "外気あり"].map((name) => [name, featureCount(name)]).filter(([, count]) => count > 0).map(([name, count]) => `${name}${count}件`).join("、");
  const prefFacts = priceHourFacts(facilities.filter(isIndexableFacility));
  const prefTitle = `${pref.name}のサウナ一覧【全${facilities.length}件】${prefFacts.words.length ? `${prefFacts.words.join("・")}・` : ""}${topCities.slice(0, prefFacts.words.length ? 1 : 2).map(([city]) => city).join("・")}など市区町村別 | サ印帳`;
  const prefParts = [`${pref.name}のサウナ${facilities.length}件を市区町村別に掲載。`, prefFacts.text, `多いのは${topCities.map(([city, count]) => `${city}${count}件`).join("、")}。`, `${checkedCount}件は料金・営業時間などを公式情報と照合済みです。`, featureText ? `特徴の登録は${featureText}。` : "", "各施設の住所と設備を個別ページで見比べられます。"];
  const prefDescription = prefParts.reduce((text, part) => (text + part).length <= 160 ? text + part : text, "");
  await emitStaticRoute(`/pref/${pref.slug}/`, prefTitle, prefDescription, renderPrefSsr(pref, facilities), LASTMOD.data);
}

// 条件ごとのOG画像（材料は content/find-og.json。描くのは共通のOG部品）
const FIND_OG_FILES = new Set(await fs.readdir(path.join(ROOT, "assets", "og", "find")).catch(() => []));
for (const name of FIND_OG_FILES) await copyFile(`assets/og/find/${name}`);
{ const file = path.join(ROOT, "content", "find-og.json"), text = `${JSON.stringify(FIND.og, null, 1)}\n`; if ((await fs.readFile(file, "utf8").catch(() => "")) !== text) await fs.writeFile(file, text); }
for (const page of FIND.pages) await emitStaticRoute(page.route, page.title, page.description, page.html, LASTMOD.data, FIND_OG_FILES.has(`${page.og}.png`) ? { image: `${APP_URL}/assets/og/find/${page.og}.png`, imageAlt: page.title.replace(" | サ印帳", "") } : {});
for (const area of AREA_PAGES) {
  const { title, description } = areaMeta(area);
  await emitStaticRoute(area.route, title, description, renderAreaSsr(area), LASTMOD.data);
}

for (const hub of [openingHub(), newYearHub()].filter(Boolean)) {
  await emitStaticRoute(hub.route, hub.title, hub.description, hub.html, LASTMOD.news, { breadcrumb: [["サ印帳", APP_URL], [hub.name, `${APP_URL}${hub.route}`]] });
}

if (SAUNA_GLOSSARY.length >= 30) {
  await emitStaticRoute("/glossary/", `サウナ用語集${SAUNA_GLOSSARY.length}語｜ロウリュ・外気浴から温泉成分・料金の言葉まで | サ印帳`, `サウナと温浴施設で出会う言葉${SAUNA_GLOSSARY.length}語の意味を、公的機関や協会・メーカーの公式ページで確かめて短くまとめた用語集です。${SAUNA_GLOSSARY.slice(0, 60).filter((entry) => entry.term.length <= 7).slice(0, 10).map((entry) => entry.term).join("、")}など。各語に出典へのリンクを付けています。`, renderGlossarySsr(), LASTMOD.news, { breadcrumb: [["サ印帳", APP_URL], ["サウナ用語集", `${APP_URL}/glossary/`]] });
}

for (const { article, route } of ARTICLE_ROUTES) {
  await emitStaticRoute(route, guidePageTitle(article), guideDescription(article), renderArticleSsr(article, route), article.updated || LASTMOD.content, guideOg(route) ? { type: "article", image: guideOg(route), imageAlt: `${article.title} | サ印帳`, pageImage: guideOg(route) } : {});
}

const FACILITY_OG_FILES = new Set(await fs.readdir(path.join(ROOT, "assets", "og", "facility")).catch(() => []));
const OG_ALIAS_BY_CANONICAL = new Map();
for (const [aliasId, canonical] of FACILITY_ALIASES.entries()) {
  if (!OG_ALIAS_BY_CANONICAL.has(canonical.id)) OG_ALIAS_BY_CANONICAL.set(canonical.id, []);
  OG_ALIAS_BY_CANONICAL.get(canonical.id).push(aliasId);
}
const facilityOgId = (facility) =>
  [facility.id, ...(OG_ALIAS_BY_CANONICAL.get(facility.id) || [])].find((id) => FACILITY_OG_FILES.has(`${id}.jpg`));
for (const facility of CANONICAL_FACILITIES) {
  const titleArea = [facility.prefecture, facility.city].filter(Boolean).join("・");
  const title = facilityTitle(facility);
  const ogId = facilityOgId(facility);
  const meta = {
    ...pageMeta(title, getFacilityDescription(facility)),
    ...(ogId
      ? { image: `${APP_URL}/assets/og/facility/${ogId}.jpg`, imageAlt: `${facility.name}${titleArea ? `（${titleArea}）` : ""}の施設ページ | サ印帳` }
      : {}),
    lastmod: getFacilityLastmod(facility),
    noindex: !isIndexableFacility(facility),
  };
  await emitPage(`/facility/${encodeURIComponent(facility.id)}/`, meta, renderFacilitySsr(facility));
}

await emit404();
await emitFeed();
await emitNewsFeed();
await emitSitemaps(urls);
await write("robots.txt", `${["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot-Extended", "CCBot", "Meta-ExternalAgent", "YouBot", "cohere-ai"].map((agent) => `User-agent: ${agent}\nAllow: /`).join("\n\n")}\n\n# Googlebot と bingbot だけに向けた指定。画面の部品が使う通信（口コミの確認など。中身はHTMLにもある）を外し、ページの巡回へ回す（2027-01-02）\nUser-agent: Googlebot\nUser-agent: bingbot\nAllow: /\nDisallow: /api/\nDisallow: /version.json\nDisallow: /omakase.json\n\nUser-agent: *\nAllow: /\nSitemap: ${APP_URL}/sitemap.xml\n`);
await pruneDuplicateOutputFiles();

console.log(`Built ${generatedPages} pages (${urls.length} indexable) into ${path.relative(ROOT, OUT)}/`);
console.log(`Canonical facilities: ${CANONICAL_FACILITIES.length}; aliases: ${FACILITY_ALIASES.size}`);
console.log(`Assets: ${appFile}, ${nearbyFile}, ${dataFile}, ${contentFile}, ${stylesFile}`);
console.log(`IndexNow key file: ${INDEXNOW_KEY}.txt`);

function guideOg(route) {
  const name = `${ARTICLE_ROUTES.findIndex((entry) => entry.route === route) + 1}.png`;
  return GUIDE_OG_FILES.has(name) ? `${APP_URL}/assets/og/guide/${name}` : "";
}

async function emitStaticRoute(route, title, description, ssrHtml, lastmod = LASTMOD.site, extra = {}) {
  await emitPage(route, { ...pageMeta(title, description), lastmod, ...extra }, ssrHtml);
}

async function emitPage(route, meta, ssrHtml) {
  const html = renderHtml(route, meta, ssrHtml);
  await writeRoute(route, html);
  generatedPages += 1;
  if (!meta.noindex) urls.push({ loc: `${APP_URL}${route === "/" ? "/" : route}`, lastmod: meta.lastmod || "" });
}

function renderHtml(route, meta, ssrHtml) {
  const url = `${APP_URL}${route === "/" ? "/" : route}`;
  const canonicalUrl = meta.canonical || url;
  const seo = [
    `    <meta name="description" content="${escapeAttr(meta.description)}" />`,
    `    <meta name="robots" content="${meta.noindex ? "noindex, follow" : "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1"}" />`,
    `    <meta name="googlebot" content="${meta.noindex ? "noindex, follow" : "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1"}" />`,
    `    <meta name="application-name" content="サ印帳" />`,
    `    <meta name="format-detection" content="telephone=no" />`,
    `    <link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`,
    `    <meta property="og:locale" content="ja_JP" />`,
    `    <meta property="og:type" content="${meta.type || "website"}" />`,
    `    <meta property="og:site_name" content="サ印帳" />`,
    `    <meta property="og:title" content="${escapeAttr(meta.title)}" />`,
    `    <meta property="og:description" content="${escapeAttr(meta.description)}" />`,
    `    <meta property="og:url" content="${escapeAttr(canonicalUrl)}" />`,
    `    <meta property="og:image" content="${escapeAttr(meta.image || OG_IMAGE)}" />`,
    `    <meta property="og:image:secure_url" content="${escapeAttr(meta.image || OG_IMAGE)}" />`,
    `    <meta property="og:image:type" content="${(meta.image || OG_IMAGE).endsWith(".jpg") ? "image/jpeg" : "image/png"}" />`,
    `    <meta property="og:image:width" content="1200" />`,
    `    <meta property="og:image:height" content="630" />`,
    `    <meta property="og:image:alt" content="${escapeAttr(meta.imageAlt || "サ印帳の共有カード。全国のサウナを押印して集める。")}" />`,
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${escapeAttr(meta.title.replace(" | サ印帳", ""))}" />`,
    `    <meta name="twitter:description" content="${escapeAttr(meta.description)}" />`,
    `    <meta name="twitter:image" content="${escapeAttr(meta.image || OG_IMAGE)}" />`,
    `    <meta name="twitter:image:alt" content="${escapeAttr(meta.imageAlt || "サ印帳の共有カード。全国のサウナを押印して集める。")}" />`,
  ].join("\n");
  let html = template
    .replace(/ *<!-- POPULAR_PAGES -->\n/, () => (route === "/" && POPULAR_PAGES ? `          ${POPULAR_PAGES}\n` : ""))
    .replace(/<!-- SEO:BEGIN -->[\s\S]*?<!-- SEO:END -->/, `<!-- SEO:BEGIN -->\n${seo}\n    <!-- SEO:END -->`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(meta.title)}</title>`);
  if (route !== "/") {
    const subpageLd = {
      "@context": "https://schema.org",
      "@graph": [
        ...SUBPAGE_SITE_LD["@graph"],
        {
          "@type": "WebPage",
          "@id": `${canonicalUrl}#webpage`,
          url: canonicalUrl,
          name: meta.title,
          description: meta.description,
          inLanguage: "ja-JP",
          isPartOf: { "@id": `${APP_URL}/#website` },
          image: meta.pageImage || OG_IMAGE,
          dateModified: meta.lastmod || undefined,
        },
        ...(meta.breadcrumb ? [breadcrumbJsonLd(meta.breadcrumb)] : []),
      ],
    };
    html = html.replace(
      /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
      `<script type="application/ld+json">${escapeScript(JSON.stringify(subpageLd))}</script>`
    );
  }
  if (route === "/" && meta.breadcrumb) {
    const breadcrumbLd = { "@context": "https://schema.org", ...breadcrumbJsonLd(meta.breadcrumb) };
    html = html.replace(
      /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
      (matched) => `${matched}\n    <script type="application/ld+json">${escapeScript(JSON.stringify(breadcrumbLd))}</script>`
    );
  }
  if (route === "/404.html") {
    // 404（エラーページ）には広告を載せない（AdSense ポリシー）。テンプレート共通の
    // AdSense ベーススクリプトだけをこのページから取り除く。
    html = html.replace(/<script async src="https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js\?client=ca-pub-[0-9]+" (?:data-overlays="bottom" )?crossorigin="anonymous"><\/script>/, "");
  }
  // 起動が終わるまで、トップの画面ではなくそのページの本文を見せる（記事は最後までこのまま）
  const boot = route === "/" ? "is-home-booting" : STATIC_CONTENT_ROUTE.test(route) ? "is-article" : ssrHtml ? "is-booting" : "";
  if (boot) html = html.replace("<body>", `<body class="${boot}">`);
  if (route === "/") {
    // 初めての人に出る「はじめの4つ」を最初から置き、起動後に表紙が下へずれないようにする。記録がある人には出さない
    const block = sourceApp.slice(sourceApp.indexOf("function getBeginnerChecklistItems"));
    const steps = [...block.slice(0, block.indexOf("\n}\n")).matchAll(/key: "([^"]+)",[^}]*?label: "([^"]+)",[^}]*?view: "([^"]+)"/g)];
    if (steps.length < 3) throw new Error("はじめの項目を読み取れません");
    html = html.replace('<section class="beginner-checklist" id="beginnerChecklist" hidden', '<section class="beginner-checklist" id="beginnerChecklist"')
      .replace('id="beginnerChecklistProgress"></span>', `id="beginnerChecklistProgress">0/${steps.length} 達成</span>`)
      .replace(/<div class="beginner-checklist-items" id="beginnerChecklistItems"><\/div>\s*<\/section>/, () => `<div class="beginner-checklist-items" id="beginnerChecklistItems">${steps.map(([, key, label, view]) => `<button type="button" class="beginner-checklist-item" data-action="beginner-step" data-step="${escapeAttr(key)}" data-view-target="${escapeAttr(view)}"><span class="beginner-checklist-box" aria-hidden="true"></span><span class="beginner-checklist-label">${escapeHtml(label)}</span><span class="beginner-checklist-go" aria-hidden="true">→</span></button>`).join("")}</div>
          </section>
          <script>try{if(localStorage.getItem("saincho-state-v1"))document.getElementById("beginnerChecklist").hidden=true}catch(e){}</script>`);
  }
  return html.replace("<!-- SSR:SLOT -->", ssrHtml);
}

function renderHomeSsr() {
  const total = SEARCHABLE_FACILITIES.length;
  const regions = [...new Set(PREFECTURES.map((pref) => pref.region))];
  const prefLinks = regions.map((region) => `
      <strong>${escapeHtml(region)}</strong>
      ${PREFECTURES.filter((pref) => pref.region === region).map((pref) => `<a href="/pref/${pref.slug}/">${escapeHtml(pref.name)}</a>`).join("")}`).join("");
  const evidenceExamples = CANONICAL_FACILITIES
    .map((facility) => ({ facility, facts: (getFacilityEvidence(facility)?.facts || []).length }))
    .filter((entry) => entry.facts >= 5 && !entry.facility.status)
    .sort((a, b) => b.facts - a.facts)
    .slice(0, 6);
  // Name the actual latest re-verification date instead of "本日": the build date
  // and the re-verification date drift apart whenever no deploy happens that day.
  const latestRefreshDate = CANONICAL_FACILITIES.map((facility) => facility.sourceCheckedAt).filter(Boolean).sort().at(-1) || "";
  const refreshedCount = latestRefreshDate ? CANONICAL_FACILITIES.filter((facility) => facility.sourceCheckedAt === latestRefreshDate).length : 0;
  const indexableCount = CANONICAL_FACILITIES.filter(isIndexableFacility).length;
  // サービス自体のFAQ。可視テキストと JSON-LD は同じ配列から生成し、事実関係を一致させる。
  const homeFaqs = [
    ["サ印（サウナ御朱印）とは何ですか？", "サ印は、サウナ施設を訪問した証として、サ印帳のアプリ内で自分で押すデジタルな印です。施設が発行する御朱印や記念印とは別物で、施設で受け取るものではありません。"],
    ["サ印帳は無料で使えますか？", "無料で使えます。施設の検索、サ印の押印、メモ、お気に入りは登録なしで、スマホのブラウザから利用できます。"],
    ["アプリのインストールは必要ですか？", "必要ありません。サ印帳はブラウザで動くWebアプリです。ホーム画面に追加すると、アプリのように起動できます。"],
    ["どんなサウナが掲載されていますか？", `全国47都道府県のサウナ候補${SEARCHABLE_FACILITIES.length}件（重複統合後・通常検索の対象）を検索できます。このうち、住所や公式URLを確認できた${indexableCount}件には個別ページがあります。件数の内訳と数え方は運営・データ方針ページに掲載しています。`],
    ["施設を自分で登録する必要がありますか？", `必要ありません。全国の候補から検索し、行った施設を選んで押印します。候補にないサウナは、「サウナを追加」のページから自分で登録することもできます。`],
    ["無料で記録できる施設数に上限はありますか？", "上限はありません。検索、押印、メモ、お気に入り、サ活ログは登録なしで無料で使えます。ランキングへの参加も無料です。"],
    ["サ印は間違えて押したら取り消せますか？", "取り消せます。押印した施設のサ印はいつでも取り消しでき、コレクションや称号も実際の押印数に合わせて再計算されます。"],
    ["記録はどこに保存されますか？", "押印、メモ、お気に入りは原則としてお使いの端末内に保存されます。ランキングに参加した場合は、ニックネーム、サ印数、称号が公開されます（メールアドレスは公開されません）。押印した施設の一覧は、公開設定を自分でオンにした場合のみ公開されます。"],
  ];
  // トップには FAQPage の構造化データを置かない（監査ルール: 検索表示対象外の
  // 型をトップで主張しない）。可視の FAQ はそのまま掲載し、AI・利用者は本文から読める。
  return wrapSsr(`
    <p class="eyebrow">SAUNA STAMP RALLY</p>
    <h1>サ印帳</h1>
    <h2>サ印帳とは</h2>
    <p>全国${total}件のサウナ候補（同一施設の別名・別参照元を統合し、通常のサウナ検索の対象となる件数）を検索し、実際に行った施設を「サ印」として記録できる無料のサウナスタンプラリー・サ活記録アプリです。施設が発行する物理スタンプではなく、自分の訪問履歴をスマホで育てます。件数の内訳と掲載方針は<a href="/about/">運営・データ方針</a>に掲載しています。</p>
    <p>施設は自分で登録する必要はありません。全国の候補から検索して、行った施設をそのまま押印できます。押印や記録の件数に上限はなく、登録なしで無料で使えます。</p>
    <h2>検索から次のサ活まで</h2>
    <ul>
      <li>施設カードから詳細、経路、周辺サ飯、Gearを確認できます。</li>
      <li>県別マスター、称号、ランキングで続ける理由が見えます。</li>
      <li>スマホのホーム画面に追加して、次のサ活を1タップで開けます。</li>
    </ul>
    <h2>コンテンツの実数</h2>
    <ul>
      <li>サウナ入門ガイド：${SAUNA_ARTICLES.length}本（健康・安全の記事には出典を表示）</li>
      <li>サ飯スポット：${SAMESHI_SPOTS.length}件（全47都道府県）</li>
      <li>Gear（サウナ道具）：${GEAR_PRODUCTS.length}件</li>
      <li>公式情報で料金・営業時間などを照合した施設：${CANONICAL_FACILITIES.filter((facility) => getFacilityEvidence(facility)).length}件</li>
      ${refreshedCount ? `<li>参照元を${escapeHtml(latestRefreshDate)}に再確認した施設：${refreshedCount}件</li>` : ""}
    </ul>
    ${evidenceExamples.length ? `<h2>公式情報で確認した施設の例</h2>
    <ul class="ssr-list">${evidenceExamples.map(({ facility, facts }) => `<li><a href="/facility/${encodeURIComponent(facility.id)}/">${escapeHtml(facility.name)}</a> <span>${escapeHtml(facility.prefecture)}・公式照合${facts}項目</span></li>`).join("")}</ul>` : ""}
    <h2>よくある質問</h2>
    <dl>${homeFaqs.map(([question, answer]) => `<dt>${escapeHtml(question)}</dt><dd>${escapeHtml(answer)}</dd>`).join("")}</dl>
    ${renderHomeNewsSection()}
    <nav class="ssr-links" aria-label="都道府県別サウナ検索">
      <strong>都道府県からサウナを探す</strong>
      ${prefLinks}
    </nav>
    <nav class="ssr-links" aria-label="主要ページ">
      <a href="/guide/">サウナ入門</a><a href="/news/">サウニュ〜（サウナニュース）</a>${SAUNA_GLOSSARY.length >= 30 ? `<a href="/glossary/">サウナ用語集</a>` : ""}<a href="/gear/">Gear</a><a href="/sameshi/">サ飯</a><a href="/community/">サ活コミュニティ</a><a href="/stay/">サウナ合宿先</a><a href="/ranking/">ランキング</a><a href="/sauna-stamp-rally/">サウナスタンプラリーの始め方</a><a href="/sauna-goshuin/">サウナ御朱印とサ印の違い</a><a href="/about/">運営・データ方針</a><a href="/contact/">掲載・お問い合わせ</a>
    </nav>
    <nav class="ssr-links" aria-label="集める・探すガイド">
      <a href="${ARTICLE_ROUTES[64]?.route || "/guide/"}">サウナスタンプラリーとは</a><a href="${ARTICLE_ROUTES[65]?.route || "/guide/"}">サウナの御朱印帳とは</a><a href="${ARTICLE_ROUTES[30]?.route || "/guide/"}">サウナの御朱印・湯朱印とは</a><a href="${ARTICLE_ROUTES[66]?.route || "/guide/"}">サウナの探し方</a>
    </nav>
  `);
}

function renderHomeNewsSection() {
  const latest = PUBLISHED_NEWS.slice(0, 3);
  if (!latest.length) return "";
  return `
    <h2>サウニュ〜（サウナニュース）最新記事</h2>
    <ul class="ssr-list">${latest.map((article) => `<li><a href="/news/${article.slug}/">${escapeHtml(article.title)}</a> <span>${formatJaDate(article.publishedAt)}・${escapeHtml(NEWS_CATEGORIES[article.category] || "ニュース")}</span></li>`).join("")}</ul>
    <p><a href="/news/">サウニュ〜の記事一覧を見る</a></p>`;
}

function renderAboutSsr() {
  const withAddress = CANONICAL_FACILITIES.filter((facility) => getAddress(facility)).length;
  const withArea = CANONICAL_FACILITIES.filter((facility) => getAddress(facility) || facility.city).length;
  const indexable = CANONICAL_FACILITIES.filter(isIndexableFacility).length;
  const stampEligible = SEARCHABLE_FACILITIES.filter((facility) => !["closed", "suspended", "planned", "verify", "restricted"].includes(facility.status)).length;
  const percent = (value) => `${Math.round((value / CANONICAL_FACILITIES.length) * 100)}%`;
  return wrapSsr(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › 運営・データ方針</nav>
    <p class="eyebrow">TRUST &amp; METHODOLOGY</p>
    <h1>運営・データ方針</h1>
    <p>サ印帳は、行ったサウナに「サ印」を押して集める無料のWebアプリです。サ印は施設が発行する御朱印ではなく、利用者自身がアプリ内で残すデジタルな訪問記録です。</p>
    <p>サ印帳は、確認できた事実と未確認項目を分けて掲載します。施設名、都道府県、参照URLを基礎情報とし、住所、公式URL、設備タグは公開確認できた場合のみ表示します。</p>
    <dl>
      <div><dt>重複統合後の候補</dt><dd>${CANONICAL_FACILITIES.length}件</dd></div>
      <div><dt>掲載施設（トップの数字）</dt><dd>${LISTED_FACILITIES_COUNT}件（台帳に登録した全施設の件数です。重複統合前のため、候補数とは一致しません）</dd></div>
      <div><dt>公式照合済み（トップの数字）</dt><dd>${VERIFIED_PROFILES_COUNT}件（公式ページで確認した事実を持つ照合プロファイルの総数です。通常検索の対象に限定していません）</dd></div>
      <div><dt>通常検索の対象</dt><dd>${SEARCHABLE_FACILITIES.length}件（ジム・フィットネス併設施設は通常検索から除くため、候補数とは一致しません）</dd></div>
      <div><dt>押印・県マスターの対象</dt><dd>${stampEligible}件（閉店・臨時休業・開業予定・要確認・一般利用できない施設は対象外のため、検索対象数とは一致しません）</dd></div>
      <div><dt>番地住所あり</dt><dd>${withAddress}件（${percent(withAddress)}）</dd></div>
      <div><dt>市区町村以上</dt><dd>${withArea}件（${percent(withArea)}）</dd></div>
      <div><dt>検索対象の個別ページ</dt><dd>${indexable}件</dd></div>
      <div><dt>カタログ確認日</dt><dd>${escapeHtml(DATASET_META.catalogReviewedAt || "未設定")}（台帳全体を棚卸しした基準日です。その後も施設ごとに確認・更新を続けており、各施設の最新の確認日は施設ページとカードに表示しています）</dd></div>
    </dl>
    <h2>確認・更新</h2>
    <p>同一施設の別名を正規化して統合し、閉店・臨時休業・開業予定・要確認・一般利用できない施設は押印と県マスターの対象外にします。外部施設の閉店、移転、料金変更を推測で自動上書きせず、監査で異常を検出した後に根拠を確認して更新します。</p>
    <p>検索エンジン向けの個別ページは、番地住所、施設公式URL、または所在地と固有説明のあるサウナ宿を確認できた候補に限定します。未確認候補はアプリ内検索には残し、情報を補完できるまでサイトマップへ載せません。</p>
    <h2>地図の座標</h2>
    <p>ピン地図の座標は『位置参照情報』（国土交通省、令和7年版）を編集・加工して利用しています。大字・町丁目レベルの代表点は「おおよその位置」として区別して表示します。</p>
    <p><a href="${OFFICIAL_BLOG_URL}" rel="me">サ印帳公式ブログで更新情報を見る</a></p>
    <h2>広告・アフィリエイト</h2>
    <p>GearのAmazon・楽天リンクを経由した購入で運営が紹介料を受け取る場合があります。価格、在庫、レビューはリンク先の最新情報を優先し、広告掲載は広告と分かる表示にします。Amazonのアソシエイトとして、サ印帳は適格販売により収入を得ています。</p>
    <p>本サイトでは、Google AdSense を含む第三者配信の広告サービスを利用する場合があります。Google を含む第三者配信事業者は、Cookie を使用して、利用者が本サイトや他のウェブサイトへ過去にアクセスした際の情報に基づいて広告を配信することがあります。Google による広告 Cookie の使用により、Google とそのパートナーは利用者に適切な広告を表示できます。パーソナライズ広告は、<a href="https://adssettings.google.com/" rel="noopener" target="_blank">Google 広告設定</a>で無効にできます。第三者配信事業者の Cookie の使用を無効にする方法は、<a href="https://optout.aboutads.info/" rel="noopener" target="_blank">aboutads.info のオプトアウトページ</a>でも案内されています。</p>
    <h2>プライバシー</h2>
    <p>押印、行きたい、お気に入り、メモは原則として端末内に保存します（ブラウザのローカルストレージ）。ランキングに登録した方の記録は、端末やドメインが変わっても引き継げるよう、メールアドレスに紐づけてサーバーへ自動でバックアップします。メールアドレスはハッシュ化して照合し、アドレスそのものはサーバーに保存せず、画面にも表示しません。詳しくは<a href="/privacy/">プライバシーポリシー</a>にまとめています。</p>
    <p>本サイトは、利用状況の把握と改善のために Google Analytics（Google LLC）を利用しています。Google Analytics は Cookie を使用してアクセス情報を収集しますが、IP アドレスの匿名化を行っており、個人を特定する情報は収集しません。収集された情報は Google のプライバシーポリシーに基づいて管理されます。ブラウザの設定で Cookie を無効にすることや、<a href="https://tools.google.com/dlpage/gaoptout" rel="noopener" target="_blank">Google アナリティクス オプトアウト アドオン</a>によって計測を停止できます。</p>
    <p>取得した情報を、法令に基づく場合を除いて第三者へ提供することはありません。プライバシーに関するお問い合わせ、掲載情報の修正・削除の依頼は、<a href="/contact/">お問い合わせページ</a>から受け付けています。</p>
    <p><a href="/contact/">内容修正・権利連絡・掲載のお問い合わせ</a></p>
  `);
}

function renderPrivacySsr() {
  return wrapSsr(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › プライバシーポリシー</nav>
    <p class="eyebrow">PRIVACY POLICY</p>
    <h1>プライバシーポリシー</h1>
    <p>サ印帳（<a href="/">saincho.jp</a>）における利用者の情報の取り扱いをまとめています。データの確認基準や運営方針は<a href="/about/">運営・データ方針</a>もあわせてご覧ください。</p>
    <h2>端末内に保存する情報</h2>
    <p>押印した施設、行きたいリスト、お気に入り、施設メモ、サ活ログ、アプリの設定は、利用者のブラウザのローカルストレージに保存されます。ランキングに登録していない場合、これらが運営のサーバーへ送信されることはありません。ブラウザのデータを削除すると、これらの記録も消えます。</p>
    <h2>ランキング登録と自動バックアップ</h2>
    <p>ランキングに登録すると、端末やドメインが変わっても記録を引き継げるよう、記録（押印した施設・日時・メモ・お気に入り・サ活ログなど）がメールアドレスに紐づけてサーバー（Cloudflare のストレージ）へ自動でバックアップされます。サーバーに保存されるのはニックネームと記録データです。メールアドレスは SHA-256 でハッシュ化した値で照合し、アドレスそのものはサーバーに保存しません。別の端末や新しいドメインで同じメールアドレスで登録すると、バックアップから記録を復元できます。ランキングで公開されるのはニックネーム・サ印数・称号のみで、押印した施設の一覧は公開設定をオンにした場合だけ公開されます。メールアドレスが公開されることはありません。バックアップの削除を希望する場合は、<a href="/contact/">お問い合わせページ</a>から登録したメールアドレスを添えてご連絡ください。</p>
    <h2>広告と Cookie</h2>
    <p>本サイトでは、Google AdSense を含む第三者配信の広告サービスを利用する場合があります。Google を含む第三者配信事業者は、Cookie を使用して、利用者が本サイトや他のウェブサイトへ過去にアクセスした際の情報に基づいて広告を配信することがあります。Google による広告 Cookie の使用により、Google とそのパートナーは利用者に適切な広告を表示できます。パーソナライズ広告は、<a href="https://adssettings.google.com/" rel="noopener" target="_blank">Google 広告設定</a>で無効にできます。第三者配信事業者の Cookie の使用を無効にする方法は、<a href="https://optout.aboutads.info/" rel="noopener" target="_blank">aboutads.info のオプトアウトページ</a>でも案内されています。</p>
    <p>GearのAmazon・楽天リンクを経由した購入で運営が紹介料を受け取る場合があります。Amazonのアソシエイトとして、サ印帳は適格販売により収入を得ています。</p>
    <h2>アクセス解析</h2>
    <p>本サイトは、利用状況の把握と改善のために Google Analytics（Google LLC）を利用しています。Google Analytics は Cookie を使用してアクセス情報を収集しますが、IP アドレスの匿名化を行っており、個人を特定する情報は収集しません。収集された情報は Google のプライバシーポリシーに基づいて管理されます。ブラウザの設定で Cookie を無効にすることや、<a href="https://tools.google.com/dlpage/gaoptout" rel="noopener" target="_blank">Google アナリティクス オプトアウト アドオン</a>によって計測を停止できます。施設ページの改善のため、押印した施設のID・施設名・都道府県を計測イベントに含めることがあります（個人を特定する情報は含みません）。</p>
    <h2>第三者への提供</h2>
    <p>取得した情報を、法令に基づく場合を除いて第三者へ提供することはありません。</p>
    <h2>お問い合わせ</h2>
    <p>プライバシーに関するお問い合わせ、バックアップの削除、掲載情報の修正・削除の依頼は、<a href="/contact/">お問い合わせページ</a>から受け付けています。</p>
    <h2>改定</h2>
    <p>本ポリシーを変更する場合は、このページで変更後の内容を公開します。</p>
  `);
}

function renderGearSsr() {
  return wrapSsr(`
    <p class="eyebrow">GEAR</p>
    <h1>サウナ補給と持ち物</h1>
    <p>サウナハット、サウナマット、水分補給、タオル、バッグなど${GEAR_PRODUCTS.length}件を、Amazonと楽天のレビュー検索導線で比較できます。Amazonのアソシエイトとして、サ印帳は適格販売により収入を得ています。</p>
    <div class="ssr-grid">${GEAR_PRODUCTS.slice(0, 6).map((item) => `<article><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.category)}</span><p>${escapeHtml(item.reason)}</p></article>`).join("")}</div>
  `);
}

function renderGuideSsr(articles) {
  const articleLinks = ARTICLE_ROUTES
    .map(({ article, route }) => `<li><a href="${escapeAttr(route)}">${escapeHtml(article.title)}</a> <span>${escapeHtml(article.category)}</span><br>${guideAsk(article) ? `<b>${escapeHtml(guideAsk(article))}</b><br>` : ""}${escapeHtml(article.lead)}</li>`)
    .join("");
  const faqItems = GUIDE_FAQS
    .map((faq) => `<dt>${escapeHtml(faq.question)}</dt><dd>${escapeHtml(faq.answer)}</dd>`)
    .join("");
  const referenceItems = SAUNA_REFERENCES
    .map((ref) => `<li><a href="${escapeAttr(ref.url)}" rel="noopener">${escapeHtml(ref.label)}</a></li>`)
    .join("");
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: GUIDE_FAQS.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: { "@type": "Answer", text: faq.answer },
    })),
  }, null, 2);
  return wrapSsr(`
    <p class="eyebrow">GUIDE</p>
    <h1>初めてでも迷わないサウナ入門</h1>
    <p>安全、入り方、マナー、水分補給、道具、記録まで${articles.length}本の実用記事を用意しています。健康・安全に関わる記事を中心に、各記事の末尾へ内容の根拠とした出典を記事ごとに表示しています。</p>
    <h2>初めての人はこの3本から</h2>
    <ol class="ssr-list">${["洗う、温める、拭く", "出るサイン", "共通マナー"].map((key) => ARTICLE_ROUTES.find(({ article }) => article.title.includes(key))).filter(Boolean).map(({ article, route }) => `<li><a href="${escapeAttr(route)}">${escapeHtml(article.title)}</a> <span>${escapeHtml(article.category)}</span></li>`).join("")}</ol>
    <ul class="ssr-list">${articleLinks}</ul>
    <h2>よくある質問</h2>
    <dl>${faqItems}</dl>
    <h2>サウナ入門の参考資料（ガイド全体）</h2>
    <p>各記事の出典は記事ページの末尾に記事単位で表示しています。ここにはガイド全体で参照している資料をまとめます。</p>
    <ul>${referenceItems}</ul>
    <p><a href="/">サ印帳トップへ戻る</a>　<a href="/news/">サウニュ〜（サウナニュース）を見る</a></p>
  `, { jsonLd });
}

function renderPrefIndexSsr() {
  const regions = [...new Set(PREFECTURES.map((pref) => pref.region))];
  const prefLinks = regions.map((region) => `
    <h2>${escapeHtml(region)}</h2>
    <p>${PREFECTURES.filter((pref) => pref.region === region).map((pref) => `<a href="/pref/${pref.slug}/">${escapeHtml(pref.name)}のサウナ</a>`).join("　")}</p>`).join("");
  return wrapSsr(`
    <p class="eyebrow">PREFECTURES</p>
    <h1>都道府県からサウナを探す</h1>
    <p>全国47都道府県のサウナ候補${SEARCHABLE_FACILITIES.length}件（重複統合後・通常検索の対象）を、都道府県ごとに整理しています。県のページでは、その県の候補を一覧で確認できます。</p>
    ${prefLinks}
    <h2>探し方のコツ</h2>
    <p>都道府県で絞ったあとは、サウナの温度、水風呂、外気浴、営業時間、料金の順に施設ごとの条件を確認すると失敗が減ります。詳しい手順はガイド「<a href="${ARTICLE_ROUTES[66].route}">サウナの探し方：都道府県と条件で選ぶ、失敗しない施設探し</a>」にまとめています。</p>
    <p>位置から探したい場合は、座標を確認できた施設を地図上に表示する「<a href="/map/">ピン地図（サウナ地図）</a>」も使えます。</p>
    <p><a href="/">サ印帳トップへ戻る</a>　<a href="/guide/">サウナ入門（ガイド）を見る</a></p>
  `);
}

function renderArticleSsr(article, route) {
  // 記事に個別の改訂日（updated）があれば dateModified と sitemap の lastmod に使う。
  // datePublished は従来どおり content.js の実変更日（監査ルールで必須・本サイトの規約）。
  const publishedAt = LASTMOD.content || undefined;
  const modifiedAt = article.updated || publishedAt;
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([
        ["サ印帳", `${APP_URL}/`],
        ["サウナ入門", `${APP_URL}/guide/`],
        [article.title, `${APP_URL}${route}`],
      ]),
      {
        "@type": "Article",
        "@id": `${APP_URL}${route}#article`,
        headline: article.title,
        ...(guideAsk(article) ? { alternativeHeadline: guideAsk(article) } : {}),
        inLanguage: "ja-JP",
        articleSection: article.category,
        description: article.lead,
        image: [guideOg(route) || OG_IMAGE],
        // datePublished は監査ルールで必須。本サイトの規約として、公開日は
        // content.js の実変更日（git由来）を使う。記事ごとの公開日データは持っていない。
        // dateModified は記事の updated（個別改訂日）があればそちらを優先する。
        datePublished: publishedAt,
        dateModified: modifiedAt,
        author: { "@id": `${APP_URL}/#organization` },
        mainEntityOfPage: { "@type": "WebPage", "@id": `${APP_URL}${route}` },
        publisher: { "@id": `${APP_URL}/#organization` },
        ...(Array.isArray(article.sources) && article.sources.length ? { citation: article.sources.map((source) => source.url) } : {}),
      },
    ],
  }, null, 2);
  const zukaiAt = (index) => (article.zukai || []).filter((entry) => entry.at === index).map((entry) => renderZukai(entry.z)).join("");
  const detailHtml = (article.detail || []).map((paragraph, index) => zukaiAt(index) + renderParagraph(paragraph)).join("");
  const sourcesCheckedJa = formatJaDate(article.sourcesCheckedAt || "2026-11-04");
  const sourcesHtml = Array.isArray(article.sources) && article.sources.length ? `
    <h2>出典・参考資料</h2>
    <ul>${article.sources.map((source) => `<li><a href="${escapeAttr(source.url)}" rel="noopener">${escapeHtml(source.label)}</a></li>`).join("")}</ul>
    <p><small>この記事の内容の根拠とした資料です。${sourcesCheckedJa}に各出典を確認しています。補助的な出典には、その旨を資料名に明記しています。</small></p>` : "";
  const index = ARTICLE_ROUTES.findIndex((entry) => entry.route === route);
  const siblings = ARTICLE_ROUTES.filter((entry) => entry.article.category === article.category && entry.route !== route).slice(0, 3);
  const prev = index > 0 ? ARTICLE_ROUTES[index - 1] : null;
  const next = index >= 0 && index < ARTICLE_ROUTES.length - 1 ? ARTICLE_ROUTES[index + 1] : null;
  const hubByCategory = { "道具": ["/gear/", "Gear（サウナ道具）の一覧を見る"], "サ飯": ["/sameshi/", "サ飯スポットの一覧を見る"], "遠征": ["/stay/", "サウナ合宿・宿の一覧を見る"], "施設選び": ["/", "施設を探す（サ印帳トップ）"] };
  const hub = hubByCategory[article.category];
  // 記事が明示した関連リンク（relatedTitles はタイトルで他記事を、relatedPages は
  // 意図ページ・県ページ等への導線を指定する）。自動の同カテゴリ/前後リンクより前に出す。
  const explicitRelated = [
    // 入門記事から、その条件の施設一覧（/find/）へ
    ...FINDS.filter((find) => Number(find.guide[0]) === index).map((find) => `<li><a href="/find/${find.key}/">${escapeHtml(find.ask)} 全国の一覧を見る</a> <span>条件から探す</span></li>`),
    ...(article.relatedTitles || []).map((title) => ARTICLE_ROUTES.find((entry) => entry.article.title === title)).filter(Boolean)
      .map((entry) => `<li><a href="${escapeAttr(entry.route)}">${escapeHtml(entry.article.title)}</a> <span>関連記事</span></li>`),
    ...(article.relatedPages || []).map(([url, label]) => `<li><a href="${escapeAttr(url)}">${escapeHtml(label)}</a></li>`),
  ];
  const guideFacilities = (article.facilityIds || []).map(newsFacilityById).filter(Boolean);
  const guideFacilityList = guideFacilities.length ? `
    <h2>この記事に関連する施設</h2>
    <ul class="ssr-list">${guideFacilities.map((facility) => `<li><a href="/facility/${encodeURIComponent(facility.id)}/">${escapeHtml(facility.name)}</a> <span>${escapeHtml(facility.prefecture || "")}</span></li>`).join("")}</ul>` : "";
  const relatedItems = [
    ...explicitRelated,
    ...siblings.map((entry) => `<li><a href="${escapeAttr(entry.route)}">${escapeHtml(guideAsk(entry.article) || entry.article.title)}</a> <span>同じ「${escapeHtml(article.category)}」の記事</span></li>`),
    ...(prev ? [`<li><a href="${escapeAttr(prev.route)}">前の記事：${escapeHtml(guideAsk(prev.article) || prev.article.title)}</a></li>`] : []),
    ...(next ? [`<li><a href="${escapeAttr(next.route)}">次の記事：${escapeHtml(guideAsk(next.article) || next.article.title)}</a></li>`] : []),
    ...(hub ? [`<li><a href="${hub[0]}">${hub[1]}</a></li>`] : []),
  ].join("");
  return wrapSsr(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › <a href="/guide/">サウナ入門</a> › ${escapeHtml(article.title)}</nav>
    <p class="eyebrow">${escapeHtml(article.category)}</p>
    <h1>${escapeHtml(article.title)}</h1>
    ${modifiedAt ? `<p><small>最終更新 <time datetime="${modifiedAt}">${modifiedAt}</time></small></p>` : ""}
    ${guideAsk(article) ? `<div class="guide-ask"><p class="guide-ask-q">${escapeHtml(guideAsk(article))}</p>${guideAnswer(article) ? `<p class="guide-ask-a">${escapeHtml(guideAnswer(article))}</p>` : ""}</div>` : ""}
    ${renderParagraph(article.lead)}
    <h2>先に要点</h2>
    ${renderSmartList(article.points)}
    ${zukaiAt(-1)}
    ${detailHtml ? `<h2>くわしく見る</h2>\n    ${detailHtml}` : ""}
    ${renderSaunaTerms(article.title, JSON.stringify([article.lead, article.points, article.detail]))}
    <div class="guide-do"><strong>やってみよう</strong>${renderParagraph(article.action)}</div>
    <div class="guide-care"><strong>気をつけること</strong>${renderParagraph(article.caution)}</div>
    ${sourcesHtml}
    ${guideFacilityList}
    ${sharePanel(article.title, `${APP_URL}${route}`, "", "この記事をシェア")}
    ${omakasePanel(route)}
    ${relatedItems ? `<h2>関連する記事・ページ</h2><ul class="ssr-list">${relatedItems}</ul>` : ""}
    <p><a href="/guide/">サウナ入門の記事一覧へ戻る</a></p>
  `, { jsonLd });
}

function newsFacilityById(id) {
  return CANONICAL_FACILITIES.find((facility) => facility.id === id) || null;
}

function renderNewsIndexSsr() {
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([
        ["サ印帳", `${APP_URL}/`],
        ["サウニュ〜（サウナニュース）", `${APP_URL}/news/`],
      ]),
      {
        "@type": "ItemList",
        "@id": `${APP_URL}/news/#list`,
        numberOfItems: PUBLISHED_NEWS.length,
        itemListElement: PUBLISHED_NEWS.map((article, index) => ({
          "@type": "ListItem",
          position: index + 1,
          url: `${APP_URL}/news/${article.slug}/`,
          name: article.title,
        })),
      },
    ],
  }, null, 2);
  const items = PUBLISHED_NEWS.map((article) => `
    <li>
      <a href="/news/${article.slug}/">${escapeHtml(article.title)}</a>
      <span>${formatJaDate(article.publishedAt)}・${escapeHtml(NEWS_CATEGORIES[article.category] || "ニュース")}</span>
      <br>${escapeHtml(article.lead)}
    </li>`).join("");
  return wrapSsr(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › サウニュ〜（サウナニュース）</nav>
    <p class="eyebrow">SAUNEW〜</p>
    <h1>サウニュ〜（サウナニュース）</h1>
    <p>サウナの新店、リニューアル、イベント、受賞、閉店のニュースを、施設や主催者の公式発表にもとづいて伝えます。うわさや未確認の情報は載せず、各記事に出典と確認日を表示します。</p>
    <ul class="ssr-list">${items}</ul>
    <p><a href="/guide/">サウナ入門の記事一覧へ</a>　<a href="/">サ印帳トップへ戻る</a></p>
  `, { jsonLd });
}

function renderNewsArticleSsr(article, heroUrl) {
  const route = `/news/${article.slug}/`;
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([
        ["サ印帳", `${APP_URL}/`],
        ["サウニュ〜（サウナニュース）", `${APP_URL}/news/`],
        [article.title, `${APP_URL}${route}`],
      ]),
      {
        "@type": "NewsArticle",
        "@id": `${APP_URL}${route}#article`,
        headline: article.title,
        inLanguage: "ja-JP",
        articleSection: NEWS_CATEGORIES[article.category] || "ニュース",
        description: article.lead,
        // 本文に表示しているメイン画像だけを入れる（共有用の og.png は本文に表示していないので入れない。og:image はそのまま）。
        image: [heroUrl],
        datePublished: article.publishedAt,
        dateModified: article.updatedAt,
        author: { "@id": `${APP_URL}/#organization` },
        publisher: { "@id": `${APP_URL}/#organization` },
        mainEntityOfPage: { "@type": "WebPage", "@id": `${APP_URL}${route}` },
        citation: (article.sources || []).map((source) => source.url),
      },
    ],
  }, null, 2);
  const h2Texts = (article.body || []).filter((block) => block.type === "h2").map((block) => block.text);
  const tocHtml = h2Texts.length >= 3 ? `
    <details class="news-toc"><summary>この記事の目次</summary>
    <ol>${h2Texts.map((text, index) => `<li><a href="${route}#news-h2-${index + 1}" data-toc-anchor="news-h2-${index + 1}">${escapeHtml(text)}</a></li>`).join("")}</ol></details>` : "";
  const facilities = (article.facilityIds || []).map(newsFacilityById).filter(Boolean);
  const facilityChips = facilities.length ? `
    <p class="news-facility-chips">${facilities.map((facility) => `<a href="/facility/${encodeURIComponent(facility.id)}/">${escapeHtml(facility.name)}</a>`).join("")}</p>` : "";
  const NEWS_FACILITY_STATUS_LABELS = { closed: "閉店", suspended: "臨時休業", planned: "開業予定", verify: "要確認", restricted: "テナント専用" };
  const stampableCountSsr = facilities.filter((facility) => !facility.status).length;
  const facilitiesNoteSsr = !facilities.length
    ? ""
    : stampableCountSsr === facilities.length
      ? "訪れた施設は、施設ページを開いて「押印する」を押すと、この端末に記録できます。記録した施設は、都道府県別のサ印帳で確認できます。"
      : stampableCountSsr === 0 && facilities.every((facility) => facility.status === "planned")
        ? "この記事の施設は開業予定です。開業後に営業状況を確認してから訪問・記録できます。"
        : stampableCountSsr === 0
          ? "この記事の施設は、閉店・休業などのため今は押印できません。利用状況は各施設ページでご確認ください。"
          : "訪問済みの押印対象の施設は、施設ページの「押印する」でこの端末に記録できます。開業予定・閉店などの施設は、詳細ページで利用状況をご確認ください。";
  const facilityList = facilities.length ? `
    <h2>この記事に関連する施設</h2>
    <p class="news-facilities-note">${escapeHtml(facilitiesNoteSsr)}</p>
    <ul class="ssr-list">${facilities.map((facility) => `<li><a href="/facility/${encodeURIComponent(facility.id)}/">${escapeHtml(facility.name)}</a> <span>${escapeHtml(facility.prefecture || "")}</span>${NEWS_FACILITY_STATUS_LABELS[facility.status] ? ` <span>（${escapeHtml(NEWS_FACILITY_STATUS_LABELS[facility.status] || "")}）</span>` : ""}</li>`).join("")}</ul>` : "";
  const sourcesHtml = `
    <h2>出典・参考資料</h2>
    <ul>${(article.sources || []).map((source) => `<li><a href="${escapeAttr(source.url)}" rel="noopener">${escapeHtml(source.label)}</a></li>`).join("")}</ul>
    <p><small>この記事の内容の根拠とした資料です。${formatJaDate(article.sourcesCheckedAt)}に各出典を確認しています。</small></p>`;
  const revisionsHtml = Array.isArray(article.revisions) && article.revisions.length ? `
    <h2>更新履歴</h2>
    <ul>${article.revisions.map((revision) => `<li>${formatJaDate(revision.date)}：${escapeHtml(revision.text)}</li>`).join("")}</ul>` : "";
  const index = PUBLISHED_NEWS.findIndex((entry) => entry.slug === article.slug);
  const prev = index >= 0 && index < PUBLISHED_NEWS.length - 1 ? PUBLISHED_NEWS[index + 1] : null;
  const next = index > 0 ? PUBLISHED_NEWS[index - 1] : null;
  const siblings = PUBLISHED_NEWS.filter((entry) => entry.category === article.category && entry.slug !== article.slug).slice(0, 3);
  const newsNavCardSsr = (entry, kindLabel) => `
      <a class="news-nav-card" href="/news/${entry.slug}/">
        <img class="news-nav-thumb" src="/assets/news/${entry.slug}-thumb.webp" alt="${escapeAttr(entry.title)}" width="640" height="400" loading="lazy" />
        <span class="news-nav-body">
          ${kindLabel ? `<span class="news-nav-kind">${kindLabel}</span>` : ""}
          <span class="news-nav-title">${escapeHtml(entry.title)}</span>
          <span class="news-nav-meta"><span class="news-chip news-chip-${entry.category}">${escapeHtml(NEWS_CATEGORIES[entry.category] || "ニュース")}</span><time datetime="${entry.publishedAt}">${formatJaDate(entry.publishedAt)}</time></span>
        </span>
      </a>`;
  const relatedCards = [
    ...(next ? [newsNavCardSsr(next, "新しい記事")] : []),
    ...(prev ? [newsNavCardSsr(prev, "前の記事")] : []),
  ].join("");
  const siblingCards = siblings.map((entry) => newsNavCardSsr(entry, "")).join("");
  const shareUrl = `${APP_URL}/news/${article.slug}/`;
  const shareHtml = sharePanel(article.title, shareUrl, article.slug, "この記事をシェア");
  const endedNote = article.eventEndDate && article.eventEndDate < jstToday()
    ? `<p class="news-ended-note">この記事で紹介したイベント・期間は終了しました。</p>` : "";
  return wrapSsr(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › <a href="/news/">サウニュ〜（サウナニュース）</a><span class="crumb-current"> › ${escapeHtml(article.title)}</span></nav>
    <p class="eyebrow">サウニュ〜 ・ ${escapeHtml(NEWS_CATEGORIES[article.category] || "ニュース")}</p>
    <h1>${escapeHtml(article.title)}</h1>
    <p><small>公開 <time datetime="${article.publishedAt}">${formatJaDate(article.publishedAt)}</time>${article.updatedAt !== article.publishedAt ? `／最終更新 <time datetime="${article.updatedAt}">${formatJaDate(article.updatedAt)}</time>` : ""}</small></p>
    ${renderFollowUp(article)}
    <p><img src="/assets/news/${article.slug}-hero.webp" alt="${escapeAttr(article.heroAlt)}" width="1280" height="720" /></p>
    ${renderParagraph(article.lead)}
    ${endedNote}
    <h2>要点</h2>
    ${renderSmartList(article.points)}
    ${facilityChips}
    ${article.statusNote ? `<p><small>${escapeHtml(article.statusNote)}</small></p>` : ""}
    ${tocHtml}
    ${renderNewsBlocks(article.body, { h2IdPrefix: "news-h2-" })}
    ${facilityList}
    ${renderSaunaTerms(article.title, JSON.stringify([article.lead, article.points, article.body]))}
    <div class="guide-do"><strong>次の一歩</strong>${renderParagraph(article.action)}</div>
    ${article.caution ? `<div class="guide-care"><strong>気をつけること</strong>${renderParagraph(article.caution)}</div>` : ""}
    ${sourcesHtml}
    ${revisionsHtml}
    ${shareHtml}
    ${omakasePanel(`/news/${article.slug}/`)}
    ${relatedCards || siblingCards ? `
    <nav class="news-article-nav" aria-label="前後の記事">
      ${relatedCards}
      ${siblingCards ? `<h2 class="news-nav-heading">同じ「${escapeHtml(NEWS_CATEGORIES[article.category] || "ニュース")}」の記事</h2>${siblingCards}` : ""}
    </nav>` : ""}
    <p><a href="/news/">サウニュ〜の記事一覧へ戻る</a></p>
  `, { jsonLd });
}

function renderGlossarySsr() {
  const groups = new Map();
  for (const entry of SAUNA_GLOSSARY) groups.set(entry.category, [...(groups.get(entry.category) || []), entry]);
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([["サ印帳", `${APP_URL}/`], ["サウナ用語集", `${APP_URL}/glossary/`]]),
      { "@type": "DefinedTermSet", "@id": `${APP_URL}/glossary/#set`, name: "サウナ用語集", url: `${APP_URL}/glossary/`, inLanguage: "ja", hasDefinedTerm: SAUNA_GLOSSARY.map((entry) => ({ "@type": "DefinedTerm", name: entry.term, description: entry.definition, url: `${APP_URL}/glossary/#${encodeURIComponent(entry.term)}` })) },
    ],
  }, null, 2);
  return wrapSsr(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › サウナ用語集</nav>
    <h1>サウナ用語集 ${SAUNA_GLOSSARY.length}語</h1>
    <p>施設の案内や記事で出会う言葉を、短い説明と出典つきでまとめました。意味が分かると、設備や料金の表示を読み違えにくくなります。</p>
    <p>${[...groups.keys()].map((name) => `<a href="#g-${encodeURIComponent(name)}">${escapeHtml(name)}</a>`).join("　")}</p>
    ${[...groups].map(([name, entries]) => `
    <h2 id="g-${escapeAttr(encodeURIComponent(name))}">${escapeHtml(name)}</h2>
    <dl class="sauna-glossary">${entries.map((entry) => `<div id="${escapeAttr(encodeURIComponent(entry.term))}"><dt>${escapeHtml(entry.term)}<small>${escapeHtml(entry.reading)}</small></dt><dd>${escapeHtml(entry.definition)}<br><a href="${escapeAttr(entry.sourceUrl)}" target="_blank" rel="noopener">出典：${escapeHtml(entry.sourceName)}</a></dd></div>`).join("")}</dl>`).join("")}
    ${sharePanel("サウナ用語集", `${APP_URL}/glossary/`)}
    <p><a href="/guide/">サウナの入り方・持ち物・マナー</a>　<a href="/news/">サウニュ〜（サウナニュース）</a></p>
  `, { jsonLd });
}

// 記事の終わりの「おまかせ3本」。押したときだけ /omakase.json を読み、まだ出していない記事から3本を出す（動きは app.js の drawOmakase）
function omakasePanel(route) {
  return `
    <section class="omakase" aria-label="おまかせで記事を選ぶ" data-omakase-path="${escapeAttr(route)}">
      <div class="omakase-head"><div><strong>次に読むもの、おまかせで選ぶ</strong><span>まだ出していない記事から、3本を引きます。</span></div><button type="button" data-omakase>3本を引く</button></div>
      <div class="omakase-cards" aria-live="polite"></div>
    </section>`;
}
function sharePanel(title, url, slug = "", label = "このページをシェア") {
  const t = encodeURIComponent(title);
  const u = encodeURIComponent(url);
  const attr = (method) => `data-news-share="${method}" data-news-slug="${escapeAttr(slug)}"`;
  return `
    <div class="news-share">
      <span class="news-share-label">${escapeHtml(label)}</span>
      <div class="news-share-buttons">
        <button type="button" class="news-share-button" ${attr("native")} data-news-copy="${escapeAttr(url)}">共有する</button>
        <a class="news-share-button news-share-line" href="https://social-plugins.line.me/lineit/share?url=${u}" target="_blank" rel="noopener" ${attr("line")}>LINEで送る</a>
        <a class="news-share-button news-share-x" href="https://twitter.com/intent/tweet?text=${t}&url=${u}" target="_blank" rel="noopener" ${attr("x")}>Xでポスト</a>
        <a class="news-share-button news-share-fb" href="https://www.facebook.com/sharer/sharer.php?u=${u}" target="_blank" rel="noopener" ${attr("facebook")}>Facebook</a>
        <button type="button" class="news-share-button" ${attr("copy")} data-news-copy="${escapeAttr(url)}">リンクをコピー</button>
      </div>
    </div>`;
}

function renderPrefSsr(pref, facilities) {
  const sento = SENTO_FEES.find((fee) => prefOfFee(fee)?.name === pref.name);
  const indexableFacilities = facilities.filter(isIndexableFacility);
  const withAddress = facilities.filter((facility) => getAddress(facility)).length;
  const withOfficial = facilities.filter((facility) => facility.officialUrl).length;
  const withEvidence = facilities.filter((facility) => getFacilityEvidence(facility)).length;
  const cityGroups = new Map();
  for (const facility of indexableFacilities) {
    const key = cityKeyForPref(facility) || "その他";
    if (!cityGroups.has(key)) cityGroups.set(key, []);
    cityGroups.get(key).push(facility);
  }
  const facilityLinks = [...cityGroups.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "ja"))
    .map(([city, group]) => `
    <h2>${escapeHtml(city)}（${group.length}件）</h2>
    ${AREA_PAGE_BY_KEY.has(`${pref.name}|${areaNameOf(city)}`) ? `<p><a href="${AREA_PAGE_BY_KEY.get(`${pref.name}|${areaNameOf(city)}`).route}">${escapeHtml(areaNameOf(city))}のサウナの料金・営業時間を見比べる</a></p>` : ""}
    <ul class="ssr-list">${group.map((facility) => {
      const hint = getAddress(facility) ? getAddress(facility) : getFacilityEvidence(facility) ? "公式情報を照合済み" : facility.officialUrl ? "公式リンクあり" : "";
      return `<li><a href="/facility/${encodeURIComponent(facility.id)}/">${escapeHtml(facility.name)}</a>${hint ? ` <span>${escapeHtml(hint)}</span>` : ""}</li>`;
    }).join("")}</ul>`)
    .join("");
  const regionPeers = PREFECTURES.filter((other) => other.region === pref.region && other.name !== pref.name);
  const featureTally = new Map();
  for (const facility of facilities) {
    for (const feature of facility.features || []) {
      if (feature === "外気なし") continue;
      featureTally.set(feature, (featureTally.get(feature) || 0) + 1);
    }
  }
  const topFeatures = [...featureTally.entries()].filter(([, count]) => count >= 3).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja")).slice(0, 3);
  const topCities = [...cityGroups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "ja")).slice(0, 3);
  const faqItems = [
    {
      q: `${pref.name}にはサウナ施設が何件ありますか？`,
      a: `サ印帳には${pref.name}の施設が${facilities.length}件掲載されており、うち${withEvidence}件は料金・営業時間などを公式情報で照合済みです。`,
    },
    ...(topCities.length ? [{
      q: `${pref.name}で施設が多い地域はどこですか？`,
      a: `このページに掲載している施設では、${topCities.map(([city, group]) => `${city}（${group.length}件）`).join("、")}の順に多くなっています。`,
    }] : []),
    ...(topFeatures.length ? [{
      q: `${pref.name}の施設にはどんな特徴のものが多いですか？`,
      a: `${topFeatures.map(([feature, count]) => `「${feature}」（${count}件）`).join("、")}の特徴が付いた施設が多く掲載されています。`,
    }] : []),
    ...(sento ? [{
      q: `${pref.name}の銭湯の入浴料金はいくらですか？`,
      a: `${pref.name}の銭湯（一般公衆浴場）の上限は、大人${sento.adult}円、中人（6歳から11歳）${sento.child}円、小人（6歳未満）${sento.infant}円です。${Number(sento.since.slice(0, 4))}年${Number(sento.since.slice(5, 7))}月からの料金です。サウナの料金は別で、スーパー銭湯は対象外です。`,
    }] : []),
  ];
  const faqBlock = `
    <h2>${escapeHtml(pref.name)}のサウナに関するよくある質問</h2>
    ${foldedFaq(faqItems)}`;
  const regionLinks = regionPeers.length ? `
    <h2>${escapeHtml(pref.region)}地方のほかの県</h2>
    <ul class="ssr-list">${regionPeers.map((other) => `<li><a href="/pref/${other.slug}/">${escapeHtml(other.name)}のサウナ</a></li>`).join("")}</ul>` : "";
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([
        ["サ印帳", `${APP_URL}/`],
        [`${pref.name}のサウナ`, `${APP_URL}/pref/${pref.slug}/`],
      ]),
      {
        "@type": "ItemList",
        "@id": `${APP_URL}/pref/${pref.slug}/#list`,
        name: `${pref.name}のサウナ候補`,
        numberOfItems: indexableFacilities.length,
        itemListElement: indexableFacilities.map((facility, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: facility.name,
          url: `${APP_URL}/facility/${encodeURIComponent(facility.id)}/`,
        })),
      },
      {
        "@type": "FAQPage",
        "@id": `${APP_URL}/pref/${pref.slug}/#faq`,
        mainEntity: faqItems.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
    ],
  }, null, 2);
  return wrapSsr(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › ${escapeHtml(pref.name)}のサウナ</nav>
    <p class="eyebrow">PREFECTURE</p>
    <h1>${escapeHtml(pref.name)}のサウナ検索</h1>
    <p>${escapeHtml(pref.name)}の候補${facilities.length}件をアプリ内で検索できます。この一覧では、番地住所・公式URL・固有の宿情報を確認できた${indexableFacilities.length}件を掲載しています。</p>
    <p>${escapeHtml(pref.name)}の掲載状況：候補${facilities.length}件のうち、番地住所まで確認できたもの${withAddress}件、公式URLがあるもの${withOfficial}件、料金・営業時間などを公式情報で照合したもの${withEvidence}件です。確認が進んだ候補から個別ページに掲載しています。</p>
    ${groupInsightHtml(pref.name, indexableFacilities, insightContext(), getVerifiedFeatures)}
    <section id="ssrKeep">
    ${findLinksHtml(pref)}
    <details class="keep-fold" open><summary>${escapeHtml(pref.name)}の市区町村別一覧（${cityGroups.size}地域・${indexableFacilities.length}件）</summary>
    ${facilityLinks}
    </details>
    <p>未確認候補は検索画面で確認できます。番地、営業状況、料金は参照元または施設公式情報を訪問前に再確認してください。</p>
    <p>座標を確認できた施設は、<a href="/map/">ピン地図（サウナ地図）</a>でも探せます。</p>
    <p><a href="/sauna-stamp-rally/">行ったサウナは、サウナスタンプラリーとして押印して記録できます</a></p>
    ${sento ? `<p>${escapeHtml(pref.name)}の銭湯の入浴料金は、大人${sento.adult}円までです。<a href="/sento-ryokin/#${pref.slug}">47都道府県の銭湯の料金を見比べる</a></p>` : ""}
    ${renderPrefEventBlock(pref)}
    ${renderPrefAwardBlock(pref, facilities)}
    ${renderSameshiBlock({ prefecture: pref.name, city: "" })}
    ${regionLinks}
    ${faqBlock}
    </section>
    <p><a href="/">サ印帳トップへ戻る</a></p>
  `, { jsonLd });
}

function areaFacts(facility) {
  const pick = (pattern, max) => {
    const fact = facilityFact(facility, pattern);
    return fact ? fitFactValue(fact.value, max) : "";
  };
  return [["料金", pick(/料金/, 70)], ["営業時間", pick(/営業時間|利用時間/, 60)], ["定休日", pick(/定休日|休館日/, 40)]].filter(([, value]) => value);
}

// 「安い」「深夜」で探す人へ：図に出している答えを、題名と説明文でも名乗る（条件は図と同じ。5施設以上で確認できたときだけ）
function priceHourFacts(facilities) {
  const open = facilities.filter((facility) => !facility.status && !isGym(facility));
  const priced = open.map((facility) => ({ facility, price: adultPrice(getFacilityEvidence(facility)) })).filter((row) => row.price !== null).sort((a, b) => a.price - b.price || a.facility.name.localeCompare(b.facility.name, "ja"));
  const hours = open.map((facility) => openHours(getFacilityEvidence(facility))).filter(Boolean);
  const late = hours.filter((row) => row.all || row.to >= 24).length;
  const words = [priced.length >= 5 ? "安い順" : "", hours.length >= 5 && late ? "深夜営業" : ""].filter(Boolean);
  const text = `${priced.length >= 5 ? `料金を確認できた中で大人料金がいちばん安いのは${priced[0].facility.name}（${priced[0].price.toLocaleString("ja-JP")}円）。` : ""}${hours.length >= 5 && late ? `深夜0時以降まで開いているのは${late}件。` : ""}`;
  return { words, text };
}
function areaMeta({ city, pref, facilities }) {
  const facts = priceHourFacts(facilities);
  const checked = facilities.filter((facility) => areaFacts(facility).length).length;
  const counts = AREA_FEATURES.slice(0, 3).map(([key]) => [key, facilities.filter((facility) => (facility.features || []).includes(key)).length]).filter(([, count]) => count >= 3);
  const wards = [...facilities.reduce((map, facility) => map.set(cityKeyForPref(facility), (map.get(cityKeyForPref(facility)) || 0) + 1), new Map())].filter(([key]) => /^[^0-9０-９]{2,9}区$/.test(key) && key.startsWith(city) && key !== city).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const base = `${pref.name}${city}のサウナ${facilities.length}件を一覧で掲載。${facts.text}${checked ? `${checked}件は公式情報で確認した料金・営業時間・定休日を並べて見比べられます。` : ""}${wards.length ? `多いのは${wards.map(([key, count]) => `${key.slice(city.length)}${count}件`).join("、")}。` : ""}${counts.length ? `特徴の登録は${counts.map(([key, count]) => `${key}${count}件`).join("、")}。` : ""}`;
  const names = [...facilities].filter((facility) => !facility.status).sort((a, b) => areaFacts(b).length - areaFacts(a).length).map((facility) => facility.name);
  let shown = "";
  for (let count = 1; count <= Math.min(6, names.length); count += 1) {
    const next = `掲載施設は${names.slice(0, count).join("、")}など。`;
    if ((base + next).length > 160) break;
    shown = next;
  }
  return {
    checked, counts, wards,
    title: `${city}のサウナ一覧【${facilities.length}件】${facts.words.length ? `${facts.words.join("・")}・` : ""}料金と営業時間を比較 | サ印帳`,
    description: base + shown,
  };
}

// ---- ニュースから作る一覧（検索用の題名 searchTitle の「名称｜答え」をそのまま並べる。日付は題名に書いてあるものだけを使う） ----
function newsHubParts(article) {
  const [name, ...rest] = String(article.searchTitle || article.title).split("｜");
  const detail = rest.join("｜");
  const match = detail.match(/(20\d{2})年(\d{1,2})月(\d{1,2})日/);
  const day = match ? `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}` : "";
  return { article, name, detail, day };
}

function newsHubItem({ article, name, detail }) {
  const facilities = (article.facilityIds || []).slice(0, 3).map(newsFacilityById).filter(Boolean);
  return `<li><strong><a href="/news/${escapeAttr(article.slug)}/">${escapeHtml(name)}</a></strong>${detail ? `<br>${escapeHtml(detail)}` : ""}<br><span>${[article.prefecture, `${formatJaDate(article.publishedAt)}掲載`].filter(Boolean).map(escapeHtml).join("・")}</span>${facilities.length === 1 ? ` <a href="/facility/${encodeURIComponent(facilities[0].id)}/">施設の料金・設備</a>` : ""}</li>`;
}

function newsHubPage({ route, name, title, description, h1, lead, note, groups, eyebrow }) {
  const url = `${APP_URL}${route}`;
  const all = groups.flatMap((group) => group.items);
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([["サ印帳", `${APP_URL}/`], ["サウニュ〜（サウナニュース）", `${APP_URL}/news/`], [name, url]]),
      { "@type": "ItemList", "@id": `${url}#list`, name: h1, numberOfItems: all.length, itemListElement: all.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, url: `${APP_URL}/news/${item.article.slug}/` })) },
    ],
  }, null, 2);
  const html = wrapSsr(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › <a href="/news/">サウニュ〜（サウナニュース）</a> › ${escapeHtml(name)}</nav>
    <p class="eyebrow">${eyebrow}</p>
    <h1>${escapeHtml(h1)}</h1>
    <p>${lead}</p>
    <p>${note}</p>
    ${groups.map((group) => `<h2>${escapeHtml(group.label)}（${group.items.length}件）</h2><ul class="ssr-list area-list">${group.items.map(newsHubItem).join("")}</ul>`).join("")}
    <h2>地域からサウナを探す</h2>
    <p><a href="/pref/">都道府県の一覧</a>　<a href="/news/">サウナニュースの一覧</a>　<a href="/guide/">サウナの入り方・持ち物・マナー</a></p>
  `, { jsonLd });
  return { route, name, title, description, html };
}

function openingHub() {
  const today = jstToday();
  const parts = PUBLISHED_NEWS.filter((article) => ["opening", "renewal", "closure"].includes(article.category)).map(newsHubParts);
  // 同じ施設の続報は、日付の分かる新しい記事だけを残す
  const seen = new Set();
  const list = parts.sort((a, b) => Number(Boolean(b.day)) - Number(Boolean(a.day)) || b.article.publishedAt.localeCompare(a.article.publishedAt)).filter((item) => {
    const key = (item.article.facilityIds || []).length === 1 ? `${item.article.facilityIds[0]}|${item.article.category === "closure"}` : item.article.slug;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const newest = (a, b) => (b.day || b.article.publishedAt).localeCompare(a.day || a.article.publishedAt);
  const upcoming = list.filter((item) => item.day >= today && item.article.category !== "closure").sort((a, b) => a.day.localeCompare(b.day));
  // 日付は未発表で、時期（◯月・春など）だけ分かるもの
  const SEASON_END = { 春: 5, 夏: 8, 秋: 11, 冬: 12 };
  const planned = list.map((item) => {
    if (item.day || item.article.category === "closure") return null;
    const match = item.detail.match(/(20\d{2})年(?:(\d{1,2})月|([春夏秋冬]))/);
    if (!match) return null;
    const month = String(match[2] || SEASON_END[match[3]]).padStart(2, "0");
    return `${match[1]}-${month}` >= today.slice(0, 7) ? { item, month: `${match[1]}-${month}` } : null;
  }).filter(Boolean).sort((a, b) => a.month.localeCompare(b.month)).map(({ item }) => item);
  const rest = list.filter((item) => !upcoming.includes(item) && !planned.includes(item));
  const by = (category) => rest.filter((item) => item.article.category === category).sort(newest);
  const opened = by("opening");
  const renewed = by("renewal");
  const closed = by("closure");
  const groups = [["これから開業・リニューアルする施設", upcoming], ["時期だけ発表されている施設（日付は未定）", planned], ["新しく開業した施設・開業予定の続報", opened], ["リニューアルした施設", renewed], ["閉店・営業を終えた施設", closed]].filter(([, items]) => items.length).map(([label, items]) => ({ label, items }));
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const next = upcoming.slice(0, 3).map((item) => `${escapeHtml(item.name.replace(/の(?:オープン|リニューアル).*$/, ""))}（${formatJaDate(item.day)}）`).join("、");
  const year = Number(today.slice(0, 4));
  return newsHubPage({
    route: "/new-saunas/", name: "新店・リニューアル一覧", eyebrow: "NEW & RENEWAL",
    title: `サウナの新店オープン・リニューアル一覧【${year}〜${year + 1}年・${total}件】閉店情報も | サ印帳`,
    description: `サウナ・銭湯・スーパー銭湯の新規オープン、リニューアル、閉店を${total}件まとめました。これから開業・再開するのは${upcoming.length + planned.length}件、開業は${opened.length}件、リニューアルは${renewed.length}件、閉店は${closed.length}件です。${upcoming.length ? `次は${upcoming.slice(0, 2).map((item) => item.name.replace(/の(?:オープン|リニューアル).*$/, "")).join("、")}。` : ""}日付と料金は公式発表で確認しています。`,
    h1: `サウナの新店オープン・リニューアル・閉店一覧（${year}〜${year + 1}年）`,
    lead: `サウナ・銭湯・スーパー銭湯の新規オープンとリニューアル、閉店を${total}件まとめています。${next ? `次に予定されているのは、${next}です。` : ""}`,
    note: "日付と料金は、施設や運営会社の公式発表で確認したものです。予定は変わることがあるため、訪問前に各記事の公式リンクを確認してください。",
    groups,
  });
}

/** 回数券・月会員の損得（/calc/）。動く部分は sauna-calc.js */
function renderCalcSsr() {
  const fees = [500, 700, 1000, 1500, 2000, 2500, 3000], months = [3000, 5000, 8000, 10000, 15000];
  const url = `${APP_URL}/calc/`, yen = (x) => `${x.toLocaleString("ja-JP")}円`;
  const field = (name, label, value, unit, help = "") => `<label class="calc-field"><b>${label}</b><span><input name="${name}" type="number" inputmode="numeric" min="0" value="${value}">${unit}</span>${help ? `<small>${help}</small>` : ""}</label>`;
  const jsonLd = JSON.stringify({ "@context": "https://schema.org", "@type": "WebApplication", "@id": `${url}#app`, name: "サウナの回数券・月会員の計算", url, inLanguage: "ja", applicationCategory: "UtilitiesApplication", operatingSystem: "Web", isAccessibleForFree: true, dateModified: "2026-12-31", offers: { "@type": "Offer", price: 0, priceCurrency: "JPY" } });
  return wrapSsr(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › 回数券・月会員の計算</nav>
    <h1>サウナの回数券・月会員は、何回で得になる？</h1>
    <p>1回の料金と、月に行く回数を入れるだけ。「毎回払う」「回数券」「月会員」のうち、いちばん安いものが分かります。</p>
    <form class="sauna-calc" id="saunaCalc"><div class="calc-form">
      ${field("one", "1回の料金", 1500, "円")}
      ${field("times", "月に行く回数", 4, "回")}
      <p class="calc-chips">${[1, 2, 4, 8, 12].map((x) => `<button type="button" data-times="${x}">月${x}回</button>`).join("")}</p>
      ${field("book", "回数券の値段", 13500, "円", "無ければ空のままにする")}
      ${field("sheets", "回数券の枚数", 10, "枚")}
      ${field("month", "月会員の料金", 8000, "円", "無ければ空のままにする")}
    </div><div class="calc-out" data-out aria-live="polite"><p>計算しています</p></div></form>
    <h2>月会員は、月に何回行けば元が取れる？</h2>
    <p>たての列が1回の料金、よこの列が月会費です。この回数から、毎回払うより安くなります。</p>
    <div class="calc-table"><table><thead><tr><th scope="col">1回の料金</th>${months.map((m) => `<th scope="col">月${yen(m)}</th>`).join("")}</tr></thead><tbody>${fees.map((f) => `<tr><th scope="row">${yen(f)}</th>${months.map((m) => `<td>${Math.floor(m / f) + 1}回</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    <h2>買う前に確かめること</h2>
    <ul class="ssr-list"><li><strong>有効期限</strong><br>期限が決まっている回数券は、過ぎると使えません。枚数と、行くペースが合うかを見ます。</li><li><strong>使えない日</strong><br>土日・祝日・年末年始は、追加料金がかかったり、使えなかったりすることがあります。</li><li><strong>別にかかるお金</strong><br>タオル・館内着・深夜料金が、回数券に入っているかを見ます。</li><li><strong>値上げの前後</strong><br>値上げの前に買った回数券が、差額なしで使えるかは施設によって違います。</li></ul>
    <h2>つぎに見るもの</h2>
    <ul class="ssr-list"><li><a href="/">近くのサウナを探す</a></li><li><a href="/sento-ryokin/">銭湯の入浴料金 47都道府県一覧</a></li><li><a href="/new-saunas/">新店・リニューアル・閉店の一覧</a></li><li><a href="/guide/">サウナの入り方・持ち物・マナー</a></li></ul>
    ${sharePanel("サウナの回数券・月会員は、何回で得になる？", url)}
    <script src="/sauna-calc.js" defer></script>
  `, { jsonLd });
}

/** 銭湯の入浴料金 47都道府県（/sento-ryokin/）。数字は sento-fees.js だけを直す */
function prefOfFee(fee) { return PREFECTURES.find((pref) => pref.name.replace(/[都府県]$/, "") === fee.name || pref.name === fee.name); }
function sentoStats() {
  const year = jstToday().slice(0, 4);
  const sorted = [...SENTO_FEES].sort((a, b) => b.adult - a.adult);
  const latest = [...new Set(SENTO_FEES.map((fee) => fee.since))].sort().at(-1);
  return { year, top: sorted.filter((fee) => fee.adult === sorted[0].adult), low: sorted.at(-1), latest: SENTO_FEES.filter((fee) => fee.since === latest), latestDay: latest, raised: SENTO_FEES.filter((fee) => fee.since >= "2026-01-01") };
}
function renderSentoSsr() {
  const url = `${APP_URL}/sento-ryokin/`, s = sentoStats();
  const full = (fee) => prefOfFee(fee)?.name || fee.name;
  const ym = (day) => `${Number(day.slice(0, 4))}年${Number(day.slice(5, 7))}月`;
  const step = (x) => (x >= 570 ? 5 : x >= 530 ? 4 : x >= 500 ? 3 : x >= 450 ? 2 : 1);
  const names = (list) => list.map(full).join("・");
  const areas = [...new Set(SENTO_FEES.map((fee) => fee.area))];
  const waves = [...new Set(s.raised.map((fee) => fee.since.slice(0, 7)))].sort().reverse();
  const option = (max, pick, unit = "人") => Array.from({ length: max + 1 }, (_, i) => `<option value="${i}"${i === pick ? " selected" : ""}>${i}${unit}</option>`).join("");
  const jsonLd = JSON.stringify({ "@context": "https://schema.org", "@graph": [
    { "@type": "Dataset", "@id": `${url}#data`, name: `銭湯の入浴料金（統制額）47都道府県一覧 ${s.year}年`, description: "一般公衆浴場（銭湯）の入浴料金の上限を、都道府県別に大人・中人・小人と施行日でまとめた表です。", url, inLanguage: "ja", isAccessibleForFree: true, dateModified: SENTO_CHECKED, creator: { "@type": "Organization", name: "サ印帳", url: APP_URL }, isBasedOn: "https://www.zenyoku.1010.or.jp/fee/", variableMeasured: ["大人の入浴料金", "中人の入浴料金", "小人の入浴料金", "施行日"] },
  ] }, null, 2);
  return wrapSsr(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › 銭湯の入浴料金</nav>
    <h1>銭湯の入浴料金 47都道府県一覧（${ym(s.latestDay)}から）</h1>
    <p>銭湯の大人料金がいちばん高いのは${names(s.top)}の${s.top[0].adult}円、いちばん安いのは${full(s.low)}の${s.low.adult}円です。${formatJaDate(s.latestDay)}に、${names(s.latest)}で上がりました。</p>
    <p>銭湯の料金は、都道府県の知事が決めた上限の範囲で、店が決めます。スーパー銭湯や日帰り温泉は、この上限の対象ではありません。</p>
    <h2>色で見る、銭湯の大人料金</h2>
    <p>県を押すと、下の計算にその県の料金が入ります。</p>
    <div class="sento-map" role="list" aria-label="都道府県ごとの大人の料金">${SENTO_FEES.map((fee) => `<a role="listitem" href="#sentoCalc" data-sento="${fee.name}" class="sento-t sento-c${step(fee.adult)}" style="grid-column:${fee.x + 1};grid-row:${fee.y + 1}" aria-label="${full(fee)} 大人${fee.adult}円">${fee.name.length > 2 ? `<b class="sento-w">${fee.name}</b><b class="sento-n" aria-hidden="true">${fee.name.slice(0, 2)}</b>` : `<b>${fee.name}</b>`}<span>${fee.adult}</span></a>`).join("")}</div>
    <p class="sento-key"><span class="sento-c1">449円まで</span><span class="sento-c2">450〜499円</span><span class="sento-c3">500〜529円</span><span class="sento-c4">530〜569円</span><span class="sento-c5">570円から</span></p>
    <h2>家族で入ると、いくら？</h2>
    <form class="sauna-calc" id="sentoCalc"><div class="calc-form">
      <label class="calc-field"><b>都道府県</b><select name="pref">${SENTO_FEES.map((fee) => `<option value="${fee.name}"${fee.name === "東京" ? " selected" : ""}>${full(fee)}</option>`).join("")}</select></label>
      <div class="sento-people"><label class="calc-field"><b>大人<small>12歳から</small></b><select name="adult">${option(6, 2)}</select></label>
      <label class="calc-field"><b>中人<small>6〜11歳</small></b><select name="child">${option(5, 1)}</select></label>
      <label class="calc-field"><b>小人<small>5歳まで</small></b><select name="infant">${option(5, 0)}</select></label></div>
      <label class="calc-field"><b>月に行く回数</b><select name="times">${[1, 2, 4, 8, 12, 20, 30].map((x) => `<option value="${x}"${x === 4 ? " selected" : ""}>${x}回</option>`).join("")}</select></label>
    </div><div class="calc-out" data-out aria-live="polite"><p>計算しています</p></div></form>
    <script type="application/json" id="sentoFees">${JSON.stringify(Object.fromEntries(SENTO_FEES.map((fee) => [fee.name, [fee.adult, fee.child, fee.infant, fee.before, ym(fee.since)]])))}</script>
    <h2>47都道府県の入浴料金の表</h2>
    <p>大人は12歳以上、中人は6歳から11歳、小人は6歳未満です。「前」は、1つ前の大人の料金です。単位は円です。</p>
    ${areas.map((area) => `<h3>${area}</h3><div class="calc-table sento-table"><table><thead><tr><th scope="col">県名</th><th scope="col">大人</th><th scope="col">中人</th><th scope="col">小人</th><th scope="col">前</th><th scope="col">いつから</th></tr></thead><tbody>${SENTO_FEES.filter((fee) => fee.area === area).map((fee) => `<tr id="${prefOfFee(fee)?.slug}"><th scope="row"><a href="/pref/${prefOfFee(fee)?.slug}/">${fee.name}</a></th><td><strong>${fee.adult}</strong></td><td>${fee.child}</td><td>${fee.infant}</td><td>${fee.before || "—"}</td><td>${fee.since.slice(0, 4)}/${Number(fee.since.slice(5, 7))}</td></tr>`).join("")}</tbody></table></div>`).join("")}
    <h2>2026年から上がったのは${s.raised.length}都道府県</h2>
    <p>上がり幅がいちばん大きいのは、${(() => { const max = Math.max(...s.raised.map((fee) => fee.adult - fee.before)); return `${names(s.raised.filter((fee) => fee.adult - fee.before === max))}の${max}円`; })()}です。</p>
    <div class="sento-waves">${waves.map((wave) => `<section><h3>${ym(wave)}</h3><ul>${s.raised.filter((fee) => fee.since.startsWith(wave)).sort((a, b) => (b.adult - b.before) - (a.adult - a.before)).map((fee) => `<li><span>${fee.name}</span><i style="width:${Math.round(((fee.adult - fee.before) / 130) * 100)}%"></i><b>+${fee.adult - fee.before}円</b><small>${fee.before}円→${fee.adult}円</small></li>`).join("")}</ul></section>`).join("")}</div>
    ${SENTO_NEXT.length ? `<h2>次に上がりそうな県</h2><ul class="ssr-list">${SENTO_NEXT.map((next) => `<li><strong>${next.name}県：大人${next.adult}円の案</strong><br>${next.text}<br><a href="${next.url}" target="_blank" rel="noopener noreferrer">神奈川県の審議結果を見る</a></li>`).join("")}</ul>` : ""}
    <h2>よくある疑問</h2>
    <ul class="ssr-list">
      <li><strong>銭湯の料金は、どこでも同じ？</strong><br>同じ県の中では、上限と同じ額にしている銭湯が多く見られます。上限より安くするのは自由なので、店によって違うこともあります。</li>
      <li><strong>サウナの料金は入っている？</strong><br>入っていません。表は入浴だけの料金です。サウナの料金は銭湯ごとに決めるので、店の料金表で確かめてください。</li>
      <li><strong>中学生は大人？</strong><br>12歳以上は大人の料金です。組合や店が中学生の割引をしている地域もあります。</li>
      <li><strong>${full(s.low)}が安いのは、なぜ？</strong><br>${ym(s.low.since)}から上限が変わっていないためです。ただし、2025年3月の時点で県内の銭湯（一般公衆浴場）は${s.low.baths}軒でした。</li>
      <li><strong>前に買った回数券は使える？</strong><br>差額がいるかどうかは、組合や店で違います。買った銭湯で確かめてください。</li>
    </ul>
    <h2>つぎに見るもの</h2>
    <ul class="ssr-list"><li><a href="/news/sento-price-2027-kyoto-niigata-gunma/">2027年1月1日の値上げ：京都・新潟・群馬のくわしい内容</a></li><li><a href="/calc/">回数券・月会員は、何回で得になる？</a></li><li><a href="/pref/">都道府県からサウナを探す</a></li><li><a href="/new-saunas/">新店・リニューアル・閉店の一覧</a></li></ul>
    <h2>数字の出典</h2>
    <ul class="ssr-list"><li><a href="https://www.zenyoku.1010.or.jp/fee/" target="_blank" rel="noopener noreferrer">全国公衆浴場業生活衛生同業組合連合会「入浴料金」</a>（42都道府県の料金と施行日）</li><li><a href="https://www.pref.kochi.lg.jp/doc/2026091800136/file_contents/file_20269244142858_3.pdf" target="_blank" rel="noopener noreferrer">高知県「一般公衆浴場入浴料金統制額（全国一覧）」2026年8月1日時点</a>（秋田・山形・茨城・島根・佐賀と、前の料金）</li><li><a href="https://www.pref.chiba.lg.jp/eishi/press/2025/documents/r80101zenkokuryoukin.pdf" target="_blank" rel="noopener noreferrer">千葉県「全国公衆浴場料金」2026年1月1日現在</a>（銭湯の数）</li></ul>
    <p>${formatJaDate(SENTO_CHECKED)}に照合しました。</p>
    ${sharePanel(`銭湯の入浴料金 47都道府県一覧（${s.year}年）`, url)}
    <script src="/sento-calc.js" defer></script>
  `, { jsonLd });
}

function newYearHub() {
  const pattern = /年末年始|元日|大晦日|大みそか|正月|初湯|年越し|年始|新春/;
  const items = PUBLISHED_NEWS.filter((article) => article.publishedAt >= "2026-11-15" && pattern.test(`${article.searchTitle || ""}${article.title}`)).map(newsHubParts);
  const newest = (a, b) => b.article.publishedAt.localeCompare(a.article.publishedAt);
  const areas = items.filter((item) => /newyear-hours/.test(item.article.slug)).sort(newest);
  const single = items.filter((item) => !areas.includes(item)).sort(newest);
  if (areas.length < 3) return null;
  const places = [...new Set(areas.map((item) => item.article.prefecture).filter(Boolean))];
  return newsHubPage({
    route: "/nenmatsu-nenshi/", name: "年末年始の営業時間", eyebrow: "NEW YEAR 2027",
    title: "サウナ・銭湯の年末年始営業時間 2026-2027｜大晦日・元日の地域別まとめ | サ印帳",
    description: `サウナ・スーパー銭湯・銭湯の年末年始（2026年12月31日〜2027年1月3日）の営業時間を、地域別${areas.length}本と施設別${single.length}本の記事にまとめました。${places.slice(0, 7).join("・")}などで、大晦日の夜や元日の朝に入れる施設、特別料金、休みの日を、施設の公式の告知で確認できます。`,
    h1: "サウナ・スーパー銭湯・銭湯の年末年始の営業時間（2026-2027年）",
    lead: `大晦日と元日に営業するサウナ・スーパー銭湯・銭湯を、地域別の早見表${areas.length}本と、施設別の記事${single.length}本から探せます。営業時間・特別料金・休みの日は、施設の公式の告知で確かめたものだけを載せています。`,
    note: "年末年始は、最終受付が早まる、特別料金になる、入場を制限するなど、ふだんと違うことがあります。出かける前に、各記事にある公式の告知を確認してください。",
    groups: [{ label: "地域別の営業時間", items: areas }, { label: "施設別の年末年始", items: single }].filter((group) => group.items.length),
  });
}

// 条件から探すページ（/find/）への入口。その県にある条件だけを出す
function findLinksHtml(pref) {
  const rows = FIND.byPref.get(pref.name) || [];
  return rows.length ? `<h2>${escapeHtml(pref.name)}のサウナを条件から探す</h2>${FIND.chips(rows.map((row) => [row.route, row.find.short || row.find.label, row.count]))}<p><a href="/find/">全国のサウナを条件から探す</a></p>` : "";
}

function renderAreaSsr(area) {
  const { city, pref, facilities, route } = area;
  const { checked, counts, wards } = areaMeta(area);
  const link = (facility) => `<a href="/facility/${encodeURIComponent(facility.id)}/">${escapeHtml(facility.name)}</a>`;
  const groups = new Map();
  for (const facility of facilities) {
    const key = cityKeyForPref(facility);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(facility);
  }
  const STATUS = { suspended: "臨時休業", planned: "開業予定", verify: "営業状況は要確認", restricted: "一般利用不可" };
  const latest = facilities.flatMap((facility) => (getFacilityEvidence(facility)?.facts || []).map((row) => String(row.checkedAt || "").slice(0, 10))).filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)).sort().at(-1);
  // 料金・営業時間を確認できた施設を先に並べる
  const lists = [...groups].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "ja")).map(([key, group]) => `
    <h2>${escapeHtml(groups.size > 1 && key === city ? `${city}（区は未登録）` : areaNameOf(key) === city && !key.endsWith("区") ? city : key)}のサウナ（${group.length}件）</h2>
    <ul class="ssr-list area-list">${[...group].sort((a, b) => areaFacts(b).length - areaFacts(a).length).map((facility) => {
      const facts = areaFacts(facility);
      const address = getAddress(facility);
      return `<li><strong>${link(facility)}</strong>${facility.status && STATUS[facility.status] ? ` <span>${STATUS[facility.status]}</span>` : ""}${facts.map(([label, value]) => `<br>${label}：${escapeHtml(value)}`).join("")}${address ? `<br><span>${escapeHtml(address)}</span>` : ""}</li>`;
    }).join("")}</ul>`).join("");
  const features = AREA_FEATURES.map(([key, label]) => [label, facilities.filter((facility) => !facility.status && (facility.features || []).includes(key))]).filter(([, list]) => list.length >= 3)
    .map(([label, list]) => `<li><strong>${label}（${list.length}件）</strong><br>${list.slice(0, 12).map(link).join("、")}${list.length > 12 ? " ほか" : ""}</li>`).join("");
  const news = [...new Map(facilities.flatMap((facility) => NEWS_BY_FACILITY.get(facility.id) || []).map((article) => [article.slug, article])).values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 6);
  const neighbors = AREA_PAGES.filter((other) => other.pref === pref && other !== area).slice(0, 12);
  const url = `${APP_URL}${route}`;
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([["サ印帳", `${APP_URL}/`], [`${pref.name}のサウナ`, `${APP_URL}/pref/${pref.slug}/`], [`${city}のサウナ`, url]]),
      { "@type": "ItemList", "@id": `${url}#list`, name: `${city}のサウナ`, numberOfItems: facilities.length, itemListElement: [...groups].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "ja")).flatMap(([, group]) => [...group].sort((a, b) => areaFacts(b).length - areaFacts(a).length)).map((facility, index) => ({ "@type": "ListItem", position: index + 1, name: facility.name, url: `${APP_URL}/facility/${encodeURIComponent(facility.id)}/` })) },
    ],
  }, null, 2);
  return wrapSsr(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › <a href="/pref/${pref.slug}/">${escapeHtml(pref.name)}のサウナ</a> › ${escapeHtml(city)}のサウナ</nav>
    <p class="eyebrow">AREA</p>
    <h1>${escapeHtml(city)}のサウナ${facilities.length}件の料金・営業時間</h1>
    <p>${escapeHtml(pref.name)}${escapeHtml(city)}で掲載しているサウナは${facilities.length}件です。${checked ? `うち${checked}件は、料金・営業時間・定休日のいずれかを公式情報で確認しています${latest ? `（最新の確認日は${latest}）` : ""}。` : ""}${wards.length ? `区ごとでは${wards.map(([key, count]) => `${escapeHtml(key.slice(city.length))}（${count}件）`).join("、")}の順に多くなっています。` : ""}</p>
    <p>料金と営業時間は変わることがあります。訪問前に、各施設のページにある公式サイトのリンクで確認してください。</p>
    ${groupInsightHtml(city, facilities.filter(isIndexableFacility), insightContext(), getVerifiedFeatures)}
    ${findLinksHtml(pref)}
    ${features ? `<h2>特徴から選ぶ</h2><ul class="ssr-list">${features}</ul><p><small>特徴は登録を確認できた施設だけを数えています。記載がない施設に設備が無いという意味ではありません。</small></p>` : ""}
    ${lists}
    ${news.length ? `<h2>${escapeHtml(city)}のサウナのニュース</h2><ul class="ssr-list">${news.map((article) => `<li><a href="/news/${escapeAttr(article.slug)}/">${escapeHtml(article.title)}</a> <span>${article.publishedAt}</span></li>`).join("")}</ul>` : ""}
    <h2>${escapeHtml(pref.name)}のほかの地域</h2>
    <ul class="ssr-list">${neighbors.map((other) => `<li><a href="${other.route}">${escapeHtml(other.city)}のサウナ</a> <span>${other.facilities.length}件</span></li>`).join("")}<li><a href="/pref/${pref.slug}/">${escapeHtml(pref.name)}のサウナをすべて見る</a></li></ul>
    ${sharePanel(`${city}のサウナの料金・営業時間`, `${APP_URL}${route}`)}
    <p><a href="/guide/">サウナの入り方・持ち物・マナーを確認する</a></p>
  `, { jsonLd });
}

function formatMonthDaySsr(dateText) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateText || ""));
  return match ? `${Number(match[2])}/${Number(match[3])}` : "";
}

// 施設FAQは公式照合済みfactの範囲だけで組み立てる（憶測の質問・回答は作らない）。
// カテゴリごとに最初に一致したfactを1件だけ採用し、2件以上そろった場合のみ出す。
// FACILITY_FAQ_CATEGORIES はページ生成より前に初期化が要るため、ファイル冒頭側で宣言する。
// 質問は見出しのまま、答えを畳んで並べる（スマホで長くしない。畳んでいても HTML には全文がある）
function foldedFaq(items) {
  return items.map((item) => `<details class="keep-q"><summary><h3>${escapeHtml(item.q)}</h3></summary>
    <p>${escapeHtml(item.a)}</p></details>`).join("\n    ");
}
function clampText(value) { return String(value || "").replace(/[。\s]/g, ""); }
function facilityFaqItems(facility, evidence, address) {
  const name = String(facility.name || "").trim();
  const facts = evidence?.facts || [];
  const items = [];
  if (address) items.push({ q: `${name}の住所は？`, a: address });
  for (const [category, labels] of FACILITY_FAQ_CATEGORIES) {
    const fact = labels
      ? facts.find((row) => labels.includes(row.label))
      : facts.find((row) => row.label.startsWith(category));
    if (fact?.value) items.push({ q: `${name}の${fact.label}は？`, a: fact.value });
  }
  // タトゥーは、いちばん多い尋ね方で質問を立て、はい・いいえから答える（公式の書き方が読み取れた施設だけ）
  const rule = items.length ? tattooRule(facts) : null;
  if (rule) {
    const head = { ok: "はい、入れると案内しています。", cond: "条件つきで入れます。", ng: "いいえ、利用を断っています。" }[rule.kind];
    const same = items.findIndex((item) => item.a === rule.fact.value && /利用条件は？$/.test(item.q) && clampText(item.a) === clampText(rule.text));
    const entry = { q: `${name}はタトゥー・刺青があっても入れる？`, a: `${head}施設の案内：「${rule.text}」` };
    if (same >= 0) items.splice(same, 1, entry); else items.splice(Math.min(4, items.length), 0, entry);
  }
  return items.length >= 2 ? items.slice(0, 7) : [];
}

var INSIGHT_CTX; // ページ生成が先に走るので var（let だと初期化前になる）
function insightContext() {
  if (!INSIGHT_CTX) INSIGHT_CTX = { evidence: getFacilityEvidence, prices: buildPriceIndex(CANONICAL_FACILITIES, getFacilityEvidence) };
  return INSIGHT_CTX;
}
function nearestFacilities(facility, count) {
  const lat = Number(facility.lat), lng = Number(facility.lng);
  const open = (item) => item.id !== facility.id && !item.status && !isFitnessFacility(item) && isGym(item) === isGym(facility);
  if (!(lat >= 20 && lat <= 46 && lng >= 122 && lng <= 154)) {
    // 座標が無い施設は、同じ市区町村の施設（料金・時間を確認できたものが先）とくらべる
    const known = (item) => (getFacilityEvidence(item)?.facts || []).filter((row) => /料金|営業時間/.test(row.label)).length;
    return (CITY_PEERS.get(`${facility.prefecture}|${cityKeyForPeers(facility)}`) || []).filter(open)
      .map((item) => ({ facility: item, km: null, n: known(item) })).sort((a, b) => b.n - a.n).slice(0, count);
  }
  // 近い順の15件から、料金か時間を確認できた施設を先に選び、近い順に並べ直す（未確認ばかりの表にしない）
  const near = (COORD_FACILITIES_BY_PREF.get(facility.prefecture) || [])
    .filter((entry) => open(entry.facility))
    .map((entry) => ({ facility: entry.facility, km: haversineDistanceKm(lat, lng, entry.lat, entry.lng) }))
    .sort((a, b) => a.km - b.km).slice(0, 15).filter((entry) => entry.km <= 40);
  const known = (entry) => { const info = insightOf(entry.facility, getFacilityEvidence(entry.facility), insightContext()); return Number(info.price !== null) + Number(Boolean(info.hours)); };
  return near.map((entry) => ({ ...entry, n: known(entry) })).sort((a, b) => b.n - a.n || a.km - b.km).slice(0, count).sort((a, b) => a.km - b.km);
}
function renderFacilitySsr(facility) {
  const evidence = getFacilityEvidence(facility);
  const insight = insightOf(facility, evidence, insightContext());
  const insightBlock = insightHtml(facility, insight, insightContext(), nearestFacilities(facility, 4), getVerifiedFeatures(facility));
  const tags = displayTags(facility);
  const address = getAddress(facility);
  const area = [facility.prefecture, facility.city].filter(Boolean).join(" / ");
  const prefSlug = PREF_SLUG.get(facility.prefecture) || "";
  const facilityUrl = `${APP_URL}/facility/${encodeURIComponent(facility.id)}/`;
  const source = facility.sourceUrl ? `<a href="${escapeAttr(facility.sourceUrl)}" rel="nofollow noreferrer">${escapeHtml(facility.source || "参照")}</a>` : escapeHtml(facility.source || "参照元確認中");
  const official = facility.officialUrl ? `<a href="${escapeAttr(facility.officialUrl)}" rel="nofollow noreferrer">施設公式ページ</a>` : "";
  const note = displayNote(facility);
  const quality = getFacilityQuality(facility);
  const factCount = (evidence?.facts || []).length;
  const latestChecked = [...new Set((evidence?.facts || []).map(row => row.checkedAt).filter(Boolean))].sort().at(-1) || "";
  const missingFields = evidence ? getMissingEvidenceFields(facility) : [];
  const mapQuery = [facility.name, address || facility.city, facility.prefecture].filter(Boolean).join(" ");
  const mapUrl = (address || facility.city) ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}` : "";
  const breadcrumb = prefSlug
    ? `<nav aria-label="パンくず"><a href="/">サ印帳</a> › <a href="/pref/${prefSlug}/">${escapeHtml(facility.prefecture)}のサウナ</a> › ${escapeHtml(facility.name)}</nav>`
    : `<nav aria-label="パンくず"><a href="/">サ印帳</a> › ${escapeHtml(facility.name)}</nav>`;
  const graph = [
    breadcrumbJsonLd(prefSlug
      ? [
          ["サ印帳", `${APP_URL}/`],
          [`${facility.prefecture}のサウナ`, `${APP_URL}/pref/${prefSlug}/`],
          [facility.name, facilityUrl],
        ]
      : [
          ["サ印帳", `${APP_URL}/`],
          [facility.name, facilityUrl],
        ]),
  ];
  const baseFaq = isIndexableFacility(facility) ? facilityFaqItems(facility, evidence, address) : [];
  const faqItems = baseFaq.length ? [...baseFaq, ...insight.faq.map(([q, a]) => ({ q, a }))] : [];
  if (isIndexableFacility(facility)) graph.push(localBusinessJsonLd(facility));
  if (faqItems.length) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${facilityUrl}#faq`,
      mainEntity: faqItems.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    });
  }
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": graph,
  }, null, 2);
  return wrapSsr(`
    ${breadcrumb}
    <p class="eyebrow">SAUNA DETAIL</p>
    <h1>${escapeHtml(facility.name)}</h1>
    <p>${escapeHtml(area)}</p>
    ${latestChecked ? `<p class="facility-checked-seal">最終確認 ${latestChecked}</p>` : ""}
    <dl>
      <div><dt>住所</dt><dd>${escapeHtml(address || "住所確認中")}</dd></div>
      ${tags.length ? `<div><dt>確認済み設備</dt><dd>${escapeHtml(tags.join(" / "))}</dd></div>` : ""}
      ${(evidence?.facts || []).map(row => `<div><dt>${escapeHtml(row.label)}</dt><dd>${escapeHtml(row.value)} <a href="${escapeAttr(row.sourceUrl)}" rel="noreferrer">公式出典</a>${row.checkedAt ? `<span class="fact-badge">照合済 ${formatMonthDaySsr(row.checkedAt)}</span>` : ""}（確認日 ${row.checkedAt}／${evidence.method === "official-labeled-fields" ? "公式掲載値" : "公式照合"}）</dd></div>`).join("")}
      ${saunachelinAwardRow(facility)}
      ${evidence?.facts.some(row => row.label === "施設営業時間") ? "<div><dt>時間の掲載範囲</dt><dd>施設営業時間と浴場・サウナの利用時間は異なる場合があります。</dd></div>" : ""}
      ${isFitnessFacility(facility) ? '<div><dt>施設区分</dt><dd>ジム・フィットネス併設。通常のサウナ検索の対象外です。記録・参照用のページは保持しています。</dd></div>' : ""}
      ${facility.source === "Airbnb" ? '<div><dt>施設の種類</dt><dd>宿泊施設（サウナ付き宿）</dd></div>' : ""}
      ${facility.access ? `<div><dt>アクセス（参照元掲載）</dt><dd>${escapeHtml(facility.access)}</dd></div>` : ""}
      <div><dt>参照</dt><dd>${source}</dd></div>
      ${official ? `<div><dt>公式</dt><dd>${official}</dd></div>` : ""}
      ${mapUrl ? `<div><dt>地図</dt><dd><a href="${escapeAttr(mapUrl)}" rel="noopener">地図で場所を確認（Google Maps）</a></dd></div>` : ""}
      ${mapUrl ? `<div><dt>写真</dt><dd><a href="${escapeAttr(mapUrl)}" rel="noopener">外観・内装の写真を見る（Google Maps）</a></dd></div>` : ""}
      ${note ? `<div><dt>旧掲載の紹介（未再照合）</dt><dd>${escapeHtml(note)}</dd></div>` : ""}
      <div><dt>掲載の確認状況</dt><dd>住所：${address ? "掲載あり" : facility.city ? "市区町村まで掲載" : "未確認"} ／ 公式ページ：${facility.officialUrl ? "あり" : "なし"} ／ 料金・営業時間など：${factCount ? `公式照合済み（${factCount}項目）` : "未確認"}</dd></div>
      ${missingFields.length ? `<div><dt>公式照合で未確認の項目</dt><dd><span class="fact-badge is-unverified">未確認</span> ${escapeHtml(missingFields.join("・"))}（未確認は「設備なし」を意味しません）</dd></div>` : ""}
      ${renderProvenanceRows(facility, evidence)}
    </dl>
    ${latestChecked ? `<p class="facility-checked-note">掲載項目の最終確認日は ${latestChecked} です。各項目の確認日は、それぞれの項目に表示しています。</p>` : ""}
    ${mapUrl ? `<div class="se-route"><a class="r1" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapQuery)}" rel="noreferrer"><span class="ic" aria-hidden="true">経</span><span><b>経路</b><small>地図アプリで開く</small></span><span class="go" aria-hidden="true">›</span></a>${facility.officialUrl ? `<a class="wide" href="${escapeAttr(facility.officialUrl)}" rel="noreferrer"><span class="ic" aria-hidden="true">公</span><span><b>公式サイト</b><small>営業時間を確認</small></span><span class="go" aria-hidden="true">›</span></a>` : ""}</div>
    <section class="facility-map" aria-label="地図">
      <h2 class="facility-h3">地図<span class="facility-h3-label" aria-hidden="true">MAP</span><a class="facility-h3-more" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapQuery)}" rel="noreferrer">経路 ›</a></h2>
      <div class="facility-map-box"><iframe title="${escapeAttr(facility.name)}の地図" src="https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&z=15&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></div>
    </section>` : ""}
    ${insightBlock}
    <p>${escapeHtml(quality.description)}</p>
    <section id="ssrKeep">
    ${faqItems.length ? `<h2>${escapeHtml(facility.name)}のよくある質問</h2>
    ${foldedFaq(faqItems)}
    <p>回答は施設の公式情報を確認した内容です。確認日は各項目の表示をご覧ください。最新の営業状況は公式ページでご確認ください。</p>` : ""}
    <p><a href="/contact/">情報修正を知らせる</a></p>
    ${renderFacilityRelatedArticles(facility)}
    ${renderFacilityRelations(facility)}
    ${renderSameshiBlock(facility)}
    ${areaPageOf(facility) ? `<p><a href="${areaPageOf(facility).route}">${escapeHtml(areaPageOf(facility).city)}のサウナ一覧で料金・営業時間を見比べる</a></p>` : ""}
    ${prefSlug ? `<p><a href="/pref/${prefSlug}/">${escapeHtml(facility.prefecture)}のサウナ一覧へ戻る</a></p>` : ""}
    </section>
  `, { jsonLd });
}

// ランキングの静的説明。称号マイルストーンは functions/api/ranking.js の
// TITLE_MILESTONES と一致させること（固定データなので静的掲載してよい）。
// 現在の順位・参加者数などの動的データはここに書かない。
function renderRankingSsr() {
  const milestones = [
    [0, "湯けむり準備中"], [1, "はじめの一湯"], [5, "新米サウナー"], [20, "初級サウナー"],
    [50, "中級サウナー"], [100, "上級サウナー"], [250, "玄人サウナー"], [400, "プロサウナー"],
    [600, "名人サウナー"], [800, "達人サウナー"], [1000, "永世サウナー"], [2000, "神人サウナー"],
  ];
  const faqs = [
    ["ランキングに参加するには登録が必要ですか？", "ニックネームとメールアドレスの登録が必要です。公開されるのはニックネーム、サ印数、称号のみで、メールアドレスは公開されません（サーバー側でハッシュ化して照合にだけ使います）。"],
    ["サ印数はどうやって増えますか？", "実際に行った施設をサ印帳で押印すると、その数（自己申告の記録）がランキングに反映されます。押印を取り消すと数も減ります。"],
    ["押印した施設の一覧も公開されますか？", "初期設定では公開されません。ランキング登録画面で「押印した施設を公開する」を自分でオンにした場合だけ、その参加者の施設一覧がランキングから見られるようになります。オフに戻すとサーバー上の一覧も消えます。"],
  ];
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([["サ印帳", APP_URL], ["サウナの訪問数ランキングと称号", `${APP_URL}/ranking/`]]),
      {
        "@type": "FAQPage",
        "@id": `${APP_URL}/ranking/#faq`,
        inLanguage: "ja-JP",
        mainEntity: faqs.map(([question, answer]) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      },
    ],
  }, null, 2);
  return wrapSsr(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › サウナの訪問数ランキングと称号</nav>
    <p class="eyebrow">RANKING</p>
    <h1>サウナの訪問数ランキングと称号</h1>
    <p>サ印帳のランキングは、行ったサウナの数（サ印数）を参加者同士で比べる参加型の仕組みです。現在の順位（上位10名）はアプリの記録画面に表示されます。このページでは、称号の仕組みと参加方法を説明します。</p>
    <h2>称号一覧（サ印数で上がります）</h2>
    <dl>${milestones.map(([count, title]) => `<div><dt>${count}湯</dt><dd>${escapeHtml(title)}</dd></div>`).join("")}</dl>
    <h2>参加方法</h2>
    <ol><li>サ印帳で施設を探し、実際に行った施設を押印する</li><li>記録画面のランキング登録でニックネームとメールアドレスを登録する</li><li>押印するたびにサ印数が同期され、称号と順位に反映される</li></ol>
    <h2>公開される情報</h2>
    <p>公開されるのはニックネーム、サ印数、称号のみです。メールアドレスは表示されません。押印した施設の一覧は、登録画面で自分で公開設定をオンにした場合だけ表示されます（初期設定は非公開）。</p>
    <h2>よくある質問</h2>
    <dl>${faqs.map(([question, answer]) => `<dt>${escapeHtml(question)}</dt><dd>${escapeHtml(answer)}</dd>`).join("")}</dl>
    <p><a href="/">全国のサウナを探して始める</a> / <a href="/sauna-stamp-rally/">サウナスタンプラリーの始め方</a></p>
  `, { jsonLd });
}

function renderGenericSsr(title, text) {
  return wrapSsr(`
    <p class="eyebrow">SAINCHO</p>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(text)}</p>
  `);
}

function jstToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());
}

// llms.txt は repo ルートのテンプレートを正本とし、件数と日付だけをビルド時の
// 実数に置き換えて生成する（手書きの静的数字が陳腐化した前回の失敗への対策）。
function renderLlmsTxt(template) {
  const [year, month, day] = jstToday().split("-").map(Number);
  return template
    .replaceAll("https://saincho-sauna-stamp-rally.pages.dev", APP_URL)
    .replaceAll("__CANONICAL_COUNT__", String(CANONICAL_FACILITIES.length))
    .replaceAll("__SEARCHABLE_COUNT__", String(SEARCHABLE_FACILITIES.length))
    .replaceAll("__INDEXABLE_COUNT__", String(INDEXABLE_FACILITIES.length))
    .replaceAll("__GUIDE_COUNT__", String(SAUNA_ARTICLES.length))
    .replaceAll("__NEWS_COUNT__", String(PUBLISHED_NEWS.length))
    .replaceAll("__NEWS_LATEST__", PUBLISHED_NEWS.slice(0, 5).map((article) => `- ${article.publishedAt} ${article.title}（${APP_URL}/news/${article.slug}/）`).join("\n"))
    .replaceAll("__GUIDE_LIST__", ARTICLE_ROUTES.map(({ article, route }) => `- ${article.title}（${APP_URL}${route}）`).join("\n"))
    .replaceAll("__PREF_LIST__", PREFECTURES.map((pref) => `- ${pref.name}のサウナ一覧（${APP_URL}/pref/${pref.slug}/）`).join("\n"))
    .replaceAll("__AS_OF__", `${year}年${month}月${day}日`);
}

// llms-full.txt はAIクローラー向けの全文版。ガイドは要点まで、ニュースは直近30本の
// 見出しとリードまでを含める。施設は件数と探し方のみ（個別ページが正本）。
function renderLlmsFullTxt() {
  const [year, month, day] = jstToday().split("-").map(Number);
  const guides = ARTICLE_ROUTES.map(({ article, route }) => [
    `### ${article.title}`,
    `${APP_URL}${route}`,
    article.lead || "",
    ...(article.points || []).map((point) => `- ${point}`),
  ].filter(Boolean).join("\n")).join("\n\n");
  const news = PUBLISHED_NEWS.slice(0, 30).map((article) => [
    `### ${article.title}`,
    `${article.publishedAt} ${APP_URL}/news/${article.slug}/`,
    article.lead || "",
  ].filter(Boolean).join("\n")).join("\n\n");
  return `# サ印帳（全文版）
${APP_URL}
最終更新: ${year}年${month}月${day}日

サ印帳は、全国のサウナを検索して、行った施設に「サ印」を押して集める無料のサ活記録Webアプリです。掲載施設は収録総数${CANONICAL_FACILITIES.length}件、うち個別ページで検索できる施設は${INDEXABLE_FACILITIES.length}件、料金・営業時間などを公式情報で照合した施設の情報も個別ページに掲載しています。施設の最新情報は各施設の公式ページが正本です。

## サウナ入門ガイド（全${SAUNA_ARTICLES.length}本）

${guides}

## サウニュ〜（直近30本）

${news}

## 都道府県から探す

${PREFECTURES.map((pref) => `- ${pref.name}のサウナ一覧（${APP_URL}/pref/${pref.slug}/）`).join("\n")}

## 主要ページ

- サ印帳トップ（${APP_URL}/）
- サウナランキング（${APP_URL}/ranking/）
- サウナ御朱印とは（${APP_URL}/sauna-goshuin/）
- サウナスタンプラリーとは（${APP_URL}/sauna-stamp-rally/）
- 運営・データ方針（${APP_URL}/about/）
- 公式X（${OFFICIAL_X_URL}）
- 公式ブログ（${OFFICIAL_BLOG_URL}）
`;
}

// ドメイン移行の引き継ぎページ2枚。アプリ本体（app.js・SW）の影響を受けないよう、
// 自己完結の最小HTMLで出す。旧ドメイン側の localStorage は新ドメインから読めないため、
// 旧ドメインで開く migrate-export が読み取って URL フラグメント（サーバーへ送られない）
// で migrate-import へ渡し、新ドメイン側の localStorage へ書き戻す。
function migratePageShell(title, heading, lead) {
  return "<!doctype html>\n<html lang=\"ja\">\n<head>\n<meta charset=\"utf-8\" />\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\n<meta name=\"robots\" content=\"noindex, nofollow\" />\n<title>" + title + " | サ印帳</title>\n<style>\nbody{font-family:sans-serif;margin:0;background:#f7f4ec;color:#22301f;}\nmain{max-width:560px;margin:0 auto;padding:32px 20px 48px;}\nh1{font-size:22px;margin:0 0 12px;}\np{line-height:1.8;font-size:15px;}\n.btn{display:block;width:100%;box-sizing:border-box;margin:12px 0;padding:15px;border:0;border-radius:10px;background:#1d4d33;color:#fff;font-size:16px;font-weight:700;text-align:center;text-decoration:none;cursor:pointer;}\n.btn.sub{background:#8a8f88;}\n.note{font-size:13px;color:#5c665a;}\n</style>\n</head>\n<body>\n<main>\n<h1>" + heading + "</h1>\n<p>" + lead + "</p>\n<p id=\"status\">記録を確認しています…</p>\n<div id=\"action\"></div>\n<p class=\"note\">引き継ぎデータは、この端末のブラウザの中だけで受け渡しされます（サーバーへは送信されません）。</p>\n</main>\n";
}

function migrateExportHtml() {
  const script = [
    "(function () {",
    "  var status = document.getElementById('status');",
    "  var action = document.getElementById('action');",
    "  function countStamps(raw) { try { var s = JSON.parse(raw || '{}'); return Object.keys(s.visited || {}).length; } catch (e) { return 0; } }",
    "  if (location.hostname === 'saincho.jp') {",
    "    status.textContent = 'このページは旧ドメインで開く必要があります。下のボタンから旧ドメインの引き継ぎページを開いてください。';",
    "    action.innerHTML = '<a class=\"btn\" href=\"https://saincho-sauna-stamp-rally.pages.dev/migrate-export/\">旧ドメインの引き継ぎページへ</a>';",
    "    return;",
    "  }",
    "  var data = {};",
    "  var found = 0;",
    "  for (var i = 0; i < localStorage.length; i++) {",
    "    var key = localStorage.key(i);",
    "    if (key && (key.indexOf('saincho-') === 0 || key.indexOf('yuincho-') === 0)) { data[key] = localStorage.getItem(key); found++; }",
    "  }",
    "  var stamps = countStamps(data['saincho-state-v1']);",
    "  var hasProfile = !!data['saincho-profile-v1'];",
    "  if (!found || (!stamps && !hasProfile)) {",
    "    status.textContent = 'このブラウザ・アプリの中に、旧ドメインの記録は見つかりませんでした。サ印帳を旧ドメインで使っていた端末・ブラウザ・アプリで、このページを開いてください。';",
    "    action.innerHTML = '<a class=\"btn sub\" href=\"https://saincho.jp/\">サ印帳トップへ</a>';",
    "    return;",
    "  }",
    "  var payload = JSON.stringify({ v: 1, data: data });",
    "  var bytes = new TextEncoder().encode(payload);",
    "  var bin = '';",
    "  bytes.forEach(function (b) { bin += String.fromCharCode(b); });",
    "  var encoded = btoa(bin).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');",
    "  status.textContent = '旧ドメインの記録が見つかりました（サ印 ' + stamps + '件' + (hasProfile ? '・ランキング登録あり' : '') + '）。下のボタンで、新しいドメイン（saincho.jp）へ引き継げます。';",
    "  if (encoded.length > 60000) {",
    "    action.innerHTML = '<p>記録の量が多いため、この方法では引き継げません。お問い合わせページからご連絡ください。</p><a class=\"btn sub\" href=\"https://saincho.jp/contact/\">お問い合わせへ</a>';",
    "    return;",
    "  }",
    "  action.innerHTML = '<a class=\"btn\" href=\"https://saincho.jp/migrate-import/#d=' + encoded + '\">saincho.jp へ記録を引き継ぐ</a>';",
    "})();",
  ].join("\n");
  return migratePageShell("記録の引き継ぎ（旧ドメイン）", "サ印帳の記録の引き継ぎ", "2026年12月22日に、サ印帳のドメインが saincho.jp へ変わりました。記録（サ印・ランキング登録）はブラウザの中にドメインごとに保存されるため、旧ドメインの記録はそのままでは新しいドメインに表示されません。このページで引き継ぎができます。")
    + "<script>\n" + script + "\n</script>\n</body>\n</html>\n";
}

function migrateImportHtml() {
  const script = [
    "(function () {",
    "  var status = document.getElementById('status');",
    "  var action = document.getElementById('action');",
    "  var EXPORT_URL = 'https://saincho-sauna-stamp-rally.pages.dev/migrate-export/';",
    "  function countStamps(raw) { try { var s = JSON.parse(raw || '{}'); return Object.keys(s.visited || {}).length; } catch (e) { return 0; } }",
    "  function homeLink(label) { return '<a class=\"btn\" href=\"https://saincho.jp/\">' + label + '</a>'; }",
    "  function retry() { status.textContent = '引き継ぎデータを読み取れませんでした。旧ドメインの引き継ぎページから、もう一度進んでください。'; action.innerHTML = '<a class=\"btn\" href=\"' + EXPORT_URL + '\">旧ドメインの引き継ぎページへ</a>'; }",
    "  var match = /#d=([A-Za-z0-9\\-_]+)/.exec(location.hash || '');",
    "  if (!match) {",
    "    status.textContent = '引き継ぎデータが指定されていません。まず旧ドメインの引き継ぎページを開いてください（旧ドメインで使っていた端末・ブラウザ・アプリで開く必要があります）。';",
    "    action.innerHTML = '<a class=\"btn\" href=\"' + EXPORT_URL + '\">旧ドメインの引き継ぎページへ</a>';",
    "    return;",
    "  }",
    "  var incoming = null;",
    "  try {",
    "    var b64 = match[1].replace(/-/g, '+').replace(/_/g, '/');",
    "    while (b64.length % 4) b64 += '=';",
    "    var bin = atob(b64);",
    "    var bytes = new Uint8Array(bin.length);",
    "    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);",
    "    incoming = JSON.parse(new TextDecoder().decode(bytes));",
    "  } catch (e) { incoming = null; }",
    "  if (!incoming || incoming.v !== 1 || !incoming.data || typeof incoming.data !== 'object') { retry(); return; }",
    "  var keys = Object.keys(incoming.data).filter(function (k) { return k.indexOf('saincho-') === 0 || k.indexOf('yuincho-') === 0; });",
    "  if (!keys.length) { retry(); return; }",
    "  function parseObj(raw) { try { var o = JSON.parse(raw || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }",
    "  function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }",
    "  var MAP_FIELDS = ['visited', 'wishlist', 'favorites', 'facilityMemos', 'facilityReviews', 'visitLogs', 'nearbyNotificationLog'];",
    "  function mergeState(inRaw, curRaw) {",
    "    var inc = parseObj(inRaw); var cur = parseObj(curRaw); var out = {};",
    "    Object.keys(inc).forEach(function (k) { out[k] = inc[k]; });",
    "    Object.keys(cur).forEach(function (k) { if (out[k] === undefined || out[k] === '' || out[k] === null) out[k] = cur[k]; });",
    "    MAP_FIELDS.forEach(function (f) {",
    "      if (isObj(inc[f]) || isObj(cur[f])) { var m = {}; if (isObj(inc[f])) Object.keys(inc[f]).forEach(function (k) { m[k] = inc[f][k]; }); if (isObj(cur[f])) Object.keys(cur[f]).forEach(function (k) { m[k] = cur[f][k]; }); out[f] = m; }",
    "    });",
    "    if (Array.isArray(inc.customFacilities) || Array.isArray(cur.customFacilities)) {",
    "      var seen = {}; var arr = [];",
    "      (inc.customFacilities || []).concat(cur.customFacilities || []).forEach(function (x) { var id = x && x.id; if (id) { if (!seen[id]) { seen[id] = 1; arr.push(x); } } else { arr.push(x); } });",
    "      out.customFacilities = arr;",
    "    }",
    "    return out;",
    "  }",
    "  var inStamps = countStamps(incoming.data['saincho-state-v1']);",
    "  function applyData() {",
    "    var mergedStamps = inStamps;",
    "    keys.forEach(function (k) {",
    "      if (k === 'saincho-state-v1') {",
    "        var merged = mergeState(incoming.data[k], localStorage.getItem(k));",
    "        mergedStamps = Object.keys(merged.visited || {}).length;",
    "        localStorage.setItem(k, JSON.stringify(merged));",
    "      } else if (localStorage.getItem(k) === null) {",
    "        localStorage.setItem(k, incoming.data[k]);",
    "      }",
    "    });",
    "    history.replaceState(null, '', location.pathname);",
    "    status.textContent = '引き継ぎが完了しました（サ印 ' + mergedStamps + '件）。新しいドメインで既に押していた分も、合わせて残っています。トップを開くと、集めたサ印とランキング登録が戻っています。';",
    "    action.innerHTML = homeLink('サ印帳トップを開く');",
    "  }",
    "  applyData();",
    "})();",
  ].join("\n");
  return migratePageShell("記録の引き継ぎ", "サ印帳の記録の引き継ぎ", "旧ドメインから受け取った記録を、このドメイン（saincho.jp）に書き戻します。")
    + "<script>\n" + script + "\n</script>\n</body>\n</html>\n";
}

function formatEventPeriod(event) {
  const format = (iso) => {
    const [year, month, day] = iso.split("-").map(Number);
    return `${year}年${month}月${day}日`;
  };
  return `${format(event.startDate)}〜${format(event.endDate)}`;
}

function renderEventItem(event) {
  return `<li><strong>${escapeHtml(event.name)}</strong><span data-event-start="${event.startDate}" data-event-end="${event.endDate}"></span><br>主催: ${escapeHtml(event.organizer)} / 期間: ${formatEventPeriod(event)} / 対象: ${escapeHtml(event.area)}<br>${escapeHtml(event.howTo)}${event.officialUrl ? ` <a href="${escapeAttr(event.officialUrl)}" rel="noopener">主催者公式情報</a>` : ""} <small>（公式情報を${escapeHtml(event.checkedAt)}に確認）</small></li>`;
}

// 終了から90日を過ぎた企画は「終了した企画」側へ寄せる。状態表示そのものは
// 表示時点判定が正なので、この振り分けが遅れても誤表示にはならない。
function isArchivedEvent(event, todayIso) {
  const end = Date.parse(event.endDate);
  return Number.isFinite(end) && Date.parse(todayIso) > end + 90 * 86400000;
}

function renderEventsSection() {
  const today = jstToday();
  const byEnd = (a, b) => a.endDate.localeCompare(b.endDate);
  const active = SAUNA_EVENTS.filter((event) => event.endDate >= today).sort(byEnd); // 期間が終わった企画は「開催中」に並べない
  const archived = SAUNA_EVENTS.filter((event) => event.endDate < today).sort((a, b) => b.endDate.localeCompare(a.endDate));
  return `
    <h2>開催中のサウナスタンプラリー・御朱印企画一覧</h2>
    <p>期間限定のイベント型企画を探している方へ。主催者が公式に期間と対象を公開している主要な企画だけを、公式情報で確認して掲載しています。各企画の期間、対象、参加方法、特典は主催者の公式情報に基づきます。すべてのイベントを網羅するものではありません。開催状況や参加条件は各主催者の公式情報で確認してください。対象施設へ行った記録は、サ印帳の押印としても残せます。</p>
    <ul class="ssr-list">${active.map(renderEventItem).join("")}</ul>
    ${archived.length ? `<h3>終了した企画</h3>
    <ul class="ssr-list">${archived.map(renderEventItem).join("")}</ul>` : ""}`;
}

function renderGoshuinEventsBlock() {
  const events = SAUNA_EVENTS.filter((event) => event.goshuin).sort((a, b) => a.endDate.localeCompare(b.endDate));
  if (!events.length) return "";
  return `
    <h2>実物の御朱印・湯朱印企画（期間つき）</h2>
    <ul class="ssr-list">${events.map(renderEventItem).join("")}</ul>`;
}

function renderPrefEventBlock(pref) {
  const today = jstToday();
  const events = SAUNA_EVENTS.filter((event) => event.prefecture === pref.name && !isArchivedEvent(event, today));
  if (!events.length) return "";
  return `
    <h2>${escapeHtml(pref.name)}のスタンプラリー・御朱印企画</h2>
    <ul class="ssr-list">${events.map(renderEventItem).join("")}</ul>
    <p><a href="/sauna-stamp-rally/">全国の主な企画と、常設型のサ印帳との違いを見る</a></p>`;
}

function renderPrefAwardBlock(pref, facilities) {
  const awarded = facilities
    .filter(isIndexableFacility)
    .map((facility) => ({ facility, years: saunachelinAwardYears(facility) }))
    .filter((entry) => entry.years.length);
  if (!awarded.length) return "";
  const shown = awarded.slice(0, 8);
  return `
    <h2>${escapeHtml(pref.name)}のサウナシュラン受賞施設（${awarded.length}件）</h2>
    <ul class="ssr-list">${shown.map(({ facility, years }) => `<li><a href="/facility/${encodeURIComponent(facility.id)}/">${escapeHtml(facility.name)}</a> <span>${saunachelinAwardText(facility, years)}（TTNE主催）</span></li>`).join("")}</ul>
    ${awarded.length > shown.length ? `<p>ほか${awarded.length - shown.length}件あります。アプリの検索で「サウナシュラン」と入力すると、受賞施設だけを表示できます。</p>` : `<p>アプリの検索で「サウナシュラン」と入力すると、全国の受賞施設だけを表示できます。</p>`}`;
}

function renderSearchIntentSsr(kind) {
  const isStampRally = kind === "stamp-rally";
  const title = isStampRally ? "サウナスタンプラリーをスマホで楽しむ" : "サウナ御朱印のように訪問記録を集める";
  const lead = isStampRally
    ? "サ印帳は、行ったサウナを押印し、次の一湯を探し、訪問後のサ活ログまで一つにつなぐ無料Webアプリです。期間限定のイベントではなく、全国の施設を対象にいつでも始められる常設型のスタンプラリーです。"
    : "サ印帳のサ印は、施設が発行する物理的な御朱印ではなく、自分の訪問記録を育てるデジタルな印です。";
  const sections = isStampRally
    ? [
        ["紙の台紙との違い", "スマホで施設検索、押印の取り消し、行きたい、お気に入り、県別進捗をまとめて管理できます。端末内の記録は書き出して保管できます。"],
        ["続けやすい遊び方", "最初は1湯、次はよく行く県の5湯を目標にします。称号や県マスターは実際の押印数だけで進み、購入や抽選で達成を早める仕組みはありません。"],
        ["訪問後まで役立つ", "セット数、サウナ・水風呂・休憩時間、ととのい体感を自分用サ活ログとして残せます。次回の入り方を考える材料になります。"],
      ]
    : [
        ["サ印と公式御朱印の違い", "サ印はサ印帳内の個人記録です。施設独自の御朱印、記念印、物理スタンプの発行有無を示すものではありません。"],
        ["訪問の証を育てる", "施設ごとのサ印、訪問日、メモ、県別コレクションを一緒に残せます。誤って押した場合は取り消せます。"],
        ["公開と非公開を分ける", "自分用メモとサ活ログは端末内に保存されます。口コミは投稿操作をした内容だけが公開対象になります。"],
      ];
  // 実物の企画・イベント型との違いは、検索意図に正直に答えるための節。
  // イベントの開催状態は掲載時点で確認できた範囲だけを書き、詳細は公式情報へ誘導する。
  const extraSections = isStampRally
    ? [
        ["イベント型スタンプラリーとの違い", "イベント型は、主催者が期間と対象施設を決めて実施するもので、景品や特典が用意される場合もあります。サ印帳は常設型で、期間も景品もなく、全国の候補を対象に自分の訪問記録として集めます。イベントに参加したい場合は、各主催者の公式案内を確認してください。"],
        ["称号と県別マスター", "押印数に応じて称号が上がります（1湯「はじめの一湯」から2000湯「神人サウナー」まで12段階）。都道府県ごとに施設を巡る県別マスターもあります。どちらも実際の押印数だけで進み、購入で早めることはできません。"],
      ]
    : [
        ["実物の御朱印・湯朱印という企画もある", "施設や地域が発行する実物の例として、SAUNiiiKと愛媛サウナ協議会の「愛媛サウナ巡礼 御朱印帳プロジェクト」（2026年3月発表）や、Visit Finlandの「サウナ御朱印帳」（フィンランドの対象サウナでスタンプを集める配布企画、2018〜2020年に実施）があります。名古屋の「湯朱印めぐり」と熊本の「御サ印帳」は、このページの下のほうに期間つきの一覧で掲載しています。いずれも主催者や施設が発行するもので、サ印帳のサ印とは別物です。開催状況や入手方法は各公式情報を確認してください。なお熊本の企画名は「御サ印帳」で、本サイト「サ印帳」とは関係ありません。"],
        ["紙の御朱印帳とデジタルの違い", "実物の御朱印・湯朱印は、企画や施設ごとに期間と場所が決まっていて、その場で受け取る記念になります。サ印は期間のないデジタルの訪問記録で、全国の候補施設を対象に自分のペースで集められます。記念として残すか、日々の通いの記録として積むかの違いで、どちらが良いというものではありません。"],
      ];
  const faqs = isStampRally
    ? [
        ["サ印帳のスタンプラリーに期間や参加費はありますか？", "期間の制限はなく、参加費も無料です。いつでも始めて、自分のペースで押印できます。景品や抽選はありません。達成の目安は、押印数で上がる称号（12段階）と県別マスターです。"],
        ["イベントのサウナスタンプラリーと何が違いますか？", "イベント型は主催者が期間と対象施設を決めて実施するもので、景品がある場合もあります。サ印帳は常設型で、全国の候補施設を対象に、期間を問わず自分の訪問記録として集める形です。イベントの参加方法は各主催者の案内を確認してください。"],
        ["押印はどうやって記録しますか？", "押印は、行った施設を自分で記録する自己申告が基本です。座標が確認できた施設では、60分の滞在チェックインによる自動押印も選べます。誤って押した場合は取り消しできます。"],
        ["サウナのスタンプはどうやって集めるのですか？", "サ印帳では、行った施設をアプリ内で選んで自分で押印して集めます。施設や企画が発行する物理的なスタンプがある場合は、各施設・主催者の案内で確認してください。"],
      ]
    : [
        ["サウナ御朱印とは何ですか？", "温浴施設や地域の企画で、訪問の証として施設側が発行する印の総称として使われています。名古屋の「湯朱印めぐり」や熊本の「御サ印帳」のように、自治体・観光団体・施設の企画として実施される例があります。実施の有無や入手方法は各企画の公式情報を確認してください。"],
        ["サ印帳のサ印と、施設の御朱印は同じものですか？", "同じものではありません。サ印はサ印帳の中で自分で押すデジタルな訪問記録で、施設が発行するものではありません。施設独自の御朱印や記念印があるかどうかは、施設ごとの公式情報で確認してください。"],
        ["サウナ御朱印はどこでもらえますか？", "施設が発行する御朱印・湯朱印は、実施している企画や施設でのみ受け取れます。常時もらえるものではないため、訪問前に企画・施設の公式情報を確認してください。サ印帳のサ印は、アプリ内で施設を選んで自分で押印する仕組みです。"],
        ["サウナの御朱印帳とは何ですか？", "施設や地域の企画で、訪問の印を集めるために配られる帳面です。SAUNiiiKと愛媛サウナ協議会の「愛媛サウナ巡礼 御朱印帳プロジェクト」のような企画があり、名古屋の「湯朱印めぐり」や熊本の「御サ印帳」のように印を集める企画も行われています。実施状況や入手方法は各企画の公式情報を確認してください。"],
        ["サウナの訪問記録はどうやってつけますか？", "行った施設をアプリ内で選んでサ印を押し、訪問日やメモ、セット数・サウナ・水風呂・休憩時間などをサ活ログとして残せます。記録は原則としてお使いの端末内に保存され、書き出して保管することもできます。"],
      ];
  const route = isStampRally ? "sauna-stamp-rally" : "sauna-goshuin";
  const otherRoute = isStampRally ? "/sauna-goshuin/" : "/sauna-stamp-rally/";
  const otherLabel = isStampRally ? "サウナ御朱印とサ印の違い" : "サウナスタンプラリーの始め方";
  const guideRoute = ARTICLE_ROUTES[isStampRally ? 31 : 30]?.route || "/guide/";
  const guideLabel = isStampRally ? "サ活の記録、どうつける？（ガイド）" : "サウナの御朱印・湯朱印とは（ガイド）";
  const guide2Route = ARTICLE_ROUTES[isStampRally ? 64 : 65]?.route || "/guide/";
  const guide2Label = isStampRally ? "サウナスタンプラリーとは？（ガイド）" : "サウナの御朱印帳とは？（ガイド）";
  const modifiedAt = LASTMOD.content || undefined;
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([["サ印帳", APP_URL], [title, `${APP_URL}/${route}/`]]),
      {
        "@type": "Article",
        headline: title,
        description: lead,
        inLanguage: "ja-JP",
        image: [OG_IMAGE],
        // 意図ページは監査ルールで datePublished の保持が必須（常設ページの公開日として
        // コンテンツ改訂日を使う本サイトの規約）。ガイド記事側は公開日データが無いため出さない。
        datePublished: modifiedAt,
        dateModified: modifiedAt,
        mainEntityOfPage: { "@type": "WebPage", "@id": `${APP_URL}/${route}/` },
        author: { "@id": `${APP_URL}/#organization` },
        publisher: { "@id": `${APP_URL}/#organization` },
      },
      {
        "@type": "FAQPage",
        "@id": `${APP_URL}/${route}/#faq`,
        inLanguage: "ja-JP",
        mainEntity: faqs.map(([question, answer]) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      },
    ],
  }, null, 2);
  return wrapSsr(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › ${escapeHtml(title)}</nav>
    <p class="eyebrow">SAINCHO GUIDE</p>
    <h1>${escapeHtml(title)}</h1>
    ${modifiedAt ? `<p><small>最終更新 <time datetime="${modifiedAt}">${modifiedAt}</time></small></p>` : ""}
    <p>${escapeHtml(lead)}</p>
    <div class="ssr-grid">${sections.map(([heading, body]) => `<article><h2>${escapeHtml(heading)}</h2><p>${escapeHtml(body)}</p></article>`).join("")}</div>
    <section id="ssrKeep">
    ${isStampRally ? renderEventsSection() : renderGoshuinEventsBlock()}
    ${extraSections.map(([heading, body]) => `<h2>${escapeHtml(heading)}</h2><p>${escapeHtml(body)}</p>`).join("")}
    <h2>3ステップで始める</h2>
    <ol><li>施設名、県、住所、特徴から候補を探す</li><li>訪問した施設だけを押印する</li><li>サ活ログを残し、次の一湯を選ぶ</li></ol>
    <p>都道府県から探す場合は「<a href="/pref/">都道府県からサウナを探す</a>」で、県ごとに候補と公式照合の状況を確認できます。</p>
    <h2>よくある質問</h2>
    <dl>${faqs.map(([question, answer]) => `<dt>${escapeHtml(question)}</dt><dd>${escapeHtml(answer)}</dd>`).join("")}</dl>
    <p><a href="/">全国のサウナを探して始める</a> / <a href="/guide/">安全な入り方を確認する</a> / <a href="${otherRoute}">${otherLabel}</a> / <a href="${guideRoute}">${guideLabel}</a> / <a href="${guide2Route}">${guide2Label}</a></p>
    </section>
  `, { jsonLd });
}

function wrapSsr(content, options = {}) {
  const jsonLd = options.jsonLd
    ? `<script type="application/ld+json">${escapeScript(options.jsonLd)}</script>`
    : "";
  return `
        <section class="ssr-content" id="ssrContent">
          ${content}
        </section>
        ${jsonLd}
        <script>document.querySelectorAll("[data-elapsed-since]").forEach(function(el){var days=Math.round((Date.parse(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Tokyo"}).format(new Date()))-Date.parse(el.getAttribute("data-elapsed-since")))/86400000);if(Number.isFinite(days)&&days>0)el.textContent="（確認から"+days+"日経過）";else if(days===0)el.textContent="（本日確認）";});document.querySelectorAll("[data-event-start]").forEach(function(el){var today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Tokyo"}).format(new Date());var start=el.getAttribute("data-event-start");var end=el.getAttribute("data-event-end");el.textContent=today<start?"（開催前）":(end&&today>end)?"（終了）":"（開催中）";});</script>
  `;
}

function breadcrumbJsonLd(items) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map(([name, item], index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      item,
    })),
  };
}

function localBusinessJsonLd(facility) {
  const address = getAddress(facility);
  const latitude = Number(facility.lat);
  const longitude = Number(facility.lng);
  const hasCoordinates = address && latitude >= 20 && latitude <= 46 && longitude >= 122 && longitude <= 154;
  const mapQuery = [facility.name, address || facility.city, facility.prefecture].filter(Boolean).join(" ");
  const { streetAddress, postalCode } = splitPostalCodeFromAddress(address);
  // 電話は公式照合済みfact（本文表示済み）を構造化データにも載せる。
  // 値の先頭が電話番号の形のものだけを採用し、注記（代表・受付時間等）は落とす。
  // 先頭が番号でない値（男女別・部門別の併記等）は曖昧なため載せない。
  const phoneFact = (getFacilityEvidence(facility)?.facts || []).find((row) => row.label === "電話" || row.label === "電話番号");
  const phoneMatch = /^0\d{1,4}-\d{1,4}-\d{3,4}/.exec(String(phoneFact?.value || "").trim());
  const telephone = phoneMatch && phoneMatch[0].replace(/\D/g, "").length >= 10 ? phoneMatch[0] : "";
  return {
    "@type": facility.source === "Airbnb" ? "LodgingBusiness" : "LocalBusiness",
    "@id": `${APP_URL}/facility/${encodeURIComponent(facility.id)}/#place`,
    // 見出し（h1）では前後の空白が表示されないので、構造化データの名前も前後の空白を除いて合わせる。
    name: String(facility.name || "").trim(),
    url: `${APP_URL}/facility/${encodeURIComponent(facility.id)}/`,
    description: getFacilityDescription(facility),
    address: address ? { "@type": "PostalAddress", streetAddress: streetAddress || undefined, postalCode, addressLocality: facility.city || undefined, addressRegion: facility.prefecture, addressCountry: "JP" } : undefined,
    geo: hasCoordinates ? { "@type": "GeoCoordinates", latitude, longitude } : undefined,
    telephone: telephone || undefined,
    hasMap: mapQuery ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}` : undefined,
    sameAs: [facility.officialUrl].filter(Boolean),
    subjectOf: facility.sourceUrl ? { "@type": "WebPage", url: facility.sourceUrl } : undefined,
  };
}

// <title> は検索結果で切捨てられないよう、接尾辞込みで60字以内に収める。本文の
// 見出しは変えず、文の区切り（：／。／、／・／空白）で落とし、最後は省略記号で締める。
function fitTitleWithin(text, suffix, limit = 60) {
  if ((text + suffix).length <= limit) return text + suffix;
  const room = limit - suffix.length;
  let cut = -1;
  for (const sep of ["：", "。", "、", "・", " "]) {
    const index = text.lastIndexOf(sep, room - 1);
    if (index > cut) cut = index;
  }
  let main = cut >= room * 0.5 ? text.slice(0, text[cut] === "。" ? cut + 1 : cut) : text.slice(0, room - 1) + "…";
  if ((main + suffix).length > limit) main = text.slice(0, room - 1) + "…";
  return main + suffix;
}

// ニュースは副題（――以降）を先に落としてから区切りで収める。
function newsPageTitle(title) {
  const suffix = " | サウニュ〜";
  if ((title + suffix).length <= 60) return title + suffix;
  return fitTitleWithin(title.split("――")[0], suffix);
}

// 検索で実際に使われる言葉に合わせた題名（content/guide-search.json、または記事の searchTitle）。見出し（h1）は変えない。
// a は、その問いへの直接の答え。記事の冒頭に置き、説明文の先頭にも使う。
function guideAsk(article) {
  return article.searchTitle || GUIDE_SEARCH[article.title]?.t || "";
}
function guideAnswer(article) {
  return article.searchAnswer || GUIDE_SEARCH[article.title]?.a || "";
}
function guidePageTitle(article) {
  const ask = guideAsk(article);
  return ask ? fitTitleWithin(ask, " | サ印帳") : fitTitleWithin(article.title, " | サウナ入門 | サ印帳");
}

// description は160字以内に収める。文の区切りで落とし、区切りが無ければ末尾を省略する。
function shortenDescription(text, limit = 160) {
  const value = String(text || "");
  if (value.length <= limit) return value;
  const cut = value.lastIndexOf("。", limit - 1);
  if (cut >= 80) return value.slice(0, cut + 1);
  return value.slice(0, limit - 1) + "…";
}

// ガイドの description は、定型の末尾文を落としてから本文の区切りで160字以内に収める。
// 100字未満の場合は、ガイド全記事の事実（記事数とテーマ別構成）の範囲で補足文を足して底上げする（指示259 P3, 2026-12-27）。
function guideDescription(article) {
  const ask = guideAsk(article);
  const base = ask ? `${ask}${/[？！]$/.test(ask) ? "" : "。"}${guideAnswer(article)}${article.lead}` : `${article.title}。${article.lead}`;
  const full = `${base} サ印帳のサウナ入門記事として、初心者が安全に楽しむための要点をまとめています。`;
  if (full.length < 100) {
    const extra = `入門ガイドは全${SAUNA_ARTICLES.length}記事あり、テーマごとに1記事ずつ読めます。`;
    if (full.length + extra.length <= 160) return full + extra;
  }
  if (full.length <= 160) return full;
  const shortened = shortenDescription(base);
  if (shortened.length < 100) {
    const extra = `入門ガイドは全${SAUNA_ARTICLES.length}記事あり、テーマごとに1記事ずつ読めます。`;
    if (shortened.length + extra.length <= 160) return shortened + extra;
  }
  return shortened;
}

// ニュースの description は lead の後に、記事の要点（points）を入るだけ足す（2026-12-29。定型文は足さない）。
function newsDescription(article) {
  let text = shortenDescription(article.lead);
  for (const point of article.points || []) {
    if (text.length >= 150) break;
    const sentence = `${String(point).trim().replace(/。$/, "")}。`;
    if (text.length + sentence.length <= 160 && !text.includes(sentence)) text += sentence;
  }
  return text;
}

/** 150字に届かない説明文に、どのページにも当てはまる短い事実を足す（160字まで。Bing の「説明文が短い」への対応、2027-01-01） */
function fillDescription(text, facts) {
  if (text.length >= 150 || !text) return text;
  let best = text;
  const walk = (i, acc) => {
    if (acc.length > 160) return false;
    if (acc.length > best.length) best = acc;
    if (acc.length >= 150) return true;
    return i < facts.length && (walk(i + 1, acc + facts[i]) || walk(i + 1, acc));
  };
  walk(0, /[。！？…]$/.test(text) ? text : `${text}。`);
  return best;
}
function siteFacts() {
  return ["行った施設は押印して記録できます。", "行きたい施設の保存もできます。", "地図でも探せます。", "会員登録は不要です。", "無料で使えます。", "全国47都道府県のサウナと銭湯を載せています。"];
}

function pageMeta(title, description) {
  return { title, description: fillDescription(cleanMeta(description), siteFacts()) };
}

// 確認済みの項目から、検索で尋ねられる語（料金・営業時間・定休日・サウナ設備）を選ぶ。無い項目は題名でも説明でも名乗らない。
function facilityTopicRules() {
  return [
    ["料金", /料金/],
    ["営業時間", /営業時間|利用時間/],
    ["定休日", /定休日|休館日/],
    ["サウナ", /サウナ/],
    ["水風呂", /水風呂/],
  ];
}

function facilityFact(facility, pattern) {
  return (getFacilityEvidence(facility)?.facts || []).find((row) => pattern.test(row.label) && String(row.value || "").trim());
}

// 検索で尋ねられている語（営業時間・料金・タトゥー・閉店。Search Console の実測 2027-01-02）のうち、答えを載せている項目だけを施設名のすぐ後ろに置く。
function facilityTitle(facility) {
  const area = [facility.prefecture, String(facility.city || "").split(/[\s　]/)[0]].filter(Boolean).join("・"); // 「会員のみ」などの但し書きは題名に出さない
  const place = area ? `（${area}）` : "";
  const fitTitle = (list) => list.find((title) => title.length <= 60);
  if (["closed", "suspended"].includes(facility.status)) {
    const word = facility.status === "closed" ? "【閉店】営業状況と近くのサウナ" : "【休業中】営業状況と近くのサウナ";
    const title = fitTitle([`${facility.name}${word}${place} | サ印帳`, `${facility.name}${word} | サ印帳`]);
    if (title) return title;
  }
  const topics = [["営業時間", /営業時間|利用時間/], ["料金", /料金/]].filter(([, pattern]) => facilityFact(facility, pattern)).map(([label]) => label);
  if (tattooRule(getFacilityEvidence(facility)?.facts || [])) topics.push("タトゥー可否");
  if (facilityFact(facility, /サウナ/) || /サウナ/.test(String(facilityFact(facility, /^設備/)?.value || ""))) topics.push("サウナ設備");
  if (topics.length < 3 && facilityFact(facility, /定休日|休館日/)) topics.splice(Math.min(1, topics.length), 0, "定休日");
  // 60字に収める。項目を後ろから減らし、それでも長ければ地域表記→施設名の順に落とす（h1は不変）。
  for (let count = Math.min(4, topics.length); count > 0; count -= 1) {
    const title = `${facility.name}の${topics.slice(0, count).join("・")}${place} | サ印帳`;
    if (title.length <= 60) return title;
  }
  return fitTitle([`${facility.name}の場所・サウナ情報${place} | サ印帳`, `${facility.name}${place} | サ印帳`, `${facility.name} | サ印帳`]) || `${Array.from(facility.name).slice(0, 53).join("")}… | サ印帳`;
}

// 長い値は「。／、」の切れ目で収め、切れ目が無ければ使わない（文の途中で切らない）。
function fitFactValue(value, max) {
  const text = String(value || "").normalize("NFKC").replace(/\s+/g, " ").trim()
    .replace(/~/g, "〜").replace(/(\d:\d{2})\s*[−–-]\s*(?=\d)/g, "$1〜")
    .replace(/^(?:営業時間|利用時間|料金|定休日|休館日)は/, "")
    .replace(/[。\s]+$/, "").replace(/があり$/, "がある");
  if (text.length <= max) return text;
  const parts = [];
  for (const part of text.split(/(?<=[。/、])/)) {
    if ((parts.join("") + part).length > max) break;
    parts.push(part);
  }
  // 「〜は、」「〜が、」のように続きを待つ形で終わる断片は落とす
  while (parts.length && /(?:は|が|の|を|に|で|と|や|も|から|より|※[^。]*)[。/、]?$/.test(parts.at(-1))) parts.pop();
  const result = parts.join("").replace(/[。/、\s]+$/, "");
  // 括弧が閉じていない切れ方は採らない
  const open = (result.match(/[(（「]/g) || []).length;
  const close = (result.match(/[)）」]/g) || []).length;
  return result && open === close ? result : "";
}

// 画面の「近くのサウナ（直線距離）」と同じ並び。座標が無い施設は、同じ市区町村の施設名を使う
function nearbyPeersForMeta(facility) {
  const lat = Number(facility.lat);
  const lng = Number(facility.lng);
  if (lat >= 20 && lat <= 46 && lng >= 122 && lng <= 154) {
    const near = (COORD_FACILITIES_BY_PREF.get(facility.prefecture) || [])
      .filter((entry) => entry.facility.id !== facility.id)
      .map((entry) => ({ name: entry.facility.name, km: haversineDistanceKm(lat, lng, entry.lat, entry.lng) }))
      .sort((a, b) => a.km - b.km).slice(0, 3);
    if (near.length) return near.map((entry) => `${entry.name}（約${entry.km.toFixed(1)}km）`);
  }
  const cityList = CITY_PEERS.get(`${facility.prefecture}|${cityKeyForPeers(facility)}`) || [];
  const index = cityList.findIndex((peer) => peer.id === facility.id);
  const others = cityList.filter((peer) => peer.id !== facility.id);
  return Array.from({ length: Math.min(3, others.length) }, (_, offset) => others[((index < 0 ? 0 : index) + offset) % others.length].name);
}

function getFacilityDescription(facility) {
  const BUDGET = 160;
  const area = `${facility.prefecture || ""}${facility.city || ""}`;
  const evidence = getFacilityEvidence(facility);
  // 施設名と場所の後に、探されている順で確認済みの事実を言い切る
  const subject = `${facility.name}${area ? `（${area}）` : ""}`;
  let text = "";
  const used = [];
  const add = (sentence) => {
    const next = text ? sentence : `${subject}の${sentence}`;
    if (sentence && !text.includes(sentence) && (text + next).length <= BUDGET) { text += next; return true; }
    return false;
  };
  for (const [label, pattern] of facilityTopicRules()) {
    const fact = facilityFact(facility, pattern);
    const value = fact && fitFactValue(fact.value, 46);
    const noHoliday = label === "定休日" && text && /^(?:年中無休|無休|定休日なし|休館日なし)/.test(value);
    if (value && add(noHoliday ? `${value}。` : `${label}は${value}。`)) used.push(label);
  }
  const equipment = fitFactValue(facilityFact(facility, /^設備/)?.value, 40);
  if (equipment && !used.includes("サウナ")) add(`設備は${equipment}。`);
  const address = getAddress(facility);
  if (address) add(`住所は${address.normalize("NFKC").replace(/−/g, "-")}。`);
  const checked = (evidence?.facts || []).map((row) => String(row.checkedAt || "").slice(0, 10)).filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)).sort().at(-1);
  if (used.length && checked) add(`公式情報を${checked}に確認。`);
  if (!text) text = `${subject}のサウナ情報。`;
  if (text.length < 130) {
    const tags = displayTags(facility).slice(0, 4).join("、");
    if (tags) add(`特徴は${tags}。`);
  }
  if (text.length < 145) {
    const peers = nearbyPeersForMeta(facility);
    for (let count = Math.min(3, peers.length); count > 0; count -= 1) {
      if (add(`近くのサウナは${peers.slice(0, count).join("、")}。`)) break;
    }
  }
  if (text.length < 110) add("周辺のサ飯と地図も確認できます。");
  return cleanMeta(text);
}

function displayTags(facility) {
  return getVerifiedFeatures(facility).slice(0, 6);
}

function getAddress(facility) {
  return String(facility.address || "").trim();
}

function getFacilityQuality(facility) {
  const address = getAddress(facility);
  if (address && facility.officialUrl) {
    return { label: "住所・公式リンク掲載あり", description: "営業時間、料金、休館日は訪問前に公式ページで再確認してください。" };
  }
  if (address) {
    return { label: "住所掲載あり", description: "参照ページで確認できた住所を掲載しています。最新の営業状況は参照元または公式情報で確認してください。" };
  }
  if (facility.city) {
    return { label: "市区町村まで掲載", description: "番地住所は未確認です。参照ページと地図検索で正確な場所を確認してください。" };
  }
  return { label: "施設名・都道府県のみ", description: "詳細情報の補完を待っている候補です。参照ページで最新情報を確認してください。" };
}

function isIndexableFacility(facility) {
  if (isFitnessFacility(facility)) return false;
  const hasVerifiedAddress = Boolean(getAddress(facility));
  const hasOfficialPage = /^https?:\/\//.test(String(facility.officialUrl || "").trim());
  const hasSpecificStayDetails = facility.source === "Airbnb"
    && Boolean(String(facility.city || "").trim())
    && String(facility.note || "").trim().length >= 12
    && /^https?:\/\//.test(String(facility.sourceUrl || "").trim());
  return hasVerifiedAddress || hasOfficialPage || hasSpecificStayDetails;
}

function slugify(value) {
  const slug = String(value)
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return slug || hash(value);
}

function cleanMeta(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 180);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function escapeScript(value) {
  return String(value).replaceAll("</script", "<\\/script");
}

function unique(values) {
  return [...new Set(values.map((value) => String(value || "").trim()).filter(Boolean))];
}

function hash(value) {
  return createHash("sha256").update(value).digest("hex").slice(0, 8);
}

async function getGitLastModified(files) {
  try {
    const { stdout } = await execFileAsync("git", ["log", "-1", "--format=%cs", "--", ...files], { cwd: ROOT });
    const value = stdout.trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
  } catch {
    return "";
  }
}

async function emit404() {
  const meta = {
    title: "ページが見つかりません | サ印帳",
    description: "指定されたページは見つかりません。サ印帳の検索画面からサウナ候補を探してください。",
    noindex: true,
  };
  await write("404.html", renderHtml("/404.html", meta, renderGenericSsr("ページが見つかりません", "検索画面からサウナ候補を探してください。")));
}

async function emitSitemaps(entries) {
  const pageEntries = entries.filter((entry) => !entry.loc.includes("/facility/"));
  const facilityEntries = entries.filter((entry) => entry.loc.includes("/facility/"));
  const sitemapFiles = [];
  await write("sitemap-pages.xml", urlset(pageEntries));
  sitemapFiles.push({ file: "sitemap-pages.xml", lastmod: maxLastmod(pageEntries) });
  for (let index = 0; index < facilityEntries.length; index += CHUNK_SIZE) {
    const file = `sitemap-facilities-${Math.floor(index / CHUNK_SIZE) + 1}.xml`;
    await write(file, urlset(facilityEntries.slice(index, index + CHUNK_SIZE)));
    const chunk = facilityEntries.slice(index, index + CHUNK_SIZE);
    sitemapFiles.push({ file, lastmod: maxLastmod(chunk) });
  }
  await write("sitemap.xml", [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...sitemapFiles.map(({ file, lastmod }) => `  <sitemap><loc>${APP_URL}/${file}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</sitemap>`),
    '</sitemapindex>',
    '',
  ].join("\n"));
}

function maxLastmod(entries) {
  return entries.map((entry) => entry.lastmod).filter(Boolean).sort().at(-1) || "";
}

async function emitFeed() {
  const items = [
    {
      title: "サウナスタンプラリーをスマホで楽しむ",
      route: "/sauna-stamp-rally/",
      description: "押印、行きたい、県別マスター、サ活ログを使ったサウナスタンプラリーの始め方。",
      updatedAt: LASTMOD.site,
    },
    {
      title: "サウナ御朱印のように訪問記録を集める",
      route: "/sauna-goshuin/",
      description: "施設公式の御朱印とサ印帳の個人記録の違い、サ印・メモ・サ活ログの使い方。",
      updatedAt: LASTMOD.site,
    },
    ...ARTICLE_ROUTES.map(({ article, route }) => ({ title: article.title, route, description: article.lead, updatedAt: LASTMOD.content })),
  ];
  await write("feed.xml", [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    "    <title>サ印帳 サウナ入門・更新情報</title>",
    `    <link>${APP_URL}/</link>`,
    "    <description>サウナスタンプラリー、サウナ御朱印、サウナの安全な入り方と記録方法を更新します。</description>",
    "    <language>ja</language>",
    `    <atom:link href="${APP_URL}/feed.xml" rel="self" type="application/rss+xml" />    <atom:link href="https://pubsubhubbub.appspot.com/" rel="hub" />`,
    ...items.map((item) => [
      "    <item>",
      `      <title>${escapeXml(item.title)}</title>`,
      `      <link>${APP_URL}/${escapeXml(item.route.replace(/^\//, ""))}</link>`,
      `      <guid isPermaLink="true">${APP_URL}/${escapeXml(item.route.replace(/^\//, ""))}</guid>`,
      `      <description>${escapeXml(item.description)}</description>`,
      item.updatedAt ? `      <pubDate>${new Date(`${item.updatedAt}T00:00:00Z`).toUTCString()}</pubDate>` : "",
      "    </item>",
    ].filter(Boolean).join("\n")),
    "  </channel>",
    "</rss>",
    "",
  ].join("\n"));
}

async function emitNewsFeed() {
  const items = PUBLISHED_NEWS.slice(0, 20);
  await write("feed-news.xml", [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    "    <title>サウニュ〜（サウナニュース） | サ印帳</title>",
    `    <link>${APP_URL}/news/</link>`,
    "    <description>サウナの新店、リニューアル、イベント、受賞、閉店のニュースを公式発表にもとづいて伝えます。</description>",
    "    <language>ja</language>",
    `    <atom:link href="${APP_URL}/feed-news.xml" rel="self" type="application/rss+xml" />    <atom:link href="https://pubsubhubbub.appspot.com/" rel="hub" />`,
    ...items.map((article) => [
      "    <item>",
      `      <title>${escapeXml(article.title)}</title>`,
      `      <link>${APP_URL}/news/${article.slug}/</link>`,
      `      <guid isPermaLink="true">${APP_URL}/news/${article.slug}/</guid>`,
      `      <description>${escapeXml(article.lead)}</description>`,
      `      <pubDate>${new Date(`${article.publishedAt}T00:00:00Z`).toUTCString()}</pubDate>`,
      "    </item>",
    ].join("\n")),
    "  </channel>",
    "</rss>",
    "",
  ].join("\n"));
}

function urlset(entries) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map((entry) => `  <url><loc>${escapeXml(entry.loc)}</loc>${entry.lastmod ? `<lastmod>${entry.lastmod}</lastmod>` : ""}</url>`),
    '</urlset>',
    '',
  ].join("\n");
}

function escapeXml(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

function dedupeFacilitiesForSeo(facilities) {
  const keyToIndex = new Map();
  const groups = [];
  for (const facility of facilities) {
    const keys = facilityDuplicateKeys(facility);
    const existingIndex = keys.map((key) => keyToIndex.get(key)).find(Number.isInteger);
    if (existingIndex === undefined) {
      const index = groups.push({ facility: { ...facility }, members: [facility.id, ...(facility.legacyIds || [])] }) - 1;
      keys.forEach((key) => keyToIndex.set(key, index));
      continue;
    }
    const group = groups[existingIndex];
    group.members.push(facility.id, ...(facility.legacyIds || []));
    group.facility = mergeFacilityRecords(group.facility, facility);
    facilityDuplicateKeys(group.facility).forEach((key) => keyToIndex.set(key, existingIndex));
    keys.forEach((key) => keyToIndex.set(key, existingIndex));
  }
  const aliases = new Map();
  for (const group of groups) {
    for (const id of unique(group.members)) {
      if (id && id !== group.facility.id) aliases.set(id, group.facility);
    }
  }
  return { facilities: groups.map((group) => group.facility), aliases };
}

function facilityDuplicateKeys(facility) {
  const name = normalizeBasic(facility.name);
  const names = unique([
    normalizeFacilityName(name),
    ...name.split(/[\/／|｜]/).map(normalizeFacilityName),
  ]).filter((value) => value.length >= 4);
  const identity = getFacilityEvidence(facility);
  return [...names.map((value) => `${facility.prefecture || ""}:${value}`), ...(identity?.ids.length > 1 ? [`official-identity:${identity.ids[0]}`] : []), ...(getSameFacilityKey(facility) ? [getSameFacilityKey(facility)] : [])];
}

function normalizeFacilityName(value) {
  return normalizeBasic(value)
    .split(/[\/／|｜]/)[0]
    .replace(/（[^）]*）/g, "")
    .replace(/\([^)]*\)/g, "")
    .replace(/[\s\u3000・･＆&.．,、/／\\+＋=＝_*＊'’"“”`´\-‐‑‒–—―ーｰ－−﹘﹣─━〜～~〰（）()【】\[\]「」『』：:]/g, "")
    .replace(/天然温泉かけ流し/g, "")
    .replace(/プレミア/g, "");
}

function normalizeBasic(value) {
  return String(value || "").normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

function mergeFacilityRecords(primary, secondary) {
  return {
    ...secondary,
    ...primary,
    id: primary.id,
    name: primary.name.includes("/") && !secondary.name.includes("/") ? secondary.name : primary.name,
    address: primary.address || secondary.address,
    addressSource: primary.addressSource || secondary.addressSource,
    city: primary.city || secondary.city,
    lat: primary.lat || secondary.lat,
    lng: primary.lng || secondary.lng,
    image: primary.image || secondary.image,
    officialUrl: primary.officialUrl || secondary.officialUrl,
    rating: primary.rating || secondary.rating,
    reviewCount: primary.reviewCount || secondary.reviewCount,
    features: unique([...(secondary.features || []), ...(primary.features || [])]),
    tags: unique([...(secondary.tags || []), ...(primary.tags || [])]),
    source: primary.source || secondary.source,
    sourceUrl: primary.sourceUrl || secondary.sourceUrl,
  };
}

async function writeRoute(route, html) {
  if (route === "/") {
    await write("index.html", html);
    return;
  }
  const target = path.join(OUT, decodeURIComponent(route.replace(/^\/+/, "")), "index.html");
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, html);
}

async function read(file) {
  return readSource(file, "utf8");
}

async function write(file, content) {
  const target = path.join(OUT, file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content);
}

async function copyFile(file) {
  const target = path.join(OUT, file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, await readSource(file));
}

async function readSource(file, encoding) {
  const source = path.join(ROOT, file);
  if (process.platform === "darwin") {
    await execFileAsync("/usr/bin/brctl", ["download", source]).catch(() => null);
  }
  try {
    return await fs.readFile(source, { encoding, signal: AbortSignal.timeout(60_000) });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error(`Timed out while hydrating build input: ${file}`);
    }
    throw error;
  }
}

async function copyAssetFiles(files) {
  for (const file of files) {
    await copyFile(file);
  }
}

async function rotatePreviousOutput() {
  try {
    await fs.rename(OUT, path.join(ROOT, `.public-stale-${Date.now()}`));
  } catch (error) {
    if (error.code !== "ENOENT") {
      await fs.rm(OUT, { recursive: true, force: true });
    }
  }
  // 過去のビルド残骸を必ず削除する（放置するとiCloud同期対象のゴミが増え続ける）。
  const entries = await fs.readdir(ROOT).catch(() => []);
  await Promise.all(
    entries
      .filter((name) => name.startsWith(".public-stale-"))
      .map((name) => fs.rm(path.join(ROOT, name), { recursive: true, force: true }).catch(() => null))
  );
}

async function pruneDuplicateOutputFiles() {
  const duplicatePattern = / \d+(?=\.[^/]+$)/;
  const walk = async (directory) => {
    const entries = await fs.readdir(directory, { withFileTypes: true }).catch(() => []);
    await Promise.all(entries.map(async (entry) => {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await walk(target);
        return;
      }
      if (duplicatePattern.test(entry.name)) await fs.rm(target, { force: true });
    }));
  };
  await walk(OUT);
}
