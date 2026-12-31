// 施設ページの「図で見る」：料金の位置・営業時間の帯・温度の目盛り・近くの施設とのくらべ。
// 使うのは、公式情報で照合済みの項目（facility-evidence）と、登録済みの座標だけ。読み取れない値は出さない（推定しない）。
const z2h = (text) => String(text || "").replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[：]/g, ":").replace(/[～〜−–—]/g, "~").replace(/，/g, ",");
const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const yen = (n) => `${n.toLocaleString("ja-JP")}円`;
const median = (a) => { const v = [...a].sort((x, y) => x - y), i = v.length >> 1; return v.length % 2 ? v[i] : Math.round((v[i - 1] + v[i]) / 2); };

/** 大人1人の料金（円）。宿泊・貸切・コース制・個室は比べる対象にしない */
export function adultPrice(evidence) {
  const row = (evidence?.facts || []).find((r) => /^(料金|入浴料|入浴料金|入館料|利用料金)$/.test(r.label));
  if (!row) return null;
  const t = z2h(row.value).replace(/\s/g, "");
  if (/イベント|キャンペーン|限定|お得|デー|朝風呂|宿泊者/.test(t.slice(0, 14)) || /貸切|貸し切り|1棟|一棟|棟貸|宿泊料|1泊|個室料金|プラン|コース|名利用|2名以上/.test(t.slice(0, 60))) return null;
  const m = t.match(/(?:大人|おとな|一般|入浴料金?は?|入泉料|入館料|中学生以上)[^0-9円]{0,22}(?:\([^)]*\)|（[^）]*）)?[^0-9円]{0,14}?((?:\d{1,2},\d{3}|\d{3,4}))円/);
  // 市民・町民だけの料金、高齢者だけの料金、貸し出し品の料金は「大人料金」にしない。市外の人の料金があれば、そちらを使う
  const outside = t.match(/(?:市外|村外|町外|区外)(?:在住者?|大人|の方|者)?[^0-9円]{0,6}((?:\d{1,2},\d{3}|\d{3,4}))円/);
  const kid = outside && /小学生|小人|こども|子ども|子供|中学生|高校生/.test(t.slice(Math.max(0, outside.index - 9), outside.index));
  if (!m && (!outside || kid)) return null;
  if ((!outside || kid) && /在住|市内|村内|町内|区内|レンタル|7[05]歳以上|65歳以上[^未]|会員(?!外)/.test(t.slice(Math.max(0, m.index - 14), m.index + m[0].length))) return null;
  const v = Number((outside && !kid ? outside : m)[1].replace(",", ""));
  return v >= 200 && v <= 6000 ? v : null;
}
/** サウナに別料金がかかると書かれている施設 */
export function saunaExtra(evidence) {
  const row = (evidence?.facts || []).find((r) => /^(料金|入浴料|入浴料金|入館料|利用料金)$/.test(r.label));
  return /サウナ(?:利用料?|使用料?|入浴|料金|付き|付|は|別途|別料金|込み|\+|＋|:)[^。、]{0,12}[\d,]+円/.test(z2h(row?.value).replace(/\s/g, ""));
}
/** 営業時間（最初に書かれている帯）。24時を超える終わりは翌日 */
export function openHours(evidence) {
  const row = (evidence?.facts || []).find((r) => /^(営業時間|施設営業時間|入浴時間|利用時間)$/.test(r.label));
  if (!row) return null;
  const t = z2h(row.value).replace(/\s/g, "");
  if (/チェックイン|チェックアウト|予約制|完全予約/.test(t.slice(0, 40))) return null;
  if (/^(年中無休・?)?24時間(営業)?/.test(t) && !/クローズ|休館|除く|以外|受付|スタッフ|日曜|土曜/.test(t)) return { from: 0, to: 24, all: true, text: row.value };
  if (/24時間/.test(t)) return null;
  const BAND = /(\d{1,2})(?::(\d{2})|時(半|\d{1,2}分)?)~(?:から)?(翌朝?|翌日|深夜|午前|午後)?(\d{1,2})(?::(\d{2})|時(半|\d{1,2}分)?)/g;
  const bands = [...t.matchAll(BAND)];
  if (!bands.length) return null;
  const m = bands[0], head = t.slice(0, m.index), more = bands.length > 1;
  const rest = t.slice(m.index + m[0].length);
  if (/^[^0-9、。]{0,8}(?:清掃|休止|停止|利用不可|以外|除く)/.test(rest)) return null;
  // 「7:00〜10:00／15:00〜24:00」のように、同じ日に2回に分かれて開く施設は、1本の帯では表せない
  if (/^(?:[(（][^)）]*[)）])*[、／/・,と&]*(?:と|及び)?\d{1,2}(?::\d{2}|時)/.test(rest)) return null;
  // 宿泊者だけ・岩盤浴だけ・季節の時間などを「施設の営業時間」と言わないため、前置きが下の言葉だけのときに限る
  if (head.replace(/平日|毎日|営業時間|営業|温浴施設|温浴|日帰り入浴|日帰り温泉|日帰り|入浴時間|入浴|通常|浴場|施設|サウナ|午前|月曜?日?~金曜?日?|月~金|は|・|:|【|】|\[|\]|\(|\)|（|）|※|■|◆|●/g, "")) return null;
  const weekday = /平日|月~金|月曜?日?~金/.test(head);
  // 帯が2つ以上：先頭が平日なら平日の時間として使う。昼と夜の入れ替え制・時間枠などは出さない
  if (more && !weekday && !/^[^/／、]*(?:\(|（)?[^/／、]*(?:土|日|祝)/.test(t.slice(m.index + m[0].length))) return null;
  const mins = (x, y) => (x ? Number(x) : y === "半" ? 30 : y ? parseInt(y, 10) : 0) / 60;
  const from = Number(m[1]) + mins(m[2], m[3]);
  let to = Number(m[5]) + mins(m[6], m[7]);
  if (/午後/.test(m[4] || "") && to < 12) to += 12;
  if (/深夜/.test(m[4] || "") && to === 12) to = 24;
  if (to <= from) to += 24;
  if (from < 0 || from >= 24 || to - from < 1 || to - from > 24 || to > 34) return null;
  return { from, to, more, weekday, text: row.value };
}
/** サウナ室と水風呂の温度。範囲は両端を残す */
export function temps(evidence) {
  const t = z2h((evidence?.facts || []).filter((r) => /設備|サウナ|水風呂|温度|浴場/.test(r.label)).map((r) => `${r.label}:${r.value}`).join("\n"));
  const read = (re, lo, hi) => {
    const m = t.match(re);
    if (!m) return null;
    const a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
    return a >= lo && b <= hi && b >= a && b - a <= 25 ? [a, b] : null;
  };
  const N = "(\\d{1,3})(?:\\.\\d)?(?:℃|度|°C)?(?:~(\\d{1,3})(?:\\.\\d)?)?(?:℃|度|°C)";
  const sauna = read(new RegExp(`(?:高温サウナ|ドライサウナ|フィンランド式[^。、\\n]{0,12}サウナ|サウナ(?:室|ルーム)?)(?:の温度|の室温|の設定温度|は|が|:|：|（|\\(|約|温度|室温|設定|平均|[^。、\\n0-9水]){0,10}${N}`), 60, 120);
  const water = read(new RegExp(`水風呂(?:の温度|の水温|は|が|:|：|（|\\(|約|水温|温度|通年|平均|[^。、\\n0-9サ]){0,10}${N}`), 5, 26);
  return sauna || water ? { sauna, water } : null;
}
const clock = (h) => { if (h === 24) return "24:00"; const n = h % 24, m = Math.round((n % 1) * 60); return `${h >= 24 ? "翌" : ""}${Math.floor(n)}:${String(m).padStart(2, "0")}`; };
const span = ([a, b], u) => (a === b ? `${a}${u}` : `${a}〜${b}${u}`);

/** 県ごとの料金の並び（比べる相手）を先に作る */
export function buildPriceIndex(facilities, getEvidence) {
  const by = new Map();
  for (const f of facilities) {
    if (f.status) continue;
    const p = adultPrice(getEvidence(f));
    if (p === null) continue;
    if (!by.has(f.prefecture)) by.set(f.prefecture, []);
    by.get(f.prefecture).push(p);
  }
  for (const list of by.values()) list.sort((a, b) => a - b);
  return by;
}

function priceFigure(price, list, pref) {
  const mid = median(list), lo = list[0], hi = list[Math.floor(list.length * 0.95)] || list.at(-1), x = (v) => 20 + (Math.min(Math.max(v, lo), hi) - lo) / Math.max(1, hi - lo) * 560;
  const dots = list.filter((v) => v <= hi), seen = new Map();
  const marks = dots.map((v) => { const k = Math.round(x(v) / 9); const n = seen.get(k) || 0; seen.set(k, n + 1); return n < 6 ? `<circle cx="${(k * 9).toFixed(0)}" cy="${98 - n * 9}" r="3.6"/>` : ""; }).join("");
  const at = x(price), clampX = (v, m) => Math.min(600 - m, Math.max(m, v)).toFixed(1);
  return `<svg viewBox="0 0 600 162" role="img" aria-label="${esc(pref)}で大人料金を確認できた${list.length}施設の中での位置。この施設は${yen(price)}、真ん中は${yen(mid)}"><g class="fi-dots">${marks}</g><path class="fi-axis" d="M14 106h572"/><path class="fi-mid" d="M${x(mid).toFixed(1)} 50v62"/><text class="fi-s" x="${clampX(x(mid), 100)}" y="43" text-anchor="middle">真ん中 ${yen(mid)}</text><path class="fi-me" d="M${at.toFixed(1)} 106l-10 18h20z"/><text class="fi-b" x="${clampX(at, 90)}" y="153" text-anchor="middle">ここ ${yen(price)}</text><text class="fi-s" x="14" y="20">安い</text><text class="fi-s" x="586" y="20" text-anchor="end">高い</text></svg>`;
}
function hoursFigure(h) {
  const x = (v) => 20 + (v / 24) * 560, bars = h.all ? [[0, 24]] : h.to > 24 ? [[h.from, 24], [0, h.to - 24]] : [[h.from, h.to]];
  return `<svg viewBox="0 0 600 94" role="img" aria-label="営業時間の帯。${h.all ? "24時間" : `${clock(h.from)}から${clock(h.to)}まで`}"><rect class="fi-night" x="20" y="30" width="560" height="30" rx="4"/>${bars.map(([a, b]) => `<rect class="fi-open" x="${x(a).toFixed(1)}" y="30" width="${(x(b) - x(a)).toFixed(1)}" height="30" rx="4"/>`).join("")}${[0, 6, 12, 18, 24].map((v) => `<path class="fi-axis" d="M${x(v)} 62v6"/><text class="fi-s" x="${x(v)}" y="85" text-anchor="${v === 0 ? "start" : v === 24 ? "end" : "middle"}">${v}時</text>`).join("")}<text class="fi-b" x="20" y="21">${h.all ? "24時間" : `${clock(h.from)}〜${clock(h.to)}`}</text></svg>`;
}
function tempFigure(t) {
  const x = (v) => 20 + (v / 120) * 560, mark = (r, cls, name) => `<rect class="${cls}" x="${x(r[0]).toFixed(1)}" y="34" width="${Math.max(9, x(r[1]) - x(r[0])).toFixed(1)}" height="26" rx="4"/><text class="fi-b" x="${Math.min(500, Math.max(100, (x(r[0]) + x(r[1])) / 2)).toFixed(1)}" y="24" text-anchor="middle">${name} ${span(r, "℃")}</text>`;
  return `<svg viewBox="0 0 600 94" role="img" aria-label="${[t.sauna && `サウナ室 ${span(t.sauna, "℃")}`, t.water && `水風呂 ${span(t.water, "℃")}`].filter(Boolean).join("、")}"><rect class="fi-night" x="20" y="38" width="560" height="18" rx="9"/>${t.water ? mark(t.water, "fi-water", "水風呂") : ""}${t.sauna ? mark(t.sauna, "fi-hot", "サウナ室") : ""}${[0, 20, 40, 60, 80, 100, 120].map((v) => `<text class="fi-s" x="${x(v)}" y="82" text-anchor="${v === 0 ? "start" : v === 120 ? "end" : "middle"}">${v}</text>`).join("")}</svg>`;
}

/** 施設1件ぶんの読み取り。答え（よくある質問）にも使う */
export function insightOf(facility, evidence, ctx) {
  const price = facility.status ? null : adultPrice(evidence), hours = openHours(evidence), temp = temps(evidence);
  const list = ctx.prices.get(facility.prefecture) || [], pref = facility.prefecture;
  const out = { price, hours, temp, lines: [], faq: [] };
  if (price !== null && list.length >= 8) {
    const mid = median(list), diff = price - mid, below = list.filter((v) => v < price).length;
    out.priceSay = diff === 0 ? `大人${yen(price)}。${pref}で料金を確認できた${list.length}施設の、ちょうど真ん中です。` : `大人${yen(price)}。${pref}で料金を確認できた${list.length}施設の真ん中（${yen(mid)}）より${yen(Math.abs(diff))}${diff < 0 ? "安い" : "高い"}。安い順では${below + 1}番目です。`;
    if (saunaExtra(evidence)) out.priceSay += "サウナは別の料金が書かれているので、料金の欄も確認してください。";
    out.lines.push(out.priceSay);
    out.faq.push([`${facility.name}の料金は高い？安い？`, `${out.priceSay}料金は曜日や時間帯で変わることがあります。`]);
  }
  if (hours) {
    const long = hours.to - hours.from;
    out.hoursSay = hours.all ? "24時間営業です。清掃などで浴場に入れない時間がある施設もあります。" : `${hours.weekday ? "平日は" : ""}${clock(hours.from)}に開き、${clock(hours.to)}に閉まります（${Number.isInteger(long) ? long : long.toFixed(1)}時間）。${hours.to > 24 ? "日付が変わっても入れます。" : hours.from <= 7 ? "朝から入れます。" : hours.to >= 23 ? "仕事帰りにも寄りやすい時間です。" : hours.to <= 19 ? "夜は早めに閉まるので、昼に行くのが安心です。" : ""}`;
    out.lines.push(out.hoursSay);
    out.faq.push([`${facility.name}は何時まで？`, `${hours.all ? "24時間営業です。" : `${hours.weekday ? "平日は" : ""}${clock(hours.to)}までです。`}${hours.more ? "曜日で時間が変わるので、営業時間の欄も見てください。" : "最終受付は閉店より早いことがあります。"}`]);
  }
  if (temp) {
    const gap = temp.sauna && temp.water ? temp.sauna[0] - temp.water[1] : null;
    out.tempSay = `${temp.sauna ? `サウナ室は${span(temp.sauna, "℃")}。${temp.sauna[1] >= 95 ? "熱さをしっかり感じる温度です。" : temp.sauna[1] >= 80 ? "多くの施設で見かける温度です。" : "長めに座りやすい、おだやかな温度です。"}` : ""}${temp.water ? `水風呂は${span(temp.water, "℃")}。${temp.water[0] <= 14 ? "かなり冷たいので、初めての人は足からゆっくり。" : temp.water[0] <= 18 ? "きりっと冷えます。" : "冷たすぎず、初めてでも入りやすい温度です。"}` : ""}${gap ? `温度差は約${gap}℃です。` : ""}`;
    out.lines.push(out.tempSay);
    if (temp.sauna) out.faq.push([`${facility.name}のサウナは何度？`, `サウナ室は${span(temp.sauna, "℃")}${temp.water ? `、水風呂は${span(temp.water, "℃")}` : ""}です（公式情報で確認した値）。日によって変わることがあります。`]);
  }
  return out;
}

const FEATURES = [
  ["水風呂", /水風呂/, "M4 14c2 0 2-1.6 4-1.6S10 14 12 14s2-1.6 4-1.6S18 14 20 14M4 18.5c2 0 2-1.6 4-1.6s2 1.6 4 1.6 2-1.6 4-1.6 2 1.6 4 1.6M12 3v6M9.5 6.5 12 9l2.5-2.5"],
  ["外気浴", /外気浴|外気あり|休憩スペース[^。]{0,6}屋外|ととのい(?:スペース|イス|椅子)|外気スペース/, "M3 9h11a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h8"],
  ["ロウリュ", /ロウリュ|アウフグース|熱波/, "M8 4c-2 2 2 3 0 6M12 4c-2 2 2 3 0 6M16 4c-2 2 2 3 0 6M5 14h14l-1.5 6h-11z"],
  ["露天風呂", /露天/, "M12 3l-5 6h10zM4 14h16c0 4-3 6-8 6s-8-2-8-6z"],
  ["天然温泉", /天然温泉|源泉|泉質|温泉付き|かけ流し|掛け流し/, "M8 4c-1.5 2 1.5 3.5 0 6M12 3c-1.5 2 1.5 4 0 7M16 4c-1.5 2 1.5 3.5 0 6M5 12c-3 4 1 8 7 8s10-4 7-8"],
  ["宿泊", /宿泊可|チェックイン|1泊|客室|ホテル|旅館|カプセル/, "M3 18v-9M3 15h18v3M21 15v-2.5a3 3 0 0 0-3-3h-7V15M7 12.2a1.6 1.6 0 1 0 0-.1"],
  ["個室・貸切", /個室|貸切|貸し切り|家族風呂|家族湯/, "M6 21V4h12v17M4 21h16M14.5 12.5v.1"],
  ["駐車場", /駐車場/, "M5 3h14v18H5zM10 17V7h3a3 3 0 0 1 0 6h-3"],
];
/** 設備の有無。「あり」と書かれているものだけに印を付ける（書かれていない＝無い、とは言わない） */
export function featureList(facility, evidence, verified) {
  const text = [...(verified || []), ...(evidence?.facts || []).filter((r) => !/利用条件|住所|アクセス/.test(r.label) || /駐車/.test(r.value)).map((r) => `${r.label} ${r.value}`)].join("\n");
  return FEATURES.map(([name, re, icon]) => {
    const g = new RegExp(re.source, "g");
    let on = false;
    for (const m of text.matchAll(g)) if (!/^[^。、\n]{0,8}(?:なし|無し|無い|ない|ありません|なく|休止|終了|廃止|禁止)/.test(text.slice(m.index + m[0].length))) { on = true; break; }
    return { name, icon, on };
  });
}
const featureGrid = (list) => `<ul class="fi-feat">${list.map((f) => `<li class="${f.on ? "is-on" : ""}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${f.icon}"/></svg><b>${f.name}</b><small>${f.on ? "あり" : "記載なし"}</small></li>`).join("")}</ul>`;

/** 近くの施設：料金・営業時間・距離を1つの表で並べる */
export function nearbyTable(facility, self, nearby, ctx) {
  const rows = nearby.map(({ facility: f, km }) => { const e = ctx.evidence(f), h = openHours(e), p = adultPrice(e); return { f, km, h, p }; });
  if (!rows.some((r) => r.p !== null || r.h)) return "";
  const far = nearby.every((r) => r.km === null);
  const cell = (r) => `<td>${r.p === null ? "未確認" : yen(r.p)}</td><td>${r.h ? (r.h.all ? "24時間" : `${clock(r.h.from)}〜${clock(r.h.to)}`) : "未確認"}</td>`;
  return `<div class="fi-scroll"><table class="fi-table"><thead><tr><th scope="col">施設</th>${far ? "" : '<th scope="col">距離</th>'}<th scope="col">大人料金</th><th scope="col">営業時間</th></tr></thead><tbody><tr class="is-me"><th scope="row">${esc(facility.name)}</th>${far ? "" : "<td>ここ</td>"}${cell({ p: self.price, h: self.hours })}</tr>${rows.map((r) => `<tr><th scope="row"><a href="/facility/${encodeURIComponent(r.f.id)}/">${esc(r.f.name)}</a></th>${far ? "" : `<td>${r.km.toFixed(1)}km</td>`}${cell(r)}</tr>`).join("")}</tbody></table></div>`;
}

export function insightHtml(facility, info, ctx, nearby = [], verified = []) {
  const evidence = ctx.evidence(facility), list = ctx.prices.get(facility.prefecture) || [], parts = [];
  const feats = featureList(facility, evidence, verified), on = feats.filter((f) => f.on).map((f) => f.name);
  if (on.length >= 1) parts.push(`<figure class="fi-wide"><figcaption>どんな設備がある？</figcaption>${featureGrid(feats)}<p>${esc(facility.name)}で掲載を確認できた設備は、${on.join("、")}です。「記載なし」は、設備が無いという意味ではありません。</p></figure>`);
  if (info.priceSay) parts.push(`<figure><figcaption>料金は、${esc(facility.prefecture)}の中で高い？安い？</figcaption>${priceFigure(info.price, list, facility.prefecture)}<p>${esc(info.priceSay)}</p></figure>`);
  if (info.hours) parts.push(`<figure><figcaption>何時から何時まで？</figcaption>${hoursFigure(info.hours)}<p>${esc(info.hoursSay)}${info.hours.more ? "曜日などで時間が変わる施設です。" : ""}</p></figure>`);
  if (info.temp) parts.push(`<figure><figcaption>どのくらい熱い？冷たい？</figcaption>${tempFigure(info.temp)}<p>${esc(info.tempSay)}</p></figure>`);
  const table = nearbyTable(facility, info, nearby, ctx);
  if (table) parts.push(`<figure class="fi-wide"><figcaption>${nearby[0].km === null ? "同じ地域の" : "近くの"}サウナとくらべる</figcaption>${table}<p>${nearby[0].km === null ? "" : "距離は地図の上での直線です。"}料金と時間は、公式情報で確認できた施設だけ数字を出しています。</p></figure>`);
  const used = [info.priceSay && "料金は大人1人・平日（または最初に書かれている額）", info.temp?.sauna && "温度は最初に書かれているサウナ室の値"].filter(Boolean).join("、");
  return parts.length ? `<section class="fi" aria-label="図で見る"><h2 class="facility-h3"><span class="facility-h3-title">図で見る</span><span class="facility-h3-label" aria-hidden="true">AT A GLANCE</span></h2><div class="fi-grid">${parts.join("")}</div>${used ? `<p class="fi-note">${used}です。</p>` : ""}</section>` : "";
}

/** 会員制が中心のジム・フィットネス。日帰りで入れる施設とはくらべない */
export const isGym = (f) => /FIT[-‐ ]?EASY|JOYFIT|ジョイフィット|エニタイム|ANYTIME|ゴールドジム|コナミスポーツ|ティップネス|メガロス|セントラル(?:スポーツ|フィットネス|ウェルネス)|スポーツクラブ|フィットネス|スポーツジム|ホリデイスポーツ|アクトス|東急スポーツオアシス|NAS(?![A-Za-z])|ジェクサー|ルネサンス|24GYM|GYM/i.test(f.name);

/** 県・市区のページの「図で見る」：安い施設・遅くまで開いている施設・設備の数 */
export function groupInsightHtml(name, facilities, ctx, verifiedOf) {
  const open = facilities.filter((f) => !f.status && !isGym(f)), rows = open.map((f) => { const e = ctx.evidence(f); return { f, p: adultPrice(e), h: openHours(e), extra: saunaExtra(e) }; });
  const parts = [], used = [], link = (f) => `<a href="/facility/${encodeURIComponent(f.id)}/">${esc(f.name)}</a>`;
  const bars = (list, max) => `<ol class="fi-bars">${list.map(([label, value, v]) => `<li>${label}<b>${value}</b><i style="width:${Math.max(3, Math.round((v / max) * 100))}%"></i></li>`).join("")}</ol>`;
  const priced = rows.filter((r) => r.p !== null).sort((a, b) => a.p - b.p || a.f.name.localeCompare(b.f.name, "ja"));
  if (priced.length >= 5) {
    const mid = median(priced.map((r) => r.p)), five = priced.slice(0, 5);
    parts.push(`<figure><figcaption>大人料金が安い施設は？</figcaption>${bars([...five.map((r) => [link(r.f), yen(r.p) + (r.extra ? "＋サウナ" : ""), r.p]), [`<span>${esc(name)}の真ん中</span>`, yen(mid), mid]], Math.max(mid, five.at(-1).p))}<p>${esc(name)}で大人料金を確認できたのは${priced.length}施設で、真ん中は${yen(mid)}です。${five.some((r) => r.extra) ? "「＋サウナ」は、サウナに別の料金がかかる施設です。" : ""}</p></figure>`);
    used.push("料金は大人1人・平日（または最初に書かれている額）");
  }
  const timed = rows.filter((r) => r.h).map((r) => ({ ...r, end: r.h.all ? 99 : r.h.to })).sort((a, b) => b.end - a.end || a.f.name.localeCompare(b.f.name, "ja"));
  if (timed.length >= 5) {
    const five = timed.slice(0, 5), all = timed.filter((r) => r.h.all).length, late = timed.filter((r) => !r.h.all && r.end >= 24).length, early = timed.filter((r) => !r.h.all && r.h.from <= 7).length;
    parts.push(`<figure><figcaption>夜おそくまで入れる施設は？</figcaption>${bars(five.map((r) => [link(r.f), r.h.all ? "24時間" : `${clock(r.h.to)}まで`, r.h.all ? 34 : r.h.to]), 34)}<p>営業時間を確認できた${timed.length}施設のうち、24時間営業は${all}施設、深夜0時以降まで開いているのは${late}施設、朝7時までに開くのは${early}施設です。</p></figure>`);
  }
  const count = new Map();
  for (const f of open) for (const x of featureList(f, ctx.evidence(f), verifiedOf(f))) if (x.on) count.set(x.name, (count.get(x.name) || 0) + 1);
  const feats = [...count].sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (feats.length >= 3 && feats[0][1] >= 3) parts.push(`<figure><figcaption>どんな設備の施設が多い？</figcaption>${bars(feats.map(([n, c]) => [`<span>${n}</span>`, `${c}施設`, c]), feats[0][1])}<p>設備の記載を確認できた施設の数です。記載がない施設に、設備が無いという意味ではありません。</p></figure>`);
  return parts.length ? `<section class="fi fi-group" aria-label="図で見る"><h2 class="facility-h3"><span class="facility-h3-title">図で見る、${esc(name)}のサウナ</span></h2><div class="fi-grid">${parts.join("")}</div><p class="fi-note">${used.length ? used.join("、") + "です。" : ""}会員制が中心のジム・フィットネスは入れていません。訪問前に、公式サイトで最新の料金と時間を確かめてください。</p></section>` : "";
}
