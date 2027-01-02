// 条件から探すページ（/find/<条件>/ と /find/<条件>/<県>/）。2027-01-02
// 掲載の根拠は、施設ごとに公式情報で確かめた事実（facility-evidence.js）だけ。本文にある言葉が確認できた施設を並べ、その文をそのまま見せる。
// 件数が少ない県のページは作らず、全国のページで受ける（内容の薄いページを増やさない）。
export const FIND_MIN = 5;
const NEG = /なし|ありません|無し|ない(?!風呂)|休止|中止|終了|廃止|撤去|撤廃|故障|利用不可|使用不可|使えない/;
const clean = (value) => String(value || "").normalize("NFKC").replace(/\s+/g, " ").trim();
// 文や区切りごとに分け、言葉が出てくる部分だけを根拠として見せる
const clauses = (value) => clean(value).split(/(?<=。)|\/|;|\n|※/).map((part) => part.replace(/^[。、\s]+|[。\s]+$/g, "")).filter(Boolean);

export const FINDS = [
  { key: "tattoo", label: "タトゥーOKのサウナ", h: "タトゥーOKのサウナ・温泉", group: "入り方・ルールで探す", ask: "タトゥーがあっても入れるサウナは？", tattoo: true, guide: ["36", "タトゥーがあってもサウナに入れる？施設ルールの確かめ方"],
    note: "ルールは変わることがあります。行く前に、施設の公式サイトか電話で確かめてください。" },
  { key: "private", label: "個室サウナ", h: "個室サウナ", group: "入り方・ルールで探す", ask: "個室サウナがある施設は？", re: /個室(?:型|の|プライベート|セルフ)?[^。、]{0,6}サウナ|サウナ[^。、]{0,8}個室|プライベートサウナ|完全個室/, nameRe: /個室|プライベート|private/i, guide: ["56", "個室サウナが初めての人へ：予約の取り方・当日の流れ・キャンセル料"], note: "個室は予約が必要な施設がほとんどです。時間に着替えが含まれるか、男女で使えるかも先に確かめます。" },
  { key: "reserve", label: "貸切サウナ", h: "貸切サウナ", group: "入り方・ルールで探す", ask: "貸切にできるサウナは？", re: /貸し?切り?(?!風呂|露天|湯)[^。、・風湯]{0,12}サウナ|サウナ[^。、・風湯]{0,10}貸し?切(?!風呂|露天|湯)|プライベートサウナ|完全貸し?切|(?:一|1)棟貸/, guide: ["125", "貸切サウナの予約前チェック：人数・時間・持ち込み"], note: "料金は1人あたりか、1組あたりかで変わります。人数と時間をそろえて見比べます。" },
  { key: "mixed", label: "男女で入れるサウナ", h: "男女で一緒に入れるサウナ（カップル・家族）", short: "男女で入れるサウナ", group: "入り方・ルールで探す", ask: "カップルや家族で一緒に入れるサウナは？", re: /男女(?:共用|一緒|兼用|混浴|で(?:の)?(?:利用|一緒)|とも水着|水着)|混浴サウナ|サウナ[^。]*混浴|カップル/, no: /岩盤浴(?![^。]*サウナ)|食事|客室数/, guide: ["59", "男女共用サウナは水着で入る？服装のルールと持ち物"], note: "水着や館内着が必要な施設と、貸切の個室で使う施設があります。" },
  { key: "stay", label: "泊まれるサウナ", h: "泊まれるサウナ・サウナ付きの宿", group: "入り方・ルールで探す", ask: "サウナに入って泊まれる宿は？", feature: "宿泊可", guide: ["86", "ホテルのサウナは宿泊者以外も使える？予約前の確認3つ"], note: "宿泊者だけが使える施設もあります。日帰りで使えるかは、利用条件の欄で確かめます。", min: 8 },
  { key: "h24", label: "24時間営業のサウナ", h: "24時間営業のサウナ・温浴施設", group: "時間で探す", ask: "24時間あいているサウナは？", re: /24時間(?:営業|入浴|利用|オープン|年中|OK|可)|24時間$|^24時間/, no: /ジム|チェックイン|受付|フロント|セルフ利用|会員/, lab: /営業時間|利用時間|入浴時間|設備|サウナ/, guide: ["124", "24時間サウナの使い方：仮眠・最終受付・早朝の料金"], note: "施設は24時間でも、サウナや浴場は清掃で止まる時間があります。営業時間の文を最後まで見てください。" },
  { key: "morning", label: "朝風呂・朝サウナ", h: "朝風呂・朝サウナに入れる施設", group: "時間で探す", ask: "朝から入れるサウナは？", re: /朝風呂|朝サウナ|朝湯|早朝(?!料金)/, guide: ["37", "朝サウナの入り方：何セット？出勤前に整える短い型"], note: "朝はサウナが動いていない施設もあります。風呂だけの時間かどうかを確かめます。" },
  { key: "self-loyly", label: "セルフロウリュ", h: "セルフロウリュができるサウナ", group: "サウナの種類で探す", ask: "セルフロウリュができるサウナは？", re: /セルフロウリュ/, guide: ["117", "セルフロウリュのやり方とマナー：声かけ・量・間隔"], note: "男湯だけ、女湯だけの設備もあります。" },
  { key: "auto-loyly", label: "オートロウリュ", h: "オートロウリュのあるサウナ", group: "サウナの種類で探す", ask: "オートロウリュがあるサウナは？", re: /オートロウリュ/, guide: ["81", "セルフロウリュとオートロウリュの違いとは？"], note: "何分おきに水がかかるかは、施設ごとに違います。" },
  { key: "salt", label: "塩サウナ", h: "塩サウナのある施設", group: "サウナの種類で探す", ask: "塩サウナがある施設は？", re: /塩サウナ|ソルトサウナ/, guide: ["15", "塩サウナの入り方：塩はこする？こすらない？"], note: "女湯だけ、日替わりなど、入れる条件がある施設があります。" },
  { key: "wood", label: "薪サウナ", h: "薪サウナに入れる施設", group: "サウナの種類で探す", ask: "薪サウナに入れる施設は？", feature: "薪サウナ", re: /薪(?:ストーブ|サウナ|式|で|を|の火)/, guide: ["45", "薪サウナとは？6時間かけて石を温める本場のしくみ"], note: "予約制や、季節だけの営業が多い種類です。" },
  { key: "barrel", label: "バレルサウナ", h: "バレルサウナのある施設", group: "サウナの種類で探す", ask: "バレルサウナがある施設は？", re: /バレル/, guide: ["62", "バレルサウナとは？なぜ丸い？構造と入る前の安全確認"], note: "屋外にあることが多いので、雨や雪の日の営業を確かめます。" },
  { key: "tent", label: "テントサウナ", h: "テントサウナができる場所", group: "サウナの種類で探す", ask: "テントサウナができる場所は？", re: /テントサウナ/, guide: ["16", "テントサウナの注意点：川の水風呂と薪ストーブの安全確認"], note: "水着・サンダルの持参が必要な場所が多く、天気で中止になることもあります。" },
  { key: "ganban", label: "岩盤浴とサウナ", h: "岩盤浴もサウナもある施設", group: "一緒に楽しむ", ask: "岩盤浴とサウナの両方がある施設は？", re: /岩盤浴/, guide: ["46", "岩盤浴とサウナの違い：どっちを選ぶ？温まり方・服装・時間"], note: "岩盤浴は入館料と別の料金になる施設があります。" },
  { key: "gensen", label: "源泉かけ流しとサウナ", h: "源泉かけ流しの温泉とサウナがある施設", group: "一緒に楽しむ", ask: "源泉かけ流しの温泉とサウナがある施設は？", re: /源泉(?:100%)?(?:かけ流し|掛け流し|掛流し|かけながし)/, guide: ["142", "源泉かけ流しの表示の見方：加水・加温・循環ろ過・消毒"], note: "一部の浴槽だけがかけ流しの施設もあります。" },
  { key: "cold", label: "水風呂が冷たいサウナ", h: "水風呂が冷たいサウナ（シングル・15℃以下）", short: "水風呂が冷たいサウナ", group: "温度で探す", ask: "水風呂が冷たいサウナはどこ？", temp: "cold", national: true, guide: ["61", "水風呂は何度がいい？8℃・15℃・22℃の違いと選び方"], note: "水温は季節や時間で変わります。冷たい水風呂は、汗を流して足先から短く入ります。" },
  { key: "hot", label: "100℃以上の熱いサウナ", h: "100℃以上の熱いサウナ", group: "温度で探す", ask: "100℃以上の熱いサウナはどこ？", temp: "hot", national: true, guide: ["126", "サウナの上段と下段の違い：初心者はどこに座る？"], note: "温度計の値は置き場所で変わります。息苦しさやめまいを感じたら、すぐ出てください。" },
];
export const FIND_GROUPS = [...new Set(FINDS.map((find) => find.group))];

// タトゥーの可否。書いてある文だけで分け、読み取れないものは載せない
export function tattooRule(facts) {
  let found = null;
  for (const fact of facts) {
    for (const raw of clean(fact.value).split(/(?<=。)|\n|※/)) {
      if (!/タトゥ|刺青|入れ墨|入墨/.test(raw)) continue;
      const line = raw.replace(/^[。\s]+|[。\s]+$/g, "");
      const body = line.replace(/\([^)]*(?:含|問わず)[^)]*\)/g, "").replace(/(?:ボディ?ー?ペイント|フェイクタトゥー|タトゥーシール|シール|ペイント)(?:[・、]?(?:ボディ?ー?ペイント|シール|ペイント))*(?:など|等)?(?:を|も)?含[むめみ]/g, "");
      const parts = body.split(/、(?=[^、]*(?:タトゥ|刺青|入れ墨|入墨))|(?<=(?:可|不可|断り|禁止))、/).filter((part) => /タトゥ|刺青|入れ墨|入墨|シール|カバー|隠/.test(part)).join("、") || body;
      if (/終了|廃止/.test(parts)) continue;   // 終わった取り扱いは根拠にしない
      const cond = /(?:シール|シート|カバー|テープ|サポーター|ラッシュガード|隠|覆)[^。]*(?:(?<!不)可(?!能性)|ください|限|のみ|でき(?:る|ます)|いただけ|場合|条件|除く)|(?:個室|貸切)[^。]*(?<!不)可|(?:以降|時間帯)[^。]*可/.test(parts);
      const ng = /不可|断り|お断|ご?遠慮|禁止|できない|できません|いただけません|お控え|入れない|入館を拒|入場を拒/.test(parts);
      const ok = /(?<!不)可(?!能性)|制限(?:な|を撤廃|して(?:い|お)(?:ない|りません|ません)|はな|は設けて)|[OＯ][KＫ]|(?:利用|入浴|入館|入場)(?:が)?(?:できる|できます|いただけます)|歓迎|問題な|断っていない|お断りしていない/.test(parts);
      const kind = /断(?:り|っ)して(?:い|お)(?:ない|りません)|断っていない/.test(parts) ? "ok" : cond ? "cond" : ng ? "ng" : ok ? "ok" : null;
      if (!kind) continue;
      const rank = { cond: 3, ng: 2, ok: 1 };
      if (!found || rank[kind] > rank[found.kind]) found = { kind, text: line, fact };
    }
  }
  return found;
}
function tempOf(find, facts) {
  let best = null;
  for (const fact of facts) {
    for (const line of clauses(fact.value)) {
      for (const part of line.split(/[、。]/)) {
        if (find.temp === "cold") {
          if (!(/^水風呂/.test(fact.label) || /水風呂|冷水/.test(part)) || /サウナ室|室温|ぬる湯|炭酸|高温/.test(part)) continue;
          for (const m of part.matchAll(/(?<![\d.])(\d{1,2}(?:\.\d)?)\s?(?:度|℃|°)/g)) { const t = Number(m[1]); if (t >= 2 && t <= 15 && (!best || t < best.temp)) best = { temp: t, text: line, fact }; }
        } else {
          if (!/サウナ|ストーブ/.test(part) && !/サウナ/.test(fact.label)) continue;
          if (/水風呂|テント/.test(part)) continue;
          for (const m of part.matchAll(/(?<![\d.])(\d{2,3})\s?(?:(?:度|℃|°)?\s?[〜~\-–]\s?(\d{2,3})\s?)?(?:度|℃|°)/g)) { const t = Math.max(Number(m[1]), Number(m[2] || 0)); if (t >= 100 && t <= 130 && (!best || t > best.temp)) best = { temp: t, text: line, fact }; }
        }
      }
    }
  }
  return best;
}
export function matchFind(find, facility, evidence) {
  const facts = (evidence?.facts || []).filter((fact) => String(fact.value || "").trim());
  if (find.tattoo) { const rule = tattooRule(facts); return rule && { text: rule.text, kind: rule.kind, at: rule.fact.checkedAt }; }
  if (find.temp) { const t = tempOf(find, facts); return t && { text: t.text, temp: t.temp, at: t.fact.checkedAt }; }
  const hasFeature = find.feature && (evidence?.features || []).includes(find.feature);
  let line = null;
  const word = find.re || { 宿泊可: /宿泊|客室|素泊|1泊/ }[find.feature];
  for (const fact of facts) {
    if (find.lab && !find.lab.test(fact.label)) continue;
    for (const part of clauses(fact.value)) if (word?.test(part) && !NEG.test(part) && !find.no?.test(part)) { line = { text: part, at: fact.checkedAt }; break; }
    if (line) break;
  }
  if (!line && find.nameRe?.test(facility.name)) return { text: "", at: facts[0]?.checkedAt };
  if (find.feature && !find.re) return hasFeature ? line || { text: "", at: facts[0]?.checkedAt } : null;
  return line || (hasFeature ? { text: "", at: facts[0]?.checkedAt } : null);
}

const esc = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const show = (value) => clean(value).replace(/°C/g, "℃").replace(/\(/g, "（").replace(/\)/g, "）").replace(/~/g, "〜").replace(/([ぁ-んァ-ヶ一-龠])!/g, "$1！");
const fit = (value, max) => { const text = String(value).trim(); return text.length <= max ? text : `${text.slice(0, max - 1).replace(/[、。（(][^、。（(]{0,8}$/, "")}…`; };
const KIND = [["ok", "そのまま入れると書いてある"], ["cond", "条件つきで入れる（シールで隠す・個室だけなど）"], ["ng", "利用を断っている"]];

/** ページの一覧を作る。helpers は build-seo.mjs の関数（住所の市区・料金など）を受け取る */
export function buildFindPages({ facilities, prefs, evidenceOf, cityOf, factsOf, addressOf, appUrl, breadcrumb, wrap, share, guideRoute }) {
  const pages = [], byPref = new Map();
  const data = FINDS.map((find) => {
    const hits = facilities.map((facility) => ({ facility, hit: matchFind(find, facility, evidenceOf(facility)) })).filter((row) => row.hit)
      .map((row) => ({ ...row, facts: factsOf(row.facility), city: cityOf(row.facility) }));
    const usable = find.tattoo ? hits.filter((row) => row.hit.kind !== "ng") : hits;
    const groups = prefs.map((pref) => ({ pref, rows: hits.filter((row) => row.facility.prefecture === pref.name) })).filter((group) => group.rows.length);
    const own = find.national ? [] : groups.filter((group) => (find.tattoo ? group.rows.length >= FIND_MIN && group.rows.some((row) => row.hit.kind !== "ng") : group.rows.length >= (find.min || FIND_MIN)));
    for (const group of own) { if (!byPref.has(group.pref.name)) byPref.set(group.pref.name, []); byPref.get(group.pref.name).push({ find, count: group.rows.length, route: `/find/${find.key}/${group.pref.slug}/` }); }
    return { find, hits, usable, groups, own: new Set(own.map((group) => group.pref.name)) };
  });
  const sortRows = (rows) => [...rows].sort((a, b) => b.facts.length - a.facts.length || Number(Boolean(b.hit.text)) - Number(Boolean(a.hit.text)) || a.facility.name.localeCompare(b.facility.name, "ja"));
  const item = (row, place) => `<li><strong><a href="/facility/${encodeURIComponent(row.facility.id)}/">${esc(row.facility.name)}</a></strong>${row.hit.temp ? ` <b class="find-temp">${row.hit.temp}℃</b>` : ""}${place ? ` <span>${esc(place)}</span>` : ""}${row.hit.text ? `<br><span class="find-why">${esc(fit(show(row.hit.text), 110))}</span>` : ""}${row.facts.filter(([label]) => label !== "定休日").map(([label, value]) => `<br>${label}：${esc(value)}`).join("")}</li>`;
  const list = (rows, place) => `<ul class="ssr-list area-list">${sortRows(rows).map((row) => item(row, place ? place(row) : "")).join("")}</ul>`;
  const latestOf = (rows) => rows.map((row) => String(row.hit.at || "").slice(0, 10)).filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)).sort().at(-1) || "";
  const tops = (rows, pick, n) => [...rows.reduce((map, row) => { const key = pick(row); return key ? map.set(key, (map.get(key) || 0) + 1) : map; }, new Map())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja")).slice(0, n);
  const n = (rows, kind) => rows.filter((row) => row.hit.kind === kind).length;
  const jsonOf = (name, route, rows, trail) => JSON.stringify({ "@context": "https://schema.org", "@graph": [breadcrumb([["サ印帳", `${appUrl}/`], ["条件から探す", `${appUrl}/find/`], ...trail]), { "@type": "ItemList", "@id": `${appUrl}${route}#list`, name, numberOfItems: rows.length, itemListElement: sortRows(rows).slice(0, 100).map((row, index) => ({ "@type": "ListItem", position: index + 1, name: row.facility.name, url: `${appUrl}/facility/${encodeURIComponent(row.facility.id)}/` })) }] }, null, 2);
  const guideLink = (find) => { const route = guideRoute(find.guide[0]); return route ? `<p class="find-guide"><a href="${esc(route)}">${esc(find.guide[1])}</a></p>` : ""; };
  const short = (find) => find.short || find.label;
  const chips = (rows) => `<ul class="find-chips">${rows.map(([href, name, count, now]) => `<li>${now ? `<b aria-current="page">${esc(name)}<small>${count}</small></b>` : `<a href="${href}">${esc(name)}<small>${count}</small></a>`}</li>`).join("")}</ul>`;
  const caution = "<p><small>サ印帳が公式サイトなどで確かめた文だけを根拠に載せています。載っていない施設に設備が無い、という意味ではありません。料金や営業時間は変わるので、行く前に施設のページから公式サイトを確かめてください。</small></p>";

  for (const { find, hits, usable, groups, own } of data) {
    const base = `/find/${find.key}/`, latest = latestOf(hits), nation = tops(usable, (row) => row.facility.prefecture, 3);
    const where = nation.map(([name, count]) => `${name}（${count}件）`).join("、"); 
    const cold = find.temp === "cold", body = [];
    let title, answer;
    if (find.tattoo) { title = `タトゥーOKのサウナ・温泉【全国${usable.length}件】隠せば入れる施設も公式の文で確認`; answer = `公式の案内で、そのまま入れると確かめられたのは${n(hits, "ok")}件、シールで隠す・個室だけなど条件つきが${n(hits, "cond")}件です。反対に、利用を断っている施設は${n(hits, "ng")}件ありました。`; }
    else if (find.temp) { const edge = [...hits].sort((a, b) => (cold ? 1 : -1) * (a.hit.temp - b.hit.temp))[0]; const sub = hits.filter((row) => (cold ? row.hit.temp < 10 : row.hit.temp >= 110)).length; title = cold ? `水風呂が冷たいサウナ【全国${hits.length}件】シングル（10℃未満）は${sub}件` : `100℃以上の熱いサウナ【全国${hits.length}件】110℃以上は${sub}件`; answer = `公式などの表示で${cold ? "15℃以下の水風呂" : "100℃以上のサウナ"}を確かめられたのは${hits.length}件です。${cold ? "10℃未満（シングル）" : "110℃以上"}は${sub}件で、いちばん${cold ? "低い" : "高い"}表示は${edge.facility.name}の${edge.hit.temp}℃でした。`; }
    else { title = `${short(find)}の全国一覧【${hits.length}件】都道府県別に料金・営業時間を比較`; answer = `${find.h}は、全国で${hits.length}件を確かめています。多いのは${where}です。`; }
    if (find.temp) {
      const steps = cold ? [["10℃未満（シングル）", (t) => t < 10], ["10℃〜12℃台", (t) => t >= 10 && t < 13], ["13℃〜15℃", (t) => t >= 13]] : [["120℃以上", (t) => t >= 120], ["110℃〜119℃", (t) => t >= 110 && t < 120], ["100℃〜109℃", (t) => t < 110]];
      for (const [name, test] of steps) { const rows = hits.filter((row) => test(row.hit.temp)).sort((a, b) => (cold ? 1 : -1) * (a.hit.temp - b.hit.temp)); if (rows.length) body.push(`<h2>${name}（${rows.length}件）</h2><ul class="ssr-list area-list">${rows.map((row) => item(row, `${row.facility.prefecture}${row.city}`)).join("")}</ul>`); }
    } else {
      if (own.size) body.push(`<h2>都道府県から選ぶ</h2>${chips(groups.filter((group) => own.has(group.pref.name)).sort((a, b) => b.rows.length - a.rows.length).map((group) => [`${base}${group.pref.slug}/`, group.pref.name, find.tattoo ? group.rows.filter((row) => row.hit.kind !== "ng").length : group.rows.length]))}`);
      if (find.tattoo) for (const [kind, name] of KIND.slice(0, 2)) body.push(`<h2>${name}施設（${n(hits, kind)}件）</h2>${list(hits.filter((row) => row.hit.kind === kind), (row) => `${row.facility.prefecture}${row.city}`)}`);
      else {
        // 県のページがある県は、上の札から進んでもらい、ここでは1県1件ずつ見本を出す。県のページが無い県は全部のせる
        const picks = groups.filter((group) => own.has(group.pref.name)).sort((x, y) => y.rows.length - x.rows.length).map((group) => sortRows(group.rows)[0]).slice(0, 18);
        if (picks.length) body.push(`<h2>料金や時間まで分かる施設の例（都道府県から1件ずつ）</h2><ul class="ssr-list area-list">${picks.map((row) => item(row, `${row.facility.prefecture}${row.city}`)).join("")}</ul>`);
        const rest = groups.filter((group) => !own.has(group.pref.name));
        if (rest.length) body.push(`<h2>そのほかの都道府県（${rest.reduce((sum, group) => sum + group.rows.length, 0)}件）</h2><ul class="ssr-list area-list">${rest.flatMap((group) => sortRows(group.rows)).map((row) => item(row, `${row.facility.prefecture}${row.city}`)).join("")}</ul>`);
      }
    }
    const others = data.filter((other) => other.find !== find).map((other) => [`/find/${other.find.key}/`, short(other.find), other.usable.length]);
    pages.push({ route: base, title: `${title} | サ印帳`, description: fit(`${answer}${latest ? `最新の確認日は${latest}。` : ""}根拠にした公式の文、料金、営業時間を並べて見比べられます。${find.note}`, 158), html: wrap(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › <a href="/find/">条件から探す</a> › ${esc(short(find))}</nav>
    <p class="eyebrow">FIND</p>
    <h1>${esc(find.h)}</h1>
    <div class="guide-ask"><p class="guide-ask-q">${esc(find.ask)}</p><p class="guide-ask-a">${esc(answer)}</p></div>
    <p>${esc(find.note)}${latest ? `最新の確認日は<time datetime="${latest}">${latest}</time>です。` : ""}</p>
    ${guideLink(find)}
    ${body.join("\n")}
    <h2>ほかの条件で探す</h2>${chips(others)}
    ${caution}
    ${share(`${find.h}の一覧`, `${appUrl}${base}`)}
  `, { jsonLd: jsonOf(find.h, base, usable, [[short(find), `${appUrl}${base}`]]) }) });

    for (const group of groups.filter((entry) => own.has(entry.pref.name))) {
      const { pref, rows } = group, route = `${base}${pref.slug}/`, good = find.tattoo ? rows.filter((row) => row.hit.kind !== "ng") : rows;
      const cities = tops(good, (row) => row.city, 3), day = latestOf(rows), priced = good.filter((row) => row.facts.some(([label]) => label === "料金")).length;
      const cityText = cities.map(([name, count]) => `${name}（${count}件）`).join("、");
      const t = find.tattoo ? `${pref.name}のタトゥーOKのサウナ・温泉は？入れる${good.length}件・断る${n(rows, "ng")}件` : `${pref.name}の${short(find)}${rows.length}件｜${cities.slice(0, 2).map(([name]) => name).join("・") || pref.name}${cities.length > 1 ? "など" : ""}の料金・営業時間`;
      const a = find.tattoo ? `${pref.name}で、公式の案内からタトゥーの扱いが分かったのは${rows.length}件です。そのまま入れるのは${n(rows, "ok")}件、条件つきが${n(rows, "cond")}件、断っているのが${n(rows, "ng")}件でした。`
        : `${pref.name}で${find.h.replace(/（[^）]*）/g, "")}は${rows.length}件を確かめています。${cities.length && cities[0][1] > 1 ? `多いのは${cityText}です。` : cities.length > 1 ? `${cities.map(([name]) => name).join("・")}などにあります。` : ""}${priced ? `料金まで分かるのは${priced}件です。` : ""}`;
      let inner;
      if (find.tattoo) inner = KIND.filter(([kind]) => n(rows, kind)).map(([kind, name]) => `<h2>${name}施設（${n(rows, kind)}件）</h2>${list(rows.filter((row) => row.hit.kind === kind), (row) => row.city)}`).join("");
      else {
        const map = new Map(); for (const row of rows) { const key = row.city || "そのほか"; if (!map.has(key)) map.set(key, []); map.get(key).push(row); }
        const big = [...map].filter(([key, group2]) => key !== "そのほか" && group2.length >= 2).sort((x, y) => y[1].length - x[1].length || x[0].localeCompare(y[0], "ja")), rest = [...map].filter(([key, group2]) => key === "そのほか" || group2.length < 2).flatMap(([, group2]) => group2);
        inner = `${big.map(([key, group2]) => `<h2>${esc(key)}の${esc(short(find))}（${group2.length}件）</h2>${list(group2)}`).join("")}${rest.length ? `<h2>${big.length ? `${esc(pref.name)}のほかの地域` : `${esc(pref.name)}の${esc(short(find))}`}（${rest.length}件）</h2>${list(rest, (row) => row.city)}` : ""}`;
      }
      const near = groups.filter((entry) => own.has(entry.pref.name) && entry.pref !== pref && entry.pref.region === pref.region).concat(groups.filter((entry) => own.has(entry.pref.name) && entry.pref.region !== pref.region).sort((x, y) => y.rows.length - x.rows.length)).slice(0, 10).map((entry) => [`${base}${entry.pref.slug}/`, entry.pref.name, find.tattoo ? entry.rows.filter((row) => row.hit.kind !== "ng").length : entry.rows.length]);
      const same = (byPref.get(pref.name) || []).filter((entry) => entry.find !== find).map((entry) => [entry.route, short(entry.find), entry.count]);
      pages.push({ route, title: `${t} | サ印帳`, description: fit(`${a}${day ? `最新の確認日は${day}。` : ""}根拠にした公式の文と料金・営業時間を並べています。${find.note}`, 158), html: wrap(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › <a href="/find/">条件から探す</a> › <a href="${base}">${esc(short(find))}</a> › ${esc(pref.name)}</nav>
    <p class="eyebrow">FIND</p>
    <h1>${esc(pref.name)}の${esc(find.h)}</h1>
    <div class="guide-ask"><p class="guide-ask-q">${esc(find.ask.replace(/^/, `${pref.name}で、`))}</p><p class="guide-ask-a">${esc(a)}</p></div>
    <p>${esc(find.note)}${day ? `最新の確認日は<time datetime="${day}">${day}</time>です。` : ""}</p>
    ${guideLink(find)}
    ${inner}
    ${same.length ? `<h2>${esc(pref.name)}を、ほかの条件で探す</h2>${chips(same)}` : ""}
    ${near.length ? `<h2>ほかの都道府県の${esc(short(find))}</h2>${chips(near)}` : ""}
    <p><a href="${base}">全国の${esc(short(find))}を見る</a>　<a href="/pref/${pref.slug}/">${esc(pref.name)}のサウナをすべて見る</a></p>
    ${caution}
    ${share(`${pref.name}の${find.h}`, `${appUrl}${route}`)}
  `, { jsonLd: jsonOf(`${pref.name}の${find.h}`, route, good, [[short(find), `${appUrl}${base}`], [pref.name, `${appUrl}${route}`]]) }) });
    }
  }
  const total = new Set(data.flatMap((entry) => entry.hits.map((row) => row.facility.id))).size;
  pages.unshift({ route: "/find/", title: "サウナを条件から探す｜タトゥーOK・個室・24時間・塩サウナなど17の条件 | サ印帳", description: fit(`サウナを条件から探せる一覧です。タトゥーOK、個室、貸切、男女で入れる、24時間、朝風呂、セルフロウリュ、塩サウナ、岩盤浴、水風呂の冷たさなど17の条件で、公式の案内で確かめた${total.toLocaleString("ja-JP")}件を都道府県別に並べました。料金と営業時間も見比べられます。`, 158), html: wrap(`
    <nav aria-label="パンくず"><a href="/">サ印帳</a> › 条件から探す</nav>
    <p class="eyebrow">FIND</p>
    <h1>サウナを条件から探す</h1>
    <p>ほしい条件を選ぶと、公式の案内で確かめた施設だけが都道府県別に出ます。どの文を根拠にしたかも、そのまま見られます。</p>
    ${FIND_GROUPS.map((name) => `<h2>${name}</h2><ul class="find-cards">${data.filter((entry) => entry.find.group === name).map((entry) => `<li><a href="/find/${entry.find.key}/"><b>${esc(short(entry.find)).replace(/サウナ/g, '<wbr><span class="find-nb">サウナ</span>')}</b><span>${entry.usable.length}件</span><small>${esc(entry.find.ask)}</small></a></li>`).join("")}</ul>`).join("")}
    <h2>都道府県と条件で探す</h2>
    ${[...new Set(prefs.map((pref) => pref.region))].map((region) => { const list = prefs.filter((pref) => pref.region === region && byPref.has(pref.name)); return list.length ? `<details class="find-region"><summary>${esc(region)}<span>${list.map((pref) => pref.name.replace(/[都府県]$/, "")).join("・")}</span></summary>${list.map((pref) => `<h3><a href="/pref/${pref.slug}/">${esc(pref.name)}</a></h3>${chips(byPref.get(pref.name).map((entry) => [entry.route, short(entry.find), entry.count]))}`).join("")}</details>` : ""; }).join("")}
    ${caution}
  `, { jsonLd: JSON.stringify({ "@context": "https://schema.org", "@graph": [breadcrumb([["サ印帳", `${appUrl}/`], ["条件から探す", `${appUrl}/find/`]])] }, null, 2) }) });
  // OG画像に描く材料（全国の一覧ごと。多い順に4つ。温度は施設名）
  const og = data.map((entry) => ({ key: entry.find.key, title: entry.find.h.replace(/（[^）]*）/g, ""), total: entry.usable.length, rows: entry.find.temp ? [...entry.hits].sort((a, b) => (entry.find.temp === "cold" ? 1 : -1) * (a.hit.temp - b.hit.temp)).slice(0, 4).map((row) => [row.facility.name, `${row.hit.temp}℃`, entry.find.temp === "cold" ? 20 - row.hit.temp : row.hit.temp]) : tops(entry.usable, (row) => row.facility.prefecture, 4).map(([name, count]) => [name, `${count}件`, count]) }));
  for (const page of pages) page.og = page.route.split("/")[2] || "index";
  return { pages, og, byPref, chips, counts: data.map((entry) => ({ key: entry.find.key, name: short(entry.find), count: entry.usable.length })) };
}
