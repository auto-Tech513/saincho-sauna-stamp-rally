// サウニュ〜（サウナニュース）の記事データと純関数。
// 一次情報（施設・主催者の公式発表）に基づく記事だけを置く。
// 本文はブロック配列。描画は renderNewsBlocks を SSR / SPA で共有する。

export const NEWS_CATEGORIES = {
  opening: "新店・開店",
  event: "イベント",
  renewal: "リニューアル",
  closure: "休業・閉店",
  award: "受賞・発表",
};

export function newsCategoryLabel(category) {
  return NEWS_CATEGORIES[category] || "ニュース";
}

export function escapeNewsHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// 本文に書かれた URL・サイト内のパスを、押せるリンクにする（2026-12-30）。
// 記事のパスは、その記事が何の記事か分かる短い題名で見せる。URL の無い文はこれまでと同じ出力。
const NEWS_LINK_RE = /(https?:\/\/[\w./?=&%#~+-]*[\w/]|\/(?:news|guide|facility|area)\/[^\s、。）)「」]+?\/(?=[^\w%-]|$))/;
function newsLinkLabel(path) {
  const found = path.startsWith("/news/") ? SAUNA_NEWS.find((article) => `/news/${article.slug}/` === path) : null;
  if (!found) return path.startsWith("/news/") ? "記事を開く" : "ページを開く";
  return String(found.searchTitle || found.title).split("｜")[0];
}
export function linkNewsText(text) {
  const parts = String(text ?? "").split(NEWS_LINK_RE);
  return parts.map((part, index) => {
    if (index % 2 === 0) return escapeNewsHtml(part);
    if (part.startsWith("/")) return `<a class="news-inline-link" href="${escapeNewsHtml(part)}">${escapeNewsHtml(newsLinkLabel(part))}</a>`;
    return `<a class="news-inline-link" href="${escapeNewsHtml(part)}" target="_blank" rel="noopener noreferrer">${escapeNewsHtml(part.replace(/^https?:\/\/(?:www\.)?/, "").split("/")[0])}</a>`;
  }).join("");
}

// 公開対象の記事を公開日の新しい順に返す（同日は slug 昇順）。
export function getPublishedNews(articles, today) {
  const todayText = today || new Date().toISOString().slice(0, 10);
  return articles
    .filter((article) => article.status === "published" && article.publishedAt <= todayText)
    .slice()
    .sort((a, b) => (a.publishedAt === b.publishedAt
      ? a.slug.localeCompare(b.slug)
      : b.publishedAt.localeCompare(a.publishedAt)));
}

// 厚み判定用の本文テキスト量（見出しを除く本文ブロックの文字数）。
export function newsBodyTextLength(article) {
  let length = 0;
  for (const block of article.body || []) {
    if (block.type === "p") length += String(block.text || "").length;
    if (block.type === "list") length += (block.items || []).reduce((sum, item) => sum + String(item).length, 0);
    if (block.type === "table") {
      length += (block.head || []).reduce((sum, cell) => sum + String(cell).length, 0);
      length += (block.rows || []).reduce((sum, row) => sum + row.reduce((s, cell) => s + String(cell).length, 0), 0);
    }
    if (block.type === "factbox") {
      length += String(block.title || "").length;
      length += (block.rows || []).reduce((sum, row) => sum + String(row.label || "").length + String(row.value || "").length, 0);
    }
  }
  return length;
}

export function countNewsH2(article) {
  return (article.body || []).filter((block) => block.type === "h2").length;
}

export function hasNewsFigureBlock(article) {
  return (article.body || []).some((block) => block.type === "table" || block.type === "factbox" || block.type === "figure");
}

// ブロック配列を HTML にする。figure の src は /assets/news/ 配下のみ許可する。
// options.h2IdPrefix を渡すと h2 に連番 id（目次アンカー用）を付ける。
export function renderNewsBlocks(blocks, options = {}) {
  const html = [];
  let h2Index = 0;
  for (const block of blocks || []) {
    if (block.type === "p") {
      html.push(`<p>${linkNewsText(block.text)}</p>`);
    } else if (block.type === "h2") {
      h2Index += 1;
      const idAttr = options.h2IdPrefix ? ` id="${options.h2IdPrefix}${h2Index}"` : "";
      html.push(`<h2${idAttr}>${escapeNewsHtml(block.text)}</h2>`);
    } else if (block.type === "list") {
      html.push(`<ul>${(block.items || []).map((item) => `<li>${linkNewsText(item)}</li>`).join("")}</ul>`);
    } else if (block.type === "table") {
      // 3列以上の表は、スマホでは1行を1枚のカードにして「項目名：内容」で見せる（styles.css の .news-table--cards）。
      // 表として読み上げられるよう role を付ける
      const labels = block.head || [];
      const columns = Math.max(labels.length, ...(block.rows || []).map((row) => row.length), 0);
      const cards = labels.length >= 3 && columns >= 3;
      // カードの項目名は短く（「大晦日（12月31日）」→「大晦日」。省いた分は表の見出しに残る）
      const shortLabel = (label) => { const text = String(label || ""); const short = text.replace(/（[^（）]*）$/, ""); return text.length > 6 && short.length >= 2 ? short : text; };
      const role = (name) => (cards ? ` role="${name}"` : "");
      const head = labels.map((cell) => `<th scope="col"${role("columnheader")}>${escapeNewsHtml(cell)}</th>`).join("");
      const rows = (block.rows || []).map((row) => `<tr${role("row")}>${row.map((cell, index) => `<td${role("cell")}${cards && index ? ` data-label="${escapeNewsHtml(shortLabel(labels[index]))}"` : ""}>${escapeNewsHtml(cell)}</td>`).join("")}</tr>`).join("");
      html.push(`<figure class="news-table-wrap">${block.caption ? `<figcaption>${escapeNewsHtml(block.caption)}</figcaption>` : ""}<table class="news-table news-table--c${columns}${cards ? " news-table--cards" : ""}"${role("table")}>${head ? `<thead${role("rowgroup")}><tr${role("row")}>${head}</tr></thead>` : ""}<tbody${role("rowgroup")}>${rows}</tbody></table></figure>`);
    } else if (block.type === "factbox") {
      const rows = (block.rows || []).map((row) => `<div class="news-factbox-row"><dt>${escapeNewsHtml(row.label)}</dt><dd>${linkNewsText(row.value)}</dd></div>`).join("");
      html.push(`<aside class="news-factbox"><h3>${escapeNewsHtml(block.title)}</h3><dl>${rows}</dl></aside>`);
    } else if (block.type === "figure") {
      const src = String(block.src || "");
      if (!src.startsWith("/assets/news/")) continue;
      html.push(`<figure class="news-figure"><img src="${escapeNewsHtml(src)}" alt="${escapeNewsHtml(block.alt || "")}" loading="lazy" />${block.caption ? `<figcaption>${escapeNewsHtml(block.caption)}</figcaption>` : ""}</figure>`);
    }
  }
  return html.join("\n");
}

// サウナ用語集。定義は、出典のページにその言葉が載っていることを確かめたものだけを載せる（2026-12-30〜）。
/* 用語集ここから */
export const SAUNA_GLOSSARY = [
  {"term": "アウフギーサー", "reading": "あうふぎーさー", "category": "入り方", "definition": "アウフグースを行う人のことです。日本では「熱波師」という呼び名が定着しています。", "sourceName": "Harvia Japan「ロウリュの意味や効果、魅力」", "sourceUrl": "https://harvia.jp/column/loylysauna", "checked": "2026-12-06"},
  {"term": "アウフグース", "reading": "あうふぐーす", "category": "入り方", "definition": "サウナ室の蒸気をタオルであおぎ、熱い風を起こして届ける行為を指すドイツ語です。蒸気を発生させる「ロウリュ」とは別の言葉で、イベントとして時間を決めて行う施設があります。", "sourceName": "Harvia Japan「ロウリュの意味や効果、魅力」", "sourceUrl": "https://harvia.jp/column/loylysauna", "checked": "2026-12-06"},
  {"term": "ウィスキング", "reading": "うぃすきんぐ", "category": "入り方", "definition": "施術者が、サウナ室でウィスク（白樺などの枝を束ねたもの）のような植物を使って行う施術です。道具の名前がウィスク、行為の名前がウィスキングです。", "sourceName": "公益社団法人日本サウナ・スパ協会「ウィスキングとは？」", "sourceUrl": "https://sauna.or.jp/whisking", "checked": "2026-12-06"},
  {"term": "外気浴", "reading": "がいきよく", "category": "入り方", "definition": "屋外の空気に触れながら休憩することです。サウナや水風呂のあとに体を休める流れで使われ、室内で休む場合と場所が異なります。", "sourceName": "日本サウナ・スパ協会「SAUNA SPA 令和4年（2022）9月15日」", "sourceUrl": "https://sauna.or.jp/sauna_news/back_number/pdf_files/2011-2030/newspaper500.pdf", "checked": "2026-12-30"},
  {"term": "サウナ浴", "reading": "さうなよく", "category": "入り方", "definition": "サウナ室で蒸気や熱気を浴びて入浴することです。安全な入り方や事故予防を説明するときに使われ、水風呂や休憩を含む一連の利用手順全体とは指す範囲が異なります。", "sourceName": "日本サウナ・スパ協会「ととのう2.0」", "sourceUrl": "https://sauna.or.jp/jsa/new-routine/", "checked": "2026-12-30"},
  {"term": "ととのう2.0", "reading": "ととのうにいてんぜろ", "category": "入り方", "definition": "日本サウナ・スパ協会が提唱する入り方です。水分補給、サウナ室、水風呂、休憩の順を1セットとし、はじめに水分を取る点が特徴です。", "sourceName": "公益社団法人日本サウナ・スパ協会「ととのう2.0」", "sourceUrl": "https://sauna.or.jp/jsa/new-routine", "checked": "2026-12-06"},
  {"term": "熱波師", "reading": "ねっぱし", "category": "入り方", "definition": "サウナ室でタオルを使って風を送り、アウフグースを行う人の日本での呼び名です。ドイツ語ではアウフギーサーといいます。", "sourceName": "Harvia Japan「ロウリュの意味や効果、魅力」", "sourceUrl": "https://harvia.jp/column/loylysauna", "checked": "2026-12-06"},
  {"term": "水風呂", "reading": "みずぶろ", "category": "入り方", "definition": "サウナ室から出たあとに入る、水を張った浴槽です。サウナ浴の流れの中で体を冷やす場面に使われ、休憩や外気浴とは役割が異なります。", "sourceName": "日本サウナ・スパ協会「ととのう2.0」", "sourceUrl": "https://sauna.or.jp/jsa/new-routine/", "checked": "2026-12-30"},
  {"term": "ロウリュ", "reading": "ろうりゅ", "category": "入り方", "definition": "熱したサウナストーブに水をかけ、蒸気と熱気を発生させる行為です。施術者が行う形式と利用者が自分で行う形式があり、タオルなどで熱気を送るアウフグースとは区別されます。", "sourceName": "日本サウナ・スパ協会「本物のフィンランドサウナの楽しみ方」", "sourceUrl": "https://www.sauna.or.jp/literature/pdf/paper_FinlandSauna.pdf", "checked": "2026-12-30"},
  {"term": "ヴィヒタ", "reading": "ゔぃひた", "category": "入り方", "definition": "白樺などの若い枝を束ねたものを指すフィンランド語です。英語ではウィスクといい、これを使う入浴法をウィスキングと呼びます。", "sourceName": "公益社団法人日本サウナ・スパ協会「ウィスキングとは？」", "sourceUrl": "https://sauna.or.jp/whisking", "checked": "2026-12-06"},
  {"term": "上がり用水", "reading": "あがりようすい", "category": "設備", "definition": "浴槽から上がった後に身体を洗い流すために使う水です。浴槽水とは別に清浄な水を供給し、公衆浴場の給水・給湯設備の管理で扱われます。", "sourceName": "厚生労働省「公衆浴場における衛生等管理要領の一部改正について」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00tc9645&dataType=1&pageNo=1", "checked": "2026-12-30"},
  {"term": "上がり用湯", "reading": "あがりようゆ", "category": "設備", "definition": "浴槽から上がった後に身体を洗い流すために使う湯です。浴槽水の再利用とは別に供給され、水質と給湯設備の衛生管理の対象になります。", "sourceName": "厚生労働省「公衆浴場における衛生等管理要領の一部改正について」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00tc9645&dataType=1&pageNo=1", "checked": "2026-12-30"},
  {"term": "加温装置", "reading": "かおんそうち", "category": "設備", "definition": "水や湯を加熱するための設備です。浴場の貯湯槽では、槽内の湯温を保ち、衛生管理に必要な状態にするために設置されます。", "sourceName": "厚生労働省「公衆浴場における衛生等管理要領の一部改正について」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00tc9645&dataType=1&pageNo=1", "checked": "2026-12-30"},
  {"term": "原水", "reading": "げんすい", "category": "設備", "definition": "浴場設備へ供給されるもとの水です。原湯や浴槽水とは用途が異なり、施設では給水源に応じた水質確認や衛生管理の対象になります。", "sourceName": "厚生労働省「公衆浴場における衛生等管理要領の一部改正について」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00tc9645&dataType=1&pageNo=1", "checked": "2026-12-30"},
  {"term": "公衆浴場", "reading": "こうしゅうよくじょう", "category": "設備", "definition": "温湯、潮湯または温泉などを使い、公衆を入浴させる施設です。公衆浴場法の適用を受け、地域住民が利用する一般公衆浴場と、それ以外のその他の公衆浴場に分けられます。", "sourceName": "厚生労働省「公衆浴場法概要」", "sourceUrl": "https://www.mhlw.go.jp/bunya/kenkou/seikatsu-eisei04/04.html", "checked": "2026-12-30"},
  {"term": "鉱泉浴場", "reading": "こうせんよくじょう", "category": "設備", "definition": "鉱泉を利用する浴場のことで、入湯税の課税対象となります。ここで入浴する人は入湯客として、税を負担する人になります。", "sourceName": "広島市「入湯税」", "sourceUrl": "https://www.city.hiroshima.lg.jp/soshiki/26/1946.html", "checked": "2026-12-30"},
  {"term": "サウナ室", "reading": "さうな しつ", "category": "設備", "definition": "蒸気や熱気を利用して入浴するための室です。施設の構造や安全管理を説明するときに使われ、サウナ設備全体や浴室のほかの区画とは指す範囲が異なります。", "sourceName": "厚生労働省「公衆浴場における衛生等管理要領の一部改正について」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00tc9645&dataType=1&pageNo=1", "checked": "2026-12-30"},
  {"term": "サウナ設備", "reading": "さうな せつび", "category": "設備", "definition": "サウナ室で蒸気や熱気を発生・調整するための設備です。施設基準や保守点検の説明で使われ、利用者が入る空間を指すサウナ室とは区別されます。", "sourceName": "厚生労働省「公衆浴場における衛生等管理要領の一部改正について」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00tc9645&dataType=1&pageNo=1", "checked": "2026-12-30"},
  {"term": "サウナストーン", "reading": "さうなすとーん", "category": "設備", "definition": "サウナストーブの上や中に積んで熱する石です。熱した石に水をかけて蒸気を発生させることを、ロウリュといいます。", "sourceName": "METOS「ロウリュとは」", "sourceUrl": "https://metos.co.jp/blogs/thermalbath-column/loyly", "checked": "2026-12-06"},
  {"term": "湿度計", "reading": "しつどけい", "category": "設備", "definition": "空気中の湿度を測る計器です。サウナ室の環境を確認するときに使われ、温度を測る温度計とは測定する対象が異なります。", "sourceName": "厚生労働省「公衆浴場における衛生等管理要領の一部改正について」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00tc9645&dataType=1&pageNo=1", "checked": "2026-12-30"},
  {"term": "循環系", "reading": "じゅんかんけい", "category": "設備", "definition": "浴槽水を再利用するため、浴槽、ろ過器、循環ポンプ、消毒装置、配管などをつないだ仕組みです。施設設備の構成によって衛生管理の方法が変わるため、経路の把握が大切です。", "sourceName": "厚生労働省「公衆浴場における衛生等管理要領の一部改正について」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00tc9645&dataType=1&pageNo=1", "checked": "2026-12-30"},
  {"term": "循環式浴槽", "reading": "じゅんかんしきよくそう", "category": "設備", "definition": "浴槽の湯をろ過器などに通して循環させる構造の浴槽です。湯水を再利用する設備の説明や衛生管理で使われ、湯を循環させずに利用する浴槽と区別されます。", "sourceName": "厚生労働省「公衆浴場における衛生等管理要領等の改正について〔公衆浴場法〕」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00tc5492&dataType=1", "checked": "2026-12-30"},
  {"term": "循環配管", "reading": "じゅんかんはいかん", "category": "設備", "definition": "浴槽の湯水を、浴槽とろ過器などの間で循環させる配管です。循環式浴槽の設備点検や清掃で使われ、浴槽へ湯水を一方向に送る配管とは用途が異なります。", "sourceName": "厚生労働省「公衆浴場における衛生等管理要領等の改正について〔公衆浴場法〕」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00tc5492&dataType=1", "checked": "2026-12-30"},
  {"term": "貯湯槽", "reading": "ちょとうそう", "category": "設備", "definition": "給湯に使う湯をためておく槽です。浴場では、槽内で微生物が繁殖しないよう温度管理や清掃、消毒などの衛生管理が行われます。", "sourceName": "厚生労働省「公衆浴場における衛生等管理要領の一部改正について」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00tc9645&dataType=1&pageNo=1", "checked": "2026-12-30"},
  {"term": "モルジュ", "reading": "もるじゅ", "category": "設備", "definition": "3層式のテントサウナのブランド（シリーズ）名です。サウナの種類を表す一般の言葉ではないため、案内で見かけたら製品名として読みます。", "sourceName": "テントサウナ MORZH 公式ショップ", "sourceUrl": "https://shop.saunacamp.net/", "checked": "2026-12-06"},
  {"term": "浴用剤", "reading": "よくようざい", "category": "設備", "definition": "入浴剤のうち、医薬部外品として扱われるものを指します。一部は告示の範囲内で、都道府県知事に承認権限が委任されています。", "sourceName": "医薬品医療機器総合機構（PMDA）「医薬部外品」", "sourceUrl": "https://www.pmda.go.jp/review-services/drug-reviews/about-reviews/q-drugs/0006.html", "checked": "2026-12-30"},
  {"term": "ろ過器", "reading": "ろかき", "category": "設備", "definition": "湯水をろ材に通して汚れなどを取り除く設備です。循環式浴槽では浴槽水の再利用に使われますが、内部の清掃や消毒も衛生管理上必要です。", "sourceName": "厚生労働省「レジオネラ症を予防するために必要な措置に関する技術上の指針」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00003510&dataType=0&pageNo=1", "checked": "2026-12-30"},
  {"term": "硫黄泉", "reading": "いおうせん", "category": "温泉", "definition": "総硫黄を一定量以上含む温泉をいい、泉質名として掲示されます。同じ温泉地でも泉質が違えば効能の説明も変わるため、他の泉質と区別して確認する言葉です。", "sourceName": "埼玉県「温泉」", "sourceUrl": "https://www.pref.saitama.lg.jp/a0707/onsen-onsen.html", "checked": "2026-12-30"},
  {"term": "塩化物泉", "reading": "えんかぶつせん", "category": "温泉", "definition": "療養泉の泉質の一つで、溶存物質が一定量以上あり、陰イオンの主成分が塩化物イオンである温泉です。「ナトリウム－塩化物泉」などの泉質名の一部としても使われます。", "sourceName": "埼玉県「温泉」", "sourceUrl": "https://www.pref.saitama.lg.jp/a0707/onsen-onsen.html", "checked": "2026-12-30"},
  {"term": "温泉採取制限命令", "reading": "おんせんさいしゅせいげんめいれい", "category": "温泉", "definition": "都道府県知事が、温泉源を保護し利用の適正を図るため必要があると認めるときに、温泉の採取者に採取の制限を命じるものです。温泉法に定められています。", "sourceName": "環境省「温泉法の概要」", "sourceUrl": "https://www.env.go.jp/nature//onsen/outline/index.html", "checked": "2026-12-30"},
  {"term": "温泉成分", "reading": "おんせんせいぶん", "category": "温泉", "definition": "温泉に含まれる物質やその性質を指します。成分によって衛生上の判断や利用上の注意が異なるため、施設の掲示や温泉成分分析で確認します。", "sourceName": "環境省「温泉法の概要」", "sourceUrl": "https://www.env.go.jp/nature/onsen/outline/", "checked": "2026-12-30"},
  {"term": "温泉成分等掲示", "reading": "おんせんせいぶんとうけいじ", "category": "温泉", "definition": "温泉を公共の浴用や飲用に供する施設が、施設内の見やすい場所に温泉の成分や注意事項などを掲示することです。温泉法で定められた義務です。", "sourceName": "東京都多摩小平保健所「温泉の利用」", "sourceUrl": "https://www.hokeniryo.metro.tokyo.lg.jp/tamakodaira/kankyou/seikatunoeisei/onsennnoriyou.html", "checked": "2026-12-30"},
  {"term": "温泉分析書", "reading": "おんせんぶんせきしょ", "category": "温泉", "definition": "温泉の成分を分析した結果をまとめた書類です。温泉を公共の浴用や飲用に供する施設では、この分析結果をもとに成分などを掲示します。", "sourceName": "環境省「温泉法に関する通知・ガイドライン等について」", "sourceUrl": "https://www.env.go.jp/nature/onsen/docs/index.html", "checked": "2026-12-30"},
  {"term": "化学的作用", "reading": "かがくてきさよう", "category": "温泉", "definition": "温泉に含まれる成分が、皮膚への付着や吸収、吸入、飲用などを通じて体に及ぼす作用をいいます。温度や水圧などによる物理的作用と分けて説明されます。", "sourceName": "東京都保健医療局「温泉の利用」", "sourceUrl": "https://www.hokeniryo.metro.tokyo.lg.jp/kankyo/eisei/hotspring/riyou", "checked": "2026-12-30"},
  {"term": "含鉄泉", "reading": "がんてつせん", "category": "温泉", "definition": "鉄分を含む温泉です。湯口では透明でも、浴槽では時間とともに鉄分が酸化して茶色くなるのが特徴です。", "sourceName": "青森県「温泉の種類と効能」", "sourceUrl": "https://www.pref.aomori.lg.jp/soshiki/kankyo/shizen/onsen-syurui.html", "checked": "2026-12-30"},
  {"term": "鉱泉", "reading": "こうせん", "category": "温泉", "definition": "地中から湧き出る温水や冷水のうち、溶存物質やガス成分などを一定以上含むか、泉温が高いものをいいます。温泉法ではなく、鉱泉分析法指針で用いられる用語です。", "sourceName": "愛知県「温泉法に定める鉱泉の定義」", "sourceUrl": "https://www.pref.aichi.jp/eiseiken/4f/onsenhou.html", "checked": "2026-12-30"},
  {"term": "酸性泉", "reading": "さんせいせん", "category": "温泉", "definition": "酸性の温泉で、酸による殺菌力が強いのが特徴です。一方で肌への刺激も強いため、利用時には注意が必要です。", "sourceName": "青森県「温泉の種類と効能」", "sourceUrl": "https://www.pref.aomori.lg.jp/soshiki/kankyo/shizen/onsen-syurui.html", "checked": "2026-12-30"},
  {"term": "泉質", "reading": "せんしつ", "category": "温泉", "definition": "温泉に含まれる成分の種類によって分けた、温泉の性質の区分名です。塩化物泉や硫黄泉などの名前で示され、効能の説明を読むときの手がかりになります。", "sourceName": "青森県「温泉の種類と効能」", "sourceUrl": "https://www.pref.aomori.lg.jp/soshiki/kankyo/shizen/onsen-syurui.html", "checked": "2026-12-30"},
  {"term": "炭酸水素塩泉", "reading": "たんさんすいそえんせん", "category": "温泉", "definition": "炭酸水素塩を主成分とする温泉です。飲用では胃酸を中和する効果があるとされ、重曹を主体とする重曹泉は「美人の湯」といわれることがあります。", "sourceName": "青森県「温泉の種類と効能」", "sourceUrl": "https://www.pref.aomori.lg.jp/soshiki/kankyo/shizen/onsen-syurui.html", "checked": "2026-12-30"},
  {"term": "単純温泉", "reading": "たんじゅんおんせん", "category": "温泉", "definition": "鉱物などの成分の含まれている量が少ない「あっさりタイプ」の温泉です。体に与える刺激が少なく、利用範囲が広いとされます。成分が多い温泉とは区別されます。", "sourceName": "青森県「温泉の種類と効能」", "sourceUrl": "https://www.pref.aomori.lg.jp/soshiki/kankyo/shizen/onsen-syurui.html", "checked": "2026-12-30"},
  {"term": "適応症", "reading": "てきおうしょう", "category": "温泉", "definition": "温泉の効能として掲示できる病気や症状の範囲で、環境省の基準に基づき泉質ごとに定められています。禁忌症と対になる言葉で、浴場に掲示されます。", "sourceName": "青森県「温泉の種類と効能」", "sourceUrl": "https://www.pref.aomori.lg.jp/soshiki/kankyo/shizen/onsen-syurui.html", "checked": "2026-12-30"},
  {"term": "二酸化炭素泉", "reading": "にさんかたんそせん", "category": "温泉", "definition": "炭酸ガスが溶け込んでいる温泉です。炭酸ガスが毛細血管を刺激して拡張させ、心臓の負担を軽くする作用があるとされます。", "sourceName": "青森県「温泉の種類と効能」", "sourceUrl": "https://www.pref.aomori.lg.jp/soshiki/kankyo/shizen/onsen-syurui.html", "checked": "2026-12-30"},
  {"term": "物理的作用", "reading": "ぶつりてきさよう", "category": "温泉", "definition": "入浴時の温度（温熱）、水圧、浮力などが体に及ぼす作用をいいます。血行の促進や筋肉の緩みにつながり、成分による化学的作用とは区別して説明されます。", "sourceName": "東京都保健医療局「温泉の利用」", "sourceUrl": "https://www.hokeniryo.metro.tokyo.lg.jp/kankyo/eisei/hotspring/riyou", "checked": "2026-12-30"},
  {"term": "放射能泉", "reading": "ほうしゃのうせん", "category": "温泉", "definition": "天然の放射性物質であるラドンやラジウムが含まれた温泉をいいます。他の泉質とは、含まれる成分によって区別されます。", "sourceName": "青森県「温泉の種類と効能」", "sourceUrl": "https://www.pref.aomori.lg.jp/soshiki/kankyo/shizen/onsen-syurui.html", "checked": "2026-12-30"},
  {"term": "溶存物質", "reading": "ようそんぶっしつ", "category": "温泉", "definition": "温泉法の温泉の基準の一つで、水に溶けているガス状以外の物質の総量です。1kgあたり1,000mg以上なら、温度や特定成分の基準のどれかと合わせ、いずれか一つを満たせば温泉に該当します。", "sourceName": "環境省「温泉の定義 [温泉の保護と利用]」", "sourceUrl": "https://www.env.go.jp/nature/onsen/point/", "checked": "2026-12-30"},
  {"term": "硫酸塩泉", "reading": "りゅうさんえんせん", "category": "温泉", "definition": "硫酸イオンを主成分とする温泉です。口に含むと苦い味がするのが特徴で、塩化物泉とは主な成分の違いで区別されます。", "sourceName": "青森県「温泉の種類と効能」", "sourceUrl": "https://www.pref.aomori.lg.jp/soshiki/kankyo/shizen/onsen-syurui.html", "checked": "2026-12-30"},
  {"term": "療養泉", "reading": "りょうようせん", "category": "温泉", "definition": "温泉のうち、治療に利用できるものとして、環境省の鉱泉分析法指針が温度や含有成分の基準を定めたものです。温泉法の用語ではなく、効能を掲示するときの泉質名の前提になります。", "sourceName": "東京都保健医療局「温泉の利用」", "sourceUrl": "https://www.hokeniryo.metro.tokyo.lg.jp/kankyo/eisei/hotspring/riyou", "checked": "2026-12-30"},
  {"term": "利用の許可", "reading": "りようのきょか", "category": "温泉", "definition": "温泉を公共の浴用・飲用に供する場合に、都道府県知事または保健所設置市（区）長から受けなければならない許可です。許可を得た施設は、温泉の成分や禁忌症などを掲示する必要があります。", "sourceName": "環境省「温泉法の概要」", "sourceUrl": "https://www.env.go.jp/nature/onsen/outline/index.html", "checked": "2026-12-30"},
  {"term": "エアロゾル", "reading": "えあろぞる", "category": "水と衛生", "definition": "空気中に浮遊する微小な液体や固体の粒子です。浴場では気泡発生装置やジェット噴射装置などで水しぶきが細かくなって生じることがあり、レジオネラ属菌を含むおそれがあるため、衛生管理上の注意対象になります。", "sourceName": "厚生労働省「レジオネラ症を予防するために必要な措置に関する技術上の指針」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00003510&dataType=0&pageNo=1", "checked": "2026-12-30"},
  {"term": "過マンガン酸カリウム消費量", "reading": "かまんがんさんかりうむしょうひりょう", "category": "水と衛生", "definition": "水の中の有機物の量を、過マンガン酸カリウムという薬品の消費量で示した指標です。浴槽水の水質基準の項目の一つで、有機物を全有機炭素の量で測る場合もあります。", "sourceName": "神奈川県「旅館業及び公衆浴場における水質基準の改正について」", "sourceUrl": "https://www.pref.kanagawa.jp/docs/e8z/cnt/f762/suishitsukijun_2022kaisei.html", "checked": "2026-12-30"},
  {"term": "簡易専用水道", "reading": "かんいせんようすいどう", "category": "水と衛生", "definition": "水道水のみを水源とし、受水槽の有効容量の合計が基準を超える貯水槽水道のことです。水道法の規制対象で、規制の対象にならない一般の貯水槽水道とは区別されます。", "sourceName": "東京都南多摩保健所「簡易専用水道」", "sourceUrl": "https://www.hokeniryo.metro.tokyo.lg.jp/shisetsu/jigyosyo/hokenjyo/minamitama/youshiki/suidou/kansensui", "checked": "2026-12-30"},
  {"term": "逆洗浄", "reading": "ぎゃくせんじょう", "category": "水と衛生", "definition": "ろ過器に通常とは逆向きに水を通し、内部にたまった汚れなどを排出する洗浄方法です。浴場ではろ過器の管理や生物膜の除去に用いられます。", "sourceName": "厚生労働省「旅館・公衆浴場等におけるレジオネラ症防止対策について」", "sourceUrl": "https://www.mhlw.go.jp/topics/bukyoku/kenkou/legionella/about.html", "checked": "2026-12-30"},
  {"term": "水質基準", "reading": "すいしつきじゅん", "category": "水と衛生", "definition": "公衆浴場や旅館の水について定められた、衛生上守るべき水質の基準です。厚生労働省の指針をもとに、都道府県が施行細則で扱います。", "sourceName": "神奈川県「旅館業及び公衆浴場における水質基準の改正について」", "sourceUrl": "https://www.pref.kanagawa.jp/docs/e8z/cnt/f762/suishitsukijun_2022kaisei.html", "checked": "2026-12-30"},
  {"term": "水質検査", "reading": "すいしつけんさ", "category": "水と衛生", "definition": "水に含まれる成分や微生物などを調べ、水質を確認する検査です。公衆浴場では浴槽水などの衛生管理に使われ、目視による清掃状態の確認とは別に行われます。", "sourceName": "厚生労働省「公衆浴場における衛生等管理要領の一部改正について」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00tc9645&dataType=1&pageNo=1", "checked": "2026-12-30"},
  {"term": "生物膜", "reading": "せいぶつまく", "category": "水と衛生", "definition": "微生物などが設備の表面に付着して形成する膜です。浴槽水を換えるだけでは取り除けないため、ろ過器や配管の洗浄・消毒で除去します。", "sourceName": "厚生労働省「レジオネラ症を予防するために必要な措置に関する技術上の指針」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00003510&dataType=0&pageNo=1", "checked": "2026-12-30"},
  {"term": "大腸菌", "reading": "だいちょうきん", "category": "水と衛生", "definition": "浴槽水の水質検査で調べる細菌の項目です。神奈川県の案内では、浴槽水の検査項目が大腸菌群から大腸菌に変わったとされています。", "sourceName": "神奈川県「旅館業及び公衆浴場における水質基準の改正について」", "sourceUrl": "https://www.pref.kanagawa.jp/docs/e8z/cnt/f762/suishitsukijun_2022kaisei.html", "checked": "2026-12-30"},
  {"term": "遊離残留塩素濃度", "reading": "ゆうりざんりゅうえんそのうど", "category": "水と衛生", "definition": "水中に残っている遊離塩素の濃度を示す指標です。浴槽水の塩素消毒の状態を確かめるため、施設では測定し、適切な範囲で管理します。", "sourceName": "厚生労働省「旅館・公衆浴場等におけるレジオネラ症防止対策について」", "sourceUrl": "https://www.mhlw.go.jp/topics/bukyoku/kenkou/legionella/about.html", "checked": "2026-12-30"},
  {"term": "浴槽水", "reading": "よくそうすい", "category": "水と衛生", "definition": "浴槽に満たされ、入浴に使われる湯水です。水質の維持や消毒、換水の対象となり、循環式浴槽では定期的な検査と設備管理が求められます。", "sourceName": "厚生労働省「レジオネラ症を予防するために必要な措置に関する技術上の指針」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00003510&dataType=0&pageNo=1", "checked": "2026-12-30"},
  {"term": "レジオネラ属菌", "reading": "れじおねらぞくきん", "category": "水と衛生", "definition": "自然環境や人工の水設備に生息し、設備内で増殖することがある細菌です。浴場では浴槽水や配管などを通じた感染を防ぐため、衛生管理の対象になります。", "sourceName": "厚生労働省「レジオネラ対策のページ」", "sourceUrl": "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000124204.html", "checked": "2026-12-30"},
  {"term": "暑さ指数", "reading": "あつさしすう", "category": "健康と安全", "definition": "熱中症の予防を目的とした指標で、英語名はWBGT（湿球黒球温度）です。気温だけでなく湿度や日差しによる輻射熱を取り入れて算出します。熱中症警戒の判断に使われます。", "sourceName": "環境省「環境省熱中症予防情報サイト」", "sourceUrl": "https://www.wbgt.env.go.jp/wbgt.php", "checked": "2026-12-30"},
  {"term": "意識障害", "reading": "いしきしょうがい", "category": "健康と安全", "definition": "意識障害は、意識の状態が正常でないことを指す言葉です。熱中症が重症化すると現れることがあり、頭痛や嘔吐、全身のけいれんなどとともに注意すべき症状として挙げられています。", "sourceName": "環境省「エコジン2018年7月号 ECO SEARCH【今月の検索ワード】熱中症」", "sourceUrl": "https://www.env.go.jp/guide/info/ecojin_backnumber/issues/18-07/18-07d/second/2.html", "checked": "2026-12-30"},
  {"term": "可燃性天然ガス", "reading": "かねんせいてんねんがす", "category": "健康と安全", "definition": "温泉の採取に伴って発生することがある、燃焼する性質を持つ天然ガスです。温泉の掘削や採取では、災害防止のための許可や設備基準に関係します。", "sourceName": "環境省「温泉法の概要」", "sourceUrl": "https://www.env.go.jp/nature/onsen/outline/", "checked": "2026-12-30"},
  {"term": "禁忌症", "reading": "きんきしょう", "category": "健康と安全", "definition": "温泉への入浴や飲用を避けるべき症状・状態です。温泉の成分や利用方法に関係する注意事項として、施設では適応症などとともに掲示されます。", "sourceName": "環境省「温泉法の概要」", "sourceUrl": "https://www.env.go.jp/nature/onsen/outline/", "checked": "2026-12-30"},
  {"term": "水分補給", "reading": "すいぶんほきゅう", "category": "健康と安全", "definition": "飲み物をとって、体に水分を補うことです。発汗を伴うサウナ利用の前後に事故予防の一環として行われ、サウナ・水風呂・休憩と合わせた利用手順に含まれます。", "sourceName": "日本サウナ・スパ協会「ととのう2.0」", "sourceUrl": "https://sauna.or.jp/jsa/new-routine/", "checked": "2026-12-30"},
  {"term": "立ちくらみ", "reading": "たちくらみ", "category": "健康と安全", "definition": "立ち上がったときなどに、ふらつきや目の前が暗くなる感覚が起きる状態です。サウナ施設では転倒や体調不良につながる事故要因として注意喚起されます。", "sourceName": "日本サウナ・スパ協会「ととのう2.0」", "sourceUrl": "https://sauna.or.jp/jsa/new-routine/", "checked": "2026-12-30"},
  {"term": "熱中症", "reading": "ねっちゅうしょう", "category": "健康と安全", "definition": "高温多湿な環境で体内の水分・塩分バランスが崩れ、体温調節機能が働きにくくなって熱がこもる状態です。入浴時も体調の変化に気づいたら涼しい場所で休みます。", "sourceName": "厚生労働省「熱中症予防のために」", "sourceUrl": "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000212502.html", "checked": "2026-12-30"},
  {"term": "熱中症警戒アラート", "reading": "ねっちゅうしょうけいかいあらーと", "category": "健康と安全", "definition": "熱中症の危険に対する「気づき」を促すため、気象庁と環境省が共同で発表する情報です。暑さ指数が高いと予測された地域に、前日と当日に出されます。", "sourceName": "気象庁「熱中症警戒アラート」", "sourceUrl": "https://www.jma.go.jp/jma/kishou/know/bosai/heat_alert.html", "checked": "2026-12-30"},
  {"term": "熱中症特別警戒情報", "reading": "ねっちゅうしょうとくべつけいかいじょうほう", "category": "健康と安全", "definition": "広い地域で、過去に例のないほど暑さ指数が著しく高くなり、人の健康に重大な被害が生じるおそれがある場合に出される、警戒アラートより一段上の情報です。通称は「熱中症特別警戒アラート」です。", "sourceName": "環境省「報道発表資料」（press_03083）", "sourceUrl": "https://www.env.go.jp/press/press_03083.html", "checked": "2026-12-30"},
  {"term": "非常用ブザー", "reading": "ひじょうようぶざー", "category": "健康と安全", "definition": "緊急時に利用者が施設へ知らせるための警報器です。サウナ室内で体調不良などが起きた際の安全設備として設けられ、通常の呼び出し案内とは役割が異なります。", "sourceName": "厚生労働省「公衆浴場における衛生等管理要領の一部改正について」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00tc9645&dataType=1&pageNo=1", "checked": "2026-12-30"},
  {"term": "ヒートショック", "reading": "ひーとしょっく", "category": "健康と安全", "definition": "急な温度変化によって血圧が大きく変動し、失神などを起こすことをいいます。寒い季節に、脱衣所や浴室と居間の温度差が大きいときに起こりやすいとされています。", "sourceName": "江戸川区「寒い季節「ヒートショック」にご用心！」", "sourceUrl": "https://www.city.edogawa.tokyo.jp/e052/kenko/kenko/kenkodukuri/sonota/heat-shcok.html", "checked": "2026-12-30"},
  {"term": "レジオネラ症", "reading": "れじおねらしょう", "category": "健康と安全", "definition": "レジオネラ属菌への感染によって発症する感染症です。入浴施設の設備内で菌が増殖すると感染のリスクが生じるため、施設では予防対策が必要です。", "sourceName": "厚生労働省「レジオネラ対策のページ」", "sourceUrl": "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000124204.html", "checked": "2026-12-30"},
  {"term": "一般懸賞", "reading": "いっぱんけんしょう", "category": "料金と表示", "definition": "懸賞による景品の提供について、景品表示法で定められた景品規制の区分の一つです。提供できる景品類の限度額などが定められており、総付景品とは別に扱われます。", "sourceName": "消費者庁「景品規制の概要」", "sourceUrl": "https://www.caa.go.jp/policies/policy/representation/fair_labeling/premium_regulation/", "checked": "2026-12-30"},
  {"term": "おとり広告", "reading": "おとりこうこく", "category": "料金と表示", "definition": "実際には購入できないのに、購入できるかのように見せる表示のことです。景品表示法第5条第3号に基づく告示「おとり広告に関する表示」で、不当表示の一つとして定められています。", "sourceName": "消費者庁「おとり広告に関する表示」", "sourceUrl": "https://www.caa.go.jp/policies/policy/representation/fair_labeling/representation_regulation/case_002/", "checked": "2026-12-30"},
  {"term": "共同懸賞", "reading": "きょうどうけんしょう", "category": "料金と表示", "definition": "一定の地域や商店街の相当多数の事業者が共同で行う懸賞による景品類の提供について、景品表示法で定められた景品規制の区分の一つです。一般懸賞とは別に限度額が定められています。", "sourceName": "消費者庁「景品規制の概要」", "sourceUrl": "https://www.caa.go.jp/policies/policy/representation/fair_labeling/premium_regulation/", "checked": "2026-12-30"},
  {"term": "景品表示法", "reading": "けいひんひょうじほう", "category": "料金と表示", "definition": "正式名は不当景品類及び不当表示防止法です。商品やサービスの品質・価格などについて偽った表示や、過大な景品の提供を規制する法律です。表示が「優良誤認」や「有利誤認」にあたるかを判断する根拠になります。", "sourceName": "消費者庁「よくある質問コーナー(景品表示法関係)」", "sourceUrl": "https://www.caa.go.jp/policies/policy/representation/fair_labeling/faq/index.html", "checked": "2026-12-30"},
  {"term": "景品類", "reading": "けいひんるい", "category": "料金と表示", "definition": "景品表示法で規制される「景品類」は、顧客を誘引する手段として、事業者が取引に付随して提供する物品・金銭その他の経済上の利益を指します。粗品やおまけ、賞品などの景品も、この条件に当たれば規制の対象です。", "sourceName": "消費者庁「景品規制の概要」", "sourceUrl": "https://www.caa.go.jp/policies/policy/representation/fair_labeling/premium_regulation/", "checked": "2026-12-30"},
  {"term": "宿泊税", "reading": "しゅくはくぜい", "category": "料金と表示", "definition": "都内のホテルや旅館に宿泊する人が納める税で、観光の振興を図る施策の財源に使われます。徴収の業務は、都内の宿泊施設事業者が担っています。", "sourceName": "東京都主税局「宿泊税」", "sourceUrl": "https://www.tax.metro.tokyo.lg.jp/ja/kazei/leisure/shuk/%EF%BC%92", "checked": "2026-12-30"},
  {"term": "総額表示", "reading": "そうがくひょうじ", "category": "料金と表示", "definition": "事業者が消費者に価格をあらかじめ表示する場合に、消費税額を含めた税込価格で示すことを義務づける制度です。店頭やネットの価格表示で税込価格を示す基本ルールです。", "sourceName": "国税庁「「総額表示」の義務付け」", "sourceUrl": "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shohi/6902.htm", "checked": "2026-12-30"},
  {"term": "総付景品", "reading": "そうづけけいひん", "category": "料金と表示", "definition": "一般消費者に対し、懸賞によらずに提供される景品類を指し、「ベタ付け景品」とも呼ばれます。商品・サービスの利用者や来店者に、もれなく提供する金品などが当たります。総付景品にも、提供できる景品類の限度額が定められています。", "sourceName": "消費者庁「景品規制の概要」", "sourceUrl": "https://www.caa.go.jp/policies/policy/representation/fair_labeling/premium_regulation/", "checked": "2026-12-30"},
  {"term": "男女混浴", "reading": "だんじょこんよく", "category": "料金と表示", "definition": "男性と女性が同じ浴場に入ることです。新潟県では男女混浴は原則禁止とされており、自治体によって扱いが異なります。", "sourceName": "新潟県「公衆浴場における男女混浴について」", "sourceUrl": "https://www.pref.niigata.lg.jp/sec/seikatueisei/konyoku.html", "checked": "2026-12-30"},
  {"term": "統制額", "reading": "とうせいがく", "category": "料金と表示", "definition": "一般公衆浴場（いわゆる銭湯）の入浴料金について、物価統制令に基づき都道府県知事が定める上限額です。スーパー銭湯などのその他の公衆浴場は対象外です。", "sourceName": "宮城県「公衆浴場入浴料金の統制額の改定について」", "sourceUrl": "https://www.pref.miyagi.jp/soshiki/shoku-k/kouyoku-ryoukin.html", "checked": "2026-12-30"},
  {"term": "特別徴収", "reading": "とくべつちょうしゅう", "category": "料金と表示", "definition": "税を納める人ではなく、施設の経営者などが利用者から税を集めて自治体に納める仕組みです。入湯税は、この特別徴収で徴収するよう定められています。", "sourceName": "横浜市「入湯税」", "sourceUrl": "https://www.city.yokohama.lg.jp/kurashi/koseki-zei-hoken/zeikin/jigyosya/shizei/20210811095621409.html", "checked": "2026-12-30"},
  {"term": "二重価格表示", "reading": "にじゅうかかくひょうじ", "category": "料金と表示", "definition": "販売価格の横に「通常価格」などの比較対照価格を並べて、値引きを示す表示です。比較対照価格が実際に販売していた価格かどうかが問われ、有利誤認表示にあたるおそれがあります。", "sourceName": "消費者庁「景品表示法に関するFAQ」", "sourceUrl": "https://www.caa.go.jp/policies/policy/representation/fair_labeling/faq/representation/", "checked": "2026-12-30"},
  {"term": "入湯税", "reading": "にゅうとうぜい", "category": "料金と表示", "definition": "鉱泉浴場などで入湯した人に課される税金です。施設の経営者が入湯客から特別徴収し、自治体に納めます。宿泊料などとは別の税として扱われる点が特徴です。", "sourceName": "横浜市「入湯税」", "sourceUrl": "https://www.city.yokohama.lg.jp/kurashi/koseki-zei-hoken/zeikin/jigyosya/shizei/20210811095621409.html", "checked": "2026-12-30"},
  {"term": "比較広告", "reading": "ひかくこうこく", "category": "料金と表示", "definition": "自社の商品やサービスを、競争関係にある特定の他社の商品やサービスと比較して示す広告です。比較の根拠や内容が適切でないと、景品表示法上の不当表示にあたるおそれがあります。", "sourceName": "消費者庁「景品表示法に関するFAQ」", "sourceUrl": "https://www.caa.go.jp/policies/policy/representation/fair_labeling/faq/representation/", "checked": "2026-12-30"},
  {"term": "比較対照価格", "reading": "ひかくたいしょうかかく", "category": "料金と表示", "definition": "二重価格表示などで、販売価格と比べる基準として示される価格です。自店での旧価格などを使う場合でも、実際に販売していた価格かどうかが重要になります。", "sourceName": "消費者庁「景品表示法に関するFAQ」", "sourceUrl": "https://www.caa.go.jp/policies/policy/representation/fair_labeling/faq/representation/", "checked": "2026-12-30"},
  {"term": "不実証広告規制", "reading": "ふじっしょうこうこくきせい", "category": "料金と表示", "definition": "優良誤認表示を効果的に規制するため、消費者庁長官が事業者に表示の裏付けとなる資料の提出を求める制度です。資料が提出されない場合などは、不当表示とみなされることがあります。", "sourceName": "消費者庁「不実証広告規制」", "sourceUrl": "https://www.caa.go.jp/policies/policy/representation/fair_labeling/representation_regulation/misleading_representation/not_demonstrated_ad", "checked": "2026-12-30"},
  {"term": "不当表示", "reading": "ふとうひょうじ", "category": "料金と表示", "definition": "景品表示法が禁止する、実際より著しく優良・有利だと消費者に誤認させるおそれのある表示です。景品類の提供を制限するルールとは別に、表示の内容そのものを規制します。", "sourceName": "消費者庁「表示規制の概要」", "sourceUrl": "https://www.caa.go.jp/policies/policy/representation/fair_labeling/representation_regulation/?o=JP0182%2F", "checked": "2026-12-30"},
  {"term": "前払式支払手段", "reading": "まえばらいしきしはらいしゅだん", "category": "料金と表示", "definition": "資金決済法第3条第1項に定める、代金を前払いして発行され、金額や数量を対価に使える証票等です。商品券やプリペイドカード、入浴回数券などが該当し得ます。", "sourceName": "財務省関東財務局「前払式支払手段(商品券・プリペイドカード等)関係」", "sourceUrl": "https://lfb.mof.go.jp/kantou/kinyuu/pagekthp00400036.html", "checked": "2026-12-30"},
  {"term": "有利誤認", "reading": "ゆうりごにん", "category": "料金と表示", "definition": "商品やサービスの価格などの取引条件について、実際より著しく有利だと消費者に誤認させる不当表示です。景品表示法で禁止されており、品質を誤認させる「優良誤認」と区別されます。", "sourceName": "消費者庁「景品表示法に関するFAQ」", "sourceUrl": "https://www.caa.go.jp/policies/policy/representation/fair_labeling/faq/representation/", "checked": "2026-12-30"},
  {"term": "優良誤認", "reading": "ゆうりょうごにん", "category": "料金と表示", "definition": "商品やサービスの品質などについて、実際より著しく優良だと消費者に誤認させる不当表示です。景品表示法で禁止されており、価格などの条件を誤認させる「有利誤認」とは別の類型です。", "sourceName": "消費者庁「景品表示法に関するFAQ」", "sourceUrl": "https://www.caa.go.jp/policies/policy/representation/fair_labeling/faq/representation/", "checked": "2026-12-30"},
  {"term": "一般公衆浴場", "reading": "いっぱんこうしゅうよくじょう", "category": "制度と決まり", "definition": "地域住民の日常生活で、保健衛生上必要な入浴施設として利用される公衆浴場です。公衆浴場の分類を確認するときに使われ、保養・休養施設などを備えた「その他の公衆浴場」と区別されます。", "sourceName": "厚生労働省「公衆浴場における衛生等管理要領等の改正について〔公衆浴場法〕」", "sourceUrl": "https://www.mhlw.go.jp/web/t_doc?dataId=00tc5492&dataType=1", "checked": "2026-12-30"},
  {"term": "温泉法", "reading": "おんせんほう", "category": "制度と決まり", "definition": "温泉の保護や適正な利用、採取に伴う災害防止などを定めた法律です。温泉施設では、温泉の利用許可や成分・禁忌症の掲示に関わります。", "sourceName": "環境省「温泉法の概要」", "sourceUrl": "https://www.env.go.jp/nature/onsen/outline/", "checked": "2026-12-30"},
  {"term": "公衆浴場法", "reading": "こうしゅうよくじょうほう", "category": "制度と決まり", "definition": "公衆浴場の経営や衛生について定めた法律です。公衆浴場を業として経営するには、都道府県知事（保健所設置市などでは市長・区長）の許可が必要です。", "sourceName": "厚生労働省「公衆浴場法概要」", "sourceUrl": "https://www.mhlw.go.jp/bunya/kenkou/seikatsu-eisei04/04.html", "checked": "2026-12-30"},
  {"term": "国民保養温泉地", "reading": "こくみんほようおんせんち", "category": "制度と決まり", "definition": "温泉法に基づき、国民の保健休養に重要な役割を果たす温泉地として環境大臣が指定する地域です。利用源泉が療養泉であることなどが選定の条件の一つになっています。", "sourceName": "環境省「国民保養温泉地」", "sourceUrl": "https://www.env.go.jp/nature/onsen/area/index.html", "checked": "2026-12-30"},
  {"term": "生活衛生関係営業", "reading": "せいかつえいせいかんけいえいぎょう", "category": "制度と決まり", "definition": "生活衛生関係営業の運営の適正化及び振興に関する法律で定める、飲食業や理容業、ホテル・旅館業、公衆浴場などの業種の営業をいいます。業種ごとに、都道府県単位の生活衛生同業組合を組織できます。", "sourceName": "厚生労働省「生活衛生関係営業概要」", "sourceUrl": "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/kenkou_iryou/kenkou/seikatsu-eisei/seikatsu-eisei03/01.html", "checked": "2026-12-30"},
  {"term": "生活衛生同業組合", "reading": "せいかつえいせいどうぎょうくみあい", "category": "制度と決まり", "definition": "営業者が自主的に衛生措置の基準を守り、衛生施設の改善向上を図るため、業種ごとに都道府県単位で組織する組合です。行政の規制とは別に、営業者の自主的な取り組みを担います。", "sourceName": "厚生労働省「生活衛生関係営業概要」", "sourceUrl": "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/kenkou_iryou/kenkou/seikatsu-eisei/seikatsu-eisei03/01.html", "checked": "2026-12-30"},
  {"term": "特定防火対象物", "reading": "とくていぼうかたいしょうぶつ", "category": "制度と決まり", "definition": "百貨店や旅館、病院など、多数の人が出入りし、火災時の人命への危険が大きい防火対象物の区分です。消防法施行令で定められ、蒸気浴場・熱気浴場も含まれます。", "sourceName": "東京消防庁「点検報告を必要とする防火対象物」", "sourceUrl": "https://www.tfd.metro.tokyo.lg.jp/lfe/office_adv/tenken/tenk-houk.html", "checked": "2026-12-30"},
  {"term": "熱気浴場", "reading": "ねっきよくじょう", "category": "制度と決まり", "definition": "高温の空気で入浴者を温める浴場で、サウナ浴場が代表例です。消防法施行令の防火対象物の区分では、蒸気浴場などとともに特定防火対象物の(9)項イに含まれます。", "sourceName": "東京消防庁「点検報告を必要とする防火対象物」", "sourceUrl": "https://www.tfd.metro.tokyo.lg.jp/lfe/office_adv/tenken/tenk-houk.html", "checked": "2026-12-30"},
  {"term": "防火管理者", "reading": "ぼうかかんりしゃ", "category": "制度と決まり", "definition": "防火対象物の火災予防や避難誘導など、防火管理上必要な業務を行う責任者です。管理的・監督的な地位にあり所定の資格を持つ人で、甲種と乙種があり、規模や用途で必要な区分が異なります。", "sourceName": "東京消防庁「防火・防災管理者の資格」", "sourceUrl": "https://www.tfd.metro.tokyo.lg.jp/lfe/office_adv/qualification.html", "checked": "2026-12-30"},
  {"term": "旅館業", "reading": "りょかんぎょう", "category": "制度と決まり", "definition": "施設を設けて、宿泊料を受けて人を宿泊させる営業です。旅館・ホテル営業、簡易宿所営業、下宿営業の3つに分かれ、都道府県知事などの許可が必要です。", "sourceName": "厚生労働省「旅館業のページ」", "sourceUrl": "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000110603.html", "checked": "2026-12-30"},
];
/* 用語集ここまで */

const charKind = (c) => (!c ? "" : /[\u4e00-\u9fff\u3005]/.test(c) ? "k" : /[\u30a1-\u30f6\u30fc]/.test(c) ? "t" : /[A-Za-z0-9]/.test(c) ? "a" : "");
// 記事に実際に出てくる言葉だけを選ぶ。別の言葉の一部（「冷水浴」の中の「水浴」など）は拾わない。
export function pickSaunaTerms(title, body, limit = 6) {
  const text = `${title}\n${body}`;
  const hits = [];
  for (const entry of SAUNA_GLOSSARY) {
    const word = entry.term.replace(/（[^）]*）$/, "");
    if (word.length < 3) continue;
    let count = 0;
    let first = -1;
    for (let i = text.indexOf(word); i >= 0 && count < 5; i = text.indexOf(word, i + word.length)) {
      const before = charKind(text[i - 1]);
      const after = charKind(text[i + word.length]);
      if ((before && before === charKind(word[0])) || (after && after === charKind(word[word.length - 1]))) continue;
      if (first < 0) first = i;
      count += 1;
    }
    if (count) hits.push({ entry, first, score: count + Math.min(word.length, 9) * 0.6 + (title.includes(word) ? 3 : 0) });
  }
  const chosen = [];
  for (const hit of hits.sort((a, b) => b.score - a.score)) {
    if (chosen.some((c) => c.entry.term.includes(hit.entry.term) || hit.entry.term.includes(c.entry.term))) continue;
    chosen.push(hit);
    if (chosen.length >= limit) break;
  }
  return chosen.sort((a, b) => a.first - b.first).map((hit) => hit.entry);
}
export function renderSaunaTerms(title, body) {
  const terms = pickSaunaTerms(title, body);
  if (terms.length < 2) return "";
  return `<section class="sauna-terms" aria-label="この記事に出てくる言葉"><h2>この記事に出てくる言葉</h2><dl>${terms.map((entry) => `<div><dt><a href="/glossary/#${encodeURIComponent(entry.term)}">${escapeNewsHtml(entry.term)}</a></dt><dd>${escapeNewsHtml(entry.definition)}</dd></div>`).join("")}</dl><p><a href="/glossary/">サウナ用語集をひらく</a></p></section>`;
}

export const SAUNA_NEWS = [
  {
    slug: "tenet-sauna-mixed-use",
    searchTitle: "TENET SAUNAが男女共用に（名古屋・栄）｜2026年11月から、90分12,000円（平日）から",
    status: "published",
    category: "renewal",
    title: "名古屋・栄の個室サウナが「男女OK」に。TENET SAUNA全6室、水着でふたり一緒にととのえる",
    lead: "名古屋・栄の完全個室サウナ「TENET SAUNA」が、2026年11月から個室の男女共用利用を始めました。これまでは同性同士に限っていた利用が、カップルや夫婦でもできるようになります。料金と、着衣など守るべきルールを公式情報で整理しました。",
    publishedAt: "2026-11-17",
    updatedAt: "2026-11-17",
    prefecture: "愛知県",
    facilityIds: ["manual-aichi-tenet-sauna"],
    points: [
      "2026年11月から、全6室の個室を男女2名で使えるようになった（それまでは同性の利用に限定）",
      "男女で使う個室では、サウナも水風呂も施設指定の館内着・水着の着用が必須。裸・下着・タオルのみは不可",
      "男女2名利用は90分12,000円（平日）から。60分の男女プランはない",
      "女性専用サウナ室と女性専用ととのいルームは引き続き用意されている",
    ],
    body: [
      { type: "p", text: "TENET SAUNAは、名古屋市中区錦の「EXIT NISHIKI north」8階にある完全予約制の個室サウナです。前身は「Private Sauna EXIT」で、2026年4月9日にTENET SAUNAとしてオープンしました。地下鉄栄駅1番出口から徒歩1分、営業は12時から翌4時まで（日曜は23時まで）と、栄の夜に強い立地と時間帯が特徴です。運営会社は2026年10月21日、個室サウナの男女共用利用を11月から始めると発表しました。" },
      { type: "h2", text: "何が変わったのか" },
      { type: "p", text: "これまでの個室は同性での利用に限られていました。11月からは全6室を、男女2名・同性2名・1名のいずれでも使えます。1室の定員は最大2名です。公式サイトは、男女で使う個室を「着衣型の個室サウナ」と位置づけ、サウナ室・水風呂を含めて館内着と水着を着用するルールにしています。裸や下着のみ、タオルのみでの利用はできません。" },
      { type: "p", text: "安全面では、男女で使う個室は一組ごとの貸切でありながら施錠できない構造とし、スタッフが着衣と安全を確認すると案内しています。運営側は関係行政機関と協議したうえで運営すると説明しています。一方で、女性専用のサウナ室と女性専用のととのいルームは引き続き用意されており、女性同士・ひとりで静かに過ごしたい人の選択肢も残っています。" },
      { type: "h2", text: "料金はどう変わる？ 3つの利用形態を比べる" },
      { type: "p", text: "料金は利用人数と組み合わせで3種類に分かれ、平日と土日祝で異なります。2名利用の金額は2名分の合計です。男女2名のプランは90分からで、60分はありません。" },
      { type: "table", caption: "TENET SAUNAの料金（税込・公式サイト、2026年11月17日確認）", head: ["利用時間", "1名（性別問わず）平日／土日祝", "同性2名 平日／土日祝", "男女2名 平日／土日祝"], rows: [
        ["60分", "4,000円／4,500円", "7,000円／8,000円", "設定なし"],
        ["90分", "5,000円／5,500円", "9,000円／10,000円", "12,000円／13,000円"],
        ["120分", "6,000円／6,500円", "11,000円／12,000円", "15,000円／16,000円"],
        ["150分", "7,000円／7,500円", "13,000円／14,000円", "18,000円／19,000円"],
      ] },
      { type: "p", text: "同じ90分・平日で比べると、同性2名は9,000円、男女2名は12,000円です。男女利用には館内着・水着の着用やスタッフによる確認が伴うぶん、価格にも差が付いている形です。よもぎ蒸しは単体4,000円、サウナ利用者は3,000円で追加できます。タオルやシャンプー類、ヘアアイロンなどのアメニティは無料で、手ぶらで行ける設計です。サウナハットとガウンのレンタルは有料ですが、女性のレンタル品は無料と案内されています。" },
      { type: "h2", text: "「3歩」で水風呂、個室の作り" },
      { type: "p", text: "各個室にはサウナと水風呂があり、サウナ室から水風呂までの距離は3歩と公式サイトが強調しています。外気浴のスペースもあり、サウナ・水風呂・休憩の流れが個室の中でほぼ完結します。好みの音楽を流せるため、会話を楽しむ使い方にも向いています。運営会社は、同じビルの6階で営む「TENET」（カラオケ＆シーシャBAR）と組み合わせた過ごし方も提案しています。ただし、サウナ後の飲酒については、運営会社自身も水分補給と休憩を十分に取るよう呼びかけています。" },
      { type: "factbox", title: "TENET SAUNAの基本情報（公式サイト）", rows: [
        { label: "所在地", value: "愛知県名古屋市中区錦3丁目17番5号 EXIT NISHIKI north 8F" },
        { label: "アクセス", value: "地下鉄「栄駅」1番出口から徒歩1分" },
        { label: "営業時間", value: "12:00〜翌4:00（日曜日は12:00〜23:00）／不定休" },
        { label: "個室", value: "全6室（各室に水風呂、外気浴スペースあり）。1室最大2名" },
        { label: "予約", value: "完全予約制（公式LINEまたは電話）。キャンセル・変更は24時間前まで" },
        { label: "その他", value: "タトゥーのある方も利用可。子ども・ペットの同伴は不可" },
      ] },
      { type: "h2", text: "行く前に確認したいルール" },
      { type: "list", items: [
        "予約は公式LINEか電話。当日予約は空き状況しだいで電話のみ",
        "男女で使う個室は館内着・水着が必須。水風呂でも脱げない",
        "撮影は店舗が認める場所で、許可と写る全員の同意がある場合のみ。更衣場所・洗い場は撮影不可",
        "サウナ内への飲食物の持ち込みは不可。ドリンクは店内提供のものを利用する",
        "専用駐車場はなく、近隣のコインパーキングを使う",
      ] },
      { type: "p", text: "運営会社は男女共用化に合わせて、設備改修と館内着の増備を目的としたクラウドファンディングもCAMPFIREで実施しています。設備改修は目標額の達成にかかわらず実施するとしています。料金や営業時間は変わることがあるため、出かける前に公式サイトで最新の案内を確かめてください。" },
    ],
    caution: "男女で利用する個室では、サウナ・水風呂を含めて施設指定の館内着・水着の着用が必要です。裸・下着のみ・タオルのみでは利用できません。",
    action: "ふたりで行くなら、男女2名プランは90分からです。初回は90分で予約し、サウナ・水風呂・外気浴を2〜3巡する計画を立てると時間に余裕が出ます。",
    sources: [
      { label: "INNOCENCE JAPAN HOLDINGS株式会社「名古屋・栄の個室サウナ『TENET SAUNA』、2026年11月より男女共用利用を開始」（PR TIMES、2026年10月21日）", url: "https://prtimes.jp/main/html/rd/p/000000003.000166670.html" },
      { label: "TENET SAUNA 公式サイト（料金プラン・よくある質問・アクセス）", url: "https://tenetsauna.jp/" },
    ],
    sourcesCheckedAt: "2026-11-17",
    heroAlt: "TENET SAUNAの男女共用利用開始を伝えるタイトルカード",
  },
  {
    slug: "beb5-karuizawa-ashidake-sauna",
    searchTitle: "BEB5軽井沢の足だけサウナ｜2026年12月8日〜2027年3月31日、体験は1名300円",
    status: "published",
    category: "event",
    title: "300円で服のままサウナ。軽井沢BEB5の「足だけサウナ」12月8日開幕、今年は雪の日も入れる屋根付き",
    lead: "星野リゾートの「BEB5軽井沢」が、2026年12月8日から2027年3月31日まで、服を着たまま足元だけを温める屋外の「BEB足だけサウナ」を開きます。体験は1名300円。今年は雨や雪をしのぐアーチ屋根が加わりました。公式発表の内容を整理します。",
    publishedAt: "2026-11-17",
    updatedAt: "2026-11-17",
    prefecture: "長野県",
    facilityIds: ["manual-nagano-beb5-karuizawa"],
    points: [
      "期間は2026年12月8日〜2027年3月31日。時間は9:00〜21:00（最終受付20:00）、50分ごとの交代制",
      "足だけサウナ体験は1名300円（ハーブロウリュ、貸出ポンチョ込み）。1組3名まで",
      "室温は約80度でセルフロウリュ可。ヒーターはHARVIA製",
      "予約は公式サイトで前日23:59まで。空きがあれば当日の開催前まで受け付け",
    ],
    body: [
      { type: "p", text: "BEB5軽井沢は、星野リゾートが軽井沢・星野エリアの入り口で営むホテルです。「居酒屋以上 旅未満」をうたうBEBブランドの施設で、パブリックスペース「TAMARIBA（タマリバ）」は屋内外がつながる造りになっています。その中庭で、冬限定の「BEB足だけサウナ」が2026年12月8日から開かれます。星野リゾートが2026年10月27日に発表しました。" },
      { type: "h2", text: "「足だけ」とはどういうサウナか" },
      { type: "p", text: "上半身は外に出したまま、足元だけをサウナの熱で温める屋外の設備です。服を着たまま入れるのが最大の特徴で、水着への着替えや入浴の準備がいりません。足元の室温は約80度で、セルフロウリュもできます。ロウリュ用のハーブは長野県小海町産の白樺やひのきをブレンドしたオリジナルです。主催者は「頭寒足熱」の考え方をもとにした体験と説明しています。設計は軽井沢でサウナ施設kaveriを運営する株式会社レリバントが担当しました。" },
      { type: "p", text: "今年の変更点は、足だけサウナ全体を覆うバレルサウナ風のアーチ屋根です。側面は壁を設けず開放したままにして、森の景色や空気を感じられる状態を保ちながら、雨や雪、風を気にせず過ごせるようにしたと発表されています。" },
      { type: "h2", text: "料金とメニュー" },
      { type: "table", caption: "BEB足だけサウナの料金（税込・星野リゾート発表）", head: ["メニュー", "料金", "内容"], rows: [
        ["足だけサウナ体験", "1名300円", "足だけサウナ利用、ハーブロウリュ、貸出ポンチョ"],
        ["思い出デコノート作り", "1名750円", "デコレーション用品一式、オリジナルトラベラーズノートリフィル"],
        ["スパイスロウリュサまん", "650円", "おやきをスパイス水のロウリュ蒸気で仕上げるサ飯（11:00〜21:00）"],
        ["ホットアップルルイボスティー", "600円", "カフェインレスの新作ドリンク（11:00〜21:00）"],
      ] },
      { type: "p", text: "新しく加わった「思い出デコノート作り」は、サウナ室のテーブルで、旅先で集めたパンフレットやシール、マスキングテープを使ってノートを飾る体験です。上半身が自由に動かせる足だけサウナだからこそ成り立つ遊び方として提案されています。「サまん」は、熱したサウナストーンに八角・シナモン・花椒を漬け込んだスパイス水をかけ、その蒸気で信州名物のおやきを温める一品です。" },
      { type: "h2", text: "予約と利用の流れ" },
      { type: "factbox", title: "BEB足だけサウナの概要", rows: [
        { label: "期間", value: "2026年12月8日〜2027年3月31日" },
        { label: "時間", value: "9:00〜21:00（最終受付20:00）、50分ごとの交代制" },
        { label: "定員", value: "1組3名" },
        { label: "場所", value: "BEB5軽井沢 パブリックスペース「TAMARIBA」中庭" },
        { label: "予約", value: "公式サイトで前日23:59まで（空きがあれば当日開催前まで）" },
        { label: "室温", value: "約80度（セルフロウリュ可、HARVIA製ヒーター）" },
      ] },
      { type: "p", text: "1枠は50分で、1組3名までの交代制です。予約の締め切りは前日23時59分なので、日程が決まったら公式サイトで空き枠を確かめておくと当日の動きが組みやすくなります。BEB5軽井沢はJR軽井沢駅からタクシーまたは西武バスで15分。宿泊料金は2名1室利用時で1名1泊9,000円から（税込・食事別）と発表されています。" },
      { type: "p", text: "BEBは「居酒屋以上 旅未満 みんなでルーズに過ごすホテル」をコンセプトにした星野リゾートのブランドです。24時間営業のカフェがあり、飲食物の持ち込みを推奨し、朝食とチェックアウトは遅れてもよいという、仲間内で気楽に過ごすための決まりごとが並びます。BEB5軽井沢の客室は73室で、チェックインは15時、チェックアウトは「だいたい11時」と案内されています。足だけサウナもこの考え方の延長にあり、着替えずに、話しながら、飲み食いしながら温まれることが売りになっています。" },
      { type: "h2", text: "長野で「足だけ」が生まれた背景" },
      { type: "p", text: "発表資料は、寒冷な気候の長野県では古くからサウナ文化が親しまれてきたと紹介し、日本経済新聞の記事を引いて、人口10万人あたりのサウナ施設数が全国2位だと記しています。そのうえでBEB5軽井沢は、軽井沢の冬をもっと気軽に楽しんでほしいという狙いで、上半身の自由を残したまま足元を温める形を開発したと説明しています。全身で入るサウナとは別の体験なので、水風呂と外気浴まで含めて楽しみたい日は、県内の温浴施設と組み合わせるのも一つの手です。サ印帳の長野県のページから、近くの施設を探せます。" },
    ],
    caution: "屋外の設備です。足元は約80度になります。長時間の利用や体調がすぐれない日の利用は避け、上着や水分補給の準備をしてください。",
    action: "軽井沢の冬旅を予定しているなら、まず日程の枠を公式サイトで確保し、サまんとドリンクの時間（11時以降）に合わせて予約するのがおすすめです。",
    sources: [
      { label: "星野リゾート「【BEB5軽井沢】服を着たままサウナで思い出デコノート作り！冬の屋外で仲間とルーズに楽しむ『BEB足だけサウナ』開催」（PR TIMES、2026年10月27日）", url: "https://prtimes.jp/main/html/rd/p/000002423.000033064.html" },
      { label: "BEB5軽井沢 by 星野リゾート 公式サイト", url: "https://hoshinoresorts.com/ja/hotels/beb5karuizawa" },
    ],
    sourcesCheckedAt: "2026-11-17",
    eventEndDate: "2027-03-31",
    statusNote: "期間限定の催しです。BEB5軽井沢は通年のサウナ施設ではないため、サ印帳では期間中に体験した記録として押印できます。",
    heroAlt: "BEB5軽井沢の足だけサウナ開催を伝えるタイトルカード",
  },
  {
    slug: "mimata-onsen-ururu-opening",
    searchTitle: "美又温泉うるる（島根・浜田市）の開業予定｜2026年12月、男湯にサウナと水風呂、旧保養センターの後継",
    status: "published",
    category: "opening",
    title: "pH9.7「美肌の湯」にサウナ付きの新外湯。島根・美又温泉「うるる」12月開業へ、56年続いた保養センターから世代交代",
    lead: "温泉総選挙の「うる肌部門」で全国1位に2度輝いた島根県浜田市の美又温泉に、市が整備する日帰り入浴施設「美又温泉うるる」が2026年12月に開業する予定です。男湯にはサウナと水風呂が入ります。市の公表資料から、施設の中身と経緯を整理しました。",
    publishedAt: "2026-11-17",
    updatedAt: "2026-11-17",
    prefecture: "島根県",
    facilityIds: ["manual-shimane-mimata-ururu", "st-shimane-3611"],
    points: [
      "浜田市が整備する美又温泉の新しい外湯。愛称「うるる」は応募376点から最終6候補に絞り、投票で選ばれた",
      "開業は令和8年（2026年）12月の予定。市は工事の進捗により遅れる可能性があるとしている",
      "計画では男性内湯にサウナと水風呂、女性内湯に炭酸風呂。貸切風呂3室、露天風呂、外気浴スペースも設ける",
      "前身の美又温泉国民保養センター（1969年開設）は2026年3月31日で営業を終えた",
    ],
    body: [
      { type: "p", text: "美又温泉は、島根県浜田市金城町にある温泉地です。市の基本構想によると、1864年に岩の裂け目から湧く湯が見つかったのが始まりとされています。泉質はアルカリ性単純温泉で、市の資料にはpH9.7（学術調査ではpH9.9）、源泉温度41.6℃と記されています。肌ざわりのよさで知られ、温泉総選挙の「うる肌部門」では2021年と2023年に全国1位、2022年に全国2位になりました。その美又温泉で、市営の新しい日帰り入浴施設の開業が近づいています。" },
      { type: "h2", text: "新外湯「美又温泉うるる」の中身" },
      { type: "p", text: "浜田市は、老朽化した美又温泉国民保養センターに代わる外湯施設を、美肌観光の拠点として整備しています。市の実施計画で示された構成は次のとおりです。女性客を主なターゲットに据えた計画で、女性脱衣室を男性より広くとり、個室のパウダールームも設けます。" },
      { type: "table", caption: "美又温泉 外湯施設の主な構成（浜田市「実施計画」より）", head: ["区分", "計画の内容"], rows: [
        ["男性内湯", "サウナ、水風呂（基本計画では温泉水の水風呂）"],
        ["女性内湯", "炭酸風呂。脱衣室は男性より広く、個室パウダールームを設置"],
        ["共用", "露天風呂、外気浴スペース、無料休憩室"],
        ["貸切風呂", "3室"],
        ["敷地内", "温泉スタンド、公衆トイレ、民間のカフェ・ショップ用区画"],
        ["所在地", "島根県浜田市金城町追原31番地3（市の募集要項）"],
      ] },
      { type: "p", text: "計画段階の資料では、サウナは男性内湯にのみ記載があり、女性側は炭酸風呂が目玉になっています。サウナ目当てで女性が訪れる場合は、開業時の公式案内で設備を確かめるのが確実です。料金や営業時間は、記事執筆時点の市の公表資料では示されていません。" },
      { type: "h2", text: "愛称「うるる」はこうして決まった" },
      { type: "p", text: "施設の愛称は公募で集め、応募376点の中から「うるる」「うらら」「ほのか」「きらり」「ゆらか」「美美（びび）」の6点を最終候補にしました。投票は令和8年2月17日から3月6日まで、WEBまたは投票用紙で行われ、投票者の中から抽選で20組に外湯のプレオープンペア招待券が贈られます（発送は令和8年11月頃の予定）。その後、市が8月に公表した民間出店者の募集要項では、施設名が「美又温泉うるる」と記されています。" },
      { type: "h2", text: "56年続いた保養センターからのバトン" },
      { type: "p", text: "前身の美又温泉国民保養センターは、昭和44年（1969年）10月に開設されました。旧耐震基準の建物で、市は新施設の整備に合わせて解体する方針を示していました。指定管理による運営は令和8年3月末までで、市の実施計画では3月31日に営業を終えたあと、令和8年度に解体工事を進めるスケジュールが示されています。美又温泉全体の入込客数は、ピークの平成9年に12万4,652人でしたが、令和4年には5万9,479人まで減っていました。新しい外湯は、貸切風呂を含めて年7万800人の入込を想定しています。" },
      { type: "p", text: "市の試算では、開業初年度にあたる令和8年度（4か月分）の利用者を2万1,112人、令和9年度を6万7,950人と見込んでいます。基本構想は、誘客のターゲットとして30〜50代の美容に関心のある女性、肌トラブルを抱える人、SNSでの発信に敏感な若い世代を挙げています。泉質については、メタケイ酸81.9mg、炭酸イオン45.1mgという成分値を示し、学術・医学調査でメタケイ酸による角質形成や保湿への効果が示されたと紹介しています。新しい外湯は、こうした「美肌」の評価を前面に出す施設として計画されています。" },
      { type: "factbox", title: "美又温泉うるるの概要（浜田市の公表資料）", rows: [
        { label: "施設", value: "美又温泉うるる（浜田市美又温泉美肌観光拠点施設の日帰り入浴施設）" },
        { label: "開業", value: "令和8年（2026年）12月予定。工事の進捗により遅れる可能性あり" },
        { label: "泉質", value: "アルカリ性単純温泉（pH9.7、源泉温度41.6℃）" },
        { label: "サウナ", value: "男性内湯にサウナと水風呂（計画）" },
        { label: "駐車場", value: "55台（募集要項）" },
        { label: "運営", value: "指定管理による運営を予定" },
      ] },
      { type: "h2", text: "サ印帳での扱い" },
      { type: "p", text: "サ印帳では「美又温泉うるる」を開業予定の施設として登録しました。開業日が正式に発表され、営業が始まるまでは押印の対象外です。営業を終えた美又温泉国民保養センターは閉店として表示を切り替えています。市は「美肌パスポート（仮称）」というデジタル温泉手形も検討しており、利用者は入浴料が200円引きになるとしています。開業が近づいたら、浜田市の公式発表で正式な開業日と料金を確認してください。" },
    ],
    caution: "開業日・料金・営業時間は未発表です（2026年11月17日時点）。計画段階の資料に基づく内容のため、設備は開業時に変わる可能性があります。",
    action: "山陰を旅する予定があるなら「行きたい」に登録し、開業日が発表されたら浜田市の公式情報で料金と営業時間を確かめてから出かけましょう。",
    sources: [
      { label: "浜田市「美又温泉外湯施設 実施計画」", url: "https://www.city.hamada.shimane.jp/www/contents/1757406429878/simple/jisshikeikaku.pdf" },
      { label: "浜田市「浜田市美又温泉国民保養センター再整備 基本構想・基本計画」（令和6年3月）", url: "https://www.city.hamada.shimane.jp/www/contents/1757406429878/simple/kihonnkosokihonnkeikaku.pdf" },
      { label: "浜田市「美又温泉美肌観光拠点施設（にぎわい創出エリア）民間事業者（出店者）募集要項」（令和8年8月）", url: "https://www.city.hamada.shimane.jp/www/contents/1786521854127/simple/bosyuuyoukou.pdf" },
      { label: "浜田市「美又温泉外湯 愛称投票」", url: "https://www.city.hamada.shimane.jp/www/contents/1770716076447/files/aisho_vote.pdf" },
      { label: "浜田市 金城地域協議会資料「美又温泉」（令和8年1月23日）", url: "https://www.city.hamada.shimane.jp/www/contents/1771312016315/simple/04_mimata-onsen.pdf" },
    ],
    sourcesCheckedAt: "2026-11-17",
    statusNote: "開業前の施設です。市の公表資料（計画・募集要項）に基づいて書いています。",
    heroAlt: "美又温泉うるるの開業予定を伝えるタイトルカード",
  },
  {
    slug: "saunachelin-2026",
    searchTitle: "サウナシュラン2026の結果｜1位は博多のTOTOPA、受賞11施設と特別賞",
    status: "published",
    category: "award",
    title: "サウナシュラン2026発表。1位は博多のTOTOPA、11施設と特別賞の顔ぶれが決まった",
    lead: "「今行くべき全国のサウナ施設」を選ぶSAUNACHELIN（サウナシュラン）2026が、2026年11月11日の「ととのえの日」に発表されました。受賞11施設と特別賞1施設を、公式発表の順位どおりに整理します。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: null,
    facilityIds: [
      "manual-fukuoka-totopa-hakata",
      "si-100877",
      "si-saga-104474",
      "manual-tokyo-saunametsa-oimachi",
      "si-87829",
      "manual-tokyo-koganeyu-shinjuku",
      "si-chiba-114510",
      "manual-hokkaido-biaclyn-hakodate",
      "sc2025-sakurado",
      "si-101404",
      "si-nagano-46909",
      "manual-fukuoka-reboot",
    ],
    points: [
      "発表は2026年11月11日（ととのえの日）。2018年に始まり、2026年で9年目",
      "1位は福岡・博多駅前のTOTOPA 博多駅前店。受賞11施設のうち新規の顔ぶれは4施設",
      "特別賞はREBOOT!（福岡・天神）。一般利用はできず、入居テナント専用の施設",
      "審査は水風呂・外気浴スペース・ホスピタリティ・料金設定・清潔性・革新性などの観点で、プロサウナーの審査委員が行う（公式発表）",
    ],
    body: [
      { type: "p", text: "SAUNACHELIN（サウナシュラン）は、TTNEが主催するサウナ施設の表彰です。公式サイトによれば、「今行くべき全国のサウナ施設」として毎年11月11日の「ととのえの日」に発表・表彰するもので、2018年に誕生し、2026年で9年目を迎えました。全国12,000以上ともいわれるサウナ施設の中から、水風呂・外気浴スペース・ホスピタリティ・男女の有無・料金設定・清潔性・エンタテイメント性・革新性などの観点で、各地のサウナを巡る「プロサウナー」の審査委員が11施設をノミネートする形で選ばれます。" },
      { type: "h2", text: "SAUNACHELIN 2026の受賞11施設" },
      { type: "p", text: "2026年の受賞施設は次の11施設です。順位と施設名、所在地は公式発表の表記に合わせています。各施設のサ印帳のページへは、この記事の下の関連施設から移動できます。" },
      { type: "table", caption: "SAUNACHELIN 2026 受賞施設（公式発表順）", head: ["順位", "施設", "所在地"], rows: [
        ["1位", "TOTOPA 博多駅前店", "福岡県福岡市・博多駅前"],
        ["2位", "高輪SAUNAS", "東京都港区・高輪（ニュウマン高輪 North 5F）"],
        ["3位", "JIN6サウナ", "佐賀県唐津市・呼子（中尾甚六HOTEL内）"],
        ["4位", "サウナメッツァ大井町トラックス", "東京都品川区・大井町（OIMACHI TRACKS 4F）"],
        ["5位", "休日湯", "北海道札幌市・定山渓温泉"],
        ["6位", "黄金湯 新宿", "東京都新宿区・東新宿"],
        ["7位", "毎日サウナ東京 幕張店", "千葉県千葉市・幕張"],
        ["8位", "HOTEL 白林 HAKODATE", "北海道函館市・船見町"],
        ["9位", "SAUNA SAKURADO", "福岡県福岡市・博多区綱場町"],
        ["10位", "御成桑拿", "神奈川県鎌倉市・御成町"],
        ["11位", "SAUNA TEN “Birch and cloud forest”", "長野県南佐久郡小海町"],
      ] },
      { type: "p", text: "発表の舞台は、毎年11月11日の「ととのえの日」です。2026年は11時11分に公式サイトで顔ぶれが公開されました。受賞とは別に、その年のサウナ文化を象徴する人物への表彰もありますが、施設の賞ではないため、この記事の一覧には含めていません。サ印帳で探すときも、対象は下表の11施設と特別賞の1施設です。" },
      { type: "h2", text: "初めて名前が並んだ4施設" },
      { type: "p", text: "今回の顔ぶれで、サ印帳の台帳に新しく加わったのは4施設です。1位のTOTOPA 博多駅前店は、一本のウエスタンレッドシダーを丸ごと使った「千年サウナ」で知られる新店です。6位の黄金湯 新宿は、墨田区錦糸町の老舗銭湯「黄金湯」が、東新宿の築50年の銭湯「金沢浴場」を引き継いで開いた2号店です。8位のHOTEL 白林 HAKODATEは、旧ロシア領事館を改修した全6室のホテルで、全室にプライベートサウナと水風呂を備えます。特別賞のREBOOT!も今回が初めての登場です。" },
      { type: "p", text: "一方で、SAUNA SAKURADO（9位）のように2年連続で選ばれた施設もあります。公式発表は「すでに完成していると思われた空間に薪ストーブを加えるリニューアルを行った」ことを受賞の文脈で紹介しており、毎年同じ顔ぶれではなく、更新を続ける施設が評価される仕組みが見て取れます。" },
      { type: "h2", text: "特別賞REBOOT!は「行けない施設」として紹介します" },
      { type: "p", text: "特別賞のREBOOT!は、福岡・天神の住友生命FJビジネスセンター最上階にあるサウナで、入居テナント専用の施設です。一般の利用はできず、予約や当日利用もできません。サ印帳では利用制限を明示したうえで掲載し、押印の対象からは外しています。「受賞したから行ってみよう」と現地へ向かうことのないよう、この点だけは先に押さえてください。" },
      { type: "factbox", title: "SAUNACHELIN 2026の概要", rows: [
        { label: "発表日", value: "2026年11月11日（ととのえの日）" },
        { label: "主催", value: "TTNE（SAUNACHELIN公式サイト）" },
        { label: "回数", value: "9年目（2018年開始）" },
        { label: "内訳", value: "受賞11施設＋特別賞1施設" },
        { label: "選考", value: "プロサウナーの審査委員が水風呂・外気浴・ホスピタリティ・革新性などを評価" },
      ] },
      { type: "h2", text: "受賞施設をサ印帳で巡るには" },
      { type: "p", text: "受賞施設はサ印帳の検索で「サウナシュラン2026」と入力するとまとめて表示されます。訪問したら施設ページから押印でき、県別のサ印帳に記録が残ります。営業時間や料金は変わることがあるため、出かける前に各施設の公式サイトで最新の案内を確認してください。施設ごとの詳しい紹介は、サウナ入門のガイド「サウナシュランとは？ 受賞施設の探し方」にもまとめています。" },
    ],
    caution: "REBOOT!（特別賞）は一般利用できないテナント専用施設です。訪問・押印の対象ではありません。",
    action: "気になる受賞施設は「行きたい」に登録して、次のサ活の候補に残しておくのがおすすめです。",
    sources: [
      { label: "TTNE「SAUNACHELIN 2026」公式サイト（2026年11月11日発表）", url: "https://www.saunachelin.com/" },
      { label: "TTNE プレスリリース「SAUNACHELIN 2026」（beautypost掲載、2026年11月11日）", url: "https://beautypost.jp/427383/" },
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "サウナシュラン2026発表のタイトルカード",
  },
  {
    slug: "nifty-onsen-stamp-rally-2026",
    searchTitle: "ニフティ温泉スタンプラリー「おふろへ行こう2026」｜2026年11月30日で終了、15スタンプで全員プレゼント",
    status: "published",
    category: "event",
    title: "11月30日で終了。ニフティ温泉の全国スタンプラリー、15スタンプの全員プレゼントを取り切る最終ガイド",
    lead: "ニフティ温泉のデジタルスタンプラリー「おふろへ行こう2026」は2026年11月30日23時59分で終了します。賞品に必要なスタンプ数と、残り期間で集める方法を公式情報で整理しました。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: null,
    facilityIds: ["st-okayama-3644", "st-chiba-76", "si-ibaraki-79238"],
    points: [
      "開催期間は2026年8月3日から11月30日23時59分まで。対象は全国100施設以上",
      "15スタンプでオリジナルメッシュバッグが全員プレゼント（自動応募ではないので応募手続きが必要）",
      "3スタンプでペア入館券（抽選3組6名）、5スタンプでペア宿泊券（抽選267組534名）に応募できる",
      "施設に行かなくても、ニフティ温泉の無料会員登録と「おふろパス」登録で各1スタンプがもらえる",
    ],
    body: [
      { type: "p", text: "「おふろへ行こう2026 ニフティ温泉デジタルスタンプラリー」は、温泉・スパ情報サービス「ニフティ温泉」が「2026 お風呂の年プロジェクト」を応援する企画として開催しているデジタルスタンプラリーです。対象施設に設置されたQRコードをスマートフォンで読み取るとスタンプが貯まり、集めた数に応じて賞品に応募できます。開催は2026年11月30日（月）23時59分までで、残り期間は3週間を切りました。" },
      { type: "h2", text: "賞品と必要なスタンプ数" },
      { type: "p", text: "賞品はスタンプ数に応じた3段階です。応募してもスタンプは消費されず、15スタンプ集めれば3つ全ての特典に同時に応募できます（各特典への応募は1人1回まで）。" },
      { type: "table", caption: "賞品と応募条件（公式キャンペーンページ）", head: ["スタンプ数", "賞品", "当選・対象"], rows: [
        ["3スタンプ", "ペア入館券", "抽選で3組6名"],
        ["5スタンプ", "ペア宿泊券", "抽選で267組534名"],
        ["15スタンプ", "オリジナルメッシュバッグ", "全員プレゼント（応募手続きが必要）"],
      ] },
      { type: "p", text: "賞品の対象施設の例として、主催者の発表では宿泊券に瀬戸内温泉 たまの湯（岡山県）やスパ＆ホテル 舞浜ユーラシア（千葉県）、入館券にSPA＆ごはん ゆるうむ（茨城県）などが挙げられています。応募のときに希望施設を選ぶ形で、対象施設は100施設以上と案内されています。" },
      { type: "h2", text: "スタンプの集め方" },
      { type: "list", items: [
        "対象施設を訪問し、施設に設置されたポスターのQRコードをスマートフォンの純正カメラで読み取る（入館が条件、1施設につき期間中1回まで）",
        "ニフティ温泉（LIFESTYLE MEMBERS）に無料会員登録する（マイページから1スタンプ付与。登録済みでも対象）",
        "温浴クーポンサブスク「おふろパス」に登録する（月額330円・税込、初回1か月無料。ログイン後のTOPページから1スタンプ付与）",
      ] },
      { type: "p", text: "施設訪問以外で2スタンプまでは確保できるため、全員プレゼントの15スタンプを目指す場合は、施設訪問13か所が一つの目安になります。スタンプのデータは、参加時に登録したLINEアカウントでログインすれば機種変更後も復元できると公式FAQに案内されています。" },
      { type: "h2", text: "終了間際の注意点" },
      { type: "list", items: [
        "15スタンプのメッシュバッグは自動応募ではありません。応募フォームから手続きしないと発送されません",
        "施設スタンプは入館が条件です。QRコードの読み取りはアプリ内ブラウザやシークレットモードでは動作保証外とされています",
        "熊本地震の影響で、一部の対象施設ではスタンプラリーの開始日が未定と公式お知らせにあります。九州方面の施設へ行く場合は、各施設の営業状況と交通情報を事前に確認してください",
        "キャンペーン内容は予告なく変更・終了する場合があるとされています。最新の条件は公式ページで確認してください",
      ] },
      { type: "factbox", title: "キャンペーン概要", rows: [
        { label: "正式名称", value: "おふろへ行こう2026 ニフティ温泉デジタルスタンプラリー" },
        { label: "主催", value: "ニフティライフスタイル株式会社" },
        { label: "期間", value: "2026年8月3日〜11月30日23時59分" },
        { label: "対象施設", value: "全国100施設以上（公式表記）" },
        { label: "賞品総数", value: "270組（540名）以上の抽選賞品＋15スタンプ全員プレゼント" },
      ] },
      { type: "h2", text: "応募の流れと当選発表" },
      { type: "p", text: "応募は、スタンプを集めたうえで応募フォームに必要事項を入力して送信する形です。入館券・宿泊券は、応募のときに希望施設を選べます。当選の発表は賞品の発送をもって行われ、当選した人にのみ、登録した住所へ賞品が届きます。発送は応募期間の終了後1か月以内が予定されています。落選した人への通知はないため、「届かない＝手続き漏れ」とは限りませんが、15スタンプのメッシュバッグだけは自動応募ではないので、応募フォームから手続きしたかを必ず確認してください。" },
      { type: "p", text: "期間中にスマートフォンを機種変更した場合も、参加時に登録したLINEアカウントでログインすれば取得したスタンプデータを復元できると、公式FAQに案内されています。ホーム画面の「データ復元について」でメールアドレスを登録していた場合は、届いたメールの復旧コードでも復元できます。終了直前に慌てないよう、ログインできる状態かどうかを今のうちに確かめておくのがおすすめです。" },
      { type: "h2", text: "巡った施設はサ印帳にも残せます" },
      { type: "p", text: "このスタンプラリーのスタンプと、サ印帳のサ印は別の記録です。対象施設を訪れたら、サ印帳でも検索して押印しておくと、県別の訪問記録として後から振り返れます。対象施設の一覧は公式キャンペーンページで確認してください。" },
    ],
    caution: "熊本地震の影響により、一部対象施設ではスタンプラリーの開始日が未定です（主催者の公式お知らせ）。九州エリアへお出かけの際は各施設の営業状況をご確認ください。",
    action: "まずは公式ページで自分のスタンプ数を確認し、15スタンプまであと何か所かを把握してから週末の行き先を決めるのがおすすめです。",
    sources: [
      { label: "ニフティ温泉「おふろへ行こう2026 ニフティ温泉デジタルスタンプラリー」公式キャンペーンページ（ニフティライフスタイル株式会社）", url: "https://onsen.nifty.com/campaign/stamprally-ofuro2026/" },
    ],
    sourcesCheckedAt: "2026-11-12",
    statusNote: "対象施設の総数は、主催者の公式ページの現行表記「100施設以上」に合わせています。単一の公式情報源に基づく記事です。",
    eventEndDate: "2026-11-30",
    heroAlt: "ニフティ温泉デジタルスタンプラリー終了案内のタイトルカード",
  },
  {
    slug: "steams-closure-2026",
    searchTitle: "SteaMs.（赤坂の女性専用サウナ）の閉店｜2026年11月30日クローズ、最終受付は20時",
    status: "published",
    category: "closure",
    title: "SteaMs.、11月30日でクローズ。最終受付は20時、赤坂の静かなサウナへ最後の案内",
    lead: "東京・赤坂の女性専用サウナ「SteaMs.（スティーミズ）」が、2026年11月30日の営業をもってクローズします。公式発表の内容と、最終日までの利用で気をつけたい点をまとめました。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "東京都",
    facilityIds: ["manual-tokyo-steams"],
    points: [
      "クローズ日は2026年11月30日（月）。最終受付は20時00分",
      "2023年春の開業から約3年半での閉店。発表は2026年10月15日の公式お知らせ",
      "閉店までの期間にコラボレーションイベントを予定（詳細は近日お知らせ、と公式発表）",
      "12月1日以降の予約は外部予約サイトを含め受け付けていない",
    ],
    body: [
      { type: "p", text: "SteaMs.（スティーミズ）は、東京・赤坂にある完全予約制の女性専用サウナです。2026年10月15日、公式サイトに「SteaMs.をご利用の皆さまへ」と題したお知らせが掲載され、2026年11月30日の営業をもってクローズすることが発表されました。お知らせでは、2023年春の開業以来多くの利用者に愛顧されたことへの感謝とともに、「最後の一日まで心から満たされる時間をお届けしたい」という思いから、閉店までの期間にコラボレーションイベントを予定していることが伝えられています。イベントの詳細は近日中のお知らせとされています。" },
      { type: "h2", text: "最終日までの利用案内" },
      { type: "factbox", title: "クローズの概要（公式発表）", rows: [
        { label: "施設", value: "SteaMs.（スティーミズ）／東京・赤坂" },
        { label: "クローズ日", value: "2026年11月30日（月）" },
        { label: "最終受付", value: "20時00分" },
        { label: "開業", value: "2023年春" },
        { label: "発表日", value: "2026年10月15日" },
      ] },
      { type: "p", text: "SteaMs.は完全予約制のため、最終日までに訪れる場合は早めの予約が前提になります。公式発表では、12月1日以降の予約は外部予約サイトを含めて承ることができないと明記されています。残り期間は混み合うことも考えられるため、予定が決まったら公式サイトから空き状況を確認してください。" },
      { type: "h2", text: "回数券・サブスクリプションをお持ちの方へ" },
      { type: "p", text: "回数券を持っている方、サブスクリプションを利用中の方については、今後の手続きを案内する専用ページが公式サイトに用意されています。払い戻しや利用期限の扱いは券種によって異なる可能性があるため、この記事では断定せず、公式の案内ページで確認をお願いしています。問い合わせは公式サイトの問い合わせフォームから可能です。" },
      { type: "p", text: "お知らせの中で運営は、「いつかかたちを変えて、またどこかでお会いできる日が来ましたら、そのときはあらためてお知らせさせてください」とも記しています。現時点で再開の時期や場所が決まっているわけではありませんが、完全な終わりではなく、形を変えた再会の可能性を残した発表です。また、閉店までの期間にはコラボレーションイベントが予定されており、詳細は近日中にお知らせするとされています。最後の期間ならではの企画に関心がある方は、公式サイトのお知らせを引き続き確認してください。" },
      { type: "p", text: "SteaMs.は、サ印帳の施設ページでは女性専用・完全予約制のサウナとして案内してきた施設です。静かな環境で過ごせる個室感のある造りが特徴で、赤坂・六本木エリアで働く人や滞在する人の利用も想定されてきました。だからこそ、閉店の報せに驚いた常連も少なくないはずです。残り期間は短いですが、発表から最終日まで約6週間の猶予が設けられているので、最後の一回を計画する時間はあります。" },
      { type: "h2", text: "サ印帳での扱い" },
      { type: "p", text: "サ印帳では、公式発表を確認したうえでSteaMs.の施設ページに閉店予定の案内を表示しています。11月30日までは通常どおり押印できます。訪問の記録を残したい方は、最終日までに訪れて押印しておくと、閉店後も自分のサ印帳に訪問の証が残ります。閉店後の施設ページは、訪問記録を振り返るためのページとして残す方針です。" },
    ],
    caution: "完全予約制です。最終受付は20時で、12月1日以降の予約はできません。回数券・サブスクリプションの手続きは公式の案内をご確認ください。",
    action: "行ってみたいと思っていた方は、予約枠が残っているうちに公式サイトで日程を確認してみてください。",
    sources: [
      { label: "SteaMs.公式サイト お知らせ「SteaMs.をご利用の皆さまへ」（2026年10月15日発表）", url: "https://steams-tokyo.com/news/post-369/" },
    ],
    sourcesCheckedAt: "2026-11-12",
    statusNote: "短報：単一の公式発表に基づく記事です。利用条件の詳細は公式サイトでご確認ください。",
    heroAlt: "SteaMs.クローズのお知らせタイトルカード",
  },
  {
    slug: "totopa-hakata-spotlight",
    searchTitle: "TOTOPA博多駅前店の料金｜基本2時間2,480円、8時〜23時営業の千年サウナ",
    status: "published",
    category: "award",
    title: "幹の太さ1m37cm、一本の樹がサウナになった。TOTOPA博多駅前店の「千年サウナ」",
    lead: "SAUNACHELIN 2026で1位に選ばれたTOTOPA 博多駅前店。公式ページに載る数字と仕組みから、樹齢800〜1000年のウエスタンレッドシダー一本で作られたサウナの姿を読み解きます。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "福岡県",
    facilityIds: ["manual-fukuoka-totopa-hakata"],
    points: [
      "サウナストーブを収める大木の幹の直径は1m37cm。樹齢800〜1000年のウエスタンレッドシダーを一本丸ごと使用（公式）",
      "男性フロア（3F）の水風呂は水深120cm。女性フロアは4Fで、構成は男女ともサウナ・水風呂・湯船が1つずつ",
      "営業時間は8時00分〜23時00分（最終受付22時00分）。基本料金は2時間2,480円（税込）",
      "完全キャッシュレスで現金は使えない。入館から精算までLINE会員証のQRコードで完結し、予約は不要",
    ],
    body: [
      { type: "p", text: "TOTOPA 博多駅前店は、福岡市博多区の博多駅前、明治公園内にあるサウナ施設です。2026年11月11日に発表されたSAUNACHELIN 2026では1位に選ばれました。公式サイトの見出しは「樹をあじわうサウナ、博多に。」で、これまでサウナを作る材料だった樹を、ここでは体験そのものに変えたと説明しています。材料は、先住民族から「生命の樹」と呼ばれるウエスタンレッドシダーです。" },
      { type: "h2", text: "一本の樹の使い切り方" },
      { type: "p", text: "象徴的なのはサウナストーブの収め方です。ストーブは一本の大木をくり抜いた中に鎮座し、その幹の直径は1m37cmあります。佐賀で出会ったという、樹齢800〜1000年を生きた大木の側面はサウナ室にオブジェとして配置され、ベンチには脚部まで同じ一本の樹で作った耳付きの一枚板が使われています。壁と天井にも厚みのある板材を用い、残った端材は館内のサインに回すことで、「捨てるところのない一本の樹のすべてが空間に宿る」という公式の説明どおりの構成になっています。" },
      { type: "p", text: "サウナ室の名前は「千年サウナ」。ロウリュウはストーブの中心部にゆっくりとかける方式で、まろやかな蒸気がレッドシダーの香りを室全体に運ぶと案内されています。" },
      { type: "h2", text: "フロア構成と水風呂" },
      { type: "factbox", title: "TOTOPA 博多駅前店の基本情報（公式）", rows: [
        { label: "所在地", value: "〒812-0011 福岡市博多区博多駅前3丁目24番3号 明治公園内" },
        { label: "営業時間", value: "8時00分〜23時00分（最終受付22時00分）" },
        { label: "フロア", value: "3Fが男性フロア、4Fが女性フロア" },
        { label: "基本料金", value: "2時間2,480円（税込）。以降30分ごとに＋500円、土日祝・特定日は＋500円" },
        { label: "支払い", value: "キャッシュレスのみ（クレジットカード・交通系IC・QR決済）。現金不可" },
        { label: "予約", value: "不要（ウォークイン制）" },
      ] },
      { type: "p", text: "3階の男性フロアと4階の女性フロアは、どちらもサウナ・水風呂・湯船を1つずつ備えた同じ構成です。男性フロアの水風呂は「頭まで浸かることを推奨する、サウナーのための水深120cm」と公式に紹介されています。浴槽にはアーティストKYNEの書き下ろしのポピーが描かれ、外気浴・内気浴のスペースも男女それぞれに用意されています。ソフトドリンクのフリードリンクは入館料に含まれ、ロッカー内ではAnkerの急速充電が使えるなど、細部の設備にも公式ページで具体的な案内があります。" },
      { type: "h2", text: "利用の流れはLINE会員証が前提" },
      { type: "list", items: [
        "TOTOPAの公式LINEを友だち追加し、会員登録するとLINE上に会員証QRコードが表示される",
        "入館ゲートに会員証QRコードをかざして入館（この時点から利用時間のカウント開始）。女性フロアへは入館ゲート手前の自動ドアでも認証する",
        "館内の有料ドリンク・フードはセルフオーダー端末で会員証を使って注文する",
        "退館時は精算機に会員証QRコードをかざし、入館料と館内利用分の合計をキャッシュレスで支払う",
      ] },
      { type: "p", text: "財布も現金も必要ない一方で、LINEアプリでの事前登録が必須です。初めて行く場合は、現地に着く前に友だち追加と会員登録を済ませておくと入館が滑らかです。年齢制限はないものの、オムツを着用している方は利用できず、小学生以下の子どもは保護者の同伴が必要です。" },
      { type: "p", text: "館内には、入館料とは別料金のフィットネスルーム（2時間1,000円・税込）もあり、男女問わず、TOTOPA会員以外でも単体で利用できます。3階受付で前払いし、時間内は出入り自由です。ラウンジではセルフオーダー端末から有料ドリンクも注文でき（有料ドリンクは男性フロアのみ）、サウナの前後に運動や仕事を組み合わせる滞在も設計されています。タオルとアメニティ、ソフトドリンクは入館料に含まれるため、手ぶらに近い形でも利用できます。" },
      { type: "h2", text: "サ印帳から行く場合" },
      { type: "p", text: "TOTOPA 博多駅前店はサ印帳に収録済みで、SAUNACHELIN 2026の受賞バッジが付いています。博多駅から近い立地のため、福岡方面への遠征の起点にもしやすい施設です。訪問したら施設ページから押印して、福岡県のサ印を集めていけます。" },
    ],
    caution: "完全キャッシュレスで現金は使えません。タトゥーがある方は、専用の隠しシール2枚以内で隠せる場合のみ利用できると公式Q&Aにあります。",
    action: "行く前に公式LINEで会員登録を済ませ、支払い手段（クレジットカード・交通系IC・QR決済）を用意しておくと安心です。",
    sources: [
      { label: "TOTOPA公式サイト「TOTOPA HAKATA — 樹をあじわうサウナ、博多に。」", url: "https://totopa.jp/hakata/" },
      { label: "TTNE「SAUNACHELIN 2026」公式サイト（2026年11月11日発表、1位）", url: "https://www.saunachelin.com/" },
    ],
    sourcesCheckedAt: "2026-11-12",
    statusNote: "開店日は公式ページに記載がなく、未確認です。そのため記事内でも時期を断定していません。",
    heroAlt: "TOTOPA博多駅前店スポットライトのタイトルカード",
  },
  {
    slug: "kanayama-hotel-sauna-renewal",
    searchTitle: "名古屋金山ホテルのサウナ新設（リニューアル）｜2026年7月、大浴場は15時30分〜24時",
    status: "published",
    category: "renewal",
    title: "金山のホテルにサウナが誕生。名古屋金山ホテル、2026年7月の大浴場リニューアルで新設",
    lead: "名古屋・金山の名古屋金山ホテルが、2026年7月に大浴場をリニューアルし、新たにサウナを併設しました。公式ページで確認できた利用時間と、サ印帳での扱いが変わった経緯を伝えます。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "愛知県",
    facilityIds: ["manual-aichi-kanayama-hotel", "manual-aichi-yutopia-takara"],
    points: [
      "2026年7月、大浴場のリニューアルにあわせてサウナを新たに併設（公式）",
      "大浴場の利用時間は15時30分〜24時00分と、朝風呂の5時00分〜9時00分。時間内は何度でも利用できる",
      "男性は2F、女性は3F。小学生以上は男女各浴場を利用",
      "宿泊者は、名古屋最大級のスパリゾート「湯～とぴあ宝」を無料で利用できる特典がある（公式）",
    ],
    body: [
      { type: "p", text: "名古屋金山ホテルは、名古屋市中区金山4丁目、金山駅近くにあるホテルです。公式サイトの施設・Spaページには「大浴場のご案内 ※2026年7月 リニューアル！」と掲げられ、「2026年7月、大浴場をリニューアルいたしました！ 新たにサウナを併設、ごゆっくりお過ごしください！」と案内されています。これまで大浴場のみだったホテルに、サウナが加わったリニューアルです。公式ページでは、この大浴場は「Spa・Sauna／大浴場・サウナ」という独立した施設案内として紹介されています。" },
      { type: "h2", text: "大浴場・サウナの利用案内" },
      { type: "factbox", title: "名古屋金山ホテルの大浴場（公式）", rows: [
        { label: "所在地", value: "〒460-0022 愛知県名古屋市中区金山4-6-25" },
        { label: "リニューアル", value: "2026年7月。大浴場を改装し、サウナを新設" },
        { label: "利用時間", value: "15時30分〜24時00分／5時00分〜9時00分（朝風呂）" },
        { label: "場所", value: "男性2F、女性3F" },
        { label: "利用方法", value: "館内着と備え付けのスリッパで利用。時間内は回数制限なし" },
        { label: "子ども", value: "小学生以上は男女各浴場を利用" },
      ] },
      { type: "p", text: "朝5時から9時までの朝風呂の時間帯にも入れるため、出張や旅行の朝にサウナで整えてから出発する使い方もできます。夜は24時まで開いており、チェックイン後の夕方から夜にかけての利用が中心になりそうです。なお、公式ページには宿泊者以外（日帰り）の利用可否の明記がないため、日帰り利用を考えている場合はホテルへ直接確認してください。" },
      { type: "h2", text: "宿泊者は「湯～とぴあ宝」も無料に" },
      { type: "p", text: "公式ページによれば、名古屋金山ホテルに宿泊した人は、名古屋最大級のスパリゾート「湯～とぴあ宝」を無料で楽しめます。フロントで無料入場券を受け取る形で、宿泊日からチェックアウト後も終日利用できます。湯～とぴあ宝へはホテルから車で約30分、金山駅からJR東海道本線で2駅の距離で、ホテルからは無料シャトルバスが毎日運行されています。ホテル内の新しいサウナで軽く整える日と、大型スパへ出かける日とを、滞在の中で使い分けることもできます。1泊のうちに2つの温浴施設を楽しめるのは、このホテルならではの構成です。" },
      { type: "h2", text: "愛知のサ印集めの拠点として" },
      { type: "p", text: "金山駅は、JR・名鉄・地下鉄が乗り入れる名古屋南部の交通の結節点です。サ印帳には愛知県の施設が119件収録されており、金山を拠点にすると市内の施設へも、郊外のスーパー銭湯へも動きやすくなります。今回のリニューアルで、駅近くのホテル自体が「泊まって押せる一湯」になったことは、愛知県のサ印集めの選択肢を一つ増やしました。出張の宿泊先にこのホテルを選べば、仕事の合間の朝風呂サウナでそのまま1件押せる計算です。" },
      { type: "p", text: "朝の時間帯は5時から9時までと幅があり、始発に近い移動の前にも立ち寄れます。夜は24時まで開いているため、夕食後の遅い時間でも慌てません。館内着と備え付けのスリッパでそのまま大浴場へ向かえる手軽さも、荷物を増やしたくない宿泊利用には向いています。" },
      { type: "p", text: "宿泊の予約については、ホテルの公式サイトが「最低価格保証」を掲げ、公式サイトからの予約が最も安いと案内しています。他の宿泊サイトで安い料金を見つけた場合は、事実確認のうえでその料金で受け付ける旨も公式サイトに明記されています。サウナ目的で泊まる場合も、まずは公式サイトのプランから確認するのが確実です。プランによって大浴場の利用条件が変わる場合があるため、予約時にあわせて確認してください。" },
      { type: "h2", text: "サ印帳では「要確認」から通常の施設になりました" },
      { type: "p", text: "サ印帳の台帳では、このホテルはサウナ設備の確認が取れるまで「要確認」の候補として扱い、押印の対象から外していました。2026年11月12日に公式ページでリニューアルとサウナ新設を確認できたため、根拠を施設ページに記録したうえで、通常の押印対象に戻しています。金山は名古屋市内でも交通の結節点で、愛知県のサ印集めの拠点にしやすい立地です。近くへ行く機会があれば、駅近くの新しいサウナとして候補に入れてみてください。" },
    ],
    caution: "日帰り利用の可否は公式ページに明記がありません。宿泊以外の利用はホテルにご確認ください。",
    action: "名古屋出張や旅行の宿泊先として使う場合は、夕方と朝の2回入れる前提で予定を組むと大浴場を満喫できます。",
    sources: [
      { label: "名古屋金山ホテル公式サイト「施設・Spa」（2026年11月12日確認）", url: "https://kanayama-hotel.jp/facility/spa/" },
    ],
    sourcesCheckedAt: "2026-11-12",
    statusNote: "単一の公式情報源に基づく記事です。料金プランや宿泊条件は公式予約ページでご確認ください。",
    heroAlt: "名古屋金山ホテル サウナ新設のタイトルカード",
  },
  {
    slug: "kumamoto-gosaincho-2026",
    searchTitle: "御サ印帳（熊本のサウナ巡り）のスタンプラリー｜配布21か所、プレゼント応募は2027年3月12日まで",
    status: "published",
    category: "event",
    title: "熊本のサウナ巡りは冊子で集める。「御サ印帳」の配布は21か所、プレゼント応募は2027年3月12日まで",
    lead: "熊本国際観光コンベンション協会が配る冊子「御サ印帳（ごさいんちょう）」で、熊本のサウナを巡って御サ印を集める企画が進んでいます。参加の流れとプレゼントの条件を整理しました。サ印帳のサ印とは別の、地域側の企画です。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "熊本県",
    facilityIds: ["st-kumamoto-82"],
    points: [
      "配布場所は21か所。冊子を受け取り、熊本の対象サウナで御サ印を集める",
      "プレゼントの応募期間は2026年10月1日から2027年3月12日まで",
      "御サ印12個でオリジナルサウナハット＆バスファンセット（抽選5名）、7個でオリジナルウォーターボトル（抽選15名）",
      "熊本城を築いた加藤清正にちなみ、サウナ巡りを「現代の武者（サ）修行」と呼ぶ趣向が紹介されている",
    ],
    body: [
      { type: "p", text: "「御サ印帳」は、熊本国際観光コンベンション協会が配布する、熊本のサウナ巡りのための冊子です。配布場所で冊子を受け取り、熊本の対象サウナを巡ってスタンプ（御サ印）を集めます。集めた数に応じて抽選プレゼントに応募できる仕組みで、応募期間は2026年10月1日から2027年3月12日までとされています。デジタルではなく紙の冊子に集める形の、地域発のスタンプラリーです。" },
      { type: "h2", text: "参加の流れ" },
      { type: "list", items: [
        "配布場所（21か所）のいずれかで「御サ印帳」の冊子を受け取る",
        "熊本の対象サウナを訪れ、御サ印を集める",
        "集めた御サ印の数に応じて、プレゼントに応募する（応募は2027年3月12日まで）",
      ] },
      { type: "p", text: "配布場所にはサウナ・温泉施設などが含まれますが、配布状況は変わることがあります。具体的な配布場所と対象施設の一覧は、主催者の公式ページで最新情報を確認してください。" },
      { type: "h2", text: "プレゼントと応募条件" },
      { type: "table", caption: "御サ印帳のプレゼント（主催者発表）", head: ["御サ印の数", "プレゼント", "当選"], rows: [
        ["12個", "「EN° SAUNA」SEN氏制作 オリジナルサウナハット＆バスファンセット", "抽選5名"],
        ["7個", "御サ印帳オリジナルウォーターボトル", "抽選15名"],
      ] },
      { type: "factbox", title: "御サ印帳の概要", rows: [
        { label: "企画名", value: "御サ印帳（ごさいんちょう）" },
        { label: "主催", value: "熊本国際観光コンベンション協会" },
        { label: "配布場所", value: "21か所" },
        { label: "応募期間", value: "2026年10月1日〜2027年3月12日" },
        { label: "舞台", value: "熊本県のサウナ" },
      ] },
      { type: "h2", text: "約5か月の長期企画。焦らず巡れる設計" },
      { type: "p", text: "応募の締め切りは2027年3月12日で、この記事の公開時点（2026年11月）から数えても約4か月の期間が残っています。週末ごとに1〜2か所ずつ巡るペースでも、プレゼントの条件である7個や12個に届く計算です。年末年始の帰省や冬の旅行と組み合わせて熊本を訪れる人にとっても、冊子を受け取ってからゆっくり計画を立てられる長さです。ただし、配布場所の冊子には数に限りがある可能性もあるため、熊本へ行く日程が決まっている人は早めに受け取っておくほうが安心です。配布状況は主催者の公式ページで確認してください。" },
      { type: "p", text: "紙の冊子に印が一つずつ増えていく感覚は、デジタルのスタンプラリーとは違う手ざわりがあります。御朱印帳を携えて寺社を巡る文化と地続きの企画で、熊本の場合は城下町という土地の性格ともよく合います。サ印帳の「サウナ御朱印」のページでも紹介しているとおり、施設や地域が発行する実物の印を集める企画は全国にいくつかあり、御サ印帳はその地域密着型の代表例です。" },
      { type: "h2", text: "サ印帳のサ印とは別物です" },
      { type: "p", text: "名前が似ていますが、「御サ印帳」は熊本の地域企画で、本サイト「サ印帳」のサ印とは関係ありません。御サ印は紙の冊子に集めるもので、サ印帳のアプリ内には記録されません。熊本を巡る際は、御サ印帳で地域の企画に参加しながら、訪れた施設をサ印帳でも押印しておくと、2つの記録を並行して楽しめます。サ印帳には熊本県の施設が97件収録されており、熊本市中央区本荘町の湯らっくす（サウナと天然温泉 湯らっくす）のような大型施設から、各地の温泉施設までを検索できます。御サ印帳の対象施設かどうかは、主催者の公式情報で確認してください。" },
      { type: "p", text: "この企画は2026年10月1日に始まっており、応募期間の開始も同じ日です。始まって間もない時期は配布場所の認知もこれから広がっていく段階のため、受け取りに行く際は、その場所が配布場所であることを公式ページで再確認してから向かうと確実です。冊子の受け取りは各配布場所の営業時間内に限られるので、到着が夜遅くなる日は、受け取りを翌日に回す計画にしておくと慌てません。" },
      { type: "p", text: "巡り方の組み立て方としては、まず配布場所で冊子を受け取り、その日のうちに近くの対象施設で1つ目の御サ印を押すのが滑らかです。熊本市内に宿泊する場合は、市内の施設を数か所まとめて巡る日と、少し足を伸ばして県内の温泉地を巡る日を分けると、移動の無駄が減ります。冊子は紙なので、濡れた手で扱わない、サウナのロッカーに預ける前に受け取る順番を考える、といった小さな注意も効いてきます。集めた御サ印の数は、応募の条件（7個・12個）と照らして、ときどき数え直しておくと安心です。" },
    ],
    caution: "配布場所・対象施設は変わることがあります。最新の配布状況は熊本国際観光コンベンション協会の公式ページでご確認ください。",
    action: "熊本へ行く予定がある人は、まず配布場所で冊子を受け取るところから始めてみてください。",
    sources: [
      { label: "熊本国際観光コンベンション協会 公式サイト（御サ印帳の案内）", url: "https://kumamoto-icb.or.jp/" },
    ],
    sourcesCheckedAt: "2026-11-12",
    statusNote: "プレゼントの内容と応募期間は主催者の公式案内に基づきます。対象施設の一覧は公式ページでご確認ください。関連施設として挙げた湯らっくすは熊本のサウナの紹介であり、対象施設であることを示すものではありません。",
    eventEndDate: "2027-03-12",
    heroAlt: "熊本「御サ印帳」紹介のタイトルカード",
  },
  {
    slug: "koganeyu-shinjuku-spotlight",
    searchTitle: "黄金湯 新宿の料金とサウナ（東新宿の銭湯）｜入浴料600円、サウナは＋800円から",
    status: "published",
    category: "opening",
    title: "築50年の銭湯が、黄金湯の2号店になった。東新宿の「THE CAVE」は男女で別の顔を見せる",
    lead: "墨田区錦糸町の老舗銭湯「黄金湯」の2号店として東新宿に開いた黄金湯 新宿が、SAUNACHELIN 2026で6位に入りました。引き継がれた銭湯の経緯と、公式ページで確認できる料金・営業時間をまとめます。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "東京都",
    facilityIds: ["manual-tokyo-koganeyu-shinjuku", "si-tokyo-9134"],
    points: [
      "東新宿にあった築50年の銭湯「金沢浴場」を、錦糸町の黄金湯が引き継ぐ形でオープンした2号店",
      "サウナゾーンは「THE CAVE」。男性用は溶岩タイルの「THE ABYSS」、女性用は曲線の円形「THE COCOON」と性格が異なる",
      "入浴料は大人600円。サウナは1時間45分のオプションで、時間帯により＋800円から",
      "営業は12時30分から翌9時30分まで（2026年8月26日以降の案内）。定休日は第一・第三火曜日",
    ],
    body: [
      { type: "p", text: "黄金湯 新宿は、東京都新宿区新宿7丁目、東新宿エリアにある銭湯です。SAUNACHELIN 2026の公式発表によれば、墨田区錦糸町の老舗銭湯「黄金湯」が、東新宿に建つ築50年の銭湯「金沢浴場」を引き継ぐ形でオープンした2号店にあたります。内装設計は建築家・永山祐子氏が手がけ、当時のタイル絵や曲面天井といった過去の断片を残しながら、新しいレイヤーを重ねた空間だと紹介されています。閉店ではなく「引き継ぐ」形で銭湯が残った事例として、2026年11月11日発表のSAUNACHELIN 2026では6位に選ばれました。" },
      { type: "h2", text: "サウナゾーン「THE CAVE」は男女で別設計" },
      { type: "p", text: "浴室には36〜37℃の高濃度炭酸泉、41〜42℃の薬湯、天然地下水を使った水風呂が備わります。サウナゾーンの名前は「THE CAVE」で、男女で性格の異なる2室に分かれています。男性用「THE ABYSS」は溶岩タイルを敷き詰めた洞窟のような空間で、2基のオートロウリュと選曲された音楽が没入感をつくります。女性用「THE COCOON」は曲線で包まれた円形の部屋で、セルフロウリュの香りを日替わりで楽しめます。両室とも水風呂は地下水から泡が湧き上がる「美泡水風呂」で、女性側は15〜16℃に保たれていると公式発表にあります。番台エリアには自社醸造のクラフトビールを提供するビアバーとDJブースも併設されています。" },
      { type: "h2", text: "料金と営業時間" },
      { type: "factbox", title: "黄金湯 新宿の基本情報（公式）", rows: [
        { label: "所在地", value: "〒160-0022 東京都新宿区新宿7丁目22-11 金沢マンション1F" },
        { label: "営業時間", value: "12時30分〜翌9時30分（2026年8月26日以降の案内。開始当初は24時00分まで）" },
        { label: "定休日", value: "第一・第三火曜日（2026年11月は17日）" },
        { label: "入浴料", value: "大人600円（中学生以上）、小学生200円、幼児100円" },
        { label: "支払い", value: "現金とPayPay（共通入浴券は現金のみ）" },
      ] },
      { type: "table", caption: "サウナオプション料金（1時間45分、入浴料に追加）", head: ["時間帯", "平日", "土日祝"], rows: [
        ["5時00分〜9時30分", "＋800円", "＋900円"],
        ["12時30分〜17時00分", "＋850円", "＋950円"],
        ["17時00分〜23時00分", "＋950円", "＋1,050円"],
        ["23時00分〜5時00分", "＋1,150円", "＋1,250円"],
      ] },
      { type: "p", text: "サウナは時間帯で料金が変わるオプション制で、深夜から早朝の時間帯まで設定があるのが特徴です。貸しタオルセットは＋300円から（サウナ利用の場合は250円から）と案内されています。営業時間が深夜をまたぐため、仕事帰りの遅い時間や、早朝の利用など、生活リズムに合わせた使い方がしやすい銭湯です。" },
      { type: "h2", text: "銭湯の新しい使い方も詰まっている" },
      { type: "p", text: "番台エリアに併設されたビアバーでは、黄金湯の自社醸造のクラフトビールが提供され、DJブースも置かれています。湯上がりに音楽とビールを楽しむ場所までが銭湯の中に収まっているのは、下町の社交場だった銭湯の役割を現代の形で引き継ぐ試みです。設備面でもう一つ目を引くのが給湯で、太陽熱で温めた湯を浴槽やシャワーに使う設備は、民間企業として初めて東京都の助成の承認を受けて導入されたと、SAUNACHELINの公式発表で紹介されています。古い銭湯の骨格に、新しい技術と文化を重ねた点が、受賞の評価にもつながったようです。" },
      { type: "p", text: "利用前に知っておきたいのは、男女の入れ替え日があることです。公式サイトのお知らせには「祝日のため男女入れ替え日ではありません」といった案内が見られ、日によって男女が利用できる側が入れ替わる運用がうかがえます。THE ABYSSとTHE COCOONは男女で別の設計なので、入りたい側のサウナを狙う場合は、訪問日の入れ替え有無を公式サイトで確かめてから出かけてください。" },
      { type: "h2", text: "錦糸町の本店との関係" },
      { type: "p", text: "本店の黄金湯は墨田区錦糸町にある老舗銭湯で、2020年のSAUNACHELINにも選ばれた施設です。新宿店はその2号店ですが、場所も空間も別の施設です。サ印帳では新宿店と本店を別々の施設ページで掲載しているので、訪問の際は間違えないよう施設名と住所を確認してください。なお、新宿店の公式ページにはタトゥーの可否の記載がないため、この記事では触れていません。利用条件の詳細は公式ページで確認をお願いします。" },
    ],
    caution: "定休日は第一・第三火曜日です。営業時間の案内は時期で変わっているため、出かける前に公式ページの最新情報をご確認ください。",
    action: "東新宿・若松河田方面に行く機会があれば、深夜営業を生かして仕事帰りの一湯にも使えます。訪問したらサ印帳で押印を。",
    sources: [
      { label: "黄金湯公式サイト「黄金湯 新宿店」（2026年11月12日確認）", url: "https://koganeyu.com/shinjuku" },
      { label: "TTNE「SAUNACHELIN 2026」公式サイト（2026年11月11日発表、6位）", url: "https://www.saunachelin.com/" },
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "黄金湯 新宿スポットライトのタイトルカード",
  },
  {
    slug: "takanawa-saunas-opening",
    searchTitle: "高輪SAUNASのオープン｜2026年2月9日開業、平日4時間は男性3,700円・女性3,200円",
    status: "published",
    category: "opening",
    title: "サウナ室8室と2種の水風呂。高輪ゲートウェイ駅直結「高輪SAUNAS」が2026年2月9日に開業",
    lead: "JR高輪ゲートウェイ駅直結のニュウマン高輪North 5Fに、渋谷SAUNASを運営する株式会社TOYOKEの「高輪SAUNAS」が2026年2月9日に開業しました。サウナ室は男性5室・女性3室の計8室、水風呂は男女とも2種類。営業は11:00から深夜26:00までで、平日4時間は男性3,700円・女性3,200円から利用できます。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "東京都",
    facilityIds: [
      "si-100877"
    ],
    points: [
      "2026年2月9日開業。JR高輪ゲートウェイ駅直結、ニュウマン高輪 North 5F",
      "サウナ室は男性5室・女性3室の計8室。ほかに貸切対応のプライベートサウナも用意",
      "水風呂は男女ともに2種類。サウナ室内ではアウフグースやウィスキングなどのプログラムを毎日実施",
      "営業時間は11:00〜26:00。平日4時間は男性3,700円・女性3,200円、予約なしで利用できる",
      "SAUNACHELIN 2026で第2位に選出。総合プロデュースは『サ道』著者のタナカカツキ"
    ],
    body: [
      {
        type: "p",
        text: "2026年2月9日、JR高輪ゲートウェイ駅に直結するニュウマン高輪 Northの5階に「高輪SAUNAS」がグランドオープンしました。所在地は東京都港区高輪2丁目21-1です。運営は渋谷の人気施設「渋谷SAUNAS」と同じ株式会社TOYOKEで、総合プロデュースは『サ道』の著者であるタナカカツキが手がけています。コンセプトは「都市での休息と回復」。駅直結の商業施設の中に、仕事帰りや休日に立ち寄って心身を整えるための都市型リトリートとして設計された施設です。開業から約9か月後の2026年11月には、SAUNACHELIN 2026で第2位に選出されました。"
      },
      {
        type: "h2",
        text: "高輪ゲートウェイ駅直結、ニュウマン高輪5Fに開業"
      },
      {
        type: "p",
        text: "最大の特徴は立地です。高輪ゲートウェイ駅直結のため、雨の日でも外に出ずにたどり着けます。営業時間は11:00から深夜26:00（翌2:00）までで、予約なしで利用できる気軽さも魅力です。館内にはサウナだけでなく、レストラン、ワークスペース、ナップスペース、アロマラボが併設されており、入浴の前後に食事や休憩、軽い仕事まで済ませられる構成になっています。なお、12歳未満は入店できないため、大人向けの落ち着いた利用環境が保たれています。"
      },
      {
        type: "h2",
        text: "男性5室・女性3室、テーマの違うサウナ室と2種の水風呂"
      },
      {
        type: "p",
        text: "サウナ室は男性5室・女性3室の計8室を用意し、それぞれに異なるテーマを持たせています。ほかに、ウィスキングの施術やグループでの貸切に対応するプライベートサウナもあります。水風呂は男女ともに2種類を備え、湯船も完備しているため、温冷交代浴の締めに体を温め直すこともできます。公式サイトの日次プログラム表ではサウナ室の温度は80℃と表示されています（水風呂の水温や各室の定員は公式に数値が公表されていません）。サウナ室内では、アウフグースやウィスキングをはじめとする多彩なリトリートプログラムが日々実施されています。"
      },
      {
        type: "list",
        items: [
          "アウフグース（熱波を送るプログラム）",
          "ウィスキング（枝葉で体を温める施術。プライベートサウナでも対応）",
          "サウンドリトリート・ハーバルリトリート",
          "スクラブなどのリトリートプログラム"
        ]
      },
      {
        type: "h2",
        text: "料金と営業時間｜平日4時間3,700円から、深夜26時まで"
      },
      {
        type: "table",
        caption: "高輪SAUNASの料金（公式サイト、税込）",
        head: [
          "プラン",
          "平日",
          "土日祝・特定日"
        ],
        rows: [
          [
            "通常入場料（4時間）",
            "男性3,700円／女性3,200円",
            "男性4,400円／女性3,900円"
          ],
          [
            "ショートプラン（80分）",
            "男性2,800円／女性2,500円",
            "―"
          ],
          [
            "夜割（3時間、22:00以降の入店）",
            "男性2,600円／女性2,100円",
            "男性3,300円／女性2,800円"
          ]
        ]
      },
      {
        type: "p",
        text: "延長料金は1時間500円、フリー延長は1,000円で、料金はいずれも税込です。22:00以降に入店する夜割は3時間制で、平日なら男性2,600円・女性2,100円と、仕事帰りの遅い時間でも使いやすい価格設定になっています。短時間で汗を流したい日は80分のショートプラン、プログラムまでじっくり楽しみたい日は通常入場料と、滞在時間で選べるのが高輪SAUNASの料金体系の特徴です。"
      },
      {
        type: "factbox",
        title: "高輪SAUNASの基本情報",
        rows: [
          {
            label: "開業日",
            value: "2026年2月9日"
          },
          {
            label: "所在地",
            value: "東京都港区高輪2丁目21-1（ニュウマン高輪 North 5F）"
          },
          {
            label: "アクセス",
            value: "JR高輪ゲートウェイ駅直結"
          },
          {
            label: "営業時間",
            value: "11:00〜26:00"
          },
          {
            label: "運営",
            value: "株式会社TOYOKE（総合プロデュース：タナカカツキ）"
          }
        ]
      },
      {
        type: "h2",
        text: "SAUNACHELIN 2026で第2位、サ印帳で押印しよう"
      },
      {
        type: "p",
        text: "2026年11月11日に発表されたSAUNACHELIN 2026では、高輪SAUNASが第2位に選出されました。開業から1年足らずでの上位選出で、駅直結の利便性と、8室のサウナ室やプログラムの充実ぶりが評価された形です。高輪ゲートウェイ駅周辺でサ活をするなら立ち寄りたい一軒で、訪問したらサ印帳で押印して記録に残せます。サ印帳では東京都の施設として登録されているため、港区エリアのサ印集めにも組み込めます。料金やプログラムのスケジュールは変わることがあるため、出かける前に公式サイトの案内で最新情報を確認してください。"
      }
    ],
    caution: "料金・営業時間は変更される場合があります。12歳未満は入店できません。プログラムの開催時間は公式サイトの日次スケジュールで確認してください。",
    action: "高輪ゲートウェイ駅直結なので、仕事帰りや出張の合間にも立ち寄れます。訪問したらサ印帳で押印し、東京都のサ印集めに記録を残しましょう。",
    sources: [
      {
        label: "高輪SAUNAS 公式サイト（2026年11月12日確認）",
        url: "https://saunas-saunas.com/takanawa/"
      },
      {
        label: "高輪SAUNAS 公式サイト「ご利用案内」（2026年11月12日確認）",
        url: "https://saunas-saunas.com/takanawa/guide"
      },
      {
        label: "株式会社TOYOKE プレスリリース（PR TIMES配信、2026年11月12日確認）",
        url: "https://classy-online.jp/prtimes/item-6007/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "高輪SAUNASのタイトルカード"
  },
  {
    slug: "saunametsa-oimachi-opening",
    searchTitle: "サウナメッツァ大井町トラックスのオープン｜2026年3月28日、平日は男性70分1,980円から",
    status: "published",
    category: "opening",
    title: "日本初のトラムサウナが大井町に。駅直結・朝6時から入れる「サウナメッツァ大井町トラックス」が2026年3月28日オープン",
    lead: "大井町駅直結の複合施設OIMACHI TRACKSの4階に「サウナメッツァ大井町トラックス」が2026年3月28日にオープンしました。目玉は日本初のトラムサウナで、営業は朝6:00から翌深夜2:00まで。平日はタオルセット込みで男性70分1,980円・女性100分1,980円から利用できます。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "東京都",
    facilityIds: [
      "manual-tokyo-saunametsa-oimachi"
    ],
    points: [
      "2026年3月28日オープン。大井町駅直結の複合施設OIMACHI TRACKS 4F",
      "日本初のトラムサウナ（男性用）。座席のボタンを押すと蒸気が立ち上がり、走行演出が始まる",
      "営業時間は朝6:00〜翌深夜2:00（最終入館1:00）。キャッシュレス専用で、利用は16歳以上",
      "平日は男性70分1,980円・女性100分1,980円（タオルセット込み）。フリータイムは3,980円",
      "SAUNACHELIN 2026で全国4位に選出"
    ],
    body: [
      {
        type: "p",
        text: "2026年3月28日11:00、大井町駅直結の複合施設「OIMACHI TRACKS」の4階に「サウナメッツァ大井町トラックス」がオープンしました。所在地は東京都品川区広町2丁目1番3号、HOTEL & RESIDENCE TOWERの4階です。運営は「竜泉寺の湯」や「スパメッツァ」を展開するオークランド観光開発で、人気施設「スパメッツァおおたか竜泉寺の湯」の運営会社が手がける都市型リカバリースパとして開業しました。開業から約8か月後の2026年11月には、SAUNACHELIN 2026で全国4位に選ばれています。"
      },
      {
        type: "h2",
        text: "大井町駅直結、OIMACHI TRACKS 4階に2026年3月28日オープン"
      },
      {
        type: "p",
        text: "立地は大井町駅直結で、駅ビルからそのまま入館できます。営業時間は朝6:00から翌深夜2:00まで（最終入館1:00）と長く、出勤前の朝サウナから仕事帰りの深夜利用まで幅広い時間帯をカバーします（不定休）。館内にはワークスペースや食事処、リラクゼーションも併設されており、サウナの前後に食事や休憩を済ませられる構成です。都市の駅前にありながら、滞在型のスパとして設計されているのが特徴です。朝6時開館は都内の大型施設でも早く、始発の時間帯から入れるため、出勤前に汗を流す使い方もできます。"
      },
      {
        type: "list",
        items: [
          "ワークスペースを併設し、入浴の前後に仕事ができる",
          "食事処とリラクゼーションを併設し、滞在型の利用に対応",
          "大井町駅直結で、雨の日でも外に出ずに入館できる"
        ]
      },
      {
        type: "h2",
        text: "日本初のトラムサウナ｜ボタンで蒸気と走行演出が始まる"
      },
      {
        type: "p",
        text: "目玉は日本初の「トラムサウナ」（男性用）です。大井町駅に隣接する車両基地から着想を得て、木製トラム（路面電車）の車内を再現したサウナ室で、内装は全てウエスタンレッドシダーで仕上げられています。座席のボタンを押すと蒸気が立ち上がり、走行演出が始まるという仕掛け付きで、電車の旅を思わせる没入感のある空間です。駅前の立地と土地の記憶を掛け合わせた、ここでしか体験できないサウナ室といえます。"
      },
      {
        type: "p",
        text: "サウナ室はトラムサウナだけではありません。希少材として知られるケロを使ったサウナ室、ハーブや薬草の香りが広がる女性専用サウナなど、コンセプトの異なるサウナ室が展開されています（公式サイト）。性別ごとに異なるテーマの室を用意し、どの室に入るかで体験が変わる設計です。各室の温度や水風呂の詳細な数値は公式サイトのトップページには明記されていないため、現地で体感して確かめる楽しみもあります。"
      },
      {
        type: "h2",
        text: "朝6時〜深夜2時、平日70分1,980円からの料金体系"
      },
      {
        type: "table",
        caption: "サウナメッツァ大井町トラックスの平日料金（公式サイト、タオルセット込み）",
        head: [
          "プラン",
          "料金"
        ],
        rows: [
          [
            "男性 70分",
            "1,980円"
          ],
          [
            "女性 100分",
            "1,980円"
          ],
          [
            "フリータイム（6:00〜18:00、レンタル館内着付き）",
            "3,980円"
          ]
        ]
      },
      {
        type: "p",
        text: "平日の料金は同じ1,980円でも、男性は70分・女性は100分と利用時間に差がつけられています。朝6:00から18:00まで使えるフリータイムは3,980円で、レンタル館内着が付くため、館内の食事処やワークスペースと組み合わせた長時間滞在にも向いています。支払いはキャッシュレス専用で現金は使えず、利用は16歳以上に限られます。"
      },
      {
        type: "factbox",
        title: "サウナメッツァ大井町トラックスの基本情報",
        rows: [
          {
            label: "開業日",
            value: "2026年3月28日"
          },
          {
            label: "所在地",
            value: "東京都品川区広町2丁目1番3号（OIMACHI TRACKS 4F）"
          },
          {
            label: "営業時間",
            value: "6:00〜翌2:00（最終入館1:00）、不定休"
          },
          {
            label: "支払い",
            value: "キャッシュレス専用（現金不可）"
          },
          {
            label: "利用条件",
            value: "16歳以上"
          },
          {
            label: "運営",
            value: "オークランド観光開発"
          }
        ]
      },
      {
        type: "h2",
        text: "SAUNACHELIN 2026で4位、サ印帳で押印しよう"
      },
      {
        type: "p",
        text: "2026年11月11日に発表されたSAUNACHELIN 2026では、サウナメッツァ大井町トラックスが全国4位に選ばれました。開業の年に全国の上位へ食い込んだことからも、トラムサウナの独創性と駅前立地の使いやすさが評価されたことがうかがえます。大井町でサ活をする際の第一候補で、訪問したらサ印帳で押印して記録に残しましょう。土日祝の料金や最新の営業案内は公式サイトで確認してから出かけてください。"
      }
    ],
    caution: "現金は使えず、支払いはキャッシュレス決済のみです。利用は16歳以上。不定休のため営業日を確認してから出かけてください。土日祝の料金は公式サイトの料金表で確認してください。",
    action: "大井町駅直結で朝6時から入れるので、出勤前の朝サウナにも使えます。日本初のトラムサウナを体験したら、サ印帳で押印して記録に残しましょう。",
    sources: [
      {
        label: "サウナメッツァ大井町トラックス 公式サイト（2026年11月12日確認）",
        url: "https://ryusenjinoyu.com/saunametsaoimachi/"
      },
      {
        label: "オークランド観光開発 プレスリリース（共同通信PR Wire転載、2026年11月12日確認）",
        url: "https://ovo.kyodo.co.jp/news/life/travel-news/a-2081098"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "サウナメッツァ大井町トラックスのタイトルカード"
  },
  {
    slug: "mainichi-sauna-makuhari-opening",
    searchTitle: "毎日サウナ東京 幕張店のオープン｜2026年5月1日、千葉市美浜区で24時間営業",
    status: "published",
    category: "opening",
    title: "薪・ケロ・遠赤、5つのサウナと3種の水風呂。24時間営業「毎日サウナ東京 幕張店」が2026年5月1日オープン",
    lead: "「サウナ東京」のテーマパーク的な体験と「毎日サウナ」の薪サウナを融合した新ブランド「毎日サウナ東京」の1号店が、2026年5月1日に千葉市美浜区の幕張にオープンしました。サウナ室は5室、水風呂は水温15℃前後の冷水を含む3種で、24時間営業。ととのいスペースは約70席を備えます。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "千葉県",
    facilityIds: [
      "si-chiba-114510"
    ],
    points: [
      "2026年5月1日オープン。新ブランド「毎日サウナ東京」の1号店で、24時間営業",
      "サウナ室は5室。薪火サウナは最大34名着座、ケロ蒸喜乱舞サウナは20名以上を収容",
      "水風呂は3種。水温15℃前後・水深90cmの冷水、22℃の涼水、天然地下水の「天然水の滝」",
      "ととのいスペースはイス・ベッド合計約70席。駐車場は210台（共同）、JR幕張本郷駅から徒歩15分"
    ],
    body: [
      {
        type: "p",
        text: "2026年5月1日、新ブランド「毎日サウナ東京」の1号店となる「毎日サウナ東京 幕張店」が、千葉県千葉市美浜区幕張西2丁目1-4にオープンしました。運営はSAUNA TOKYO AKASAKA株式会社です。都市型サウナ「サウナ東京」のテーマパーク的な体験と、薪サウナで知られる「毎日サウナ」の持ち味を融合した新業態として発表され、両ブランドのファンの注目を集めました。サウナ室5室・水風呂3種・風呂3種を備える大型施設で、24時間営業という点も大きな特徴です。"
      },
      {
        type: "h2",
        text: "サウナ東京×毎日サウナ、新ブランド1号店が幕張に"
      },
      {
        type: "p",
        text: "所在地は千葉市美浜区幕張西2丁目1-4で、JR幕張本郷駅から徒歩15分。駐車場は210台（共同）を備え、駐輪場もあるため、電車でも車でも通いやすい立地です。営業は24時間で、早朝や深夜の利用も可能ですが、一部設備にはメンテナンス・清掃の時間帯があるため、狙いの設備がある場合は事前に公式サイトで確認しておくと安心です。新ブランドの1号店という位置づけで、今後の展開の起点になる施設です。"
      },
      {
        type: "h2",
        text: "5つのサウナ室｜34名が入れる薪火サウナから瞑想マグマ蒸気まで"
      },
      {
        type: "table",
        caption: "毎日サウナ東京 幕張店のサウナ室（公式発表）",
        head: [
          "サウナ室",
          "特徴"
        ],
        rows: [
          [
            "薪火サウナ",
            "薪ストーブのサウナ。最大34名が着座可能"
          ],
          [
            "ケロ蒸喜乱舞サウナ",
            "フィンランド産ケロ材の室内。20名以上収容し、新型ストーブでオートロウリュとセルフロウリュに対応"
          ],
          [
            "薬草戸棚蒸風呂サウナ",
            "江戸時代の戸棚風呂を現代的に再構築した蒸風呂"
          ],
          [
            "瞑想マグマ蒸気サウナ",
            "濃密な蒸気に包まれる瞑想向けのサウナ"
          ],
          [
            "令和遠赤サウナ",
            "GSVガスヒーターによる70〜80℃の中温域"
          ]
        ]
      },
      {
        type: "p",
        text: "5室はいずれも方向性が異なります。看板は最大34名が着座できる薪火サウナと、フィンランド産ケロ材を使ったケロ蒸喜乱舞サウナ。江戸時代の戸棚風呂を現代に置き換えた薬草戸棚蒸風呂、濃密な蒸気の瞑想マグマ蒸気、70〜80℃の中温域でじっくり入れる令和遠赤と、熱さの質そのものが室ごとに切り替わる構成です。薪・ケロ・遠赤という異なる熱源を1軒で巡れる施設は、全国的にも多くありません。薪の炎のそばで汗をかく体験、ケロ材の香りに包まれる蒸気、薬草の香りが漂う蒸風呂、蒸気に没入する瞑想空間、遠赤外線でじっくり温まる中温域と、入る順番を考えるだけで一日のプランが組めるほど選択肢が用意されています。熱源の個性で施設を選ぶ時代にあって、その違いを1軒の中で比べられるのは新ブランドならではの強みです。"
      },
      {
        type: "h2",
        text: "水風呂は3種｜15℃・水深90cmの冷水と22℃の涼水"
      },
      {
        type: "p",
        text: "水風呂は3種を用意しています。「天然水の滝」は、地下深層から汲み上げた天然地下水を掛け流しにした水風呂。「冷水」は水温15℃前後・軟水で、水深は90cmと深めに設計されています。「涼水」は水温22℃・軟水にバイブラを加えたもので、水深は60cm。キンキンの冷たさで締めたいときと、穏やかにクールダウンしたいときで使い分けられるのが魅力です。風呂も3種あり、縦5.6m×横7.4mの特濃炭酸泉、ジェットバス、美泡の湯が揃います。"
      },
      {
        type: "list",
        items: [
          "天然水の滝：天然地下水を掛け流しにした水風呂",
          "冷水：水温15℃前後、軟水、水深90cm",
          "涼水：水温22℃、軟水＋バイブラ、水深60cm",
          "風呂は特濃炭酸泉（縦5.6m×横7.4m）、ジェットバス、美泡の湯の3種"
        ]
      },
      {
        type: "h2",
        text: "24時間営業、約70席のととのいスペースと駐車場210台"
      },
      {
        type: "p",
        text: "ととのいスペースはイスとベッドを合わせて約70席を備え、内気浴・外気浴の両方に対応します。エリア内にはドリンクカウンターも併設されており、移動せずに水分補給ができます。24時間営業のため、出勤前・仕事帰り・深夜と、生活リズムに合わせた使い方が可能です。幕張エリアで本格的な薪サウナとケロサウナを体験できる貴重な一軒で、訪問したらサ印帳で押印して千葉県の記録に加えましょう。"
      },
      {
        type: "factbox",
        title: "毎日サウナ東京 幕張店の基本情報",
        rows: [
          {
            label: "開業日",
            value: "2026年5月1日"
          },
          {
            label: "所在地",
            value: "千葉県千葉市美浜区幕張西2丁目1-4"
          },
          {
            label: "アクセス",
            value: "JR幕張本郷駅から徒歩15分"
          },
          {
            label: "営業時間",
            value: "24時間営業（一部設備はメンテナンス・清掃時間あり）"
          },
          {
            label: "駐車場",
            value: "210台（共同）、駐輪場あり"
          },
          {
            label: "運営",
            value: "SAUNA TOKYO AKASAKA株式会社"
          }
        ]
      }
    ],
    caution: "入館料金は公式発表の範囲では確認できなかったため、公式サイトで確認してください。24時間営業でも一部設備にはメンテナンス・清掃の時間帯があります。",
    action: "24時間営業なので、早朝でも深夜でも自分のペースで入れます。5室のサウナと3種の水風呂を巡ったら、サ印帳で押印して千葉県の記録に加えましょう。",
    sources: [
      {
        label: "毎日サウナ東京 公式サイト（2026年11月12日確認）",
        url: "https://everyday-sauna-tokyo.com/"
      },
      {
        label: "SAUNA TOKYO AKASAKA株式会社 プレスリリース（@Press配信、2026年11月12日確認）",
        url: "https://www.atpress.ne.jp/news/588299"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "毎日サウナ東京 幕張店のタイトルカード"
  },
  {
    slug: "jin6-sauna-opening",
    searchTitle: "JIN6サウナ（唐津・呼子）のオープン｜2025年11月28日、日帰りは平日2,970円",
    status: "published",
    category: "opening",
    title: "イカの生け簀が水風呂に。呼子の港町に生まれた男女兼用サウナ「JIN6サウナ」が2025年11月28日オープン",
    lead: "イカの活造りで知られる佐賀県唐津市呼子に、水着着用の男女兼用サウナ「JIN6サウナ」が2025年11月28日にオープンしました。サウナ室は鯨・イカ・唐津焼をテーマにした3室で、水風呂にはイカの生け簀をそのまま活用。日帰り利用は2時間半制で、大人平日2,970円（税込）から利用できます。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "佐賀県",
    facilityIds: [
      "si-saga-104474"
    ],
    points: [
      "2025年11月28日オープン。中尾甚六HOTEL内の施設で、ホテル本館は2026年1月30日に開業",
      "サウナ室は3室。鯨サウナには「潮吹きタイム」、唐津焼 窯サウナでは唐津茶のセルフロウリュができる",
      "水風呂はイカの生け簀を使う「イケス水風呂」と、漁師町を一望できるガラス張りの「空中水風呂」",
      "日帰りは2時間半制で大人 平日2,970円・休日3,850円（税込、タオルセット無料）。営業時間は10:00〜22:00"
    ],
    body: [
      {
        type: "p",
        text: "2025年11月28日、佐賀県唐津市呼子町呼子3079の中尾甚六HOTEL内に「JIN6サウナ」がグランドオープンしました。呼子は朝市とイカの活造りで知られる港町です。サウナはホテル本館（2026年1月30日開業）に先行してオープンし、サウナ監修は太田広氏が担当。水着着用の男女兼用施設で、予約不要の日帰り利用ができます。駐車場は30台。港町の文化そのものをテーマに組み立てた、全国でも珍しいタイプのサウナです。SAUNACHELIN 2026では第3位に選出されました。"
      },
      {
        type: "h2",
        text: "呼子朝市で知られる港町に、2025年11月28日オープン"
      },
      {
        type: "p",
        text: "呼子は、朝市とイカで全国に知られる漁師町です。その港町の一角に開業したJIN6サウナは、中尾甚六HOTEL内の施設として生まれました。宿泊者だけでなく日帰り利用も可能で、営業時間は10:00〜22:00（最終入館21:00）。水着着用の男女兼用のため、家族やカップル、グループでも一緒に入れるのが大きな特徴です。呼子朝市や呼子大橋といった観光と組み合わせた日帰り旅の拠点にもなります。"
      },
      {
        type: "h2",
        text: "鯨・イカ・唐津焼、呼子の文化がテーマの3つのサウナ室"
      },
      {
        type: "p",
        text: "サウナ室は3室で、いずれも呼子の文化がモチーフです。「鯨サウナ」は深海や鯨の腹の中をイメージした没入型の空間で、「潮吹きタイム」と呼ばれる演出があります。「イカサウナ」はイカをモチーフにした曲線の空間で、港を望む大きな窓を持ち、ハーブやイカ墨のロウリュが楽しめます。「唐津焼 窯サウナ」は、400年の歴史を持つ唐津焼の窯で使われていたレンガと土を活用した室で、唐津茶のセルフロウリュができる設計です。土地の素材と物語をそのままサウナ室に持ち込んだ構成になっています。"
      },
      {
        type: "list",
        items: [
          "鯨サウナ：深海や鯨の腹の中をイメージした没入型の室で、「潮吹きタイム」の演出がある",
          "イカサウナ：イカをモチーフにした曲線の空間。港を望む大きな窓があり、ハーブやイカ墨のロウリュが楽しめる",
          "唐津焼 窯サウナ：唐津焼の窯で使われていたレンガと土を活用し、唐津茶のセルフロウリュができる"
        ]
      },
      {
        type: "h2",
        text: "イケス水風呂と、空に浮かぶガラス張りの空中水風呂"
      },
      {
        type: "p",
        text: "水風呂は2種。「イケス水風呂」は、イカの生け簀をそのまま活用したもので、港町ならではの発想が光ります。「空中水風呂」は、漁師町を一望できるガラス張りの水風呂です。このほか足腰湯を備え、外気浴は1Fテラスと2F展望デッキで楽しめます。休憩用にはウォーターベッド等を備えた「深海Room」も用意されています。ドリンクにも土地の味があり、呼子沖の自然海塩「一の塩」を使った「玄海 塩オロポ」など、地元素材のオリジナルドリンクが提供されています。"
      },
      {
        type: "h2",
        text: "日帰り2時間半2,970円から、水着着用の男女兼用"
      },
      {
        type: "table",
        caption: "JIN6サウナの日帰り料金（公式サイト、税込・2時間半制）",
        head: [
          "区分",
          "料金"
        ],
        rows: [
          [
            "大人 平日（2時間半）",
            "2,970円"
          ],
          [
            "大人 休日（2時間半）",
            "3,850円"
          ],
          [
            "中・高生 平日",
            "1,485円"
          ],
          [
            "中・高生 休日",
            "1,925円"
          ],
          [
            "小学生",
            "1,100円"
          ],
          [
            "延長（30分ごと）",
            "550円"
          ]
        ]
      },
      {
        type: "p",
        text: "日帰り料金は2時間半制で、タオルセットは無料です。延長は30分ごとに550円。2時間半という時間設定は、3室のサウナと2種の水風呂、テラスや展望デッキでの外気浴まで一通り巡るのに十分な長さで、延長も30分単位で柔軟に調整できます。水着着用の男女兼用という形態は、性別の異なる同行者と同じサウナ室・同じ水風呂を楽しめる点が強みです。呼子観光の合間に立ち寄るもよし、サウナを主目的に港町まで足を延ばすもよし。2026年1月30日にはホテル本館も開業し、宿泊と組み合わせた滞在も可能になりました。呼子の海の幸を味わい、港を望むサウナでととのう一日の締めに、利用したらサ印帳で押印して、佐賀県の記録に残しましょう。"
      },
      {
        type: "factbox",
        title: "JIN6サウナの基本情報",
        rows: [
          {
            label: "開業日",
            value: "2025年11月28日"
          },
          {
            label: "所在地",
            value: "佐賀県唐津市呼子町呼子3079（中尾甚六HOTEL内）"
          },
          {
            label: "営業時間",
            value: "10:00〜22:00（最終入館21:00）"
          },
          {
            label: "利用形態",
            value: "水着着用の男女兼用、予約不要で日帰り利用可"
          },
          {
            label: "駐車場",
            value: "30台"
          },
          {
            label: "サウナ監修",
            value: "太田広氏"
          }
        ]
      }
    ],
    caution: "サウナ室・水風呂の温度は公式サイトに数値の記載がありません。日帰りは2時間半制で、延長は30分550円です。料金・営業時間は変更される場合があるため、公式サイトで最新情報を確認してください。",
    action: "呼子朝市とセットの日帰り旅に組み込める立地です。水着を持って出かけ、利用したらサ印帳で押印して佐賀県の記録に残しましょう。",
    sources: [
      {
        label: "JIN6サウナ 公式サイト（2026年11月12日確認）",
        url: "https://jinroku-sauna.kujira-yobuko.com/"
      },
      {
        label: "株式会社アミナコレクション プレスリリース（時事通信PR転載、2026年11月12日確認）",
        url: "https://www.jiji.com/jc/article?k=000000541.000006166&g=prt"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "JIN6サウナのタイトルカード"
  },
  {
    slug: "kyujitsuyu-jozankei-opening",
    searchTitle: "休日湯（定山渓）のオープン｜2025年4月24日開業、大浴場は10時から翌9時",
    status: "published",
    category: "opening",
    title: "水深130cmの“浴びる水風呂”と、限りなく源泉100%の湯。定山渓「休日湯」が2025年4月24日に開業",
    lead: "札幌の奥座敷・定山渓温泉の複合施設「休日ビルヂング」に、公衆浴場「休日湯」が2025年4月24日に開業しました。河床から自噴する源泉をブレンドした湯と、男湯で水深約130cmの“浴びる水風呂”が看板です。大浴場は10:00から翌9:00まで使える滞在プラン制で、長く過ごせる設計になっています。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "北海道",
    facilityIds: [
      "si-87829"
    ],
    points: [
      "2025年4月24日開業。定山渓温泉の複合施設「休日ビルヂング」内、第一寶亭留グループの新施設",
      "“浴びる水風呂”は男湯約130cm・女湯約114cmの深さ。安全配慮のため18歳以上限定",
      "サウナ室は25㎡に定員15人のゆったり設計。ストーブ2台で「ゲリラオートロウリュ」を実施",
      "源泉は湧出温度が3ヵ所平均で約69℃のナトリウム‐塩化物泉。大浴場の利用時間は10:00〜翌9:00"
    ],
    body: [
      {
        type: "p",
        text: "2025年4月24日、札幌市南区定山渓温泉西3丁目101の複合施設「休日ビルヂング」内に、公衆浴場「休日湯」がオープンしました。第一寶亭留グループの新施設で、定山渓温泉の新しいランドマークとして開業しました。温泉・サウナ・水風呂のいずれにも強いこだわりを持たせた設計で、SAUNACHELIN 2026では第5位に選ばれています。館内の29mの廊下は「小さな美術館」として作品が展示されており、入浴の合間の時間も楽しめる施設です。"
      },
      {
        type: "h2",
        text: "定山渓の新ランドマーク「休日ビルヂング」に2025年4月開業"
      },
      {
        type: "p",
        text: "休日湯は、宿泊施設ではなく複合施設の中の公衆浴場として生まれました。料金は滞在プラン制で、休日券・遅割・ひとっ風呂などのプランが用意され、館内通貨「休日コイン」やフリードリンク付きのプランもあります。大浴場の利用時間は10:00から翌9:00までと非常に長く、最終入場は22時、翌9時に完全退館という運用です（深夜1:30〜5:30は清掃時間）。日帰りでも、時間を気にせず温泉地に滞在するような使い方ができます。プランには館内で使える「休日コイン」が含まれるものや、フリードリンクが付くものがあり、滞在時間と過ごし方に合わせて選べるようになっています。深夜帯まで大浴場が開いているため、夕方から入って夜の温泉地の静けさを楽しむ、といった使い方も可能です。"
      },
      {
        type: "list",
        items: [
          "滞在プラン制（休日券・遅割・ひとっ風呂などのプランから選ぶ）",
          "館内通貨「休日コイン」が使えるプランがある",
          "フリードリンク付きのプランがある"
        ]
      },
      {
        type: "h2",
        text: "河床から自噴する源泉をブレンド、限りなく源泉100%の湯"
      },
      {
        type: "p",
        text: "湯の主役は源泉です。第一寶亭留が所有する源泉のうち、豊平川河畔の河床から自噴する「下乃湯」など複数の源泉をブレンドして使っています。公式サイトは「限りなく源泉百パーセントに近く」と表現し、新しい源泉を掛け流しにしながら、温度むらをなくすために一部を循環させていると説明しています。泉質はナトリウム‐塩化物泉で、源泉の湧出温度は3ヵ所平均で約69℃。露天風呂や寝湯など、湯の楽しみ方にもバリエーションがあります。"
      },
      {
        type: "table",
        caption: "休日湯の浴場設備（公式サイト）",
        head: [
          "設備",
          "内容"
        ],
        rows: [
          [
            "三身浴乃湯（露天風呂）",
            "全身浴・半身浴・半半身浴の三段階で入れる露天風呂"
          ],
          [
            "浅湯",
            "12.8度の傾斜をつけた寝湯"
          ],
          [
            "電湯",
            "電気風呂"
          ],
          [
            "浴びる水風呂",
            "ブラックシリカの滴りと天井からのミスト。深さは女湯約114cm・男湯約130cm"
          ]
        ]
      },
      {
        type: "h2",
        text: "25㎡に定員15人のサウナ室と「ゲリラオートロウリュ」"
      },
      {
        type: "p",
        text: "サウナ室は25㎡の広さに定員15人とゆったりした設計です。札幌市公衆浴場法施行条例の基準の限界に近付けた面積とされ、混み合っても窮屈さを感じにくい造りになっています。ストーブは2台を設置し、「ゲリラオートロウリュ」と呼ばれるロウリュを実施。ロウリュに使うアロマウォーターは、近隣の風マチハーブ園で摘んだ定山渓のハーブを自家蒸留したもので、地元の香りをそのまま熱に乗せる工夫がされています。"
      },
      {
        type: "h2",
        text: "深さ130cm、ブラックシリカの“浴びる水風呂”は18歳以上限定"
      },
      {
        type: "p",
        text: "水風呂は「浴びる水風呂」と名付けられた独特の設備です。北海道・上ノ国町のブラックシリカ天然鉱石から滴る水と、天井から降りかかるミストに包まれる仕組みで、浸かるというより「浴びる」感覚のクールダウンができます。深さは女湯で約114cm、男湯で約130cmと非常に深く、安全への配慮から利用は18歳以上に限られます。深い水風呂ならではの水圧と浮遊感は、通常の水風呂とは別物の体験です。サウナと温泉と深い水風呂を一日で巡れる施設として、定山渓の新しい目的地になっています。源泉の湯・個性的なサウナ室・深い水風呂の三つが揃い、滞在プランで長く過ごせるのも休日湯ならではの魅力です。"
      },
      {
        type: "factbox",
        title: "休日湯の基本情報",
        rows: [
          {
            label: "開業日",
            value: "2025年4月24日"
          },
          {
            label: "所在地",
            value: "札幌市南区定山渓温泉西3丁目101（休日ビルヂング内）"
          },
          {
            label: "大浴場の利用時間",
            value: "10:00〜翌9:00（清掃1:30〜5:30、最終入場22:00）"
          },
          {
            label: "泉質",
            value: "ナトリウム‐塩化物泉（複数源泉のブレンド）"
          },
          {
            label: "料金形態",
            value: "滞在プラン制（休日券・遅割・ひとっ風呂等）"
          },
          {
            label: "運営",
            value: "第一寶亭留グループ"
          }
        ]
      }
    ],
    caution: "料金は滞在プラン制で、金額は公式サイトの料金表で確認してください（プランによって館内通貨「休日コイン」やフリードリンクの有無が異なります）。“浴びる水風呂”は深さがあるため18歳以上限定です。深夜1:30〜5:30は清掃のため大浴場を使えません。",
    action: "定山渓温泉の日帰り入浴の新しい選択肢です。源泉の湯と「浴びる水風呂」を楽しんだら、サ印帳で押印して北海道の記録に残しましょう。",
    sources: [
      {
        label: "休日湯 公式サイト（2026年11月12日確認）",
        url: "https://www.kyuujitsu.com/facility/qjitsuu/"
      },
      {
        label: "休日ビルヂング 公式サイト（2026年11月12日確認）",
        url: "https://www.kyuujitsu.com/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "休日湯のタイトルカード"
  },
  {
    slug: "sauna-sakurado-opening",
    searchTitle: "SAUNA SAKURADO（博多）のオープン｜2025年1月24日、全6室個室、2名用9,000円〜",
    status: "published",
    category: "opening",
    title: "全6室が完全個室、超軟水の水風呂は深さ最大110cm。博多「SAUNA SAKURADO」が2025年1月24日にオープン",
    lead: "福岡市博多区綱場町に、商業ビル一棟をリノベーションした完全個室のプライベートサウナ「SAUNA SAKURADO」が2025年1月24日にオープンしました。全6室が個室で、最大の部屋は61.38㎡・7名まで。水風呂は超軟水の「白水」で水深90〜110cm。SAUNACHELIN 2025に福岡で唯一選出され、2026年も第9位に選ばれています。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "福岡県",
    facilityIds: [
      "sc2025-sakurado"
    ],
    points: [
      "2025年1月24日オープン。博多座のそばで、中洲川端駅・呉服町駅から徒歩5分",
      "全6室が完全個室。最大61.38㎡・7名まで、水着着用で男女一緒に利用できる",
      "熱源は九州初導入のIKI-Kiuasで約90℃。水風呂は超軟水「白水」、水深90〜110cm",
      "ルーム料金は2名用「3-D」が9,000円〜。最大人数で使えば1名あたり約3,850円〜",
      "基本は会員制・紹介制。会員以外が使えるビジター利用は2026年12月31日で終了予定"
    ],
    body: [
      {
        type: "p",
        text: "2025年1月24日、福岡市博多区綱場町9-5に「SAUNA SAKURADO」がグランドオープンしました。商業ビルをリノベーションした一棟まるごとの施設で、運営は株式会社サクラグループHOLDINGS.です。全6室が完全個室のプライベートサウナという形態を採り、オープンから1年足らずでSAUNACHELIN 2025に福岡で唯一選出。2026年も第9位に選ばれるなど、九州を代表する個室サウナとして早くも存在感を示しています。"
      },
      {
        type: "h2",
        text: "博多・綱場町に2025年1月オープン、ビル一棟まるごとの個室サウナ"
      },
      {
        type: "p",
        text: "所在地は博多区綱場町で、中洲川端駅・呉服町駅から徒歩5分、博多座のそばという都心の立地です。営業時間は9:00〜24:00（不定休）。支払いは電子決済・クレジット決済のみです。1階にはカフェバー「SKIFF」が併設されており（9:00〜24:00）、サウナを利用しない同行者や、会員以外でも利用できます。ビル一棟を使い切る構成のため、受付から個室まで他施設の利用者と動線が重なりにくく、プライベート感の高い滞在ができます。"
      },
      {
        type: "h2",
        text: "全6室完全個室、最大61.38㎡・7名まで"
      },
      {
        type: "table",
        caption: "SAUNA SAKURADOのルームと料金（公式ルーム一覧）",
        head: [
          "ルーム",
          "定員",
          "利用時間",
          "広さ",
          "料金"
        ],
        rows: [
          [
            "3-D",
            "2名",
            "125分",
            "20.46㎡",
            "9,000円〜"
          ],
          [
            "3-F",
            "4名",
            "95分",
            "27.8㎡",
            "15,400円〜"
          ],
          [
            "3-C",
            "4名",
            "125分",
            "27.62㎡",
            "17,600円〜"
          ],
          [
            "3-E",
            "6名",
            "135分",
            "32.35㎡",
            "24,750円〜"
          ],
          [
            "2-B KAIHO",
            "7名",
            "140分",
            "56.91㎡",
            "40,900円〜"
          ],
          [
            "2-A HIILLOS",
            "7名",
            "140分",
            "61.38㎡",
            "46,860円〜"
          ]
        ]
      },
      {
        type: "p",
        text: "6室は2名から7名まで対応し、広さは20.46㎡から61.38㎡まで段階があります。全室が個室で、水着を着用すれば男女一緒に利用できるため、カップルや友人同士のグループ利用と相性のよい設計です。料金はルーム単位のため、最大人数で使えば1名あたり約3,850円〜に収まります。人数と滞在時間に合わせて部屋を選べるのが、個室専門施設ならではの楽しみ方です。"
      },
      {
        type: "list",
        items: [
          "全6室が完全個室で、2名から7名まで対応する",
          "水着を着用すれば男女一緒に利用できる",
          "1階のカフェバー「SKIFF」は会員以外も利用できる（9:00〜24:00）"
        ]
      },
      {
        type: "h2",
        text: "九州初のIKI-Kiuasと約90℃の熱、超軟水「白水」の深い水風呂"
      },
      {
        type: "p",
        text: "サウナヒーターは、九州で初めて導入されたMETOS社の「IKI-Kiuas」です。大量のサウナストーンが蓄える熱で、室内は約90℃のドライサウナに満たされます。ロウリュの香りは、ユニット「monSAKŌ」が手がける自然由来のフレグランスで、ほうじ茶、ホーリーバジル、ゼラニウムなどが用いられます。水風呂は独自の超軟水システムによる「白水」で、水深は部屋により90〜110cm。肩までしっかり浸かれる深さがあり、個室の中で自分のペースで温冷交代浴を完結できます。"
      },
      {
        type: "h2",
        text: "会員制の仕組みと、2026年10月に始まった日本初の薪ストーブ室"
      },
      {
        type: "p",
        text: "利用は基本が会員制・紹介制で、入会金は22,000円（税込）です。会員登録なしで使える「ビジター利用」は2026年12月31日で終了する予定で、2027年1月以降は会員限定になることが公式サイトで案内されています。また2026年10月26日からは、フィンランドのIKI-Kiuas社の薪ストーブ「KIVI-IKI SL」を日本で初めて導入した薪サウナ室「2-A HIILLOS（火の記憶）」が始動しました（運営会社発表）。完成したと思われた空間に薪ストーブを加える更新を続ける姿勢も、SAUNACHELINで2年連続選出された理由の一つとされています。"
      },
      {
        type: "factbox",
        title: "SAUNA SAKURADOの基本情報",
        rows: [
          {
            label: "開業日",
            value: "2025年1月24日"
          },
          {
            label: "所在地",
            value: "福岡県福岡市博多区綱場町9-5"
          },
          {
            label: "アクセス",
            value: "中洲川端駅・呉服町駅から徒歩5分"
          },
          {
            label: "営業時間",
            value: "9:00〜24:00（不定休）"
          },
          {
            label: "支払い",
            value: "電子決済・クレジット決済のみ"
          },
          {
            label: "運営",
            value: "株式会社サクラグループHOLDINGS."
          },
          {
            label: "利用形態",
            value: "会員制・紹介制が基本（入会金22,000円・税込）"
          }
        ]
      }
    ],
    caution: "基本は会員制・紹介制です。ビジター利用は2026年12月31日で終了予定のため、会員登録なしで行きたい場合は年内の利用が目安です。支払いは電子決済・クレジット決済のみ。不定休のため、営業日は公式サイトで確認してください。",
    action: "博多の中心部で本格的な個室サウナを楽しめる一軒です。気になる部屋を選んで利用したら、サ印帳で押印して福岡県の記録に残しましょう。",
    sources: [
      {
        label: "SAUNA SAKURADO 公式サイト（2026年11月12日確認）",
        url: "https://sauna-sakurado.spa/"
      },
      {
        label: "SAUNA SAKURADO 公式サイト「ルーム一覧」（2026年11月12日確認）",
        url: "https://sauna-sakurado.spa/features/spacious-sauna-room/"
      },
      {
        label: "株式会社サクラグループHOLDINGS. プレスリリース（時事通信PR転載、2026年11月12日確認）",
        url: "https://www.jiji.com/jc/article?k=000000007.000156744&g=prt"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "SAUNA SAKURADOのタイトルカード"
  },
  {
    slug: "onari-sauna-opening",
    searchTitle: "御成桑拿（鎌倉）のオープン｜2025年10月13日開業、鎌倉駅から徒歩約3分",
    status: "published",
    category: "opening",
    title: "日本初導入のスチームジェネレーターで“蒸気”を設計する。鎌倉駅徒歩3分「御成桑拿」が2025年10月13日に開業",
    lead: "2025年10月13日、JR鎌倉駅から徒歩約3分の御成町に「御成桑拿（おなりさうな）」が開業しました。約25㎡・最大30人収容のサウナ室には、日本初導入となる電気式スチームジェネレーター「MAD ENGINE」を搭載。屋上には約48㎡のウッドデッキを備える、地域密着型のコミュニティサウナです。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "神奈川県",
    facilityIds: [
      "si-101404"
    ],
    points: [
      "2025年10月13日に開業。所在地は鎌倉市御成町で、JR鎌倉駅から徒歩約3分",
      "サウナ室は約25㎡・最大30人収容。電気式スチームジェネレーター「MAD ENGINE」を日本で初めて導入",
      "屋上には約48㎡のウッドデッキ（外気浴スペース）。開業前のクラウドファンディングは目標の260％を達成",
      "入浴は水着着用の男女混浴。サウナ後のドリンクは鎌倉の地元店舗との協業で提供"
    ],
    body: [
      {
        type: "p",
        text: "2025年10月13日、神奈川県鎌倉市御成町に「御成桑拿（おなりさうな）」が開業しました。JR鎌倉駅から徒歩約3分という駅前立地です。開業主体は株式会社カヤック、プロデュースと運営は株式会社GREENINGが担います。掲げるコンセプトは「まちと人が“ととのう”」。観光客だけでなく、地域の人が日常的に集まるコミュニティサウナを目指す施設です。鎌倉観光の中心地にありながら、地元に開かれた場所づくりを掲げている点が、この施設の個性になっています。"
      },
      {
        type: "list",
        items: [
          "鎌倉駅から徒歩約3分、御成町の駅前立地",
          "日本初導入のスチームジェネレーター「MAD ENGINE」",
          "サウナ室は約25㎡・最大30人収容、水着着用の男女混浴",
          "屋上に約48㎡のウッドデッキ（外気浴スペース）"
        ]
      },
      {
        type: "h2",
        text: "鎌倉駅徒歩3分、2025年10月13日に開業"
      },
      {
        type: "p",
        text: "所在地は鎌倉市御成町10-24。御成町は鎌倉駅の西口側に広がる商店街のエリアで、駅を出てすぐの場所にあります。建築と設計は、SUPPOSE DESIGN OFFICEの谷尻誠氏と吉田愛氏が担当しました。館内では、受付カウンターに昭和の銭湯で見られた番台風のデザインを取り入れるなど、新しい施設でありながら銭湯の記憶を感じさせる意匠がちりばめられています。駅前という立地とあわせて、ふらりと立ち寄れる「まちのサウナ」としての設計が印象的です。"
      },
      {
        type: "h2",
        text: "日本初導入「MAD ENGINE」で蒸気を設計する"
      },
      {
        type: "p",
        text: "サウナの監修は、アカデミックサウナレーベル「madsaunist」が担当しました。目玉は、飽和水蒸気と過熱水蒸気を組み合わせる電気式スチームジェネレーター「MAD ENGINE」を日本で初めて導入したことです。温度だけでなく、室内の蒸気そのものを設計するという発想の設備です。あわせて、madsaunistが考案した入浴法「ヒューマンロウリュ」も採用されました。退出のタイミングで全身に冷水をかけ、サウナの中で一時的にクールダウンするという、他ではあまり見ないスタイルの入浴法を体験できます。冷水をかけるタイミングを退出時に合わせることで、熱さと冷たさのコントラストをサウナ室内で完結させる入浴法です。蒸気にこだわる人ほど試してみたい一室です。"
      },
      {
        type: "h2",
        text: "約25㎡に最大30人、水着着用の男女共用サウナ"
      },
      {
        type: "p",
        text: "サウナ室は約25㎡の広さで、最大30人を収容します。サウナストーブは2台を設置しています。入浴形態は水着着用の男女混浴で、性別を問わず同じ空間で汗を流せる造りです。館内2階には内気浴スペースがあり、温浴と水風呂も備えています。混浴という形式を生かして、友人同士やパートナーと時間を共有しながら過ごせるのが特徴です。番台風の受付から続く動線も含めて、「集まる場所」としての設計が貫かれています。"
      },
      {
        type: "factbox",
        title: "御成桑拿 施設データ",
        rows: [
          {
            label: "所在地",
            value: "神奈川県鎌倉市御成町10-24"
          },
          {
            label: "アクセス",
            value: "JR鎌倉駅から徒歩約3分"
          },
          {
            label: "開業日",
            value: "2025年10月13日"
          },
          {
            label: "サウナ室",
            value: "約25㎡・最大30人収容・サウナストーブ2台"
          },
          {
            label: "入浴形態",
            value: "男女混浴（水着着用）"
          },
          {
            label: "開業・運営",
            value: "株式会社カヤック（開業主体）、株式会社GREENING（プロデュース・運営）"
          }
        ]
      },
      {
        type: "h2",
        text: "屋上48㎡のウッドデッキと、鎌倉の地元店舗と組んだドリンク"
      },
      {
        type: "p",
        text: "外気浴の場として、屋上には約48㎡のウッドデッキが用意されています。サウナ後のドリンクも地元との協業が特徴で、鎌倉のレストラン「GARDEN HOUSE」が監修するデトックスウォーター、茅ヶ崎の「Passific Brewing」のクラフトビール、「鈴木屋酒店」のナチュラルワインなど、地域の店舗と組んだラインナップが発表されています。また、開業前に行われたクラウドファンディングでは目標の260％を達成しました。オープン前から地域の期待を集めていたことがうかがえます。駅前の立地、地元店舗との連携、そして蒸気を設計するサウナ室。鎌倉の新しい立ち寄り先になりそうです。"
      },
      {
        type: "p",
        text: "ドリンクの顔ぶれにも、「まちと人が“ととのう”」というコンセプトが表れています。サウナの後に地元の店の味を楽しめる仕組みは、施設の中だけで体験が完結しない、「まちのサウナ」ならではの形です。観光で鎌倉を訪れた人が地元の店と出会うきっかけにもなります。"
      }
    ],
    caution: "水着着用の男女混浴のため、訪問前に公式サイトで利用ルールを確認してください。料金・営業時間も公式サイトの最新の案内でご確認ください。",
    action: "鎌倉観光のついでに、駅前で立ち寄れる一軒です。蒸気の設計を体験したら、サ印帳で御成桑拿に押印して鎌倉の一湯を記録に残しましょう。",
    sources: [
      {
        label: "株式会社GREENING プレスリリース（PR TIMES、2025年10月3日配信）（2026年11月12日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000091.000074146.html"
      },
      {
        label: "株式会社カヤック 開業発表（PR TIMES）（2026年11月12日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000815.000014685.html"
      },
      {
        label: "御成桑拿 公式サイト（2026年11月12日確認）",
        url: "https://onari-sauna.com/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "御成桑拿のタイトルカード"
  },
  {
    slug: "sauna-ten-new-log-sauna",
    searchTitle: "SAUNA TEN（長野・小海町）の新サウナ｜2026年5月1日オープン、120分4,500円から",
    status: "published",
    category: "opening",
    title: "標高1,450mの白樺の森に、ホワイトスモークのログサウナ。「SAUNA TEN」の新サウナが2026年5月に登場",
    lead: "長野県小海町、標高1,450mの白樺の森にある「SAUNA TEN」に、2026年5月1日、新しい木製ログのホワイトスモークサウナが登場しました。水風呂は北八ヶ岳の伏流水を使う「飲める湧き水風呂」で、5〜10月の水温は13℃。SAUNACHELIN 2026で第11位に選ばれたアウトドアサウナです。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "長野県",
    facilityIds: [
      "si-nagano-46909"
    ],
    points: [
      "標高1,450mの白樺の森の中。2026年5月1日に新サウナが登場",
      "水風呂は北八ヶ岳の伏流水を使う「飲める湧き水風呂」で、水温は5〜10月が13℃、4月・11月が10℃",
      "利用は120分4,500円から（平日・大人）。隣接する天然温泉「星空の湯」の利用も料金に含まれる",
      "SAUNACHELIN 2026で第11位に選出。営業は5〜11月の季節営業"
    ],
    body: [
      {
        type: "p",
        text: "長野県南佐久郡小海町のシャトレーゼリゾート「ガトーキングダム小海」にあるアウトドアサウナ「SAUNA TEN “Birch and cloud forest”」。公式サイトは「2026年5月1日より新サウナ登場」と告知し、その中心施設である木製ログの「ホワイトスモークサウナ」は2026年5月に完成した新しいサウナ室です。所在地は小海町豊里5907、標高1,450mの白樺の森の中にあります。森の静けさと標高の高さが生む澄んだ空気の中で汗を流す、山のサウナの新顔です。"
      },
      {
        type: "h2",
        text: "標高1,450m、白樺の森のガトーキングダム小海に新サウナ"
      },
      {
        type: "p",
        text: "「ガトーキングダム小海」は、シャトレーゼが手がけるリゾート施設です。その敷地内にあるSAUNA TENは、白樺の森に囲まれたアウトドアサウナとして知られています。2026年5月、その中心に新しいログサウナが加わりました。標高1,450mという立地は、平地のサウナとは空気の温度も湿度もまったく別物です。新サウナの完成によって、SAUNA TENはSAUNACHELIN 2026でも第11位に選出されました。白樺の森というロケーションと、新しいサウナ室の組み合わせが評価された形です。"
      },
      {
        type: "list",
        items: [
          "2026年5月完成の木製ログサウナ（定員10人・貸切可能）",
          "蓄熱式ストーブを使ったホワイトスモークサウナ",
          "ウィスキング専用のサウナコタ（定員2人・予約制）",
          "水風呂は「飲める湧き水風呂」と「ワイン樽水風呂」"
        ]
      },
      {
        type: "h2",
        text: "蓄熱式ストーブのホワイトスモーク・ログサウナ"
      },
      {
        type: "p",
        text: "新しいログサウナは、蓄熱式ストーブを使ったホワイトスモークサウナです。伝統的なスモークサウナの焚き方を、現代の安全設計に落とし込んだ一室で、木製ログの室内に柔らかな熱と香りが満ちます。定員は10人で、貸切利用も可能です。また、ウィスキング専用のサウナコタ（定員2人）は予約制で、マイスターは男性・女性の指定ができます。ウィスキングの料金は60分13,000円（要予約）。森の中でのウィスキングは、この施設ならではの体験です。"
      },
      {
        type: "h2",
        text: "飲める湧き水の水風呂は13℃、ワイン樽の水風呂も"
      },
      {
        type: "p",
        text: "水風呂の主役は「飲める湧き水風呂」（定員4人）です。北八ヶ岳の伏流水を使い、水温は5〜10月が13℃、4月・11月が10℃と、季節ごとに公式に案内されています。冬季は温水による温度調整で、シングル（10℃未満）から25℃まで対応するとのことです。もうひとつの名物が、シャトレーゼのワイン樽で作った「ワイン樽水風呂」。お菓子とワインのシャトレーゼらしい遊び心を感じさせる設備です。薪の香りのサウナ室から、冷たい湧き水へ。動線の気持ちよさが想像できる組み合わせです。"
      },
      {
        type: "table",
        caption: "SAUNA TEN 料金（公式サイト）",
        head: [
          "メニュー",
          "料金"
        ],
        rows: [
          [
            "大人・中学生以上（120分）",
            "平日4,500円／土日祝5,000円"
          ],
          [
            "小学生（120分）",
            "2,500円"
          ],
          [
            "完全貸切（6名まで・150分）",
            "平日37,500円／土日祝42,000円（追加1名5,000円、最大15名）"
          ],
          [
            "ウィスキング（60分・要予約）",
            "13,000円"
          ]
        ]
      },
      {
        type: "h2",
        text: "星空の湯とサウナローブ付き、5〜11月の季節営業"
      },
      {
        type: "p",
        text: "利用料金には、隣接する天然温泉「星空の湯」の利用と、白樺エキスを使ったロウリュ、外気浴専用ウェア（TETERAのサウナローブ）が含まれています。サウナセットのレンタルは500円で、宿泊者は無料です。営業時間は10:30〜18:00（最終受付は16時までに要予約）で、定休日はありません。ただし営業期間は5〜11月で、冬季は休業します。標高1,450mの森のサウナは、季節を選ぶ施設です。白樺の緑が深い時期や、秋の冷え込みが水風呂を引き締める時期に訪れたい一軒です。"
      },
      {
        type: "p",
        text: "グループで訪れるなら、完全貸切のプランもあります。6名まで150分で、平日37,500円・土日祝42,000円。追加は1名5,000円で、最大15名まで対応します。貸切でログサウナを使い、湯上がりは隣の星空の湯へ。標高1,450mの空の下で温泉につかる流れまで含めて、この施設の滞在プランです。"
      }
    ],
    caution: "営業は5〜11月の季節営業で冬季は休業します。利用は16時までの事前予約が必要なため、訪問前に公式サイトで営業期間と予約状況を確認してください。",
    action: "八ヶ岳方面のドライブや小海への滞在に合わせて、標高1,450mのログサウナへ。訪れたらサ印帳でSAUNA TENに押印しましょう。",
    sources: [
      {
        label: "ガトーキングダム小海 公式サイト「サウナ」ページ（2026年11月12日確認）",
        url: "https://koumi.gateauxkingdom.com/spa/sauna"
      },
      {
        label: "ガトーキングダム小海 公式サイト（2026年11月12日確認）",
        url: "https://koumi.gateauxkingdom.com/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "SAUNA TENのタイトルカード"
  },
  {
    slug: "rakuspa-musashikoganei-opening",
    searchTitle: "RAKU SPA Station 武蔵小金井のオープン｜2025年12月5日、フリータイムは平日2,100円",
    status: "published",
    category: "opening",
    title: "改札から徒歩1分、高架下のスーパー銭湯。男湯サウナ4種の「RAKU SPA Station 武蔵小金井」が2025年12月5日にオープン",
    lead: "JR中央線・武蔵小金井駅東側の高架下に、「RAKU SPA Station 武蔵小金井」が2025年12月5日にグランドオープンしました。改札から徒歩1分、敷地面積は約5,290㎡。男湯にはバレル型セルフロウリュなど4種のサウナを備え、フリータイムは平日2,100円（大人・税込）です。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "東京都",
    facilityIds: [
      "manual-tokyo-rakuspa-musashikoganei"
    ],
    points: [
      "2025年12月5日にグランドオープン。武蔵小金井駅の中央改札から徒歩1分の高架下立地",
      "男湯のサウナは4種、水風呂は超冷水風呂「みなも」と美泡水風呂「びほう」の2種",
      "フリータイムは平日2,100円（大人・税込、タオルセット・館内着込み）。コミックは8,500冊以上を常備",
      "金・土・祝前日は翌8:00まで営業。土日祝は朝風呂（6:00〜8:00）も"
    ],
    body: [
      {
        type: "p",
        text: "2025年12月5日、JR中央線・武蔵小金井駅東側の高架下に「RAKU SPA Station 武蔵小金井」がグランドオープンしました。事業を手がけるのはJR東日本グループの株式会社JR中央線コミュニティデザインで、運営は「極楽湯」「RAKU SPA」ブランドを展開する株式会社極楽湯です。所在地は東京都小金井市本町2-1-11、敷地面積は約5,290㎡。駅の高架下という限られた空間に、サウナ4種と多彩な風呂、8,500冊を超えるコミックを詰め込んだ大型スーパー銭湯が誕生しました。"
      },
      {
        type: "h2",
        text: "武蔵小金井駅の高架下に2025年12月5日オープン、改札から徒歩1分"
      },
      {
        type: "p",
        text: "最大の特徴は立地です。武蔵小金井駅の中央改札から徒歩1分。雨の日でもほとんど濡れずにたどり着ける距離にあります。駐輪場は約140台分が用意されていますが、専用駐車場はありません（公式案内）。電車でのアクセスを前提に設計された都市型の店舗で、JR中央線沿線に住む人にとっては、仕事帰りにそのまま立ち寄れる一軒になりそうです。高架下ならではの長い敷地を生かし、浴室も休憩スペースも横に広々と取られています。"
      },
      {
        type: "h2",
        text: "男湯はバレル型セルフロウリュなど4種のサウナ"
      },
      {
        type: "p",
        text: "男湯のサウナは4種類。自分の好みに合わせて部屋を選べる構成です。"
      },
      {
        type: "list",
        items: [
          "ゆらぎ：バレル型のセルフロウリュサウナ",
          "ほむら：30分に1回、ロウリュで熱波を送るロウリュ熱波サウナ（大型ストーブ）",
          "むしん：ロウリュサウナ",
          "かげろう：高温ドライサウナ"
        ]
      },
      {
        type: "p",
        text: "女湯のサウナはロウリュサウナ「ほのお」で、女性専用の岩盤浴「STONE SPA」も2種類を備えます。セルフでロウリュできる部屋、自動で熱波が来る部屋、高温のドライサウナと、男湯の4室は性格がはっきり分かれているため、その日の気分や体調でローテーションを組む楽しみがあります。"
      },
      {
        type: "h2",
        text: "半露天の岩風呂と超冷水風呂、高架下ならではの浴室"
      },
      {
        type: "p",
        text: "水風呂は男湯に、超冷水風呂「みなも」と美泡水風呂「びほう」の2種類。風呂は炭酸風呂「うたかた」、高架下ならではの半露天の岩風呂「いわかげ」のほか、湯船のバリエーションも豊富です。湯上がりの休憩スペースには8,500冊以上のコミックを常備し、コワーキングエリアも設置されています。湯船の一覧は次のとおりです。"
      },
      {
        type: "list",
        items: [
          "炭酸風呂「うたかた」",
          "半露天の岩風呂「いわかげ」",
          "壺風呂",
          "ジェットバス",
          "電気風呂（男湯）",
          "寝湯",
          "足湯"
        ]
      },
      {
        type: "p",
        text: "高架下の長い敷地を生かした浴室で、湯船を移りながら過ごす楽しみがあります。サウナで汗を流し、水風呂で締めて、岩風呂で景色を眺める。駅の真下とは思えない、非日常の滞在ができます。サウナと風呂だけでなく、「長居する場所」としての設備がそろっているのがこの店舗の強みです。"
      },
      {
        type: "table",
        caption: "RAKU SPA Station 武蔵小金井 料金（大人・税込）",
        head: [
          "コース",
          "平日",
          "土日祝"
        ],
        rows: [
          [
            "フリータイム",
            "2,100円",
            "2,400円"
          ],
          [
            "120分コース",
            "1,550円",
            "1,850円"
          ],
          [
            "60分コース",
            "1,050円",
            "1,350円"
          ],
          [
            "朝風呂（土日祝のみ）",
            "―",
            "1,080円"
          ]
        ]
      },
      {
        type: "h2",
        text: "営業時間と料金のポイント"
      },
      {
        type: "p",
        text: "営業時間は、日〜木・祝が9:00〜翌2:00（最終受付は翌1:00）、金・土・祝前日は9:00〜翌8:00（最終受付は翌7:00）です。土日祝には6:00〜8:00の朝風呂もあります。料金はフリータイムが平日2,100円・土日祝2,400円（大人・税込）で、フリータイムと120分コースにはタオルセットと館内着が含まれます。深夜割増料金は+1,980円です。土日祝の朝風呂は1,080円で、休日の朝6時からサウナに入れるのも、沿線に住む人にはうれしい設定です。なお翌2:00〜6:00の時間帯は、風呂・サウナ・岩盤浴を利用できません。短時間だけ汗を流したい日は60分コース（平日1,050円から）、休日に腰を据える日はフリータイムと、使い分けができる料金体系です。中央改札を出て徒歩1分という近さは、沿線の日常使いの施設として大きな武器になりそうです。なお、専用駐車場はないため（公式案内）、来館は電車の利用が前提になります。"
      }
    ],
    caution: "専用駐車場はありません。電車や自転車での訪問が前提です。また深夜2:00〜6:00は風呂・サウナ・岩盤浴を利用できないため、深夜に滞在する場合は公式サイトで利用条件を確認してください。",
    action: "中央線沿線の新しい立ち寄り先として、仕事帰りや週末の一湯に。改札から徒歩1分の近さを体感したら、サ印帳で押印を忘れずに。",
    sources: [
      {
        label: "RAKU SPA Station 武蔵小金井 公式サイト「お風呂とサウナ」（2026年11月12日確認）",
        url: "https://rakuspa.com/musashi/facilities/spa/"
      },
      {
        label: "RAKU SPA Station 武蔵小金井 公式サイト「料金表／アクセス」（2026年11月12日確認）",
        url: "https://rakuspa.com/musashi/access/"
      },
      {
        label: "株式会社JR中央線コミュニティデザイン 開業発表（時事通信PR転載）（2026年11月12日確認）",
        url: "https://www.jiji.com/jc/article?k=000000184.000005566&g=prt"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "RAKU SPA Station 武蔵小金井のタイトルカード"
  },
  {
    slug: "ryusenji-chigasaki-renewal",
    searchTitle: "竜泉寺の湯 湘南茅ヶ崎店のリニューアル｜2025年9月14日、入浴は平日980円",
    status: "published",
    category: "renewal",
    title: "14連バズーカロウリュ新設｜湘南RESORT SPA 竜泉寺の湯、2025年9月14日リニューアルで13項目を一新",
    lead: "「湘南RESORT SPA 竜泉寺の湯」（竜泉寺の湯 湘南茅ヶ崎店）が、約1カ月の休業改修を経て2025年9月14日にリニューアルオープンしました。グレードアップは全13項目。男性サウナには30分に1回作動する「14連バズーカロウリュサウナ」が新設され、入浴は平日980円（大人）のままです。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "神奈川県",
    facilityIds: [
      "st-kanagawa-424"
    ],
    points: [
      "2025年9月14日にリニューアルオープン。グレードアップは全13項目",
      "男性サウナに「14連バズーカロウリュサウナ」を新設（30分に1回作動）。女性サウナには「香り彩るオートロウリュ」を導入",
      "岩盤浴エリアにコミック6,000冊のライブラリーと半個室型コワーキングスペースを新設",
      "入浴は平日980円（大人）。深夜2:00まで営業し、入浴の最終受付は1:30"
    ],
    body: [
      {
        type: "p",
        text: "神奈川県茅ヶ崎市の「湘南RESORT SPA 竜泉寺の湯」（竜泉寺の湯 湘南茅ヶ崎店）が、2025年8月から休業して改修工事を行い、同年9月14日にリニューアルオープンしました。運営は「竜泉寺の湯」を展開するオークランド観光開発株式会社です。所在地は茅ヶ崎市中島1339-1で、2017年創業の店舗。今回のグレードアップは全13項目に及び、サウナの新設から岩盤浴のライブラリー、館内のキャッシュレス決済まで、館内全体が対象になりました。"
      },
      {
        type: "h2",
        text: "2025年9月14日、約1カ月の休業を経てリニューアルオープン"
      },
      {
        type: "p",
        text: "改修の柱はサウナまわりですが、変更点はそれだけにとどまりません。サウナ専用シャワーの新設、岩盤浴エリアの刷新、半個室型コワーキングスペースの新設、リストバンドで精算できる館内キャッシュレス決済の導入と、過ごし方そのものを広げる改修です。湘南エリアの大型温浴施設として、平日980円という入浴料を維持しながら中身を大きく入れ替えた点に注目です。リニューアル後は熱波師による熱波イベントも定期的に開催されています。茅ヶ崎・湘南エリアで深夜まで営業する大型店として、平日の夜の利用先にもなります。リニューアルを機に初めて訪れる人にも、設備の新しさが伝わる内容です。"
      },
      {
        type: "h2",
        text: "男性サウナ新設「14連バズーカロウリュ」と女性サウナのオートロウリュ"
      },
      {
        type: "p",
        text: "男性サウナには「14連バズーカロウリュサウナ」が新設されました。30分に1回作動し、一斉にロウリュを行う仕掛けが名前の由来です。女性サウナには、薬草やアロマの香りが広がる「香り彩るオートロウリュ」が導入され、サウナ室は全面リニューアルされました。さらに、サウナ専用シャワー「清めの滝」を新設し、ひとり用サウナマットと、ととのいイスを洗うためのシャワーも設置されています。ロウリュの熱波だけでなく、汗を流して外気浴へ向かうまでの動線の快適さまで手が入った改修です。"
      },
      {
        type: "list",
        items: [
          "男性サウナに「14連バズーカロウリュサウナ」を新設",
          "女性サウナを全面リニューアルし「香り彩るオートロウリュ」を導入",
          "サウナ専用シャワー「清めの滝」を新設",
          "ひとり用サウナマットと、ととのいイス洗浄シャワーを設置",
          "岩盤浴エリアにコミック6,000冊のライブラリーを新設",
          "岩盤浴に「汗蒸幕ロウリュイベント」を導入",
          "半個室型コワーキングスペースを新設",
          "館内キャッシュレス決済（リストバンド精算）を導入",
          "熱波師による熱波イベントを定期開催"
        ]
      },
      {
        type: "p",
        text: "13項目という数は、部分的な改修ではなく、館内全体の使い勝手を見直す更新だったことを示しています。サウナ室の中身だけでなく、入館から精算までの流れ全体に手が入りました。"
      },
      {
        type: "h2",
        text: "岩盤浴に6,000冊のコミックライブラリーとコワーキング新設"
      },
      {
        type: "p",
        text: "岩盤浴エリアには、コミック6,000冊をそろえたライブラリーが新設され、「汗蒸幕ロウリュイベント」も導入されました。半個室型のコワーキングスペースも新設され、仕事を持ち込んで過ごすこともできます。館内の支払いはリストバンドで精算するキャッシュレス決済に対応しました。サウナで汗をかき、岩盤浴で本を読み、合間に仕事もこなす。そんな一日の過ごし方ができる施設に生まれ変わっています。滞在時間が長くなるほど、この改修の効き目が見えてきそうです。"
      },
      {
        type: "table",
        caption: "竜泉寺の湯 湘南茅ヶ崎店 料金（大人・中学生以上）",
        head: [
          "区分",
          "平日",
          "土日祝"
        ],
        rows: [
          [
            "入浴",
            "980円",
            "1,100円"
          ],
          [
            "朝風呂",
            "880円",
            "980円"
          ],
          [
            "岩盤浴",
            "800円",
            "1,000円"
          ]
        ]
      },
      {
        type: "h2",
        text: "料金・営業時間まとめ（平日入浴980円、深夜2時まで）"
      },
      {
        type: "p",
        text: "営業時間は、入浴が6:00〜深夜2:00（最終受付1:30）、岩盤浴が6:00〜深夜1:30（最終受付0:30）、朝風呂は6:00〜9:00です。料金は大人（中学生以上）の入浴が平日980円・土日祝1,100円、朝風呂が平日880円・土日祝980円、岩盤浴が平日800円・土日祝1,000円。小人（小学生）は400円、幼児（4歳以上）は無料です。深夜2時まで開いているため、仕事帰りの遅い時間でも立ち寄れます。問い合わせは電話0467-57-2641まで。"
      }
    ],
    caution: "リニューアル当日の案内は朝5時オープンでしたが、現在の公式営業時間は6:00開始です。出発前に公式サイトで当日の営業時間を確認してください。",
    action: "湘南エリアのドライブや海帰りの一湯に、深夜2時まで開いている竜泉寺の湯へ。新しくなったバズーカロウリュを体験したら、サ印帳で押印を。",
    sources: [
      {
        label: "オークランド観光開発 プレスリリース（PR TIMES）（2026年11月12日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000044.000030467.html"
      },
      {
        label: "竜泉寺の湯 湘南茅ヶ崎店 公式サイト（2026年11月12日確認）",
        url: "https://ryusenjinoyu.com/chigasaki/"
      },
      {
        label: "竜泉寺の湯 湘南茅ヶ崎店 公式 料金ページ（2026年11月12日確認）",
        url: "https://ryusenjinoyu.com/chigasaki/price/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "竜泉寺の湯 湘南茅ヶ崎店のタイトルカード"
  },
  {
    slug: "manyo-minatomirai-renewal",
    searchTitle: "横浜みなとみらい万葉倶楽部のリニューアル｜2025年6月24日営業再開、入館料3,500円",
    status: "published",
    category: "renewal",
    title: "開業20周年の横浜みなとみらい万葉倶楽部、サウナに自動ロウリュ新設｜改修休館を経て2025年6月24日営業再開",
    lead: "「横浜みなとみらい 万葉倶楽部」が、改修休館を経て2025年6月24日10:00に営業を再開しました。開業は2005年6月25日で、2025年は20周年の節目の年。サウナには自動ロウリュが新設され、浴室には炭酸泉が追加されました。再開後の入館料は大人3,500円（マル得セット）です。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "神奈川県",
    facilityIds: [
      "si-kanagawa-2236"
    ],
    points: [
      "改修休館は2025年5月9日〜6月23日。6月24日10:00に営業再開",
      "サウナに自動ロウリュ（オートロウリュ）を新設し、浴室には炭酸泉を追加",
      "開業は2005年6月25日で、2025年に20周年。客室には和洋室を追加し、床・壁・畳もリニューアル",
      "再開後の入館料は大人3,500円（マル得セット）。年中無休・24時間営業"
    ],
    body: [
      {
        type: "p",
        text: "横浜・みなとみらいの「横浜みなとみらい 万葉倶楽部」が、改修工事のため2025年5月9日から休館し、同年6月24日10:00に営業を再開しました。所在地は横浜市中区新港2-7-1。みなとみらい駅から徒歩約5分で、横浜駅西口からは無料シャトルバスも運行されています。開業は2005年6月25日。2025年に20周年を迎えた節目の年に、大規模な改修を終えての再スタートです。敷地面積は約4,100㎡、延床面積は約20,600㎡と、都市型の温浴施設としては最大級の規模を誇ります。"
      },
      {
        type: "h2",
        text: "2025年5月9日〜6月23日の改修休館と、6月24日10時の営業再開"
      },
      {
        type: "p",
        text: "休館は約1か月半に及びました。改修の対象はサウナや浴室だけでなく、客室や各階の内装まで含む館内全般です。再開に合わせて料金も改定され、新しい入館料が適用されています。20年間みなとみらいの景色とともに営業してきた施設が、内装と設備を新たにして戻ってきました。観覧車の見える立地はそのままに、中身が生まれ変わった再開です。再開情報のお問い合わせは電話0570-07-4126で受け付けています。"
      },
      {
        type: "list",
        items: [
          "サウナに自動ロウリュ（オートロウリュ）を新設",
          "浴室に炭酸泉を追加",
          "客室に和洋室を追加",
          "各階の床・壁・畳をリニューアル"
        ]
      },
      {
        type: "p",
        text: "2005年の開業から20年。みなとみらいの街並みとともに歩んできた施設にとって、今回の改修は次の20年への備えでもあります。観覧車を望む立地や温泉の魅力はそのままに、設備の世代をひとつ進めた更新です。"
      },
      {
        type: "h2",
        text: "サウナに自動ロウリュ新設、浴室には炭酸泉を追加"
      },
      {
        type: "p",
        text: "サウナには自動ロウリュ（オートロウリュ）が新設されました。これまで人の手に頼っていたロウリュが、自動で定期的に行われるようになります。浴室には炭酸泉が追加されました。客室には和洋室が追加され、各階の床・壁・畳もリニューアルされています。湯河原や熱海などから温泉を運ぶ「温泉の館」としての顔に加えて、サウナ設備の底上げが図られた改修です。みなとみらい観光の拠点に、夜景と温泉とサウナをまとめて楽しめる場所が戻ってきました。"
      },
      {
        type: "table",
        caption: "横浜みなとみらい 万葉倶楽部 再開後の入館料（マル得セット）",
        head: [
          "区分",
          "料金"
        ],
        rows: [
          [
            "大人（中学生以上）",
            "3,500円"
          ],
          [
            "小学生",
            "1,800円"
          ],
          [
            "幼児",
            "1,200円"
          ],
          [
            "入湯税",
            "100円（別途。12歳未満は非課税）"
          ]
        ]
      },
      {
        type: "h2",
        text: "再開後の入館料は大人3,500円（24時間営業・年中無休）"
      },
      {
        type: "p",
        text: "公式サイトの案内では年中無休・24時間営業です。再開後の入館料は、マル得セットで大人（中学生以上）3,500円、小学生1,800円、幼児1,200円となり、入湯税100円が別途かかります（12歳未満は非課税）。深夜料金（深夜3:00〜翌9:00）は2,500円で、土曜・祝前日は一般2,800円です。24時間営業のため、夜景を眺めてから深夜にサウナへ、といった使い方もできます。横浜観光の夜の締めくくりにも、朝のスタートにも使える営業形態です。"
      },
      {
        type: "h2",
        text: "再開記念の神奈川県民割キャンペーンは終了"
      },
      {
        type: "p",
        text: "なお、営業再開に合わせて実施された「神奈川県民割キャンペーン」（2025年6月24日〜9月30日）は、すでに終了しています。当時県民を対象にお得な入館プランが用意されていましたが、現在は通常料金での案内です。再開直後の集客策として用意された県民向けの企画でしたが、期間は9月30日までで終了しています。これから訪れる場合は、通常料金での利用が前提です。今後のキャンペーンの有無を含め、最新の料金やイベント情報は公式サイトの料金ページで確認するのが確実です。20周年イヤーの後半も、新しい設備とともに注目したい一軒です。"
      },
      {
        type: "p",
        text: "アクセスの確認もあわせてどうぞ。最寄りはみなとみらい駅で、徒歩約5分です。横浜駅西口からは無料シャトルバスが運行されており、電車とバスを組み合わせても訪れやすい立地です。問い合わせ先は電話0570-07-4126。営業は年中無休・24時間のため、曜日や時間を問わず計画を立てられます。敷地面積は約4,100㎡、延床面積は約20,600㎡と、都市型の温浴施設としては大規模な館内です。"
      }
    ],
    caution: "再開記念の神奈川県民割キャンペーンは2025年9月30日で終了しています。入館料には入湯税100円が別途かかります（12歳未満は非課税）。最新の料金は公式サイトでご確認ください。",
    action: "みなとみらいの観光や夜景鑑賞の帰りに、24時間営業の温泉とサウナへ。自動ロウリュを体験したら、サ印帳で万葉倶楽部に押印しましょう。",
    sources: [
      {
        label: "万葉倶楽部株式会社 プレスリリース（PR TIMES、2025年6月17日発表）（2026年11月12日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000009.000069013.html"
      },
      {
        label: "横浜みなとみらい 万葉倶楽部 公式サイト（2026年11月12日確認）",
        url: "https://www.manyo.co.jp/mm21/"
      },
      {
        label: "横浜みなとみらい 万葉倶楽部 公式 営業案内・料金ページ（2026年11月12日確認）",
        url: "https://manyo.co.jp/mm21/price/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "横浜みなとみらい 万葉倶楽部のタイトルカード"
  },
  {
    slug: "terume-kanazawa-renewal",
    searchTitle: "テルメ金沢のリニューアル｜男湯にスタジアムサウナ、85インチTVとオートロウリュ",
    status: "published",
    category: "renewal",
    title: "テルメ金沢の男湯が『スタジアムサウナ』に｜85インチTVとオートロウリュの大幅リニューアル",
    lead: "金沢市の「テルメ金沢」が館内の大幅リニューアルを公開しました。男性高温サウナは、サウナストーブを囲むレイアウトに85インチTVを備えたオートロウリュ付き「スタジアムサウナ」に一新。女性高温サウナは20分毎に作動する「ハーブサウナ」になり、脱衣場やパウダーコーナーも大きく生まれ変わっています。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "石川県",
    facilityIds: [
      "st-ishikawa-451"
    ],
    points: [
      "男性高温サウナがオートロウリュ付き「スタジアムサウナ」に更新。85インチTVと王様席・寝転び席を導入",
      "女性高温サウナはオートロウリュ付き「ハーブサウナ」に。20分毎に作動し、生ハーブの香りを室内に届ける",
      "男女の低温サウナはセルフロウリュ付き「クラシックサウナ」に更新",
      "パウダーコーナーは男性5台・女性9台を増設。女性限定の「ドライヤーバー」を新設"
    ],
    body: [
      {
        type: "p",
        text: "石川県金沢市の「テルメ金沢」が、公式アップデート特設ページで館内各所の改装内容を公開しています。目玉は男性高温サウナの刷新です。オートロウリュ付きの「スタジアムサウナ」へと姿を変え、サウナストーブを囲むレイアウトに85インチの大型TVが導入されました。女性側のサウナもハーブの香りを楽しむ仕様に変わり、脱衣場や浴室まわりの設備も一斉に更新されています。サウナ室だけでなく「過ごす場所」全体を磨き直した、大幅リニューアルの内容を公式情報から整理します。"
      },
      {
        type: "h2",
        text: "男性高温サウナは「スタジアムサウナ」に（85インチTV・オートロウリュ）"
      },
      {
        type: "p",
        text: "男性高温サウナは、オートロウリュを備えた「スタジアムサウナ」に更新されました。室内には王様席と寝転び席が設けられ、サウナストーブを囲むようなレイアウトに85インチTVが設置されています。スタジアムの観客席のようにストーブと画面を見渡しながら汗を流す、イベント感のあるサウナ室です。スポーツ観戦の日に合わせて訪れれば、大画面と熱波の組み合わせを楽しめます。王様席や寝転び席のように座る場所の選択肢が増えたことで、混雑時でも自分の居場所を確保しやすくなりました。北陸の大型温浴施設らしい、スケールの大きな一室になりました。"
      },
      {
        type: "list",
        items: [
          "男性高温サウナを「スタジアムサウナ」に更新（オートロウリュ・85インチTV）",
          "女性高温サウナを「ハーブサウナ」に更新（オートロウリュ・20分毎）",
          "男女の低温サウナを「クラシックサウナ」に更新（セルフロウリュ）",
          "男女浴室の鏡を全交換、シャワーフック新設、照明をLED化",
          "パウダーコーナーを大増設し、女性限定「ドライヤーバー」を新設",
          "男女の脱衣場を大幅リニューアル",
          "「テルメの森」は休館時に徹底クリーンアップ"
        ]
      },
      {
        type: "h2",
        text: "女性は20分毎の「ハーブサウナ」、男女低温はセルフロウリュに"
      },
      {
        type: "p",
        text: "女性高温サウナは、オートロウリュ付きの「ハーブサウナ」に生まれ変わりました。ロウリュは20分毎に作動し、生ハーブの香りを室内に届けます。熱さだけでなく香りでリラックスできる設計です。また、男女の低温サウナはセルフロウリュ付きの「クラシックサウナ」に更新されました。自分のタイミングで蒸気を上げられるセルフロウリュは、低温サウナのじっくりした温まり方と好相性です。高温と低温、自動とセルフ。男女それぞれに性格の異なる2室がそろいました。香りのあるハーブサウナは、熱いだけのサウナが苦手な人にも入りやすい設計です。"
      },
      {
        type: "factbox",
        title: "テルメ金沢 リニューアルの主な内容",
        rows: [
          {
            label: "男性高温サウナ",
            value: "「スタジアムサウナ」（オートロウリュ、85インチTV、王様席・寝転び席）"
          },
          {
            label: "女性高温サウナ",
            value: "「ハーブサウナ」（オートロウリュ、20分毎に作動）"
          },
          {
            label: "低温サウナ（男女）",
            value: "「クラシックサウナ」（セルフロウリュ）"
          },
          {
            label: "所在地",
            value: "石川県金沢市松島町17番地"
          },
          {
            label: "電話",
            value: "076-269-2211"
          }
        ]
      },
      {
        type: "h2",
        text: "パウダーコーナー増設と女性限定「ドライヤーバー」新設"
      },
      {
        type: "p",
        text: "身支度のスペースも大きく変わりました。パウダーコーナーは男性5台・女性9台と大増設され、女性限定で高級ドライヤーを無料で使える「ドライヤーバー」が新設されています。湯上がりの混雑しやすい場所にしっかり手が入った改修です。男女の脱衣場も大幅にリニューアルされました。サウナと風呂だけでなく、着替えから身支度までの時間の快適さが底上げされています。女性の利用者にとっては、ドライヤーバーだけでも訪れる理由になりそうです。湯上がりの身支度まで含めて、滞在全体の満足度を上げる改修と言えます。"
      },
      {
        type: "h2",
        text: "脱衣場・浴室まわりも一新、テルメの森は徹底クリーンアップ"
      },
      {
        type: "p",
        text: "浴室まわりでは、男女浴室の鏡がすべて取り替えられ、角度調節が可能なシャワーフックが導入され、照明はLED化されました。細かな設備の更新ですが、毎日の使い勝手に直結する部分です。さらに屋外エリアの「テルメの森」は、休館時に徹底的なクリーンアップが実施されました。公式アップデート特設ページでは、こうした改装内容が順次公開されています。金沢を訪れる際は、新しくなったテルメ金沢のサウナで一汗かいてみてください。"
      }
    ],
    caution: "料金・営業時間は公式サイトの最新の案内で確認してから訪れてください。改装内容の詳細は公式アップデート特設ページで公開されています。",
    action: "金沢観光や北陸ドライブの拠点に、新しくなったスタジアムサウナを体験しに。85インチの大画面とオートロウリュを味わったら、サ印帳でテルメ金沢に押印しましょう。",
    sources: [
      {
        label: "テルメ金沢 公式アップデート特設ページ（2026年11月12日確認）",
        url: "https://www.terume.net/update/"
      },
      {
        label: "テルメ金沢 公式サイト（2026年11月12日確認）",
        url: "https://www.terume.net/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "テルメ金沢のタイトルカード"
  },
  {
    action: "神戸へ行く機会があれば、一新されたメインサウナを体験してみてください。訪れたらサ印帳で神戸サウナ＆スパに押印して、記録に残しましょう。",
    body: [
      {
        text: "神戸サウナ＆スパ（兵庫県神戸市）のメンズフロアにあるメインサウナが、大きな節目を迎えました。このサウナは稼働から28年。2025年10月6日に改修工事へ入り、内装と設備を一新したうえで、2025年11月14日（金）9時にリニューアルオープンしました。施設の公式お知らせは、改修工事の案内と、2025年11月11日付の再開案内の2回に分けて出されています。この記事では、その公式発表をもとに、改修の内容と工事期間中の営業の工夫をまとめます。",
        type: "p"
      },
      {
        text: "稼働28年のメインサウナ、2025年11月14日9時に再開",
        type: "h2"
      },
      {
        text: "工事期間は2025年10月6日から11月中旬まで。再開の日時として公式に案内されたのは、2025年11月14日（金）9時です。28年という歳月は、サウナ室にとって内装材もストーブも世代交代の時期にあたります。長く使い込まれた主力のサウナ室を止めて改修に踏み切るのは、施設にとって大きな決断だったはずです。なお、一部の二次情報サイトでは「11月15日リニューアル」と紹介されていますが、施設公式の発表は11月14日9時です。訪問の計画は、公式の日付を基準に立ててください。",
        type: "p"
      },
      {
        rows: [
          {
            label: "対象",
            value: "メンズフロアのメインサウナ（稼働28年）"
          },
          {
            label: "再開日時",
            value: "2025年11月14日（金）9:00"
          },
          {
            label: "工事期間",
            value: "2025年10月6日〜11月中旬"
          },
          {
            label: "改修テーマ",
            value: "「より綺麗に」「より熱く」"
          },
          {
            label: "問い合わせ",
            value: "078-322-1126／078-322-1726"
          }
        ],
        title: "リニューアルの概要",
        type: "factbox"
      },
      {
        text: "改修テーマは「より綺麗に」「より熱く」",
        type: "h2"
      },
      {
        text: "公式お知らせによれば、今回の改修テーマは「より綺麗に」「より熱く」の2つです。具体的には、サウナ室の内装を一新し、サウナストーブ等の設備も入れ替えました。熱源まわりはサウナの体感を左右する心臓部で、ストーブの更新は温度の立ち上がりや室内の熱の回り方に直結します。「より熱く」という言葉が再開後の体感にどう表れるかは、公式お知らせに定員や設定温度の記載がないため、現地で確かめることになります。再開直後は、これまでとの違いを感じ取りやすい時期です。",
        type: "p"
      },
      {
        text: "工事中は露天エリアのバレルサウナ2基で代替営業していた",
        type: "h2"
      },
      {
        text: "約1か月にわたる工事期間中も、施設はサウナを楽しめる代替策を用意していました。塩サウナをドライサウナとして開放したほか、露天エリアにはバレルサウナを2基設置。電気ストーブのバレルは24時間終日稼働し、薪ストーブのバレルは平日15:00〜20:00、休日13:00〜22:00の時間帯で運転されました。主力のサウナ室が止まっている間も、形式の異なる2基のバレルで受け止めるという、期間限定ならではの営業形態です。",
        type: "p"
      },
      {
        items: [
          "塩サウナをドライサウナとして開放",
          "露天エリアにバレルサウナ2基を設置（電気ストーブは24時間稼働、薪ストーブは平日15:00〜20:00・休日13:00〜22:00）",
          "露天風呂は工事期間中休止",
          "水風呂は通常営業",
          "ロウリュ・焚火イベントは工事期間中休止",
          "バレルサウナ2基は2025年11月14日9時で終了"
        ],
        type: "list"
      },
      {
        text: "バレルサウナ2基は、再開日の2025年11月14日9時をもって終了しました。工事期間中だけの特別な営業だったため、振り返れば約1か月だけ現れた仮設のサウナエリアだったことになります。期間中に訪れた人にとっては、一新されたメインサウナとの対比で記憶に残る営業形態だったのではないでしょうか。",
        type: "p"
      },
      {
        text: "再開後の利用前に知っておきたいこと",
        type: "h2"
      },
      {
        text: "通常の入館料金や営業時間は、今回確認した公式お知らせのページには記載がありませんでした。初めて訪れる人は、施設公式サイトの料金・営業時間のページで最新情報を確認してから出かけてください。問い合わせは078-322-1126または078-322-1726で受け付けています。再開したばかりの時期は混雑することもあるため、時間に余裕を持った計画が安心です。",
        type: "p"
      },
      {
        text: "神戸で長く営業を続けてきた施設の主力サウナが、28年を経て一新される機会はそう多くありません。「より綺麗に」「より熱く」という2つのテーマが新しいサウナ室にどう息づいているか、再開直後の今のうちに確かめておきたいリニューアルです。",
        type: "p"
      }
    ],
    category: "renewal",
    caution: "通常の入館料金・営業時間は、今回確認した公式お知らせには記載がありませんでした。訪問前に施設公式サイトで最新の料金・営業時間をご確認ください。",
    facilityIds: [
      "hyogo-user-yru0ya"
    ],
    heroAlt: "神戸サウナ＆スパのタイトルカード",
    lead: "神戸サウナ＆スパのメンズフロアで28年間稼働してきたメインサウナが、改修工事を経て生まれ変わりました。再開は2025年11月14日（金）9時。改修のテーマと、工事期間中の代替営業の工夫を公式発表から整理します。",
    points: [
      "稼働28年のメインサウナが改修され、2025年11月14日（金）9時にリニューアルオープン",
      "改修テーマは「より綺麗に」「より熱く」。内装とサウナストーブなどの設備を一新",
      "工事期間（2025年10月6日〜）は、露天エリアにバレルサウナ2基を設置して代替営業していた",
      "問い合わせ先は078-322-1126／078-322-1726（施設公式お知らせに記載）"
    ],
    prefecture: "兵庫県",
    publishedAt: "2026-11-12",
    slug: "kobe-sauna-main-renewal",
    searchTitle: "神戸サウナ＆スパのリニューアル｜メインサウナは2025年11月14日9時に再開",
    sources: [
      {
        label: "神戸サウナ＆スパ 公式お知らせ（メインサウナ改修工事の案内）（2026年11月12日確認）",
        url: "https://www.kobe-sauna.co.jp/topics/202510_mainsaunarenewal/"
      },
      {
        label: "神戸サウナ＆スパ 公式お知らせ（メインサウナ再開の案内、2025年11月11日付）（2026年11月12日確認）",
        url: "https://www.kobe-sauna.co.jp/information/20251114_mainsaunareopen/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    status: "published",
    title: "稼働28年のメインサウナが一新｜神戸サウナ＆スパ、2025年11月14日9時にリニューアルオープン",
    updatedAt: "2026-11-12"
  },
  {
    action: "渋谷へ出かける日に、新しいケロサウナと外気浴エリアを体験してみてください。訪れたらサ印帳で改良湯に押印して、記録に残しましょう。",
    body: [
      {
        text: "改良湯は、東京都渋谷区東2-19-9にある銭湯です。1916年（大正5年）の創業で、お湯は軟水。炭酸泉・中温風呂・水風呂を備えています。その改良湯で、2025年11月15日（土）に女性浴室エリアがリニューアルオープンしました。公式サイトは「女性エリア再始動」と告知し、同日を「11月15日レディースデー」としても案内しています。今回の記事では、女性側の変化の内容と、あわせて確認できた料金・営業時間を公式発表からまとめます。",
        type: "p"
      },
      {
        text: "2025年11月15日、女性浴室エリアがリニューアルオープン",
        type: "h2"
      },
      {
        text: "リニューアルの中心は女性サウナ室です。新しいサウナ室は、フィンランド産のケロ材を使用した「ケロサウナ」に生まれ変わりました。ケロは、厳しい環境で立ち枯れた松を伐採した木材で、北欧ではサウナ材として用いられてきました。長い年月をかけて自然に乾燥した木材で、一般に脂分が少なく、サウナの熱の中でも木肌の風合いを楽しめる素材とされます。改良湯のプレスリリースでは「銭湯として初となるケロ材使用」という表現で紹介されています。木材の更新は見た目だけでなく、室内の香りや肌に触れる質感にも関わる、サウナ室の印象を左右する要素です。",
        type: "p"
      },
      {
        items: [
          "女性サウナ室を、フィンランド産ケロ材の「ケロサウナ」に改装",
          "女性側に外気浴エリアを新設",
          "リニューアル初披露に合わせた記念イベントを実施",
          "公式サイトは「女性エリア再始動」として告知"
        ],
        type: "list"
      },
      {
        text: "もう一つの大きな変化が、女性側への外気浴エリアの新設です。これまで外気浴の設備が手薄だった側に専用の休憩スペースが加わり、サウナと水風呂のあとに外の空気で休む流れが、女性エリアでも取りやすくなりました。サウナ室の刷新と外気浴の新設が同時に行われたことで、女性側の設備水準は大きく引き上がっています。",
        type: "p"
      },
      {
        rows: [
          {
            label: "所在地",
            value: "東京都渋谷区東2-19-9"
          },
          {
            label: "創業",
            value: "1916年（大正5年）"
          },
          {
            label: "お湯",
            value: "軟水（炭酸泉・中温風呂・水風呂あり）"
          },
          {
            label: "女性エリア再始動",
            value: "2025年11月15日（土）"
          }
        ],
        title: "改良湯の基本情報",
        type: "factbox"
      },
      {
        text: "記念イベント「オルビスの湯」と土曜レディースデー",
        type: "h2"
      },
      {
        text: "リニューアルの初披露に合わせ、記念イベントも実施されました。オルビスとの企画「オルビスの湯」は2025年11月15日から11月30日までの開催です。また、毎週土曜はレディースデーとして、男女エリアを行き来できる日が設けられています。普段は入れない側の浴室も体験できる機会で、男性側の設備との違いを比べられるのもこの日の楽しみです。なお、通常の営業案内では土曜日は定休日とされているため、土曜日に訪れる場合は、レディースデーの開催有無と当日の営業形態を公式サイトで事前に確認してください。",
        type: "p"
      },
      {
        text: "1916年創業。2018年にも大きな改修を経た銭湯",
        type: "h2"
      },
      {
        text: "改良湯が大きな改修を受けるのは、今回が初めてではありません。2018年には建築家・今井健太郎氏の設計によるリニューアルを経験しています。創業から100年を超える銭湯が、数年単位で設備に手を入れ続けていることが、この前歴からも分かります。今回の女性エリア刷新は、その更新の流れの中で、女性側のサウナと外気浴に焦点を当てた改修です。長く通う常連にとっては、慣れた銭湯の新しい顔を確かめる機会になります。",
        type: "p"
      },
      {
        text: "料金・営業時間（入浴600円＋サウナ550円、土曜定休）",
        type: "h2"
      },
      {
        caption: "改良湯の料金（施設公式サイト掲載）",
        head: [
          "項目",
          "料金"
        ],
        rows: [
          [
            "入浴料（大人）",
            "600円"
          ],
          [
            "入浴料（中学生）",
            "400円（学生証提示）"
          ],
          [
            "入浴料（小学生）",
            "200円"
          ],
          [
            "入浴料（未就学児）",
            "100円"
          ],
          [
            "サウナ",
            "550円（入浴料別途）"
          ],
          [
            "共通入浴券（10枚）",
            "5,400円"
          ],
          [
            "レンタルタオル",
            "150円"
          ],
          [
            "ドライヤー",
            "3分20円"
          ]
        ],
        type: "table"
      },
      {
        text: "営業時間は、日曜〜金曜・祝日が12:00〜23:30で、最終入場は閉店30分前。土曜日は定休日です。サウナは入浴料とは別料金のため、大人がサウナまで利用する場合は合計1,150円になります。ケロサウナの定員や設定温度は公式に記載がないため、熱さの具合は現地で確かめてください。渋谷区東という都心の立地にありながら、銭湯の料金体系のまま新しいサウナを試せるのが、今回のリニューアルの魅力です。",
        type: "p"
      }
    ],
    category: "renewal",
    caution: "土曜日の営業形態（レディースデー）と料金は変わることがあります。公式サイトの「営業案内」で最新情報をご確認ください。",
    facilityIds: [
      "si-tokyo-1934"
    ],
    heroAlt: "改良湯のタイトルカード",
    lead: "渋谷の銭湯・改良湯で、女性浴室エリアが2025年11月15日にリニューアルオープンしました。目玉はフィンランド産ケロ材を使った「ケロサウナ」と、女性側への外気浴エリアの新設です。記念イベントと、600円の入浴料・サウナ550円という料金を公式情報から整理します。",
    points: [
      "女性浴室エリアが2025年11月15日（土）にリニューアルオープン。「女性エリア再始動」と公式告知",
      "女性サウナはフィンランド産ケロ材の「ケロサウナ」に一新。女性側に外気浴エリアも新設",
      "記念イベント「オルビスの湯」は2025年11月15日〜30日。毎週土曜は男女エリアを行き来できるレディースデー",
      "入浴料は大人600円、サウナは550円（入浴料別途）。営業は12:00〜23:30、土曜定休"
    ],
    prefecture: "東京都",
    publishedAt: "2026-11-12",
    slug: "kairyouyu-womens-renewal",
    searchTitle: "改良湯（渋谷）女性エリアのリニューアル｜2025年11月15日、入浴料600円・サウナ550円",
    sources: [
      {
        label: "改良湯 公式サイト（2026年11月12日確認）",
        url: "https://kairyou-yu.com/"
      },
      {
        label: "改良湯 公式サイト「営業案内」（2026年11月12日確認）",
        url: "https://kairyou-yu.com/about"
      },
      {
        label: "改良湯 女性エリアリニューアルに関するプレスリリース（PR TIMES）（2026年11月12日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000087.000127171.html"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    status: "published",
    title: "渋谷・改良湯の女性エリアが2025年11月15日再始動｜フィンランド産ケロ材の「ケロサウナ」と外気浴エリア新設",
    updatedAt: "2026-11-12"
  },
  {
    action: "舞子方面へ行く際は、日帰りでも新しいサウナエリアに立ち寄れます。訪れたらサ印帳で「さふぃスパ舞子」に押印して、記録に残しましょう。",
    body: [
      {
        text: "兵庫県神戸市垂水区のシーサイドホテル舞子ビラ神戸で、2025年にかけて大きな更新が進みました。別館の全面リニューアルと、それに続く新しいサウナエリアの開業です。複合リラクゼーション施設「さふぃスパ舞子」が登場し、ホテルの温浴設備は大きく姿を変えました。この記事では、運営会社のプレスリリースをもとに、リニューアルの段階と新しいサウナの内容を整理します。",
        type: "p"
      },
      {
        text: "2025年5月1日、別館「緑風館」が「SPAタワー」に全面リニューアル",
        type: "h2"
      },
      {
        text: "第一歩は2025年5月1日。別館「緑風館」が全面リニューアルされ、「SPAタワー」としてオープンしました。全客室が一新されたほか、大浴場（ラグジュアリーバス）には露天風呂が新設されています。このSPAタワーの中に、複合リラクゼーション施設「さふぃスパ舞子」が登場しました。さらにSPAタワーには、プライベートサウナ付きの客室も新設されています。ハルビア社製サウナと冷水風呂を備え、ドリンクフリーで利用できる仕様です。",
        type: "p"
      },
      {
        items: [
          "別館「緑風館」を全面リニューアルし「SPAタワー」として開業（2025年5月1日）",
          "全客室を一新",
          "大浴場（ラグジュアリーバス）に露天風呂を新設",
          "複合リラクゼーション施設「さふぃスパ舞子」が登場",
          "プライベートサウナ付き客室（ハルビア社製サウナ・冷水風呂付き）を新設"
        ],
        type: "list"
      },
      {
        text: "8月1日、太田広プロデュースの男性専用サウナが地下1階にオープン",
        type: "h2"
      },
      {
        text: "続く2025年8月1日、SPAタワーの地下1階に男性専用サウナがオープンしました。プロデュースは「サウナ王」として知られる太田広氏（株式会社楽楽ホールディングス代表）です。この新しいサウナエリアは日帰り利用も可能とされています。宿泊者は、大浴場側のサウナと合わせて3種類のサウナを利用できる構成です。ホテル内の温浴設備が、宿泊の付帯施設から、それ自体を目的に訪れる施設へと広がった形になります。",
        type: "p"
      },
      {
        text: "『みるみる』『もくもく』2つのサウナ",
        type: "h2"
      },
      {
        text: "サウナ室は性格の異なる2室です。『みるみる』は約30㎡・室温約85℃の広いサウナ室で、EOS社のサウナストーブ「ウォーターミル」を搭載し、30分ごとのオートロウリュとアウフグースが可能とされています。室内には約30℃のバイブラ浴槽まで設置され、ロフト構造の座面と下段のリクライニングチェア、65型TVを備えます。小声での会話も可能なルールで、にぎやかに過ごせるタイプのサウナ室です。もう一方の『もくもく』は黙浴専用。EOS社の「ゼウス」を採用し、セルフロウリュが可能で、アロマイベントの開催も予定されています。会話を楽しむ室と、静かに集中する室という、正反対の2室が用意されました。",
        type: "p"
      },
      {
        caption: "さふぃスパ舞子のサウナと水風呂（プレスリリースより）",
        head: [
          "施設",
          "特徴"
        ],
        rows: [
          [
            "サウナ『みるみる』",
            "約30㎡・約85℃。EOS「ウォーターミル」で30分ごとのオートロウリュ、室内に約30℃のバイブラ浴槽"
          ],
          [
            "サウナ『もくもく』",
            "黙浴専用。EOS「ゼウス」でセルフロウリュが可能"
          ],
          [
            "水風呂『クロスカウンター』",
            "水温10℃未満（シングル）、水深1.37m。ジェットと打たせ水を装備"
          ],
          [
            "水風呂『なぎさ』",
            "水温約18℃。冷冷交代浴を想定"
          ]
        ],
        type: "table"
      },
      {
        text: "水深1.37mの水風呂と「ととのい」の仕掛け",
        type: "h2"
      },
      {
        text: "水風呂も2種類あります。『クロスカウンター』は水温10℃未満のシングル仕様で、水深は1.37mと深く、四隅からのジェットが中央で交差する構造。ボタン操作の打たせ水も備えます。『なぎさ』は水温約18℃で、冷冷交代浴を想定した設計です。強い冷たさの水風呂と、穏やかな水風呂を行き来できる構成になっています。休憩まわりでは、テレビ付きの足湯席『湯テレビ』を5席（全席32型モニター）設置し、ドライエリア「ととのいステーション」も新設されました。サウナ、水風呂、休憩の各要素に、数字で語れる仕掛けがちりばめられています。",
        type: "p"
      },
      {
        rows: [
          {
            label: "所在地",
            value: "兵庫県神戸市垂水区東舞子町18-11（SPAタワー地下1階）"
          },
          {
            label: "SPAタワー開業",
            value: "2025年5月1日"
          },
          {
            label: "男性専用サウナ開業",
            value: "2025年8月1日"
          },
          {
            label: "プロデュース",
            value: "太田広氏（株式会社楽楽ホールディングス代表）"
          },
          {
            label: "日帰り利用",
            value: "可能（新サウナエリア）"
          }
        ],
        title: "さふぃスパ舞子の概要",
        type: "factbox"
      },
      {
        text: "今回の新しいサウナエリアは男性専用です。女性の利用については、大浴場側の設備が中心になります。日帰り利用の料金や営業時間はプレスリリースに記載がなかったため、訪問の際は施設公式サイトで最新の案内を確認してください。明石海峡を望む舞子という立地で、ホテルの温浴が2段階にわたって大きく生まれ変わった事例として、関西のサウナ好きはチェックしておきたい更新です。",
        type: "p"
      }
    ],
    category: "renewal",
    caution: "新しいサウナエリアは男性専用です。日帰り利用の料金・営業時間はプレスリリースに記載がないため、施設公式サイトでご確認ください。",
    facilityIds: [
      "si-95454"
    ],
    heroAlt: "さふぃスパ舞子のタイトルカード",
    lead: "シーサイドホテル舞子ビラ神戸の別館が「SPAタワー」として生まれ変わり、複合リラクゼーション施設「さふぃスパ舞子」が登場しました。2025年8月1日には地下1階に男性専用サウナがオープン。水温10℃未満・水深1.37mの水風呂など、公式発表の数字から新しいサウナエリアを読み解きます。",
    points: [
      "2025年5月1日に別館「緑風館」が「SPAタワー」へ全面リニューアル。8月1日に男性専用サウナが地下1階にオープン",
      "サウナは2室。水風呂は水温10℃未満・水深1.37mの『クロスカウンター』と、水温約18℃の『なぎさ』",
      "『みるみる』は約30㎡・室温約85℃で、30分ごとのオートロウリュに対応",
      "日帰り利用も可能。宿泊者は大浴場側と合わせて3種類のサウナを利用できる"
    ],
    prefecture: "兵庫県",
    publishedAt: "2026-11-12",
    slug: "safi-spa-maiko-renewal",
    searchTitle: "さふぃスパ舞子（舞子ビラ神戸）のオープン｜2025年8月1日、男性サウナは地下1階",
    sources: [
      {
        label: "明海グループ／サフィールリゾート プレスリリース（PR TIMES、2025年7月11日発表）（2026年11月12日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000003.000165726.html"
      },
      {
        label: "シーサイドホテル舞子ビラ神戸 公式サイト（2026年11月12日確認）",
        url: "https://www.maikovilla.co.jp"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    status: "published",
    title: "水深1.37mの水風呂と2つの個性派サウナ｜舞子ビラ神戸「さふぃスパ舞子」が2025年8月1日オープン、別館は5月に全面改装",
    updatedAt: "2026-11-12"
  },
  {
    action: "名古屋市緑区へ行く機会があれば、「二湯流サウナ」の2つのサウナを入り比べてみてください。訪れたらサ印帳で みどり楽の湯 に押印して、記録に残しましょう。",
    body: [
      {
        text: "愛知県名古屋市緑区の天然温泉 みどり楽の湯が、大規模なリニューアルを完了しました。運営は株式会社ナカシロ（楽の湯グループ）。改修は2段階で進められ、第1弾が2025年10月25日（土）、最終段階が2025年11月29日（土）に完了し、「二湯流サウナ」と名づけられた新しいサウナ環境が完成しています。男性サウナを中心に、屋内と露天の2つの異なるサウナを備える形になりました。この記事では、プレスリリースで確認できた改修内容を段階ごとに整理します。",
        type: "p"
      },
      {
        text: "2段階リニューアルは2025年11月29日に完了、「二湯流サウナ」誕生",
        type: "h2"
      },
      {
        text: "第1弾の対象は、男性スタジアムサウナと女性脱衣室のパウダーコーナー。第2弾では男性露天風呂エリアが変わりました。2つの段階を経て完成した「二湯流サウナ」という名称は、屋内のスタジアムサウナと、露天のコンテナサウナという、性格の異なる2つのサウナを使い分けられる構成を表しています。一度の改修で施設の核となる設備を作り替える、楽の湯グループでも大きな規模の更新です。",
        type: "p"
      },
      {
        rows: [
          {
            label: "施設",
            value: "天然温泉 みどり楽の湯（名古屋市緑区）"
          },
          {
            label: "運営",
            value: "株式会社ナカシロ（楽の湯グループ）"
          },
          {
            label: "第1弾",
            value: "2025年10月25日（スタジアムサウナ刷新ほか）"
          },
          {
            label: "完了",
            value: "2025年11月29日（「二湯流サウナ」完成）"
          },
          {
            label: "新設",
            value: "コンテナサウナ「GREEN MEDI SAUNA」、深さ75cmの露天水風呂"
          }
        ],
        title: "リニューアルの概要",
        type: "factbox"
      },
      {
        text: "スタジアムサウナ刷新、HUUM「HIVE18」と時間帯で変わるオートロウリュ",
        type: "h2"
      },
      {
        text: "第1弾では、男性スタジアムサウナが全面リニューアルされました。壁面はすべてエストニア産木材に張り替えられ、天井には大きなR形状（曲線天井）が採用されています。中央にはエストニア・HUUM社製のサウナヒーター「HIVE18」を新設し、前方2基のガスヒーターと組み合わせて使います。プレスリリースでは、このヒーターを東海地区で初めて導入したと紹介しています。足元には間接照明が新設され、時間帯によって黄色から橙色、赤色へと色が変化する演出も加わりました。",
        type: "p"
      },
      {
        text: "注目したいのは、オートロウリュの運行スケジュールが時間帯で変わる点です。朝から夕方にかけては間隔が長く、夜に向けて頻度が上がっていきます。混み合う時間帯ほどロウリュの回数を増やすという、利用実態に合わせた設計です。",
        type: "p"
      },
      {
        caption: "スタジアムサウナのオートロウリュ運行スケジュール（プレスリリースより）",
        head: [
          "時間帯",
          "ロウリュのタイミング"
        ],
        rows: [
          [
            "8:00〜15:00",
            "毎時00分・30分"
          ],
          [
            "15:00〜19:00",
            "毎時00分・20分・40分"
          ],
          [
            "19:00〜23:45",
            "毎時00分・15分・30分・45分"
          ]
        ],
        type: "table"
      },
      {
        text: "露天エリアに新設「GREEN MEDI SAUNA」と深さ75cmの天然地下水の水風呂",
        type: "h2"
      },
      {
        text: "第2弾では、男性露天風呂エリアにコンテナサウナ「GREEN MEDI SAUNA」が新設されました。こちらもHUUM社製「HIVE18」を採用し、セルフロウリュに対応します。テレビを置かない、静寂を重視した設計で、大勢で使うスタジアムサウナとは対照的な、静かに過ごすためのサウナです。コンテナサウナに隣接して、深さ75cmの露天水風呂も新設されました。水には敷地内から汲み上げた天然地下水が使われています。露天エリアの中で、サウナと水風呂と外気浴を完結させられる配置です。",
        type: "p"
      },
      {
        text: "女性パウダーコーナーも刷新、行く前に確認したいこと",
        type: "h2"
      },
      {
        text: "今回の改修は男性側だけではありません。第1弾では、女性脱衣室のパウダーコーナーも刷新されました。照明付きミラーが新設され、一部には仕切り付きのパーソナルスペースが用意されています。立ちドライヤーのエリアも増設され、混雑しやすい身支度の場所が使いやすくなりました。なお、入館料金や営業時間はプレスリリースに記載がありませんでした。スタジアムサウナの定員・設定温度も同様です。訪問の際は、施設公式サイトで最新の料金と営業時間を確認してください。",
        type: "p"
      },
      {
        text: "名古屋市緑区という住宅エリアにありながら、ヒーターの新規導入から露天のコンテナサウナ新設まで踏み込んだ今回の更新は、地域の温浴施設の改修として規模の大きな部類です。屋内の熱いスタジアムサウナと、露天の静かなコンテナサウナ。2つの入り比べができるようになった みどり楽の湯は、愛知のサウナ巡りの立ち寄り先として存在感を増しています。",
        type: "p"
      }
    ],
    category: "renewal",
    caution: "入館料金・営業時間はプレスリリースに記載がありませんでした。施設公式サイトで最新情報をご確認ください。",
    facilityIds: [
      "manual-aichi-midori-rakunoyu"
    ],
    statusNote: "この記事の情報源は、運営会社（株式会社ナカシロ）のプレスリリースです。",
    heroAlt: "天然温泉 みどり楽の湯のタイトルカード",
    lead: "名古屋市緑区の天然温泉 みどり楽の湯が、2段階の大規模リニューアルを2025年11月29日に完了しました。男性スタジアムサウナの刷新に続いて、コンテナサウナと深さ75cmの露天水風呂が加わり、「二湯流サウナ」が完成。運営会社のプレスリリースをもとに、改修の全容を整理します。",
    points: [
      "リニューアルは2段階。第1弾が2025年10月25日、最終段階が11月29日に完了し「二湯流サウナ」が完成",
      "スタジアムサウナにエストニア・HUUM社製「HIVE18」を新設。オートロウリュは時間帯で頻度が変わる",
      "第2弾で男性露天エリアにコンテナサウナ「GREEN MEDI SAUNA」と深さ75cmの露天水風呂を新設",
      "女性脱衣室のパウダーコーナーも第1弾で刷新。照明付きミラーと立ちドライヤーエリアを増設"
    ],
    prefecture: "愛知県",
    publishedAt: "2026-11-12",
    slug: "midori-rakunoyu-renewal",
    searchTitle: "みどり楽の湯のリニューアル｜2025年11月29日完了、コンテナサウナと水深75cmの水風呂",
    sources: [
      {
        label: "株式会社ナカシロ（楽の湯グループ）プレスリリース（「二湯流サウナ」完成の発表）（2026年11月12日確認）",
        url: "https://travelspot.jp/801720"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    status: "published",
    title: "名古屋・みどり楽の湯が「二湯流サウナ」に｜2025年11月29日、コンテナサウナと深さ75cmの露天水風呂を新設",
    updatedAt: "2026-11-12"
  },
  {
    action: "長野旅行の計画に組み込むなら、まずは公式LINEの友だち登録から始めてください。巡った施設はサ印帳でも押印しておくと、スタンプラリーとサ印の二重の記録を楽しめます。",
    body: [
      {
        text: "長野県の温浴施設を巡るデジタルスタンプラリー「湯ノ道2026 湯怪万来 湯めぐりスタンプラリー in 信州」が開催中です。主催は信州湯ノ道実行委員会（株式会社grace、株式会社GEN）。信州の食や暮らしから生まれた描き下ろしの「湯めぐり妖怪」キャラクターがキービジュアルに登場し、妖怪たちと一緒に県内の湯を巡る趣向の企画です。開催期間は2026年10月10日から12月12日まで。この記事では、参加方法と9段階の景品を公式発表から整理します。",
        type: "p"
      },
      {
        text: "49施設・64日間。第1弾から規模を広げた信州の湯めぐり",
        type: "h2"
      },
      {
        text: "この企画は第2弾です。第1弾（2026年2月）は31施設・約1か月の開催でしたが、今回は49施設（18施設増）・64日間に拡大しました。対象施設の内訳は、北信12、中信9、東信20、南信8。川中島温泉テルメDOME（北信）、林檎の湯屋おぶ〜（中信）、平尾温泉 みはらしの湯（東信）など、県内各地の温浴施設が並びます。スタート日の10月10日は「銭湯の日」です。協賛はルートインホテルズなど9社、後援にはこもろ観光局と佐久市観光協会が名を連ねています。",
        type: "p"
      },
      {
        rows: [
          {
            label: "名称",
            value: "湯ノ道2026 湯怪万来 湯めぐりスタンプラリー in 信州"
          },
          {
            label: "期間",
            value: "2026年10月10日〜12月12日（64日間）"
          },
          {
            label: "対象",
            value: "長野県内の温浴施設49店舗"
          },
          {
            label: "主催",
            value: "信州湯ノ道実行委員会"
          },
          {
            label: "参加費",
            value: "無料（各施設の入浴料は別途）"
          }
        ],
        title: "湯ノ道2026 湯怪万来の概要",
        type: "factbox"
      },
      {
        text: "参加はLINEだけ。スタンプは施設ごとに1〜3個",
        type: "h2"
      },
      {
        items: [
          "湯ノ道プロジェクト公式LINEアカウントを友だち登録する",
          "各施設の受付にあるQRコードを、LINEメニュー内のQRカメラで読む",
          "デジタルスタンプが付与される（専用アプリのダウンロードは不要）",
          "スタンプは施設ごとに1〜3個、1施設につき1回のみ獲得可能"
        ],
        type: "list"
      },
      {
        text: "参加費は無料で、各施設の入浴料は別途必要です。また、LINEの友だち登録者全員に、全49施設で使える「サレモン100円購入クーポン」がプレゼントされます（在庫がなくなり次第終了）。施設を巡るほどスタンプが積み上がる仕組みで、1施設で最大3個得られる施設もあるため、施設選びで集まる速度が変わります。県内を広く巡る旅行と組み合わせても、自宅近くの施設から少しずつ集めても参加できる設計です。",
        type: "p"
      },
      {
        text: "景品は9段階、50スタンプの「信州温泉王賞」まで",
        type: "h2"
      },
      {
        caption: "湯怪万来の景品（主催者発表）",
        head: [
          "スタンプ数",
          "賞",
          "当選"
        ],
        rows: [
          [
            "2",
            "温浴施設ペア無料券＆ステッカーセット",
            "抽選50名"
          ],
          [
            "4",
            "4スタンプ賞",
            "抽選14名"
          ],
          [
            "8",
            "サウナハット等",
            "抽選10名"
          ],
          [
            "12",
            "12スタンプ賞",
            "抽選6名"
          ],
          [
            "16",
            "TOTONOW Tシャツ妖怪ver.（非売品）",
            "抽選10名"
          ],
          [
            "20",
            "INGRACE Velena hair dryer",
            "抽選1名"
          ],
          [
            "30",
            "温浴施設無料ペアチケット20施設分セット",
            "抽選2名"
          ],
          [
            "40",
            "白樺リゾート池の平ファミリーランドフリーパス特別引換券",
            "抽選1名"
          ],
          [
            "50",
            "信州温泉王賞：全妖怪・全施設名入りの上下スウェットセットアップ",
            "先着2名"
          ]
        ],
        type: "table"
      },
      {
        text: "最上位の50スタンプ賞「信州温泉王賞」は先着2名という狭き門です。対象49施設で得られるスタンプの上限に近い数を集める必要があり、期間中の本気の巡行が求められます。一方で、2スタンプから応募できる賞もあるため、週末に数施設を巡るだけでも参加の手応えがあります。自分のペースに合った段階を目標にできるのが、この9段階設計の良さです。",
        type: "p"
      },
      {
        text: "11月の金曜は4施設で怪談トークイベントも",
        type: "h2"
      },
      {
        text: "関連企画として、11月の毎週金曜には噺家「鯉登〜coito〜」氏の怪談トークイベントが4施設で限定開催されます。日程は、11月6日の八峰の湯、11月13日の川中島温泉テルメDOME、11月20日の平尾温泉みはらしの湯、11月27日の菱野温泉常盤館。各回とも人数限定で、入浴料金等が必要です。「湯怪」というテーマに沿った、温泉と怪談を組み合わせる夜の企画です。終了は12月12日。残り約1か月、長野の湯巡りの計画がある人は、スタンプの集まり具合と合わせて日程を組んでみてください。なお、景品抽選の実施日や当選発表の方法は公式発表に明記がないため、特設サイトと公式LINEで確認してください。",
        type: "p"
      }
    ],
    category: "event",
    caution: "景品抽選の実施日・当選発表の方法は公式発表に明記がありません。特設サイトと公式LINEでご確認ください。「サレモン100円購入クーポン」は在庫がなくなり次第終了です。",
    eventEndDate: "2026-12-12",
    facilityIds: [
      "si-nagano-4471",
      "st-nagano-377",
      "si-1286"
    ],
    heroAlt: "湯ノ道2026 湯怪万来 湯めぐりスタンプラリー in 信州のタイトルカード",
    lead: "長野県内の温浴施設49店舗をLINEで巡るスタンプラリー「湯ノ道2026 湯怪万来（ゆかいばんらい）」が、2026年12月12日まで開催中です。第1弾の31施設から49施設へ拡大した第2弾企画で、景品は9段階。参加方法と賞の内訳を、主催者の公式発表から整理します。",
    points: [
      "開催は2026年10月10日〜12月12日の64日間。対象は長野県内49施設（北信12・中信9・東信20・南信8）",
      "参加は公式LINEの友だち登録だけ。スタンプは施設ごとに1〜3個、参加費は無料（入浴料は別途）",
      "景品は9段階。2スタンプ賞（抽選50名）から、50スタンプの「信州温泉王賞」（先着2名）まで",
      "11月の毎週金曜は4施設で、噺家「鯉登〜coito〜」氏の怪談トークイベントを開催"
    ],
    prefecture: "長野県",
    publishedAt: "2026-11-12",
    slug: "shinshu-yunomichi-rally-2026",
    searchTitle: "湯ノ道2026 湯怪万来（長野の温浴スタンプラリー）｜49施設、2026年10月10日〜12月12日",
    sources: [
      {
        label: "信州湯ノ道実行委員会 プレスリリース（PR TIMES、2026年10月9日発表）（2026年11月12日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000006.000176443.html"
      },
      {
        label: "湯ノ道2026 湯怪万来 特設サイト（2026年11月12日確認）",
        url: "https://shinshu-yunomichi.jp/shinshu2026/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    status: "published",
    title: "長野49施設をLINEで巡る「湯怪万来」湯めぐりスタンプラリー、12月12日まで開催中。50スタンプの最上位「信州温泉王賞」も",
    updatedAt: "2026-11-12"
  },
  {
    action: "終了まで残りわずかです。しらかわエリアを訪れる予定がある人は、まずLINE登録と参加登録を済ませてください。立ち寄った温浴施設は、サ印帳でも押印して記録に残しましょう。",
    body: [
      {
        text: "福島県の県南・しらかわエリアで、地域全体を巡るスタンプラリー「サウナヴィレッジしらかわ スタンプラリー」が開催中です。主催は福島県県南地方振興局企画商工部。対象は9市町村に点在する50のスポットで、開催期間は2026年10月1日から11月30日まで。スポットの内訳は、白河市8か所、西郷村5か所、泉崎村5か所、中島村5か所、矢吹町6か所、棚倉町5か所、矢祭町6か所、塙町5か所、鮫川村5か所です。サウナ・温浴だけでなく、自然やグルメのスポットも対象に含む、地域巡り型の企画を公式発表から整理します。",
        type: "p"
      },
      {
        text: "9市町村50スポット。サウナも自然もグルメも巡る",
        type: "h2"
      },
      {
        text: "このラリーの特徴は、温浴施設だけを巡るのではない点です。対象はサウナ・自然・グルメのスポットで、立ち寄り先の幅が広く、サウナ目的でない同行者とも一緒に回りやすい構成になっています。景品の提供施設としては、湯遊ランドはなわ（塙町）のほか、五峰荘、観音湯も公式に紹介されています。なお、50スポットの個別リストや、そのうちサウナ・温浴スポットが何か所かは、矢祭町の公式ページには列挙がありませんでした。具体的なスポットはイベント公式サイトで確認してください。",
        type: "p"
      },
      {
        rows: [
          {
            label: "名称",
            value: "サウナヴィレッジしらかわ スタンプラリー"
          },
          {
            label: "期間",
            value: "2026年10月1日〜11月30日"
          },
          {
            label: "エリア",
            value: "福島県しらかわエリア9市町村・50スポット"
          },
          {
            label: "主催",
            value: "福島県県南地方振興局企画商工部"
          },
          {
            label: "問い合わせ",
            value: "福島県県南地方振興局企画商工部（平日10:00〜17:00）"
          }
        ],
        title: "サウナヴィレッジしらかわ スタンプラリーの概要",
        type: "factbox"
      },
      {
        text: "参加はLINE登録とGPSチェックイン",
        type: "h2"
      },
      {
        items: [
          "スマートフォンからLINEアカウントに登録する",
          "公式アカウントのお知らせをタップし、web上で参加登録する",
          "各スポットのエリア内へ移動する",
          "web上の取得ボタンを押してスタンプを獲得する（GPSの位置情報が必要）"
        ],
        type: "list"
      },
      {
        text: "アプリのダウンロードは無料です（通信料は参加者負担）。紙のスタンプカードではなく、スマートフォンと位置情報で完結する形式のため、スポットに着いたらその場で取得ボタンを押すのが手順になります。GPSを使う仕組み上、位置情報の許可を忘れるとスタンプが取れないため、出発前に設定を確認しておくと安心です。",
        type: "p"
      },
      {
        text: "景品は3・5・10スポットの3段階、宿泊券も",
        type: "h2"
      },
      {
        caption: "サウナヴィレッジしらかわ スタンプラリーの景品（公式発表）",
        head: [
          "達成スポット数",
          "景品",
          "当選"
        ],
        rows: [
          [
            "3か所",
            "しらかわエリア詰合せセット（2,500円相当）またはサウナヴィレッジしらかわオリジナルグッズ",
            "各10名様"
          ],
          [
            "5か所",
            "しらかわエリア詰合せセット（5,000円相当）",
            "5名様"
          ],
          [
            "10か所",
            "湯遊ランドはなわ宿泊券（平日ペア）、五峰荘 昼食付日帰り入浴券（平日ペア）、観音湯宿泊券（平日ペア）のいずれか",
            "各1セット"
          ]
        ],
        type: "table"
      },
      {
        text: "応募は、必要数のスタンプを獲得した後、特典申込画面でアンケートに回答する形です。当選は1人1回までとされています。3か所という低いハードルから景品の対象になるため、日帰りで数スポットを巡るだけでも参加の意味があります。抽選の実施日や当選発表の方法は、確認した公式ページには明記がありませんでした。",
        type: "p"
      },
      {
        text: "終了は11月30日。残り期間の回り方",
        type: "h2"
      },
      {
        text: "開催終了は2026年11月30日で、この記事の公開時点（2026年11月13日）から数えて残りは約2週間です。50スポットの全制覇を目指すには日程の組み立てが必要ですが、景品の入口は3スポットから。週末の日帰りで白河市周辺のスポットをまとめて巡れば、最初の段階には十分に届きます。温浴施設に立ち寄る日は、湯遊ランドはなわのような施設を軸に、近くの自然・グルメスポットを組み合わせる回り方が効率的です。駆け込みの参加になる人は、まずLINE登録と参加登録だけでも先に済ませておくと、当日の動きが滑らかになります。対象の9市町村はいずれも福島県の県南地域にあり、県南地方振興局が主催する地域ぐるみの企画です。景品の入口が3スポットと低い分、まずは近場のスポットから3か所を目指すのが、残り期間での現実的な楽しみ方です。",
        type: "p"
      }
    ],
    category: "event",
    caution: "50スポットの個別リストと、抽選の実施日・当選発表の方法は、矢祭町公式ページに明記がありませんでした。イベント公式サイトでご確認ください。スタンプの獲得にはGPSの位置情報が必要です。",
    eventEndDate: "2026-11-30",
    facilityIds: [
      "si-931"
    ],
    heroAlt: "サウナヴィレッジしらかわ スタンプラリーのタイトルカード",
    lead: "福島県のしらかわエリア9市町村・50スポットを巡る「サウナヴィレッジしらかわ スタンプラリー」が、2026年11月30日まで開催中です。サウナに自然・グルメのスポットを組み合わせた地域巡り型の企画で、景品は3・5・10スポットの3段階。10スポット達成では宿泊券の抽選もあります。",
    points: [
      "開催は2026年10月1日〜11月30日。エリアは福島県しらかわの9市町村・50スポット",
      "参加はLINE登録とGPSチェックイン。スポットのエリア内で取得ボタンを押してスタンプ獲得",
      "景品は3・5・10スポットの3段階。10スポットでは湯遊ランドはなわ宿泊券（平日ペア）などの抽選",
      "主催は福島県県南地方振興局企画商工部。問い合わせは平日10:00〜17:00"
    ],
    prefecture: "福島県",
    publishedAt: "2026-11-12",
    slug: "shirakawa-sauna-village-rally",
    searchTitle: "サウナヴィレッジしらかわ スタンプラリー｜福島の50スポット、2026年10月1日〜11月30日",
    sources: [
      {
        label: "矢祭町公式ホームページ「サウナヴィレッジしらかわスタンプラリー開催について」（2026年11月12日確認）",
        url: "https://www.town.yamatsuri.fukushima.jp/page/page001290.html"
      },
      {
        label: "サウナヴィレッジしらかわ スタンプラリー 公式サイト（2026年11月12日確認）",
        url: "https://rakuras.jp"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    status: "published",
    title: "福島・しらかわ9市町村50スポットを巡るスタンプラリーは11月30日まで。10スポット達成で宿泊券の抽選も",
    updatedAt: "2026-11-12"
  },
  {
    slug: "kaga-onsen-sauna-rally",
    searchTitle: "加賀温泉郷サウナのスタンプラリー｜13施設、2026年1月19日〜12月25日、3スタンプで抽選",
    status: "published",
    category: "event",
    title: "加賀温泉郷のサウナを巡るスタンプラリーは12月25日まで。スタンプ3つで「加賀温泉郷サウナ部」オリジナルグッズ抽選",
    lead: "加賀温泉郷の山代・山中・片山津、3つの温泉地をサウナで巡るスタンプラリーが2026年12月25日まで開催中です。対象は旅館など13施設。スタンプを3つ集めると、「加賀温泉郷サウナ部」オリジナルグッズが当たる抽選に応募できます。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "石川県",
    facilityIds: [
      "st-ishikawa-4770",
      "si-1273",
      "si-1258"
    ],
    eventEndDate: "2026-12-25",
    points: [
      "開催期間は2026年1月19日から12月25日まで。応募締切も12月25日",
      "対象は山代温泉・山中温泉・片山津温泉の旅館など、公式リストの13施設",
      "スタンプを3つ集めてカードを投函すると、抽選で3名に「加賀温泉郷サウナ部」オリジナルグッズ",
      "押印は入浴1回につき各施設1回まで。同じ施設に何度入っても増えない"
    ],
    body: [
      {
        type: "p",
        text: "石川県加賀市の3つの温泉地を舞台にした「加賀温泉郷 サウナ巡りスタンプラリー」が開催されています。主催は加賀温泉郷サウナ部（企画・運営）で、発表は一般社団法人加賀市観光交流機構が行いました。開催期間は2026年1月19日から12月25日までと約11か月にわたる通年開催で、温泉旅行のついでに少しずつスタンプを集めていける設計です。対象は山代温泉、山中温泉、片山津温泉の旅館を中心とした13施設。スマホアプリではなく紙のスタンプカードを使う、昔ながらの形式のラリーです。"
      },
      {
        type: "h2",
        text: "山代・山中・片山津、3つの温泉地をサウナで巡る"
      },
      {
        type: "p",
        text: "対象施設は公式リストで13施設が案内されています。山代温泉が6施設と最も多く、山中温泉と片山津温泉が各3施設、さらに加賀ゆめのゆが加わります。加賀温泉郷は3つの温泉地が近くに集まっているため、宿泊しながら複数施設を巡る行程も組みやすいエリアです。温泉地ごとに湯の個性も違うので、サウナとあわせて湯くらべを楽しめるのがこのラリーの魅力といえます。この記事下の関連施設には、サ印帳の台帳に収録されている吉田屋山王閣（山代温泉）、ゆのくに天祥（山代温泉）、加賀ゆめのゆの3施設を挙げています。"
      },
      {
        type: "table",
        caption: "対象施設一覧（公式リスト）",
        head: [
          "エリア",
          "施設"
        ],
        rows: [
          [
            "山代温泉",
            "吉田屋山王閣、ゆのくに天祥、瑠璃光／葉渡莉、大江戸温泉物語Premium 山下家、大江戸温泉物語 山代彩朝楽、みやびの宿 加賀百万石"
          ],
          [
            "山中温泉",
            "大江戸温泉物語Premium 山中グランドホテル、大江戸温泉物語 山中彩朝楽、大江戸温泉物語Premium よしのや依緑園"
          ],
          [
            "片山津温泉",
            "季がさね、大江戸温泉物語 ながやま、大江戸温泉物語Premium 加賀まるや"
          ],
          [
            "その他",
            "加賀ゆめのゆ"
          ]
        ]
      },
      {
        type: "h2",
        text: "参加方法は紙のスタンプカード。3つ集めて投函"
      },
      {
        type: "p",
        text: "参加の流れはシンプルです。まず対象施設でスタンプカードを入手し、対象施設で入浴するたびにスタンプを押してもらいます。スタンプが3つ集まったら、住所・氏名・電話番号を明記して、カードと一緒に事務局へポスト投函すれば応募完了です。注意したいのは押印のルールで、入浴1回につき各施設1回まで。同じ施設に複数回入浴しても、押印は1回のみと案内されています。つまり、応募には3つの異なる施設を巡ることが前提になる仕組みです。旅程を組むときは、宿泊先とは別の温泉地の日帰り入浴も組み合わせると集めやすくなります。"
      },
      {
        type: "list",
        items: [
          "対象施設でスタンプカードを入手する",
          "対象施設で入浴してスタンプを押してもらう（各施設1回まで）",
          "スタンプが3つ集まったら、住所・氏名・電話番号を明記する",
          "カードと一緒に事務局へポスト投函して応募完了"
        ]
      },
      {
        type: "h2",
        text: "抽選は3名様、賞品はサウナ部のオリジナルグッズ"
      },
      {
        type: "p",
        text: "応募した人の中から抽選で3名に、「加賀温泉郷サウナ部」のオリジナルグッズが贈られます。グッズの具体的な内容は、公式発表では公表されていません。なお、関連企画として2026年2月23日には、サウナ芸人マグ万平氏と熱波師「素面のいいだ。」氏を迎えたサウナモニターツアーが開催されました（参加費はモニター価格5,000円、満席で終了済み）。ラリー本体は12月25日まで続くため、これからの加賀旅行でも十分に参加が間に合います。"
      },
      {
        type: "h2",
        text: "通年開催で締切は12月25日"
      },
      {
        type: "p",
        text: "応募の締切は、開催最終日の2026年12月25日です。1月から続いてきた長い開催期間も、残りは約1か月となりました。北陸の温泉地は、冷え込みが深まるこれからの季節が本番です。加賀温泉郷への旅行を計画している人は、宿泊先や立ち寄り湯を対象施設の中から選ぶと、旅の楽しみとスタンプ集めを両立できます。各施設の入浴・宿泊料金は施設ごとに異なるため、予約前に公式サイトで確認してください。対象施設の場所を確かめたいときは、加賀市観光交流機構の公式観光サイトが入口になります。"
      },
      {
        type: "factbox",
        title: "加賀温泉郷 サウナ巡りスタンプラリーの概要",
        rows: [
          {
            label: "開催期間",
            value: "2026年1月19日〜12月25日（応募締切も同日）"
          },
          {
            label: "対象施設",
            value: "13施設（山代温泉6、山中温泉3、片山津温泉3、加賀ゆめのゆ）"
          },
          {
            label: "参加方法",
            value: "対象施設でスタンプカードを入手し、入浴でスタンプを集める"
          },
          {
            label: "応募条件",
            value: "スタンプ3つ＋必要事項を記入してカードを事務局へ投函"
          },
          {
            label: "賞品",
            value: "「加賀温泉郷サウナ部」オリジナルグッズ（抽選3名）"
          },
          {
            label: "主催",
            value: "加賀温泉郷サウナ部（企画・運営）"
          }
        ]
      }
    ],
    caution: "押印は入浴1回につき各施設1回までです。応募にはカードへの住所・氏名・電話番号の記入と投函が必要です。オリジナルグッズの具体的な内容は公式発表で公表されていません。",
    action: "加賀温泉郷へ出かける際は、対象施設でスタンプカードを受け取り、3施設を巡って応募してみてください。訪れた施設はサ印帳でも押印できます。",
    sources: [
      {
        label: "一般社団法人加賀市観光交流機構 プレスリリース（2026年11月12日確認）",
        url: "https://www.jiji.com/jc/article?k=000000064.000076294&g=prt"
      },
      {
        label: "加賀市観光交流機構 公式観光サイト（2026年11月12日確認）",
        url: "https://www.tabimati.net"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "加賀温泉郷 サウナ巡りスタンプラリーのタイトルカード"
  },
  {
    slug: "tokyo-sauna-tribe-stage3",
    searchTitle: "TOKYO SAUNA TRIBE第3弾（新橋×赤坂のコラボ）｜2026年11月14日〜12月13日、熱波師共演は全8日程",
    status: "published",
    category: "event",
    title: "新橋×赤坂、男性専用サウナ2施設の「ハシゴ」企画第3弾は11月14日〜12月13日。熱波師の共演は全8日程、2施設制覇で特注サウナハットの抽選も",
    lead: "男性専用サウナ2施設を巡るコラボ企画「TOKYO SAUNA TRIBE」の第3弾が、2026年11月14日から12月13日まで開催されます。熱波師同士のゲスト共演は全8日程。両施設を制覇すると、特注デザインのサウナハット抽選にも挑めます。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "東京都",
    facilityIds: [
      "si-76741",
      "si-1865"
    ],
    eventEndDate: "2026-12-13",
    points: [
      "開催期間は2026年11月14日〜12月13日。春の第1弾・夏の第2弾に続く第3弾",
      "コラボアウフグースは全8日程（各施設4日）。両施設の熱波師が互いの施設にゲスト登場",
      "抽選は2コース制。1施設利用のAコースと、両施設のスタンプ2つで応募するBコース",
      "Bコースの賞品は特注デザインサウナハット（3名）。応募締切は12月14日"
    ],
    body: [
      {
        type: "p",
        text: "東京・新橋と赤坂。近距離にある男性専用サウナ2施設がタッグを組む企画「TOKYO SAUNA TRIBE 2026」の第3弾「〜The 3rd STAGE〜」が始まります。テーマは「熱気と冷却で己を鍛え研ぎ澄ませ」。舞台はレンブラントキャビン＆スパ新橋内のライオンサウナ新橋（港区新橋2丁目15−14）と、サウナリゾートオリエンタル赤坂（港区赤坂3丁目19−3）です。2026年春の第1弾、夏の第2弾に続く開催で、共催はレンブラントキャビン＆スパ新橋とセンチュリオンホテルグランド赤坂。特別協賛は花王株式会社、特別協力は株式会社HIDANEです。"
      },
      {
        type: "h2",
        text: "第3弾の舞台は新橋と赤坂、男性専用2施設のハシゴ企画"
      },
      {
        type: "p",
        text: "両施設の個性は対照的です。ライオンサウナ新橋は「獅サウナ」のロウリュとシングル水風呂が特徴で、サウナリゾートオリエンタル赤坂は100℃を超える設定のサウナとシルキーシングル水風呂を掲げています。強い熱とキンキンの冷却という「熱気と冷却」のテーマは、両施設の持ち味そのものです。新橋と赤坂は都心の移動圏内にあり、同じ日に2つの異なる熱さを味わう「ハシゴ」がしやすいのも、この企画ならではの楽しみ方といえます。"
      },
      {
        type: "h2",
        text: "熱波師が入れ替わるコラボアウフグースは全8日程"
      },
      {
        type: "p",
        text: "期間中の目玉は、両施設の熱波師が互いの施設にゲスト登場するコラボアウフグースです。日程は全8回で、各施設4日ずつ。ホームではない施設で受ける熱波は、普段その施設に通う人にとっても新鮮な体験になるはずです。各回の開始時刻や出演ゲスト、参加方法の詳細は、各施設の公式ホームページ・SNSで順次案内されると発表されています。狙いの日程がある人は、事前に公式の案内を確認しておきましょう。"
      },
      {
        type: "table",
        caption: "コラボアウフグースの日程（全8日程）",
        head: [
          "日程",
          "会場"
        ],
        rows: [
          [
            "11月17日",
            "ライオンサウナ新橋"
          ],
          [
            "11月19日",
            "サウナリゾートオリエンタル赤坂"
          ],
          [
            "11月24日",
            "ライオンサウナ新橋"
          ],
          [
            "11月26日",
            "サウナリゾートオリエンタル赤坂"
          ],
          [
            "12月1日",
            "サウナリゾートオリエンタル赤坂"
          ],
          [
            "12月3日",
            "ライオンサウナ新橋"
          ],
          [
            "12月8日",
            "サウナリゾートオリエンタル赤坂"
          ],
          [
            "12月10日",
            "ライオンサウナ新橋"
          ]
        ]
      },
      {
        type: "h2",
        text: "抽選は1施設から応募可、2施設で特注サウナハット"
      },
      {
        type: "p",
        text: "抽選会は2コース制です。期間中に施設を利用し、抽選参加券に記入して館内の抽選BOXへ投函する方式で、期間中は何度でも応募できます。Aコースは1施設の利用で応募でき、賞品には宿泊無料券や日帰り利用券のほか、タラバガニや和牛ステーキなどの食品も並びます。Bコースは抽選参加券を持って両施設を利用し、スタンプ2つで応募する上級コース。特注デザインのサウナハット（3名）の抽選に参加でき、外れても共通賞品の抽選対象になります。まずは1施設から入り、期間中にもう1施設を回ればBコースに届く設計です。"
      },
      {
        type: "list",
        items: [
          "Aコース 1泊宿泊無料券（各施設1名・計2名）",
          "Aコース 日帰り利用券 3時間コース（計5名）",
          "Aコース タラバガニ（1名）",
          "Aコース おおいた和牛ロースステーキ180g×3枚（1名）",
          "Aコース 有田みかん3kg（1名）",
          "Aコース 鮭切り身セット（1名）",
          "Aコース オリジナルキーホルダー（計20名）",
          "Bコース 特注デザインサウナハット（3名）"
        ]
      },
      {
        type: "p",
        text: "応募締切は2026年12月14日です。当選発表は12月下旬の予定で、当選者へのメール、店頭、各施設のSNSで知らされます。賞品の受取期限は2027年1月31日です。年末の予定と重なりやすい時期なので、受け取り忘れのないよう注意してください。"
      },
      {
        type: "h2",
        text: "花王「サクセス」のシャンプーも期間中お試し可能"
      },
      {
        type: "p",
        text: "期間中は、両施設の浴場内で花王「サクセス リンスのいらない薬用シャンプー スムースウォッシュ」を追加料金なしで試せます。特別協賛の花王による提供です。計画を立てる際は、コラボアウフグースの日程に合わせて両施設をどう回るかを考えるのがおすすめです。第3弾の開催は12月13日まで。なお、両施設の通常利用料金は発表資料に記載がないため、訪問前に各施設の公式サイトで確認してください。"
      },
      {
        type: "factbox",
        title: "TOKYO SAUNA TRIBE 2026 第3弾の概要",
        rows: [
          {
            label: "開催期間",
            value: "2026年11月14日〜12月13日"
          },
          {
            label: "会場",
            value: "ライオンサウナ新橋／サウナリゾートオリエンタル赤坂"
          },
          {
            label: "テーマ",
            value: "熱気と冷却で己を鍛え研ぎ澄ませ"
          },
          {
            label: "コラボアウフグース",
            value: "全8日程（各施設4日）"
          },
          {
            label: "応募締切",
            value: "2026年12月14日（当選発表は12月下旬予定）"
          },
          {
            label: "共催",
            value: "レンブラントキャビン＆スパ新橋／センチュリオンホテルグランド赤坂"
          }
        ]
      }
    ],
    caution: "両施設とも男性専用です。コラボアウフグースの開始時刻や出演者は、各施設の公式ホームページ・SNSで順次案内されます。",
    action: "まずはコラボアウフグースの日程に合わせて、新橋と赤坂のハシゴ計画を立ててみてください。両施設を訪れたら、サ印帳でもそれぞれ押印できます。",
    sources: [
      {
        label: "センチュリオンインターナショナル プレスリリース「TOKYO SAUNA TRIBE 2026 第3弾」（2026年11月12日確認）",
        url: "https://www.shibukei.com/release/682361/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    statusNote: "この記事の情報源は、共催施設のプレスリリースです。",
    heroAlt: "TOKYO SAUNA TRIBE 2026 第3弾のタイトルカード"
  },
  {
    slug: "aufguss-festival-spaworld-2nd",
    searchTitle: "アウフグース祭り第2回（スパワールド）｜2026年11月14日、前売は男性8,000円・女性5,500円",
    status: "published",
    category: "event",
    title: "タナカカツキ監修「アウフグース祭り」第2回は11月14日、スパワールドのリニューアル1周年記念。熱波師15名が4つの会場に集結、前売は男性8,000円・女性5,500円",
    lead: "開催はいよいよ明後日、2026年11月14日です。大阪・スパワールドのサウナリニューアル1周年を記念する「第2回 アウフグース祭り」は、『サ道』原作者タナカカツキ監修のもと、出演アウフグースマスター15名が館内4会場に集結します。前売券の内容と当日の動き方を公式情報でまとめました。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "大阪府",
    facilityIds: [
      "osaka-user-1065z3t"
    ],
    eventEndDate: "2026-11-14",
    points: [
      "開催は2026年11月14日の1日限り。スパワールドのサウナリニューアル1周年記念",
      "会場は3F・4F・6F・8Fの4フロア。出演アウフグースマスターは15名",
      "前売1日券は男性8,000円・女性5,500円（オリジナルタオル付き、岩盤浴・プール利用料込み）",
      "14:00と18:30に「オールスターズ」、14:30にトークショー、19:15に閉会式"
    ],
    body: [
      {
        type: "p",
        text: "大阪の大型温浴施設「SPAWORLD HOTEL&RESORT（スパワールド 世界の大温泉）」で、2026年11月14日に「第2回 アウフグース祭り」が開かれます。スパワールドのサウナリニューアル1周年を記念する1日限りの祭典で、監修は漫画『サ道』原作者のタナカカツキ氏。第2回となる今回は、全国からアウフグースマスター15名が集結し、館内の4つのフロアを会場に演目が行われます。開催前日の直前ガイドとして、会場・出演者・タイムテーブル・チケットの要点を整理します。"
      },
      {
        type: "h2",
        text: "リニューアル1周年の1日限りの祭典"
      },
      {
        type: "p",
        text: "会場はフロアごとに性別や参加条件が分かれているのが特徴です。3Fの世界の大岩盤浴「楽熱宮」と8Fのルーフテラスは男女共用の会場で、いずれも前売優先。4Fのドイツエリア「サウナシアター」は男性、6Fの茶の湯エリア「茶の湯サウナ」は女性の会場で、こちらは参加確約と案内されています。チケットは前半・後半を通して参加できる1日券制なので、どの会場から回るか、事前に目星をつけておくと1日を無駄なく使えます。男女で分かれる会場と一緒に楽しめる会場があるため、誰と行くかによって回り方が変わるのもこの祭りの面白さです。"
      },
      {
        type: "table",
        caption: "会場は4フロア",
        head: [
          "フロア",
          "会場",
          "対象"
        ],
        rows: [
          [
            "3F",
            "世界の大岩盤浴「楽熱宮」",
            "男女・前売優先"
          ],
          [
            "4F",
            "ドイツエリア「サウナシアター」",
            "男性・参加確約"
          ],
          [
            "6F",
            "茶の湯エリア「茶の湯サウナ」",
            "女性・参加確約"
          ],
          [
            "8F",
            "ルーフテラス テント・バレルサウナ",
            "男女・前売優先"
          ]
        ]
      },
      {
        type: "h2",
        text: "出演15名とタイムテーブルの見どころ"
      },
      {
        type: "p",
        text: "出演するアウフグースマスターは15名です。ほかに、スパワールドのスタッフによるアウフグースも実施されます。タイムテーブルの軸になるのは、14:00と18:30の2回行われる「オールスターズ」と、14:30に8Fプールゾーンで開かれるトークショーです。出演者が一堂に会する時間帯を軸にして、前後の各会場の演目を組み立てると効率よく回れます。1日だけの開催なので、開会式の10:20から閉会式の19:15まで、休憩と食事の時間も含めた計画を立てておきましょう。"
      },
      {
        type: "list",
        items: [
          "出演アウフグースマスター（15名）：箸休めサトシ、永井テツヤ、スター諸星、鮭山未菜美、のこのこ窪田、りゅーきイケダ、マイティー、レイクつちや、HIKARI、ネパドルなみきんぐ、武内祐美、君塚龍斗、マリー、ミートボールかずき、Mizuki",
          "このほか、スパワールドスタッフによるアウフグースも実施"
        ]
      },
      {
        type: "table",
        caption: "当日のタイムテーブル（公式発表）",
        head: [
          "時刻",
          "内容"
        ],
        rows: [
          [
            "10:20",
            "開会式（2Fロビー）"
          ],
          [
            "11:00",
            "各会場で演目開始"
          ],
          [
            "14:00",
            "オールスターズ"
          ],
          [
            "14:30",
            "トークショー（8Fプールゾーン）"
          ],
          [
            "18:30",
            "オールスターズ"
          ],
          [
            "19:15",
            "閉会式（8Fプールゾーン）"
          ]
        ]
      },
      {
        type: "h2",
        text: "サ飯とグッズも祭り仕様"
      },
      {
        type: "p",
        text: "熱波の合間の楽しみも用意されています。サ飯には、天満 黒龍天神樓の麻婆豆腐丼（大1,500円／小1,000円）や、きゅうり一本漬け・ととのいたまご・ととのいチキンのセット「ととのいトリオ」（850円）などが登場します。物販では、オリジナルグッズのTシャツ、タオル、ステッカーも販売されます。演目の合間に食事や買い物の時間をどう挟むかも含めて、1日の流れを描いておくのがおすすめです。"
      },
      {
        type: "h2",
        text: "チケットは公式アプリで前売、タオル付き1日券"
      },
      {
        type: "p",
        text: "チケットはスパワールド公式アプリで購入します。当日はアプリ専用発券機でリストバンドを発行し、2階のイベント専用受付へ向かう流れです。前売券「アウフグース祭り 1日券（オリジナルタオル付き）」は男性8,000円・女性5,500円で、料金には岩盤浴・プールの利用料も含まれます（一部スライダー等は別料金）。当日券の案内は公式ページに掲載されていないため、参加するなら前日までに前売券を確保しておくのが確実です。当日は受付の混雑も予想されるので、時間に余裕を持って到着しましょう。"
      },
      {
        type: "factbox",
        title: "第2回 アウフグース祭りの概要",
        rows: [
          {
            label: "開催日",
            value: "2026年11月14日（1日開催）"
          },
          {
            label: "会場",
            value: "スパワールド館内4フロア（3F・4F・6F・8F）"
          },
          {
            label: "監修",
            value: "タナカカツキ（『サ道』原作者）"
          },
          {
            label: "出演",
            value: "アウフグースマスター15名＋スパワールドスタッフ"
          },
          {
            label: "前売券",
            value: "男性8,000円／女性5,500円（オリジナルタオル付き）"
          },
          {
            label: "購入方法",
            value: "スパワールド公式アプリ"
          }
        ]
      }
    ],
    caution: "3Fの岩盤浴エリアでは岩盤浴着、8Fのテントサウナ（屋外プールエリア）では水着が必要です。水着は持参してください。当日券の案内は公式ページにないため、前売券の事前購入が確実です。",
    action: "開催は明後日11月14日です。公式アプリで前売券を購入しておきましょう。当日スパワールドに行ったら、サ印帳の施設ページから押印も忘れずに。",
    sources: [
      {
        label: "スパワールド公式サイト「第2回 アウフグース祭り」（2026年11月12日確認）",
        url: "https://www.spaworld.co.jp/event/aufguss-fes-2nd.html"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    statusNote: "この記事の情報源は、スパワールド公式サイトのイベント案内です。",
    heroAlt: "スパワールド 第2回アウフグース祭りのタイトルカード"
  },
  {
    slug: "yurakunosato-iyofuro-campaign",
    searchTitle: "湯楽の里・喜楽里のいい風呂キャンペーン｜2026年11月21〜29日、ご湯印巡り手形は2,000円",
    status: "published",
    category: "event",
    title: "湯楽の里・喜楽里の全22店舗で「いい風呂キャンペーン」11月21〜29日。2,000円で3店舗を巡れる「ご湯印巡り手形」と、6年目の岩下の新生姜コラボ",
    lead: "11月26日の「いい風呂の日」に合わせ、湯楽の里・喜楽里の全22店舗で「いい風呂キャンペーン」が2026年11月21日から29日まで開かれます。目玉は1枚2,000円で3店舗を巡れる「ご湯印巡り手形」。6年目を迎えた岩下の新生姜コラボの内容とあわせて整理します。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "東京都",
    facilityIds: [
      "manual-tokyo-yurakunosato-kunitachi",
      "st-chiba-1753",
      "st-saitama-1697",
      "si-ibaraki-1141"
    ],
    eventEndDate: "2026-11-29",
    points: [
      "キャンペーン期間は2026年11月21日〜29日の9日間。対象は首都圏1都6県の全22店舗",
      "「ご湯印巡り手形」は1枚2,000円で3店舗まで利用可。利用期限は2027年6月30日まで",
      "岩下の新生姜コラボは6年目。「新生姜の香り湯」は11月26日の「いい風呂の日」に全店で開催",
      "11月26日は公式アプリの来店スタンプが通常の3倍付与"
    ],
    body: [
      {
        type: "p",
        text: "首都圏でスーパー銭湯「湯楽の里」「喜楽里」を展開するスパサンフジが、11月26日の「いい風呂の日」に合わせた「いい風呂キャンペーン」を発表しました。期間は2026年11月21日から29日までの9日間で、対象は首都圏1都6県の全22店舗です。2,000円で3店舗を巡れる共通手形の販売や、6年目となる岩下の新生姜とのコラボなど、日帰り温泉めぐりのきっかけになる企画が並びます。近所の店舗で手軽に始められるのが、このキャンペーンのよさです。"
      },
      {
        type: "h2",
        text: "22店舗共通の9日間。目玉は2,000円の巡り手形"
      },
      {
        type: "p",
        text: "キャンペーンの中心は、後述する「ご湯印巡り手形」です。各店で数量限定で販売される共通手形で、キャンペーン期間を過ぎても長く使えるのが特徴です。あわせて、特典付き入館回数券の販売や、期間限定のリラクゼーションメニューも各店で実施されます。公式Instagramでは、全店共通招待券が当たるプレゼントキャンペーンも行われます。この記事下の関連施設には、キャンペーン対象店として発表資料に登場する国立温泉 湯楽の里、船橋温泉 湯楽の里、春日部温泉 湯楽の里、湯楽の里 日立店の4店舗を挙げています。"
      },
      {
        type: "h2",
        text: "ご湯印巡り手形の使い方と利用期限（2027年6月30日まで）"
      },
      {
        type: "p",
        text: "手形は11月21日より各店で販売されます。1枚2,000円で、3店舗まで好きな店舗を利用できます（1店舗につき1回まで、対象は入浴料金のみ）。利用期間は2026年11月21日から2027年6月30日までと長く、キャンペーンの9日間を過ぎても使えます。利用時はフロントでの押印が必須です。公式お知らせでは「ご湯印めぐりスタンプラリー」としても案内されており、3店舗を巡る小さな湯めぐりとして楽しめる仕組みです。普段行く店舗とは違う店舗をあえて選ぶと、湯めぐりらしさが増します。"
      },
      {
        type: "table",
        caption: "キャンペーンの主な日程",
        head: [
          "日付",
          "内容"
        ],
        rows: [
          [
            "11月21日",
            "キャンペーン開始、「ご湯印巡り手形」販売開始"
          ],
          [
            "11月26日",
            "「いい風呂の日」。新生姜の香り湯、アプリ来店スタンプ3倍"
          ],
          [
            "11月29日",
            "キャンペーン最終日"
          ],
          [
            "2027年6月30日",
            "「ご湯印巡り手形」の利用期限"
          ]
        ]
      },
      {
        type: "h2",
        text: "6年目の岩下の新生姜コラボ、香り湯は11月11日と26日"
      },
      {
        type: "p",
        text: "岩下の新生姜とのコラボは、今年で6年目を迎えます。「岩下の新生姜の香り湯」は、全店で11月11日（岩下の新生姜の日）と11月26日（いい風呂の日）に開催されます（11日分は終了。店舗により他の開催日もあります）。コラボフェアは11月10日から30日までで、各店の食事処でコラボメニューを期間限定販売し、注文すると先着でコラボシールがもらえます。岩下の新生姜関連商品を3品以上購入した場合も、先着でコラボシールの対象です。湯と食の両方で新生姜を楽しめる、二段構えの企画になっています。"
      },
      {
        type: "p",
        text: "子ども向けの企画も各店で用意されています。日立店では11月28日に「イワシカちゃん おさんぽ＆撮影会」、船橋温泉では11月10日から29日に店内に隠れた10人を探す「イワシカちゃんを探せ！」、春日部温泉と国立温泉では11月21日から29日に「イワシカちゃんぬり絵」が行われます。家族連れで訪れるなら、こうした日程もあわせてチェックしておきましょう。"
      },
      {
        type: "h2",
        text: "11月26日はアプリの来店スタンプ3倍"
      },
      {
        type: "p",
        text: "11月26日の「いい風呂の日」は、公式アプリの来店スタンプが通常の3倍付与されます（通常は1来店で1個）。手形の利用と組み合わせれば、26日は特に効率のよい一日になります。26日に訪れるなら、アプリの準備を忘れずに。一方で、一部店舗には期間前後に休館日があります。たとえば湯楽の里 栃木店は11月16日から19日、松戸店と北本温泉は11月17日、横須賀温泉は11月18日、酒々井温泉は11月19日が休館日です。手形の利用先を決める前に、各店の公式案内で営業日を確認してください。"
      },
      {
        type: "factbox",
        title: "いい風呂キャンペーンの概要",
        rows: [
          {
            label: "期間",
            value: "2026年11月21日〜29日"
          },
          {
            label: "対象",
            value: "湯楽の里・喜楽里 全22店舗（首都圏1都6県）"
          },
          {
            label: "ご湯印巡り手形",
            value: "1枚2,000円で3店舗まで（利用期限2027年6月30日）"
          },
          {
            label: "コラボ",
            value: "岩下の新生姜（6年目）"
          },
          {
            label: "特典",
            value: "11月26日は公式アプリの来店スタンプ3倍"
          }
        ]
      }
    ],
    caution: "「ご湯印巡り手形」は各店数量限定で、対象は入浴料金のみです。一部店舗に期間前後の休館日があるため、出かける前に各店の公式案内を確認してください。",
    action: "近くの湯楽の里・喜楽里で「ご湯印巡り手形」を手に入れ、2027年6月30日までの3店舗めぐりを計画してみてください。訪れた店舗はサ印帳でも押印できます。",
    sources: [
      {
        label: "スパサンフジ プレスリリース「いい風呂キャンペーン」（2026年11月12日確認）",
        url: "https://mantan-web.jp/prtimes/article/20261110prt00m200000306a.html"
      },
      {
        label: "湯楽の里・喜楽里 総合案内サイト 公式お知らせ（2026年11月12日確認）",
        url: "https://www.yurakirari.com/blog/2026/11/10/7430/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "湯楽の里・喜楽里 いい風呂キャンペーンのタイトルカード"
  },
  {
    slug: "candeo-atsumeguri-sauna",
    searchTitle: "カンデオホテルズの熱めぐりサウナ｜2026年11月20日〜12月3日、サウナ約95℃・水風呂約15℃",
    status: "published",
    category: "event",
    title: "カンデオホテルズ10施設で「熱めぐりサウナ」。いい風呂の日に合わせ、サウナ+5℃の約95℃・水風呂−5℃の約15℃に、11月20日〜12月3日",
    lead: "カンデオホテルズの10施設で、サウナと水風呂の温度を振り切る「熱めぐりサウナ」が2026年11月20日から12月3日まで実施されます。男性用サウナは通常約90℃から約95℃へ+5℃、水風呂は通常約20℃から約15℃へ−5℃。対象施設と参加方法を公式発表で整理します。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "全国",
    facilityIds: [
      "si-hiroshima-6042",
      "si-nara-5986",
      "si-6829",
      "manual-hotel-candeo-08",
      "si-nagasaki-8888",
      "si-wakayama-9006",
      "si-kumamoto-36877",
      "si-tochigi-45227",
      "manual-hotel-candeo-10",
      "si-ehime-8443"
    ],
    eventEndDate: "2026-12-03",
    points: [
      "実施期間は2026年11月20日〜12月3日。11月26日の「いい風呂の日」を中心とした期間限定企画",
      "男性用ドライサウナは通常約90℃から+5℃の約95℃、水風呂は通常約20℃から−5℃の約15℃に特別設定",
      "対象は全国10施設の「天空のスカイスパ」。女性用サウナの特別仕様は3店舗のみ",
      "対象はスカイスパをビジターで利用した人。イオンウォーターが1人1本もらえる（数に限りあり）"
    ],
    body: [
      {
        type: "p",
        text: "ホテルチェーンのカンデオホテルズが、11月26日の「いい風呂の日」に合わせた期間限定企画「熱めぐりサウナ」を発表しました。実施期間は2026年11月20日から12月3日までの約2週間で、期間の中心に「いい風呂の日」が置かれています。対象10施設のスパ「天空のスカイスパ」で、サウナは熱く、水風呂は冷たく、温冷の振れ幅を通常より広げる特別設定が行われます。カンデオホテルズは全国28店舗を展開しており、今回の対象はそのうち10施設です。ホテル宿泊者だけでなく、日帰りのビジター利用でも参加できるのがポイントです。"
      },
      {
        type: "h2",
        text: "+5℃と−5℃。温冷の振れ幅を広げる2週間"
      },
      {
        type: "p",
        text: "特別設定の内容は明確です。男性用ドライサウナは通常約90℃から+5℃の約95℃に、水風呂は通常約20℃から−5℃の約15℃に変更されます。サウナの+5℃は、発汗の立ち上がりや体の芯まで温まる感覚にはっきり差が出る幅です。一方の水風呂の約15℃は、10℃以下の「シングル」ほど過酷ではないものの、熱した体をしっかり引き締める温度帯といえます。熱さと冷たさの落差をいつもより大きく取ることで、1セットごとの温冷交代の手応えを強める狙いの企画です。なお公式発表では、設定温度は施設ごとに若干異なる場合があること、実際の水温は利用状況や外気温によって変動することが注記されています。"
      },
      {
        type: "h2",
        text: "対象は全国10施設の「天空のスカイスパ」"
      },
      {
        type: "p",
        text: "対象は広島から熊本まで、全国に散らばる10施設です。関西では神戸トアロード、大阪岸辺、大阪枚方、奈良橿原、南海和歌山の5施設が入り、中国・四国は広島八丁堀と松山大街道、九州は長崎新地中華街と熊本新市街、関東は宇都宮です。いずれもサ印帳の台帳に収録されている施設なので、この記事下の関連施設から各ホテルのページへ移動できます。参加方法は、対象施設で「天空のスカイスパ」をビジターで利用すること。宿泊しなくても、日帰りのスパ利用でこの特別設定を体験できます。出張や旅行のついでに立ち寄る計画も立てやすい企画です。"
      },
      {
        type: "table",
        caption: "「熱めぐりサウナ」対象10施設",
        head: [
          "施設",
          "エリア",
          "女性用サウナの特別仕様"
        ],
        rows: [
          [
            "カンデオホテルズ広島八丁堀",
            "広島県・八丁堀",
            "―"
          ],
          [
            "カンデオホテルズ奈良橿原",
            "奈良県・橿原",
            "―"
          ],
          [
            "カンデオホテルズ 神戸トアロード",
            "兵庫県・神戸",
            "―"
          ],
          [
            "カンデオホテルズ大阪岸辺",
            "大阪府・岸辺",
            "―"
          ],
          [
            "カンデオホテルズ 長崎新地中華街",
            "長崎県・長崎",
            "―"
          ],
          [
            "カンデオホテルズ南海和歌山",
            "和歌山県・和歌山",
            "―"
          ],
          [
            "カンデオホテルズ熊本新市街",
            "熊本県・新市街",
            "あり"
          ],
          [
            "カンデオホテルズ宇都宮",
            "栃木県・宇都宮",
            "あり"
          ],
          [
            "カンデオホテルズ大阪枚方",
            "大阪府・枚方",
            "あり"
          ],
          [
            "カンデオホテルズ松山大街道",
            "愛媛県・松山",
            "―"
          ]
        ]
      },
      {
        type: "h2",
        text: "女性用サウナの特別仕様は3店舗のみ"
      },
      {
        type: "p",
        text: "注意したいのは、女性用ドライサウナの特別仕様が全施設ではない点です。実施予定は熊本新市街、宇都宮、大阪枚方の3店舗のみと発表されています。それ以外の7施設では、特別設定は男性用が中心です。女性の利用を考えている場合は、この3店舗から選ぶか、ほかの施設では通常設定として楽しむかを事前に決めておきましょう。男女で出かける場合は、施設によって体験できる内容が異なる点も計画に含めておくと安心です。"
      },
      {
        type: "h2",
        text: "イオンウォーター1本プレゼントも（数に限りあり）"
      },
      {
        type: "p",
        text: "期間中は、対象施設のスカイスパ利用者に大塚製薬のサウナ公式飲料「イオンウォーター」が1人1本プレゼントされます（数に限りがあります）。熱くしたサウナと冷たくした水風呂を往復した後の水分補給として、うれしい特典です。実施期間は12月3日まで。なお、特典の対象はビジターで利用した人と案内されています。宿泊で利用する場合の扱いは公式発表に明記されていないため、宿泊予定の人は施設に確認してください。各施設のスカイスパのビジター料金も公式発表には記載がないため、訪問前に各ホテルの公式サイトで確認をしておきましょう。"
      },
      {
        type: "factbox",
        title: "「熱めぐりサウナ」の概要",
        rows: [
          {
            label: "実施期間",
            value: "2026年11月20日〜12月3日"
          },
          {
            label: "対象施設",
            value: "カンデオホテルズ10施設の「天空のスカイスパ」"
          },
          {
            label: "サウナ設定",
            value: "男性用ドライサウナ 約95℃（通常約90℃から+5℃）"
          },
          {
            label: "水風呂設定",
            value: "約15℃（通常約20℃から−5℃）"
          },
          {
            label: "女性用特別仕様",
            value: "熊本新市街・宇都宮・大阪枚方の3店舗"
          },
          {
            label: "特典",
            value: "イオンウォーター1人1本（数に限りあり）"
          }
        ]
      }
    ],
    caution: "女性用ドライサウナの特別仕様は熊本新市街・宇都宮・大阪枚方の3店舗のみです。設定温度は施設ごとに若干異なる場合があり、水温は利用状況や外気温で変動します。イオンウォーターのプレゼントは数に限りがあります。",
    action: "期間中に最寄りの対象施設でスカイスパをビジター利用し、+5℃と−5℃の振れ幅を体験してみてください。訪れたらサ印帳で押印もできます。",
    sources: [
      {
        label: "カンデオ・ホスピタリティ・マネジメント プレスリリース「熱めぐりサウナ」（2026年11月12日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000203.000056369.html"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    statusNote: "この記事の情報源は、カンデオホテルズのプレスリリースです。",
    heroAlt: "カンデオホテルズ「熱めぐりサウナ」のタイトルカード"
  },
  {
    slug: "hotel-biaclyn-saunachelin-2026",
    searchTitle: "HOTEL 白林 HAKODATEがサウナシュラン2026で8位｜旧ロシア領事館の全6室に個室サウナ",
    status: "published",
    category: "award",
    title: "1908年の旧ロシア領事館がサウナシュラン2026の8位に。函館「HOTEL 白林」は全6室スイート＋全室プライベートサウナ",
    lead: "SAUNACHELIN（サウナシュラン）2026で第8位に選ばれたのは、函館の「HOTEL 白林 HAKODATE」。1908年に建てられた旧ロシア帝国領事館を改修した全6室のホテルで、どの部屋にもプライベートサウナと水風呂があります。受賞施設の姿を公式情報で紹介します。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "北海道",
    facilityIds: [
      "manual-hokkaido-biaclyn-hakodate"
    ],
    points: [
      "SAUNACHELIN 2026で第8位。発表は2026年11月11日",
      "建物は1908年の旧ロシア帝国領事館を改修。客室は100㎡を超える全6室すべてスイート",
      "どの部屋にもプライベートサウナと水風呂があり、ウェルネス棟の4室には半屋外の露天風呂も",
      "宿泊者専用のウェルネススペースは9:00〜24:00。天井高7m超の吹き抜けにガラス張りのロウリュサウナ"
    ],
    body: [
      {
        type: "p",
        text: "2026年11月11日に発表されたSAUNACHELIN（サウナシュラン）2026で、第8位に選ばれたのが北海道函館市の「HOTEL 白林 HAKODATE」です。大型の温浴施設が並ぶ受賞リストの中で、この施設は全6室だけのスモールラグジュアリーホテル。しかも建物は、1908年に建てられた旧ロシア帝国領事館を改修したものです。歴史ある洋館の宿が、なぜサウナの表彰で上位に入ったのか。サウナシュラン公式と施設公式の情報をもとに、その中身を読み解きます。"
      },
      {
        type: "h2",
        text: "サウナシュラン2026 第8位――旧ロシア領事館の宿が選ばれた"
      },
      {
        type: "p",
        text: "ホテルは領事館棟とウェルネス棟の2棟構成で、大階段や格天井など、領事館時代の面影を各所に残しています。サウナシュラン公式の紹介によれば、2026年9月には函館で初めてミシュランキーホテルセレクションの1キーに選ばれた宿でもあり、ルレ・エ・シャトーにも加盟しています。サウナの表彰とホテルの表彰、その両方で選ばれていることが、この施設の立ち位置を物語っています。函館の港を見下ろす船見町という立地も含めて、「泊まる場所そのものを味わう」タイプの受賞施設です。"
      },
      {
        type: "h2",
        text: "全6室スイート、どの部屋にもプライベートサウナと水風呂"
      },
      {
        type: "p",
        text: "客室は、100㎡を超える全6室すべてがスイートルームです。そして全室に共通するのが、部屋ごとに用意されたプライベートサウナと水風呂です。他の宿泊者の様子を気にすることなく、好きなタイミングでサウナと水風呂を往復できます。さらに、ウェルネス棟の4室には半屋外の露天風呂も付いています。「部屋の中で完結するサウナ」が全室の標準装備という点が、大勢で賑わう大型施設とは対極にあるこの宿の個性です。サウナを中心に据えた宿泊体験として設計されていることが、受賞の背景にあると見てよいでしょう。"
      },
      {
        type: "list",
        items: [
          "全6室が100㎡超のスイートで、全室にプライベートサウナと水風呂",
          "ウェルネス棟の4室には半屋外の露天風呂も完備",
          "ウェルネススペースにはガラス張りのロウリュサウナ、ジャグジー、小プール、ミストサウナ、暖炉",
          "サウナからは函館港や山並み、樹齢200年余のハルニレの緑を望む"
        ]
      },
      {
        type: "h2",
        text: "天井高7m超の吹き抜けに浮かぶ、ガラス張りのロウリュサウナ"
      },
      {
        type: "p",
        text: "部屋のサウナとは別に、宿泊者専用のウェルネススペース「サンクチュアリウェルネス」があります。天井高7mを超える吹き抜けの大空間で、利用時間は9:00から24:00まで。その中心にあるのが、前後がガラス張りのロウリュサウナです。波のようにうねる木のベンチに座ると、函館港や山並み、そして樹齢200年余のハルニレの緑が視界に抜けます。スペース内にはジャグジー、小プール、ミストサウナ、暖炉も備わっており、部屋で完結するプライベートな時間と、開放的な共用空間での時間。その両方を持てるのが、この宿のサウナ体験の厚みです。"
      },
      {
        type: "h2",
        text: "泊まり方と基本情報（函館駅から車10分・ウェルネスは9時から24時）"
      },
      {
        type: "p",
        text: "食の楽しみも館内に揃っています。道南の食材を生かしたフレンチ「白夜（BIACYA）」、カウンター8席の蝦夷前鮨「船見」、旧領事館のダイニングで開くバー「Hakodadi」と、食事から締めの一杯まで館内で完結します。所在地は函館市船見町17-3で、JR函館駅から車で10分、函館空港から25分の距離です。宿泊者専用の施設のため日帰り利用はできず、宿泊料金は日付ごとに公式予約システムで表示される形式です。候補日を決めて、公式サイトで空室と料金を確認するところから計画を始めてください。なお、サウナ室や水風呂の温度は公式に数値が公表されていないため、この記事でも温度には触れていません。"
      },
      {
        type: "factbox",
        title: "HOTEL 白林 HAKODATEの基本情報",
        rows: [
          {
            label: "受賞",
            value: "SAUNACHELIN 2026 第8位"
          },
          {
            label: "所在地",
            value: "北海道函館市船見町17-3"
          },
          {
            label: "アクセス",
            value: "JR函館駅から車10分、函館空港から25分"
          },
          {
            label: "客室",
            value: "全6室スイート（100㎡超）、全室にプライベートサウナと水風呂"
          },
          {
            label: "ウェルネススペース",
            value: "9:00〜24:00（宿泊者専用）"
          },
          {
            label: "建物",
            value: "旧ロシア帝国領事館（1908年）を改修"
          }
        ]
      }
    ],
    caution: "宿泊者専用の施設で、日帰り利用はできません。宿泊料金は日付ごとに変わるため、公式予約システムで確認してください。",
    action: "函館旅行の宿候補としてチェックしてみてください。宿泊したら、サ印帳の施設ページから押印して、受賞施設めぐりの記録に残せます。",
    sources: [
      {
        label: "SAUNACHELIN公式 受賞施設一覧（2026年11月12日確認）",
        url: "https://saunachelin.com/sauna/"
      },
      {
        label: "SAUNACHELIN公式 HOTEL 白林 HAKODATE 紹介ページ（2026年11月12日確認）",
        url: "https://saunachelin.com/sauna/2026-07-hotel-biaclyn-hakodate/"
      },
      {
        label: "HOTEL 白林 公式サイト（2026年11月12日確認）",
        url: "https://www.biaclyn.com/"
      },
      {
        label: "HOTEL 白林 公式サイト ウェルネススペース（2026年11月12日確認）",
        url: "https://www.biaclyn.com/wellness-space/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "HOTEL 白林 HAKODATEのタイトルカード"
  },
  {
    slug: "reboot-tenjin-spotlight",
    searchTitle: "REBOOT!（福岡・天神）がサウナシュラン2026の特別賞｜入居企業専用で一般は利用不可",
    status: "published",
    category: "award",
    title: "入居者しか入れないサウナが、なぜサウナシュラン特別賞に？ 天神のオフィス最上階「REBOOT!」のルーフトップサウナ",
    lead: "SAUNACHELIN 2026で特別賞に選ばれた「REBOOT!」は、福岡・天神のオフィスビル最上階にある入居企業専用のサウナです。一般の人は利用できず、サ印帳の押印対象でもありません。「行けないサウナ」がなぜ選ばれたのか、公式情報でその中身を記録します。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "福岡県",
    facilityIds: [
      "manual-fukuoka-reboot"
    ],
    points: [
      "一般の人は利用できません。REBOOT!はオフィスビルの入居企業専用サウナで、サ印帳の押印対象外です",
      "SAUNACHELIN 2026で「特別賞」に選出。一般に開かれていないことが、特別賞の理由として公式に明記されています",
      "サウナは地上24階建てビルの最上階。共用スペース「Reboot!」は2階から4階と24階に約1,000坪広がります",
      "利用は予約制で、ひとつのサウナを曜日ごとに男女で入れ替える運用です",
      "4階にはコンディショニングスペース、トレーニングゾーン、仮眠室も。同じビル群の別棟地下2階にも入居者専用サウナがあります"
    ],
    body: [
      {
        type: "p",
        text: "先に結論を書きます。この記事のREBOOT!には、一般の人は入れません。福岡・天神駅に直結する地上24階建てのオフィスビル「天神住友生命FJビジネスセンター」の最上階にある、入居企業専用のサウナだからです。それでもSAUNACHELIN（サウナシュラン）2026は、この施設を「特別賞」として選びました。行けないサウナがなぜ受賞したのか。公式ページで確認できる範囲で、その理由と中身を記録しておきます。"
      },
      {
        type: "h2",
        text: "サウナシュラン2026特別賞――「入れないサウナ」が選ばれた理由"
      },
      {
        type: "p",
        text: "サウナシュラン公式の施設ページには、選出の理由がはっきり書かれています。一般には開かれておらず、入居テナントのみが利用できる施設であるため、通常のランキングではなく特別賞としての選出になった、という説明です。つまり「一般の人が行けるかどうか」ではなく、働く人の環境の中にサウナをどう組み込んだかという試みそのものが評価された、と読めます。"
      },
      {
        type: "p",
        text: "オフィスの共用スペースに本格的なサウナを置く事例は、まだ多くありません。予約すれば仕事の合間や終業後に使えるサウナが、自分の働くビルの最上階にある。サウナが「休日に出かける場所」から「平日の回復のインフラ」に変わる可能性を示した施設として、特別賞の記録には意味があると考えます。"
      },
      {
        type: "factbox",
        title: "REBOOT!の基本情報（公式発表）",
        rows: [
          {
            label: "所在地",
            value: "福岡市中央区天神2丁目8-35（天神住友生命FJビジネスセンター最上階）"
          },
          {
            label: "共用スペース",
            value: "「Reboot!」は2階から4階と24階に約1,000坪。サウナは最上階の24階"
          },
          {
            label: "利用できる人",
            value: "入居企業のみ。一般利用はできません"
          },
          {
            label: "利用方法",
            value: "予約制。曜日ごとに男女を入れ替え"
          },
          {
            label: "設備",
            value: "サウナ、水風呂、炭酸泉、外気浴スペース（スカイテラスに隣接）"
          },
          {
            label: "サ印帳の押印",
            value: "対象外（一般利用不可のため）"
          }
        ]
      },
      {
        type: "h2",
        text: "天神駅直結・地上24階のルーフトップサウナの中身"
      },
      {
        type: "p",
        text: "サウナがあるのは24階です。天神屈指の眺望が開けるスカイテラスに隣接し、サウナ・水風呂・炭酸泉・外気浴スペースを備えます。公式の紹介では、サウナ室から水風呂が見える配置で、外気浴エリアと炭酸泉は建物の形に沿って円弧を描いている、とされています。最上階の輪郭をそのまま生かした設計です。"
      },
      {
        type: "p",
        text: "共用スペース「Reboot!」自体は、2階から4階と24階に約1,000坪広がっています。サウナはその一番上に置かれています。なお、サウナ室の温度や水風呂の温度は、公式ページに数値の記載がありませんでした。この記事でも温度には触れません。"
      },
      {
        type: "table",
        caption: "「Reboot!」と関連施設の構成（公式発表）",
        head: [
          "場所",
          "内容"
        ],
        rows: [
          [
            "24階",
            "サウナ、水風呂、炭酸泉、外気浴スペース。スカイテラスに隣接し、眺望が開ける"
          ],
          [
            "4階",
            "コンディショニングスペース、トレーニングゾーン、仮眠室"
          ],
          [
            "天神ビジネスセンターⅡ 地下2階",
            "男女別のサウナと水風呂、炭酸泉（こちらも入居テナント専用）"
          ]
        ]
      },
      {
        type: "h2",
        text: "予約制・曜日で男女入れ替え――働く人のための「回復のインフラ」"
      },
      {
        type: "p",
        text: "利用は予約制で、ひとつのサウナを曜日ごとに男女で入れ替える運用です。入居企業の働く人が、平日の生活リズムの中で使うことを前提にした仕組みと言えます。4階にはコンディショニングスペースやトレーニングゾーン、仮眠室があり、「再起動（リブート）」のための機能が同じビルの中に集められています。"
      },
      {
        type: "p",
        text: "同じ取り組みは、同じビル群の天神ビジネスセンターⅡの地下2階にも広がっています。こちらは男女別のサウナと水風呂、炭酸泉を備え、内気浴のモチーフは「深海」と「森」だそうです。ただし、こちらも入居テナント専用で、一般の人は利用できません。"
      },
      {
        type: "h2",
        text: "注意点：一般利用はできません"
      },
      {
        type: "p",
        text: "繰り返しになりますが、REBOOT!は一般の人が料金を払って入れる施設ではありません。サ印帳でも押印対象外として扱っており、現地へ行ってもサウナを利用することはできません。この記事は、SAUNACHELIN 2026の特別賞という記録を残すためのものです。"
      },
      {
        type: "p",
        text: "福岡で実際に訪ねられるサウナシュラン受賞施設を探す場合は、サ印帳の検索で「サウナシュラン2026」と入力すると、一般利用できる受賞施設を確認できます。REBOOT!の眺望や設計が気になる人は、公式ページの写真で雰囲気を楽しんでください。"
      }
    ],
    caution: "REBOOT!はオフィスビルの入居企業専用施設です。一般の人は利用できず、サ印帳の押印対象でもありません。訪問してもサウナには入れません。",
    action: "「サウナシュラン2026」の一般利用できる受賞施設は、サ印帳の検索でまとめて確認できます。福岡・天神エリアの次の一湯はそちらから選んでください。",
    sources: [
      {
        label: "サウナシュラン公式 施設ページ「REBOOT!」（2026年11月12日確認）",
        url: "https://saunachelin.com/sauna/2026-sp-reboot/"
      },
      {
        label: "天神住友生命FJビジネスセンター公式「REBOOT!」（2026年11月12日確認）",
        url: "https://tenjinsfbc.jp/reboot/top-floor.php"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "REBOOT!のタイトルカード",
    statusNote: "REBOOT!はオフィスビルの入居企業専用施設で、一般の人は利用できません。サ印帳の押印対象外のため、この記事はSAUNACHELIN 2026特別賞の記録として掲載しています。"
  },
  {
    slug: "sauna-tokyo-spotlight",
    searchTitle: "サウナ東京（赤坂）の料金とサウナシュラン｜平日1時間1,900円から、3年連続で第2位",
    status: "published",
    category: "award",
    title: "サウナシュランで3年連続2位。赤坂「サウナ東京」の5つのサウナ室と、設定8℃の水風呂「凍」",
    lead: "SAUNACHELIN 2023・2024・2025と3年連続で第2位に選ばれた、東京・赤坂の男性専用施設「サウナ東京」。5つのサウナ室と、設定温度8℃の水風呂「凍」をはじめ温度の異なる3つの水風呂を、公式情報で読み解きます。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "東京都",
    facilityIds: [
      "si-tokyo-67270"
    ],
    points: [
      "SAUNACHELIN 2023・2024・2025と3年連続で第2位",
      "サウナは5室。水風呂は設定8℃の「凍」、15度前後の「冷」、22度設定の「涼」の3種",
      "平日の料金は1時間1,900円から。24時間営業で、休憩エリアは60人以上が座れます",
      "赤坂駅1番出口から徒歩1分。予約は受け付けておらず、男性専用です"
    ],
    body: [
      {
        type: "p",
        text: "サウナシュランの常連という言葉が、これほど似合う施設も多くありません。サウナ東京は2023年、2024年、2025年と3年連続で第2位に選ばれました。東京・赤坂の駅近という立地に、5つのサウナ室と3つの水風呂を詰め込んだ男性専用施設です。公式ページに載る情報をもとに、その中身を整理します。"
      },
      {
        type: "h2",
        text: "3年連続2位――サウナシュランが選び続ける赤坂の実力派"
      },
      {
        type: "p",
        text: "サウナ東京は東京都港区赤坂3-13-4にあり、千代田線・赤坂駅の1番出口から徒歩1分。赤坂見附駅から徒歩5分、溜池山王駅からも徒歩7分と、都心の仕事帰りに寄りやすい立地です。24時間営業で、予約は受け付けていません。思い立ったときにそのまま入れる気軽さも、都心の施設らしいところです。"
      },
      {
        type: "p",
        text: "受賞歴は2023年・2024年・2025年の第2位が3年連続。サウナシュランの評価では水風呂や外気浴、ホスピタリティ、革新性などが見られますが、顔ぶれの変わりやすいランキングで3年続けて2位を守るのは、設備と運営の両方が安定している証しと言えます。"
      },
      {
        type: "factbox",
        title: "サウナ東京の基本情報（公式情報）",
        rows: [
          {
            label: "所在地",
            value: "東京都港区赤坂3-13-4"
          },
          {
            label: "最寄り駅",
            value: "赤坂駅1番出口から徒歩1分、赤坂見附駅から徒歩5分、溜池山王駅から徒歩7分"
          },
          {
            label: "営業時間",
            value: "24時間営業（清掃のため7時45分〜9時は浴室・サウナエリア利用不可）"
          },
          {
            label: "利用条件",
            value: "男性専用。予約は受け付けていません"
          }
        ]
      },
      {
        type: "h2",
        text: "5つのサウナ室を公式情報で読み解く"
      },
      {
        type: "p",
        text: "サウナは性格の違う5室。最大の「蒸喜乱舞」は40人以上が着座できる都内最大級のサウナ室（公式表現）で、サウンド・照明・オートロウリュをDMXで自動制御し、アウフグースショーも開かれます。二酸化炭素濃度を自動で検知する換気システムも採用されています。5室の顔ぶれは次の表のとおりです。"
      },
      {
        type: "table",
        caption: "サウナ東京の5つのサウナ室（公式情報）",
        head: [
          "サウナ室",
          "特徴"
        ],
        rows: [
          [
            "蒸喜乱舞",
            "最大40人以上が着座できる都内最大級の室。サウンド・照明・オートロウリュを自動制御し、アウフグースショーも開催"
          ],
          [
            "手酌蒸気",
            "フィンランド・ラップランド産のケロ材を使い、セルフロウリュができる"
          ],
          [
            "瞑想",
            "ストーブ格納式のボナサウナ。やや低温だが高湿で、体感温度は高い"
          ],
          [
            "昭和遠赤",
            "遠赤外線ストーブのカラカラ系高温サウナ。館内で唯一テレビがある"
          ],
          [
            "戸棚蒸風呂",
            "江戸時代の戸棚風呂を現代風にアレンジしたスチームサウナ"
          ]
        ]
      },
      {
        type: "p",
        text: "セルフロウリュで静かに蒸される「手酌蒸気」、湿度で体感温度を上げる「瞑想」、昔ながらのカラカラ高温の「昭和遠赤」と、同じ施設の中で蒸され方の違いを比べられるのがサウナ東京の面白さです。なお、各サウナ室の設定温度は公式ページに数値の明記がなかったため、この記事では温度の断定を避けています。"
      },
      {
        type: "h2",
        text: "水風呂は8℃・15℃・22℃の3温度帯"
      },
      {
        type: "p",
        text: "水風呂は温度の異なる3種が並びます。いちばん冷たい「凍」は設定温度8度のシングル（1桁台）で、「冷」は15度前後で土佐備長炭入り、「涼」は22度設定でバイブラ付き。強い冷却から、長く浸かれる温度まで、その日の体調と気分で選べます。"
      },
      {
        type: "factbox",
        title: "水風呂3種の温度帯（公式情報）",
        rows: [
          {
            label: "凍",
            value: "設定温度8℃"
          },
          {
            label: "冷",
            value: "15℃前後（土佐備長炭入り）"
          },
          {
            label: "涼",
            value: "22℃設定（バイブラ付き）"
          },
          {
            label: "休憩エリア",
            value: "60人以上が座れるスペース。2階のサウナエリアは完全黙浴"
          }
        ]
      },
      {
        type: "h2",
        text: "料金と使い方――平日1時間1,900円から、24時間営業の注意点"
      },
      {
        type: "p",
        text: "料金は滞在時間制で、平日は1時間1,900円、2時間2,600円、4時間3,300円、8時間4,000円、12時間4,700円。土日は各料金に500円が加わります。深夜1時から5時は特別深夜料金980円（1時間利用は対象外）もあり、終電後の利用にも向いています。回数券（1時間券10枚16,000円など）を使うと、土日祝料金が発生しない仕組みです。"
      },
      {
        type: "list",
        items: [
          "営業は24時間。ただし清掃のため7時45分〜9時は浴室・サウナエリアを利用できません",
          "食事処「サ飯東京」は11時00分〜23時30分（ラストオーダー22時50分）",
          "タトゥーがある人は、指定のタトゥーシール（500円）を貼れば入浴できます",
          "公式トピックスによると、レディースデイを2026年12月7日（月）に開催予定です"
        ]
      },
      {
        type: "p",
        text: "男性専用施設ですが、レディースデイの予定が公式に出ている点は押さえておきたいところです。日程の詳細は公式トピックスで確認してください。"
      }
    ],
    caution: "男性専用施設で、予約は受け付けていません。清掃時間（7時45分〜9時）は浴室・サウナエリアを利用できないため、早朝利用の際は注意してください。",
    action: "赤坂駅から徒歩1分。まずは平日1時間コース（1,900円）で、5室のサウナと設定8℃の水風呂「凍」を試すのがおすすめです。",
    sources: [
      {
        label: "サウナシュラン公式 受賞施設一覧（2026年11月12日確認）",
        url: "https://saunachelin.com/sauna/"
      },
      {
        label: "サウナ東京 公式サイト（2026年11月12日確認）",
        url: "https://sauna-tokyo.jp/"
      },
      {
        label: "サウナ東京 公式 営業案内・アクセス（2026年11月12日確認）",
        url: "https://sauna-tokyo.jp/access"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "サウナ東京のタイトルカード"
  },
  {
    slug: "karumaru-ikebukuro-spotlight",
    searchTitle: "かるまる池袋の料金｜一般3,480円、会員2,980円、サウナシュラン2020年2位",
    status: "published",
    category: "award",
    title: "サウナシュラン2020年2位・2021年3位。池袋「かるまる」の4種のサウナと、1桁水温まで選べる4種の水風呂",
    lead: "SAUNACHELIN 2020で第2位、2021で第3位に選ばれた「サウナ&ホテル かるまる池袋」。庵治石の岩サウナから薪サウナまで4種のサウナと、1桁水温から約33℃まで4種の水風呂を、公式情報で整理します。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "東京都",
    facilityIds: [
      "si-tokyo-6656"
    ],
    points: [
      "SAUNACHELIN 2020 第2位、2021 第3位とブーム初期に連続受賞",
      "サウナは岩・ケロ・蒸・薪の4種。水風呂は1桁温度の「サンダートルネード」から約33℃の「昇天」まで4種",
      "通常料金は一般3,480円、会員2,980円（タオル・館内着のレンタル込み）。60分コースは1,980円",
      "池袋駅西口C6出口から徒歩30秒。営業は11時〜翌10時で、宿泊もできます"
    ],
    body: [
      {
        type: "p",
        text: "サウナブームが本格化した頃のサウナシュランで、かるまる池袋は2020年に第2位、2021年に第3位と連続して上位に入りました。池袋駅西口から歩いてすぐの男性専用施設で、サウナと水風呂の「種類の多さ」ではいまも都内有数をうたえる顔ぶれです。公式サイトの情報をもとに中身を見ていきます。"
      },
      {
        type: "h2",
        text: "サウナシュラン2020年2位・2021年3位――ブーム初期の顔"
      },
      {
        type: "p",
        text: "かるまる池袋は、池袋駅西口のC6出口から徒歩30秒という立地にあります。駅近の大型店として、サウナ4種・水風呂4種・お風呂5種を1つの施設に集めた構成が特徴で、宿泊もできる「サウナ&ホテル」として営業しています。2020年の第2位、2021年の第3位という受賞歴は、サウナシュランが始まって間もない時期のもので、当時から「種類で魅せる施設」として評価されていたことが分かります。"
      },
      {
        type: "h2",
        text: "4種のサウナ：庵治石の岩、ケロ、薬草蒸、そして薪"
      },
      {
        type: "p",
        text: "サウナは素材と熱の出し方が異なる4種。岩サウナには日本三大花崗岩の一つ「庵治石」を使い、ケロサウナは希少なケロ材とフィンランド式ロウリュ、蒸サウナは伊吹山の薬草をブレンドして煮立てた薬草蒸が特徴です。そして薪サウナは、公式が「大都市圏でも唯一の本場フィンランドの伝統的な薪ストーブサウナ」と紹介する看板設備です。"
      },
      {
        type: "table",
        caption: "かるまる池袋の4種のサウナ（公式情報）",
        head: [
          "サウナ",
          "特徴"
        ],
        rows: [
          [
            "岩サウナ",
            "日本三大花崗岩の一つ「庵治石」を使用"
          ],
          [
            "ケロサウナ",
            "希少なケロ材とフィンランド式ロウリュ"
          ],
          [
            "蒸サウナ",
            "伊吹山の薬草をブレンドして煮立てた薬草蒸"
          ],
          [
            "薪サウナ",
            "本場フィンランドの伝統的な薪ストーブサウナ（公式は大都市圏で唯一と紹介）"
          ]
        ]
      },
      {
        type: "h2",
        text: "水風呂は1桁から33℃まで4つ――温冷の振れ幅が売り"
      },
      {
        type: "p",
        text: "水風呂も4種あり、水温の幅が大きいのがかるまるの個性です。いちばん冷たい「サンダートルネード」は1桁温度（約10℃未満）でジェット水流付き。「アクリルアヴァント」は約14℃で、アクリル製の浴槽は氷湖の穴のようです。「やすらぎ」は約25℃のバイブラ付きで、「昇天」は約33℃と、休憩代わりに使えるクールダウン用まで用意されています。"
      },
      {
        type: "table",
        caption: "かるまる池袋の4種の水風呂（公式情報）",
        head: [
          "水風呂",
          "水温の目安"
        ],
        rows: [
          [
            "サンダートルネード",
            "1桁温度（約10℃未満）。ジェット水流あり"
          ],
          [
            "アクリルアヴァント",
            "約14℃。アクリル製で氷湖の穴のような浴槽"
          ],
          [
            "やすらぎ",
            "約25℃。バイブラ付き"
          ],
          [
            "昇天",
            "約33℃。休憩代わりに使えるクールダウン用"
          ]
        ]
      },
      {
        type: "p",
        text: "4種の水風呂は、冷たい順に巡っても、その日の疲れ具合で温度を選んでも使えます。選択肢の多さそのものが、かるまるの設計思想です。"
      },
      {
        type: "p",
        text: "お風呂も5種あります。高濃度炭酸泉、電気風呂、北木石を使った岩風呂（不感温度帯）、青森ヒバのマス風呂、露天ジャグジーと、サウナの合間に湯船を変える楽しみも残されています。"
      },
      {
        type: "factbox",
        title: "かるまる池袋の基本情報（公式情報）",
        rows: [
          {
            label: "最寄り",
            value: "池袋駅西口C6出口から徒歩30秒"
          },
          {
            label: "営業時間",
            value: "11時〜翌10時（浴場の利用は翌9時まで）"
          },
          {
            label: "通常料金",
            value: "一般3,480円・会員2,980円（タオル・館内着のレンタル込み）"
          },
          {
            label: "宿泊",
            value: "カプセル「VIP」5,480円〜、ホテル「コンパクトシングル」9,980円〜（入館料込み）"
          },
          {
            label: "利用条件",
            value: "男性専用。18歳未満と女性は通常利用不可"
          }
        ]
      },
      {
        type: "h2",
        text: "料金・営業時間――通常3,480円、宿泊は5,480円から"
      },
      {
        type: "p",
        text: "料金（税込）には、フェイスタオル・バスタオル・館内着のレンタルが含まれます。通常料金は一般3,480円、会員2,980円（会員は年会費1,980円）です。短時間なら60分コース1,980円、120分コースは一般2,880円・会員2,380円。早朝コース（4時〜10時）は平日1,980円・休日2,480円です。深夜（0時〜4時）は+1,980円、金曜・休前日は+480円、休日は+980円の割増があります。"
      },
      {
        type: "p",
        text: "会員になると通常料金は2,980円と一般より500円安く、120分コースも2,380円（一般2,880円）になります。年会費は1,980円なので、通常コースで4回ほど使えば元が取れる計算です。池袋を拠点にする人には会員登録が向いています。"
      },
      {
        type: "p",
        text: "営業時間は11時〜翌10時で、浴場の利用は翌9時まで。宿泊もでき、カプセルタイプ「VIP」は5,480円から、ホテルタイプ「コンパクトシングル」は9,980円から（いずれも入館料込み）となっています。終電を逃した夜の受け皿にもなる施設です。"
      }
    ],
    caution: "男性専用施設で、18歳未満と女性は通常利用できません。深夜・休日は割増料金がかかるため、料金は時間帯と曜日で変わります。",
    action: "まずは60分コース（1,980円）で、薪サウナと1桁水温のサンダートルネードを試すのがおすすめです。気に入ったら通常コースで4種すべてを巡ってみてください。",
    sources: [
      {
        label: "サウナシュラン公式 受賞施設一覧（2026年11月12日確認）",
        url: "https://saunachelin.com/sauna/"
      },
      {
        label: "サウナ&ホテル かるまる池袋 公式サイト（2026年11月12日確認）",
        url: "https://karumaru.jp/ikebukuro/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "サウナ&ホテル かるまる池袋のタイトルカード"
  },
  {
    slug: "skyspa-yokohama-spotlight",
    searchTitle: "スカイスパYOKOHAMAの料金｜平日2,600円・土日祝3,300円（5時間）、サウナシュラン3年連続",
    status: "published",
    category: "award",
    title: "横浜駅直結・地上14階、サウナシュラン3年連続受賞。スカイスパYOKOHAMAの90℃メインサウナと65℃のサウナシアター",
    lead: "SAUNACHELINで2018年7位、2019年6位、2020年5位と3年連続で順位を上げて受賞したスカイスパYOKOHAMA。横浜駅直結・地上14階の施設で、約90℃のメインサウナと、男女共用・約65℃のサウナシアターを公式情報で紹介します。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "神奈川県",
    facilityIds: [
      "st-kanagawa-4"
    ],
    points: [
      "SAUNACHELIN 2018年7位→2019年6位→2020年5位と、3年連続で順位を上げながら受賞",
      "男性メインサウナは約90℃で約20分に一度のオートロウリュ。水風呂は約15℃をキープ",
      "男女共用の「SAUNA THEATER」は約65℃。ヨガや瞑想の無料プログラムを連日開催",
      "料金は平日2,600円・土日祝3,300円（いずれも5時間、タオル・館内着込み）。24時間営業で宿泊は最大28時間滞在可能"
    ],
    body: [
      {
        type: "p",
        text: "サウナシュランの歴史を振り返ると、スカイスパYOKOHAMAは珍しい記録を持っています。2018年に第7位、2019年に第6位、2020年に第5位と、3年連続で順位を上げながら受賞した施設です。横浜駅直結のビル14階という立地に、サウナと仕事と滞在を組み合わせた複合型のスパとして、公式情報をもとに紹介します。"
      },
      {
        type: "h2",
        text: "7位→6位→5位――サウナシュラン3年連続で順位を上げた施設"
      },
      {
        type: "p",
        text: "施設は横浜駅東口から地下街直結のスカイビル14階（横浜市西区高島2-19-12）。24時間営業で、浴室清掃は8時30分〜10時30分です。駅から雨に濡れずにたどり着ける高層階のスパで、男性・女性それぞれの専用エリアと、男女共用エリアを備えます。"
      },
      {
        type: "p",
        text: "サウナシュランは2018年に始まったアワードです。スカイスパYOKOHAMAはその初年度から3年連続で名を連ね、しかも毎年順位を上げました。サウナシアターやコワーキングといった新しい試みを重ねてきたことが、評価され続けた理由と見ることができます。"
      },
      {
        type: "h2",
        text: "男性は90℃のメインサウナとIKIのロウリュサウナ"
      },
      {
        type: "p",
        text: "男性のメインサウナは、壁面にケロ材を使い、室温を90℃前後に均一に保つのが特徴です。約20分に一度のオートロウリュがあり、スタッフによるアウフグースも行われます。岩塩も設置されています。もう一つのロウリュサウナは、フィンランドIKI社のストーブ「MONOLITH」と橄欖岩を使い、ひのき材の室内でセルフロウリュができます（利用は10時30分〜翌8時30分、1時〜5時はメンテナンスで利用不可）。水風呂は約15℃をキープし、給水口には備長炭が置かれています。"
      },
      {
        type: "table",
        caption: "スカイスパYOKOHAMAの主なサウナ（公式情報）",
        head: [
          "サウナ",
          "内容"
        ],
        rows: [
          [
            "男性メインサウナ",
            "ケロ材の壁面で約90℃を均一に保持。約20分に一度のオートロウリュとアウフグース、岩塩も設置"
          ],
          [
            "男性ロウリュサウナ",
            "IKI社「MONOLITH」と橄欖岩。ひのき材の室内でセルフロウリュ可（1時〜5時はメンテナンス）"
          ],
          [
            "女性ドライサウナ",
            "フィンランド式で80〜85℃・湿度25%。ストーブ2台の「Twin tower」仕様"
          ],
          [
            "SAUNA THEATER",
            "男女共用・約65℃の中温サウナ。国内最大級の広さ（公式表現）で無料プログラムも開催"
          ]
        ]
      },
      {
        type: "h2",
        text: "男女共用65℃のサウナシアターと、女性専用エリアの充実"
      },
      {
        type: "p",
        text: "男女共用の「SAUNA THEATER」は約65℃の中温サウナで、国内最大級の広さ（公式表現）です。自動ロウリュのほか、ヨガや瞑想などの無料プログラムを連日開催しており、サウナ室が「観る・体験する場所」になっているのが特徴です。女性エリアには、80〜85℃・湿度25%のフィンランド式ドライサウナと、給水口にアメジストを置いた約17℃の水風呂、スチームサウナ「テルマーレ」があります。"
      },
      {
        type: "p",
        text: "浴室には、高濃度炭酸カルシウム温泉（北海道・二股温泉由来の人工温泉システム）も用意されています。さらに、サウナと仕事の両立を掲げるコワーキングサウナ「KOOWORK」を併設。温浴だけではない「滞在の設計」が、この施設の受賞歴を支えてきた要素と言えそうです。"
      },
      {
        type: "p",
        text: "コワーキングサウナ「KOOWORK」は、その名のとおりサウナと仕事を組み合わせるための設備です。仕事の合間にサウナで整えて、また仕事に戻る。24時間営業と組み合わせれば、締め切り仕事や出張の拠点としても組み立てられる滞在ができます。"
      },
      {
        type: "factbox",
        title: "スカイスパYOKOHAMAの基本情報（公式情報）",
        rows: [
          {
            label: "所在地",
            value: "横浜市西区高島2-19-12 スカイビル14階"
          },
          {
            label: "アクセス",
            value: "横浜駅東口から地下街直結"
          },
          {
            label: "営業時間",
            value: "24時間営業（浴室清掃は8時30分〜10時30分）"
          },
          {
            label: "料金",
            value: "平日2,600円・土日祝3,300円（5時間、タオル・アメニティ・館内着込み）"
          },
          {
            label: "宿泊",
            value: "最大28時間の滞在が可能（男性カプセルルーム、女性レディースプレミアムルーム）"
          },
          {
            label: "利用条件",
            value: "中学生未満は利用不可"
          }
        ]
      },
      {
        type: "h2",
        text: "料金と滞在術――5時間2,600円から、宿泊は最大28時間"
      },
      {
        type: "p",
        text: "料金は平日2,600円、土日祝3,300円で、いずれも5時間までの料金にタオル・アメニティ・館内着が含まれます（1時間プランを除く）。中学生未満は利用できません。宿泊プランでは最大28時間の滞在が可能で、男性はカプセルルーム、女性はレディースプレミアムルームが用意されています。横浜での仕事や観劇の前後に、長めの滞在を組み立てるのが向いている施設です。"
      }
    ],
    caution: "中学生未満は利用できません。浴室清掃（8時30分〜10時30分）と、男性ロウリュサウナのメンテナンス時間（1時〜5時）は各設備を利用できないため、早朝・深夜の利用では注意してください。",
    action: "横浜駅直結で天気を問わない立地です。まずは平日5時間（2,600円）で、90℃のメインサウナと65℃のサウナシアターの対比を試してみてください。",
    sources: [
      {
        label: "サウナシュラン公式 受賞施設一覧（2026年11月12日確認）",
        url: "https://saunachelin.com/sauna/"
      },
      {
        label: "スカイスパYOKOHAMA 公式サイト（2026年11月12日確認）",
        url: "https://www.skyspa.co.jp/"
      },
      {
        label: "スカイスパYOKOHAMA 公式 スパ・サウナ案内（2026年11月12日確認）",
        url: "https://www.skyspa.co.jp/spa_infomens/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "スカイスパYOKOHAMAのタイトルカード"
  },
  {
    slug: "atsugi-kenko-center-closure",
    searchTitle: "東名厚木健康センターの閉店｜2025年8月31日に営業終了、28年間の営業（神奈川・厚木）",
    status: "published",
    category: "closure",
    title: "28年間ありがとう――湯乃泉 東名厚木健康センターが2025年8月31日に閉店。老朽化と、最後の日の営業記録",
    lead: "神奈川県厚木市の温浴施設「湯乃泉 東名厚木健康センター」が、2025年8月31日をもって閉店しました。1997年の開業から28年間。閉店の理由と最終日の営業の記録を、施設の公式発表で確認できる範囲でまとめます。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "神奈川県",
    facilityIds: [
      "st-kanagawa-63"
    ],
    points: [
      "2025年8月31日（日）をもって閉店。1997年の開業以来、28年間の営業でした",
      "閉店の理由は設備の老朽化（公式発表）",
      "最終日は最終入店20時30分、入浴は23時まで、閉館は24時でした",
      "クラウドファンディング「28年間ありがとう」を実施。資金の一部は姉妹店・草加健康センターへの機材移送費に充てられました"
    ],
    body: [
      {
        type: "p",
        text: "湯乃泉 東名厚木健康センターは、神奈川県厚木市岡田3-17-10にあった温浴施設です。施設の公式サイトに2025年9月1日付で「閉店のご挨拶」が公開され、8月31日をもって閉店したことが発表されました。この記事では、公式発表で確認できる範囲で、閉店までの経緯と最終日の記録を残します。"
      },
      {
        type: "h2",
        text: "2025年8月31日、28年間の営業に幕"
      },
      {
        type: "p",
        text: "公式の挨拶によると、東名厚木健康センターは1997年に開業し、2025年8月31日（日）までの28年間営業してきました。閉店後の問い合わせ窓口は2025年9月30日まで設けられていました。なお、当初の閉店発表がいつだったかは、公式お知らせのアーカイブでは直接確認できていません。この記事では、確認できた発表だけをもとに書きます。"
      },
      {
        type: "factbox",
        title: "東名厚木健康センターの閉店情報（公式発表）",
        rows: [
          {
            label: "開業",
            value: "1997年"
          },
          {
            label: "閉店",
            value: "2025年8月31日（日）"
          },
          {
            label: "閉店の理由",
            value: "設備の老朽化"
          },
          {
            label: "所在地",
            value: "神奈川県厚木市岡田3-17-10"
          },
          {
            label: "閉店後の問い合わせ窓口",
            value: "2025年9月30日まで"
          }
        ]
      },
      {
        type: "p",
        text: "28年という歳月は、この施設が地域の日常に根ざしていたことの表れでもあります。大型の健康センター型温浴施設にとって、設備の更新は大きな節目になります。東名厚木健康センターは、老朽化という理由とともに、その節目を閉店という形で迎えました。"
      },
      {
        type: "h2",
        text: "閉店の理由は設備の老朽化――公式発表の経緯"
      },
      {
        type: "p",
        text: "閉店の理由として公式が挙げているのは、設備の老朽化です。閉店に際しては、クラウドファンディング「28年間ありがとう」プロジェクトが実施されました。募集期間は2025年8月23日から9月29日までで、集まった資金は、思い出を共有するグッズの製作費と、姉妹店「草加健康センター」への機材などの移送費に充てられた、と公式が案内しています。施設は閉じても、設備と記憶を次の場所へ引き継ぐ形を選んだわけです。"
      },
      {
        type: "h2",
        text: "最終日の記録：入浴23時まで、閉館は24時"
      },
      {
        type: "p",
        text: "閉店日の営業については、公式が2025年8月26日に詳しい案内を出しています。最終日（8月31日）の最終入店は20時30分の時点で並んでいる客まで、入浴は23時まで、閉館は24時。食事処「大広間」はラストオーダー22時30分、閉店23時でした。最後の日に駆け込んだ人が無理なく帰れるよう、段階的に締めていく運営だったことが案内から読み取れます。"
      },
      {
        type: "p",
        text: "最終入店が「20時30分時点で並んでいる客まで」とされたのは、最後の日に駆け込んだ人を無理に断らないための配慮です。入浴の終了、食事処の閉店、閉館と時刻を少しずつずらした案内からも、閉店の日まで通常の営業の姿勢を保とうとしたことが伝わってきます。"
      },
      {
        type: "table",
        caption: "閉店日（2025年8月31日）の営業時間（公式発表）",
        head: [
          "項目",
          "時刻"
        ],
        rows: [
          [
            "最終入店",
            "20時30分時点で並んでいる客まで"
          ],
          [
            "入浴",
            "23時まで"
          ],
          [
            "食事処「大広間」",
            "ラストオーダー22時30分、閉店23時"
          ],
          [
            "閉館",
            "24時"
          ]
        ]
      },
      {
        type: "h2",
        text: "思い出は姉妹店へ――草加健康センターは営業継続"
      },
      {
        type: "p",
        text: "湯乃泉グループの姉妹店である草加健康センターなどは、営業を継続しています。厚木で使われていた機材の一部は、クラウドファンディングの資金で草加へ移送されました。東名厚木健康センターを愛用していた人は、同じ湯乃泉グループの施設で、その続きに触れられるかもしれません。営業時間や料金は各施設の公式サイトで確認してください。"
      },
      {
        type: "p",
        text: "健康センター型の温浴施設は、入浴に食事や休憩を組み合わせて一日を過ごす、地域のレジャーの受け皿として親しまれてきました。東名厚木健康センターも、その一軒として28年間営業してきました。厚木の店舗は閉じましたが、湯乃泉グループの営業は続いています。"
      }
    ],
    caution: "東名厚木健康センターはすでに閉店しています。訪問はできません。閉店後の問い合わせ窓口も2025年9月30日で終了しています。",
    action: "湯乃泉グループの姉妹店「草加健康センター」は営業を継続しています。厚木の思い出を引き継ぐ一湯として、公式サイトで営業案内を確認してみてください。",
    sources: [
      {
        label: "湯乃泉 公式「閉店のご挨拶」（2026年11月12日確認）",
        url: "https://yunoizumi.com/atsugi/blog_atsugi/3303/"
      },
      {
        label: "湯乃泉 公式 クラウドファンディング案内（2026年11月12日確認）",
        url: "https://yunoizumi.com/atsugi/blog_atsugi/news20250825/"
      },
      {
        label: "湯乃泉 公式「閉店日の営業について」（2026年11月12日確認）",
        url: "https://yunoizumi.com/atsugi/blog_atsugi/news20250826/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "東名厚木健康センターのタイトルカード",
    statusNote: "短報：閉店の記録として、公式発表で確認できる範囲をまとめました。"
  },
  {
    slug: "koshinoyu-tsuruga-closure",
    searchTitle: "越のゆ敦賀店の閉店と回数券の返金｜越前若狭御湯印めぐりは2026年3月31日まで",
    status: "published",
    category: "closure",
    title: "越のゆ敦賀店が閉店。回数券の返金手続きと「越前若狭御湯印めぐり」の扱いを公式発表で確認",
    lead: "福井県敦賀市の温浴施設「越のゆ敦賀店」が閉店しました。2026年2月時点で閉店していることが、運営の公式案内から確認できます。未使用の回数券の返金手続きと、グループのスタンプラリーの扱いを公式発表で整理します。",
    publishedAt: "2026-11-12",
    updatedAt: "2026-11-12",
    prefecture: "福井県",
    facilityIds: [
      "st-fukui-573"
    ],
    points: [
      "2026年2月時点で閉店していることが、運営（イワシタ商事）の公式案内から確認できます",
      "未使用の回数券は返金対応あり。対象は有効期限が2026年2月〜12月のものと、有効期限の記載がないもの",
      "「越前若狭御湯印めぐり」は2026年2月1日〜3月31日、敦賀店を除く9施設で満願達成として扱われます",
      "敦賀店の「御湯印札」は越のゆ鯖江店で受け取れます（2026年2月13日時点で配布中、無くなり次第終了）"
    ],
    body: [
      {
        type: "p",
        text: "越のゆ敦賀店は、福井県敦賀市木崎13号松ノ角10にあった温浴施設です。運営のイワシタ商事（越のゆグループ）の公式サイトに「越のゆ敦賀店 閉店のお知らせ」が掲載されています。正確な閉店日は公式のテキスト情報では確認できていませんが、グループのスタンプラリーに関する公式案内から、2026年2月時点で閉店していることが確認できます。この記事では、公式発表で確認できる範囲を記録します。"
      },
      {
        type: "h2",
        text: "越のゆ敦賀店の閉店と、公式お知らせの内容"
      },
      {
        type: "p",
        text: "公式サイトに掲載された閉店のお知らせは2025年12月に公開されたもので、未使用の回数券への返金対応などが案内されました。閉店の理由は、公式お知らせのテキスト部分には明記されていません。また、正確な閉店日についても、ここでは断定を避けます。分かっているのは、後述するスタンプラリーの案内（2026年2月1日開始）で敦賀店が対象から外れていること、つまり2026年2月時点で閉店しているということです。"
      },
      {
        type: "p",
        text: "なお、この閉店のお知らせは画像形式で掲載されており、細かな文面まではテキストで読み取れませんでした。この記事では、公式サイトの案内やスタンプラリーの告知など、テキストで確認できた情報をつなぎ合わせて整理しています。確認できていないことは、その旨を明記します。"
      },
      {
        type: "h2",
        text: "回数券を持っている人へ――返金の対象と郵送手続き"
      },
      {
        type: "p",
        text: "閉店にともない、未使用の回数券には返金対応があります。対象になるのは、敦賀店で発行された回数券のうち、有効期限が2026年2月から12月のものと、有効期限の記載がないものです。返金は1人1回限りで、有効期限切れのものは対象外とされています。"
      },
      {
        type: "p",
        text: "返金の対象が「有効期限が2026年2月〜12月のもの」と区切られている点には注意が必要です。期限の記載がない回数券も対象に含まれますが、期限切れは対象外です。手元に敦賀店の回数券がある人は、まず券面の有効期限を確認し、返金申込書と一緒に郵送する準備をしてください。"
      },
      {
        type: "factbox",
        title: "回数券の返金手続き（公式発表）",
        rows: [
          {
            label: "対象",
            value: "敦賀店発行の未使用回数券（有効期限が2026年2月〜12月のもの、または有効期限の記載がないもの）"
          },
          {
            label: "送るもの",
            value: "返金申込書と回数券"
          },
          {
            label: "送付先",
            value: "イワシタ商事(株)お客様相談窓口（福井県福井市円成寺町1-6）へ郵送"
          },
          {
            label: "条件",
            value: "返金は1人1回限り。有効期限切れは対象外"
          }
        ]
      },
      {
        type: "h2",
        text: "「越前若狭御湯印めぐり」は9施設で満願扱いに"
      },
      {
        type: "p",
        text: "越のゆグループのスタンプラリー「越前若狭御湯印めぐり」については、公式が扱いを案内しています。2026年2月1日から3月31日の期間は、敦賀店を除く9施設で満願達成として扱われます。敦賀店で受け取るはずだった「御湯印札」は、越のゆ鯖江店で受け取れます。2026年2月13日の時点で配布中と案内されていますが、無くなり次第終了のため、必要な人は早めに鯖江店で確認してください。"
      },
      {
        type: "p",
        text: "敦賀店が閉店したことで、参加者は敦賀店を訪ねることができなくなりました。9施設で満願扱いとするのは、その穴を埋めるための運営の配慮です。ただし、この扱いは2026年2月1日から3月31日までの期間に限られます。期間を過ぎた後の扱いは、公式の案内で確認してください。"
      },
      {
        type: "h2",
        text: "営業当時の越のゆ敦賀店の記録"
      },
      {
        type: "p",
        text: "営業当時の敦賀店は、早朝7時から深夜1時まで（最終受付0時30分）営業する施設でした。敦賀市木崎にあり、早朝から深夜まで開いている地域の温浴施設として使われてきたことが、営業時間の長さからも分かります。閉店によって、御湯印めぐりの対象は9施設になりましたが、企画自体は形を変えて続いています。"
      },
      {
        type: "p",
        text: "サ印帳の施設ページでも、越のゆ敦賀店は閉店した施設として表示しています。これから敦賀方面で温浴施設を探す場合は、グループの他施設など、営業中の施設の公式情報で最新の状況を確認してください。"
      }
    ],
    caution: "回数券の返金は1人1回限りで、有効期限切れは対象外です。御湯印札の配布は無くなり次第終了するため、受け取り前に鯖江店の案内を確認してください。",
    action: "敦賀店の回数券を持っている人は、返金申込書と回数券をイワシタ商事のお客様相談窓口へ郵送してください。「越前若狭御湯印めぐり」に参加中の人は、御湯印札を越のゆ鯖江店で受け取れます。",
    sources: [
      {
        label: "越のゆグループ 公式サイト「越のゆ敦賀店」（2026年11月12日確認）",
        url: "https://www.yu-iwashita.jp/tsuruga/"
      }
    ],
    sourcesCheckedAt: "2026-11-12",
    heroAlt: "越のゆ敦賀店のタイトルカード",
    statusNote: "短報：閉店の記録として、公式お知らせで確認できる範囲をまとめました。正確な閉店日は公式のテキスト情報では確認できていません。"
  },
  {
    slug: "joto5-sento-stamp-rally-2026",
    searchTitle: "城東五区銭湯スタンプラリー2026｜銭湯94軒、2026年12月1日〜2027年1月31日",
    status: "published",
    category: "event",
    title: "城東五区銭湯スタンプラリー2026｜94軒、巡りきれるか？ 下町5区の銭湯が総結集する巨大スタンプラリーが12月1日開幕",
    lead: "足立・墨田・江東・葛飾・江戸川の下町5区で、銭湯94軒が連携するスタンプラリー「城東五区銭湯スタンプラリー2026」が2026年12月1日に始まります。異なる3区を巡れば区限定の銭湯カード、5種コンプリートのスペシャルカードは先着100名。主催者の公式発表で仕組みを整理しました。",
    publishedAt: "2026-11-13",
    updatedAt: "2026-11-13",
    prefecture: "東京都",
    eventEndDate: "2027-01-31",
    facilityIds: [
      "si-tokyo-9134",
      "si-tokyo-1599",
      "si-78526",
      "si-1858",
      "si-1739"
    ],
    points: [
      "開催は2026年12月1日〜2027年1月31日。足立区23軒・墨田区14軒・江東区17軒・葛飾区18軒・江戸川区22軒の計94軒が参加",
      "異なる3区でスタンプ3個を集めると、区限定デザインの「銭湯カード」（全5種）を進呈。先着3,000名（各区600枚）",
      "合計6個でオリジナルバッグ（全3色・先着1,500名）。カード5種コンプリートの「スペシャルカード」は先着100名",
      "ハッシュタグ「#下町を沸かそう」のSNS投稿で、抽選26名に特大ブランケット（100×145cm）",
      "景品の交換施設は全25施設。スペシャルカードの交換は各区1施設のみ"
    ],
    body: [
      {
        type: "p",
        text: "公衆浴場業生活衛生同業組合 城東五区連合会は、2026年12月1日（火）から2027年1月31日（日）までの2か月間、足立区・墨田区・江東区・葛飾区・江戸川区の銭湯が連携する周遊イベント「城東五区銭湯スタンプラリー2026」を開催します。後援は5区そのもの。下町の日常を支えてきた銭湯94軒が、区境を越えて一つの企画に参加します。"
      },
      {
        type: "h2",
        text: "参加は94軒、区ごとの内訳"
      },
      {
        type: "p",
        text: "参加するのは、城東五区連合会に加盟する公衆浴場94軒です。区ごとの軒数は足立区が最多の23軒。参加銭湯でスタンプラリーの台紙を入手し、利用するごとにスタンプを集めていく仕組みです。"
      },
      {
        type: "table",
        caption: "参加銭湯の区別内訳（主催者発表）",
        head: [
          "区",
          "参加軒数"
        ],
        rows: [
          [
            "足立区",
            "23軒"
          ],
          [
            "墨田区",
            "14軒"
          ],
          [
            "江東区",
            "17軒"
          ],
          [
            "葛飾区",
            "18軒"
          ],
          [
            "江戸川区",
            "22軒"
          ],
          [
            "合計",
            "94軒"
          ]
        ]
      },
      {
        type: "p",
        text: "顔ぶれには、サウナで知られる墨田区の黄金湯や足立区の堀田湯、江東区の深川温泉 常盤湯、江戸川区のイーストランドなども含まれます。銭湯ごとに営業日・営業時間が異なるため、出かける前に各銭湯の案内を確認してください。"
      },
      {
        type: "h2",
        text: "3区でカード、6個でバッグ。景品は2段階"
      },
      {
        type: "p",
        text: "景品は、スタンプの集め方に応じた2段階制です。STEP 1は「異なる3区」の銭湯でスタンプを3個集めることが条件で、同じ区の銭湯を複数回利用しても3区達成のカウントには含まれません。達成すると、景品交換を行った銭湯がある区の限定デザイン「銭湯カード」がもらえます。カードのデザインは区ごとに異なり、全5種です。"
      },
      {
        type: "table",
        caption: "達成条件と景品（主催者発表）",
        head: [
          "達成条件",
          "景品",
          "数量"
        ],
        rows: [
          [
            "異なる3区でスタンプ3個",
            "限定デザイン銭湯カード（全5種）",
            "先着3,000名（各区600枚）"
          ],
          [
            "STEP 1達成後にさらに3回利用（合計6個）",
            "オリジナルバッグ（全3色）",
            "先着1,500名（各色500個）"
          ],
          [
            "STEP 1を5回達成し、カード5種をコンプリート",
            "スペシャルカード",
            "先着100名"
          ]
        ]
      },
      {
        type: "p",
        text: "STEP 2では、同じ区や同じ銭湯の再訪もスタンプの対象になります。まずは異なる3区を巡ってカードを手に入れ、その後は行きつけの銭湯を混ぜながら合計6個を目指す、という回り方ができそうです。"
      },
      {
        type: "h2",
        text: "スペシャルカードは先着100名、交換場所も限られます"
      },
      {
        type: "p",
        text: "5種類すべての銭湯カードを集めた人には、コンプリート限定の「スペシャルカード」が先着100名に進呈されます。景品の交換ができる施設は全25施設ですが、スペシャルカードの交換に対応するのは各区1施設、計5施設のみです。交換の際は、「STEP1 景品交換済み」のチェックが入った台紙5枚と、5種類すべての銭湯カードの持参が必要です。"
      },
      {
        type: "p",
        text: "いずれの景品も数量限定で、期間中でもなくなり次第終了します。カードは各区600枚、バッグは各色500個と上限が決まっているため、コンプリートを本気で狙うなら、開始直後の12月から動き出すのが安全です。"
      },
      {
        type: "h2",
        text: "SNS投稿でも景品、「#下町を沸かそう」"
      },
      {
        type: "p",
        text: "湯めぐりの思い出をSNSでシェアする投稿キャンペーンも同時開催されます。ハッシュタグ「#下町を沸かそう」を付けてXまたはInstagramに投稿すると、抽選で26名にオリジナル特大ブランケット（100×145cm）が当たります。当選者には2027年2月中旬までに公式アカウントからDMで連絡があり、賞品のお渡しは2027年2月下旬までが予定されています。"
      },
      {
        type: "p",
        text: "主催の城東五区連合会は、足立・墨田・江東・葛飾・江戸川の公衆浴場事業者が連携し、銭湯文化の継承と発展を目指す組織です。各銭湯の個性や魅力を発信し、区を越えた連携で新しい利用者との接点づくりに取り組んでおり、このスタンプラリーもその一環です。銭湯をきっかけに5区をまたいだ人の交流や街の回遊を促し、エリア全体を盛り上げる狙いが発表されています。"
      },
      {
        type: "factbox",
        title: "城東五区銭湯スタンプラリー2026の概要",
        rows: [
          {
            label: "開催期間",
            value: "2026年12月1日（火）〜2027年1月31日（日）"
          },
          {
            label: "参加施設",
            value: "城東五区連合会の加盟公衆浴場 94軒"
          },
          {
            label: "主催",
            value: "公衆浴場業生活衛生同業組合 城東五区連合会"
          },
          {
            label: "後援",
            value: "足立区・墨田区・江東区・葛飾区・江戸川区"
          },
          {
            label: "参加方法",
            value: "参加銭湯で台紙を入手し、利用ごとにスタンプを集める"
          }
        ]
      },
      {
        type: "p",
        text: "参加94軒のうち、黄金湯（墨田区）、堀田湯（足立区）、深川温泉 常盤湯（江東区）、辰巳湯（江東区）、イーストランド（江戸川区）はサ印帳にも収録されています。この記事の下にある関連施設から各施設のページを開けるので、サ印帳の押印と合わせて巡る計画づくりに使ってください。"
      }
    ],
    caution: "景品はいずれも先着・数量限定で、なくなり次第終了します。参加銭湯の営業日・営業時間は施設ごとに異なります。サ印帳の「押印」は、このイベントの景品交換に必要な紙の台紙のスタンプとは別の、サ印帳内での訪問記録です。",
    action: "台紙は参加銭湯で入手できます。まず異なる3区の巡り方を決めて、12月1日の開始に備えてください。",
    sources: [
      {
        label: "公衆浴場業生活衛生同業組合 城東五区連合会 プレスリリース「城東五区銭湯スタンプラリー2026」（PR TIMES配信、2026年11月13日確認）",
        url: "https://mantan-web.jp/prtimes/article/20261106prt00m200000245a.html"
      }
    ],
    sourcesCheckedAt: "2026-11-13",
    heroAlt: "城東五区銭湯スタンプラリー2026のタイトルカード",
    statusNote: "単一の公式情報源（主催者のプレスリリース）に基づく記事です。参加方法・景品交換条件の詳細は、台紙および公式案内をご確認ください。",
    revisions: [
      {
        date: "2026-11-13",
        text: "タイトルに正式名称「城東五区銭湯スタンプラリー2026」を明記し、注意書きに紙の台紙のスタンプとサ印帳の押印の違いを追記しました。"
      }
    ]
  },
  {
    slug: "cocofuro-plus-misato-opening",
    searchTitle: "COCOFURO plus みさと温泉（高崎市箕郷町）の開業予定｜2026年12月、箕郷元湯47.4℃の温泉",
    status: "published",
    category: "opening",
    title: "「静」の溶岩×「動」のミュージックロウリュ。高崎・箕郷に源泉47.4℃の温泉サウナが12月グランドオープン",
    lead: "群馬県高崎市箕郷町に、温浴施設「COCOFURO plus みさと温泉」が2026年12月中にグランドオープンする予定です。運営の株式会社楽久屋が11月10日に第2弾の詳細を発表。源泉「箕郷元湯」47.4℃の多彩なお風呂と、対照的な2つのサウナの中身を公式発表で整理しました。",
    publishedAt: "2026-11-13",
    updatedAt: "2026-11-13",
    prefecture: "群馬県",
    facilityIds: [
      "manual-gunma-cocofuro-misato"
    ],
    points: [
      "グランドオープンは2026年12月中を予定（正式な開業日は未発表）。公式サイトでは「2026年12月上旬 Grand Open予定」と案内",
      "サウナは2種。溶岩サウナ「蒸禅」と、レンガ製サウナストーン「SAUNA BRICK」採用予定のミュージックロウリュサウナ",
      "源泉「箕郷元湯」は47.4℃のナトリウム-塩化物・炭酸水素塩温泉。生源泉かけ流しの壺湯や源泉炭酸泉などを用意",
      "料金は大人 平日880円／土日祝980円。営業時間は8:00〜24:00（最終入館23:30）、駐車場は約300台",
      "プレオープンは12月中に実施予定で、大人500円・小人無料（12:00〜22:00）。オープン当日は無料入浴券などの記念企画も予定"
    ],
    body: [
      {
        type: "p",
        text: "全国で温浴施設を運営する株式会社楽久屋は、群馬県高崎市箕郷町に「COCOFURO plus みさと温泉」を2026年12月中にグランドオープンする予定です。地域で親しまれてきた温浴施設を受け継ぎ、銭湯で培ってきた「気軽に立ち寄れる場所づくり」を、天然温泉を主役とする新しいかたちへ広げる、と同社は説明しています。11月10日の第2弾発表で、お風呂とサウナの詳細が公開されました。"
      },
      {
        type: "h2",
        text: "主役は源泉「箕郷元湯」47.4℃、お風呂は多彩"
      },
      {
        type: "p",
        text: "源泉「箕郷元湯」は、源泉温度47.4℃のナトリウム-塩化物・炭酸水素塩温泉（低張性・弱アルカリ性・高温泉）です。塩化物泉は保温性が高く湯冷めしにくいとされ、炭酸水素塩泉は肌をなめらかにするといわれます。この源泉と天然地下水を生かし、熱さも深さも入り方も選べる多彩な浴槽が用意されます。"
      },
      {
        type: "table",
        caption: "用意されるお風呂（公式発表）",
        head: [
          "お風呂",
          "特徴"
        ],
        rows: [
          [
            "源泉炭酸泉",
            "天然温泉に炭酸を組み合わせ、細かな泡を楽しむ"
          ],
          [
            "生源泉風呂",
            "源泉の持ち味をできる限りそのまま生かした、かけ流しの温泉"
          ],
          [
            "超熱湯",
            "熱い湯を好む人に向けた、きりっと熱い天然温泉"
          ],
          [
            "深水風呂",
            "天然地下水を使った、深さのある水風呂"
          ],
          [
            "不感寝ころび湯",
            "温泉と地下水のかけ流し。熱さも冷たさも感じにくい温度帯で寝ころぶ湯"
          ],
          [
            "生源泉壺湯",
            "かけ流しの生源泉をひとり占めできる壺湯"
          ],
          [
            "壺水風呂",
            "天然地下水の冷たさを味わう、ひとり用の水風呂"
          ],
          [
            "電気風呂",
            "電気ならではの独特の刺激を楽しむ浴槽"
          ]
        ]
      },
      {
        type: "p",
        text: "湯上がりには、ソファや漫画を備えた休憩処と、家族や友人と楽しめるゲームコーナーも整えられます。なお、浴槽の名称や設備の仕様は開業に向けて最終調整中とされており、実際の運用は公式の続報で確認してください。"
      },
      {
        type: "h2",
        text: "サウナは「静」と「動」の2本立て"
      },
      {
        type: "p",
        text: "サウナは、異なる魅力を持つ2種類です。溶岩サウナは、黒い溶岩を思わせる空間で落ち着いた熱と蒸気に包まれる「蒸禅」のひとときを提供するもの。もう一方のミュージックロウリュサウナは、音楽と連動するロウリュによって熱と蒸気が広がる、躍動感のある体験をうたいます。静かに自分と向き合う時間と、音楽と蒸気が生む高揚感。その日の気分で選べる構成です。"
      },
      {
        type: "p",
        text: "ミュージックロウリュサウナでは、宮崎県都城市の技術から生まれたレンガ製サウナストーン「SAUNA BRICK」の採用が予定されています。レンガが水を吸収し、ゆっくりと蒸発させる性質を生かした蒸気づくりが特徴です。なお、中学生未満はサウナを利用できません。"
      },
      {
        type: "h2",
        text: "プレオープンは大人500円、記念企画も4つ"
      },
      {
        type: "p",
        text: "グランドオープンに先立ち、12月中にプレオープンが予定されています。一般の利用は12:00〜22:00（最終入館21:00）で、入浴料金は大人500円・小人無料です。プレオープン終了後は、グランドオープンに向けた最終準備のため、休館日が設けられる予定です。"
      },
      {
        type: "list",
        items: [
          "グランドオープン当日の来館者に、次回使える無料入浴券をプレゼント（中学生以上）",
          "グランドオープン当日の子どもに、ミニソフトクリームをプレゼント（中学生未満）",
          "来館者全員に、オリジナルロゴタオルをプレゼント",
          "カード式入浴回数券（10回分）の特売。1冊の購入につき無料入浴券1枚をプレゼント"
        ]
      },
      {
        type: "p",
        text: "各特典の配布・利用条件や、回数券特売の実施期間などの詳細は、決定次第、公式ホームページやSNSで案内されます。"
      },
      {
        type: "h2",
        text: "料金と営業時間、アクセス"
      },
      {
        type: "p",
        text: "通常の入浴料金は、大人（中学生以上）が平日880円・土日祝980円、小人（3歳以上〜小学生）が平日350円・土日祝450円で、3歳未満は無料です。カード式入浴回数券（10回分）は8,000円で、有効期限は6か月。営業時間は8:00〜24:00（最終入館23:30）、定休日は不定休、駐車場は約300台（予定）です。"
      },
      {
        type: "p",
        text: "アクセスは、JR高崎駅西口から群馬バスで約30分、「箕郷温泉まねきの湯」バス停下車。車では関越自動車道の前橋ICから約19分、高崎ICから約27分です。正式な開業日とプレオープンの実施日は、決定次第、公式ホームページとSNSでお知らせすると案内されています。"
      },
      {
        type: "factbox",
        title: "COCOFURO plus みさと温泉の概要（公式発表）",
        rows: [
          {
            label: "所在地",
            value: "群馬県高崎市箕郷町上芝853-1"
          },
          {
            label: "開業予定",
            value: "2026年12月中（正式な開業日は未発表）"
          },
          {
            label: "営業時間",
            value: "8:00〜24:00（最終入館23:30）"
          },
          {
            label: "料金",
            value: "大人 平日880円・土日祝980円／小人 平日350円・土日祝450円／3歳未満は無料"
          },
          {
            label: "回数券",
            value: "カード式10回分 8,000円（有効期限6か月）"
          },
          {
            label: "駐車場",
            value: "約300台（予定）"
          },
          {
            label: "運営",
            value: "株式会社楽久屋"
          }
        ]
      }
    ],
    caution: "正式な開業日・プレオープンの実施日は未発表です（2026年11月13日時点）。浴槽名称や設備仕様は最終調整中で、変更になる場合があります。中学生未満はサウナを利用できません。",
    action: "公式サイトと公式SNSで、開業日とプレオープンの発表を確認してください。",
    sources: [
      {
        label: "COCOFURO plus みさと温泉 公式サイト（2026年11月13日確認）",
        url: "https://misato.cocofuro.com/"
      },
      {
        label: "株式会社楽久屋 プレスリリース第2弾「COCOFURO plus みさと温泉」（@Press配信、2026年11月13日確認）",
        url: "https://www.anemo.co.jp/topics/lifestyle/leisure/442930-20261110/"
      }
    ],
    sourcesCheckedAt: "2026-11-13",
    heroAlt: "COCOFURO plus みさと温泉のタイトルカード",
    statusNote: "正式な開業日は未発表のため、記事内でも時期を断定していません。公式サイトでは「2026年12月上旬 Grand Open予定」、プレスリリースでは「2026年12月中」と案内されています。"
  },
  {
    slug: "kocoo-wa-hiroo-opening",
    searchTitle: "Kocoo和（広尾の女性専用個室サウナ）のオープン｜2026年11月16日開業、トライアル9,900円から",
    status: "published",
    category: "opening",
    title: "6秒の声紋解析から始まる120分。広尾に女性専用・完全個室サウナ「Kocoo和」が11月16日開業",
    lead: "東京・広尾に、女性専用・完全個室のサウナ「Kocoo和（コクーワ） Personal Beauty Retreat」が2026年11月16日（月）に開業します。声紋解析でその日の自分を知り、横になれるフィンランド式サウナで120分を過ごす、新しいビューティーリトリートの中身を公式発表で整理しました。",
    publishedAt: "2026-11-14",
    updatedAt: "2026-11-14",
    prefecture: "東京都",
    facilityIds: [
      "manual-tokyo-kocoowa-hiroo"
    ],
    points: [
      "2026年11月16日（月）に東京・広尾に開業。女性専用・完全個室のビューティーリトリート施設",
      "全6室に横になれるフィンランド式サウナ。温度は70℃・80℃・90℃の3段階から選択でき、ロウリュ対応",
      "6秒の声紋解析「Kocoo和 Voice Insight」でその日の状態を可視化し、過ごし方を提案（医療診断ではありません）",
      "利用は1回120分・完全予約制で女性18歳以上限定。トライアルは9,900円（税込）から",
      "Makuakeで体験チケットと6か月利用プランを先行販売中。受付は12月21日まで、12月開始コースは11月23日23:59締切"
    ],
    body: [
      {
        type: "p",
        text: "株式会社ミツウロコEBMは、東京・広尾に女性専用・完全個室のサウナ「Kocoo和（コクーワ） Personal Beauty Retreat」を2026年11月16日（月）に開業します。コンセプトは「ととのえて、うつくしく、いきかえる。」。サウナだけでなく、サロン仕様のアメニティやスキンケア、誰の視線も気にせず過ごせるプライベート空間を組み合わせた、女性のためのビューティーリトリート施設です。開業に先立ち、11月5日から応援購入サービス「Makuake」で体験チケットと6か月利用プランの先行販売も始まっています。"
      },
      {
        type: "h2",
        text: "6秒の声紋解析から始まる、自分だけの120分"
      },
      {
        type: "p",
        text: "Kocoo和での体験は、独自の声紋解析サービス「Kocoo和 Voice Insight」から始まります。タブレットに向かって6秒間、名前を発声すると、声の周波数を色に置き換えたカラーチャートが表示され、自分の傾向に目を向けるきっかけを提供します。解析結果をもとに、その人におすすめのサウナでの過ごし方も提案されます。疲れている日、冷えている日、眠れていない日。その日の心身の揺らぎを受け入れ、最適な方法でいたわるための仕組みです。なお、公式の説明では、このサービスは個性や傾向に目を向けるためのパーソナライズ体験であり、病気や健康状態を判定する医療診断ではないと明記されています。"
      },
      {
        type: "p",
        text: "施設づくりに先立ち、運営会社は2024年2月から3月にかけて「美と健康について」のアンケートを実施しました。回答者318名のうち、「女性専用のサウナ施設があったら行きますか」という問いには72%が「行きたい」「たぶん行く」「とても興味がある」と回答。女性専用であることに加え、高品質なアメニティやトリートメント、完全個室を求める声が寄せられ、「女性専用」「完全個室」「高品質なアメニティ」「トリートメント」の4つを施設設計の起点にしたといいます。"
      },
      {
        type: "h2",
        text: "横になれるフィンランド式サウナ、温度は70・80・90℃の3段階"
      },
      {
        type: "p",
        text: "サウナは全6室すべてにフィンランド式サウナを設置。横になって過ごせる設計で、ロウリュにも対応します。温度は70℃・80℃・90℃の3段階から選べ、1か月の間でも変化する女性の身体に合わせ、生理前など重だるい時期は低温でさっと、汗をかきたいときはしっかりと、好みの温度で過ごせます。サウナ室にはひのきを使い、木の香りを感じながら、自分好みの心地よさでととのう空間です。"
      },
      {
        type: "p",
        text: "部屋は2種類です。Retreat Roomは全4室・1名用。Premium Roomは全2室で、1室1〜2名で利用でき、サウナに加えて過熱式ビューティーミストとバスタブを備えます。扉を開けるとまだ若いヒノキの香りがふわりと満ち、雨の森や鍾乳洞の雫、森の湖畔の焚き火の音など、九州各地で出会った自然の音色に528Hzの鐘の響きが重なる演出も用意されています。"
      },
      {
        type: "table",
        caption: "Kocoo和の部屋タイプ（公式発表）",
        head: [
          "部屋",
          "部屋数・利用人数",
          "設備",
          "トライアル料金（税込）"
        ],
        rows: [
          [
            "Retreat Room",
            "全4室・1名で利用",
            "フィンランド式サウナ、シャワー、リクライナー、パウダーコーナー",
            "9,900円"
          ],
          [
            "Premium Room",
            "全2室・1室1〜2名で利用（同額）",
            "サウナ＋過熱式ビューティーミスト＋バスタブ",
            "19,800円"
          ]
        ]
      },
      {
        type: "h2",
        text: "サウナも休息もスキンケアも、個室で完結"
      },
      {
        type: "p",
        text: "全6室にサウナ、シャワー、リクライナー、パウダーコーナーを用意し、着替えから休息、スキンケアまで、すべて個室で完結します。株式会社イービーエムのサロン仕様のスキンケア・ヘアケアアメニティを備えるほか、同社の知見を生かしたトリートメントメニュー（60分22,000円・税込）も提供予定です。"
      },
      {
        type: "p",
        text: "利用に含まれるのは、Kocoo和 Voice Insight、バスタオル2枚・フェイスタオル1枚、スキンケア・ヘアケアアメニティ一式、ミネラルウォーター（部屋に1名1本）、共用部のウォーターサーバーです。体験の流れは「役割を脱ぐ」「今の自分を知る」「深部から温める」「自然を感じる」「変化を楽しむ」の5つのステップで案内されています。"
      },
      {
        type: "h2",
        text: "料金と利用のしかた――完全予約制・女性18歳以上限定"
      },
      {
        type: "p",
        text: "料金は開業時から適用される予定価格として案内されています。Retreat Roomはトライアル9,900円、マンスリー2（月2回）が月額35,200円、マンスリー4（月4回）が月額61,600円で、利用登録料は20,000円。Premium Roomはトライアル19,800円、マンスリー2が月額70,400円、利用登録料は30,000円です（すべて税込）。2人で体験できる限定チケットは1人あたり8,800円（税込）で、月額利用プランの登録時に使える利用登録料50%OFFクーポンも付属します。"
      },
      {
        type: "p",
        text: "Makuakeでの応援購入の受付は12月21日（月）までで、いずれも数量限定です。12月開始のコースは11月23日（月・祝）23:59で受付を終了します。利用できるのは女性で18歳以上の方に限り、Premium Roomの同伴者も同様です。事前の登録と予約が必要で、予約なしでの来館はできません。"
      },
      {
        type: "factbox",
        title: "Kocoo和の基本情報（公式）",
        rows: [
          {
            label: "所在地",
            value: "東京都渋谷区広尾5-8-14 いちご広尾ビル B1F"
          },
          {
            label: "開業日",
            value: "2026年11月16日（月）"
          },
          {
            label: "利用時間",
            value: "1回120分・完全予約制"
          },
          {
            label: "アクセス",
            value: "東京メトロ日比谷線 広尾駅2番出口より徒歩6分、JR恵比寿駅徒歩16分"
          },
          {
            label: "利用条件",
            value: "女性18歳以上限定"
          },
          {
            label: "運営",
            value: "株式会社ミツウロコEBM"
          }
        ]
      }
    ],
    caution: "事前の登録と予約が必要で、予約なしでは来館できません。利用は女性18歳以上の方に限ります。「Kocoo和 Voice Insight」は医療診断ではありません。",
    action: "公式サイトで予約方法と料金を確認してください。Makuakeの先行販売は12月21日までで、12月開始コースは11月23日23:59が締切です。",
    sources: [
      {
        label: "Kocoo和 公式サイト（2026年11月14日確認）",
        url: "https://kocoowa.com"
      },
      {
        label: "株式会社ミツウロコEBM プレスリリース「Kocoo和」先行販売（2026年11月5日配信、2026年11月14日確認）",
        url: "https://www.asahi.com/and/pressrelease/17025405"
      }
    ],
    sourcesCheckedAt: "2026-11-14",
    heroAlt: "Kocoo和 広尾のタイトルカード"
  },
  {
    slug: "renaissance-kamiooka-renewal",
    searchTitle: "ルネサンス上大岡のリニューアル｜2026年11月5日オープン、男性露天にととのいエリア増設",
    status: "published",
    category: "renewal",
    title: "露天風呂にととのいエリア増設、整い椅子は男性12脚に。横浜・上大岡の天然温泉スパが11月5日にリニューアル",
    lead: "横浜市港南区のフィットネスクラブ＆サウナスパ「ルネサンス上大岡」が、2026年11月5日（木）にリニューアルオープンしました。男性露天風呂の「ととのいエリア」増設をはじめ、男女のサウナや炭酸泉、ジム、ラウンジまで館内が新しくなっています。入浴だけの利用もできる施設の中身を、公式のリニューアル案内で整理しました。",
    publishedAt: "2026-11-14",
    updatedAt: "2026-11-14",
    prefecture: "神奈川県",
    facilityIds: [
      "manual-kanagawa-renaissance-kamiooka"
    ],
    points: [
      "2026年11月5日（木）にリニューアルオープン。男性露天風呂に「ととのいエリア」を増設",
      "サウナは男女とも約90℃のフィンランド式ドライサウナ。オートロウリュは15分に1度で、ロウリュ時は照明の演出も",
      "水風呂は16度前後・水深94cm。炭酸泉は38〜39度前後、露天の天然温泉は42度前後",
      "リニューアル後の整い椅子は男性12脚・女性6脚。パウダールームにはYA-MANドライヤーを導入",
      "運動をせず入浴のみの利用も可能。駐車場166台、駐輪場は3時間無料"
    ],
    body: [
      {
        type: "p",
        text: "フィットネスクラブ＆サウナスパ「ルネサンス上大岡」は、京浜急行と横浜市営地下鉄の上大岡駅から徒歩7分の場所にある、ジムと天然温泉スパを備えた施設です。2026年11月5日（木）のリニューアルでは、サウナやお風呂の心地よさを高める改修を中心に、ジム、ラウンジ、ホットスタジオまで館内の幅広いエリアが新しくなりました。公式のリニューアル案内は「もっと快適に。もっと心地よく。もっと通いたくなるクラブへ。」と掲げています。"
      },
      {
        type: "h2",
        text: "露天風呂の「ととのいエリア」増設が主役"
      },
      {
        type: "p",
        text: "リニューアルの目玉は、男性露天風呂への「ととのいエリア」の増設です。男女の炭酸泉のタイルも交換され、サウナ後のクールダウンやリラックスタイムを、開放感のある庭園空間で過ごせるようになりました。リニューアル後の整い椅子は、男性が12脚（外湯8脚・内湯4脚）、女性が6脚（外湯4脚・内湯2脚）です。公式案内では「日常を忘れてくつろげる癒しの空間へ生まれ変わります」と紹介されています。"
      },
      {
        type: "h2",
        text: "サウナは男女とも約90℃、オートロウリュは15分に1度"
      },
      {
        type: "p",
        text: "サウナは男女ともにフィンランド式のドライサウナで、室温は約90度前後。3段構成で、オートロウリュは15分に1度稼働します。ロウリュの稼働時にはサウナ室内の照明による演出もあり、熱と光の両方で楽しめる仕組みです。サウナ室内にはテレビも設置されています。収容人数は女性14人、男性16人です。"
      },
      {
        type: "p",
        text: "今回のリニューアルでは、男性サウナの座面が全面交換され、女性サウナにはLEDライトが設置されました。男性サウナは座面を一新して清潔感と快適性を向上させ、女性サウナはLED照明でこれまで以上に落ち着いた雰囲気になったと、公式案内は説明しています。パウダールームにはYA-MANのドライヤーが導入され、速乾と美髪ケアを両立するヘアケアタイムが用意されています。"
      },
      {
        type: "h2",
        text: "湯めぐりの数字――水風呂16℃・水深94cm、炭酸泉と天然温泉"
      },
      {
        type: "p",
        text: "湯の顔ぶれも、数字で見ると輪郭がはっきりします。露天風呂には地下から湧出する「上大岡天然温泉」を使用し、水温は42度前後。炭酸泉は38度前後（女性は39度前後）で、6月下旬から9月下旬は不感温度風呂として運用されます。水風呂は男女とも16度前後で、水深は94cmです。"
      },
      {
        type: "table",
        caption: "ルネサンス上大岡のお風呂とサウナ（公式情報）",
        head: [
          "設備",
          "温度・仕様"
        ],
        rows: [
          [
            "ドライサウナ",
            "約90℃前後・3段構成。オートロウリュは15分に1度、ロウリュ時は照明演出あり"
          ],
          [
            "水風呂",
            "16度前後・水深94cm（男女とも）"
          ],
          [
            "炭酸泉",
            "38度前後（女性は39度前後）。6月下旬〜9月下旬は不感温度風呂"
          ],
          [
            "天然温泉（露天）",
            "42度前後。「上大岡天然温泉」を使用"
          ]
        ]
      },
      {
        type: "p",
        text: "サウナのあとは、水風呂と外気浴で身体を冷やし、整い椅子で休む流れが、館内の動線として整えられています。なお、サウナとお風呂の利用は営業時間内で、最終チェックアウト時間の確認が案内されています。"
      },
      {
        type: "h2",
        text: "入浴だけの利用も可。営業時間とアクセス"
      },
      {
        type: "p",
        text: "この施設の特徴のひとつが、運動をせず、お風呂だけの利用もできる点です。ジムの会員でなくても、スパエリアだけを使うことができます。営業時間は平日10:00〜23:00、土曜10:00〜21:00、日曜・祝日10:00〜20:00で、毎週水曜日が休館日です。"
      },
      {
        type: "p",
        text: "アクセスは京浜急行電鉄と横浜市営地下鉄の上大岡駅から徒歩7分。駐車場は166台（有料・最初の2時間150円、以後220円/30分）で、駐輪場は3時間無料です。ラウンジも拡充され、トレーニングの前後の休憩や、コワーキングスペースとしての利用も案内されています。ジムエリアもレイアウト変更とフリーウエイトエリアの拡張、マググリップとPULL UP DIP ASSISTマシンの導入で新しくなり、ホットスタジオにはパネルヒーターが設置されました。"
      },
      {
        type: "factbox",
        title: "ルネサンス上大岡の基本情報（公式）",
        rows: [
          {
            label: "所在地",
            value: "神奈川県横浜市港南区上大岡西3-9-1 ヨークフーズ上大岡店2階"
          },
          {
            label: "リニューアル日",
            value: "2026年11月5日（木）"
          },
          {
            label: "営業時間",
            value: "平日10:00〜23:00／土曜10:00〜21:00／日祝10:00〜20:00"
          },
          {
            label: "休館日",
            value: "毎週水曜日"
          },
          {
            label: "アクセス",
            value: "京浜急行・横浜市営地下鉄 上大岡駅より徒歩7分"
          },
          {
            label: "駐車場",
            value: "166台（有料）"
          }
        ]
      }
    ],
    caution: "毎週水曜日は休館日です。サウナ・お風呂の利用は営業時間内で、最終チェックアウト時間を確認してください。",
    action: "公式サイトでリニューアル後の施設案内と体験・見学の受付を確認してください。",
    sources: [
      {
        label: "ルネサンス上大岡 リニューアル案内（2026年11月14日確認）",
        url: "https://www.sportsoasis.co.jp/sh81/post/renewal-kamiooka/"
      },
      {
        label: "ルネサンス上大岡 公式サイト 施設案内（2026年11月14日確認）",
        url: "https://www.sportsoasis.co.jp/sh81/"
      }
    ],
    sourcesCheckedAt: "2026-11-14",
    heroAlt: "ルネサンス上大岡のタイトルカード"
  },
  {
    slug: "iifuro-matsuri-2026",
    searchTitle: "いいふろまつり2026（東京ドームシティ ラクーア）｜2026年11月21〜23日、入場無料",
    status: "published",
    category: "event",
    title: "千年に一度の「お風呂の日」が来る。純烈もタナカカツキも集結、「いいふろまつり2026」は11月21〜23日にラクーアで入場無料",
    lead: "2026年は千年に一度の「お風呂（026）の年」。その特別な年の締めくくりに、東京ドームシティ ラクーアガーデン芝生広場で「いいふろまつり2026」が11月21日（土）から23日（月・祝）まで開かれます。入場無料の3日間、「温まる」「癒やし」「ととのう」を日替わりテーマに、純烈のステージやサウナ界のトップランナーによるトーク、牛乳石鹸の体験ブースなどが並びます。公式サイトの発表をもとに、日程と見どころを整理しました。",
    publishedAt: "2026-11-15",
    updatedAt: "2026-11-15",
    prefecture: "東京都",
    facilityIds: [
      "si-tokyo-1757"
    ],
    eventEndDate: "2026-11-23",
    points: [
      "2026年11月21日（土）〜23日（月・祝）の3日間、東京ドームシティ ラクーアガーデン芝生広場で開催。入場無料",
      "2026年は千年に一度の「お風呂（026）の年」。11月26日は千年に一度の「いい風呂の日」",
      "日替わりテーマは「温まる」「癒やし」「ととのう」。最終日23日はタナカカツキ・ととのえ親方が登壇",
      "22日は純烈のスペシャルステージ。牛乳石鹸の泡立てグランプリや巨大ガチャ、限定グッズの販売も",
      "開催時間は21・22日が12:00〜18:30、23日が12:00〜17:00。雨天決行・荒天中止"
    ],
    body: [
      {
        type: "p",
        text: "2026年は「026（おふろ）」の年。そして11月26日は、千年に一度の「いい風呂の日」です。そんな特別な年に開かれるのが、東京ドームシティ ラクーアガーデン芝生広場での「いいふろまつり2026」。身近な銭湯・サウナ文化の魅力に触れ、日々の入浴の楽しさを再発見する体験型フェスティバルで、子どもから大人まで楽しめる企画が3日間にわたって並びます。入場は無料です。"
      },
      {
        type: "h2",
        text: "千年に一度の年に開く、3日間のお風呂まつり"
      },
      {
        type: "p",
        text: "会場は東京ドームシティのラクーアガーデン芝生広場。開催日時は11月21日（土）と22日（日）が12:00〜18:30、23日（月・祝）が12:00〜17:00です。主催は「2026 お風呂の年プロジェクト」実行委員会。雨天決行で、荒天の場合は中止となります。3日間を通して「温まる」「癒やし」「ととのう」の3テーマを日替わりで展開し、ステージトークやライブ、限定グッズの販売などが用意されています。"
      },
      {
        type: "p",
        text: "このイベントが開かれる2026年は、公式サイトが「千年に一度の『お風呂（026）の年』」と呼ぶ特別な年。11月26日が千年に一度の「いい風呂の日」にあたります。まつりの3日間は、その記念日を目前に控えた週末の3連休。お風呂好きが集まるのに、これ以上ないタイミングです。"
      },
      {
        type: "h2",
        text: "日替わりテーマとゲスト――最終日はサウナ界のトップランナー"
      },
      {
        type: "p",
        text: "初日21日（土）のテーマは「温まる」。若者が語る「推し銭湯」プレゼン大会や、みりちゃむさんを迎えたトーク＆クイズ大会、Cloud tenのライブステージなどが予定されています。2日目22日（日）は「癒やし」がテーマ。スーパー銭湯アイドル・純烈のスペシャルステージをはじめ、来場者参加型の「牛乳石鹸 泡立てグランプリ」やお風呂クイズ大会など、家族で楽しめる企画が並びます。"
      },
      {
        type: "p",
        text: "最終日23日（月・祝）のテーマは「ととのう」。漫画『サ道』の原作者でサウナ大使のタナカカツキ氏と、ととのえ親方が集結するサウナ界トップランナートークをはじめ、ABCラジオの人気番組「牛乳石鹸 presents ゆかの湯」の公開収録、お風呂マジックショーなどが予定されています。山上兄弟や有華のステージもあり、3日間でいちばんサウナ色の濃い1日です。"
      },
      {
        type: "table",
        caption: "3日間のテーマと主な出演・企画（公式発表）",
        head: [
          "日付",
          "テーマ",
          "主な出演・企画"
        ],
        rows: [
          [
            "11月21日（土）",
            "温まる",
            "推し銭湯プレゼン大会、みりちゃむのトーク＆クイズ、Cloud tenライブ"
          ],
          [
            "11月22日（日）",
            "癒やし",
            "純烈スペシャルステージ、牛乳石鹸 泡立てグランプリ、お風呂クイズ大会"
          ],
          [
            "11月23日（月・祝）",
            "ととのう",
            "タナカカツキ・ととのえ親方のトーク、ゆかの湯公開収録、お風呂マジックショー"
          ]
        ]
      },
      {
        type: "h2",
        text: "ステージだけじゃない。ブースと限定グッズ"
      },
      {
        type: "p",
        text: "会場には体験ブースも並びます。牛乳石鹸の新しいスキンケアブランド「AKA」の体験ブースでは、牛乳石鹸ならではの肌へのやさしさと技術が詰まった新製品を試せます。会場の写真や動画をSNSに投稿すると挑戦できる巨大ガチャでは、牛乳石鹸オリジナルグッズが当たるチャンスもあります。"
      },
      {
        type: "p",
        text: "限定グッズの販売も見どころです。カラフルピーチの超特大新聞（152.4×54.6cm）は1,000円（税込）で、全11種類から選べます。純烈の新聞1面風バスタオルは5,000円（税込）で、購入者には純烈メンバーのブロマイド特典が付きます。いずれもなくなり次第終了です。このほか、銭湯発祥の地・石川の特産品として加賀棒茶や能登銘菓、ご当地お菓子なども販売されます。"
      },
      {
        type: "list",
        items: [
          "カラフルピーチ 超特大新聞：1,000円（税込）、全11種類、152.4×54.6cm",
          "純烈 新聞1面風バスタオル：5,000円（税込）、60×120cm、ブロマイド特典付き",
          "牛乳石鹸 巨大ガチャ：会場の写真・動画をSNS投稿で挑戦、オリジナルグッズが当たる",
          "石川特産品：加賀棒茶、能登銘菓、ご当地お菓子"
        ]
      },
      {
        type: "h2",
        text: "行く前に知っておきたいこと"
      },
      {
        type: "p",
        text: "入場は無料ですが、混雑状況により入場制限を行う場合があります。ステージの観覧エリアには限りがあり、来場しても観覧できない場合があると案内されています。出演者や出演時間、イベント内容は都合により予告なく変更・中止となる場合があります。会場内での撮影は当日の案内とスタッフの指示に従い、一脚・三脚の使用は禁止です。"
      },
      {
        type: "p",
        text: "会場の東京ドームシティ ラクーアガーデン芝生広場へは、JR水道橋駅・東京メトロ後楽園駅などが最寄りです。公式サイトは「会場へのお問い合わせはご遠慮ください」と案内しています。最新の出演者情報やステージタイムテーブルは、公式サイトで順次公開されています。"
      },
      {
        type: "factbox",
        title: "いいふろまつり2026の開催概要（公式）",
        rows: [
          {
            label: "会場",
            value: "東京ドームシティ ラクーアガーデン芝生広場（東京都文京区春日1-1-1）"
          },
          {
            label: "会期",
            value: "2026年11月21日（土）〜23日（月・祝）"
          },
          {
            label: "時間",
            value: "21・22日 12:00〜18:30、23日 12:00〜17:00"
          },
          {
            label: "入場料",
            value: "無料"
          },
          {
            label: "主催",
            value: "「2026 お風呂の年プロジェクト」実行委員会"
          },
          {
            label: "開催条件",
            value: "雨天決行・荒天中止"
          }
        ]
      }
    ],
    caution: "出演者や出演時間、イベント内容は予告なく変更・中止となる場合があります。混雑時は入場制限を行う場合があります。会場へのお問い合わせはご遠慮ください。",
    action: "公式サイトでステージタイムテーブルと最新の出演者情報を確認してください。",
    sources: [
      {
        label: "いいふろまつり2026 公式サイト（2026年11月15日確認）",
        url: "https://iifuro2026.sankei-live.com/"
      },
      {
        label: "メトロポリターナ11月号「いいふろまつり2026」紹介（PR TIMES、2026年11月15日確認）",
        url: "https://mantan-web.jp/prtimes/article/20261110prt00m200000219a.html"
      }
    ],
    sourcesCheckedAt: "2026-11-15",
    heroAlt: "いいふろまつり2026のタイトルカード"
  },
  {
    slug: "anytime-sauna-iizaka-opening",
    searchTitle: "いつでもサウナ（福島・飯坂温泉）のオープン｜2026年12月1日、旧銀行の金庫室がサウナ室",
    status: "published",
    category: "opening",
    title: "本物の金庫室がサウナ室に。深さ140cmの水風呂と飯坂温泉の湯、福島・飯坂温泉「いつでもサウナ」は12月1日開業",
    lead: "福島県福島市・飯坂温泉の入口に残る旧・福島銀行飯坂支店が、サウナ施設「いつでもサウナ」として生まれ変わります。グランドオープンは2026年12月1日（火）予定で、11月26日（水）から29日（土）までプレオープンも行われます。本物の金庫室を生かしたサウナ室、深さ140cmの水風呂、飯坂温泉の源泉を引いた浴室。公式サイトと運営会社の発表をもとに、施設の中身と利用方法を整理しました。",
    publishedAt: "2026-11-15",
    updatedAt: "2026-11-15",
    prefecture: "福島県",
    facilityIds: [
      "manual-fukushima-anytime-sauna"
    ],
    points: [
      "2026年12月1日（火）にグランドオープン予定。プレオープンは11月26日（水）〜29日（土）",
      "旧・福島銀行飯坂支店を改装。本物の金庫室をサウナ室に、HARVIAとSAUNEAペレットストーブの2種を設置",
      "水風呂は深さ140cm。肩までではなく頭まで浸かれる設計",
      "締めは飯坂温泉の源泉を引いた浴室。整い椅子は約30脚、ヒーリングルームとコミュニティルームも",
      "料金は平日60分1,200円から。平日12:00〜24:00、土日・祝日9:00〜24:00"
    ],
    body: [
      {
        type: "p",
        text: "福島・飯坂温泉の街の入口に建つ、旧・福島銀行飯坂支店。分厚いコンクリートの壁と重い鉄の扉の奥には、本物の金庫室がそのまま残されていました。この建物をまるごとサウナにしたのが、2026年12月1日（火）にグランドオープンを予定する「いつでもサウナ」です。コンセプトは「日常を、整え直す場所。」。地元の人が毎日でも通えるサウナであり、サウナをきっかけに飯坂温泉を訪れる新しい人の流れを生み出す場所を目指しています。"
      },
      {
        type: "h2",
        text: "金庫室がサウナになる。2種のストーブの熱"
      },
      {
        type: "p",
        text: "施設の象徴が、旧銀行の金庫室をそのまま生かした「金庫室サウナ」です。かつて現金や重要書類が保管されていた空間に、フィンランド発のサウナブランド「HARVIA」のサウナストーブと、サウナメーカー「SAUNEA（サウネア）」製のペレットストーブを導入。2種類のストーブを組み合わせることで、高い熱量と安定した室温を実現します。ペレットストーブは東北で初めての導入で、本物の炎を眺めながら、薪サウナのような遠赤外線の包み込むような熱を感じられるといいます。"
      },
      {
        type: "p",
        text: "プロジェクトを立ち上げたのは、福島県福島市出身の高橋勇飛さん。28歳の現在、父とともに施設づくりに挑んでいます。関東や東海で暮らすうちにサウナが生活の一部となり、各地のサウナ施設を巡って「こうだったらいいのに」を書き留めてきました。福島に帰るたびに「近くに、毎日でも通いたいと思える場所が見つからない」と感じていたことが、出発点だったといいます。"
      },
      {
        type: "h2",
        text: "深さ140cmの水風呂、締めは飯坂温泉の源泉"
      },
      {
        type: "p",
        text: "サウナのあとに待っているのは、深さ140cmの水風呂です。一般的な浴槽より深く設計し、肩までではなく、頭まで浸かれる深さにしました。身体をしっかりと水の中へ沈め、サウナ後の余韻をより深く味わえる設計です。サウナ室の熱だけではなく、水風呂、その後の休憩までをひとつの体験として設計したといいます。"
      },
      {
        type: "p",
        text: "締めくくりは、飯坂温泉の源泉を引いた浴室です。歴史ある温泉地・飯坂温泉の湯が、火照った体を静かに仕上げます。サウナだけで完結するのではなく、「飯坂温泉にあるサウナ」だからこそ楽しめる入浴体験を提供する、というのが施設の考え方です。"
      },
      {
        type: "h2",
        text: "ととのい方はひとつじゃない。約30脚の椅子と2つの休憩空間"
      },
      {
        type: "p",
        text: "休憩空間も複数用意されています。2階のととのいスペースには、さまざまなタイプのととのい椅子を約30脚設置予定。混雑時に休憩場所が見つからない「ととのい難民」をできる限り生まない環境を目指しています。映像・香り・音・風を組み合わせ、時間帯によって演出が変化する「ヒーリングルーム」では、椅子に座って休むだけではなく、五感を使いながらサウナ後の時間を楽しめます。"
      },
      {
        type: "p",
        text: "4〜6人で利用できる「コミュニティルーム」もあり、サウナの余韻を味わいながら自然と会話が生まれる空間になっています。一人で静かに自分と向き合う時間も、友人や仲間と余韻を共有する時間も、それぞれに合った過ごし方を選べる施設です。"
      },
      {
        type: "table",
        caption: "いつでもサウナの利用料金（公式発表）",
        head: [
          "区分",
          "60分",
          "90分",
          "120分"
        ],
        rows: [
          [
            "平日",
            "1,200円",
            "1,500円",
            "1,700円"
          ],
          [
            "土日・祝日",
            "1,300円",
            "1,600円",
            "1,800円"
          ]
        ]
      },
      {
        type: "p",
        text: "延長は30分ごとに＋300円です。営業時間は平日12:00〜24:00、土日・祝日9:00〜24:00。レディースDAYは月1〜2回のペースで開催予定です。無料駐車場もあります。"
      },
      {
        type: "h2",
        text: "クラウドファンディングとプレオープン"
      },
      {
        type: "p",
        text: "施設の開業に先立ち、クラウドファンディングプラットフォーム「CAMPFIRE」で、10月9日12時からクラウドファンディングを開始しました。プロジェクト名は「温泉サウナ！飯坂の銀行跡地に新たな交流拠点を創るプロジェクト」で、目標金額は2,000,000円。All-in方式で実施し、支援金は広報・宣伝費やリターン品の仕入れ費などに活用します。入浴券からプレオープン、オリジナルグッズ、貸切まで多彩なリターンが用意されています。"
      },
      {
        type: "p",
        text: "プレオープンは2026年11月26日（水）から29日（土）まで。グランドオープンは12月1日（火）の予定です。運営は株式会社ニタカ。公式サイトとInstagram、LINEで完成までの過程が発信されています。サウナを入口に、温泉街を歩き、地元の飲食店や温泉、旅館を楽しむ流れをつくることも大きな目的で、街歩きマップの制作や地域事業者との連携も進められています。"
      },
      {
        type: "factbox",
        title: "いつでもサウナの基本情報（公式）",
        rows: [
          {
            label: "所在地",
            value: "福島県福島市飯坂町字若葉町6番1（旧・福島銀行飯坂支店）"
          },
          {
            label: "グランドオープン",
            value: "2026年12月1日（火）予定"
          },
          {
            label: "プレオープン",
            value: "2026年11月26日（水）〜29日（土）"
          },
          {
            label: "営業時間",
            value: "平日12:00〜24:00／土日・祝日9:00〜24:00"
          },
          {
            label: "料金",
            value: "平日60分1,200円〜／土日・祝日60分1,300円〜（延長30分＋300円）"
          },
          {
            label: "運営",
            value: "株式会社ニタカ"
          }
        ]
      }
    ],
    caution: "グランドオープンは2026年12月1日の予定です。プレオープンは11月26日〜29日。料金・営業時間は公式発表の内容で、最新情報は公式サイトで確認してください。",
    action: "公式サイトで開業までの情報と、CAMPFIREのクラウドファンディングを確認してください。",
    sources: [
      {
        label: "いつでもサウナ 公式サイト（2026年11月15日確認）",
        url: "https://anytime-sauna.com/"
      },
      {
        label: "株式会社ニタカ プレスリリース「いつでもサウナ」2026年12月1日オープン（2026年11月15日確認）",
        url: "https://b2b-ch.infomart.co.jp/news/detail.page?IMNEWS4=6954902"
      }
    ],
    sourcesCheckedAt: "2026-11-15",
    heroAlt: "いつでもサウナのタイトルカード"
  },
  {
    slug: "okuureshino-mumeidaki-opening",
    searchTitle: "奥嬉野 無名滝（佐賀・嬉野）のオープン｜2026年11月24日、客室サウナ付きスイートの全22室",
    status: "published",
    category: "opening",
    title: "滝を眺めながらサウナに入る宿が佐賀に誕生。220㎡スイートの客室サウナと16〜17℃の水風呂、11月24日グランドオープン",
    lead: "佐賀県嬉野市の山あいに、手つかずの天然滝を望むリゾート旅館「奥嬉野 無名滝」が2026年11月24日（火）にグランドオープンします。全22室すべてが露天風呂付きスイートで、2室のザ・フォールズスイートにはヒノキの客室サウナと16〜17℃の水風呂を備えます。公式サイトの発表をもとに、客室とサウナ、温泉、アクセスを整理しました。",
    publishedAt: "2026-11-16",
    updatedAt: "2026-11-16",
    prefecture: "佐賀県",
    facilityIds: [
      "manual-saga-okuureshino-mumeidaki"
    ],
    points: [
      "2026年11月24日（火）にグランドオープン。全22室すべて露天風呂付きスイート",
      "ザ・フォールズスイートは220㎡。幅13mの窓のうち10mが開放され、滝を正面に望む",
      "ヒノキの客室サウナはIKIストーブ。水風呂は16〜17℃をチラーで維持",
      "露天風呂も内湯も自家源泉かけ流しの単純温泉。夜は岩壁にプロジェクションマッピング",
      "嬉野温泉駅から車で約15分、長崎空港から約40分。送迎と駐車場を完備"
    ],
    body: [
      {
        type: "p",
        text: "佐賀県嬉野市の山あい、嬉野温泉街から少し離れた岩屋川内の渓谷に、手つかずの天然滝を望むリゾート旅館「奥嬉野 無名滝」が誕生します。グランドオープンは2026年11月24日（火）。公式サイトのお知らせ（2026年11月10日付）によると、全22室すべてが露天風呂付きのスイートルームで、そのすべてが岩壁と滝に向かって開かれています。敷地内の自家源泉から湧き出る温泉、滝を望むサウナ、佐賀県産の食材にこだわった料理。公式サイトは「滝の音に包まれ、日常を忘れるひとときを」と呼びかけています。"
      },
      {
        type: "h2",
        text: "全22室が滝に向かって開かれた宿"
      },
      {
        type: "p",
        text: "この宿のいちばんの特徴は、全22室が滝に向かって開かれていることです。公式サイトは「日本でただひとつ。手つかずの天然滝を全室から」と掲げ、窓に線を一本も入れず、テラスの手すりさえガラスにしたと説明しています。ベッドからも湯船からも、視線はまっすぐ滝へ抜けていきます。客室は、滝を正面に望む2室の「ザ・フォールズスイート」と、4タイプの「タキスイート」で構成され、すべてに露天風呂が付いています。観光地を巡るための宿ではなく、「ここで過ごす時間そのものが、旅の目的になる」というのが公式サイトの言葉です。"
      },
      {
        type: "h2",
        text: "220㎡のザ・フォールズスイート――客室サウナと16℃の水風呂"
      },
      {
        type: "p",
        text: "客室の主役は、滝を正面に望む2室の「ザ・フォールズスイート」です。広さは220㎡。幅13mの窓のうち10mが開放され、天井高は4.2m。ベッドからも湯船からも、視線はまっすぐ滝へ抜けていきます。テラスには露天風呂と寝湯、そしてヒノキの客室サウナを備えます。天然木や大谷石など自然素材の温もりが息づく室内で、心ゆくまで贅沢なひとときを過ごせる、と公式ページは紹介しています。"
      },
      {
        type: "p",
        text: "サウナの仕様も公式ページで公開されています。ヒノキの客室サウナにはフィンランド製のIKIストーブを採用し、水風呂は16〜17℃をチラーシステムで維持します。もう1室の「Ebony&Ivory」ではセルフロウリュで深く温まり、テラスの水風呂へ。滝を望みながら心身を解き放つ、完全なプライベート空間です。寝室にはシモンズ「リュクス」のキングサイズベッド（200cm×200cm）を2台備え、アイランドキッチンやワインセラーも設けられています。"
      },
      {
        type: "h2",
        text: "自家源泉かけ流しの温泉と、佐賀の食材にこだわる料理"
      },
      {
        type: "p",
        text: "温泉は、露天風呂も内湯も自家源泉かけ流し。肌あたりのやわらかい単純温泉です。滝の落ち口と同じ高さから雄大な景色を望む専有露天風呂もあり、ゆったりとした湯船に身を委ね、水音に耳を澄ませば自然とひとつになる贅沢な時間が流れると、公式ページは説明しています。夜には岩壁にプロジェクションマッピングが映し出され、滝と岩肌が光の中で刻々と表情を変えます。"
      },
      {
        type: "p",
        text: "食のテーマは「SAGAISM」。魚、肉、野菜はもちろん、醤油や塩、味噌、酒などの調味料、料理を支える粉に至るまで、すべて佐賀県産のものだけを用いて和食の一皿に仕立てます。玄界灘や有明海、伊万里湾に面し、山々にも恵まれた佐賀の豊かな風土が育んだ食材だけを使う、というのが公式サイトの説明です。"
      },
      {
        type: "table",
        caption: "奥嬉野 無名滝の客室とサウナ・温泉（公式情報）",
        head: [
          "項目",
          "内容"
        ],
        rows: [
          [
            "客室数",
            "全22室。すべて露天風呂付きスイートルーム"
          ],
          [
            "ザ・フォールズスイート",
            "2室（ORIGO／Ebony&Ivory）。220㎡、幅13mの窓のうち10mが開放、天井高4.2m"
          ],
          [
            "客室サウナ",
            "ヒノキの客室サウナ（IKIストーブ）。セルフロウリュ可（Ebony&Ivory）"
          ],
          [
            "水風呂",
            "16〜17℃をチラーシステムで維持"
          ],
          [
            "温泉",
            "自家源泉かけ流しの単純温泉（露天風呂・内湯）"
          ]
        ]
      },
      {
        type: "h2",
        text: "行く前に知っておきたいこと――アクセスと送迎"
      },
      {
        type: "p",
        text: "場所は佐賀県嬉野市嬉野町岩屋川内岩ノ元乙1112-4。嬉野温泉駅から車で約15分、長崎空港から約40分、佐賀空港から約70分、福岡空港から約80分です。希望の時間に嬉野温泉駅または嬉野温泉バスセンターまでの送迎があり、駐車場も完備。電気自動車の充電スタンド（普通充電）も用意されています。テスラ車は変換アダプタの持参が必要と案内されています。"
      },
      {
        type: "factbox",
        title: "奥嬉野 無名滝の基本情報（公式）",
        rows: [
          {
            label: "所在地",
            value: "〒843-0304 佐賀県嬉野市嬉野町岩屋川内岩ノ元乙1112-4"
          },
          {
            label: "グランドオープン",
            value: "2026年11月24日（火）"
          },
          {
            label: "客室",
            value: "全22室・すべて露天風呂付きスイート"
          },
          {
            label: "温泉",
            value: "自家源泉かけ流しの単純温泉"
          },
          {
            label: "電話",
            value: "0954-27-7772"
          },
          {
            label: "公式サイト",
            value: "https://goten-resort.jp/mumeidaki/"
          }
        ]
      }
    ],
    caution: "奥嬉野 無名滝は宿泊施設です。料金や予約条件、客室タイプごとの設備は公式サイトで確認してください。送迎は事前の連絡が必要です。",
    action: "公式サイトでグランドオープンのお知らせと客室・サウナの詳細を確認してください。",
    sources: [
      {
        label: "奥嬉野 無名滝 公式サイト「2026年11月24日グランドオープンのお知らせ」（2026年11月16日確認）",
        url: "https://goten-resort.jp/mumeidaki/news/1/"
      },
      {
        label: "奥嬉野 無名滝 公式サイト「ザ・フォールズスイート」（2026年11月16日確認）",
        url: "https://goten-resort.jp/mumeidaki/falls-suite/"
      }
    ],
    sourcesCheckedAt: "2026-11-16",
    heroAlt: "奥嬉野 無名滝のタイトルカード"
  },
  {
    slug: "yudokoro-minori-iifuro-thanks-2026",
    searchTitle: "湯どころみのりのいい風呂の日 秋の感謝祭｜2026年11月20〜26日、入浴料は平日800円",
    status: "published",
    category: "event",
    title: "買ったその日は入浴料が実質無料に。岐阜・湯どころみのりが「いい風呂の日 秋の感謝祭」を11月20日から開催、ゆず湯も登場",
    lead: "岐阜県岐南町のお風呂とサウナのエンタメ施設「湯どころみのり」が、11月26日（木）の「いい風呂の日」を記念して「いい風呂の日 秋の感謝祭」を2026年11月20日（金）から26日（木）まで開催します。回数券の購入で入浴招待券がもらえる「特大みのりの日」、ゆず湯、新しいシャンプーの登場と、7日間の企画が並びます。運営会社・楽久屋のプレスリリースと公式サイトをもとに整理しました。",
    publishedAt: "2026-11-16",
    updatedAt: "2026-11-16",
    prefecture: "岐阜県",
    facilityIds: [
      "manual-gifu-yudokoro-minori"
    ],
    eventEndDate: "2026-11-26",
    points: [
      "2026年11月20日（金）〜26日（木）の7日間開催。11月26日は「いい風呂の日」",
      "11月21日（土）〜23日（月）は「特大みのりの日」。回数券（10枚綴り・7,400円）購入で入浴招待券1枚プレゼント",
      "11月24日（火）〜26日（木）は男女浴場でゆず湯を実施。12月の冬至を前に一足早く",
      "タワーサウナは96℃（女性86℃）設定で、オートロウリュは1分に1度。水風呂は12℃の冷水風呂など3種",
      "入浴料は平日800円・土日祝900円。名鉄「岐南」駅から徒歩1分、駐車場200台"
    ],
    body: [
      {
        type: "p",
        text: "岐阜県羽島郡岐南町の「湯どころみのり」は、天然温泉と岩盤浴、サウナを備えたお風呂とサウナのエンタメ施設です。今回の感謝祭は、11月26日の「いい風呂の日」を記念して11月20日（金）から26日（木）まで開催されます。企画の柱は3つ。新しいシャンプー「SILLAGE～シアージュ～」の登場、回数券購入で入浴招待券がもらえる「特大みのりの日」、そしてゆず湯です。期間中はみのり食堂のお得なメニューやお子様へのソフトクリームプレゼントも用意されています。"
      },
      {
        type: "h2",
        text: "7日間の感謝祭――3つの目玉企画"
      },
      {
        type: "p",
        text: "まず11月20日（金）から登場するのが、アルガンオイルとアミノ酸を配合したノンシリコンのボタニカルシャンプーセット「SILLAGE～シアージュ～」です。シリコンを含まず、弱酸性の低刺激アミノ酸配合でしっとりとした洗いあがりに。モロッコ原産のアルガンツリーから採れる希少なアルガンオイルの保湿力と抗酸化作用で、肌荒れや炎症をやわらげる効果が期待できると紹介されています。柑橘系の爽やかで優しい香りが浴場に広がります。"
      },
      {
        type: "h2",
        text: "「特大みのりの日」は回数券で招待券つき"
      },
      {
        type: "p",
        text: "11月21日（土）から23日（月）の3日間は「特大みのりの日」です。毎月3日に実施されている「みのりの日」が3日連続で開催される形で、回数券（10枚綴り・7,400円）を購入すると入浴招待券が1枚プレゼントされます。もらった招待券をその日利用すると、実質その日は入浴料が無料になるという大感謝企画です。招待券の利用条件など、詳しい内容は施設の案内で確認してください。"
      },
      {
        type: "h2",
        text: "ゆず湯と、サウナ環境――96℃のタワーサウナと3種の水風呂"
      },
      {
        type: "p",
        text: "11月24日（火）から26日（木）の3日間は、男女浴場の「彩りの湯」でゆず湯が実施されます。12月の冬至にゆず湯に入るのは、邪気を払い無病息災を願う日本の伝統的な慣習。少し早い冬至の湯で、血行促進と心身の癒やしを、とプレスリリースは説明しています。"
      },
      {
        type: "p",
        text: "みのりのサウナ環境も見どころです。タワーサウナは96℃設定（女性は86℃設定）の高温設定ながら、希少な湿式サウナストーブを採用。1分間に一度、熱されたサウナストーンに水が噴射されるオートロウリュで、室内は高温多湿の熱された空気が対流します。男性浴場にはセルフロウリュのできるフィンランド式サウナ、女性浴場にはよもぎスチームを足湯に浸かりながら楽しめる足湯スチームサウナもあります。"
      },
      {
        type: "p",
        text: "水風呂は男女ともに3種。12℃設定の冷水風呂、初心者にも入りやすい水温の涼水風呂、岐阜の清流の原水をそのままかけ流す天然地下水かけ流しバイブラ水風呂です。岩盤浴は全5室で、ミュージックロウリュサウナ、セルフロウリュサウナ、アロマ岩盤浴、セラミック岩盤浴、氷点下の室内でクールダウンできるアイスルームが並びます。"
      },
      {
        type: "table",
        caption: "感謝祭の企画スケジュール（運営会社の発表）",
        head: [
          "期間",
          "企画",
          "内容"
        ],
        rows: [
          [
            "11月20日（金）〜",
            "SILLAGE～シアージュ～登場",
            "アルガンオイル・アミノ酸配合のノンシリコンボタニカルシャンプーセットが浴場に登場"
          ],
          [
            "11月21日（土）〜23日（月）",
            "特大みのりの日",
            "回数券（10枚綴り・7,400円）購入で入浴招待券1枚プレゼント。当日利用で実質入浴料無料"
          ],
          [
            "11月24日（火）〜26日（木）",
            "ゆず湯",
            "男女浴場「彩りの湯」でゆず湯を実施"
          ]
        ]
      },
      {
        type: "h2",
        text: "料金とアクセス――朝6時から深夜まで"
      },
      {
        type: "p",
        text: "湯どころみのりの温泉は、池田山弓削寺より湧き出る天然温泉「いけだゆげ温泉」。泉質は低張性弱アルカリ性低温泉で、無色透明ながら重曹成分を多く含み、皮膚を滑らかスベスベにすると紹介されています。営業時間は6:00〜24:00で、定休日は偶数月の第2火曜日です。入浴料は大人・平日800円、土日祝900円。岩盤浴は入浴料込みで平日1,350円、土日祝1,400円です。"
      },
      {
        type: "p",
        text: "アクセスは名鉄名古屋本線「岐南」駅から徒歩1分。駐車場は200台です。館内には1階・2階それぞれに大型休憩ラウンジがあり、休憩ラウンジには3,000冊のコミック、1階の「みのり食堂」ではお好み焼きやもんじゃ焼きなどの鉄板メニューも楽しめます。住所は岐阜県羽島郡岐南町下印食2-60-1、電話は058-275-2614です。"
      },
      {
        type: "factbox",
        title: "湯どころみのりの基本情報（公式・プレスリリース）",
        rows: [
          {
            label: "所在地",
            value: "〒501-6018 岐阜県羽島郡岐南町下印食2-60-1"
          },
          {
            label: "感謝祭の期間",
            value: "2026年11月20日（金）〜26日（木）"
          },
          {
            label: "営業時間",
            value: "6:00〜24:00"
          },
          {
            label: "定休日",
            value: "偶数月の第2火曜日"
          },
          {
            label: "入浴料",
            value: "大人 平日800円／土日祝900円"
          },
          {
            label: "アクセス",
            value: "名鉄名古屋本線「岐南」駅より徒歩1分、駐車場200台"
          }
        ]
      }
    ],
    caution: "感謝祭の各企画は期間が異なります。招待券の利用条件やゆず湯の実施時間など、詳しくは施設の案内で確認してください。",
    action: "公式サイトと運営会社の発表で、感謝祭の最新情報と営業時間を確認してください。",
    sources: [
      {
        label: "株式会社楽久屋 プレスリリース「湯どころみのり いい風呂の日 秋の感謝祭」（@Press、2026年11月16日確認）",
        url: "https://www.atpress.ne.jp/news/646690"
      },
      {
        label: "湯どころみのり 公式サイト（2026年11月16日確認）",
        url: "https://yudocoro-minori.com/"
      }
    ],
    sourcesCheckedAt: "2026-11-16",
    heroAlt: "湯どころみのり 秋の感謝祭のタイトルカード"
  },
  {
    slug: "yunessun-iifuro-special-day-2026",
    searchTitle: "箱根小涌園ユネッサンのいい風呂の日｜2026年11月26日限定、入場料は大人1,126円",
    status: "published",
    category: "event",
    title: "通常2,500円が1,126円に。箱根小涌園ユネッサン、11月26日「いい風呂の日」限定で入場料が半額以下に",
    lead: "2026年11月26日（木）の「いい風呂の日」に、箱根小涌園ユネッサンが1日限りの特別キャンペーン「いい風呂の日 SPECIAL DAY 2026」を開催します。水着で遊べる温泉「ユネッサン」と本格日帰り温泉「元湯 森の湯」の入場料が、それぞれ大人1,126円・こども500円に。ユネッサンの通常料金は大人2,500円ですから、半額以下の特別価格です。アヒルのおもちゃが大集合する変わり湯や、サウナイベント後のイオンウォーター配布、先着100名への限定タオルも。藤田観光のプレスリリースと公式サイトをもとに整理しました。",
    publishedAt: "2026-11-18",
    updatedAt: "2026-11-18",
    prefecture: "神奈川県",
    facilityIds: [
      "manual-kanagawa-yunessun"
    ],
    eventEndDate: "2026-11-26",
    points: [
      "2026年11月26日（木）「いい風呂の日」限定。ユネッサン（水着エリア）と元湯 森の湯の各入場料が大人1,126円・こども500円に",
      "ユネッサンの通常料金は大人2,500円・こども1,400円。特別価格は前売券の事前購入が必要で数量限定",
      "屋内エリア「トルコ風ハマム」の季節の変わり湯「スノーファンタジー風呂」にアヒルのおもちゃが大集合。バニラの香り、10:00〜18:00",
      "ドライサウナ「フィンランドバス」のサウナイベント終了後にポカリスエット イオンウォーター300mlを配布。11:30頃と14:30頃",
      "「ハコネコ ボザッピィ」の限定オリジナルタオルを両施設合計で先着100名にプレゼント。4階総合フロントで10:00〜"
    ],
    body: [
      {
        type: "p",
        text: "2026年11月26日は「いい風呂の日」。しかも2026年は「026（おふろ）の年」――そんな記念日に、箱根小涌園ユネッサンが1日限りの特別キャンペーン「いい風呂の日 SPECIAL DAY 2026」を開きます。水着で遊べる温泉「ユネッサン」と本格日帰り温泉「元湯 森の湯」の入場料が、それぞれ大人1,126円・こども500円になる前売券を販売します。ユネッサンの通常入場料は大人2,500円ですから、半額以下の特別価格です。さらにアヒルのおもちゃが大集合する変わり湯や、サウナイベント後のイオンウォーター配布、先着100名への限定タオルプレゼントも用意されています。藤田観光の発表をもとに、1日限りのお得な内容を整理しました。"
      },
      {
        type: "h2",
        text: "「1126（イイフロ）」の語呂合わせ。2施設とも大人1,126円に"
      },
      {
        type: "p",
        text: "キャンペーンの柱は、11月26日（木）限定の特別価格です。対象は水着で遊べる温泉「ユネッサン」（水着エリア）と、本格日帰り温泉「元湯 森の湯」（温泉エリア）の2施設。それぞれの入場料が「1126（イイフロ）」の語呂合わせにちなみ、大人（中学生以上）1,126円、こども（3歳～）500円になります。ユネッサンの通常入場料は大人2,500円（税込）、こども1,400円（税込）で、特別価格は大人の通常料金の半額以下です。利用には事前購入の前売券が必要で、購入は専用URLから行います。各種数量限定・完売次第終了で、購入後の変更・キャンセルはできません。他の割引との併用もできません。"
      },
      {
        type: "h2",
        text: "アヒルが大集合する「スノーファンタジー風呂」"
      },
      {
        type: "p",
        text: "この日だけの特別企画として、季節の変わり湯「スノーファンタジー風呂」が登場します。会場はユネッサンの屋内エリア「トルコ風ハマム」。湯船にはアヒルのおもちゃが大集合し、バニラの香りが広がるといいます。開催時間は10:00〜18:00で、11月26日（木）の1日限り。冬の訪れを前にした季節の変わり湯で、いつもとはひと味違うバスタイムが楽しめます。なお、スノーファンタジー風呂の利用にはユネッサン（水着エリア）の入場料金が必要です。"
      },
      {
        type: "h2",
        text: "サウナイベントのあとはイオンウォーター、先着100名には限定タオル"
      },
      {
        type: "p",
        text: "サウナ好きが見逃せないのが、ドライサウナ「フィンランドバス」での企画です。屋外エリアのフィンランドバスで開かれるサウナイベントの終了後、大塚製薬「ポカリスエット イオンウォーター」300mlが配布されます。配布時間は11:30頃と14:30頃の2回で、数量限定・なくなり次第終了。サウナで大量の汗をかいた前後の水分補給に、体液に近いイオン（電解質）バランスのイオンウォーターを、とプレスリリースは呼びかけています。"
      },
      {
        type: "p",
        text: "さらにこの日だけの記念品として、ユネッサンの公式キャラクター「ハコネコ ボザッピィ」をデザインした「いい風呂の日限定オリジナルタオル」が、両施設合計で先着100名にプレゼントされます。配布場所は箱根小涌園ユネッサン4階の総合フロントで、配布時間は10:00〜なくなり次第終了。配布対象は当日ユネッサンまたは元湯 森の湯を利用したお客さまです。"
      },
      {
        type: "table",
        caption: "ユネッサン（水着エリア）の入場料（藤田観光の発表）",
        head: [
          "区分",
          "特別価格（11月26日限定・前売券）",
          "通常料金"
        ],
        rows: [
          [
            "大人（中学生以上）",
            "1,126円",
            "2,500円（税込）"
          ],
          [
            "こども（3歳～）",
            "500円",
            "1,400円（税込）"
          ]
        ]
      },
      {
        type: "h2",
        text: "行く前に知っておきたいこと――前売券と25周年のユネッサン"
      },
      {
        type: "p",
        text: "特別価格での入場には、事前の前売券購入が必須です。購入は専用URLからで、数量限定のため完売次第終了。購入後の変更・キャンセルはできない点に注意してください。当日は限定タオルの配布が10:00から、スノーファンタジー風呂が10:00〜18:00、イオンウォーターの配布が11:30頃と14:30頃と、時間帯が分かれています。お目当ての企画がある場合は、時間を確かめてから出かけましょう。"
      },
      {
        type: "p",
        text: "箱根小涌園ユネッサンは、2001年に開業した全天候型の温泉テーマパークです。2023年に開業以来最大規模のリニューアルを行い、2026年1月1日に開業25周年を迎えました。自家源泉から湧き出る豊富な温泉を生かし、複合体験リゾート施設としてさまざまなコンテンツを展開しています。所在地は神奈川県足柄下郡箱根町ニノ平1297。運営は藤田観光です。"
      },
      {
        type: "factbox",
        title: "いい風呂の日 SPECIAL DAY 2026の基本情報（公式）",
        rows: [
          {
            label: "開催日",
            value: "2026年11月26日（木）1日限り"
          },
          {
            label: "会場",
            value: "箱根小涌園ユネッサン（水着エリア）／元湯 森の湯（温泉エリア）"
          },
          {
            label: "特別価格",
            value: "大人1,126円／こども500円（前売券・事前購入必須）"
          },
          {
            label: "所在地",
            value: "神奈川県足柄下郡箱根町ニノ平1297"
          },
          {
            label: "運営",
            value: "藤田観光株式会社"
          },
          {
            label: "公式サイト",
            value: "https://www.yunessun.com/"
          }
        ]
      }
    ],
    caution: "特別価格での入場には事前の前売券購入が必須です。数量限定・完売次第終了で、購入後の変更・キャンセルはできません。イオンウォーターと限定タオルも数量限定です。最新情報は公式サイトで確認してください。",
    action: "公式サイトと藤田観光のプレスリリースで、前売券の購入方法と当日の企画を確認してください。",
    sources: [
      {
        label: "藤田観光株式会社 プレスリリース「箱根小涌園ユネッサン いい風呂の日 SPECIAL DAY 2026」（PR TIMES、2026年11月18日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000001245.000001368.html"
      },
      {
        label: "箱根小涌園ユネッサン 公式サイト（2026年11月18日確認）",
        url: "https://www.yunessun.com/"
      }
    ],
    sourcesCheckedAt: "2026-11-18",
    heroAlt: "箱根小涌園ユネッサン いい風呂の日 SPECIAL DAY 2026のタイトルカード"
  },
  {
    slug: "hadano-yukaraku-refresh-open-2026",
    searchTitle: "ととのいの郷 秦野湯花楽のリフレッシュオープン｜2026年11月17日、アウフグースは4回から8回",
    status: "published",
    category: "renewal",
    title: "アウフグースが4回から8回に倍増。秦野湯花楽が11月17日リフレッシュオープン、雪見だいふくの湯と150円モーニングも",
    lead: "神奈川県秦野市の温浴施設「ととのいの郷 秦野湯花楽」が、2026年11月17日（火）にリフレッシュオープンしました。テーマは「日頃の感謝を、熱波と癒やしで恩返し。」。アウフグースは通常の4回から期間限定で8回に増回され、11月17日からは「雪見だいふくの湯」も登場。食事処の新メニューや150円のモーニングサービスも始まります。運営会社・レンブラントホテルズアンドリゾーツのプレスリリースと公式サイトをもとに、リフレッシュの内容を整理しました。",
    publishedAt: "2026-11-18",
    updatedAt: "2026-11-18",
    prefecture: "神奈川県",
    facilityIds: [
      "si-2323"
    ],
    points: [
      "2026年11月17日（火）にリフレッシュオープン。テーマは「日頃の感謝を、熱波と癒やしで恩返し。」",
      "アウフグースを通常4回から期間限定で8回に増回。11月17日は男性サウナで19:00〜23:00に30分ごと開催",
      "11月17日から「雪見だいふくの湯」を提供。11月はいい風呂月間で週替わり薬湯も実施",
      "生ビール（中）が730円→480円、瓶ビールが830円→680円に。期間は11月17日〜12月25日",
      "土日祝限定のモーニングサービスを開始。パン2個とコーヒー1杯のセットが150円（10時まで）"
    ],
    body: [
      {
        type: "p",
        text: "神奈川県秦野市平沢の温浴施設「ととのいの郷 秦野湯花楽」が、2026年11月17日（火）にリフレッシュオープンしました。運営するレンブラントホテルズアンドリゾーツは、今回のリフレッシュオープンを「日頃ご利用いただいているお客様への感謝を込めた」ものと位置づけ、テーマを「日頃の感謝を、熱波と癒やしで恩返し。」と掲げています。お風呂やサウナのサービスの拡充、アウフグースイベントの拡充、レストランの新メニュー導入、モーニングサービスの開始と、施設全体の楽しみ方が見直されました。"
      },
      {
        type: "h2",
        text: "目玉はアウフグースの増回――4回から8回に"
      },
      {
        type: "p",
        text: "リフレッシュオープンの目玉は、アウフグースの増回です。通常4回開催しているアウフグースを、期間限定で8回に増やします。リフレッシュオープン初日の11月17日は男性サウナで19時から23時まで30分ごとに開催。11月18日から20日はスタッフロウリュウが行われます。日頃の感謝を込めて、いつも以上に熱いおもてなしを届ける、とプレスリリースは説明しています。"
      },
      {
        type: "p",
        text: "湯花楽のサウナ環境も見どころです。男性のタワーサウナは100℃前後、女性は85℃前後。男性の極冷水風呂は8〜12℃、男女の備長炭水風呂は15℃前後、女性の穏冷水風呂は20℃前後と、温度の違う水風呂を選びながら「冷々交代浴」が楽しめます。お風呂は秦野市唯一の薬湯炭酸泉をはじめ7種類。名水百選に選ばれた「秦野の名水」の水風呂も自慢です。施設はニフティ温泉百名湯2026の認定施設でもあります。"
      },
      {
        type: "h2",
        text: "2階着衣サウナ「totonoi」も毎日アウフグース"
      },
      {
        type: "p",
        text: "2階の着衣サウナ「totonoi」エリアも充実しました。リフレッシュオープン期間中の11月17日から23日まで、毎日20時30分にアウフグースを開催します。2階エリアは有料で、入館料とは別に平日700円・土日祝900円の利用料が必要です。1階とは異なる楽しみ方ができる2階エリアで、特別なサウナ体験を届ける、としています。2階のサウナストーブも更新され、より発汗と爽快感のあるアウフグースやセルフロウリュウが楽しめるサウナに生まれ変わった、と公式サイトは紹介しています。"
      },
      {
        type: "p",
        text: "2階エリアにはアメジストサウナ（約70〜80℃）や黄土サウナ（約60℃）など4つのサウナがあり、漫画雑誌4万冊（電子書籍含む）や無料ドリンクバー、休憩スペースも備えています。男女一緒にアウフグースを楽しめるのも2階エリアの特徴です。"
      },
      {
        type: "table",
        caption: "リフレッシュオープンの主な企画（運営会社の発表）",
        head: [
          "企画",
          "内容",
          "期間"
        ],
        rows: [
          [
            "アウフグース増回",
            "通常4回→期間限定8回。11月17日は男性サウナで19:00〜23:00に30分ごと",
            "リフレッシュオープン期間中"
          ],
          [
            "雪見だいふくの湯",
            "11月17日から提供。11月はいい風呂月間で週替わり薬湯も",
            "11月17日〜"
          ],
          [
            "2階「totonoi」アウフグース",
            "毎日20:30に開催（有料エリア）",
            "11月17日〜23日"
          ],
          [
            "ビール特別価格",
            "生ビール（中）730円→480円、瓶ビール830円→680円",
            "11月17日〜12月25日"
          ],
          [
            "モーニングサービス",
            "土日祝限定、パン2個＋コーヒー1杯150円（10時まで）",
            "開始"
          ]
        ]
      },
      {
        type: "h2",
        text: "食もパワーアップ――ラーメン、ジェラート、期間限定ビール価格"
      },
      {
        type: "p",
        text: "お風呂やサウナのあとのお楽しみであるお食事処も、リフレッシュオープンに合わせてパワーアップしました。好評企画「ラーメングランプリ」の第2弾がスタートし、新たに3種類のラーメンが販売されます。ジェラートワールドカップでアジア優勝したパティシエが手掛けるジェラート4種類の販売も開始。お風呂上がりやサウナ後のデザートとして楽しめます。"
      },
      {
        type: "p",
        text: "さらにリフレッシュオープンを記念して、生ビールと瓶ビールが期間限定の特別価格で提供されます。生ビール（中）は通常730円（税込）→480円（税込）、瓶ビールは通常830円（税込）→680円（税込）。実施期間は2026年11月17日から12月25日までです。"
      },
      {
        type: "h2",
        text: "150円モーニングと、行く前に知っておきたい基本情報"
      },
      {
        type: "p",
        text: "今回のリフレッシュオープンでは、新たに土日祝日限定のモーニングサービス（10時まで）も始まりました。パン2個とコーヒー1杯のセットを150円（税込）で販売します。朝のお風呂やサウナと組み合わせて、気軽に朝食が楽しめます。プレスリリースは「朝から湯花楽」という新しい過ごし方を提案しています。土日祝の朝風呂は7:00〜9:00の入館で入館料が100円引きになる特典もあります。"
      },
      {
        type: "p",
        text: "施設の基本情報も押さえておきましょう。入館料は一般が平日980円・土日祝1,150円、会員が平日880円・土日祝1,050円、お子様は300円です。営業時間は平日9:00〜24:00、土日祝7:00〜24:00（最終入店23:30）で、年中無休。住所は神奈川県秦野市平沢295-2で、駐車場は100台。キッズイベントも用意されています。"
      },
      {
        type: "factbox",
        title: "ととのいの郷 秦野湯花楽の基本情報（公式・プレスリリース）",
        rows: [
          {
            label: "所在地",
            value: "〒257-0015 神奈川県秦野市平沢295-2"
          },
          {
            label: "リフレッシュオープン",
            value: "2026年11月17日（火）"
          },
          {
            label: "営業時間",
            value: "平日9:00〜24:00／土日祝7:00〜24:00（最終入店23:30）"
          },
          {
            label: "定休日",
            value: "年中無休"
          },
          {
            label: "入館料",
            value: "一般 平日980円／土日祝1,150円"
          },
          {
            label: "電話",
            value: "0463-84-4126"
          }
        ]
      }
    ],
    caution: "アウフグースの増回や2階エリアのアウフグース開催は期間限定です。2階着衣サウナ「totonoi」は有料エリアで、入館料とは別に利用料が必要です。ビールの特別価格は2026年12月25日まで。最新情報は公式サイトで確認してください。",
    action: "公式サイトと運営会社の発表で、リフレッシュオープン期間中のイベント時間と料金を確認してください。",
    sources: [
      {
        label: "株式会社レンブラントホテルズアンドリゾーツ プレスリリース「ととのいの郷 秦野湯花楽 リフレッシュオープン」（PR TIMES、2026年11月18日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000009.000107248.html"
      },
      {
        label: "ととのいの郷 秦野湯花楽 公式サイト（2026年11月18日確認）",
        url: "https://hadano-yukaraku.com/"
      }
    ],
    sourcesCheckedAt: "2026-11-18",
    heroAlt: "ととのいの郷 秦野湯花楽 リフレッシュオープンのタイトルカード"
  },
  {
    slug: "core-sauna-hiroshima-opening",
    searchTitle: "CORE SAUNA ANAクラウンプラザホテル広島店のオープン｜2026年11月24日、広島初の没入型サウナ",
    status: "published",
    category: "opening",
    title: "7℃のシングル水風呂と星空の休憩空間。広島初の没入型サウナ「CORE SAUNA」がANAクラウンプラザホテル広島に11月24日誕生",
    lead: "広島市中区のANAクラウンプラザホテル広島6階に、没入型サウナ「CORE SAUNA ANAクラウンプラザホテル広島店」が2026年11月24日（火）にオープンします。大阪・仙台に続く4店舗目で、広島県内は初出店。3種のサウナ室、7℃・15℃・24℃の水風呂、高濃度炭酸泉、星空の休憩空間を備え、同じフロアの24時間ジムとあわせて「鍛える→温める→休む」を提案する施設です。運営会社・アイグラングループの発表をもとに、施設の中身を整理しました。",
    publishedAt: "2026-11-19",
    updatedAt: "2026-11-19",
    prefecture: "広島県",
    facilityIds: [
      "manual-hiroshima-core-sauna-anacrowne"
    ],
    points: [
      "2026年11月24日（火）にANAクラウンプラザホテル広島6階へオープン。大阪・仙台に続く4店舗目で広島県内は初出店",
      "サウナ室は3種。大サウナ「HALL」、ヴィヒタ香る小サウナ「STILL」、海底を思わせるミストサウナ「BLUE」",
      "水風呂は7℃・15℃・24℃の3種を用意。38℃の高濃度炭酸泉（1300ppm）も備える",
      "営業時間は全日12:00〜24:00（最終受付23:00）。男性専用施設で、同じ6階には24時間営業のエニタイムフィットネス",
      "オープン前の11月22日（日）・23日（月・祝）には無料のプレオープンイベントを予定（公式Instagramの案内）"
    ],
    body: [
      {
        type: "p",
        text: "広島市中区中町のANAクラウンプラザホテル広島6階に、没入型サウナ「CORE SAUNA ANAクラウンプラザホテル広島店」が2026年11月24日（火）にオープンします。運営するのは、エニタイムフィットネスをFC展開するアイグラングループ。大阪府の堺東駅前店・江坂御堂筋店、宮城県の仙台宮城野店に続く4店舗目で、広島県内では初めての出店です。同じ6階には同グループが運営する24時間営業のエニタイムフィットネスがあり、トレーニングとサウナをひとつのフロアでつなぐ都市型ウェルネス施設として誕生します。"
      },
      {
        type: "h2",
        text: "「鍛える→温める→休む」。ボディコンディショニングという考え方"
      },
      {
        type: "p",
        text: "CORE SAUNAは「今までの『ととのうサウナ』から『カラダの未来を設計するサウナへ』」を掲げ、ボディコンディショニングを目的として設計されたサウナです。エニタイムフィットネスで鍛えたあと、サウナで温め、水風呂で冷やし、休憩空間で休む。運動後のリカバリーや心身のリフレッシュができる新しいウェルネス施設として、非日常の「没入空間」を提供する、と運営会社は説明しています。"
      },
      {
        type: "p",
        text: "同社が定義するラグジュアリーは「豪華だから高級」ではなく、「自分に最適化されているから贅沢」というもの。忙しいビジネスパーソンや出張者が、都市の中心で自分のコンディションと向き合える場を目指します。公式サイトによれば、内部は暗めの照明と黒石・金属・ガラスといった重厚感のある素材で構成され、光・音・香り・温度の演出を組み合わせた五感で感じる空間づくりが特徴です。"
      },
      {
        type: "h2",
        text: "サウナ室は3種――HALL、STILL、BLUE"
      },
      {
        type: "p",
        text: "サウナ室は性格の異なる3種類です。大サウナ「HALL」は会話OKで、仲間と体験を共有できる大きなサウナ室。小サウナ「STILL」はヴィヒタ（白樺の枝葉）の香る静かな部屋で、会話NG、自分と向き合う時間のための空間です。オートロウリュにも対応します。ミストサウナ「BLUE」は海底をイメージした照明と内装で、洞窟から海底へ誘うような幻想的な空間を演出します。"
      },
      {
        type: "table",
        caption: "CORE SAUNA ANAクラウンプラザホテル広島店の主な設備（運営会社の発表・公式サイト）",
        head: [
          "設備",
          "内容"
        ],
        rows: [
          [
            "HALL（大サウナ室）",
            "会話OK。仲間と体験を共有できる大サウナ室"
          ],
          [
            "STILL（小サウナ室）",
            "ヴィヒタの香り、会話NG。オートロウリュ対応"
          ],
          [
            "BLUE（ミストサウナ）",
            "海底をイメージした照明・内装のミストサウナ"
          ],
          [
            "水風呂（DEPTH）",
            "7℃・15℃・24℃の3種。ウルトラファインバブル使用"
          ],
          [
            "高濃度炭酸泉",
            "38℃・1300ppm"
          ],
          [
            "FLOAT（休憩空間）",
            "星空の照明とアンビエントな音楽、アロマが広がる休憩エリア"
          ],
          [
            "MUSCLE MIRROR",
            "全身の筋肉を確認できる八面鏡"
          ]
        ]
      },
      {
        type: "h2",
        text: "水風呂は7℃・15℃・24℃。好みの冷たさを選べる"
      },
      {
        type: "p",
        text: "水まわりの充実も目玉です。水風呂は水温の異なる3種類（7℃、15℃、24℃）を用意し、その日のコンディションや好みに合わせて入り方を選べます。7℃はいわゆるシングルと呼ばれる一桁台の水温で、しっかり冷やしたい人のための一槽です。水風呂エリア「DEPTH」ではウルトラファインバブルを使用し、温度や色の異なる浴槽でそれぞれの「ととのい」を演出します。温まり直しには38℃の高濃度炭酸泉（1300ppm）も使えます。"
      },
      {
        type: "p",
        text: "休憩空間「FLOAT」は、星空の照明空間に音と香りが広がる「ととのいエリア」。サウナと水風呂のあとに、余韻に浸るための場所です。さらに全身の筋肉を確認できる八面鏡「MUSCLE MIRROR」も設置され、同じフロアのジムで鍛える人とサウナで回復する人、両方の動線を意識した設備構成になっています。"
      },
      {
        type: "h2",
        text: "オープン前には無料プレオープンも。基本情報を確認"
      },
      {
        type: "p",
        text: "オープンに先立ち、公式Instagramでは無料のプレオープン（内覧）イベントが案内されています。11月22日（日）は男性、23日（月・祝）は女性が対象で、時間は両日とも12:00〜22:00。水着とタオルの持参が必要で、館内の撮影も可能とされています。本オープン後は男性専用施設となるため、女性が館内を見られる貴重な機会です。参加方法などの詳細は公式Instagramで確認してください。"
      },
      {
        type: "p",
        text: "営業時間は全日12:00〜24:00（最終受付23:00）。定休日やレディースデーの開催については、公式サイトまたはInstagramで確認するよう案内されています。広島の中心部、ホテルの6階という立地で、仕事帰りや出張の合間にも立ち寄れるサウナです。"
      },
      {
        type: "factbox",
        title: "CORE SAUNA ANAクラウンプラザホテル広島店の基本情報（運営会社の発表）",
        rows: [
          {
            label: "所在地",
            value: "〒730-0037 広島県広島市中区中町7-20 ANAクラウンプラザホテル広島6F"
          },
          {
            label: "オープン",
            value: "2026年11月24日（火）"
          },
          {
            label: "営業時間",
            value: "全日12:00〜24:00（最終受付23:00）"
          },
          {
            label: "施設区分",
            value: "男性専用施設"
          },
          {
            label: "運営",
            value: "アイグラングループ"
          }
        ]
      }
    ],
    caution: "男性専用施設です。定休日やレディースデーの開催は公式サイト・公式Instagramで確認してください。プレオープンイベントは水着・タオルの持参が必要です（公式Instagramの案内）。",
    action: "公式サイトと運営会社の発表で、オープン日と営業時間、プレオープンの参加方法を確認してください。",
    sources: [
      {
        label: "株式会社アイグランホールディングス プレスリリース「CORE SAUNA ANAクラウンプラザホテル広島店 11月24日オープン」（PR TIMES、2026年11月19日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000017.000056844.html"
      },
      {
        label: "CORE SAUNA 公式サイト（株式会社アイ・グラン・ソリューション、2026年11月19日確認）",
        url: "https://aigran-solution.jp/sauna/"
      },
      {
        label: "CORE SAUNA ANAクラウンプラザホテル広島店 公式Instagramのプレオープン案内（2026年11月19日確認）",
        url: "https://www.instagram.com/p/Df4O6RnycoK/"
      }
    ],
    sourcesCheckedAt: "2026-11-19",
    heroAlt: "CORE SAUNA ANAクラウンプラザホテル広島店 オープンのタイトルカード"
  },
  {
    slug: "soratomori-korpi-opening",
    searchTitle: "東道後のそらともり サウナスイートKORPIのオープン｜2026年11月21日、素泊まり72,400円から",
    status: "published",
    category: "opening",
    title: "1室限定、水深140cmの水風呂つき客室。音と香りに没入するサウナスイート「KORPI」が松山・東道後のそらともりに11月21日誕生",
    lead: "愛媛県松山市の複合温浴施設「東道後のそらともり」に、サウナスイート「KORPI（コルピ）」が2026年11月21日（土）にオープンします。客室は1室限定。音響特化型のレッドシダーサウナ、名水百選「杖ノ淵」の湧水を使う水深140cmの水風呂、天然温泉の露天風呂まで、すべてが約73㎡のプライベート空間に収まります。運営会社・そらともり株式会社の発表をもとに、客室の中身を整理しました。",
    publishedAt: "2026-11-19",
    updatedAt: "2026-11-19",
    prefecture: "愛媛県",
    facilityIds: [
      "st-ehime-3745"
    ],
    points: [
      "2026年11月21日（土）にオープン。客室は1室限定で、広さは約73㎡",
      "水風呂は名水百選「杖ノ淵」の湧水を使用し水深140cm。水中リクライニングベンチで半身浴もできる",
      "サウナは音響特化型のレッドシダー製。背もたれに屋久杉、オリジナルの音響反射板を設置",
      "宿泊料金は1室2名利用・素泊まり72,400円から。無料ミニバーと3つのオリジナルリチュアルを用意",
      "セルフロウリュはカモミールと自家栽培ハーブ。流れる音楽は音楽家・とくさしけんご氏のオリジナル楽曲"
    ],
    body: [
      {
        type: "p",
        text: "愛媛県松山市の複合温浴施設「東道後のそらともり」に、新しい宿泊客室「サウナスイート（KORPI）」が2026年11月21日（土）にオープンします。水深140cmの水風呂、音響特化型のレッドシダーサウナ、天然温泉の露天風呂を備えた客室で、用意されるのは1室だけ。サウナから水風呂、天然温泉、休息まで、すべてがプライベートな空間で完結する宿泊体験を届ける、と運営するそらともり株式会社は説明しています。"
      },
      {
        type: "h2",
        text: "「深い森」を客室に――KORPIという名前"
      },
      {
        type: "p",
        text: "「KORPI」はフィンランド語で「深い森」を意味します。レッドシダーの甘くやさしい香りに、カモミールのセルフロウリュや、自家栽培ハーブをじっくりと蒸すことで生まれる豊かな香りが重なり、森を思わせる空間を演出。背もたれには屋久杉を採用し、その独特の木目や質感によって、視覚からも森の世界観を表現しています。施設のコンセプトである「氣養生」にもつながる、五感で森に没入する客室です。"
      },
      {
        type: "p",
        text: "東道後のそらともりは、美肌の湯でもある天然温泉（アルカリ性単純泉・pH9.2）を大浴場や全30室の客室で楽しめる複合温浴施設。大浴場には男子サウナ「LUMO SAUNA」もありますが、KORPIは大浴場とは独立した、客室の中で完結するサウナ体験として新設されます。"
      },
      {
        type: "h2",
        text: "音響特化型レッドシダーサウナと、香りのセルフロウリュ"
      },
      {
        type: "p",
        text: "客室の中心は、音にこだわったレッドシダー製のサウナです。音響面では、音をさまざまな方向へ反射・拡散させるオリジナルの音響反射板を設置。さらに、日尾山の自然音を取り入れた、音楽家・とくさしけんご氏によるオリジナル楽曲「MUSIC FOR SORATOMORI」を採用しています。香りと音に包まれ、まるで深い森の中にいるかのような没入感あふれるサウナ体験を楽しめる、と発表しています。"
      },
      {
        type: "p",
        text: "ロウリュはセルフ式で、カモミールや自家栽培ハーブを使った香りの演出が用意されます。自分のペースで蒸気を上げられる客室専用サウナだからこそ、香りの重なりをゆっくり味わえる設計です。"
      },
      {
        type: "h2",
        text: "水深140cm。杖ノ淵の湧水に全身を沈める水風呂"
      },
      {
        type: "p",
        text: "サウナのあとは、頭上から水を浴びるガッシングシャワーを経て、名水百選「杖ノ淵」の湧水を使用した水風呂へ。水深は140cmあり、全身を深く沈める水浴ができます。さらに水中にはリクライニングベンチが設けられ、身体を預けてゆったりと半身浴を楽しむこともできます。外気浴マットレスや内気浴ベンチも備え、温冷交代浴から休息までの動線が客室の中で完結します。"
      },
      {
        type: "p",
        text: "仕上げは天然温泉の露天風呂。客室にはアロマスプレーを取り入れた「COLD BATH RITUAL」をはじめ、3つのオリジナルリチュアルが用意され、クラフトビールなどを自由に楽しめる無料ミニバーも備えています。"
      },
      {
        type: "table",
        caption: "サウナスイート（KORPI）の客室詳細（運営会社の発表）",
        head: [
          "項目",
          "内容"
        ],
        rows: [
          [
            "オープン日",
            "2026年11月21日（土）"
          ],
          [
            "客室数",
            "1室限定"
          ],
          [
            "客室面積",
            "約73㎡"
          ],
          [
            "宿泊料金",
            "1室2名利用・素泊まり 72,400円〜（1室あたり）"
          ],
          [
            "主な設備",
            "音響特化型レッドシダーサウナ、水風呂（水深140cm）、半身浴リクライニングベンチ、ガッシングシャワー、外気浴マットレス、天然温泉露天風呂、内気浴ベンチ、無料ミニバー、オリジナルサウナリチュアル"
          ]
        ]
      },
      {
        type: "h2",
        text: "予約前に知っておきたい基本情報"
      },
      {
        type: "p",
        text: "KORPIは宿泊専用の客室で、日帰り利用の設備ではありません。料金は1室あたり、2名利用・素泊まりで72,400円から。1室限定のため、週末などは早めの予約が前提になります。施設自体の営業時間は朝5時から深夜1時（24時札止）で、大浴場や他の客室とあわせた滞在も可能です。予約は公式サイトの予約ページから行えます。施設は「氣養生」をコンセプトに、天然温泉とサウナ、宿泊を組み合わせた滞在を提案しています。"
      },
      {
        type: "factbox",
        title: "東道後のそらともりの基本情報（公式・プレスリリース）",
        rows: [
          {
            label: "所在地",
            value: "愛媛県松山市南久米町3番地1"
          },
          {
            label: "営業時間",
            value: "朝5:00〜深夜1:00（24:00札止）"
          },
          {
            label: "温泉",
            value: "天然温泉（アルカリ性単純泉・pH9.2）"
          },
          {
            label: "電話",
            value: "089-970-1026"
          }
        ]
      }
    ],
    caution: "KORPIは宿泊専用の1室限定客室です。料金は1室あたり・素泊まりの目安で、利用日によって変わります。予約状況は公式サイトで確認してください。",
    action: "公式サイトと運営会社の発表で、KORPIの料金と空き状況を確認してください。",
    sources: [
      {
        label: "そらともり株式会社 プレスリリース「水深140cmの水風呂を客室に。サウナスイート『KORPI』が11月21日誕生」（PR TIMES、2026年11月19日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000027.000046658.html"
      },
      {
        label: "東道後のそらともり 公式サイト（2026年11月19日確認）",
        url: "https://soratomori.com/"
      }
    ],
    sourcesCheckedAt: "2026-11-19",
    heroAlt: "東道後のそらともり サウナスイート KORPI オープンのタイトルカード"
  },
  {
    slug: "sapporo-cabin-tsubaki-stamp-rally",
    searchTitle: "プレミアホテル-CABIN-札幌のサウナ×グルメ スタンプラリー｜2026年11月29日開始、5個で特典1つ",
    status: "published",
    category: "event",
    title: "スタンプ5個で入浴もランチも無料に。札幌の2ホテルを巡る「サウナ×グルメ スタンプラリー」が11月29日スタート",
    lead: "札幌のプレミアホテル-CABIN-札幌とプレミアホテル-TSUBAKI-札幌が、初のグループ共同企画「サウナ×グルメ スタンプラリー」を2026年11月29日（日）から開催します。対象3施設でスタンプを5個集めると、日帰り入浴や特選ランチなどの特典1つが無料に。CABINの男性サウナ「KUUMA SAUNA」は11月16日にリニューアルオープンしたばかりです。運営会社の発表をもとに、集め方と特典の条件を整理しました。",
    publishedAt: "2026-11-19",
    updatedAt: "2026-11-19",
    prefecture: "北海道",
    facilityIds: [
      "st-hokkaido-4588"
    ],
    eventEndDate: "2027-03-31",
    points: [
      "2026年11月29日（日）開始。スタンプ押印は2027年3月31日（水）まで、特典の利用は2027年5月31日（月）まで",
      "対象は3施設。CABIN札幌「ススキノの湯」と、TSUBAKI札幌の中国料理「美麗華」、日本料理「花城」",
      "スタンプ5個で特典1つが無料。日帰り入浴（タオル付き）、点心とつゆそばのセット、鰻ひつまぶしから選べる",
      "特典の利用条件は、5個のうちCABINの入浴1個以上と、TSUBAKIの飲食1個以上の押印が必要",
      "CABIN札幌の男性サウナ「KUUMA SAUNA」は2026年11月16日（月）にリニューアルオープン。壁に水をかける「ピラリンロウリュ」が名物"
    ],
    body: [
      {
        type: "p",
        text: "札幌の2つのホテルを巡るスタンプラリーが始まります。プレミアホテル-CABIN-札幌（CABIN札幌）と、グループホテルのプレミアホテル-TSUBAKI-札幌（TSUBAKI札幌）が共同で開催する「サウナ×グルメ スタンプラリー」で、開始は2026年11月29日（日）。本格的なサウナが人気のCABIN札幌で心身を解きほぐし、和洋中の多彩なレストランが評判のTSUBAKI札幌の美食を堪能してほしい、という想いから生まれた初のグループ共同企画です。"
      },
      {
        type: "h2",
        text: "CABINで「ととのう」、TSUBAKIで「味わう」"
      },
      {
        type: "p",
        text: "対象施設は3つ。CABIN札幌の天然温泉大浴場「ススキノの湯」と、TSUBAKI札幌の中国料理「美麗華（びれいか）」、日本料理「花城（はなぎ）」です。サウナの日と食事の日を分けても、サウナ後の食事「サウナ飯（サ飯）」として同じ日に楽しんでもよく、その日の気分に合わせて巡り方を選べます。スタンプカードは各施設で配布され、どなたでも参加できます。"
      },
      {
        type: "p",
        text: "CABIN札幌の「ススキノの湯」は、すすきのの都心にありながら、地下1,163mから汲み上げた自家源泉の天然温泉大浴場が特徴。TSUBAKI札幌は札幌市豊平区のリバーフロントに立つクラシック・ラグジュアリーホテルで、「美麗華」は点心師が作る点心で知られる本格中国料理店、「花城」は中庭を望むお座敷も備えた日本料理店です。"
      },
      {
        type: "h2",
        text: "スタンプの集め方と、5個でもらえる3つの特典"
      },
      {
        type: "p",
        text: "スタンプは対象施設の利用ごとに1個。CABIN札幌では「ススキノの湯」の日帰り入浴（大人1名分）の利用につき1個（宿泊者は対象外）、TSUBAKI札幌では「美麗華」または「花城」への来店につき金額を問わず1個が押印されます。別日の利用でも、利用の順番は問いません。押印期間は2027年3月31日（水）までです。"
      },
      {
        type: "table",
        caption: "スタンプ5個でもらえる特典（運営会社の発表）",
        head: [
          "特典",
          "施設",
          "内容"
        ],
        rows: [
          [
            "特典1",
            "CABIN札幌「ススキノの湯」",
            "日帰り入浴（バスタオル・フェイスタオル付き）"
          ],
          [
            "特典2",
            "TSUBAKI札幌「美麗華」",
            "点心とつゆそばのセット（ランチのみ）"
          ],
          [
            "特典3",
            "TSUBAKI札幌「花城」",
            "鰻ひつまぶし（ランチのみ）"
          ]
        ]
      },
      {
        type: "p",
        text: "スタンプが5個貯まったら、特典の中から好きなものを1つ無料で利用できます。引き換えは不要で、5個貯まったスタンプカードを持って利用したい施設へ行く仕組みです。特典の利用期間は2027年5月31日（月）まで。ただし条件があり、5個のうちCABIN札幌「ススキノの湯」の押印が1個以上、TSUBAKI札幌「美麗華」または「花城」の押印がどちらか1個以上必要です。片方のホテルだけでは特典に届かないので、両ホテルを巡るのが前提になります。"
      },
      {
        type: "h2",
        text: "リニューアルした男性サウナ「KUUMA SAUNA」"
      },
      {
        type: "p",
        text: "ラリーの開始に先立ち、CABIN札幌の男性サウナ「KUUMA SAUNA」が2026年11月16日（月）にリニューアルオープンしました。「熱」を意味するKUUMAは、4段の座面構成はそのままに、北海道産の松を使用した灼熱空間へと生まれ変わりました。段差による温度の違いから、自分好みの熱さを選んでじっくり体感できます。"
      },
      {
        type: "p",
        text: "名物は、札幌では珍しい「ウォーリュ」の継承です。スタッフが北海道産の松を柱状に加工して壁に取り付けた手作りの仕様で、壁に水をかけることで温度と湿度のバランスを保ちます。リニューアルを機に、フィンランド語で「柱」を意味する「Pilari」と「蒸気」を意味する「loyly」にちなみ、「ピラリンロウリュ」と名づけられました。女性サウナ「NOLLA SAUNA」は、照明を落とした静かな瞑想空間です。"
      },
      {
        type: "h2",
        text: "参加前に知っておきたい条件と営業時間"
      },
      {
        type: "p",
        text: "CABIN札幌「ススキノの湯」の日帰り入浴は13:30〜23:00（最終受付22:00）。TSUBAKI札幌の2店舗はランチ11:50〜14:30（ラストオーダー14:00、コースは13:30）、ディナー17:30〜21:00（ラストオーダー20:00、コースは19:30）です。特典のランチは両店ともランチタイムのみが対象なので、特典利用の日は時間帯に注意してください。"
      },
      {
        type: "factbox",
        title: "サウナ×グルメ スタンプラリーの概要（運営会社の発表）",
        rows: [
          {
            label: "押印期間",
            value: "2026年11月29日（日）〜2027年3月31日（水）"
          },
          {
            label: "特典利用期間",
            value: "2026年11月29日（日）〜2027年5月31日（月）"
          },
          {
            label: "対象施設",
            value: "CABIN札幌「ススキノの湯」／TSUBAKI札幌「美麗華」「花城」"
          },
          {
            label: "参加方法",
            value: "スタンプカードは各施設で配布。どなたでも参加可能"
          }
        ]
      }
    ],
    caution: "CABIN札幌のスタンプは日帰り入浴（大人）の利用が対象で、宿泊者は対象外です。特典の利用には、CABINとTSUBAKI両方のスタンプがそれぞれ1個以上必要です。特典ランチはランチタイムのみ対象です。",
    action: "運営会社の発表と各ホテルの公式サイトで、対象施設の営業時間と特典条件を確認してください。",
    sources: [
      {
        label: "株式会社ケン・ホテル＆リゾートホールディングス プレスリリース「札幌の2つのホテルを巡る『サウナ×グルメ スタンプラリー』を開催」（PR TIMES、2026年11月19日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000146.000012186.html"
      },
      {
        label: "プレミアホテル-CABIN-札幌 公式サイト（2026年11月19日確認）",
        url: "https://cabin.kenhotels.com/sapporo/"
      }
    ],
    sourcesCheckedAt: "2026-11-19",
    heroAlt: "札幌 サウナ×グルメ スタンプラリーのタイトルカード"
  },
  {
    slug: "ofurocafe-yusa-fuyugomori-2026",
    searchTitle: "おふろcafe yusaの冬ごもりイベント｜2026年11月16日〜2027年2月28日、3mのクリスマスツリー",
    status: "published",
    category: "event",
    title: "雪の山形で「冬ごもり」。おふろcafe yusaに3mの特大ツリーとクリスマス熱波が登場、2月28日まで",
    lead: "山形市黒沢温泉のおふろcafe yusaで、冬季限定イベント「ほっとひと息。ゆさで冬ごもり」が2026年11月16日（月）から2027年2月28日（日）まで開催中です。全長3メートルの特大クリスマスツリー、白樺アロマのサウナガーデン、12月の6日間限定「MUSIC熱波」、山形の冬の味覚を集めた限定メニューなど、雪国の冬を楽しむ企画がそろいます。運営会社・旅館古窯の発表をもとに内容を整理しました。",
    publishedAt: "2026-11-19",
    updatedAt: "2026-11-19",
    prefecture: "山形県",
    facilityIds: [
      "si-yamagata-59449"
    ],
    eventEndDate: "2027-02-28",
    points: [
      "開催期間は2026年11月16日（月）から2027年2月28日（日）。館内には全長3メートルの特大クリスマスツリーを設置",
      "サウナガーデンのアロマは「白樺」に変更。男女一緒に楽しめる山形最大級の大型サウナ室は収容30人以上",
      "「MUSIC熱波」は12月5日・6日・12日・13日・19日・20日の6日間限定。熱波師がクリスマスバージョンの衣装で登場",
      "12月16日（水）から25日（金）は周年祭を同時開催。12月20日（日）にはパフォーマーによる特別パフォーマンスも",
      "冬限定メニューは舟形マッシュルームのビスマルクピザ1,680円、ツリー抹茶ラテ800円など地産地消づくし"
    ],
    body: [
      {
        type: "p",
        text: "山形県山形市の黒沢温泉にある「おふろcafe yusa」で、冬季限定イベント「ほっとひと息。ゆさで冬ごもり」が始まりました。期間は2026年11月16日（月）から2027年2月28日（日）まで。運営する株式会社旅館古窯は、冬場の冷えや自律神経のケアとして関心が高まる「温活」に着目し、雪深く寒さの厳しい山形だからこそ、温泉とサウナで身体の芯から温まる「おこもりスタイル」を提案する、としています。"
      },
      {
        type: "h2",
        text: "雪国の冬を楽しむ「おこもり温活」という提案"
      },
      {
        type: "p",
        text: "期間中の館内は、白いポンポンや煌めく電飾で装飾され、全長3メートルの特大クリスマスツリーが出迎えます。おふろcafe yusaは、長時間滞在型温浴ブランド「おふろcafe」として東北初の施設で、コンセプトは「果樹園×クラフト×カフェ」。温泉やサウナに加え、カフェレストランやワークショップまで、館内で一日を過ごせる造りが「冬ごもり」の舞台になります。"
      },
      {
        type: "p",
        text: "お風呂やサウナ上がりには、2種の特製デトックスウォーターも用意されます。甘酸っぱい「いちご＆ミント」と、シャキッと巡りを高める「レモン＆グレープフルーツ」。冬のご褒美感と爽快感を両立させた、と発表しています。"
      },
      {
        type: "h2",
        text: "白樺アロマと、6日間限定の「MUSIC熱波」"
      },
      {
        type: "p",
        text: "男女一緒に利用できるサウナガーデンでは、期間中、サウナアロマが「白樺」のオイルに変更されます。森林浴のような深いリフレッシュ効果を提供する、としています。サウナガーデンは収容人数30人以上の山形最大級の大型サウナ室で、ドイツ製のサウナストーブ「EOS Zeus／Zeus L」を採用。サウナストーンに水をかけて蒸気を発生させるセルフロウリュも楽しめます。"
      },
      {
        type: "p",
        text: "さらに12月5日（土）・6日（日）・12日（土）・13日（日）・19日（土）・20日（日）の計6日間限定で、熱波師がクリスマスバージョンの衣装で登場する「MUSIC熱波」を開催。音楽と熱波を組み合わせたエンタメ感あふれるサウナ体験で、料金は入館料に含まれます。"
      },
      {
        type: "h2",
        text: "山形の冬の味覚を集めた限定メニュー"
      },
      {
        type: "p",
        text: "カフェレストランには、山形の冬の味覚を使った地産地消メニューと、ツリーや雪をモチーフにしたスイーツ＆ドリンクが登場します。手のひらで温めながら粘土感覚で作れるワークショップ「こねこねキャンドル」（750円、年末年始を除く）も開かれ、小さな子どもから大人まで参加できます。"
      },
      {
        type: "table",
        caption: "冬ごもり限定メニューの例（運営会社の発表）",
        head: [
          "メニュー",
          "内容",
          "価格"
        ],
        rows: [
          [
            "舟形マッシュルームのビスマルクピザ",
            "舟形町産マッシュルームと県産紅花卵を使った濃厚なピザ",
            "1,680円"
          ],
          [
            "赤根ほうれん草の塩麴カルボうどん",
            "赤根ほうれん草とベーコンを塩麴カルボナーラソースで。隠し味に「味マルジュウ」",
            "1,280円"
          ],
          [
            "ゆさのビーフシチュードリア",
            "じっくり煮込んだビーフシチューをそのままドリアに",
            "1,780円"
          ],
          [
            "チョコと洋梨のパフェ",
            "チョコホイップと洋梨ソルベの冬限定パフェ",
            "1,780円"
          ],
          [
            "ツリー抹茶ラテ",
            "抹茶オレに緑のホイップツリーを咲かせたクリスマス限定ドリンク",
            "800円"
          ],
          [
            "スノーホワイトモカ",
            "キャラメルとホワイトチョコ。雪に見立てたホイップがけ",
            "800円"
          ]
        ]
      },
      {
        type: "h2",
        text: "周年祭は12月16日から。基本情報とあわせて"
      },
      {
        type: "p",
        text: "12月16日（水）から25日（金）の期間は、おふろcafe yusaの周年祭が同時開催されます。貯まったポイントで売店商品と交換できるポイント還元祭や、12月20日（日）にパフォーマーのたつみさんを招いた特別パフォーマンスなどが予定されています。冬ごもり期間と重なる10日間は、館内が最もにぎわう時期になりそうです。なお営業時間は10:30から22:00まで（最終入館21:00）で、宿泊利用者は24:00まで館内を利用でき、サウナエリアは翌朝6:00から利用できます。"
      },
      {
        type: "factbox",
        title: "おふろcafe yusaの基本情報（公式・プレスリリース）",
        rows: [
          {
            label: "所在地",
            value: "山形県山形市大字黒沢319-2"
          },
          {
            label: "イベント期間",
            value: "2026年11月16日（月）〜2027年2月28日（日）"
          },
          {
            label: "営業時間",
            value: "10:30〜22:00（最終入館21:00）"
          },
          {
            label: "カフェ・レストラン",
            value: "11:30〜21:00（フードL.O.20:00／ドリンクL.O.20:30）"
          }
        ]
      }
    ],
    caution: "「MUSIC熱波」や周年祭など、日程が決まっている企画があります。ワークショップは年末年始を除く開催で、モチーフ等は時期や在庫状況により変更となる場合があります。最新情報は公式サイトで確認してください。",
    action: "公式サイトと運営会社の発表で、イベントの日程と限定メニューの内容を確認してください。",
    sources: [
      {
        label: "株式会社古窯ホールディングス プレスリリース「おふろcafe yusa『ほっとひと息。ゆさで冬ごもり』2026年11月16日よりスタート」（PR TIMES配信、2026年11月19日確認）",
        url: "https://www.sankei.com/pressrelease/prtimes/3F5DBDPVVJL4ZHCY2YPQI2H4P4/"
      },
      {
        label: "おふろcafe yusa 公式サイト（2026年11月19日確認）",
        url: "https://ofurocafe-yusa.com/"
      }
    ],
    sourcesCheckedAt: "2026-11-19",
    heroAlt: "おふろcafe yusa 冬ごもりイベントのタイトルカード"
  },
  {
    slug: "kisuke-chibikko-aufguss-2026",
    searchTitle: "喜助の湯のいつもお疲れ様アウフグース（松山）｜2026年11月23日、親子6組×2回のイベント",
    status: "published",
    category: "event",
    title: "子どもが熱波を届ける日。松山・喜助の湯「いつもお疲れ様アウフグース」は11月23日、親子6組×2回だけの特別開催",
    lead: "愛媛県松山市の「伊予の湯治場 喜助の湯」で、2026年11月23日（月・祝）の勤労感謝の日に、子どもたちが親へ感謝の熱波を届けるイベント「いつもお疲れ様アウフグース」が開催されます。子どもが「ちびっこアウフギーサー」として岩盤浴に登場し、スタッフと熱波チーム「風弦」のサポートでアウフグースを行います。運営会社・キスケ株式会社の発表をもとに、応募条件と当日の内容を整理しました。",
    publishedAt: "2026-11-19",
    updatedAt: "2026-11-19",
    prefecture: "愛媛県",
    facilityIds: [
      "st-ehime-3732"
    ],
    eventEndDate: "2026-11-23",
    points: [
      "開催は2026年11月23日（月・祝）の勤労感謝の日。時間は13:00と16:00の2回",
      "会場は岩盤浴「薬石の蒸」。子どもが「ちびっこアウフギーサー」として、お父さん・お母さんへ感謝の熱波を届ける",
      "募集は各回、親子6組。応募多数の場合は抽選となり、参加する子どもの当日の入浴料は不要",
      "共演は喜助の湯スタッフと熱波チーム「風弦」のメンバー。安全管理のためイベント中はスタッフがサポート",
      "喜助の湯では2027年3月5日（金）〜7日（日）に「喜助 サウナフェス 2027」の開催も発表されている"
    ],
    body: [
      {
        type: "p",
        text: "勤労感謝の日に、子どもから親へ「ありがとう」の熱波を届けるイベントが開かれます。愛媛県松山市の温浴施設「伊予の湯治場 喜助の湯」が2026年11月23日（月・祝）に開催する「いつもお疲れ様アウフグース」です。応募した子どもたちが「ちびっこアウフギーサー」として登場し、喜助の湯スタッフおよび熱波チーム「風弦」のメンバーと一緒に、日頃から家族のために頑張るお父さん・お母さんへ、感謝の気持ちを込めたアウフグースを届けます。"
      },
      {
        type: "h2",
        text: "「ありがとう」を熱波に変える、勤労感謝の日だけのイベント"
      },
      {
        type: "p",
        text: "アウフグースは、サウナや岩盤浴で熱した空気をタオルなどで拡散し、心地よい熱波を届けるパフォーマンスです。今回のイベントでは子どもたちが主役となり、スタッフのサポートを受けながら、親へ感謝の熱波を届けます。普段はなかなか言葉にできない「ありがとう」を、特別な体験を通して伝えられる機会です。"
      },
      {
        type: "p",
        text: "会場は岩盤浴「薬石の蒸」。岩盤浴という大人の癒し空間に子どもたちのまっすぐな感謝の気持ちが加わることで、ただ汗をかくだけではない特別な時間になる、と運営するキスケ株式会社は説明しています。親にとっては子どもからの感謝を受け取るひとときに、子どもにとっては家族を思う気持ちを形にして届ける機会になります。"
      },
      {
        type: "h2",
        text: "ちびっこアウフギーサーの役割と当日の流れ"
      },
      {
        type: "p",
        text: "開催は11月23日（月・祝）の13:00と16:00の2回。ちびっこアウフギーサーは、喜助の湯スタッフと風弦メンバーと一緒にアウフグースを実施します。安全管理のため、イベント中は喜助の湯スタッフがサポートする体制です。岩盤浴内で実施するため、体調に不安がある場合は参加を控えるよう案内されています。"
      },
      {
        type: "p",
        text: "応募条件は、「お父さん・お母さんに感謝の気持ちを込めてアウフグースを届けたいお子さま」であること、親と一緒に参加できること、当日スタッフの案内に沿って安全に参加できること、そしてイベントの様子が公式SNSやホームページなどで紹介される可能性について了承できることです。応募は専用フォームから行い、応募多数の場合は抽選となります。応募状況により募集が早期終了する場合もあります。"
      },
      {
        type: "table",
        caption: "「いつもお疲れ様アウフグース」の開催概要（運営会社の発表）",
        head: [
          "項目",
          "内容"
        ],
        rows: [
          [
            "開催日",
            "2026年11月23日（月・祝）"
          ],
          [
            "開催時間",
            "13:00、16:00"
          ],
          [
            "開催場所",
            "伊予の湯治場 喜助の湯 岩盤浴「薬石の蒸」"
          ],
          [
            "募集人数",
            "各回、親子6組"
          ],
          [
            "参加費",
            "子どもの当日の入浴料は不要。親は当日の入浴料のみでイベント中の岩盤浴を利用可能"
          ]
        ]
      },
      {
        type: "h2",
        text: "参加費は子ども無料。来年3月にはサウナフェスも"
      },
      {
        type: "p",
        text: "参加費の扱いも親子にやさしい設定です。参加する子どもの当日の入浴料は不要で、親は当日の入浴料のみで、イベント中の岩盤浴を利用できます。なお、喜助の湯では2027年3月5日（金）・6日（土）・7日（日）の3日間、「喜助 サウナフェス 2027」の開催も発表されています。目玉は全国各地で活躍するアウフギーサーを招く「喜助アウフグース3DAYS」。今回の勤労感謝の日イベントは、その熱気につながる親子向けの企画ともいえそうです。"
      },
      {
        type: "h2",
        text: "会場は松山の「伊予の湯治場」。基本情報を確認"
      },
      {
        type: "p",
        text: "「伊予の湯治場 喜助の湯」は、松山市宮田町にある大型温浴施設です。営業時間は5:00〜26:00（最終受付25:00）と長く、仕事帰りや休日の朝からでも利用できます。運営するキスケ株式会社は、松山市・今治市を中心に温浴施設やアミューズメント施設を展開する地域密着の企業です。イベント当日の混雑も予想されるため、参加しない場合の通常利用でも、時間には余裕を持って訪れたいところです。イベントの詳細や応募方法は、キスケ株式会社の発表と喜助の湯の公式サイトで確認できます。"
      },
      {
        type: "factbox",
        title: "伊予の湯治場 喜助の湯の基本情報（公式・プレスリリース）",
        rows: [
          {
            label: "所在地",
            value: "愛媛県松山市宮田町4"
          },
          {
            label: "営業時間",
            value: "5:00〜26:00（最終受付25:00）"
          },
          {
            label: "電話",
            value: "089-921-0131"
          },
          {
            label: "イベント",
            value: "いつもお疲れ様アウフグース（2026年11月23日 13:00／16:00）"
          }
        ]
      }
    ],
    caution: "参加には専用フォームからの事前応募が必要です（応募多数の場合は抽選、早期終了の場合あり）。イベントの様子は公式SNSやホームページなどで紹介される場合があります。内容は予告なく変更または中止となる場合があります。",
    action: "運営会社の発表と公式サイトで、応募方法と当日の開催時間を確認してください。",
    sources: [
      {
        label: "キスケ株式会社 プレスリリース「子どもたちが“ありがとう”の熱波を届ける！11月23日『いつもお疲れ様アウフグース』開催」（PR TIMES、2026年11月19日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000431.000110610.html"
      },
      {
        label: "伊予の湯治場 喜助の湯 公式サイト（2026年11月19日確認）",
        url: "https://www.kisuke.com/yu-matsuyama/"
      }
    ],
    sourcesCheckedAt: "2026-11-19",
    heroAlt: "喜助の湯 いつもお疲れ様アウフグースのタイトルカード"
  },
  {
    slug: "onsen-dojo-iifuro-day-2026",
    searchTitle: "温泉道場の埼玉6店舗のいい風呂の日｜2026年11月26日、小学生以下は入館無料",
    status: "published",
    category: "event",
    title: "小学生以下は入館無料、名前入りアヒルは1,126個。埼玉6店舗で迎える「いい風呂の日」は11月26日",
    lead: "2026年11月26日（木）の「いい風呂の日」、株式会社温泉道場が運営する埼玉県内の6店舗で、小学生以下の子どもの入館料が無料になります。1月から毎月26日に続いてきたキャンペーンの最終実施日で、名前入りアヒル1,126個を浮かべるお風呂や、かるた大会など、この日ならではの催しも各店舗にそろいます。",
    publishedAt: "2026-11-19",
    updatedAt: "2026-11-19",
    prefecture: "埼玉県",
    facilityIds: [
      "manual-saitama-tamagawa-onsen",
      "manual-saitama-hakujyu",
      "si-saitama-1470",
      "si-saitama-1346",
      "si-1459",
      "si-1435"
    ],
    eventEndDate: "2026-12-02",
    points: [
      "2026年11月26日（木）、埼玉の温泉道場6店舗で小学生以下の入館料が無料に。1月から毎月26日に続いてきたキャンペーンの最終実施日",
      "おふろcafe ハレニワの湯では、子どもの名前を書いたアヒル1,126個を浮かべる「1126人の子供あひる風呂」を11月26日〜12月2日に開催",
      "おふろcafe utataneの「お風呂あるあるかるた大会」は20:26開始で優勝賞品は2,600円分のお食事券。秩父湯元 武甲温泉でも15:00から開催",
      "おふろcafe 白寿の湯では、従業員がお風呂のマナーを子どもたちに教える「こども銭湯」を17:00から開催",
      "2026年は「026（おふろ）」の千年に一度の記念年。11月26日は「2026お風呂の年プロジェクト」を締めくくる「いい風呂の日」"
    ],
    body: [
      {
        type: "p",
        text: "株式会社温泉道場（埼玉県比企郡ときがわ町）は、2026年11月26日（木）の「いい風呂の日」に、同社が運営する埼玉県内の温浴施設6店舗で「子ども入館無料キャンペーン」と、風呂の日を楽しむイベントを開催します。対象は小学生以下の子どもで、この日は入館料が無料になります。「おふろから文化を発信する」を企業理念に掲げる同社が、おふろ文化を次の世代へつなぐ取り組みとして続けてきた企画の、締めくくりの一日です。"
      },
      {
        type: "h2",
        text: "毎月26日の無料キャンペーン、最終日は「いい風呂の日」"
      },
      {
        type: "p",
        text: "このキャンペーンは、2026年1月から毎月26日に実施されてきたものです。2026年は、数字の並びが「026（おふろ）」になる千年に一度の年。11月26日の「いい風呂の日」が、年間を通じて続いてきた取り組みの最終実施日になります。対象は、昭和レトロな温泉銭湯 玉川温泉、温泉と発酵 おふろcafe 白寿の湯、おふろcafe utatane、おふろcafe ハレニワの湯、BIO-RESORT HOTEL & SPA O Park OGOSE、秩父湯元 武甲温泉の6店舗です。なお、玉川温泉はpH10を誇るアルカリ性単純温泉で知られる日帰り温泉で、白寿の湯は鉄分を多く含む赤褐色の源泉が特徴です。無料の対象は入館料で、その他の利用料金は各店舗の通常料金が適用されます。"
      },
      {
        type: "table",
        caption: "子ども入館無料キャンペーンの対象店舗（公式発表）",
        head: [
          "店舗",
          "所在地"
        ],
        rows: [
          [
            "昭和レトロな温泉銭湯 玉川温泉",
            "埼玉県比企郡ときがわ町"
          ],
          [
            "温泉と発酵 おふろcafe 白寿の湯",
            "埼玉県児玉郡神川町"
          ],
          [
            "おふろcafe utatane",
            "埼玉県さいたま市"
          ],
          [
            "おふろcafe ハレニワの湯",
            "埼玉県熊谷市"
          ],
          [
            "BIO-RESORT HOTEL & SPA O Park OGOSE",
            "埼玉県越生町"
          ],
          [
            "秩父湯元 武甲温泉",
            "埼玉県横瀬町"
          ]
        ]
      },
      {
        type: "h2",
        text: "名前入りアヒル1,126個が浮かぶ「あひる風呂」"
      },
      {
        type: "p",
        text: "おふろcafe ハレニワの湯では「1126人の子供あひる風呂」が開かれます。お子さまの名前を書いた1,126個のアヒルがお風呂に浮かぶ催しで、期間は11月26日（木）から12月2日（水）まで。「いい風呂（1126）」の語呂に合わせた個数で、たくさん浮かぶアヒルの中から自分の名前のアヒルを探す楽しみもありそうです。キャンペーン当日の26日に行けなくても、期間中はあひる風呂を楽しめます。"
      },
      {
        type: "h2",
        text: "かるた大会と「こども銭湯」、店舗ごとの催し"
      },
      {
        type: "p",
        text: "この日だけの催しは、店舗ごとに用意されています。おふろcafe utataneと秩父湯元 武甲温泉では「お風呂あるあるかるた大会」を開催。「2026 お風呂の年プロジェクト」実行委員会が製作したオリジナルかるたを使い、読み札には思わず笑ってしまうお風呂の「あるある」や、知っておきたいお風呂のマナー・歴史が散りばめられています。utataneは20:26からラウンジエリアで開催し、対象はどなたでも、優勝賞品は2,600円分のお食事券。武甲温泉は15:00から2階大広間で開催し、小学生以下が対象、優勝賞品は豪華なお菓子とおもちゃの詰め合わせです。どちらも参加料は無料で、当日、直接会場に集まる方式です（別途入館料がかかります）。"
      },
      {
        type: "p",
        text: "温泉と発酵 おふろcafe 白寿の湯では「こども銭湯」を17:00から開催します。店舗の従業員が、お風呂のマナーを子どもたちに教える催しです。無料で入館できる日に、正しい入り方やマナーまで学べる機会になります。"
      },
      {
        type: "list",
        items: [
          "1126人の子供あひる風呂：おふろcafe ハレニワの湯、11月26日〜12月2日",
          "お風呂あるあるかるた大会：おふろcafe utatane 20:26〜／秩父湯元 武甲温泉 15:00〜（いずれも11月26日）",
          "こども銭湯：おふろcafe 白寿の湯、11月26日 17:00〜"
        ]
      },
      {
        type: "h2",
        text: "千年に一度の「お風呂の年」を締めくくる日に"
      },
      {
        type: "p",
        text: "2026年の「お風呂の年」は、2025年11月26日に“記念年”として登録されました。全国公衆浴場業生活衛生同業組合連合会、公益社団法人日本サウナ・スパ協会、一般社団法人温浴振興協会、一般社団法人ニッポンおふろ元気プロジェクトなどが協力する「2026 お風呂の年プロジェクト」が制定し、2026年の温浴業界を盛り上げてきました。温泉道場の毎月26日の無料キャンペーンも、その流れの中で続いてきたものです。締めくくりとなる11月26日は、家族でゆっくりとお風呂を楽しみながら、心も体も温まる特別な一日にしてみてください。"
      },
      {
        type: "factbox",
        title: "「いい風呂の日」キャンペーンの概要（公式発表）",
        rows: [
          {
            label: "実施日",
            value: "2026年11月26日（木）"
          },
          {
            label: "対象",
            value: "小学生以下のお子さま"
          },
          {
            label: "内容",
            value: "入館料無料"
          },
          {
            label: "対象店舗",
            value: "埼玉県内の温泉道場運営6店舗"
          },
          {
            label: "主催",
            value: "株式会社温泉道場"
          }
        ]
      }
    ],
    caution: "無料の対象は入館料です。各イベントの開催時間や参加方法は店舗ごとに異なります。各店舗のホームページで確認してください。",
    action: "行きたい店舗の公式サイトで、当日の開催時間とイベントの参加方法を確認してから出かけてください。",
    sources: [
      {
        label: "株式会社ONDOホールディングス（温泉道場）プレスリリース「いい風呂の日 子ども入館無料キャンペーン」（PR TIMES、2026年11月19日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000001538.000034897.html"
      },
      {
        label: "2026お風呂の年プロジェクト 公式サイト（2026年11月19日確認）",
        url: "https://www.2026ofuro.jp/"
      }
    ],
    sourcesCheckedAt: "2026-11-19",
    heroAlt: "温泉道場「いい風呂の日」キャンペーンのタイトルカード"
  },
  {
    slug: "dormy-inn-naha-opening",
    searchTitle: "ドーミーイン那覇＜県庁前＞のオープン｜2027年2月3日プレオープン、朝食付き1名12,000円から",
    status: "published",
    category: "opening",
    title: "ドーミーインが沖縄に初上陸。那覇・県庁前にサウナ付き天然温泉大浴場、2027年2月3日プレオープンで予約開始",
    lead: "共立メンテナンスは、沖縄県初出店となる「天然温泉 美らの湯 ドーミーイン那覇＜県庁前＞」を2027年2月3日（水）にプレオープンすると発表しました。公式サイトでは11月18日から宿泊予約の受付が始まっています。那覇市内では希少なサウナ付きの天然温泉大浴場に、4つの貸切風呂と貸切サウナまで備える、新しい那覇の拠点です。",
    publishedAt: "2026-11-19",
    updatedAt: "2026-11-19",
    prefecture: "沖縄県",
    facilityIds: [
      "manual-okinawa-dormy-inn-naha"
    ],
    points: [
      "2027年2月3日（水）にプレオープン。2026年11月18日から公式サイトで宿泊予約の受付を開始",
      "ゆいレール「県庁前駅」から徒歩約4分、那覇空港から車で約11分。地上14階建て・全216室",
      "大浴場は天然温泉の内風呂にシルキー風呂、オートロウリュの高温ドライサウナ、水風呂を完備。那覇市内では希少なサウナ付き天然温泉",
      "貸切風呂は4つ、貸切サウナも用意。周囲を気にせず入れるプライベートな湯浴みも選べる",
      "料金は朝食付きで、ツイン2名1室・1名12,000円（税込）から。朝食には特製「琉球まーさん丼」などのご当地逸品が並ぶ"
    ],
    body: [
      {
        type: "p",
        text: "株式会社共立メンテナンスは、沖縄県那覇市に「天然温泉 美らの湯 ドーミーイン那覇＜県庁前＞」を2027年2月3日（水）にプレオープンします。全国にビジネスホテル「ドーミーイン」やリゾートホテル「共立リゾート」を展開する同社にとって、沖縄県への出店は初めてです。これに伴い、2026年11月18日（水）から公式サイトで宿泊予約の受付が始まりました。"
      },
      {
        type: "h2",
        text: "舞台は県庁前の久茂地、空港から車で約11分"
      },
      {
        type: "p",
        text: "立地は、那覇市の中心部・久茂地です。ゆいレール「県庁前駅」から徒歩約4分、那覇空港からは車で約11分という、沖縄の玄関口にふさわしい場所にあります。沖縄の行政・ビジネスの中心地に位置し、出張などのビジネス利用はもちろん、国際通りをはじめとした那覇市内の主要観光スポットや、本島各地へのアクセス拠点としても最適だと同社は説明します。建物は地上14階建てで、客室は全216室。ビジネスから観光、長期滞在まで、幅広いニーズに対応する多様な客室タイプが用意されます。"
      },
      {
        type: "table",
        caption: "ドーミーイン那覇＜県庁前＞の客室構成（公式発表）",
        head: [
          "客室タイプ",
          "室数"
        ],
        rows: [
          [
            "シングル",
            "20室"
          ],
          [
            "ダブル",
            "26室"
          ],
          [
            "ツイン",
            "128室"
          ],
          [
            "トリプル",
            "27室"
          ],
          [
            "ファミリー",
            "8室"
          ],
          [
            "スイート",
            "4室"
          ],
          [
            "ユニバーサル",
            "3室"
          ],
          [
            "合計",
            "216室"
          ]
        ]
      },
      {
        type: "h2",
        text: "那覇市内では希少な、サウナ付き天然温泉大浴場"
      },
      {
        type: "p",
        text: "館内の大浴場には、天然温泉の内風呂、沸かし湯の露天風呂、シルキー風呂に加え、高温ドライサウナ（オートロウリュ）と水風呂を備えます。那覇市内で、サウナ付きの天然温泉大浴場を楽しめる宿は希少です。館内は、琉球文化や豊かな自然のぬくもりを取り入れた、上質で落ち着きのある空間に仕上げられるといいます。旅や仕事の疲れを癒やす大浴場が、那覇の中心地に生まれます。"
      },
      {
        type: "p",
        text: "さらに、周囲を気にせずゆったりと温泉を満喫できる貸切風呂を4つと、プライベート空間で極上の“ととのい”を体験できる貸切サウナも完備します。大浴場でしっかり温まる日も、貸切で静かに過ごす日も。その日のスタイルに合わせて選べるのが、この宿の温浴設備の特徴です。湯上がり処やマンガコーナー、ランドリーコーナーなど、共用設備もそろいます。"
      },
      {
        type: "h2",
        text: "朝食は「琉球まーさん丼」、料金は1名12,000円から"
      },
      {
        type: "p",
        text: "朝食は、全国のドーミーイン共通の和洋バイキングと小鉢横丁に、沖縄の豊かな食文化を味わうご当地逸品を組み合わせます。目玉は、ドーミーインオリジナルの味付けをした特製の「琉球まーさん丼」。一口サイズに切ったマグロ・サーモン・アボカドなどを盛り付けた海鮮丼です。沖縄らしい郷土料理のチャンプルーメニューや、まぜこみジューシー、タコスなど、沖縄ならではの食材を取り入れたメニューが並びます。"
      },
      {
        type: "p",
        text: "料金の目安は、ダブルルーム1名1室利用で1名・朝食付き14,000円（税込）から、ツインルーム2名1室利用で1名・朝食付き12,000円（税込）からです。料金は時期や曜日により変動します。沖縄の玄関口に生まれる新しい拠点に、注目が集まりそうです。"
      },
      {
        type: "h2",
        text: "湯上がり処からラウンジまで、共用設備も充実"
      },
      {
        type: "p",
        text: "共用設備には、大浴場のほかに、湯上がり処、マンガコーナー、ランドリーコーナー、レストラン、DOMINISTA CLUB LOUNGE（有料）、喫煙ブースがそろいます。長期滞在でも困らないランドリーや、湯上がりにくつろげる場所など、「快適に、シンプルに、“住むホテル”」をコンセプトに掲げるドーミーインらしい設備構成です。ドーミーインは、スタンダードなビジネスホテルに加えて和風プレミアムブランド「御宿 野乃」も展開しており、この那覇＜県庁前＞を含めて国内103棟・海外2棟の計105棟を展開することになります。"
      },
      {
        type: "factbox",
        title: "天然温泉 美らの湯 ドーミーイン那覇＜県庁前＞の概要（公式発表）",
        rows: [
          {
            label: "プレオープン",
            value: "2027年2月3日（水）"
          },
          {
            label: "所在地",
            value: "沖縄県那覇市久茂地1丁目5番15号"
          },
          {
            label: "客室数",
            value: "全216室（地上14階建て）"
          },
          {
            label: "大浴場",
            value: "天然温泉の内風呂・露天風呂（沸かし湯）・シルキー風呂・高温ドライサウナ（オートロウリュ）・水風呂、貸切風呂4つ、貸切サウナ"
          },
          {
            label: "料金",
            value: "ツイン2名1室・1名朝食付き12,000円（税込）〜"
          },
          {
            label: "運営",
            value: "株式会社共立メンテナンス"
          }
        ]
      }
    ],
    caution: "プレオープンの日程や料金は、2026年11月18日の発表時点の内容です。料金は時期や曜日により変動します。最新の情報は公式サイトで確認してください。",
    action: "公式サイトで宿泊予約の受付が始まっています。沖縄旅行や出張の予定がある人は、日程と料金を確認してみてください。",
    sources: [
      {
        label: "ドーミーイン那覇＜県庁前＞ 公式サイト（2026年11月19日確認）",
        url: "https://dormy-hotels.com/dormyinn/hotels/naha/"
      },
      {
        label: "株式会社共立メンテナンス プレスリリース「ドーミーイン那覇＜県庁前＞の予約販売開始」（PR TIMES、2026年11月19日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000499.000030012.html"
      }
    ],
    sourcesCheckedAt: "2026-11-19",
    heroAlt: "ドーミーイン那覇＜県庁前＞のタイトルカード",
    statusNote: "プレオープンは2027年2月3日の予定のため、記事内では開業を断定せず「予定・予約受付開始」として案内しています。"
  },
  {
    slug: "ofurocafe-arabian-night-season2",
    searchTitle: "おふろcafeのサウナミュージカル『アラビアンナイト』season2｜2026年11月23日開幕、参加料300円",
    status: "published",
    category: "event",
    title: "サウナ室が砂漠と洞窟になる。おふろcafeのサウナミュージカル『アラビアンナイト』season2が11月23日開幕",
    lead: "おふろcafeのアウフグースチーム「ROASTER's」が贈るサウナミュージカル『アラビアンナイト』が、演出をパワーアップしたseason2として帰ってきます。2026年11月23日（月・祝）に、おふろcafe utataneとおふろcafe ハレニワの湯でスタート。音と光、香りと熱風を五感で体験する、約15分のショーアウフグースです。",
    publishedAt: "2026-11-19",
    updatedAt: "2026-11-19",
    prefecture: "埼玉県",
    facilityIds: [
      "si-saitama-1470",
      "si-saitama-1346"
    ],
    eventEndDate: "2027-10-31",
    points: [
      "2026年11月23日（月・祝）スタート。おふろcafe utataneとハレニワの湯で、2027年10月31日までの該当日に開催",
      "season2では音響機材と光の演出を大幅にパワーアップ。音・香り・熱風を五感で体験する約15分の没入型ショーアウフグース",
      "参加料は300円。utataneの11月23日の初日公演だけは無料。参加はフロントで整理券を受け取る方式で、定員に達し次第受付終了",
      "物語はアラジンと魔人ジン。2人のアウフギーサーが、タオルパフォーマンスと演技を融合させる",
      "使用楽曲は『フレンド・ライク・ミー』『ホール・ニュー・ワールド』の日本語バージョン"
    ],
    body: [
      {
        type: "p",
        text: "株式会社温泉道場が運営する温浴施設「おふろcafe」のアウフグースチーム「ROASTER's（ロースターズ）」は、サウナミュージカル『アラビアンナイト』のseason2を、2026年11月23日（月・祝）から開催します。会場は、おふろcafe utatane（さいたま市）とおふろcafe ハレニワの湯（熊谷市）。サウナ室の中で物語が繰り広げられる、少し変わったアウフグースの公演です。"
      },
      {
        type: "h2",
        text: "サウナ室を舞台にした「没入型ショーアウフグース」"
      },
      {
        type: "p",
        text: "『アラビアンナイト』は、サウナ室を物語の舞台に見立て、熱・風・香り・音・光を組み合わせて五感で楽しむ、没入型のショーアウフグースです。舞台となるのは、灼熱の砂漠と神秘的な洞窟。サウナ室に広がる熱気を砂漠の熱風に、アウフギーサーがタオルで生み出す風を物語の情景に重ね、立ち昇る蒸気や香り、音楽、照明がストーリーを彩ります。観客は物語を眺めるだけではなく、熱や風を全身で感じながら、まるで物語の世界に入り込んだかのような体験ができます。"
      },
      {
        type: "h2",
        text: "season2は音と光が大幅パワーアップ"
      },
      {
        type: "p",
        text: "season2では、物語の世界への没入感をさらに高めるため、音響機材と光の演出が大幅にパワーアップしました。サウナ室に響き渡る高音質で迫力のある音楽、物語の情景や登場人物の感情を鮮やかに映し出す照明演出。肌をなでる熱や立ち昇る蒸気、空間を満たす香りとともに、音と光が織りなす演出を全身で体感できます。サウナ室という特別な空間で、まるで物語の登場人物になったかのような、これまで以上に臨場感あふれるショーになると案内されています。前シーズンを体験した人にとっても、新しい発見がありそうです。"
      },
      {
        type: "h2",
        text: "アラジンと魔人ジン、2人の演者が紡ぐ物語"
      },
      {
        type: "p",
        text: "物語の主人公は、貧しさと孤独の中で生きる若者アラジン。退屈な日々から抜け出したいと願うアラジンは、“叔父”を名乗る謎の男から、どんな願いも叶うという魔法のランプの存在を知らされます。半信半疑で向かった砂漠の奥に眠る禁断の洞窟で手にした古びたランプをこすると、まばゆい光とともに魔人ジンが現れます。2人の演者（アウフギーサー）が、タオルパフォーマンスと演技を融合させ、サウナ室ならではの熱と風を使って物語を表現します。使用楽曲は『フレンド・ライク・ミー』（日本語バージョン／山寺宏一）と『ホール・ニュー・ワールド』（日本語バージョン／麻生かほ里）です。"
      },
      {
        type: "h2",
        text: "参加は整理券制、初日のutatane公演は無料"
      },
      {
        type: "p",
        text: "公演時間は約15分間。参加料は300円ですが、おふろcafe utataneの11月23日の公演だけは参加料が無料です。参加方法は、フロントで整理券を受け取る方式で、定員に達し次第、受付は終了します。開催は2027年10月31日までの該当日で、スケジュールは各店舗のホームページで公開されます。なお、ROASTER'sは「サウナから地域を沸かす」を理念に活動するおふろcafeのアウフグースチームで、チーム名は、おふろcafeの象徴の一つであるコーヒーにちなみ、コーヒーを焙煎する人を意味する「roaster（ロースター）」に由来します。施設内でのアウフグースにとどまらず、地域イベントへの出演や他施設への出張アウフグースなど、サウナを通じた地域交流にも取り組んでいます。個性豊かな焙煎士（アウフギーサー）たちが、香りや風、音楽や演出を組み合わせ、サウナ室に新たな楽しみと熱狂を生み出します。公演日は店舗ごとに異なるため、気になる人は各店舗のホームページで直近のスケジュールを確認してみてください。"
      },
      {
        type: "factbox",
        title: "サウナミュージカル『アラビアンナイト season2』開催概要（公式発表）",
        rows: [
          {
            label: "会場",
            value: "おふろcafe utatane／おふろcafe ハレニワの湯"
          },
          {
            label: "期間",
            value: "2026年11月23日〜2027年10月31日の該当日"
          },
          {
            label: "公演時間",
            value: "約15分"
          },
          {
            label: "参加料",
            value: "300円（utataneの11月23日公演は無料）"
          },
          {
            label: "参加方法",
            value: "フロントで整理券を配布（定員に達し次第受付終了）"
          },
          {
            label: "出演",
            value: "おふろcafe アウフグースチーム「ROASTER's」"
          }
        ]
      }
    ],
    caution: "公演日は店舗ごとに異なります。各店舗のホームページで公開されるスケジュールを確認してください。整理券は定員に達し次第、配布が終了します。",
    action: "初日の11月23日は、utataneの公演が無料です。各店舗の公式サイトでスケジュールを確認してから出かけてください。",
    sources: [
      {
        label: "株式会社温泉道場 プレスリリース「サウナミュージカル『アラビアンナイト』season2」（2026年11月19日確認）",
        url: "https://release.traicy.com/posts/202611181499495/"
      },
      {
        label: "おふろcafe 公式サイト（2026年11月19日確認）",
        url: "https://ofurocafe.com/"
      }
    ],
    sourcesCheckedAt: "2026-11-19",
    heroAlt: "サウナミュージカル『アラビアンナイト』season2のタイトルカード"
  },
  {
    slug: "flexkey-saunner-of-the-year-2026",
    searchTitle: "FLEXKEY（サウナのサブスク）がSaunner of the Year 2026を受賞｜提携54施設、月額6,490円",
    status: "published",
    category: "award",
    title: "サブスクFLEXKEYが「Saunner of the Year 2026」を受賞。名古屋・高田馬場の2施設が新たに提携し、提携54施設へ",
    lead: "サウナ・温浴施設のサブスクリプションサービス「FLEXKEY」が、2026年11月11日の「ととのえの日」に発表された「Saunner of the Year 2026」を受賞しました。施設の低稼働時間帯を定額で利用できる仕組みが、サウナを日常に近づける取り組みとして評価されました。11月からは名古屋エリア初のサウナ施設「SENSE sauna」と高田馬場の「馬場サウナ」が新たに提携し、提携施設は計54施設に広がっています。受賞を記念し、11月30日までマスタープラン加入者へロゴ入り石けんをプレゼントするキャンペーンも実施中です。",
    publishedAt: "2026-11-20",
    updatedAt: "2026-11-20",
    prefecture: "全国",
    facilityIds: [
      "manual-tokyo-baba-sauna",
      "manual-aichi-sense-sauna"
    ],
    eventEndDate: "2026-11-30",
    points: [
      "2026年11月11日の「ととのえの日」に発表された「Saunner of the Year 2026」を、サウナのサブスク「FLEXKEY」が受賞",
      "2026年11月から「SENSE sauna」（名古屋市）と「馬場サウナ」（高田馬場）が新たに提携し、提携施設は計54施設に",
      "受賞記念キャンペーンは2026年11月12日18:00〜11月30日23:59。マスタープランへの加入者にロゴ入り石けんを1個プレゼント",
      "マスタープランは月額6,490円（税込）で、提携するサウナ施設・スーパー銭湯・銭湯を1日1回利用できる"
    ],
    body: [
      {
        type: "p",
        text: "株式会社OPTIMISTが提供するサウナ・温浴施設のサブスクリプションサービス「FLEXKEY（フレックスキー）」が、サウナクリエイティブ集団TTNEが主催する「Saunner of the Year 2026」を受賞しました。発表は2026年11月11日の「ととのえの日」。同賞は、サウナ文化の発展や新たな価値の創出に貢献する個人・団体・企業を毎年11組表彰するもので、FLEXKEYはサブスクリプション部門での受賞です。受賞を記念したキャンペーンは11月30日まで実施されており、新たに提携した2施設とあわせて、サウナを日常の習慣にするサービスの広がりが注目されます。"
      },
      {
        type: "h2",
        text: "「低稼働時間帯を生かす仕組み」が評価された受賞"
      },
      {
        type: "p",
        text: "FLEXKEYは、サウナ・温浴施設が抱える「平日昼間や深夜などの低稼働時間帯」という課題に着目したサービスです。施設ごとに設定された比較的利用の少ない時間帯を会員に開放し、定額で複数の施設を利用できる仕組みになっています。主催者の紹介では、施設の低稼働時間帯を活用することで、利用者に日常的なサウナの選択肢を届け、施設にも空き時間を生かす仕組みをつくった点が評価されました。決まった一軒だけでなく、生活圏や外出先に合わせて複数の施設を利用できることが、サービスの特徴です。サウナを特別な日の娯楽から、日々の健康習慣へと変えていく。「サブスクでサウナを、娯楽から日常に。」というコンセプトが、そのまま受賞理由につながっています。"
      },
      {
        type: "h2",
        text: "名古屋初のサウナ施設と高田馬場の2施設が提携"
      },
      {
        type: "p",
        text: "2026年11月からは、新たに2施設がFLEXKEYの提携施設に加わりました。愛知県名古屋市の「SENSE sauna」は、FLEXKEYとしては名古屋エリアで初めて提携するサウナ施設です。これまで名古屋エリアの提携施設は銭湯のみでしたが、SENSE saunaの参加により、名古屋でもFLEXKEYでサウナ施設を利用できるようになりました。もう一軒は、東京都新宿区高田馬場の「馬場サウナ」。総合スパ施設「なごみの湯」が手がける、サウナとコワーキングカフェが一体になった施設で、多くの大学や専門学校が集まる学生の街に位置しています。2施設の提携により、提携施設数は計54施設となりました。"
      },
      {
        type: "table",
        caption: "新たに提携した2施設（運営会社発表）",
        head: [
          "施設",
          "特徴",
          "FLEXKEY利用可能時間"
        ],
        rows: [
          [
            "SENSE sauna（愛知県名古屋市中村区）",
            "名古屋駅から徒歩約6分。宇宙をテーマにした施設で、「SUN」「OCEAN」「ZEN」「MOON」の4つのサウナ室と3つの檜の水風呂を備える",
            "平日9:00〜17:00／土曜・日曜6:00〜14:00（土日以外の祝日は9:00〜14:00）"
          ],
          [
            "馬場サウナ（東京都新宿区高田馬場）",
            "30名が同時に利用できる本格フィンランド式サウナ。オートロウリュ、水深90cm・約16℃の水風呂、壺湯、外気浴、ワークカフェを併設",
            "月曜〜日曜8:00〜22:00"
          ]
        ]
      },
      {
        type: "p",
        text: "2施設とも、土日祝日にも利用できる施設です。馬場サウナは平日の夜も22時まで利用できます。FLEXKEYは「平日の昼間しか使えない」と思われがちですが、利用可能な時間帯は施設ごとに設定されており、土日祝日や平日の夜に利用できる施設もあります。SENSE saunaは通常は男性専用で、馬場サウナも通常は男性専用です。レディースデーの開催については、各施設の公式告知を確認してください。"
      },
      {
        type: "h2",
        text: "受賞記念キャンペーンは11月30日まで"
      },
      {
        type: "p",
        text: "受賞を記念するキャンペーンでは、期間中にマスタープラン（月額・年額）へ加入した方に、FLEXKEYのロゴ入り石けんを1個プレゼントします。ラベンダーの香りの枠練り固形石けんで、製造は松山油脂株式会社。2026年内に、FLEXKEYに登録している住所へ発送される予定です。対象となる加入は、期間中の新規加入、再加入、銭湯プランからの切り替えです。ただし、キャンペーン開始時点でマスタープランに加入している場合、期間中にマスタープランを退会して再加入した場合、発送時点でマスタープランを退会している場合は対象外となります。キャンペーンの期間は2026年11月12日（木）18:00から11月30日（月）23:59までです。"
      },
      {
        type: "h2",
        text: "月額6,490円、1日1回の仕組み"
      },
      {
        type: "p",
        text: "FLEXKEYの「マスタープラン」は月額6,490円（税込）で、提携するサウナ施設・スーパー銭湯・銭湯を1日1回利用できます。サウナ施設・スーパー銭湯の利用は原則90分までで、90分を超える場合は施設ごとに設定された延長料金がかかります。同一施設の月間利用回数の上限は、サウナ施設が月4回、スーパー銭湯が月8回で、銭湯は同一施設の月間回数制限がありません。予約は不要で、アプリで入館・退館の二次元コードを読み取る仕組みです。入会金や初期費用はかからず、月額料金のみで利用できます。提携条件や利用枠、回数上限は変更される場合があるため、利用前に最新の施設案内を確認してください。"
      },
      {
        type: "factbox",
        title: "FLEXKEY「Saunner of the Year 2026」受賞の概要（公式発表）",
        rows: [
          {
            label: "受賞",
            value: "Saunner of the Year 2026（2026年11月11日発表）"
          },
          {
            label: "運営会社",
            value: "株式会社OPTIMIST"
          },
          {
            label: "提携施設数",
            value: "計54施設（2026年11月時点）"
          },
          {
            label: "マスタープラン",
            value: "月額6,490円（税込）、1日1回利用可能"
          },
          {
            label: "受賞記念キャンペーン",
            value: "2026年11月12日18:00〜11月30日23:59、ロゴ入り石けんをプレゼント"
          }
        ]
      }
    ],
    caution: "FLEXKEYで利用できる時間帯は施設ごとに異なり、施設の通常営業時間とは異なります。キャンペーンには対象外となる条件があります。利用前にFLEXKEYの公式案内で確認してください。",
    action: "提携施設と利用できる時間帯をFLEXKEYの公式サイトで確認してから、利用する施設を選んでください。",
    sources: [
      {
        label: "株式会社OPTIMIST プレスリリース「FLEXKEY、SENSE saunaと馬場サウナが新たに加盟」（PR TIMES、2026年11月20日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000028.000170774.html"
      },
      {
        label: "FLEXKEY 公式サイト「Saunner of the Year 2026 受賞特別キャンペーン開催のお知らせ」（2026年11月20日確認）",
        url: "https://flexkey.optimist.jp/notice/saunner-of-the-year-2026/"
      }
    ],
    sourcesCheckedAt: "2026-11-20",
    heroAlt: "サブスクFLEXKEYの「Saunner of the Year 2026」受賞を伝えるタイトルカード"
  },
  {
    slug: "syakenoko-yoshidaya-sannoukaku-2026",
    searchTitle: "吉田屋山王閣のしゃけのこ×北欧コラボイベント｜2026年11月30日・12月1日、宿泊者限定で男女各20名",
    status: "published",
    category: "event",
    title: "「日本一予約が取れない熱波師」が石川に初降臨。吉田屋山王閣で「しゃけのこ」×北欧の2日間、男女各20名限定の宿泊者サウナイベント",
    lead: "2026年11月30日（月）・12月1日（火）の2日間、石川県加賀市・山代温泉の老舗旅館「吉田屋 山王閣」で、宿泊者限定のサウナイベントが開催されます。熱波師ユニット「しゃけのこ」の鮭山未菜美さんと、のこのこ窪田さんが石川県に初降臨し、サウナの聖地『北欧』の菅支配人・たくぞうちゃんもゲストで来館します。2か所のサウナでのアウフグースに、サウナトークとクイズ大会のディナーショー、コラボグッズのプレゼントまで詰まった2日間。定員は男女各20名の特別プランです。",
    publishedAt: "2026-11-20",
    updatedAt: "2026-11-20",
    prefecture: "石川県",
    facilityIds: [
      "st-ishikawa-4770"
    ],
    eventEndDate: "2026-12-01",
    points: [
      "2026年11月30日（月）・12月1日（火）の2日間、山代温泉「吉田屋 山王閣」で宿泊者限定のサウナイベントを開催",
      "熱波師ユニット「しゃけのこ」の鮭山未菜美さんと、のこのこ窪田さんが来館。石川県への初降臨",
      "1階大浴場内サウナ「無限の命」と3階大浴場内サウナ「森の幸」の2か所でアウフグースを実施。11月30日は17:00・18:00・22:00、12月1日は9:00から「おはようロウリュ」",
      "11月30日19:00からは「しゃけのこ」×『北欧』のディナーショーを開催。定員は男女各20名で、専用プランでの予約が必要"
    ],
    body: [
      {
        type: "p",
        text: "山代温泉にある老舗旅館「吉田屋 山王閣」では、2026年11月30日（月）に、ご宿泊のお客様限定のサウナイベントを開催します。日本を代表する熱波師ユニット「しゃけのこ」と、サウナの聖地『北欧』とのコラボレーションを、2日間にわたって楽しめる特別プランです。発表を行ったのは一般社団法人加賀市観光交流機構で、吉田屋山王閣の公式サイトでも11月1日からイベントの開催が案内されています。石川県では初めてとなる「しゃけのこ」の降臨に、サウナ好きの注目が集まりそうです。"
      },
      {
        type: "h2",
        text: "「しゃけのこ」と『北欧』、石川に集結する顔ぶれ"
      },
      {
        type: "p",
        text: "イベントの主役は、熱波師ユニット「しゃけのこ」の2人です。鮭山未菜美さんは「日本一予約が取れない熱波師」と紹介され、アウフグース世界大会日本選手権の団体部門で2022年・2024年・2025年に優勝しています。のこのこ窪田さんは、アウフグース世界大会日本選手権で2024年に個人優勝、2025年に団体優勝、2026年に個人優勝を果たした実力者です。さらにゲストとして、サウナブームの火つけ役となった「サ道」の舞台、サウナの聖地『北欧』の菅支配人・たくぞうちゃんも来館します。ここでしか聞けないサウナトークや、『北欧』×『加賀温泉郷サウナ部』コラボ記念グッズのプレゼントも用意されています。"
      },
      {
        type: "h2",
        text: "2か所のサウナで朝も夜もアウフグース"
      },
      {
        type: "p",
        text: "吉田屋山王閣には、1階大浴場内サウナ「無限の命」と、3階大浴場内サウナ「森の幸」の2か所のサウナがあります。イベントではこの2か所を使い、夜も朝も「しゃけのこ」によるアウフグースを楽しめます。11月30日は17:00から女性1階・男性3階で同時にアウフグースが始まり、18:00には男性3階で「しゃけのこ」のアウフグース、22:00には女性1階で「おやすみロウリュ」が行われます。翌12月1日は9:00から男性1階で「おはようロウリュ」が実施されます。宿泊してこそ味わえる、朝と夜の両方のアウフグースが、このプランの醍醐味です。"
      },
      {
        type: "table",
        caption: "サウナイベントのスケジュール（公式発表）",
        head: [
          "日時",
          "内容",
          "会場・担当"
        ],
        rows: [
          [
            "11月30日 17:00〜",
            "アウフグース",
            "女性1階大浴場内サウナ（鮭山未菜美さん）・男性3階大浴場内サウナ（のこのこ窪田さん）"
          ],
          [
            "11月30日 18:00〜",
            "アウフグース",
            "男性3階大浴場内サウナ（しゃけのこ）"
          ],
          [
            "11月30日 19:00〜",
            "しゃけのこ＆北欧ディナーショー",
            "3階宴会場（サウナトーク・クイズ大会、特別メニュー、フリードリンク付）"
          ],
          [
            "11月30日 22:00〜",
            "おやすみロウリュ",
            "女性1階大浴場内サウナ（鮭山未菜美さん）"
          ],
          [
            "12月1日 7:00〜9:00",
            "ご朝食",
            "4階お食事処「和味」（和洋バイキング）"
          ],
          [
            "12月1日 9:00〜",
            "おはようロウリュ",
            "男性1階大浴場内サウナ（のこのこ窪田さん）"
          ]
        ]
      },
      {
        type: "h2",
        text: "ディナーショーはサウナトークとクイズ大会"
      },
      {
        type: "p",
        text: "11月30日19:00からは、3階宴会場で「しゃけのこ」×「北欧」のディナーショーが開かれます。サウナトークやクイズ大会が楽しめるほか、夕食はこの日だけの特別メニューが用意され、ビールなどのアルコールを含むフリードリンク（飲み放題）付きです。イベント参加者限定の『北欧』×『加賀温泉郷サウナ部』コラボ記念グッズのプレゼントに加え、しゃけのこグッズの販売や、コラボグッズの限定販売もあります。サウナに入るだけでなく、熱波師や『北欧』の支配人と直接ふれあえる時間が、このイベントの特別なところです。"
      },
      {
        type: "h2",
        text: "宿泊者限定、男女各20名の特別プラン"
      },
      {
        type: "p",
        text: "このイベントは、吉田屋山王閣にご宿泊のお客様限定で、プランは男女各20名様限定となります。定員に達し次第、販売は終了します。専用プランが用意されており、このプランで予約したお客様は、アウフグースを優先的に受けることができます。夕食はディナーショーへの参加となります。プログラムや時間は、当日の状況により変更される場合があります。山代温泉の老舗旅館で、2日間にわたって「しゃけのこ」の熱波を浴びる機会は、石川県では初めてのことです。参加を検討する方は、早めに専用プランの空きを確認するのがよさそうです。"
      },
      {
        type: "factbox",
        title: "「しゃけのこ」×北欧 サウナイベントの概要（公式発表）",
        rows: [
          {
            label: "開催日",
            value: "2026年11月30日（月）・12月1日（火）"
          },
          {
            label: "会場",
            value: "吉田屋 山王閣（石川県加賀市・山代温泉）"
          },
          {
            label: "対象",
            value: "ご宿泊のお客様限定"
          },
          {
            label: "定員",
            value: "男女各20名（定員に達し次第販売終了）"
          },
          {
            label: "出演",
            value: "しゃけのこ（鮭山未菜美さん・のこのこ窪田さん）、『北欧』菅支配人・たくぞうちゃん"
          },
          {
            label: "予約",
            value: "専用プランで受付"
          }
        ]
      }
    ],
    caution: "宿泊者限定のイベントです。専用プランでの予約が必要で、定員は男女各20名です。プログラムや時間は当日の状況により変更される場合があります。",
    action: "専用プランの空きを吉田屋山王閣の公式サイトで確認してから予約してください。",
    sources: [
      {
        label: "一般社団法人加賀市観光交流機構 プレスリリース「しゃけのこ×北欧×吉田屋山王閣」（PR TIMES、2026年11月20日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000128.000076294.html"
      },
      {
        label: "吉田屋山王閣 公式サイト「【11月30日 しゃけのこ石川初降臨】サウナイベント開催！」（2026年11月20日確認）",
        url: "https://www.sannoukaku.com/news/archives/1094"
      }
    ],
    sourcesCheckedAt: "2026-11-20",
    heroAlt: "吉田屋山王閣の「しゃけのこ」×北欧サウナイベントを伝えるタイトルカード"
  },
  {
    slug: "goodsauna-sapporo-1st-anniversary-2026",
    searchTitle: "goodsauna & spa SAPPORO開業1周年のイベント｜2026年11月20〜23日、入館料は1時間1,780円まで",
    status: "published",
    category: "event",
    title: "すすきの駅直結のサウナが開業1周年。最大23時間滞在「goodsauna & spa SAPPORO」で熱波・音楽・北海道グルメの4日間感謝祭",
    lead: "すすきの駅直結の温浴施設「goodsauna & spa SAPPORO」が、2026年11月20日から23日までの4日間、開業1周年を記念した「1周年感謝祭」を開催しています。北海道惣菜とワインのペアリング、チルアウトライブ、周年祭アウフグース、ガラポン抽選会、貼り絵展、限定フード＆ドリンクの6つの特別企画を用意。11月21日には館内ラウンジで生演奏のチルアウトライブも行われます。最大23時間滞在できる滞在型サウナの1周年を、サウナと食と音楽で祝う4日間です。",
    publishedAt: "2026-11-21",
    updatedAt: "2026-11-21",
    prefecture: "北海道",
    facilityIds: [
      "si-105166"
    ],
    eventEndDate: "2026-11-23",
    points: [
      "2026年11月20日（金）から11月23日（月・祝）までの4日間、開業1周年を記念した「1周年感謝祭」を開催",
      "11月21日（土）17:30〜18:00、館内ラウンジでチルアウトライブ『Dreamer』を実施。歌・ギター・ハーモニカの生演奏",
      "すすきの駅直結で最大23時間滞在可能。サウナエリアは約100平方メートル",
      "入館料は1時間まで1,780円、1〜3時間2,980円、3時間以上4,480円（いずれも税込）"
    ],
    body: [
      {
        type: "p",
        text: "グッドルーム株式会社が運営する「goodsauna & spa SAPPORO」は、札幌市中央区の複合施設「COCONO SUSUKINO」3階にある温浴施設です。2025年11月の開業から1年。観光客や地元ワーカー、すすきので夜を楽しむ人たちに利用されてきました。開業1周年を記念する「1周年感謝祭」は2026年11月20日（金）から11月23日（月・祝）までの4日間。期間中は通常の入館料で、北海道惣菜とワインのペアリング、チルアウトライブ、周年祭アウフグース、ガラポン抽選会、貼り絵展、限定フード＆ドリンクの6つの特別企画を楽しめます。施設は「サウナ×食・音楽・エンタメ」をテーマに掲げ、友人やカップルでも一日中楽しめる4日間にするとしています。"
      },
      {
        type: "h2",
        text: "6つの特別企画。「サウナ×食・音楽・エンタメ」の4日間"
      },
      {
        type: "p",
        text: "感謝祭のテーマは「サウナ×食・音楽・エンタメ」。友人やカップルでも一日中楽しめる内容として、6つの特別企画が用意されています。北海道惣菜とワインのペアリングは750円（税込）で楽しめます。チルアウトライブでは歌・ギター・ハーモニカの生演奏が館内ラウンジに響きます。周年祭アウフグースでは、1周年を祝う特別な熱波がサウナ室に届けられます。ガラポン抽選会、貼り絵展、限定フード＆ドリンクも期間中に実施されます。貼り絵展は11月29日（日）まで展示が続きます。"
      },
      {
        type: "h2",
        text: "本日11月21日はチルアウトライブ『Dreamer』を開催"
      },
      {
        type: "p",
        text: "11月21日（土）17:30〜18:00には、館内ラウンジで1周年スペシャル チルアウトライブ『Dreamer』が開かれます。歌・ギター・ハーモニカの生演奏を、サウナ後の“ととのい”空間で楽しむ大人のチルタイムです。最新の開催時間は、施設のInstagramの固定投稿で案内されています。ライブを目当てに行く場合は、出かける前にInstagramで時間を確認しておくと安心です。"
      },
      {
        type: "h2",
        text: "最大23時間滞在。約100平方メートルのサウナエリア"
      },
      {
        type: "p",
        text: "goodsauna & spa SAPPOROは、すすきの駅直結で最大23時間滞在できる温浴施設です。営業時間は11:00から翌10:00までで、最終入館は9:30です。サウナエリアは約100平方メートルで、エリア最大級の規模をうたいます（サウナイキタイ調べ／収容人数最大数）。2026年1月のリニューアルでは、男女各サウナ室にハーブ蒸留器を設置し、ラウンジを拡張。漫画約1,000冊の増冊やボードゲームの導入も行われ、デートや友人同士で「一日中遊べる滞在空間」へと進化しました。サウナに入って、食べて、音楽を聴いて、そのまま滞在する。そんな過ごし方ができる施設です。"
      },
      {
        type: "h2",
        text: "料金と利用案内"
      },
      {
        type: "p",
        text: "入館料は通常料金で、感謝祭の企画の多くは入館料に含まれます。1時間まで1,780円、1〜3時間2,980円（会員2,480円）、3時間以上4,480円（会員3,980円）で、土日祝は200円、深夜2時から朝6時の滞在は1,000円が加算されます。北海道惣菜とワインのペアリングは750円（税込）の別料金です。4日間の感謝祭は11月23日（月・祝）の営業終了、24日10:00まで。貼り絵展のみ11月29日（日）まで続きます。すすきの駅直結のため、電車での行き帰りも便利です。1周年の感謝祭をきっかけに、2年目のgoodsauna & spa SAPPOROを初めて訪れてみるのもよさそうです。"
      },
      {
        type: "table",
        caption: "入館料（通常・税込、公式発表）",
        head: [
          "利用時間",
          "料金"
        ],
        rows: [
          [
            "1時間まで",
            "1,780円"
          ],
          [
            "1〜3時間",
            "2,980円（会員2,480円）"
          ],
          [
            "3時間以上",
            "4,480円（会員3,980円）"
          ],
          [
            "加算",
            "土日祝は200円、深夜2時〜朝6時の滞在は1,000円"
          ]
        ]
      },
      {
        type: "factbox",
        title: "「1周年感謝祭」の概要（公式発表）",
        rows: [
          {
            label: "開催期間",
            value: "2026年11月20日（金）〜11月23日（月・祝）"
          },
          {
            label: "場所",
            value: "北海道札幌市中央区南4条西4-1-1 COCONO SUSUKINO 3階"
          },
          {
            label: "営業時間",
            value: "11:00〜翌10:00（最終入館9:30）"
          },
          {
            label: "運営",
            value: "グッドルーム株式会社"
          },
          {
            label: "特別企画",
            value: "北海道惣菜×ワインのペアリング、チルアウトライブ、周年祭アウフグース、ガラポン抽選会、貼り絵展、限定フード＆ドリンク"
          }
        ]
      }
    ],
    caution: "北海道惣菜とワインのペアリングは750円（税込）の別料金です。チルアウトライブの最新の時間は施設のInstagramの固定投稿で案内されています。賞品のある企画は数に限りがあり、なくなり次第終了します。",
    action: "感謝祭の期間とライブの最新時間を施設の公式Instagramで確認してから、すすきのへ出かけてください。",
    statusNote: "この記事の情報源は、運営会社（グッドルーム株式会社）のプレスリリース1件です。企画の詳細な時間割は公式SNSで順次案内されています。",
    sources: [
      {
        label: "グッドルーム株式会社 プレスリリース「すすきの駅直結の最大23時間滞在できる『goodsauna & spa SAPPORO』が開業1周年！11月20日（金）より熱波・音楽・北海道グルメが融合する『1周年感謝祭』を4日間開催」（PR TIMES、2026年11月20日発表、2026年11月21日確認）",
        url: "https://prtimes.jp/main/html/rd/p/000000141.000046420.html"
      }
    ],
    sourcesCheckedAt: "2026-11-21",
    heroAlt: "goodsauna & spa SAPPOROの開業1周年感謝祭を伝えるタイトルカード"
  },
  {
    slug: "capsule-spa-replus-sendai-renewal",
    searchTitle: "Capsule & Spa Re.Plus（仙台・国分町）のリニューアル｜2026年11月11日、宿泊は平日3,800円から",
    status: "published",
    category: "renewal",
    title: "平日3,800円でサウナも快眠も。仙台・国分町にカプセル＆スパ「Re.Plus」が11月11日リニューアルオープン",
    lead: "仙台・国分町の「カプセルホテルリーブス」が、2026年11月11日に「Capsule & Spa Re.Plus（カプセル＆スパ リプラス）」としてリニューアルオープンしました。男女別のカプセルルーム全76床に、男性専用の大浴場・サウナと共用スペースを備えたサウナ宿です。宿泊料金は月〜木・日・祝日が3,800円から。地下鉄「勾当台公園駅」から徒歩5分で、出張や終電後の宿泊にも使いやすい一軒です。旧ポイントカードの特別対応は2027年2月28日まで受け付けています。",
    publishedAt: "2026-11-21",
    updatedAt: "2026-11-21",
    prefecture: "宮城県",
    facilityIds: [
      "manual-miyagi-capsule-spa-replus"
    ],
    points: [
      "2026年11月11日（水）、「カプセルホテルリーブス」が「Capsule & Spa Re.Plus」としてリニューアルオープン",
      "カプセルルームは男女別専用エリアで全76床。男性専用の大浴場・サウナとフリースペースを備える",
      "宿泊料金は月〜木・日・祝日3,800円〜、金曜日5,800円〜、土・祝前日6,800円〜（いずれも税込）",
      "旧ポイントカードの特別対応は2027年2月28日まで。300ポイント以上で1泊無料券と交換できる"
    ],
    body: [
      {
        type: "p",
        text: "2026年11月11日（水）、仙台市青葉区国分町のカプセルホテルが新しい名前で生まれ変わりました。旧「カプセルホテルリーブス」が「Capsule & Spa Re.Plus（カプセル＆スパ リプラス）」としてリニューアルオープンしたのです。東北有数の歓楽街・国分町の真ん中で、「本格サウナと、広いお風呂」をうたう宿泊施設。男女それぞれの専用カプセルルームをはじめ、男性専用の大浴場・サウナ、ゆったりとくつろげる共用スペースを備えています。公式サイトは、仕事が長引いた夜、出張で仙台に来た夜、会食や飲み会のあと、サウナに入りたい夜といった使い方を紹介し、「今日はもう、帰って寝るだけ」という夜の選択肢として提案しています。"
      },
      {
        type: "h2",
        text: "男女別のカプセル76床。大浴場・サウナは男性専用"
      },
      {
        type: "p",
        text: "カプセルルームは男女それぞれの専用エリアに分かれ、全76床を用意しています。急な出張や終電後でも選びやすい規模です。館内には男性専用の大浴場・サウナがあり、広い湯船で温まってからサウナでじんわり整え、そのまま館内で眠れる動線になっています。フリースペースは休憩やちょっとした作業に使える共用スペースで、宿泊の合間やサウナのあとにも自分のペースで過ごせます。公式サイトは「国分町の真ん中で、最高の『ととのい』と『快眠』を」と掲げています。"
      },
      {
        type: "h2",
        text: "公式が掲げる3つのポイント"
      },
      {
        type: "p",
        text: "公式サイトが挙げる選ばれる理由は3つです。ひとつめは、男女それぞれが安心して過ごせる空間であること。カプセルルームのフロアには浴室やサウナも備え、宿泊から入浴まで安心して過ごせる環境を整えています。ふたつめは、お風呂とサウナの両方を備えた大浴場。広い湯船で温まり、サウナで整えてから眠れる「ちょっとよくばりな大浴場」です。みっつめは、カプセルルーム全76床のゆとりある規模。混みすぎず、静かすぎない、ビジネス利用にちょうどいい距離感を大切にしているといいます。"
      },
      {
        type: "h2",
        text: "平日3,800円から。料金と利用案内"
      },
      {
        type: "p",
        text: "宿泊料金は月〜木・日・祝日が3,800円から、金曜日が5,800円から、土・祝前日が6,800円からで、いずれも税込です。チェックインは14:00から24:00まで、チェックアウトは10:00です。延長は30分ごとに300円がかかります。バスタオルとフェイスタオルのセットの貸し出しは宿泊時の追加利用として100円です。当日のキャンセルには予約代金の100％のキャンセル料がかかります。地下鉄「勾当台公園駅」から徒歩5分で、仙台駅からも地下鉄で2つめの駅です。支払いは現金とクレジットカードに対応しています。終電を気にせず飲んだあと、そのままお風呂とサウナでさっぱりしてから眠れる。国分町の夜と相性のいい、気軽な一泊です。"
      },
      {
        type: "table",
        caption: "宿泊料金（基本プラン・税込、公式サイト）",
        head: [
          "曜日",
          "料金"
        ],
        rows: [
          [
            "月〜木",
            "3,800円より"
          ],
          [
            "金曜日",
            "5,800円より"
          ],
          [
            "土・祝前日",
            "6,800円より"
          ],
          [
            "日・祝日",
            "3,800円より"
          ]
        ]
      },
      {
        type: "h2",
        text: "旧ポイントカードの特別対応は2027年2月28日まで"
      },
      {
        type: "p",
        text: "リニューアルに伴い、旧「カプセルホテルリーブス」のポイントカードは利用できなくなりました。ただし、リニューアルオープン日から2027年2月28日までの期間に限り、保有ポイント数に応じた特別対応が実施されています。300ポイント以上あればご宿泊1泊無料券と交換でき、無料宿泊券の有効期限は2027年3月31日までです。100〜299ポイントの場合は宿泊料金から1,000円の割引が1回限り適用されます。期間を過ぎると特典交換や割引は受けられなくなるため、旧カードを持っている人は早めの確認が必要です。旧ポイントカードの取り扱いは、公式サイトの2026年10月17日付のお知らせでも案内されています。"
      },
      {
        type: "factbox",
        title: "「Capsule & Spa Re.Plus」の概要（公式サイト）",
        rows: [
          {
            label: "リニューアルオープン",
            value: "2026年11月11日（水）"
          },
          {
            label: "所在地",
            value: "宮城県仙台市青葉区国分町2丁目9-20"
          },
          {
            label: "アクセス",
            value: "地下鉄「勾当台公園駅」徒歩5分"
          },
          {
            label: "カプセルルーム",
            value: "全76床（男女別専用エリア）"
          },
          {
            label: "電話",
            value: "022-261-8020"
          }
        ]
      }
    ],
    caution: "大浴場・サウナは男性専用です。料金はすべて税込で、延長やタオル貸し出しは別料金です。当日のキャンセルには予約代金の100％のキャンセル料がかかります。利用前に公式サイトで最新の案内を確認してください。",
    action: "空室と料金を公式サイトで確認してから予約してください。旧ポイントカードを持っている人は、2027年2月28日までの特別対応もあわせて確認してください。",
    statusNote: "この記事の情報源は、施設の公式サイト1件です。サウナ室の温度や水風呂の詳細は公式サイトに記載がないため、記事内では断定していません。",
    sources: [
      {
        label: "Capsule & Spa Re.Plus 公式サイト「2026年11月11日（水）リニューアルオープンのお知らせ」（2026年10月16日掲載、2026年11月21日確認）",
        url: "https://capsulespa-replus.com/"
      }
    ],
    sourcesCheckedAt: "2026-11-21",
    heroAlt: "仙台・国分町の「Capsule & Spa Re.Plus」リニューアルオープンを伝えるタイトルカード"
  },
  {
    "slug": "centurion-sauna-edo-tokyo-renewal",
    "searchTitle": "ザ・センチュリオンサウナ 江戸東京（上野）のリニューアル｜2026年12月12日、100℃超の大型サウナ",
    "status": "published",
    "category": "renewal",
    "title": "上野で40年の老舗サウナが別物に。100℃超の大型サウナと2種の水風呂で「ザ・センチュリオンサウナ 江戸東京」が12月12日に生まれ変わる",
    "lead": "東京・上野で約40年にわたり親しまれてきた「上野ステーションホステル オリエンタル1」が、2026年12月12日に「ザ・センチュリオンサウナ レスト＆ステイ 江戸東京」としてグランドリニューアルオープンします。100℃を超える大型サウナ、シングル水風呂と16℃のバイブラ水風呂、毎日開催のスタッフロウリュに、ジムエリアとコワーキングスペースの新設まで。公式のお知らせと運営会社の発表をもとに、変わる中身を整理しました。",
    "publishedAt": "2026-11-22",
    "updatedAt": "2026-11-22",
    "prefecture": "東京都",
    "facilityIds": [
      "manual-tokyo-centurion-edo-tokyo"
    ],
    "points": [
      "2026年12月12日（土）、旧「上野ステーションホステル オリエンタル1」が「ザ・センチュリオンサウナ レスト＆ステイ 江戸東京」としてグランドリニューアルオープン",
      "サウナはツインヒーター完備・30名以上収容可能な100℃超の大型サウナ。スタッフロウリュ（熱波）は毎日開催",
      "水風呂は一桁台のシングル水風呂と、16℃のバイブラ水風呂の2種を用意",
      "ジムエリアとコワーキングスペースを新設。料金・営業時間は公式サイトで随時更新と案内されている"
    ],
    "body": [
      {
        "type": "p",
        "text": "上野の駅前に、下町のサウナ文化を支えてきた一軒があります。「上野ステーションホステル オリエンタル1」です。約40年にわたって営業してきたこの施設が、2026年12月12日（土）に全面リニューアルし、「ザ・センチュリオンサウナ レスト＆ステイ 江戸東京」として生まれ変わります。運営する株式会社センチュリオンインターナショナルは札幌にも同ブランドのサウナ施設を展開しており、江戸東京はその新しい拠点です。公式サイトのお知らせ（2026年11月17日掲載）は「大浴場・サウナ＆新エリア爆誕！」と掲げ、サウナ・浴場の刷新に加えて、ジムエリアとコワーキングスペースの新設を案内しています。施設名が変わるのは12月12日からで、場所はこれまでと同じ上野6丁目のオリエンタルビルです。同社は札幌の「ザ・センチュリオンサウナ レスト＆ステイ札幌」など、サウナを備えた宿泊施設を各地で運営しています。"
      },
      {
        "type": "h2",
        "text": "サウナは100℃超・30名以上収容、熱波は毎日"
      },
      {
        "type": "p",
        "text": "リニューアルの中心は大浴場とサウナです。公式の案内では、ツインヒーターを備え、30名以上を収容できる100℃超の大型サウナが目玉とされています。2台のヒーターで大きな室を均一に熱する構成は、大人数が入っても温度が落ちにくいのが利点です。さらに、スタッフがタオルで熱波を送るスタッフロウリュ（熱波）を毎日開催すると案内されています。決まった時間に熱波師のロウリュがある施設は、仕事帰りに立ち寄る人にとって予定を立てやすい存在です。プレスリリースでは、王道のサウナ体験を支える設備を充実させる方針が示されており、老舗の「熱さ」を新しい設備で受け継ぐリニューアルといえます。"
      },
      {
        "type": "h2",
        "text": "水風呂はシングルと16℃の2種"
      },
      {
        "type": "p",
        "text": "冷やす側も2段構えです。水風呂は、水温が一桁台のシングル水風呂と、16℃のバイブラ水風呂の2種が用意されます。しっかり冷やしたい日はシングル、長く浸かって整えたい日は16℃と、その日の体調と好みで選べる構成です。プレスリリースでは、大きな湯船と水風呂に加えて、休息スペースにはととのいベンチやギャラクシーチェアを配置するとされています。熱いサウナ、冷たい水風呂、腰かけて休む外気浴に近い休息まで、動線の中で完結する設計です。洗い場やロッカーの規模もプレスリリースで案内されており、大型のサウナ室に見合う収容力を持つ施設になります。"
      },
      {
        "type": "h2",
        "text": "ジムとコワーキングも新設。汗を流して、鍛えて、働ける"
      },
      {
        "type": "p",
        "text": "今回のリニューアルは浴場だけではありません。公式お知らせは、ジムエリアの新設とコワーキングスペースの新設を明記しています。サウナで汗を流し、ジムで体を動かし、コワーキングで仕事をする。宿泊できる「レスト＆ステイ」の名のとおり、滞在全体を一軒でまかなう施設に変わります。フロントや飲食スペースも刷新されるとプレスリリースは伝えています。上野駅に近い立地を生かし、出張や旅行の拠点としても、近隣で働く人の日常の整え場としても使える一軒になりそうです。コンセプトは「江戸下町の稽古場」。汗を流して心身を鍛え、ひと息ついて、また明日へ向かう場所という位置づけです。"
      },
      {
        "type": "factbox",
        "title": "「ザ・センチュリオンサウナ レスト＆ステイ 江戸東京」の概要（公式発表）",
        "rows": [
          {
            "label": "リニューアルオープン",
            "value": "2026年12月12日（土）"
          },
          {
            "label": "所在地",
            "value": "東京都台東区上野6-9-9（オリエンタルビル）"
          },
          {
            "label": "旧施設名",
            "value": "上野ステーションホステル オリエンタル1"
          },
          {
            "label": "サウナ",
            "value": "100℃超・30名以上収容・ツインヒーター完備、スタッフロウリュ毎日開催"
          },
          {
            "label": "水風呂",
            "value": "シングル水風呂、16℃のバイブラ水風呂"
          }
        ]
      },
      {
        "type": "h2",
        "text": "料金と営業時間はこれから発表"
      },
      {
        "type": "p",
        "text": "2026年11月22日時点で、料金と営業時間は公式サイトにまだ掲載されていません。公式サイトは「基本情報は随時更新いたします」と案内しており、開業が近づくにつれて公表される見込みです。プレオープンイベントの参加券はクラウドファンディングのMakuakeで扱われており、12月10日に女性専用、12月11日に男性専用のプレオープンイベントが予定されています。一般の利用は12月12日のグランドリニューアルオープンからです。料金や営業時間、予約方法が公表され次第、この記事も更新します。まずは12月12日、上野の老舗がどんな姿で戻ってくるかを見届けたいところです。上野はサウナ施設の集まるエリアでもあり、老舗の戻ってくる姿は近隣の施設との違いでも注目されます。"
      }
    ],
    "caution": "料金・営業時間は2026年11月22日時点で公式サイトに未掲載です（随時更新と案内）。一般の利用開始は2026年12月12日で、それまでは利用できません。最新の案内は公式サイトで確認してください。",
    "action": "公式サイトで料金・営業時間の続報を確認してください。サ印帳では施設ページを「開業予定」として掲載しており、開業後に押印できるようになります。",
    "statusNote": "料金と営業時間は公式サイトで「随時更新」とされており未公表のため、記事内では断定していません。",
    "sources": [
      {
        "label": "ザ・センチュリオンサウナ レスト＆ステイ 江戸東京 公式サイト お知らせ「2026年12月12日グランドリニューアルオープン！」（2026年11月17日掲載、2026年11月22日確認）",
        "url": "https://www.centurion-hotel.com/oriental_1/news/detail/1339/"
      },
      {
        "label": "株式会社センチュリオンインターナショナル プレスリリース「上野で40年。下町に愛されたサウナが、新たな歴史へ」（PR TIMES、2026年10月15日配信、2026年11月22日確認）",
        "url": "https://prtimes.jp/main/html/rd/p/000000027.000057502.html"
      }
    ],
    "sourcesCheckedAt": "2026-11-22",
    "heroAlt": "上野の老舗サウナ「ザ・センチュリオンサウナ レスト＆ステイ 江戸東京」のリニューアルオープンを伝えるタイトルカード"
  },
  {
    "slug": "karinnoyu-iifuro-day-2026",
    "searchTitle": "おふろcafe かりんの湯のいい風呂の日｜2026年11月26日、ポイント10倍とコラボアウフグース全4回",
    "status": "published",
    "category": "event",
    "title": "「お風呂の年」のいい風呂の日はポイント10倍。おふろcafe かりんの湯で11月26日にコラボアウフグース全4回",
    "lead": "千葉・香取の農園リゾートTHE FARM内にある「おふろcafe かりんの湯」が、2026年11月26日（木）の「いい風呂の日」に、会員ポイント10倍と入会料無料、回数券の特典を実施します。当日はスタッフ同士のコラボアウフグースも全4回開催。2026年は西暦の下3桁が「026（おふろ）」と読める「お風呂の年」で、「1126（いいふろ）」と重なる特別な一日です。公式の案内をもとに、当日の特典を整理しました。",
    "publishedAt": "2026-11-22",
    "updatedAt": "2026-11-22",
    "prefecture": "千葉県",
    "facilityIds": [
      "st-chiba-1781"
    ],
    "eventEndDate": "2026-11-26",
    "points": [
      "2026年11月26日（木）の「いい風呂の日」に、会員ポイントが通常の10倍に。入館料100円ごとに50ポイントがたまる",
      "会員入会料（通常220円・税込）が当日は無料。年会費はかからない",
      "公式LINEクーポンの提示で、回数券1冊につきフリータイム招待券1枚をプレゼント",
      "スタッフ「いのちっち」のコラボアウフグースを16:00・18:00・20:00・22:00の全4回開催"
    ],
    "body": [
      {
        "type": "p",
        "text": "2026年は、西暦の下3桁が「026（おふろ）」と並ぶ、1,000年に一度の「お風呂の年」だそうです。そして11月26日は「1126（いいふろ）」の語呂にちなんだ「いい風呂の日」。この重なりに合わせて、千葉県香取市の農園リゾートTHE FARM内にある温浴施設「おふろcafe かりんの湯」が、2026年11月26日（木）に一日限りの特典とイベントを実施します。公式サイトのお知らせ（2026年11月20日掲載）をもとに、会員ポイントの10倍付与、入会料無料、回数券の特典、そして全4回のコラボアウフグースの中身を整理しました。営業時間は7:00〜24:00です。おふろcafeは、湯に浸かるだけでなく、本を読んだり休んだりしながら長く過ごせる滞在型の温浴ブランドで、かりんの湯はその中でも農園リゾートに併設された店舗です。"
      },
      {
        "type": "h2",
        "text": "会員ポイントは10倍。フリータイムなら550ポイント"
      },
      {
        "type": "p",
        "text": "かりんの湯の「おふろcafe会員」は、入館料100円（税込）ごとに通常5ポイントがたまる仕組みで、毎月26日は通常の5倍になっています。これが11月26日は10倍に引き上げられ、100円ごとに50ポイントが付与されます。公式の例では、平日大人フリータイムの会員料金1,180円（税込）の場合、通常55ポイントのところ当日は550ポイントがたまります。ポイントは1ポイント=1円として入館料や飲食・物販に使え、有効期限は最終利用日から2年間です。付与の対象は入館料のみで、100円未満は切り捨てになります。普段から通っている人ほど差が出る、年に一度の大型付与です。"
      },
      {
        "type": "h2",
        "text": "入会料は無料、回数券には招待券のおまけ"
      },
      {
        "type": "p",
        "text": "会員でない人にも当日の特典があります。通常220円（税込）の会員入会料が、11月26日は無料になります。年会費はかからず、入会はフロントで申し込めます。会員になるとフリータイム入館料が100円引きになるため、この日に入会して、そのままポイント10倍の対象になる流れが作れます。さらに、公式LINEの対象クーポンを提示して回数券を購入すると、1冊につきフリータイム招待券1枚がプレゼントされます。対象はフリータイム・120分・朝風呂の各回数券です。なお、回数券の購入は現金のみの扱いです。当日にまとめて買う予定がある人は、クーポンの表示と現金の用意を忘れずに。"
      },
      {
        "type": "h2",
        "text": "コラボアウフグースは全4回、各回に「チャレンジ」も"
      },
      {
        "type": "p",
        "text": "サウナ側の目玉は、スタッフ同士のコラボアウフグースです。かりんの湯のアウフグーススタッフ「いのちっち」が、各回で異なるスタッフと組み、全4回すべてをコラボ回として開催します。各回のアウフグースのあとには「いのちっちチャレンジ」と題したお楽しみ企画も予定されています。セルフロウリュ式のバレルサウナやアウフグースで知られる施設だけに、「いい風呂の日」ならではの熱波を受けられる一日です。回ごとの組み合わせと時刻は次のとおりです。"
      },
      {
        "type": "table",
        "caption": "コラボアウフグースの実施時刻と組み合わせ（2026年11月26日、公式案内）",
        "head": [
          "時刻",
          "組み合わせ"
        ],
        "rows": [
          [
            "16:00",
            "いのちっち × ふじ"
          ],
          [
            "18:00",
            "いのちっち × ゆらたに"
          ],
          [
            "20:00",
            "いのちっち × 飛んでみいな"
          ],
          [
            "22:00",
            "いのちっち × Don't Morry × がく"
          ]
        ]
      },
      {
        "type": "h2",
        "text": "天然温泉と1万冊の漫画。農園リゾートで過ごす一日"
      },
      {
        "type": "p",
        "text": "かりんの湯は、地下1,500mからくみ上げる天然温泉を備えた温浴施設です。セルフロウリュ式のバレルサウナやアウフグースイベントに加え、館内には1万冊の漫画・雑誌やハンモックがあり、湯上がりも裸足でくつろげる空間になっています。農園リゾートTHE FARMの中にあるため、畑に囲まれた環境で一日を過ごせるのも特徴です。「いい風呂の日」は平日ですが、ポイント10倍と入会無料、回数券の特典が重なるのはこの日だけです。香取方面へ行く予定がある人は、11月26日に合わせて訪れる価値があります。営業は朝7:00から24:00までで、仕事帰りに20:00や22:00のアウフグースへ合わせる計画も立てられます。コラボの組み合わせは4回とも異なるため、複数回受けて違いを楽しむこともできます。"
      },
      {
        "type": "factbox",
        "title": "「いい風呂の日」特典の概要（公式案内）",
        "rows": [
          {
            "label": "実施日",
            "value": "2026年11月26日（木）"
          },
          {
            "label": "営業時間",
            "value": "7:00〜24:00"
          },
          {
            "label": "ポイント",
            "value": "入館料100円ごとに50ポイント（通常の10倍）"
          },
          {
            "label": "入会料",
            "value": "当日無料（通常220円・税込、年会費なし）"
          },
          {
            "label": "所在地",
            "value": "千葉県香取市西田部1-1（農園リゾートTHE FARM内）"
          }
        ]
      }
    ],
    "caution": "ポイントの付与対象は入館料のみで、100円未満は切り捨てです。回数券の購入は現金のみ。アウフグースの時刻と出演者は変更される場合があります。当日の案内は公式サイトで確認してください。",
    "action": "行く前に公式サイトで当日の案内を確認し、回数券を買う予定の人は公式LINEのクーポンを表示できるようにしておきましょう。",
    "sources": [
      {
        "label": "おふろcafe かりんの湯 公式サイト お知らせ「11月26日（木）いい風呂の日｜会員ポイント10倍＆全4回のコラボアウフグース」（2026年11月20日掲載、2026年11月22日確認）",
        "url": "https://www.thefarm.jp/karinnoyu/news/2931/"
      },
      {
        "label": "株式会社ザファーム プレスリリース「おふろcafe かりんの湯で会員ポイント10倍」（オリコンニュース掲載、2026年11月22日確認）",
        "url": "https://www.oricon.co.jp/pressrelease/3097270/"
      }
    ],
    "sourcesCheckedAt": "2026-11-22",
    "heroAlt": "おふろcafe かりんの湯の「いい風呂の日」ポイント10倍とコラボアウフグースを伝えるタイトルカード"
  },
  {
    "slug": "yuranosato-kirari-iifuro-campaign-2026",
    "searchTitle": "湯楽の里・喜楽里の岩下の新生姜コラボ｜全22店舗、新生姜の香り湯は2026年11月26日、6年目",
    "status": "published",
    "category": "event",
    "title": "3店舗めぐって2,000円。湯楽の里・喜楽里の全22店舗で「ご湯印めぐり手形」と新生姜コラボのいい風呂キャンペーン",
    "lead": "日帰り温浴施設「湯楽の里」「喜楽里」が、2026年11月21日（土）から29日（日）まで、首都圏1都6県の全22店舗で「いい風呂キャンペーン」を開催しています。目玉は、好きな3店舗を利用できるヒノキの「ご湯印めぐり手形」（1枚2,000円）。岩下の新生姜とのコラボレーションも6年目を迎え、11月26日の「いい風呂の日」には香り湯とアプリのスタンプ3倍が重なります。公式の特設ページをもとに、キャンペーンの中身を整理しました。",
    "publishedAt": "2026-11-22",
    "updatedAt": "2026-11-22",
    "prefecture": "全国",
    "facilityIds": [
      "st-saitama-1697",
      "manual-tokyo-yurakunosato-kunitachi",
      "st-chiba-1753",
      "si-ibaraki-1141",
      "st-ibaraki-357",
      "manual-tokyo-yurakunosato-akishima"
    ],
    "eventEndDate": "2026-11-29",
    "points": [
      "2026年11月21日（土）〜29日（日）、湯楽の里・喜楽里の全22店舗で「いい風呂キャンペーン」を開催",
      "ヒノキの「ご湯印めぐり手形」は1枚2,000円で、好きな3店舗を1回ずつ利用できる（各店先着100枚、利用期限は2027年6月30日）",
      "岩下の新生姜コラボは11月30日まで。「新生姜の香り湯」は11月26日の「いい風呂の日」に全店で実施",
      "11月26日は公式アプリの来店スタンプが通常の3倍。期間中は特典付き回数券も販売"
    ],
    "body": [
      {
        "type": "p",
        "text": "11月26日の「いい風呂の日」に合わせた大型キャンペーンが、首都圏の日帰り温浴チェーンで始まっています。株式会社スパサンフジが運営する「湯楽の里」と「喜楽里」は、2026年11月21日（土）から29日（日）まで、1都6県の全22店舗で「いい風呂キャンペーン」を開催中です。公式の特設ページによると、今年の目玉は店舗をめぐる楽しさを形にした「ご湯印めぐり手形」です。あわせて、6年目の開催となる岩下の新生姜とのコラボレーションや、特典付き回数券の販売、公式アプリのスタンプ特典も用意されています。サ印帳の利用者にとっては、「ご湯印」を集める楽しみがそのまま湯めぐりの動機になる企画です。湯楽の里・喜楽里は、首都圏で22店舗を展開する日帰り温浴チェーンで、サ印帳にも各地の店舗が収録されています。"
      },
      {
        "type": "h2",
        "text": "「ご湯印めぐり手形」は2,000円で3店舗"
      },
      {
        "type": "p",
        "text": "「ご湯印めぐり手形」は、ヒノキでできた手形の形をしたパスです。価格は1枚2,000円で、湯楽の里・喜楽里の中から好きな3店舗を、1店舗につき1回ずつ利用できます。各店舗で「ご湯印」を集めながらめぐる仕組みで、販売は11月21日から、各店先着100枚・数量限定です。利用期限は2027年6月30日までと長く、年内に行けなくても春先まで使えます。1店舗あたり約667円で入れる計算になり、ふだん行かない店舗を開拓するきっかけとしても割のいい内容です。公式Instagramでは、全店共通招待券が当たるプレゼントキャンペーンもあわせて実施されています。売り切れ次第終了のため、狙っている人は早めの購入が確実です。"
      },
      {
        "type": "h2",
        "text": "6年目の岩下の新生姜コラボは11月30日まで"
      },
      {
        "type": "p",
        "text": "岩下食品「岩下の新生姜」とのコラボレーションは、2026年で6年目の開催です。期間は11月10日（火）から30日（月）まで。「岩下の新生姜の香り湯」は、新生姜の粉末とエキスを使ったピンク色のお風呂で、11月11日（水）の「岩下の新生姜の日」と、11月26日（木）の「いい風呂の日」に全店で実施されるほか、店舗ごとに別の日にも開かれます。レストランではコラボメニューが提供され、注文するとコラボシールが1枚もらえます。売店では自宅用の「香り湯」入浴剤やお菓子も販売され、対象商品を3点以上買うとシールがもらえる企画もあります。マスコットの「イワシカ®」が登場する子ども向けイベントを開く店舗もあります。"
      },
      {
        "type": "h2",
        "text": "26日はアプリのスタンプ3倍、回数券は特典付き"
      },
      {
        "type": "p",
        "text": "細かい特典も重なります。11月26日（木）の「いい風呂の日」当日は、湯楽の里・喜楽里公式アプリの来店スタンプが通常の3倍付与されます。また、キャンペーン期間中（11月21日〜29日）は特典付きの入館・入浴回数券を販売しており、1冊購入ごとに各店が用意した特典が1つ付きます。特典の内容や販売形態は店舗ごとに異なり、招待券が特典の場合は有効期限が2027年2月28日までと案内されています。手形・コラボ・回数券・アプリと、切り口の違う特典がそろっているため、自分の通い方に合うものを選べるのが今回のキャンペーンの特徴です。"
      },
      {
        "type": "factbox",
        "title": "「いい風呂キャンペーン」の概要（公式特設ページ）",
        "rows": [
          {
            "label": "開催期間",
            "value": "2026年11月21日（土）〜29日（日）"
          },
          {
            "label": "対象店舗",
            "value": "湯楽の里・喜楽里 全22店舗（首都圏1都6県）"
          },
          {
            "label": "ご湯印めぐり手形",
            "value": "1枚2,000円（3店舗利用可、各店先着100枚、2027年6月30日まで）"
          },
          {
            "label": "新生姜コラボ",
            "value": "2026年11月10日（火）〜30日（月）"
          },
          {
            "label": "アプリ特典",
            "value": "11月26日は来店スタンプ3倍"
          }
        ]
      },
      {
        "type": "h2",
        "text": "湯めぐりの計画に組み込める9日間"
      },
      {
        "type": "p",
        "text": "対象の22店舗は、湯楽の里17店舗と喜楽里5店舗です。サ印帳にも首都圏の湯楽の里・喜楽里が多数収録されており、この記事からも代表的な店舗のページへ進めます。手形の利用期限は2027年6月30日までありますが、販売は各店先着100枚のため、購入そのものはキャンペーン期間中の早い日が確実です。11月26日には香り湯とスタンプ3倍が重なるため、その日に1店舗目をめぐり、残り2店舗を期限までに回る計画が立てやすくなっています。週末をまたぐ9日間、近場の店舗から湯めぐりを始めてみてください。対象には春日部温泉 湯楽の里、国立温泉 湯楽の里、船橋温泉 湯楽の里、湯楽の里 日立店、昭島温泉 湯楽の里などが含まれます。"
      }
    ],
    "caution": "「ご湯印めぐり手形」は各店先着100枚で、売り切れ次第終了します。コラボメニューの内容と価格、回数券の特典は店舗ごとに異なります。店舗ごとの開催日（香り湯など）は公式サイトで確認してください。",
    "action": "公式の特設ページで対象店舗と店舗ごとの案内を確認してください。手形は数量限定のため、購入はお早めに。",
    "sources": [
      {
        "label": "湯楽の里・喜楽里 公式サイト「いい風呂キャンペーン」特設ページ（2026年11月22日確認）",
        "url": "https://www.yurakirari.com/lp/iifuro2026/"
      },
      {
        "label": "株式会社スパサンフジ プレスリリース「湯楽の里・喜楽里 いい風呂キャンペーン」（CREA掲載、2026年11月22日確認）",
        "url": "https://crea.bunshun.jp/ud/pressrelease/6af29a7b7079c8fdb700002c"
      }
    ],
    "sourcesCheckedAt": "2026-11-22",
    "heroAlt": "湯楽の里・喜楽里の「いい風呂キャンペーン」とご湯印めぐり手形を伝えるタイトルカード"
  },
  {
    "slug": "sendai-korona-no-yu-refresh-2026",
    "searchTitle": "仙台コロナの湯のリフレッシュオープン｜2026年11月19日、オートロウリュ連動の送風機を新設",
    "status": "published",
    "category": "renewal",
    "title": "オートロウリュに合わせて風と光が動く。仙台コロナの湯が11月19日にリフレッシュオープン、記念イベントは30日まで",
    "lead": "天然温泉「仙台コロナの湯」（宮城県仙台市）が、2026年11月19日（木）にリフレッシュオープンしました。男性サウナにはオートロウリュと連動する送風機、男女のサウナには連動する照明演出を新設。洗い場のパーテーションや水飲み場の冷却装置など、細部の快適さも底上げされています。11月30日（月）までの記念イベントとあわせて、運営会社コロナワールドの公式お知らせをもとに整理しました。",
    "publishedAt": "2026-11-22",
    "updatedAt": "2026-11-22",
    "prefecture": "宮城県",
    "facilityIds": [
      "st-miyagi-1410"
    ],
    "points": [
      "2026年11月19日（木）、天然温泉「仙台コロナの湯」がリフレッシュオープン",
      "男性サウナにオートロウリュと連動する送風機を新設。男女サウナにはオートロウリュと連動する照明演出を追加",
      "洗い場の一部にパーテーションを設置し、水飲み場にはより冷たい水を飲める冷却装置を新設",
      "記念イベントは2026年11月30日（月）まで。11月26日（木）は温泉来店ポイント3倍"
    ],
    "body": [
      {
        "type": "p",
        "text": "仙台市宮城野区の大型温浴施設「仙台コロナの湯」が、装いを新たにしました。運営会社のコロナワールドの公式お知らせによると、2026年11月19日（木）にリフレッシュオープンし、サウナと浴場まわりの設備が各所で更新されています。天然温泉の大浴場に、岩盤浴エリア「フォーレスト」を備えた施設の今回の改修は、目立つ新棟ではなく「入るたびに触れる場所」の改善が中心です。オートロウリュと連動する送風機と照明、洗い場のパーテーション、冷たい水が飲める給水設備。公式お知らせに載った変更点と、11月30日まで続く記念イベントの中身を整理しました。"
      },
      {
        "type": "h2",
        "text": "サウナは「連動」が主役。送風機と照明がロウリュに合わせる"
      },
      {
        "type": "p",
        "text": "今回の目玉は、オートロウリュとの連動です。男性サウナには、オートロウリュのタイミングに合わせて動く送風機が新設されました。蒸気が上がる瞬間に風が動くことで、熱波のような体感を自動で作り出す仕組みです。あわせて、男女どちらのサウナにも、オートロウリュのタイミングに連動する照明演出が追加されました。熱と風と光が同じリズムで動くことで、決まった時間に訪れるロウリュの「山場」が分かりやすくなります。人の手によるアウフグースとは違い、営業時間中いつ行っても同じ演出に出会えるのが自動連動の強みです。サウナ特別月間として、期間中は男女の高温サウナとスチームサウナを対象にした企画も案内されています。照明演出は、ロウリュのタイミングに合わせて光が変わることで、熱の山場を目でも感じられるようにするものです。"
      },
      {
        "type": "h2",
        "text": "洗い場と水飲み場。細部の快適さも更新"
      },
      {
        "type": "p",
        "text": "浴場まわりでは、男女の洗い場の一部にパーテーションが設置されました。隣を気にせず体を洗える仕切りは、混雑時ほどありがたみが分かります。もうひとつは水飲み場の冷却装置です。サウナの合間の水分補給で、以前より冷たい水を飲めるようになりました。給水は安全面でも大切な要素で、冷たさが飲みやすさに直結します。大きな設備の更新だけでなく、洗う・飲むという毎回の動作に触れる場所を直してきたのが、今回のリフレッシュの性格です。岩盤浴エリア「フォーレスト」では、3種の岩盤浴ゾーンやロウリュアトラクション、クールルームなどがこれまでどおり利用できます。岩盤浴エリア「フォーレスト」は6:00〜翌1:00まで利用できます。"
      },
      {
        "type": "h2",
        "text": "記念イベントは11月30日まで。26日はポイント3倍"
      },
      {
        "type": "p",
        "text": "リフレッシュオープンの記念イベントは、2026年11月19日（木）から30日（月）まで開かれています。公式お知らせに載っているのは、投稿でオリジナルグッズが当たるサウナイキタイキャンペーン、男女の高温サウナとスチームサウナを対象にしたサウナ特別月間（毎日の「超！水曜サ活仕様」など）、サイコロを振ってお菓子がもらえるキッズイベントです。11月26日（木）の「いい風呂の日」には、温泉来店ポイントが3倍になり、ためたポイントとオリジナルグッズの交換も案内されています。オープン初日の11月19日限定では、来店ポイント2倍と、新規入会者へのミネラルウォータープレゼントも実施されました。月末までの期間限定企画が多いので、行くなら11月中が狙い目です。"
      },
      {
        "type": "factbox",
        "title": "「仙台コロナの湯」の概要（公式サイト）",
        "rows": [
          {
            "label": "リフレッシュオープン",
            "value": "2026年11月19日（木）"
          },
          {
            "label": "所在地",
            "value": "宮城県仙台市宮城野区福室字田中前1-53-1"
          },
          {
            "label": "営業時間",
            "value": "6:00〜翌2:00（最終受付 翌1:30）"
          },
          {
            "label": "入泉料",
            "value": "大人（中学生以上）平日1,200円／土日祝1,400円（別途入湯税70円）"
          },
          {
            "label": "記念イベント",
            "value": "2026年11月19日〜30日"
          }
        ]
      },
      {
        "type": "h2",
        "text": "朝6時から深夜2時まで。仙台の大型温浴の選択肢"
      },
      {
        "type": "p",
        "text": "仙台コロナの湯の営業時間は朝6:00から翌2:00まで（最終受付は翌1:30）と長く、仕事前や仕事帰りにも組み込めます。入泉料は大人（中学生以上）が平日1,200円・土日祝1,400円で、会員は平日1,100円・土日祝1,300円です（いずれも別途入湯税70円）。天然温泉の大浴場と岩盤浴エリア「フォーレスト」を備え、今回の連動送風機と照明演出でサウナの楽しみ方が一段増えました。仙台市内から通える大型温浴として、リフレッシュ後の姿を確認しに行く価値があります。記念イベントが終わる11月30日までの訪問がおすすめです。"
      }
    ],
    "caution": "入泉料のほかに入湯税70円がかかります。公式の案内では、刺青・タトゥー（シール含む）のある方は利用できません。イベントの内容は変更される場合があるため、来館前に公式サイトで確認してください。",
    "action": "記念イベントは2026年11月30日までです。公式サイトで最新の案内を確認してから訪れてください。",
    "sources": [
      {
        "label": "コロナワールド 公式サイト お知らせ「11/19（木）リフレッシュオープン♪」（2026年11月22日確認）",
        "url": "https://www.korona.co.jp/onsen/storenews/sen/1205"
      },
      {
        "label": "コロナワールド 公式サイト「仙台コロナの湯」施設ページ（2026年11月22日確認）",
        "url": "https://www.korona.co.jp/onsen/sen/"
      }
    ],
    "sourcesCheckedAt": "2026-11-22",
    "heroAlt": "仙台コロナの湯のリフレッシュオープンを伝えるタイトルカード"
  },
  {
    "slug": "cocofuro-misato-onsen-sauna-details",
    "searchTitle": "COCOFURO plus みさと温泉の料金とサウナ｜溶岩サウナ蒸禅、営業8時〜24時、平日880円",
    "status": "published",
    "category": "opening",
    "title": "溶岩サウナ「蒸禅」と音楽ロウリュ。COCOFURO plus みさと温泉のサウナと料金が公開、12月のグランドオープンへ",
    "lead": "群馬県高崎市に2026年12月グランドオープン予定の「COCOFURO plus みさと温泉」について、2種類のサウナと多彩なお風呂、料金と営業時間が公式サイトで公開されました。静けさの溶岩サウナ「蒸禅」と、音楽に合わせてロウリュが広がるミュージックロウリュサウナ。源泉は箕郷元湯で、入浴料金は大人平日880円からです。正式な開業日は未発表のため、その点も含めて公式の案内を整理しました。",
    "publishedAt": "2026-11-22",
    "updatedAt": "2026-11-22",
    "prefecture": "群馬県",
    "facilityIds": [
      "manual-gunma-cocofuro-misato"
    ],
    "points": [
      "2026年12月グランドオープン予定の「COCOFURO plus みさと温泉」（群馬県高崎市箕郷町）のサウナ・お風呂・料金が公式サイトで公開",
      "サウナは溶岩サウナ「蒸禅」とミュージックロウリュサウナの2種。レンガ製サウナストーン「SAUNA BRICK」を採用予定",
      "営業時間は8:00〜24:00（最終入場23:30）。入浴料金は大人（中学生以上）平日880円／土日祝980円",
      "正式な開業日は未発表。プレオープンは予定されているが、日程は2026年11月22日時点で公式サイトに公表されていない"
    ],
    "body": [
      {
        "type": "p",
        "text": "群馬県高崎市箕郷町に建設が進む温浴施設「COCOFURO plus みさと温泉」。2026年12月のグランドオープンに向けて、公式サイトで施設の中身が順次公開されています。運営する株式会社楽久屋のプレスリリース第2弾（2026年11月10日配信）と公式サイトの案内をもとに、2種類のサウナ、多彩なお風呂、料金と営業時間を整理しました。「今日は、どの湯が好き？」を掲げるこの施設の主役はお風呂とサウナです。開業日はまだ「12月中」とだけ決まっている段階ですが、行く計画を立てる材料はそろってきました。サ印帳では開業予定の施設として掲載しており、開業後に押印対象となります。"
      },
      {
        "type": "h2",
        "text": "サウナは「静」と「動」。溶岩サウナと音楽ロウリュ"
      },
      {
        "type": "p",
        "text": "サウナは性格の違う2種類が用意されます。ひとつは溶岩サウナです。黒い溶岩を思わせる空間で、落ち着いた熱と蒸気に包まれる「蒸禅」のひとときをうたいます。もうひとつはミュージックロウリュサウナで、音楽と連動したロウリュによって熱と蒸気が広がる、躍動感のある体験を提供すると案内されています。公式サイトによると、ロウリュは毎時10分・30分・50分に行われる予定です。ミュージックロウリュサウナには、宮崎県都城市の技術から生まれたレンガ製サウナストーン「SAUNA BRICK」を採用予定で、レンガが水を吸収してゆっくり蒸発させる性質を生かすと説明されています。静かに向き合う時間と、音楽と蒸気の高揚感。その日の気分で選べる2室構成です。"
      },
      {
        "type": "h2",
        "text": "お風呂は箕郷元湯。多彩な湯船と深い水風呂"
      },
      {
        "type": "p",
        "text": "お風呂は、天然温泉と天然地下水を生かした多彩なラインナップです。公式サイトに並ぶのは、源泉炭酸泉、生源泉風呂、超熱湯、深水風呂、不感寝ころび湯、露天のくつろぎ湯、生源泉壺湯、壺水風呂、電気風呂などです。源泉は箕郷元湯で、泉質はナトリウム-塩化物・炭酸水素塩温泉（低張性・弱アルカリ性・高温泉）、源泉温度は47.4℃と案内されています。熱さも深さも入り方も選べる浴槽をそろえる方針で、サウナ後の深水風呂まで含めて「どの湯が好きか」を探せる施設になりそうです。なお、浴槽の名称や湯温などの詳細は、開業に向けて最終調整が進められていると公式は注記しています。"
      },
      {
        "type": "h2",
        "text": "料金は大人平日880円から。営業時間は8時〜24時"
      },
      {
        "type": "p",
        "text": "公式サイトには、開業後の料金と営業時間も掲載されています。営業時間は8:00〜24:00（最終入場23:30）で、定休日は不定休です。入浴料金は、大人（中学生以上）が平日880円・土日祝980円、小人（中学生未満）が平日350円・土日祝450円、3歳未満は無料です。カード式の10回回数券は8,000円で、発行から6か月有効と案内されています。タオルセットとアメニティが完備され、手ぶらで利用できるのも案内されています。駐車場は約300台の予定です。高崎市街地から通える日帰り温泉として、開業後の日常使いが見えてくる価格設定です。レンタル・販売では、フェイスタオル200円（販売・返却不要）、ボディタオル450円、洗顔フォーム280円も案内されています。"
      },
      {
        "type": "table",
        "caption": "入浴料金（公式サイト、開業後の料金）",
        "head": [
          "区分",
          "平日",
          "土日祝"
        ],
        "rows": [
          [
            "大人（中学生以上）",
            "880円",
            "980円"
          ],
          [
            "小人（中学生未満）",
            "350円",
            "450円"
          ],
          [
            "3歳未満",
            "無料",
            "無料"
          ]
        ]
      },
      {
        "type": "h2",
        "text": "開業日は「12月中」。プレオープンの日程はこれから"
      },
      {
        "type": "p",
        "text": "正式な開業日は、2026年11月22日時点でまだ発表されていません。公式サイトは「2026年12月中 GRAND OPEN予定」「正式な開業日は決定次第お知らせいたします」と案内しています。プレスリリースでは、地域の人に向けたプレオープンも予定されていますが、公式サイトでは一般向けプレオープンの日程は公表されておらず、現在載っているのはメディア向け内覧（12月10日）の案内です。開業日とプレオープンの日程が決まり次第、この記事も更新します。12月の高崎に、新しい湯の選択肢が加わる日が近づいています。公式サイトではスタッフ募集の案内も出ており、開業準備が進んでいることがうかがえます。"
      },
      {
        "type": "factbox",
        "title": "「COCOFURO plus みさと温泉」の概要（公式サイト）",
        "rows": [
          {
            "label": "開業予定",
            "value": "2026年12月中（正式な開業日は未発表）"
          },
          {
            "label": "所在地",
            "value": "群馬県高崎市箕郷町上芝853-1"
          },
          {
            "label": "営業時間",
            "value": "8:00〜24:00（最終入場23:30）、不定休"
          },
          {
            "label": "サウナ",
            "value": "溶岩サウナ（蒸禅）、ミュージックロウリュサウナ"
          },
          {
            "label": "源泉",
            "value": "箕郷元湯（ナトリウム-塩化物・炭酸水素塩温泉、源泉温度47.4℃）"
          }
        ]
      }
    ],
    "caution": "正式な開業日は未発表で、料金・営業時間・設備の詳細は開業に向けて変更される場合があります。中学生未満の方はサウナを利用できません（公式の案内）。最新情報は公式サイトで確認してください。",
    "action": "公式サイトで開業日の発表を確認してください。サ印帳では「開業予定」として施設ページを掲載しています。",
    "statusNote": "一般向けプレオープンの日程は、プレスリリースで予定が案内されている一方、公式サイトでは2026年11月22日時点で公表されていません。本文と要点ではその旨を明記しています。",
    "sources": [
      {
        "label": "COCOFURO plus みさと温泉 公式サイト（施設・料金・営業時間、2026年11月22日確認）",
        "url": "https://misato.cocofuro.com/"
      },
      {
        "label": "株式会社楽久屋 プレスリリース「群馬・高崎に2026年12月グランドオープン予定！『COCOFURO plus みさと温泉』がお風呂とサウナを公開」（@Press、2026年11月10日配信、2026年11月22日確認）",
        "url": "https://www.atpress.ne.jp/news/646885"
      }
    ],
    "sourcesCheckedAt": "2026-11-22",
    "heroAlt": "COCOFURO plus みさと温泉のサウナと料金の公開を伝えるタイトルカード"
  },
  {
    "slug": "fit-easy-tonarie-kurihama-opening-2026",
    "searchTitle": "FIT-EASY トナリエ久里浜店のオープン｜2026年12月8日、月会費7,678円で個室サウナ",
    "status": "published",
    "category": "opening",
    "title": "月会費7,678円で個室サウナもゴルフも使い放題。FIT-EASY トナリエ久里浜店が12月8日にグランドオープン、プレオープンは11月28日から",
    "lead": "フィットイージー株式会社が運営するアミューズメントフィットネスクラブ「FIT-EASY トナリエ久里浜店」が、2026年12月8日（火）に神奈川県横須賀市でグランドオープンします。神奈川県5店舗目、横須賀市初出店で、11月28日（土）から12月7日（月）まではプレオープン期間です。完全個室の「FIT-SAUNA」は水風呂とととのいスペースを備え、サウナのみの利用もできます。月会費7,678円（税込）の中に、シミュレーションゴルフや健康カラオケ、高濃度酸素ルームまで含まれます。運営会社のプレスリリースと店舗の公式ページをもとに、開業の中身とお得な入会条件を整理しました。",
    "publishedAt": "2026-11-23",
    "updatedAt": "2026-11-23",
    "prefecture": "神奈川県",
    "facilityIds": [
      "manual-kanagawa-fit-easy-tonarie-kurihama"
    ],
    "points": [
      "2026年12月8日（火）にグランドオープン。プレオープンは11月28日（土）〜12月7日（月）",
      "完全個室サウナ「FIT-SAUNA」を完備。水風呂・ととのいスペース付きで、サウナのみの利用も可能（要予約・スタッフ駐在時間11:00〜20:00）",
      "月会費7,678円（税込）で、シミュレーションゴルフ・健康カラオケ・高濃度酸素ルームなども利用できる",
      "早期入会で入会金・事務手数料・12月分と2027年1月分の月会費が無料。12月7日までの入会で月会費が永久に550円（税込）割引",
      "神奈川県5店舗目・横須賀市初出店。商業施設「トナリエ久里浜」内で、共用駐車場は200台、京急久里浜駅東口から徒歩15分"
    ],
    "body": [
      {
        "type": "p",
        "text": "2026年12月8日（火）、神奈川県横須賀市の商業施設「トナリエ久里浜」内に、アミューズメントフィットネスクラブ「FIT-EASY トナリエ久里浜店」がグランドオープンします。運営するフィットイージー株式会社（本社・岐阜県岐阜市）の発表によると、神奈川県5店舗目、横須賀市への初出店です。11月28日（土）から12月7日（月）まではプレオープン期間で、グランドオープンに先立ってオープニングキャンペーンの受付も始まっています。FIT-EASYは月会費だけでトレーニングマシンやスタジオに加え、ゴルフやサウナ、カラオケといったアミューズメントサービスも使えるのが特徴で、全国の店舗数は2026年11月20日現在で325店舗です。久里浜店もその流れをくみ、ジムの枠を超えた「楽しみながら健康になれる」施設として開きます。"
      },
      {
        "type": "h2",
        "text": "12月8日グランドオープン。プレオープンは11月28日から"
      },
      {
        "type": "p",
        "text": "開業日は2026年12月8日（火）で、11月28日（土）から12月7日（月）まではプレオープン期間です。定休日はなく、年中無休で24時間利用できます。月会費は7,678円（税込）で、入会金は3,300円（税込）、事務手数料は2,200円（税込）です。ただし、グランドオープン前の早期入会では、入会金と事務手数料、12月分（日割）と2027年1月分の月会費が無料になります。さらに、12月7日までに入会すると「永久割」として月会費が永久に550円（税込）割引になります。店舗の公式ページでは、オープン直前のお試し無料トライアルと合わせて「今なら最大19,123円（税込）分お得」と案内されています。入会から31日が経過すれば、全国のFIT-EASY店舗をどこでも利用できるようになります。"
      },
      {
        "type": "h2",
        "text": "完全個室サウナ「FIT-SAUNA」は水風呂・ととのいスペース付き"
      },
      {
        "type": "p",
        "text": "サウナ好きにとっての目玉は、完全個室の「FIT-SAUNA」です。水風呂とととのいスペースまで備えた個室サウナで、人目を気にせず自分だけの時間で汗を流せます。運営会社の発表では「トレーニング後のアフターケアとしてはもちろん、サウナのみの利用も可能」とされており、ジムを使わずサウナだけを目的に通うこともできます。店舗の公式ページでは、FIT-SAUNAは会費内で使えると案内されています。ただし、利用には予約が必要で、原則としてスタッフ駐在時間（11:00〜20:00）のみの利用です。24時間営業のジムとは利用できる時間が異なるため、サウナ目当てで訪れる人は、まず予約のうえでスタッフのいる時間帯に合わせる必要があります。サービス開始日や利用時間は、保健所の指導や状況により変更される場合があるとも案内されています。"
      },
      {
        "type": "h2",
        "text": "ゴルフもカラオケも酸素ルームも。月会費の中身"
      },
      {
        "type": "p",
        "text": "久里浜店の売りは、サウナだけではありません。シミュレーションゴルフは右打ち1室・両打ち1室の2室を備え、24時間いつでも打ち放題です。健康カラオケ「FIT-VOICE」は完全個室2室で、歌うことを通じたヘルスケアをうたいます。このほか、高濃度酸素ルーム、骨盤底筋トレーニングマシン「FIT-CHAIR」、女性専用の美容機器エリア「FIT-BEAUTY」、マッサージチェアを備えたコワーキングスペース付きラウンジ「FIT-LOUNGE」もそろいます。顔認証での入館やAIを活用した「FIT-EASYアプリ」による健康管理も、チェーン共通の仕組みとして導入されています。運動・食事・睡眠のデータをアプリが分析し、トレーニングプランやカロリー計算を提示するという内容です。"
      },
      {
        "type": "table",
        "caption": "料金とキャンペーンの概要（公式発表）",
        "head": [
          "項目",
          "内容"
        ],
        "rows": [
          [
            "グランドオープン",
            "2026年12月8日（火）／プレオープン11月28日（土）〜12月7日（月）"
          ],
          [
            "月会費",
            "7,678円（税込）"
          ],
          [
            "早期入会の特典",
            "入会金・事務手数料・12月分と2027年1月分の月会費が無料、水素水サーバー2カ月無料"
          ],
          [
            "永久割",
            "12月7日までの入会で月会費が永久に550円（税込）割引"
          ],
          [
            "のりかえキャンペーン",
            "11月28日〜12月31日。他ジムの在籍証明などでギフトカード2,000円分をプレゼント"
          ]
        ]
      },
      {
        "type": "h2",
        "text": "アクセスと利用の注意点"
      },
      {
        "type": "p",
        "text": "住所は神奈川県横須賀市神明町58番7で、新しい商業施設「トナリエ久里浜」の中にあります。共用駐車場は200台で、京急久里浜線「京急久里浜駅」東口から徒歩15分です。のりかえキャンペーンは11月28日（土）から12月31日（木）までで、他ジムの在籍証明書や退会届（3カ月以内の在籍が確認できるもの）を提示すると、ギフトカード2,000円分がプレゼントされます。受け取り期間は2027年1月11日から2月28日までです。開業日やキャンペーンの内容は変更される場合があるため、訪れる前や入会の手続きの前に、店舗の公式ページで最新の案内を確認してください。"
      },
      {
        "type": "factbox",
        "title": "FIT-EASY トナリエ久里浜店の概要（公式発表）",
        "rows": [
          {
            "label": "開業日",
            "value": "2026年12月8日（火）（プレオープン11月28日〜12月7日）"
          },
          {
            "label": "住所",
            "value": "神奈川県横須賀市神明町58番7（トナリエ久里浜内）"
          },
          {
            "label": "月会費",
            "value": "7,678円（税込）"
          },
          {
            "label": "営業",
            "value": "24時間・年中無休（FIT-SAUNAは要予約・スタッフ駐在時間11:00〜20:00）"
          },
          {
            "label": "アクセス",
            "value": "京急久里浜駅東口から徒歩15分、共用駐車場200台"
          }
        ]
      }
    ],
    "caution": "FIT-SAUNAの利用は要予約で、原則スタッフ駐在時間（11:00〜20:00）のみです。ジムは24時間利用できますが、サウナの利用時間は異なります。開業日やキャンペーンの内容は変更される場合があります。最新情報は店舗の公式ページで確認してください。",
    "action": "サウナ目当てなら、まず公式ページでFIT-SAUNAの予約方法とスタッフ駐在時間を確認し、早期入会の特典が受けられる12月7日までの手続きを検討してみてください。",
    "sources": [
      {
        "label": "フィットイージー株式会社 プレスリリース「FIT-EASY トナリエ久里浜店12/8（火）にグランドオープン決定」（PR TIMES、2026年11月20日11時配信、2026年11月23日確認）",
        "url": "https://prtimes.jp/main/html/rd/p/000001124.000099487.html"
      },
      {
        "label": "FIT-EASY トナリエ久里浜店 公式ページ（料金・FIT-SAUNAの利用条件、2026年11月23日確認）",
        "url": "https://lp.fiteasy.jp/lp-kanagawa-tonariekurihama/"
      }
    ],
    "sourcesCheckedAt": "2026-11-23",
    "heroAlt": "FIT-EASY トナリエ久里浜店の12月8日グランドオープンと個室サウナを伝えるタイトルカード"
  },
  {
    "slug": "spa-herbs-iifuro-thanksgiving-2026",
    "searchTitle": "美楽温泉 SPA-HERBSの年末感謝祭｜2026年11月26日、イヨシコーラのアロマ熱波とメガ熱波",
    "status": "published",
    "category": "event",
    "title": "イヨシコーラの香りと爆風メガ熱波。ニフティ温泉6連覇の美楽温泉 SPA-HERBSが11月26日「いい風呂の日」限定で年末感謝祭",
    "lead": "埼玉県さいたま市の「美楽温泉 SPA-HERBS」が、2026年11月26日（木）の「いい風呂の日」に合わせて、1日限定の『スパハーブス年末感謝祭』を開催します。「初めて熱波を受ける方大歓迎！」をテーマに、クラフトコーラ「イヨシコーラ」のアロマを使ったアウフグースや、夜の「爆風体感！メガ熱波」、サウンドヒーリングなどが一日を通して並びます。ニフティ温泉年間ランキング2025で全国総合1位を6年連続で受賞した施設の、年に一度の熱波の日を公式発表から整理しました。",
    "publishedAt": "2026-11-23",
    "updatedAt": "2026-11-23",
    "prefecture": "埼玉県",
    "facilityIds": [
      "si-saitama-1469"
    ],
    "eventEndDate": "2026-11-26",
    "points": [
      "2026年11月26日（木）の「いい風呂の日」限定で『スパハーブス年末感謝祭』を1日開催",
      "サウナ室では2時間に1回、イヨシコーラのアロマを投入。12:00と14:00にはアロマアウフグースを実施",
      "20:15と22:00は「爆風体感！夜の爽快メガ熱波」。16:00と18:00にはサウンドヒーリング（各回30分）",
      "19:00と21:00のセルフパックロウリュでは、オートロウリュ時にフェイスパックを配布。指定回の参加者にはオリジナルタオルをプレゼント",
      "ロウリュ・アウフグース・熱波師イベントは岩盤浴プラン利用者限定。アウフグースは整理券制で、各回定員あり"
    ],
    "body": [
      {
        "type": "p",
        "text": "2026年11月26日（木）は、11月26日の語呂にちなんだ「いい風呂の日」です。2026年は西暦の下3桁が「026（おふろ）」と並ぶ「お風呂の年」でもあり、この日は全国の温浴施設で特別な企画が並びます。埼玉県さいたま市の「美楽温泉 SPA-HERBS」も、その一日に合わせた1日限定のイベント『スパハーブス年末感謝祭』を開きます。運営する株式会社BEST HERBSの発表によると、テーマは「初めて熱波を受ける方大歓迎！」。サウナ室でのイヨシコーラのアロマ投入や、特別ゲストを招いたアウフグースとサウンドヒーリング、夜のメガ熱波など、1日を通して熱波のプログラムが組まれています。営業時間は9:00〜25:00です。"
      },
      {
        "type": "h2",
        "text": "「初めて熱波を受ける方大歓迎」がテーマの一日"
      },
      {
        "type": "p",
        "text": "感謝祭の主役は、サウナ室で一日を通して行われる熱波のプログラムです。サウナ室の定例イベントとして、2時間に1回、クラフトコーラ「イヨシコーラ」のアロマが投入されます。スパイスを思わせる奥深い香りが、熱気とともにサウナ室に広がる仕掛けです。12:00と14:00には「アロマアウフグース」が行われ、熱波師がタオルで熱風を送ります。初めて熱波を受ける人でも参加しやすいよう、テーマに「初めて熱波を受ける方大歓迎！」が掲げられているのも、この日の特徴です。指定回の参加者には「オリジナルタオル」のプレゼントも用意されています。参加の条件として、ロウリュ・アウフグース・熱波師イベントは岩盤浴プラン利用者限定で、アウフグースは整理券制です。フロントで希望の回を申し出る形で、各回に定員があります。"
      },
      {
        "type": "h2",
        "text": "イヨシコーラのアロマとアウフグースの時間割"
      },
      {
        "type": "p",
        "text": "11月26日のプログラムは、昼から夜まで時間割が組まれています。12:00と14:00のアロマアウフグースに続いて、16:00と18:00には「メディテーション体験サウンドヒーリング」が各回30分で開かれます。音に包まれながら心を落ち着かせる時間で、熱波の合間の過ごし方としても組み込まれています。19:00と21:00の「セルフパックロウリュ」では、各回のオートロウリュに合わせてフェイスパックが配布されます。サウナで汗を流しながら、顔のパックも一緒に楽しむという、感謝祭ならではの企画です。熱波のプログラムは岩盤浴エリアの「烈紅」や「煌空」などでも行われ、会場によって実施される回が異なります。12時は女性サウナ、14時と20時15分は岩盤浴「烈紅」、16時と18時は岩盤浴「煌空」、22時は男性サウナという割り振りも案内されています。"
      },
      {
        "type": "table",
        "caption": "11月26日の熱波プログラム（公式発表）",
        "head": [
          "時刻",
          "プログラム"
        ],
        "rows": [
          [
            "12:00 / 14:00",
            "アロマアウフグース（イヨシコーラのアロマ）"
          ],
          [
            "16:00 / 18:00",
            "メディテーション体験サウンドヒーリング（各回30分）"
          ],
          [
            "19:00 / 21:00",
            "セルフパックロウリュ（オートロウリュ時にフェイスパック配布）"
          ],
          [
            "20:15 / 22:00",
            "爆風体感！夜の爽快メガ熱波"
          ]
        ]
      },
      {
        "type": "h2",
        "text": "夜は「爆風体感！メガ熱波」で締めくくり"
      },
      {
        "type": "p",
        "text": "一日の締めくくりは、夜の「爆風体感！夜の爽快メガ熱波」です。20:15と22:00の2回、強力な熱風を体感するプログラムとして案内されています。昼のアロマアウフグースやサウンドヒーリングと比べると、夜は熱さと勢いを前面に出した内容です。22:00の回は男性サウナでの実施と案内されているため、参加する回によって会場が異なる点には注意が必要です。熱波の合間には、館内の岩盤浴や温泉で体を休められます。SPA-HERBSの岩盤浴エリアには、ナノ水の水蒸気を発生させる「悠雲」や、天井に夜景を映し出す「煌空」、1日9回のロウリュエンターテイメントを行う「烈紅」などがあり、岩盤浴のあとは天井から舞い降る雪を眺めながら体を冷ます「舞氷」も用意されています。"
      },
      {
        "type": "h2",
        "text": "週替わり湯と「肉フェア」も。ニフティ温泉6連覇の施設"
      },
      {
        "type": "p",
        "text": "感謝祭の当日だけでなく、11月を通して楽しめる企画もあります。秋の週替わり湯は、10月31日・11月1日の「モンブランの香り湯」、11月7日・8日の「紅葉の湯」、11月14日・15日の「和梨の香り湯」、11月21日から23日の「美肌酵素配合の湯」、11月28日・29日の「からだほぐしの湯」と、週末ごとに香りが変わります。レストラン「Live kitchen 美楽亭」では、「肉フェア」とサウナ飯の第11弾として「デジカルビ」や「豚肉と彩り野菜のごちそうせいろ」を提供中です。SPA-HERBSは、ニフティ温泉年間ランキング2025で全国総合1位を受賞し、6年連続の1位で史上初の6連覇を達成しました。「食事が美味しい温浴施設」部門でも3年連続の1位です。地下1,100mから湧き出る天然温泉を備え、「シルクの湯」をはじめとする9つのお風呂と5つの露天風呂、6,000冊から20,000冊に増えたコミックエリアも、施設の特徴です。"
      },
      {
        "type": "factbox",
        "title": "『スパハーブス年末感謝祭』の概要（公式発表）",
        "rows": [
          {
            "label": "開催日",
            "value": "2026年11月26日（木）・1日限定"
          },
          {
            "label": "営業時間",
            "value": "9:00〜25:00"
          },
          {
            "label": "会場",
            "value": "美楽温泉 SPA-HERBS（埼玉県さいたま市北区植竹町1-816-8）"
          },
          {
            "label": "参加条件",
            "value": "ロウリュ・アウフグース・熱波師イベントは岩盤浴プラン利用者限定。アウフグースは整理券制"
          },
          {
            "label": "電話",
            "value": "048-669-6626"
          }
        ]
      }
    ],
    "caution": "ロウリュ・アウフグース・熱波師イベントは岩盤浴プラン利用者限定です。アウフグースは整理券制で、各回に定員があります。内容は変更される場合があります。当日の案内は公式サイトで確認してください。",
    "action": "11月26日に行く予定の人は、岩盤浴プランで参加できる回をフロントで確認し、整理券が必要なアウフグースは早めに申し出ましょう。",
    "sources": [
      {
        "label": "株式会社BEST HERBS プレスリリース「SPA-HERBS流 ”いい風呂の日”11月26日(木)限定『スパハーブス年末感謝祭』を開催！」（PR TIMES、2026年10月21日配信、2026年11月23日確認）",
        "url": "https://prtimes.jp/main/html/rd/p/000000211.000081054.html"
      },
      {
        "label": "美楽温泉 SPA-HERBS 公式サイト（天然温泉・岩盤浴・コミックエリアの施設紹介、2026年11月23日確認）",
        "url": "https://spa-herbs.jp/"
      }
    ],
    "sourcesCheckedAt": "2026-11-23",
    "heroAlt": "美楽温泉 SPA-HERBSの11月26日「いい風呂の日」限定・年末感謝祭を伝えるタイトルカード"
  },
  {
    "slug": "tamagawa-onsen-iifuro-day-2026",
    "searchTitle": "玉川温泉（ときがわ町）のいい風呂の日｜2026年11月26日、小学生以下は入館無料",
    "status": "published",
    "category": "event",
    "title": "「千年に一度のいい風呂の日」は子ども入館無料。玉川温泉が11月26日に源泉パックと景品1.5倍ビンゴで迎える、開湯33周年の特別な一日",
    "lead": "2026年11月26日（木）は、2026年が「お風呂（026）の年」と重なる「千年に一度のいい風呂の日」。埼玉県ときがわ町の「昭和レトロな温泉銭湯 玉川温泉」では、小学生以下の子ども入館無料をはじめ、源泉パックの無料提供、景品1.5倍のビンゴ大会、会員ポイント5倍と、特別づくしの一日になります。11月25日に開湯33周年を迎える同館では、11月23日から30日まで「お客さま還元ウィーク」も開催中。公式発表をもとに、当日の楽しみ方を整理しました。",
    "publishedAt": "2026-11-24",
    "updatedAt": "2026-11-24",
    "prefecture": "埼玉県",
    "facilityIds": [
      "manual-saitama-tamagawa-onsen"
    ],
    "eventEndDate": "2026-11-30",
    "points": [
      "2026年11月26日（木）は「千年に一度のいい風呂の日」。玉川温泉では小学生以下の子ども入館が無料になる",
      "毎月26日の「風呂の日」限定で無料提供される源泉パック（10時〜20時）も当日体験できる",
      "14時からの無料ビンゴ大会は景品が通常の1.5倍。会員ポイントは11月26日に限り5倍",
      "11月25日で開湯33周年。11月23日〜30日は「お客さま還元ウィーク」で、記念日と最終日もポイントが増える"
    ],
    "body": [
      {
        "type": "p",
        "text": "2026年は、語呂合わせで「お風呂（026）の年」と呼ばれる千年に一度の年です。その締めくくりにあたる2026年11月26日（木）の「いい風呂の日」を、埼玉県比企郡ときがわ町の日帰り温泉「昭和レトロな温泉銭湯 玉川温泉」が特別企画で迎えます。地下1700mから湧出するpH10のアルカリ性単純温泉は、入ったとたんに肌がつるつるすると評判の「美肌の湯」。昭和の街並みを再現した館内で、当日は子ども入館無料を軸に、ビンゴ大会やライブ、源泉パックと、朝から夜まで催しが途切れません。運営する株式会社温泉道場（ONDOホールディングス）の発表をもとに、当日の内容を整理しました。"
      },
      {
        "type": "h2",
        "text": "子ども入館無料は小学生以下。駄菓子プレゼントも"
      },
      {
        "type": "p",
        "text": "11月26日の目玉は、小学生以下の子どもの入館料が無料になることです。通常は平日400円・夜間200円かかる小学生の入館料が、当日は終日無料になります。子どもには駄菓子のプレゼントも用意され、家族で出かけやすい一日です。温泉道場は「多くの子どもたちにお風呂を好きになってもらいたい、銭湯文化を体験してほしい」という思いからこの企画を用意したとしています。大人は通常料金が必要ですが、後述の来館者特典やポイント増量と合わせれば、家族の湯めぐりがぐっとお得になります。"
      },
      {
        "type": "h2",
        "text": "景品1.5倍のビンゴ大会と、13時からの特別ライブ"
      },
      {
        "type": "p",
        "text": "2階大広間では14時から無料ビンゴ大会が開かれ、11月26日は特別に景品が通常の1.5倍用意されます。参加は無料で、別途入館料のみで楽しめます。また、毎月26日に15時から開かれている「風呂の日ライブ」は、11月26日に限り13時からの特別ライブとして開催されます。ビンゴとライブの開始時刻がずれているため、昼食をはさんで両方に参加する組み立ても可能です。湯上がりに大広間でくつろぎながら参加できる、玉川温泉らしい「風呂の日」の過ごし方です。"
      },
      {
        "type": "h2",
        "text": "美肌の湯を顔に塗る「源泉パック」は風呂の日限定"
      },
      {
        "type": "p",
        "text": "毎月26日の「風呂の日」限定サービスが源泉パックです。10時から20時まで男女浴室で実施され、専用ボトルに入った源泉を圧縮フェイスパックに染み込ませて使うもので、参加費は無料です。強アルカリ性の源泉を顔に直接使える機会は珍しく、玉川温泉の看板企画のひとつになっています。さらに風呂の日は、来館者全員に次回使える200円入館割引券2枚とスタンプラリークーポン券1枚が渡されるほか、会員はポイント2倍（11月26日は5倍）、新規会員カードの作成も通常220円のところ無料です。当日カードを作れば、その場でポイント5倍の対象になります。"
      },
      {
        "type": "table",
        "caption": "玉川温泉の入館料（公式サイト・税込）",
        "head": [
          "区分",
          "平日（10時〜20時受付）",
          "土日祝（8時〜20時受付）"
        ],
        "rows": [
          [
            "大人",
            "980円",
            "1,180円"
          ],
          [
            "大人会員",
            "880円",
            "1,080円"
          ],
          [
            "小学生",
            "400円",
            "400円"
          ],
          [
            "未就学児",
            "200円",
            "200円"
          ]
        ]
      },
      {
        "type": "p",
        "text": "入館料は時間帯で変わる仕組みで、平日は20時以降が大人580円になる夜料金があります。土日祝は朝5時からの朝風呂が大人780円です。3歳未満は無料です。11月26日は木曜日のため平日料金が適用され、小学生以下の無料と合わせると、家族連れの負担は大きく下がります。"
      },
      {
        "type": "h2",
        "text": "11月25日で開湯33周年。還元ウィークは30日まで"
      },
      {
        "type": "p",
        "text": "玉川温泉は2026年11月25日（水）に開湯33周年を迎えます。これに合わせ、11月23日（月・祝）から30日（月）まで「お客さま還元ウィーク」を開催中です。期間中は会員ポイントが日替わりで増え、23日・24日は2倍、記念日の25日と風呂の日の26日は5倍、27日から29日は2倍、最終日の30日（玉川の日）は3倍になります。無料ビンゴ大会は25日と26日の14時から、28日（土）17時からはカード1枚300円のファミリービンゴ大会も開かれます。11月26日に行けない人も、週末を含む還元ウィークのうちに訪ねる価値があります。"
      },
      {
        "type": "factbox",
        "title": "玉川温泉「いい風呂の日」特別企画の概要（公式発表）",
        "rows": [
          {
            "label": "実施日",
            "value": "2026年11月26日（木）※お客さま還元ウィークは11月23日〜30日"
          },
          {
            "label": "子ども入館無料",
            "value": "小学生以下（11月26日のみ）"
          },
          {
            "label": "ビンゴ大会",
            "value": "11月26日14時〜・2階大広間・無料（景品1.5倍）"
          },
          {
            "label": "源泉パック",
            "value": "毎月26日10時〜20時・男女浴室・無料"
          },
          {
            "label": "所在地",
            "value": "埼玉県比企郡ときがわ町玉川3700"
          },
          {
            "label": "泉質",
            "value": "アルカリ性単純温泉（pH10、地下1700mから湧出）"
          }
        ]
      }
    ],
    "caution": "子ども入館無料は小学生以下が対象で、2026年11月26日当日のみです。ビンゴ大会やライブへの参加には別途入館料がかかります。タトゥー・イレズミのある方は入館できません。最新の案内は公式サイトで確認してください。",
    "action": "11月26日に家族で出かけるなら、子ども入館無料と源泉パック、14時のビンゴ大会を軸に予定を組むのがおすすめです。会員カードは当日無料で作成でき、ポイント5倍もその場で受けられます。",
    "sources": [
      {
        "label": "株式会社温泉道場 プレスリリース「2026年11月26日は『千年に一度のいい風呂の日』。昭和レトロな温泉銭湯玉川温泉で子ども入館無料・源泉パックなど特別企画を実施」（PR TIMES、2026年11月20日配信、2026年11月24日確認）",
        "url": "https://prtimes.jp/main/html/rd/p/000001545.000034897.html"
      },
      {
        "label": "株式会社温泉道場 プレスリリース「開湯33周年！ 昭和レトロな温泉銭湯 玉川温泉が日頃の感謝を込めた『お客さま還元ウィーク』を開催します」（PR TIMES、2026年11月19日配信、2026年11月24日確認）",
        "url": "https://prtimes.jp/main/html/rd/p/000001543.000034897.html"
      },
      {
        "label": "昭和レトロな温泉銭湯 玉川温泉 公式サイト「料金表」（2026年11月24日確認）",
        "url": "https://tamagawa-onsen.com/price/"
      }
    ],
    "sourcesCheckedAt": "2026-11-24",
    "heroAlt": "「千年に一度のいい風呂の日」に子ども入館無料を実施する玉川温泉のタイトルカード"
  },
  {
    "slug": "onsendojo-saitama-kids-free-iifuro-2026",
    "searchTitle": "おふろcafe ハレニワの湯の子供あひる風呂｜2026年11月26日〜12月2日、あひる1126個",
    "status": "published",
    "category": "event",
    "title": "埼玉の温泉道場6施設、小学生以下は入館無料。11月26日「いい風呂の日」は、あひる1126個の風呂と「こども銭湯」で締める千年に一度のお風呂の年",
    "lead": "株式会社温泉道場が埼玉県内で運営する6施設で、2026年11月26日（木）の「いい風呂の日」に、小学生以下の子ども入館無料キャンペーンを実施します。2026年1月から毎月26日に続けてきた取り組みの最終実施日で、当日はおふろcafe ハレニワの湯の「1126人の子供あひる風呂」、白寿の湯の「こども銭湯」、おふろcafe utataneと秩父湯元 武甲温泉の「お風呂あるあるかるた大会」と、施設ごとに違う催しが並びます。公式発表をもとに、対象施設とイベントを整理しました。",
    "publishedAt": "2026-11-24",
    "updatedAt": "2026-11-24",
    "prefecture": "埼玉県",
    "facilityIds": [
      "manual-saitama-tamagawa-onsen",
      "manual-saitama-hakujyu",
      "si-saitama-1470",
      "si-saitama-1346",
      "si-1459",
      "si-1435"
    ],
    "eventEndDate": "2026-12-02",
    "points": [
      "2026年11月26日（木）、温泉道場の埼玉6施設で小学生以下の子ども入館料が無料に。1月から毎月26日に続いたキャンペーンの最終実施日",
      "おふろcafe ハレニワの湯では、名前を書いた1126個のあひるが浮かぶ「1126人の子供あひる風呂」を11月26日〜12月2日に実施",
      "おふろcafe 白寿の湯では、従業員が入浴マナーを子どもたちに教える「こども銭湯」を11月26日17時から開催",
      "おふろcafe utatane（20時26分〜）と秩父湯元 武甲温泉（15時〜）では「お風呂あるあるかるた大会」を同日開催"
    ],
    "body": [
      {
        "type": "p",
        "text": "2026年は、数字の並びが「お風呂（026）」になる千年に一度の年として、温浴業界の団体が協力する「2026 お風呂の年プロジェクト」が制定した記念年です。埼玉県内で温泉施設を運営する株式会社温泉道場はこの年に合わせ、2026年1月から毎月26日に「子ども入館無料キャンペーン」を続けてきました。その最終実施日が、2026年11月26日（木）の「いい風呂の日」です。対象は県内6施設で、当日は入館無料に加えて、施設ごとに子ども向けの特別イベントが開かれます。おふろ文化を次の世代へつなぐという記念年の締めくくりを、公式発表をもとに整理しました。"
      },
      {
        "type": "h2",
        "text": "対象は埼玉の6施設。どこも小学生以下が無料"
      },
      {
        "type": "list",
        "items": [
          "昭和レトロな温泉銭湯 玉川温泉（比企郡ときがわ町）",
          "温泉と発酵 おふろcafe 白寿の湯（児玉郡神川町）",
          "おふろcafe utatane（さいたま市北区）",
          "おふろcafe ハレニワの湯（熊谷市）",
          "BIO-RESORT HOTEL & SPA O Park OGOSE（入間郡越生町）",
          "秩父湯元 武甲温泉（秩父郡横瀬町）"
        ]
      },
      {
        "type": "p",
        "text": "6施設はいずれも温泉道場が埼玉県内で運営する施設で、銭湯スタイルの日帰り温泉から、おふろcafe、リゾート型の温泉ホテルまで顔ぶれはさまざまです。キャンペーンの内容は共通で、2026年11月26日に小学生以下の子どもの入館料が無料になります。温泉道場は「おふろから文化を発信する」を企業理念に掲げており、子どもたちにお風呂を好きになってもらうことが、銭湯・温泉文化を次の千年へつなぐ第一歩だという考えで、1年間この取り組みを続けてきました。"
      },
      {
        "type": "h2",
        "text": "ハレニワの湯は「あひる1126個」が浮かぶ風呂"
      },
      {
        "type": "p",
        "text": "熊谷市のおふろcafe ハレニワの湯では、11月26日から12月2日まで「1126人の子供あひる風呂」を実施します。子どもの名前を書いた1126個のあひるがお風呂に浮かぶという、いい風呂の日（1126）の語呂にかけた企画です。自分の名前のあひるを探しながら入るお風呂は、子どもにとって忘れられない体験になりそうです。実施は1週間続くため、26日当日に行けない家族も週末に訪ねることができます。"
      },
      {
        "type": "h2",
        "text": "白寿の湯は「こども銭湯」、utataneと武甲温泉はかるた大会"
      },
      {
        "type": "p",
        "text": "神川町の温泉と発酵 おふろcafe 白寿の湯では、11月26日17時から「こども銭湯」を開きます。店舗の従業員が、お風呂の入り方やマナーを子どもたちに教える企画で、遊びだけでなく学びの要素があるのが特徴です。かるた大会は2施設で開かれます。さいたま市のおふろcafe utataneでは20時26分からラウンジエリアで、どなたでも参加可能、参加料は無料（別途入館料）で、優勝賞品は2,600円分のお食事券です。秩父湯元 武甲温泉では15時から2階大広間で、小学生以下を対象に開かれ、優勝賞品はお菓子とおもちゃの詰め合わせです。かるたは「2026 お風呂の年プロジェクト」実行委員会が製作したオリジナルで、読み札にはお風呂の「あるある」やマナー・歴史が散りばめられています。"
      },
      {
        "type": "table",
        "caption": "2026年11月26日の対象施設とイベント（公式発表）",
        "head": [
          "施設",
          "イベント",
          "日時"
        ],
        "rows": [
          [
            "全6施設",
            "子ども入館無料キャンペーン（小学生以下）",
            "11月26日"
          ],
          [
            "おふろcafe ハレニワの湯",
            "1126人の子供あひる風呂",
            "11月26日〜12月2日"
          ],
          [
            "おふろcafe 白寿の湯",
            "こども銭湯",
            "11月26日17時〜"
          ],
          [
            "おふろcafe utatane",
            "お風呂あるあるかるた大会",
            "11月26日20時26分〜"
          ],
          [
            "秩父湯元 武甲温泉",
            "お風呂あるあるかるた大会",
            "11月26日15時〜"
          ]
        ]
      },
      {
        "type": "h2",
        "text": "毎月続いたキャンペーンの最終日"
      },
      {
        "type": "p",
        "text": "この子ども入館無料は、2026年1月から毎月26日に実施されてきたもので、11月26日が最終実施日です。記念年のプロジェクト自体も、この「いい風呂の日」を締めくくりと位置づけています。月に一度の楽しみにしてきた家族にとっては最後の機会であり、初めて知った家族にとっても、近くの対象施設で温泉デビューをするきっかけになる一日です。各施設では通常の入館もできるため、イベントの時間に合わせて到着する計画を立てると、当日を無駄なく楽しめます。"
      },
      {
        "type": "factbox",
        "title": "子ども入館無料キャンペーンの概要（公式発表）",
        "rows": [
          {
            "label": "最終実施日",
            "value": "2026年11月26日（木）・いい風呂の日"
          },
          {
            "label": "対象",
            "value": "小学生以下のお子さま（入館料無料）"
          },
          {
            "label": "対象施設",
            "value": "温泉道場の埼玉県内6施設"
          },
          {
            "label": "位置づけ",
            "value": "2026年1月から毎月26日に実施してきたキャンペーンの最終実施日"
          }
        ]
      }
    ],
    "caution": "子ども入館無料は小学生以下が対象です。各イベントの参加条件や開始時間は施設ごとに異なり、かるた大会などは別途入館料がかかる場合があります。玉川温泉では同日に施設独自の企画も実施されます。出かける前に各施設の公式サイトで最新情報を確認してください。",
    "action": "自宅から近い対象施設を選び、子ども入館無料と施設ごとのイベントを組み合わせて、11月26日の予定を立ててください。",
    "statusNote": "玉川温泉では同日に施設独自の「風呂の日」企画（ビンゴ大会・源泉パック・特別ライブなど）も実施されます。そちらは別記事「玉川温泉が11月26日に迎える、開湯33周年の特別な一日」で紹介しています。",
    "sources": [
      {
        "label": "株式会社温泉道場 プレスリリース「千年に一度のお風呂の年を締めくくる『いい風呂の日』。埼玉のおふろcafe、玉川温泉などで『子ども入館無料』やお風呂イベントを開催します」（PR TIMES、2026年11月17日配信、2026年11月24日確認）",
        "url": "https://prtimes.jp/main/html/rd/p/000001538.000034897.html"
      },
      {
        "label": "2026 お風呂の年プロジェクト 公式サイト（2026年11月24日確認）",
        "url": "https://www.2026ofuro.jp/"
      }
    ],
    "sourcesCheckedAt": "2026-11-24",
    "heroAlt": "温泉道場の埼玉6施設で子ども入館無料を実施する「いい風呂の日」のタイトルカード"
  },
  {
    "slug": "goldenkamuy-rakuspa-collab-2026",
    "searchTitle": "RAKU SPAのゴールデンカムイコラボ「湯上黄金郷」｜2026年12月10日〜2027年1月5日、13店舗",
    "status": "published",
    "category": "event",
    "title": "『ゴールデンカムイ』が極楽湯・RAKU SPAに「湯上黄金郷」。12月10日からコラボ風呂4種と鶴見中尉の鶴見ジャック、描き下ろしサウナイラストも登場",
    "lead": "TVアニメ『ゴールデンカムイ』と極楽湯・RAKU SPAグループのコラボキャンペーン「湯上黄金郷」が、2026年12月10日（木）から2027年1月5日（火）まで、グループ13店舗で開催されます。キャラクターをイメージしたコラボ風呂は4種類、入館時にもらえる限定タオルの「プラスセット」、コースター付きのコラボメニューに、RAKU SPA 鶴見を鶴見中尉がジャックする特別イベントまで。浴衣姿に加えてサウナイラストも描き下ろしで登場します。公式発表とコラボ特設サイトをもとに整理しました。",
    "publishedAt": "2026-11-24",
    "updatedAt": "2026-11-24",
    "prefecture": "全国",
    "facilityIds": [
      "si-kanagawa-2147",
      "manual-aichi-raku-spa-garden-nagoya",
      "si-5454"
    ],
    "eventEndDate": "2027-01-05",
    "points": [
      "開催期間は2026年12月10日（木）〜2027年1月5日（火）。極楽湯・RAKU SPAグループ13店舗で実施",
      "入館料＋1,210円（税込）の「ゴールデンカムイ プラスセット」で、限定タオル（A全8種／B全5種からランダム）を配布",
      "コラボ風呂はキャラクターをイメージした4種類。コラボメニューの注文ではコースターをランダムでプレゼント",
      "RAKU SPA 鶴見では鶴見中尉のジャックイベントを開催。12月21日〜25日は鶴見中尉のコースター17種が追加される"
    ],
    "body": [
      {
        "type": "p",
        "text": "明治末期の北海道を舞台に、埋蔵金を巡る戦いを描いた『ゴールデンカムイ』。野田サトルによる原作漫画はコミックス全31巻でシリーズ累計3,100万部を突破し、TVアニメも完結を迎えました。その世界が、今度はお風呂にやってきます。極楽湯・RAKU SPAグループが2026年12月10日（木）から開催するコラボキャンペーンの名前は「湯上黄金郷」。お風呂上がりをイメージした浴衣姿の描き下ろしに加え、サウナイラストも描き下ろしで登場するのが、サウナ好きには見逃せないポイントです。開催はグループ13店舗、期間は2027年1月5日（火）まで。公式発表とコラボ特設サイトをもとに、楽しみ方を整理しました。"
      },
      {
        "type": "h2",
        "text": "まずは入館時の「プラスセット」。タオルは1入館2枚まで"
      },
      {
        "type": "p",
        "text": "入館受付時に「入館料金＋ゴールデンカムイ プラスセット（1,210円・税込）」を購入すると、コラボ限定イラストのタオルがランダムで1枚もらえます。タオルはA（全8種）とB（全5種）から選べますが、絵柄はランダムで選べません。サイズは約W340×H850mm、素材はポリエステルです。購入は入館受付時のみで、1度の入館につき1人2枚まで。入館受付後の追加購入はできないため、欲しい人は受付で忘れずに申し込む必要があります。なお、RAKU CAFE店舗ではフードまたはドリンクで1,100円（税込）以上の注文が利用条件になります。"
      },
      {
        "type": "h2",
        "text": "コラボ風呂は4種類、メニューはコースター付き"
      },
      {
        "type": "p",
        "text": "浴室では、作品に登場するキャラクターをイメージしたコラボ風呂が4種類登場し、特別デザインのタペストリーが装飾されます。ただしコラボ風呂は店舗ごと・日程ごとに実施内容が変わり、実施のない日もあります。12月31日から1月3日は全店で実施がないため、年末年始に行く場合は注意が必要です。食事処ではコラボメニューを販売し、注文ごとにコースター（A全9種／B全8種からランダム）が1枚もらえます。さらにコラボメニュー5品の注文でコースターをもう1枚もらえるシールラリーもあり、台紙の引換は2027年1月5日まで、異なる店舗での続きも有効です。"
      },
      {
        "type": "h2",
        "text": "グッズは店舗と通販で。店舗購入ではステッカー特典"
      },
      {
        "type": "p",
        "text": "描き下ろしイラストやオリジナルデフォルメイラストを使ったコラボグッズは、開催店舗のほか、オンラインショップ「GK Store」でも12月10日12時から2027年1月11日23時59分まで販売されます。店舗でコラボグッズを2,000円（税込）購入するごとに、和紙風ステッカー（A全9種／B全8種からランダム）が1枚もらえる店舗限定特典もあります。12月10日から13日は店舗での購入制限期間で、制限の内容は極楽湯／RAKU SPA公式Xで案内されます。また、両作品の公式Xをフォローし、ハッシュタグ「#湯上黄金郷」をつけて投稿した画面を受付で提示すると、ポストカードが1枚もらえるX投稿キャンペーンも実施されます。"
      },
      {
        "type": "table",
        "caption": "コラボグッズの例（特設サイト・税込）",
        "head": [
          "グッズ",
          "価格"
        ],
        "rows": [
          [
            "アクリルスタンド",
            "1,980円"
          ],
          [
            "お座りアクリルスタンド",
            "1,760円"
          ],
          [
            "缶バッジコレクション（A・B・C）",
            "各550円"
          ],
          [
            "銭湯錠風キーホルダーコレクション",
            "880円"
          ],
          [
            "クリアファイル（2枚セット）",
            "1,100円"
          ],
          [
            "月島のBIG茶碗",
            "2,750円"
          ]
        ]
      },
      {
        "type": "h2",
        "text": "RAKU SPA 鶴見は鶴見中尉にジャックされる"
      },
      {
        "type": "p",
        "text": "横浜市のRAKU SPA 鶴見では、作中の人気キャラクター・鶴見中尉によるジャックイベントがコラボ期間中ずっと開かれます。玄関では鶴見中尉の単独パネルが来館者を迎え、館内の通路は場面写ポスターで装飾される「篤四ろうど」に。鶴見限定のコラボメニュー「鶴見中尉からのご褒美セット」も販売されます。館内のクイズラリーは、ポスターの二次元コードから全6問に正解するとデジタルスタンプが集まり、先着で鶴見中尉のフェイス団扇がもらえる仕組みです。さらに12月21日（月）から25日（金）は「コースター愛の暴走キャンペーン」として、鶴見中尉の限定デザインコースター17種が追加され、鶴見中尉のコースターが当たりやすくなります。"
      },
      {
        "type": "factbox",
        "title": "コラボキャンペーン「湯上黄金郷」の概要（公式発表）",
        "rows": [
          {
            "label": "開催期間",
            "value": "2026年12月10日（木）〜2027年1月5日（火）"
          },
          {
            "label": "開催店舗",
            "value": "極楽湯・RAKU SPAグループ13店舗"
          },
          {
            "label": "プラスセット",
            "value": "1,210円（税込・入館料別）。限定タオルをランダムで配布"
          },
          {
            "label": "コラボ風呂",
            "value": "キャラクターをイメージした4種類（店舗・日程により異なる）"
          },
          {
            "label": "特設サイト",
            "value": "rakuspa.com/kamuy-anime"
          }
        ]
      }
    ],
    "caution": "初日の12月10日は全店で朝9時から列形成とランダム整理券の配布があり、プラスセットとグッズの販売・引換は朝10時からです（RAKU SPA 1010 神田のみ11時30分から受付開始）。12月13日まではグッズの購入制限があります。コラボ風呂を実施しない日程もあるため、来店前に特設サイトと各店舗の案内を確認してください。ランダム配布の景品は絵柄を選べません。",
    "action": "行く店舗が13店舗に含まれるかを特設サイトで確認し、初日や週末に行く場合は整理券の運用も含めて公式Xの案内をチェックしてから出かけてください。",
    "sources": [
      {
        "label": "株式会社極楽湯ホールディングス プレスリリース「TVアニメ『ゴールデンカムイ』×極楽湯・RAKU SPAコラボキャンペーンが12月10日（木）より開催決定！」（PR TIMES、2026年11月19日配信、2026年11月24日確認）",
        "url": "https://prtimes.jp/main/html/rd/p/000000285.000108434.html"
      },
      {
        "label": "TVアニメ『ゴールデンカムイ』×極楽湯・RAKU SPA コラボ特設サイト（2026年11月24日確認）",
        "url": "https://rakuspa.com/kamuy-anime/"
      }
    ],
    "sourcesCheckedAt": "2026-11-24",
    "heroAlt": "『ゴールデンカムイ』と極楽湯・RAKU SPAのコラボキャンペーン「湯上黄金郷」のタイトルカード"
  },
  {
    "slug": "spa-herbs-bonen-onkatsu-2026",
    "searchTitle": "美楽温泉 SPA-HERBSの忘年温活｜2026年12月22日は生ゆず湯、12月1日〜13日はフライング忘年会",
    "status": "published",
    "category": "event",
    "title": "SPA-HERBSの12月は「忘年温活」。冬至の生ゆず湯、週替わりのイベント風呂、1杯目がお得なフライング忘年会で年の瀬を温める",
    "lead": "さいたま市の「美楽温泉 SPA-HERBS」が、2026年12月1日（火）から年末特別企画「忘年温活」を順次開催します。目玉は12月22日（火）の冬至当日に、本物のゆずを露天風呂に浮かべる「生ゆず湯」。12月1日から13日までは最初の1杯が特別価格になる「フライング忘年会」、週末ごとに変わる「イベント風呂」、レストランの冬限定メニュー「冬の味覚祭」と、温まって、食べて、飲む企画がそろいます。運営会社のプレスリリースをもとに、12月の予定を整理しました。",
    "publishedAt": "2026-11-24",
    "updatedAt": "2026-11-24",
    "prefecture": "埼玉県",
    "facilityIds": [
      "si-saitama-1469"
    ],
    "eventEndDate": "2026-12-27",
    "points": [
      "2026年12月22日（火）の冬至当日、地元のお客様から譲り受けた本物のゆずを露天風呂に浮かべる「生ゆず湯」を実施",
      "「フライング忘年会」は12月1日〜13日。公式LINEの友達画面提示で、最初の1杯がサワー390円・ビール550円（税込）",
      "週末の「イベント風呂」は週替わり。いちごの香り風呂（12月5・6日）から、ハッピークリスマスのお風呂（12月19・20日）まで4テーマ",
      "12月19・20・26・27日は「年末大サービス」で、入館スタンプ3個プレゼント"
    ],
    "body": [
      {
        "type": "p",
        "text": "さいたま市北区の「美楽温泉 SPA-HERBS」は、天然温泉と岩盤浴、コミックエリアまで備えた大型の日帰り温浴施設です。その SPA-HERBS が2026年12月1日（火）から順次始める年末特別企画のテーマは「忘年温活」。冬至のゆず湯、忘年会、クリスマスと、12月の行事を館内イベントに落とし込み、寒さが本格化する年の瀬を「温まって乗り切る」ための企画が並びます。運営する株式会社BEST HERBSのプレスリリースをもとに、12月のラインナップを整理しました。"
      },
      {
        "type": "h2",
        "text": "冬至の目玉は、本物のゆずが浮かぶ「生ゆず湯」"
      },
      {
        "type": "p",
        "text": "12月の目玉は、12月22日（火）の冬至当日に実施される「生ゆず湯」です。地元のお客様から譲り受けた本物のゆずを露天風呂に浮かべて開催されます。入浴剤ではなく生のゆずを使うため、湯船に近づく前から柑橘の香りが漂う、本格的な冬至の湯です。冬至にゆず湯に入ると風邪をひかないと言い伝えられてきた日本の習慣を、大型施設の露天風呂で体験できる一日限りの機会です。ゆずの実を湯に浮かべる風習は、冬至の時期に旬を迎えるゆずの強い香りで邪気を払う意味も込められてきました。当日は火曜日のため、週末の混雑を避けたい人にも狙い目です。"
      },
      {
        "type": "h2",
        "text": "忘年会はフライングで。1杯目が特別価格に"
      },
      {
        "type": "p",
        "text": "12月1日（火）から13日（日）までは「フライング忘年会」が開かれます。公式LINEの友達画面を提示すると、最初の1杯がサワー390円・ビール550円（いずれも税込）の特別価格になります。忘年会シーズンの本番を前に、温泉で温まってから乾杯する「早めの忘年会」という提案です。館内レストラン「Live kitchen 美楽亭」では、12月1日から冬限定の新メニュー全4品を提供する「冬の味覚祭」も始まります。コク旨キムチ豆腐鍋や、あったか雪見鍋など、寒い日に食べたい鍋メニューが中心です。お風呂、鍋、乾杯までを館内で完結できるのが、温浴施設の忘年会の強みです。"
      },
      {
        "type": "h2",
        "text": "週末は週替わりの「イベント風呂」"
      },
      {
        "type": "table",
        "caption": "12月の週替わりイベント風呂（公式発表）",
        "head": [
          "日程",
          "イベント風呂",
          "特徴"
        ],
        "rows": [
          [
            "12月5日（土）・6日（日）",
            "いちごの香り風呂",
            "キイチゴエキス（保湿）配合"
          ],
          [
            "12月12日（土）・13日（日）",
            "高麗人参の香り湯",
            "オタネニンジン根エキス（保湿）配合"
          ],
          [
            "12月19日（土）・20日（日）",
            "ハッピークリスマスのお風呂",
            "クリスマスケーキの苺をイメージした甘い香り"
          ],
          [
            "12月26日（土）・27日（日）",
            "なめらか本舗の湯",
            "豆乳エキス（保湿成分）配合"
          ]
        ]
      },
      {
        "type": "p",
        "text": "週末ごとに湯のテーマが変わるため、12月は毎週違う楽しみがあります。甘い香りのいちごから始まり、薬湯の高麗人参、クリスマス、そして年末は豆乳エキスでしっとり仕上げる「なめらか本舗の湯」と、季節の流れに沿った構成です。このほか、岩盤浴エリアなどではゲストによるアウフグースとサウンドヒーリングの特別プログラムも順次開催されます。日程は公式サイトの案内で確認してください。"
      },
      {
        "type": "h2",
        "text": "年末大サービスは入館スタンプ3個"
      },
      {
        "type": "p",
        "text": "12月19日（土）・20日（日）・26日（土）・27日（日）の4日間は「年末大サービス」として、入館スタンプが3個プレゼントされます。クリスマスのお風呂（19・20日）と、なめらか本舗の湯（26・27日）の週末と重なっているため、イベント風呂とスタンプ特典を同時に受けられる日取りです。1年を締めくくる湯めぐりに、行きつけの施設で特典を受け取る楽しみが加わります。なお、各イベントは内容の変更・中止になる場合があると案内されています。"
      },
      {
        "type": "factbox",
        "title": "SPA-HERBS「忘年温活」の概要（公式発表）",
        "rows": [
          {
            "label": "企画",
            "value": "忘年温活（12月の館内イベント・年末キャンペーン）"
          },
          {
            "label": "開始",
            "value": "2026年12月1日（火）から順次開催"
          },
          {
            "label": "生ゆず湯",
            "value": "2026年12月22日（火）・冬至当日、露天風呂"
          },
          {
            "label": "フライング忘年会",
            "value": "12月1日〜13日、最初の1杯が特別価格"
          },
          {
            "label": "会場",
            "value": "美楽温泉 SPA-HERBS（埼玉県さいたま市北区植竹町1-816-8）"
          },
          {
            "label": "営業時間",
            "value": "9:00〜25:00"
          }
        ]
      }
    ],
    "caution": "各イベントは内容の変更・中止になる場合があります。フライング忘年会の特別価格を受けるには、公式LINEの友達画面の提示が必要です。アウフグースなどの特別プログラムの日程は公式サイトで確認してください。",
    "action": "冬至の生ゆず湯（12月22日）と週末のイベント風呂から、行きたい日を選んで予定に入れてください。12月前半なら、フライング忘年会の期間（12月1日〜13日）とも重ねられます。",
    "statusNote": "この記事の主な情報源は、運営会社（株式会社BEST HERBS）のプレスリリースです。営業時間などの基本情報は公式サイトでも確認しています。",
    "sources": [
      {
        "label": "株式会社BEST HERBS プレスリリース「お風呂に入って、食べて・飲んで『忘年温活』SPA-HERBS、12月より年末特別企画を順次開催」（PR TIMES、2026年11月17日配信、2026年11月24日確認）",
        "url": "https://prtimes.jp/main/html/rd/p/000000216.000081054.html"
      },
      {
        "label": "美楽温泉 SPA-HERBS 公式サイト（2026年11月24日確認）",
        "url": "https://spa-herbs.jp/"
      }
    ],
    "sourcesCheckedAt": "2026-11-24",
    "heroAlt": "SPA-HERBSの年末特別企画「忘年温活」を伝えるタイトルカード"
  },
  {
    "slug": "korona-no-yu-anjo-renewal-2026",
    "searchTitle": "天然温泉コロナの湯 安城店のリニューアル｜2026年12月18日オープン、入泉料は平日1,000円から",
    "status": "published",
    "category": "renewal",
    "title": "安城コロナの湯、12月18日にリニューアルオープン。男女サウナ全面刷新と「ととのいエリア」大幅増設、フリーラウンジ新設で戻ってくる",
    "lead": "愛知県安城市の「天然温泉コロナの湯 安城店」が、改装休業を経て2026年12月18日（金）にリニューアルオープンします。男女のサウナ室は全面リニューアル、サウナ後の「ととのいエリア」はスペースとチェアを大幅に増設。入泉利用者が自由に使える「フリーラウンジ」の新設、自動入館・精算システムの導入、お食事処の全面改装、女性露天風呂へのパーゴラ屋根の新設と、館内のくつろぎ方が大きく変わります。同じ安城コロナワールドのボウリングは11月28日に先行してリニューアルオープン。公式の発表をもとに、変わる中身を整理しました。",
    "publishedAt": "2026-11-24",
    "updatedAt": "2026-11-24",
    "prefecture": "愛知県",
    "facilityIds": [
      "manual-aichi-korona-anjo"
    ],
    "points": [
      "2026年12月18日（金）、改装休業（10月26日〜12月17日）を経てリニューアルオープン",
      "男女ともにサウナ室を全面リニューアル。「ととのいエリア」はスペースとチェアを大幅に増設",
      "入泉利用者が自由に使える「フリーラウンジ」を新設。女性露天風呂にはパーゴラ屋根を新設し、お食事処も全面リニューアル",
      "営業時間は朝7時から深夜0時（金・土・祝前日は深夜1時）まで。入泉料は大人平日1,000円から（公式サイト）"
    ],
    "body": [
      {
        "type": "p",
        "text": "映画、ボウリング、カラオケまでそろう複合施設「安城コロナワールド」の天然温泉「コロナの湯 安城店」が、2026年12月18日（金）にリニューアルオープンします。10月26日から改装工事のため休業してきましたが、コロナワールド全体で進むリニューアルの「第2弾」として、温泉が新しい姿で戻ってきます。先行してボウリングは11月28日（土）にリニューアルオープン予定で、温泉の再開はその3週間後です。公式のリニューアル特設ページと店舗のお知らせをもとに、温泉のどこが変わるのかを整理しました。"
      },
      {
        "type": "h2",
        "text": "サウナは男女とも全面リニューアル、ととのいエリアは大幅増設"
      },
      {
        "type": "p",
        "text": "今回の改装で最も大きいのは、男女ともにサウナ室が全面リニューアルされることです。あわせて、サウナの後に休む「ととのいエリア」も大きく変わります。公式ページは「『サウナ後にすぐ座りたい』という声にお応えし、ととのいスペース・チェアを大幅に増設しました」と案内しており、混雑時でも座って休める環境を整えたことがうかがえます。熱いサウナと、座って整える休息の両方を刷新する、サウナ利用者に向けた改装です。遠赤火釜サウナや岩盤浴が人気だった従来の設備が、新しいサウナ室とどう組み合わさるかは、再開後の楽しみです。"
      },
      {
        "type": "h2",
        "text": "フリーラウンジ新設と、自動入館・精算でスムーズに"
      },
      {
        "type": "p",
        "text": "館内のくつろぎ方も変わります。入泉を利用するすべての人が自由に使える「フリーラウンジ」が新設され、湯上がりに腰を落ち着ける場所が増えます。受付と精算には自動入館・精算システムが導入され、混雑しがちな入退館がスムーズになる見込みです。食事処も全面リニューアルされ、より快適に過ごせる空間に変わります。公式ページは今回の改装を「館内各所を一新し、よりストレスフリーに寛げる温泉体験」と表現しており、浴室だけでなく、入館から食事、休憩までの動線全体を見直したリニューアルです。"
      },
      {
        "type": "h2",
        "text": "女性露天風呂にはパーゴラ屋根を新設"
      },
      {
        "type": "p",
        "text": "女性の露天風呂には、パーゴラ屋根が新設されます。日差しをやわらげ、雨も避けられるため、天候を気にせず露天風呂を楽しめるようになります。露天風呂は天気が崩れると敬遠されがちですが、屋根があることで雨の日の湯めぐりも計画に入れやすくなります。天然温泉の大きな湯船と露天風呂、心地よい汗を流すサウナ、そして新しい休憩スペース。安城市浜富町のこの一軒が、日常の温泉としてどう生まれ変わるか注目です。"
      },
      {
        "type": "table",
        "caption": "コロナの湯 安城店の入泉料（公式サイト・税込）",
        "head": [
          "区分",
          "平日",
          "土・日・祝"
        ],
        "rows": [
          [
            "大人（中学生以上）",
            "1,000円",
            "1,200円"
          ],
          [
            "カード会員",
            "950円",
            "1,150円"
          ],
          [
            "健美効炉（大人・入泉料に追加）",
            "650円",
            "850円"
          ]
        ]
      },
      {
        "type": "p",
        "text": "小人（3歳〜小学生）は全日450円、2歳以下は無料です。岩盤浴は、入泉料に健美効炉の利用料を追加すれば時間無制限で利用できます。営業時間は日曜から木曜が7時から深夜0時（最終受付23時30分）、金・土・祝前日が7時から深夜1時（最終受付深夜0時30分）です。これらは公式サイトに掲載されている現在の案内で、リニューアル後に変更される場合があります。なお、刺青・タトゥーのある方は利用できません。"
      },
      {
        "type": "h2",
        "text": "ボウリングは11月28日に先行オープン"
      },
      {
        "type": "p",
        "text": "安城コロナワールド全体のリニューアルは段階的に進んでおり、第1弾のシネマなどは営業中です。第2弾では、ボウリングが11月28日（土）に先行してリニューアルオープンし、三河エリア初上陸となるピンスポッター「EDGE STRING」の導入や全30レーンの張り替えが行われます。温泉の12月18日の再開で、第2弾の顔ぶれがそろいます。温泉で温まったあとに映画やボウリングを楽しむ、複合施設ならではの一日が戻ってきます。"
      },
      {
        "type": "factbox",
        "title": "天然温泉コロナの湯 安城店 リニューアルの概要（公式発表）",
        "rows": [
          {
            "label": "リニューアルオープン",
            "value": "2026年12月18日（金）"
          },
          {
            "label": "休業期間",
            "value": "2026年10月26日〜12月17日（改装工事）"
          },
          {
            "label": "主な改装",
            "value": "男女サウナ全面リニューアル、ととのいエリア大幅増設、フリーラウンジ新設、自動入館・精算システム導入、お食事処全面リニューアル、女性露天風呂にパーゴラ屋根新設"
          },
          {
            "label": "所在地",
            "value": "愛知県安城市浜富町6-8（安城コロナワールド内）"
          },
          {
            "label": "先行オープン",
            "value": "ボウリングは2026年11月28日（土）"
          }
        ]
      }
    ],
    "caution": "コロナの湯 安城店は改装工事のため、2026年12月17日まで休業中です。公式サイトに掲載の料金・営業時間は、リニューアル後に変更される場合があります。刺青・タトゥー（タトゥーシールを含む）のある方は利用できません。再開後の最新情報は公式サイトで確認してください。",
    "action": "12月18日の再開後に、公式サイトで最新の料金と営業時間を確認してから出かけてください。ボウリングは11月28日から先行して楽しめます。",
    "sources": [
      {
        "label": "コロナワールド 公式サイト「安城コロナワールド リニューアル特設ページ」（2026年11月24日確認）",
        "url": "https://www.korona.co.jp/campaign/renewal_anj02/"
      },
      {
        "label": "天然温泉コロナの湯 安城店 公式お知らせ「新しい あんコロ、行かなきゃ。『安城コロナワールド 第2弾リニューアルオープン』11/28ボウリング＆12/18コロナの湯 OPEN予定」（2026年11月10日掲載、2026年11月24日確認）",
        "url": "https://www.korona.co.jp/onsen/storenewslist/anj"
      },
      {
        "label": "天然温泉コロナの湯 安城店 公式サイト「営業時間・料金表・アクセス」（2026年11月24日確認）",
        "url": "https://www.korona.co.jp/onsen/basic/anj/29"
      }
    ],
    "sourcesCheckedAt": "2026-11-24",
    "heroAlt": "12月18日にリニューアルオープンする天然温泉コロナの湯 安城店のタイトルカード"
  },
  {
    "action": "公式サイトと運営会社の発表で、イベントの日程とふるまいの数量、休館日を確認してください。",
    "body": [
      {
        "text": "石川県七尾市中島町の日帰り温泉「なかじま猿田彦温泉 いやしの湯」が、営業再開から1周年を迎えます。同施設は令和6年能登半島地震の影響で閉鎖され、2022年4月から管理・運営を担ってきた株式会社エムアンドエムサービスも撤退を余儀なくされました。その後、2025年11月29日に同社が再び七尾市の指定管理者として営業を再開。運営会社は再開1周年を記念し、「いい風呂の日」の2026年11月26日（木）から29日（日）までの4日間、地域への感謝を込めた記念イベントを開催すると発表しました。",
        "type": "p"
      },
      {
        "text": "七尾の「七」にちなんだ、七つのおもてなし",
        "type": "h2"
      },
      {
        "text": "イベントの柱は、七尾市の「七」にちなんで用意された七つのおもてなしです。期間中の4日間を通して行われるのは、入浴者を対象にした「ハズレなし！温（恩）返し抽選会」、ひのきの香りを楽しめる変わり湯「ひのき湯」、そして3歳から小学生までのお子様の入浴無料の3つ。抽選会の景品には、全国16施設から選べる宿泊券や、いやしの湯の回数券、入浴無料券が用意されます。残る4つは最終日の11月29日（日）限定で、無料のふれあいミニ動物園、カキ汁・ピザ・焼きマシュマロのふるまいです。",
        "type": "p"
      },
      {
        "caption": "営業再開1周年記念イベントの「七つのおもてなし」（運営会社の発表）",
        "head": [
          "期間",
          "内容"
        ],
        "rows": [
          [
            "11月26日（木）〜29日（日）",
            "ハズレなし！温（恩）返し抽選会（入浴者対象。全国16施設から選べる宿泊券、回数券、入浴無料券など）"
          ],
          [
            "11月26日（木）〜29日（日）",
            "変わり湯「ひのき湯」"
          ],
          [
            "11月26日（木）〜29日（日）",
            "お子様の入浴無料（3歳〜小学生）"
          ],
          [
            "11月29日（日）11:00〜15:00",
            "ふれあいミニ動物園（無料）"
          ],
          [
            "11月29日（日）11:00〜15:00",
            "カキ汁のふるまい（無料・1人1杯まで・100食限定）"
          ],
          [
            "11月29日（日）11:00〜15:00",
            "ピザのふるまい（無料・1人1食まで・300食限定）"
          ],
          [
            "11月29日（日）11:00〜15:00",
            "焼きマシュマロのふるまい（無料・1人1食まで・100食限定）"
          ]
        ],
        "type": "table"
      },
      {
        "text": "最終日はふるまいと動物園。「メッセージのれん」も",
        "type": "h2"
      },
      {
        "text": "最終日の11月29日（日）は、11:00から15:00まで1日限定の企画が並びます。ウサギやハムスター、ヒヨコ、ハリネズミなどと触れ合えるミニ動物園に、カキ汁（100食限定）、ピザ（300食限定）、焼きマシュマロ（100食限定）の無料ふるまい。いずれも1人1杯・1食までで、なくなり次第終了です。また、この1年館内でお客様を迎えてきた「ゆ」ののれんに寄せられたメッセージを集めて掲示する「メッセージのれん」も用意され、イベント当日もメッセージを募集します。再開を支えた地域の人たちの思いを一つにつなぐ催しです。",
        "type": "p"
      },
      {
        "text": "閉鎖、撤退、寄付、そして再開へ。震災からの歩み",
        "type": "h2"
      },
      {
        "text": "いやしの湯は、七尾湾を望む露天風呂やサウナ、広々とした休憩スペースを備えた日帰り温泉です。運営会社のエムアンドエムサービスは2022年4月から同施設の管理・運営を担いましたが、令和6年能登半島地震の影響で施設は閉鎖され、同社も管理・運営からの撤退を余儀なくされました。その後も地域とのつながりを大切にし、2025年2月には七尾市への寄付活動を実施。そして2025年11月29日、再び同社が管理・運営を担って営業を再開しました。運営会社は今回のイベントを「これまで支えてくださった皆さまへの感謝を形にするもの」と位置づけています。",
        "type": "p"
      },
      {
        "text": "温泉はナトリウム-塩化物強塩泉（高張性弱アルカリ性）。内湯と露天風呂は「筒湯」と「箱湯」の2種類があり、月ごとに男女が入れ替わるため、訪れる月によって異なる湯船を楽しめます。サウナも男女別に備わり、海を眺めながら汗を流したあとは、湯上りコーナーで休むこともできます。1周年イベントは、被災地の温泉が日常を取り戻してきた節目を確認する機会にもなりそうです。",
        "type": "p"
      },
      {
        "text": "入浴料は大人600円。基本情報を確認",
        "type": "h2"
      },
      {
        "text": "入浴料は大人（中学生以上）600円、小人（3歳以上〜小学生）300円で、2歳以下は無料。12枚綴りの回数券は大人6,000円・小人3,000円で、公式サイトによれば入浴料2回分がお得になります。営業時間は10:30〜21:00（入館は20:00まで）、定休日は毎週火曜日と年末年始（12月31日〜1月2日）です。イベント期間中は火曜日を含まないため、4日間を通して訪れることができます。アクセスは、のと鉄道「西岸駅」から徒歩約15分、車ではのと里山海道の横田ICから約10分です。",
        "type": "p"
      },
      {
        "rows": [
          {
            "label": "所在地",
            "value": "石川県七尾市中島町小牧ヨ部116"
          },
          {
            "label": "イベント",
            "value": "営業再開1周年記念イベント 2026年11月26日（木）〜29日（日）"
          },
          {
            "label": "営業時間",
            "value": "10:30〜21:00（入館は20:00まで）"
          },
          {
            "label": "定休日",
            "value": "毎週火曜日・年末年始（12月31日〜1月2日）"
          },
          {
            "label": "入浴料",
            "value": "大人（中学生以上）600円・小人（3歳〜小学生）300円・2歳以下無料（税込）"
          },
          {
            "label": "泉質",
            "value": "ナトリウム-塩化物強塩泉（高張性弱アルカリ性）"
          },
          {
            "label": "運営",
            "value": "株式会社エムアンドエムサービス（七尾市の指定管理者）"
          }
        ],
        "title": "なかじま猿田彦温泉 いやしの湯の基本情報（公式サイト・運営会社の発表）",
        "type": "factbox"
      }
    ],
    "category": "event",
    "caution": "ふるまいは数量限定で、なくなり次第終了します。イベント内容は変更となる場合があります（運営会社の発表）。定休日は毎週火曜日のため、イベント期間外の訪問時は曜日を確認してください。",
    "eventEndDate": "2026-11-29",
    "facilityIds": [
      "si-846"
    ],
    "heroAlt": "なかじま猿田彦温泉 いやしの湯 営業再開1周年記念イベントのタイトルカード",
    "lead": "令和6年能登半島地震の影響で閉鎖を余儀なくされた石川県七尾市の日帰り温泉「なかじま猿田彦温泉 いやしの湯」が、2025年11月29日の営業再開から1周年を迎えます。運営する株式会社エムアンドエムサービスは、「いい風呂の日」の2026年11月26日（木）から29日（日）までの4日間、「営業再開1周年記念イベント」を開催すると発表しました。七尾市の「七」にちなんだ七つのおもてなしの中身を、運営会社の発表と公式サイトで整理しました。",
    "points": [
      "営業再開1周年記念イベントは2026年11月26日（木）から29日（日）までの4日間。「いい風呂の日」に合わせて開催",
      "七尾市の「七」にちなんだ七つのおもてなし。4日間通しでは抽選会・変わり湯「ひのき湯」・お子様の入浴無料を実施",
      "最終日11月29日（日）11:00〜15:00は、ふれあいミニ動物園と、カキ汁100食・ピザ300食・焼きマシュマロ100食の無料ふるまい",
      "令和6年能登半島地震で閉鎖し、運営会社が一度は撤退。2025年11月29日に同じ運営会社が指定管理者として営業を再開した",
      "入浴料は大人600円・小人300円（税込）。営業時間は10:30〜21:00、定休日は毎週火曜日"
    ],
    "prefecture": "石川県",
    "publishedAt": "2026-11-24",
    "slug": "iyashinoyu-nanao-reopening-1st-anniversary-2026",
    "searchTitle": "なかじま猿田彦温泉いやしの湯の営業再開1周年｜2026年11月26日〜29日、入浴料は大人600円",
    "sources": [
      {
        "label": "株式会社エムアンドエムサービス プレスリリース「なかじま猿田彦温泉 いやしの湯 営業再開1周年記念イベント」（PR TIMES、2026年11月24日確認）",
        "url": "https://prtimes.jp/main/html/rd/p/000000090.000118702.html"
      },
      {
        "label": "なかじま猿田彦温泉 いやしの湯 公式サイト（2026年11月24日確認）",
        "url": "https://www.nanao-iyashinoyu.com/"
      }
    ],
    "sourcesCheckedAt": "2026-11-24",
    "status": "published",
    "title": "震災で閉鎖、再開から1年。七尾「いやしの湯」が“いい風呂の日”からの4日間、七つのおもてなしで感謝を伝える",
    "updatedAt": "2026-11-24"
  },
  {
    "action": "公式サイトのイベントページと12月イベントカレンダーで、熱波の日程と休館日、ビンゴの詳細を確認してください。",
    "body": [
      {
        "text": "札幌から車で約60分、北海道夕張郡由仁町の温泉施設「ユンニの湯」が、公式サイトで12月のイベントカレンダーを公開しました。サウナの熱波イベントやセルフロウリュの日、年末の大感謝祭ビンゴなど、師走らしい企画が並びます。あわせて、設備点検による休館日や年末の営業時間の変更も案内されています。公式サイトのイベント情報などをもとに、12月の見どころを整理しました。",
        "type": "p"
      },
      {
        "text": "熱波は月に4回。10日はセルフロウリュの日",
        "type": "h2"
      },
      {
        "text": "サウナ好きに注目なのが、毎回好評という熱波イベントです。12月は4日（金）・15日（火）・25日（金）・29日（火）の4回開催で、男サウナは17:00と18:00、女サウナは16:00と19:00の各2回行われます。クリスマスの25日と、年末の29日にも設定されているのが12月らしいところです。また、10日（木）はセルフロウリュの日で、12時頃の設置から18時頃の終了まで、自分のペースでサウナストーンに水をかけて蒸気を楽しめます。公式サイトは熱波イベントにあわせて、水分補給を忘れずにサウナを楽しむよう呼びかけています。",
        "type": "p"
      },
      {
        "text": "27日は大感謝祭ビンゴ、20日はそば打ち体験",
        "type": "h2"
      },
      {
        "text": "12月27日（日）は「大感謝祭ビンゴ」を開催。ユンニの湯のペア無料宿泊券や人気家電、豪華食材などが当たる景品として用意され、1番最後のあたりの人には「ラスト賞」も進呈されます。詳細は後日発表とされています。20日（日）には手打ちそば体験もあり、宴会場で①11:00〜と②13:00〜の2回、そば打ちの達人の指導で自作のそばと達人が打ったそばを持ち帰れます。参加費は1人2,500円（税込）で、別途入館料が必要です。エプロンとタオルを持参し、電話で事前に予約できます。",
        "type": "p"
      },
      {
        "caption": "ユンニの湯 2026年12月の主な日程（公式サイト）",
        "head": [
          "日付",
          "内容"
        ],
        "rows": [
          [
            "12月1日（火）〜3日（木）",
            "設備点検のため休館（1日は朝風呂のみ営業）"
          ],
          [
            "12月4日（金）",
            "営業再開（10:30〜）。熱波イベント（男17:00・18:00／女16:00・19:00）"
          ],
          [
            "12月10日（木）",
            "セルフロウリュの日（12時頃〜18時頃）"
          ],
          [
            "12月15日（火）・25日（金）・29日（火）",
            "熱波イベント（男17:00・18:00／女16:00・19:00）"
          ],
          [
            "12月20日（日）",
            "手打ちそば体験（11:00〜／13:00〜、1人2,500円・入館料別、電話予約可）"
          ],
          [
            "12月26日",
            "「風呂の日」。回数券で入館の方はスタンプ3倍"
          ],
          [
            "12月27日（日）",
            "大感謝祭ビンゴ（ペア無料宿泊券・家電・食材など）"
          ],
          [
            "12月31日（木）",
            "営業終了は19:00（年末の営業時間）"
          ]
        ],
        "type": "table"
      },
      {
        "text": "風呂の日スタンプは、いい風呂の日が5倍",
        "type": "h2"
      },
      {
        "text": "回数券の利用でたまるスタンプにも、12月ならではの倍率が設定されています。毎月26日の「風呂の日」は回数券利用のスタンプが3倍で、12月26日も対象です。さらに直前の11月26日（木）は「いい風呂の日」に限り、通常の倍率を上回るスタンプ5倍が実施されます。12月の予定とあわせて、11月中に回数券で訪れる予定がある人は、この日を狙うとスタンプを大きく増やせます。なお、火曜日と金曜日は有料入館のスタンプが2倍になる曜日サービスも、公式カレンダーに案内されています。",
        "type": "p"
      },
      {
        "text": "12月1日から3日は設備点検で休館。年末は31日19時終了",
        "type": "h2"
      },
      {
        "text": "訪問前に押さえておきたいのが休館日です。設備点検のため、12月1日（火）から3日（木）は休館します。ただし1日は朝風呂のみ営業し、営業再開は12月4日（金）の10:30からで、4日は朝風呂の営業はありません。年末は12月31日（木）の営業終了が19:00と、公式カレンダーで案内されています。日帰り入浴の通常営業は10:30〜21:00（最終入館20:00）で、朝風呂は6:30〜9:00（最終受付8:30）。料金は平日が大人800円・小学生400円、土日祝が大人1,000円・小学生500円で、幼児は無料です（いずれも税込）。夕方だけの貸切露天風呂プラン（90分4,000円、15:00〜18:00・最終受付16:30、定員4名まで）も用意されています。",
        "type": "p"
      },
      {
        "rows": [
          {
            "label": "所在地",
            "value": "北海道夕張郡由仁町伏見122番地"
          },
          {
            "label": "日帰り入浴",
            "value": "10:30〜21:00（最終入館20:00）。朝風呂6:30〜9:00（最終受付8:30）"
          },
          {
            "label": "入浴料",
            "value": "平日 大人800円・小学生400円／土日祝 大人1,000円・小学生500円。幼児無料（税込）"
          },
          {
            "label": "休館日",
            "value": "2026年12月1日（火）〜3日（木）は設備点検のため休館（1日は朝風呂のみ）"
          },
          {
            "label": "電話",
            "value": "0123-83-3800"
          }
        ],
        "title": "ユンニの湯の基本情報（公式サイト）",
        "type": "factbox"
      }
    ],
    "category": "event",
    "caution": "12月1日（火）〜3日（木）は設備点検のため休館です（1日は朝風呂のみ営業）。大感謝祭ビンゴの詳細は後日発表とされています。イベントの時間や内容は変更される場合があるため、公式サイトで最新情報を確認してください。",
    "eventEndDate": "2026-12-31",
    "facilityIds": [
      "si-5045"
    ],
    "heroAlt": "ユンニの湯 2026年12月のイベントカレンダーのタイトルカード",
    "lead": "北海道夕張郡由仁町の温泉施設「ユンニの湯」が、公式サイトで12月のイベントカレンダーを公開しました。熱波イベントは4日（金）・15日（火）・25日（金）・29日（火）の4回、10日（木）はセルフロウリュの日、27日（日）はペア無料宿泊券などが当たる大感謝祭ビンゴ。一方で、設備点検のため12月1日（火）から3日（木）は休館します。公式サイトのイベント情報とよくある質問をもとに、12月の見どころと注意点を整理しました。",
    "points": [
      "12月の熱波イベントは4日（金）・15日（火）・25日（金）・29日（火）の4回。男サウナは17:00と18:00、女サウナは16:00と19:00",
      "12月10日（木）はセルフロウリュの日（12時頃設置〜18時頃終了予定）。12月20日（日）は手打ちそば体験（1人2,500円・入館料別）",
      "12月27日（日）は大感謝祭ビンゴ。ペア無料宿泊券や人気家電、豪華食材が景品で、最後のあたりには「ラスト賞」も",
      "設備点検のため12月1日（火）〜3日（木）は休館（1日は朝風呂のみ営業）。営業再開は12月4日（金）10:30から",
      "日帰り入浴は平日大人800円・土日祝1,000円（税込）。11月26日（木）の「いい風呂の日」は回数券利用のスタンプが5倍"
    ],
    "prefecture": "北海道",
    "publishedAt": "2026-11-24",
    "slug": "yunni-no-yu-december-events-2026",
    "searchTitle": "ユンニの湯の2026年12月イベント｜熱波は4回、12月1日〜3日は休館、日帰り平日800円",
    "sources": [
      {
        "label": "ユンニの湯 公式サイト イベントページ（2026年11月24日確認）",
        "url": "https://www.yunni-spa.com/event"
      },
      {
        "label": "ユンニの湯 公式サイト よくある質問（入浴料金・営業時間、2026年11月24日確認）",
        "url": "https://www.yunni-spa.com/faq/"
      },
      {
        "label": "ユンニの湯 公式サイト 12月イベントカレンダー（PDF、2026年11月24日確認）",
        "url": "https://www.yunni-spa.com/img/202612ibekarepdf.pdf"
      }
    ],
    "sourcesCheckedAt": "2026-11-24",
    "status": "published",
    "title": "熱波4回、セルフロウリュ、27日は大感謝祭ビンゴ。北海道・ユンニの湯の12月はイベントづくし",
    "updatedAt": "2026-11-24"
  },
  {
    "action": "店舗公式ページとプレスリリースで、開業日・プレオープン期間・キャンペーンの条件を確認してください。サウナと岩盤浴の利用時間はスタッフ駐在時間に限られるため、訪れる前に公式ページで確認してください。",
    "body": [
      {
        "text": "フィットイージー株式会社は、2026年12月15日（火）に「FIT-EASY 岡崎南店」をグランドオープンすると発表しました。11月30日（月）から12月14日（月）まではプレオープン期間です。同店は、愛知県内103店舗目、岡崎市内では6店舗目の出店で、全国の店舗数は325店舗（2026年11月24日現在）です。場所は愛知県岡崎市牧御堂町油田1-1で、駐車場を30台完備し、ショッピングモールの近くに位置しています。月会費のみで利用できるアミューズメントサービスも提供する、新しい形のフィットネスクラブだと同社は説明しています。",
        "type": "p"
      },
      {
        "text": "完全個室サウナは男性専用、個室岩盤浴は女性専用",
        "type": "h2"
      },
      {
        "text": "岡崎南店の目玉は、サウナと岩盤浴の2つの温活設備です。ととのいスペースを備えた完全個室サウナは男性専用で、サウナでしっかり身体を温めたあとはゆったりと休息し、トレーニング後のリカバリーに活用できます。店舗公式ページによれば、サウナの利用は原則としてスタッフ駐在時間（11:00〜20:00）のみです。もう一つの個室岩盤浴は女性専用で、岡崎市では初めての導入です。人目を気にすることなく、自分だけの空間でじっくり身体の芯から温まることができるとしています。岩盤浴の利用も、原則としてスタッフ駐在時間（11:00〜20:00）のみです。",
        "type": "p"
      },
      {
        "text": "ゴルフも酸素ルームも。月会費7,678円で24時間利用可",
        "type": "h2"
      },
      {
        "text": "サウナと岩盤浴のほかにも、シミュレーションゴルフ（右打ち1室）、高濃度酸素ルーム、骨盤底筋トレーニングマシン「FIT-CHAIR」（女性専用）、コワーキングスペースを完備しています。月会費は7,678円（税込）で、年中無休・24時間利用できます。入会から31日が経過したあとは、全国のFIT-EASY店舗をどこでも利用できるため、岡崎市内のほかの5店舗と使い分けることもできます。同社は、トレーニングで基礎代謝を高めたあとに個室サウナや岩盤浴でじっくりと発汗する「運動×温浴」の組み合わせを、この店舗の特徴として挙げています。",
        "type": "p"
      },
      {
        "caption": "FIT-EASY 岡崎南店の概要（プレスリリース）",
        "head": [
          "項目",
          "内容"
        ],
        "rows": [
          [
            "開業日",
            "2026年12月15日（火）"
          ],
          [
            "プレオープン",
            "2026年11月30日（月）〜12月14日（月）"
          ],
          [
            "住所",
            "〒444-0205 愛知県岡崎市牧御堂町油田1-1"
          ],
          [
            "定休日",
            "なし（年中無休、24時間利用可能）"
          ],
          [
            "月会費",
            "7,678円（税込）"
          ],
          [
            "駐車場",
            "30台"
          ]
        ],
        "type": "table"
      },
      {
        "text": "早期入会は「永久割」。のりかえでギフトカード2,000円分",
        "type": "h2"
      },
      {
        "text": "オープニングキャンペーンとして、早期に入会した人には、入会金3,300円（税込）と事務手数料2,200円（税込）、12月分（日割）と2027年1月分の月会費が無料になります。さらに、水素水サーバーを2カ月無料で使うことができます。12月14日までに入会すると「永久割」として、月会費が永久に550円（税込）割引になります。店舗公式ページによれば、永久割の適用には入会手続きの完了が必要で、入会から3カ月の在籍が必要です。あわせて、11月30日（月）から12月31日（木）までの「のりかえキャンペーン」では、他ジムの在籍証明書や退会届（3カ月以内の在籍が確認できるもの）を提示すると、ギフトカード2,000円分がプレゼントされます。ギフトカードの受け取り期間は2027年1月11日から2月28日までで、スタッフタイム内での受け取りです。",
        "type": "p"
      },
      {
        "text": "岡崎市内6店舗目。近隣店舗との相互利用も",
        "type": "h2"
      },
      {
        "text": "岡崎市内には、岡崎南店のほかに岡崎羽根店（車で約10分）、コムタウン岡崎店と岡崎店（車で約15分）、岡崎稲熊店と岡崎大樹寺店（車で約25分）があります。FIT-EASYでは、入会から31日が経過したあとは全国の店舗をどこでも利用できるため、通勤途中や出かけ先でも利用できます。店舗ごとに設備やアミューズメントサービスが異なるため、サウナや岩盤浴のある岡崎南店と、ほかの店舗を使い分ける楽しみ方もできます。グランドオープンの前から入会手続きをした人の場合、入会日はグランドオープン日となります。オープン日やキャンペーン内容は変更となる場合があるため、最新情報は店舗公式ページで確認してください。",
        "type": "p"
      },
      {
        "rows": [
          {
            "label": "所在地",
            "value": "〒444-0205 愛知県岡崎市牧御堂町油田1-1"
          },
          {
            "label": "開業日",
            "value": "2026年12月15日（火）（11月30日〜12月14日はプレオープン）"
          },
          {
            "label": "営業時間",
            "value": "24時間・年中無休（サウナ・岩盤浴は原則スタッフ駐在時間11:00〜20:00）"
          },
          {
            "label": "月会費",
            "value": "7,678円（税込）"
          },
          {
            "label": "駐車場",
            "value": "30台"
          },
          {
            "label": "運営",
            "value": "フィットイージー株式会社"
          }
        ],
        "title": "FIT-EASY 岡崎南店の基本情報（プレスリリース・店舗公式ページ）",
        "type": "factbox"
      }
    ],
    "category": "opening",
    "caution": "サウナは男性専用、岩盤浴は女性専用です。サウナと岩盤浴の利用は、原則スタッフ駐在時間（11:00〜20:00）のみです（店舗公式ページ）。オープン日やキャンペーン内容は変更となる場合があります（プレスリリース）。永久割の適用には入会手続きの完了と、入会から3カ月の在籍が必要です（店舗公式ページ）。",
    "facilityIds": [
      "manual-aichi-fit-easy-okazakiminami"
    ],
    "heroAlt": "12月15日にグランドオープンするFIT-EASY 岡崎南店のタイトルカード",
    "lead": "愛知県岡崎市に「FIT-EASY 岡崎南店」が2026年12月15日（火）にグランドオープンします。ととのいスペース付きの完全個室サウナ（男性専用）と、岡崎市で初めて導入される個室岩盤浴（女性専用）を備えた、アミューズメントフィットネスクラブです。月会費7,678円（税込）で24時間利用でき、12月14日までの入会で月会費が永久に550円割引になる「永久割」も用意されています。フィットイージー株式会社の発表と店舗公式ページをもとに、設備とキャンペーンを整理しました。",
    "points": [
      "2026年12月15日（火）にグランドオープン。11月30日（月）〜12月14日（月）はプレオープン期間",
      "ととのいスペース付きの完全個室サウナ（男性専用）と、岡崎市初導入の個室岩盤浴（女性専用）を完備",
      "月会費7,678円（税込）で24時間・年中無休。入会から31日経過後は全国のFIT-EASY店舗を相互利用できる",
      "12月14日までの入会で入会金3,300円・事務手数料2,200円・12月分（日割）と2027年1月分が無料、さらに月会費が永久に550円（税込）割引の「永久割」",
      "愛知県内103店舗目、岡崎市内6店舗目。全国325店舗（2026年11月24日現在）。駐車場30台"
    ],
    "prefecture": "愛知県",
    "publishedAt": "2026-11-25",
    "slug": "fit-easy-okazakiminami-opening-2026",
    "searchTitle": "FIT-EASY 岡崎南店のオープン｜2026年12月15日、月会費7,678円、個室サウナと個室岩盤浴",
    "sources": [
      {
        "label": "フィットイージー株式会社 プレスリリース「FIT-EASY 岡崎南店 12/15（火）グランドオープン決定」（PR TIMES、2026年11月25日確認）",
        "url": "https://prtimes.jp/main/html/rd/p/000001127.000099487.html"
      },
      {
        "label": "FIT-EASY 岡崎南店 店舗公式ページ（2026年11月25日確認）",
        "url": "https://lp.fiteasy.jp/lp-aichi-okazakiminami/"
      }
    ],
    "sourcesCheckedAt": "2026-11-25",
    "status": "published",
    "title": "岡崎市初の個室岩盤浴に、完全個室サウナ。FIT-EASY岡崎南店が12月15日オープン、月会費7,678円で24時間利用可",
    "updatedAt": "2026-11-25"
  },
  {
    "action": "公式サイトとプレスリリースで、開業日・料金・宿泊条件・アクセスを確認してください。",
    "body": [
      {
        "text": "株式会社バルニバービは、2026年12月1日、兵庫県南あわじ市に全14室のスモールラグジュアリーホテル「BE WANDERLUST HOTEL（ビーワンダラスト ホテル）」を開業します。場所は淡路島最南端、海と山を望む阿万の山頂で、敷地面積は8,724平米（約2,640坪）です。地形に沿う円環状の建築に、宿泊者専用の12席のレストラン「Restaurant UZU」、パノラマサウナ、プールなどを備えます。ホテルで過ごす時間を起点に、漁港や畑を訪ね、土地の植物や人々の暮らしに触れる体験も用意されています。",
        "type": "p"
      },
      {
        "text": "客室は全14室。海側7室・山側7室、各40平米",
        "type": "h2"
      },
      {
        "text": "客室は、水平線と夕陽を望む「Setouchi Ocean View」7室と、木々の静けさに包まれる「Mountain View」7室の計14室です。各室は40平米にテラス4平米を備え、全室にテレビを置かず、窓の向こうの景色をそのまま空間の一部にしています。山側の4室には、森を眺めながら24時間利用できるテラスバスを設置し、バスアメニティには「LE LABO HINOKI」を採用しました。基本料金は1室2名・朝食付90,000円〜（税込・サービス料別）で、18歳以上の宿泊者のみが利用できます。",
        "type": "p"
      },
      {
        "text": "ヒノキのパノラマサウナは約95度。水風呂は約13度",
        "type": "h2"
      },
      {
        "text": "ホテルに備えるのは、海と緑を見渡すヒノキ造りのパノラマサウナです。大きな窓の向こうには、山の緑と、その先に広がる海が広がります。フィンランド製MISAのストーブを備えた室内は約95度で、セルフロウリュには、ホテル周辺に自生する植物から抽出した蒸留水のアロマを使用します。熱したストーンに水を注げば、立ち上る蒸気とともに植物の香りが広がり、ヒノキの香りと重なります。十分に身体を温めたあとは、約13度の水風呂へ。さらに、海を望む外気浴スペースへと移れば、火照った身体を風がなで、視線の先には水平線が広がります。円環の中央にはプールを配し、日没後にはファイヤーピットに火が灯ります。",
        "type": "p"
      },
      {
        "caption": "BE WANDERLUST HOTELの概要（プレスリリース）",
        "head": [
          "項目",
          "内容"
        ],
        "rows": [
          [
            "開業日",
            "2026年12月1日（火）"
          ],
          [
            "所在地",
            "〒656-0545 兵庫県南あわじ市阿万西町 AMA SUNSET CLIFF"
          ],
          [
            "敷地面積",
            "8,724平米（約2,640坪）"
          ],
          [
            "客室数",
            "全14室（Setouchi Ocean View 7室・Mountain View 7室）"
          ],
          [
            "基本料金",
            "1室2名・朝食付90,000円〜（税込・サービス料別）"
          ],
          [
            "チェックイン",
            "15:00〜（最終20:00）"
          ],
          [
            "チェックアウト",
            "11:00"
          ]
        ],
        "type": "table"
      },
      {
        "text": "宿泊者専用のレストラン「UZU」。コース「一会」は25,000円",
        "type": "h2"
      },
      {
        "text": "夕刻には、宿泊者だけのために設けられた12席のカウンターレストラン「Restaurant UZU」へ。コースの名前は「一会」で、25,000円／名（税込・サービス料別）です。営業は17:00と19:45の2部制で、外来利用はできません。ペアリングは、ワイン12,000円、アルコール8,000円、ノンアルコール8,000円です。淡路島は、古くから朝廷に食材を献上した「御食国（みけつくに）」のひとつで、漁師や農家をはじめとする生産者との関係を大切にしながら、島の恵みをできる限り新鮮なまま料理へとつないでいます。翌朝の朝食は、ホテルから専用車で約2分の、阿万の海を望む崖の上に建つ「TRATTORIA amarancia」にて。淡路マスとアボカドトースト、サラダプレート、アメリカンブレックファーストの3種類からメインを選ぶスタイルです。",
        "type": "p"
      },
      {
        "text": "滞在の過ごし方。トレッキングやヨガ、アロマづくりも",
        "type": "h2"
      },
      {
        "text": "ホテルの周辺には約30分のトレッキングコースが整備され、海を見渡すベンチを目指して歩くほか、朝の澄んだ空気のなかで行うYOGAや、敷地内の草花を摘んでその日のうちに蒸留する、自分だけのアロマウォーターづくりも楽しめます。さらに足を延ばして、地元農家での収穫体験や、小さな漁港を訪ねる漁師飯体験へ行くこともできます。アクセスは、神戸淡路鳴門自動車道「西淡三原IC」から約25分で、TRATTORIA amarancia専用駐車場に駐車したあと、ホテル専用車で約2分です。神戸三宮からは高速バス「南あわじ福良線」で福良へ行き、福良バス停からタクシーで約25分です。ホテル近隣にはヘリポートもあり、利用について相談できます。",
        "type": "p"
      },
      {
        "rows": [
          {
            "label": "所在地",
            "value": "〒656-0545 兵庫県南あわじ市阿万西町 AMA SUNSET CLIFF"
          },
          {
            "label": "開業日",
            "value": "2026年12月1日（火）"
          },
          {
            "label": "客室",
            "value": "全14室（各40平米＋テラス4平米）"
          },
          {
            "label": "サウナ",
            "value": "ヒノキ造りのパノラマサウナ、約95度、セルフロウリュ（自生植物の蒸留水アロマ）"
          },
          {
            "label": "水風呂",
            "value": "約13度、海を望む外気浴スペース"
          },
          {
            "label": "基本料金",
            "value": "1室2名・朝食付90,000円〜（税込・サービス料別）"
          },
          {
            "label": "宿泊条件",
            "value": "18歳以上の宿泊者のみ"
          }
        ],
        "title": "BE WANDERLUST HOTELの基本情報（プレスリリース・公式サイト）",
        "type": "factbox"
      }
    ],
    "category": "opening",
    "caution": "18歳以上の宿泊者のみです。レストラン「Restaurant UZU」は宿泊者専用で、外来利用はできません。基本料金は1室2名・朝食付90,000円〜（税込・サービス料別）です。料金や内容は変更となる場合があります。",
    "facilityIds": [
      "manual-hyogo-be-wanderlust-hotel"
    ],
    "heroAlt": "12月1日に開業する淡路島のBE WANDERLUST HOTELのタイトルカード",
    "lead": "兵庫県南あわじ市、淡路島最南端の山頂に、全14室のスモールラグジュアリーホテル「BE WANDERLUST HOTEL」が2026年12月1日（火）に開業します。海と山を望むヒノキ造りのパノラマサウナは約95度で、セルフロウリュには周辺に自生する植物の蒸留水アロマを使います。水風呂は約13度で、海を望む外気浴スペースも備えます。運営する株式会社バルニバービの発表と公式サイトをもとに、サウナと宿泊の概要を整理しました。",
    "points": [
      "2026年12月1日（火）に開業。淡路島最南端、兵庫県南あわじ市阿万の山頂に位置する全14室のスモールラグジュアリーホテル",
      "ヒノキ造りのパノラマサウナは約95度。フィンランド製MISAのストーブで、セルフロウリュには周辺に自生する植物の蒸留水アロマを使う",
      "水風呂は約13度。海を望む外気浴スペースと、円環の中央にはプールとファイヤーピット",
      "基本料金は1室2名・朝食付90,000円〜（税込・サービス料別）。18歳以上の宿泊者のみ",
      "客室は全14室で、Setouchi Ocean View 7室・Mountain View 7室。各40平米＋テラス4平米で全室テレビなし。敷地面積は8,724平米（約2,640坪）"
    ],
    "prefecture": "兵庫県",
    "publishedAt": "2026-11-25",
    "slug": "be-wanderlust-hotel-awaji-opening-2026",
    "searchTitle": "BE WANDERLUST HOTEL（淡路島）のオープン｜2026年12月1日開業、1室2名朝食付90,000円〜",
    "sources": [
      {
        "label": "株式会社バルニバービ プレスリリース「BE WANDERLUST HOTEL 2026年12月1日（火）開業」（PR TIMES、2026年11月25日確認）",
        "url": "https://prtimes.jp/main/html/rd/p/000000461.000025087.html"
      },
      {
        "label": "BE WANDERLUST HOTEL 公式サイト（2026年11月25日確認）",
        "url": "https://hotel-wanderlust.jp"
      }
    ],
    "sourcesCheckedAt": "2026-11-25",
    "status": "published",
    "title": "全14室の山頂ホテルに、ヒノキのパノラマサウナ。淡路島最南端「BE WANDERLUST HOTEL」が12月1日開業、1室2名90,000円〜",
    "updatedAt": "2026-11-25"
  },
  {
    "action": "公式サイトのお知らせと12月イベント一覧で、開催時間とアウフグースの詳細、入館料を確認してください。",
    "body": [
      {
        "text": "saunahouseは、男女同スペックで、通常はそれぞれ別フロアを利用するサウナ施設です。12月25日（金）・26日（土）の「シェアサウナDAY」では、女性フロアが男女共有となり、水着着用で男女一緒にサウナの魅力を体感できます。当日はサウナ室内を含めて会話ができ、普段はひとりや男女フロアそれぞれで楽しんでいる人も、大切な人や仲間とともにサウナの楽しさをシェアしながら過ごせます。男性フロアは通常営業のため、男性1人や男性のみのグループは、男性フロアの利用となります。",
        "type": "p"
      },
      {
        "text": "25日は17:00〜23:00。18:30のアウフグースは参加費300円",
        "type": "h2"
      },
      {
        "text": "12月25日（金）は17:00〜23:00がシェアサウナ開催時間で、16:30までは女性専用で通常営業です。同日18:30にはアウフグースが開催され、参加費は300円（入館料別）です。参加方法は、入館時にリストバンドを受け取る形で、事前予約は受け付けておらず、当日の入館順となります。定員になり次第締め切りとなります。プログラムに参加する人は、開始時間の30分前までに入館手続きを済ませてください。なお、12月26日（土）の開催時間は、公式のお知らせページには明記されていないため、公式サイトで確認してください。",
        "type": "p"
      },
      {
        "text": "女性は入館料500円OFF。12月はフリータイムの特典も",
        "type": "h2"
      },
      {
        "text": "シェアサウナ開催中に入館した女性は、通常の入館料より500円OFFとなります。家族や友人、パートナーと一緒にサウナを楽しむ機会として案内されています。あわせて、12月は平日限定のフリータイムプランも実施されており、期間中は追加レンタルタオル1セット（バスタオル1枚・フェイスタオル1枚）、自販機ドリンク1本、途中外出1回の3つの特典が追加されます。フリータイムプランの開催期間は2026年12月1日（火）〜25日（金）で、平日のフリータイム利用時のみが対象です。2階レストラン「THE CEDAR TABLE」は、2026年11月1日から営業時間が11:30〜23:00（フードL.O.22:00、ドリンクL.O.22:30）に変更されています。",
        "type": "p"
      },
      {
        "caption": "シェアサウナDAYの開催概要（公式サイト）",
        "head": [
          "項目",
          "内容"
        ],
        "rows": [
          [
            "対象日",
            "2026年12月25日（金）・26日（土）"
          ],
          [
            "25日の開催時間",
            "17:00〜23:00（16:30までは女性専用で通常営業）"
          ],
          [
            "26日の開催時間",
            "公式サイトで確認してください"
          ],
          [
            "女性割引",
            "シェアサウナ開催中に入館した女性は通常の入館料より500円OFF"
          ],
          [
            "アウフグース",
            "12月25日（金）18:30、参加費300円（入館料別）、事前予約なし・当日入館順"
          ]
        ],
        "type": "table"
      },
      {
        "text": "25日20:30にもアウフグース。12月のイベント一覧も確認を",
        "type": "h2"
      },
      {
        "text": "シェアサウナDAYのほかにも、12月5日（土）17:30と12月25日（金）20:30には参加費300円のアウフグースが予定されています。12月6日（日）にはグループウィスキング（16:00、参加費2,000円、定員8名）とボタニカルロウリュ（20:00、参加費500円、定員25名）があり、12月27日（日）にはsteam treatment（18:45、参加費2,800円、定員8名）が予定されています。事前予約制のものがあるため、参加方法は公式サイトの12月イベント一覧で確認してください。",
        "type": "p"
      },
      {
        "text": "入館できない場合と、タトゥーの扱い",
        "type": "h2"
      },
      {
        "text": "イベント期間は、女性フロアが男女共有となり、水着着用が必須です。タトゥー・刺青については、指定のシール（10cm×14cm）を2枚まで貼って全体が隠れる場合に限り入館できます。15歳未満の方、泥酔された方、伝染・感染の恐れのある疾患をお持ちの方、暴力団・反社会的団体関係者と認められる方は入館できません。イベントの参加には、イベント参加券が必要で、入館時に受付で申し込みます。各回イベント開始15分前に受付を締め切り、定員になり次第、イベント参加券の販売を終了します。急遽予定が変更となる場合があるため、最新情報は公式サイトで確認してください。",
        "type": "p"
      },
      {
        "rows": [
          {
            "label": "所在地",
            "value": "神奈川県川崎市"
          },
          {
            "label": "イベント",
            "value": "シェアサウナDAY 2026年12月25日（金）・26日（土）"
          },
          {
            "label": "25日の開催時間",
            "value": "17:00〜23:00（16:30までは女性専用）"
          },
          {
            "label": "女性割引",
            "value": "開催中に入館した女性は入館料より500円OFF"
          },
          {
            "label": "アウフグース",
            "value": "12月25日（金）18:30、参加費300円（入館料別）"
          }
        ],
        "title": "saunahouseの基本情報（公式サイト）",
        "type": "factbox"
      }
    ],
    "category": "event",
    "caution": "12月26日（土）の開催時間は公式のお知らせページに明記されていないため、公式サイトで確認してください。15歳未満の方、泥酔された方、伝染・感染の恐れのある疾患をお持ちの方は入館できません。タトゥー・刺青は指定のシール（10cm×14cm）2枚までで全体が隠れる場合に限り入館できます。急遽予定が変更となる場合があります（公式サイト）。",
    "eventEndDate": "2026-12-26",
    "facilityIds": [
      "si-kanagawa-82473"
    ],
    "heroAlt": "12月25日・26日にシェアサウナDAYを開催する川崎・saunahouseのタイトルカード",
    "lead": "神奈川県川崎市のsaunahouseで、男女一緒に水着でサウナに入れる「シェアサウナDAY」が2026年12月25日（金）・26日（土）に開催されます。通常は男女別フロアのところ、女性フロアが男女共有となり、サウナ室内を含め会話もできます。25日は17:00〜23:00がシェアサウナ開催時間で、18:30のアウフグース（参加費300円）も用意されています。公式サイトのお知らせをもとに、開催内容と注意点を整理しました。",
    "points": [
      "「シェアサウナDAY」は2026年12月25日（金）・26日（土）に開催。通常は男女別フロアのところ、女性フロアが男女共有となり水着着用で男女一緒にサウナに入れる",
      "12月25日（金）は17:00〜23:00がシェアサウナ開催時間（16:30までは女性専用で通常営業）。サウナ室内を含め会話OK",
      "シェアサウナ開催中に入館した女性は通常の入館料より500円OFF",
      "12月25日（金）18:30にアウフグースを開催。参加費300円（入館料別）。事前予約なし・当日入館順で、定員になり次第締め切り"
    ],
    "prefecture": "神奈川県",
    "publishedAt": "2026-11-25",
    "slug": "saunahouse-share-sauna-day-2026",
    "searchTitle": "saunahouse（川崎）のシェアサウナDAY｜2026年12月25日・26日、女性は入館料500円OFF",
    "sources": [
      {
        "label": "saunahouse 公式サイト「〖12月25~26日〗男女利用OK！会話と体験を楽しむシェアサウナ開催」（2026年11月25日確認）",
        "url": "https://nus-saunahouse.com/news/p2612_sharesauna"
      },
      {
        "label": "saunahouse 公式サイト「〖12月/男性フロア〗イベント&キャンペーン開催のお知らせ」（2026年11月25日確認）",
        "url": "https://nus-saunahouse.com/news/p261120_men"
      }
    ],
    "sourcesCheckedAt": "2026-11-25",
    "status": "published",
    "title": "男女一緒に水着でサウナへ。川崎・saunahouseの「シェアサウナDAY」は12月25日・26日、女性は500円OFF",
    "updatedAt": "2026-11-25"
  },
{
  "action": "特設サイト（baki-yunoizumi.com）と店舗公式サイトで、開催期間・メニュー・グッズの最新情報を確認してからお出かけください。",
  "body": [
    {
      "text": "Netflixにて全話世界独占配信中、TOKYO MXほかにて放送中のTVアニメ『刃牙道』と、サウナの聖地と呼ばれる湯乃泉 草加健康センターが、2026年11月27日（金）から12月27日（日）までコラボイベントを開催します。企画・配信は株式会社リバーポンドです。施設内で注文できる限定メニュー10品と、ここでしか買えない限定グッズ9種が登場します。",
      "type": "p"
    },
    {
      "text": "期間と会場",
      "type": "h2"
    },
    {
      "text": "コラボイベントの開催期間は、2026年11月27日（金）から12月27日（日）までの31日間です。会場は湯乃泉 草加健康センター（埼玉県草加市北谷2-23-23、電話 048-941-2619）です。営業時間は店舗の公式サイトで確認するよう、発表元のリリースで案内されています。施設の公式サイトによれば、営業時間は10:00から翌朝8:00まで、入浴時間は10:00から25:30までです。",
      "type": "p"
    },
    {
      "text": "コラボメニュー10品",
      "type": "h2"
    },
    {
      "text": "施設内で注文できるコラボメニューは10品です。ステーキをはじめ、センター名物の餃子や百年醤油を使った一品、握撃をイメージした一品、肉塊とニンニクの一杯、蒸し鶏、二刀流をイメージした一品、盛り合わせ、ドリンク2種、パフェが並びます。価格は550円から1,980円まで（税込605円から2,178円まで）です。ステーキは1枚1,980円（税込2,178円）で、1枚増すごとに1,550円（税込1,705円）が加わり、最大5枚まで増量できます。5枚の場合は8,180円（税込8,998円）です。",
      "type": "p"
    },
    {
      "caption": "コラボメニュー10品と価格（プレスリリース）",
      "head": [
        "メニュー",
        "価格（税込）"
      ],
      "rows": [
        [
          "ステーキ（1枚）",
          "1,980円（2,178円）"
        ],
        [
          "餃子と百年醤油の一品",
          "620円（682円）"
        ],
        [
          "握撃をイメージした一品",
          "780円（858円）"
        ],
        [
          "肉塊とニンニクの一杯",
          "1,280円（1,408円）"
        ],
        [
          "蒸し鶏の一品",
          "680円（748円）"
        ],
        [
          "二刀流をイメージした一品",
          "620円（682円）"
        ],
        [
          "盛り合わせ",
          "620円（682円）"
        ],
        [
          "炭酸抜きをモチーフにしたドリンク",
          "550円（605円）"
        ],
        [
          "紹興酒のハイボール",
          "680円（748円）"
        ],
        [
          "杏仁豆腐のパフェ",
          "620円（682円）"
        ]
      ],
      "type": "table"
    },
    {
      "text": "コラボグッズ9種",
      "type": "h2"
    },
    {
      "text": "オリジナルグッズは9種です。サウナハットやアクリルジオラマスタンドなどが並び、価格は350円から13,200円まで（税込）です。サウナハットは6,820円（税込）で、2026年12月中旬ごろの販売開始を予定しています。グッズは草加健康センターでの販売のみで、オンラインショップでの販売はありません。数量限定で、予定数に達し次第販売終了となります。",
      "type": "p"
    },
    {
      "text": "ラッコ食堂のフォトスポット",
      "type": "h2"
    },
    {
      "text": "コラボイベントの開催を記念して、湯乃泉の公式キャラクター「湯乃泉のラッコちゃん」が、TVアニメ『刃牙道』の世界に合わせて「宮本武蔵ラッコ」として登場します。施設内のラッコ食堂には、サウナに入る刃牙と勇次郎のフォトスポットが登場し、二人と一緒に記念撮影を楽しめます。コラボビジュアルも施設内で展開されます。",
      "type": "p"
    },
    {
      "text": "行く前に確かめること",
      "type": "h2"
    },
    {
      "text": "営業時間は店舗の公式サイトで確認してください。グッズは数量限定でオンライン販売がないため、目当ての品がある人は早めの来店が確実です。サウナハットの発売は12月中旬ごろで、イベント開始時点ではまだ買えません。コラボの内容は特設サイト（baki-yunoizumi.com）でも確認できます。",
      "type": "p"
    },
    {
      "rows": [
        {
          "label": "開催期間",
          "value": "2026年11月27日（金）〜12月27日（日）"
        },
        {
          "label": "会場",
          "value": "湯乃泉 草加健康センター"
        },
        {
          "label": "住所",
          "value": "〒340-0046 埼玉県草加市北谷2-23-23"
        },
        {
          "label": "電話",
          "value": "048-941-2619"
        },
        {
          "label": "コラボメニュー",
          "value": "10品、550円〜1,980円（税込605円〜2,178円）"
        },
        {
          "label": "コラボグッズ",
          "value": "9種、350円〜13,200円（税込）。オンライン販売なし・数量限定"
        },
        {
          "label": "企画・配信",
          "value": "株式会社リバーポンド"
        }
      ],
      "title": "「刃牙道」×湯乃泉 草加健康センター コラボイベントの基本情報（プレスリリース・施設公式サイト）",
      "type": "factbox"
    }
  ],
  "category": "event",
  "caution": "コラボメニュー・グッズは草加健康センターでの販売です。グッズは数量限定で、予定数に達し次第販売終了となります（プレスリリース）。サウナハットは2026年12月中旬ごろの販売開始予定です（同）。営業時間は店舗の公式サイトでご確認ください（同）。",
  "eventEndDate": "2026-12-27",
  "facilityIds": [
    "si-saitama-1523"
  ],
  "heroAlt": "「刃牙道」×湯乃泉 草加健康センターのコラボイベントのタイトルカード",
  "lead": "TVアニメ『刃牙道』と、サウナの聖地と呼ばれる湯乃泉 草加健康センターのコラボイベントが、2026年11月27日（金）から12月27日（日）まで開催されます。コラボメニュー10品とコラボグッズ9種が登場し、公式キャラクター「湯乃泉のラッコちゃん」が「宮本武蔵ラッコ」になって登場します。ラッコ食堂には刃牙と勇次郎のフォトスポットも。開催期間・メニュー・グッズを、主催者の発表をもとに整理しました。",
  "points": [
    "2026年11月27日（金）〜12月27日（日）の31日間。会場は湯乃泉 草加健康センター（埼玉県草加市北谷2-23-23）",
    "コラボメニュー10品。550円〜1,980円（税込605円〜2,178円）。ステーキは1枚1,980円で、1枚増すごとに+1,550円、最大5枚で8,998円（税込）",
    "コラボグッズ9種。350円〜13,200円（税込）。サウナハット6,820円（税込）は12月中旬ごろ発売。オンライン販売なし・数量限定",
    "公式キャラクター「湯乃泉のラッコちゃん」が「宮本武蔵ラッコ」として登場。ラッコ食堂に刃牙と勇次郎のフォトスポット",
    "営業時間は店舗公式サイトで確認を。コラボメニュー・グッズは草加健康センターでの販売"
  ],
  "prefecture": "埼玉県",
  "publishedAt": "2026-11-26",
  "slug": "yunoizumi-souka-bakido-collab-2026",
  "searchTitle": "湯乃泉 草加健康センターの刃牙道コラボ｜2026年11月27日〜12月27日、メニュー10品・グッズ9種",
  "sources": [
    {
      "label": "株式会社リバーポンド プレスリリース「『刃牙道』×『湯乃泉 草加健康センター』コラボイベント11月27日より開催」（PR TIMES、2026年11月20日発表、2026年11月26日確認）",
      "url": "https://prtimes.jp/main/html/rd/p/000000014.000117588.html"
    },
    {
      "label": "湯乃泉 草加健康センター 公式サイト（2026年11月26日確認）",
      "url": "https://yunoizumi.com/souka/"
    },
    {
      "label": "「刃牙道」×湯乃泉 草加健康センター コラボ特設サイト（2026年11月26日確認）",
      "url": "https://baki-yunoizumi.com/"
    }
  ],
  "sourcesCheckedAt": "2026-11-26",
  "status": "published",
  "title": "「刃牙道」×湯乃泉 草加健康センター、11月27日からコラボ開催！メニュー10品・グッズ9種が登場",
  "updatedAt": "2026-11-26"
},
{
  "action": "オープン日の詳細は浅間湯の公式SNS（X @sengenyu_ekoda、Instagram @sengenyu.ekoda）で確認してください。クラウドファンディングの内容はCAMPFIREのプロジェクトページで確認できます。",
  "body": [
    {
      "text": "1927年（昭和2年）に開業した江古田の銭湯「浅間湯」が、2026年12月上旬にリニューアルオープンします。3代目の高齢化と設備の老朽化で廃業も検討されましたが、東京都の公衆浴場承継マッチング事業を通じて、合同会社OFURO WORKSが事業を承継しました。外観・ロビー・脱衣所・サウナを改装し、サウナにはメトス製の電気ヒーターを新設してセルフロウリュに対応します。",
      "type": "p"
    },
    {
      "text": "約100年の歴史と承継の仕組み",
      "type": "h2"
    },
    {
      "text": "浅間湯は1927年（昭和2年）に東京都練馬区で開業し、約100年にわたり地域に親しまれてきた銭湯です。前経営者は3代目で、長年にわたりご家族で営業を続けてきましたが、経営を担うご家族の高齢化や設備の老朽化により、今後の営業継続が難しい状況にありました。そこで、東京都と東京都公衆浴場業生活衛生同業組合が連携して進める「東京都公衆浴場承継マッチング事業」を通じて、浅間湯と合同会社OFURO WORKSの代表社員・宮井康太郎がマッチングし、歴史ある銭湯を廃業させることなく次世代へ引き継ぐことになりました。OFURO WORKSは2026年8月に設立された会社で、宮井氏は2021年に東京都公衆浴場業生活衛生同業組合主催の「銭湯の担い手養成講座」を受講・修了しています。",
      "type": "p"
    },
    {
      "text": "リニューアルの中身",
      "type": "h2"
    },
    {
      "text": "今回の改装では、外観・ロビー・脱衣所・サウナを中心に設備と空間を刷新します。外観は街並みに調和する落ち着いたデザインへ、ロビーや脱衣所は木の温もりを感じられる、ゆったりとくつろげる空間へと生まれ変わります。一方で、昔ながらの面影が残る浴室をはじめ、「家族愛」をテーマに描かれた色鮮やかなオリジナルのタイル絵、そして店先で長年お客様を迎え続けてきた信楽焼のたぬきなど、浅間湯ならではの象徴は大切に残します。新しくするものと、変わらず守り続けるもの。その両方を大切にしながら、次の100年へつないでいく、というのが今回のリニューアルの考え方です。",
      "type": "p"
    },
    {
      "text": "サウナはメトス製ヒーター＋セルフロウリュ",
      "type": "h2"
    },
    {
      "text": "サウナにはメトス製の電気サウナヒーターを新たに導入し、セルフロウリュにも対応します。これまでの常連はもちろん、江古田に通う学生や若い世代、サウナ愛好家にも足を運んでもらえる、より魅力的な銭湯を目指す、と発表元のリリースは説明しています。施設・設備は、ジェット、バイブラ、水風呂、立ちシャワー、サウナです。銭湯のサウナがセルフロウリュに対応するのは、江古田の街の銭湯としては新しい試みです。",
      "type": "p"
    },
    {
      "caption": "浅間湯の施設概要（プレスリリース）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "所在地",
          "東京都練馬区栄町38-3"
        ],
        [
          "アクセス",
          "西武池袋線「江古田」駅徒歩2分、西武有楽町線「新桜台」駅徒歩6分、東京メトロ有楽町線・副都心線「小竹向原」駅徒歩13分"
        ],
        [
          "リニューアルオープン日",
          "2026年12月上旬予定"
        ],
        [
          "営業時間",
          "15:00〜23:00"
        ],
        [
          "定休日",
          "毎週月曜日（以前の金曜日から変更）"
        ],
        [
          "施設・設備",
          "ジェット、バイブラ、水風呂、立ちシャワー、サウナ"
        ]
      ],
      "type": "table"
    },
    {
      "text": "日芸との産学連携とクラウドファンディング",
      "type": "h2"
    },
    {
      "text": "浅間湯は、近隣の日本大学芸術学部との産学連携として、同学部デザイン学科の学生にリニューアル後のロゴやオリジナルキャラクターを制作してもらっています。キャラクターのモチーフは、長年浅間湯の店先でお客様を迎えてきた信楽焼のたぬきで、たぬきの「変身」と、銭湯でさっぱりして生まれ変わったような気分になる感覚を重ね、変身の瞬間に現れる「ドロン」の煙をモチーフにしたロゴになっています。また、2026年11月1日から30日まで、クラウドファンディングプラットフォーム「CAMPFIRE」にて、リニューアルに向けた支援募集を実施しています。目標金額は100万円で、All-in方式です。リターンには、入浴券とオリジナルタオル・限定ステッカーのセット、サウナ利用付き入浴券と半袖・長袖Tシャツのセット、サウナ利用付き入浴回数券10回分、プレオープン先行体験（入浴と浴場見学ツアー）、サウナのファーストロウリュ、学生への入浴券プレゼント枠、名前を刻む木札などがあります。",
      "type": "p"
    },
    {
      "text": "行く前に（営業時間・アクセス）",
      "type": "h2"
    },
    {
      "text": "リニューアル後の営業時間は15:00から23:00まで、定休日は毎週月曜日です。定休日は以前の金曜日から変更になります。アクセスは西武池袋線「江古田」駅から徒歩2分で、学生の街・江古田の中心にあります。オープン日は2026年12月上旬予定で、詳細な日は改めて発表されます。浅間湯の公式サイトは確認できず、最新情報は公式SNS（X @sengenyu_ekoda、Instagram @sengenyu.ekoda）で発信されています。都内の銭湯は2015年末の628軒から2025年末の417軒へと、10年間で211軒、約34％減少しています。約100年の銭湯が次の世代へ引き継がれる今回の事例は、後継者不足に悩む銭湯と、新たに銭湯経営を志す人材をつなぐ取り組みの一例として、発表元のリリースで紹介されています。",
      "type": "p"
    },
    {
      "rows": [
        {
          "label": "所在地",
          "value": "東京都練馬区栄町38-3"
        },
        {
          "label": "リニューアルオープン",
          "value": "2026年12月上旬予定（詳細な日は改めて発表）"
        },
        {
          "label": "営業時間",
          "value": "15:00〜23:00"
        },
        {
          "label": "定休日",
          "value": "毎週月曜日（以前の金曜日から変更）"
        },
        {
          "label": "事業承継",
          "value": "東京都公衆浴場承継マッチング事業を通じて合同会社OFURO WORKSへ"
        },
        {
          "label": "クラウドファンディング",
          "value": "CAMPFIRE、2026年11月1日〜30日、目標100万円"
        }
      ],
      "title": "江古田・浅間湯の基本情報（プレスリリース・CAMPFIRE）",
      "type": "factbox"
    }
  ],
  "category": "renewal",
  "caution": "リニューアルオープン日は2026年12月上旬予定で、詳細な日は改めて発表されます（プレスリリース）。リニューアルに向けて一時休業中です（同）。営業時間・定休日はリニューアル後のものです（同）。クラウドファンディングの募集期間は2026年11月30日までです（CAMPFIRE）。",
  "facilityIds": [
    "manual-tokyo-sengenyu-ekoda"
  ],
  "heroAlt": "12月上旬にリニューアルオープンする江古田・浅間湯のタイトルカード",
  "lead": "1927年（昭和2年）に開業した江古田の銭湯「浅間湯」が、2026年12月上旬にリニューアルオープンします。3代目の高齢化と設備の老朽化で廃業も検討されましたが、東京都の公衆浴場承継マッチング事業を通じて合同会社OFURO WORKSが事業を承継。サウナにはメトス製の電気ヒーターを新設し、セルフロウリュに対応します。歴史と改装の中身、クラウドファンディングの動きを、主催者の発表をもとに整理しました。",
  "points": [
    "1927年（昭和2年）開業、約100年。3代目の高齢化と設備老朽化で廃業も検討されていた",
    "2026年12月上旬にリニューアルオープン（詳細な日は改めて発表）。外観・ロビー・脱衣所・サウナを改装",
    "サウナにメトス製の電気ヒーターを新設し、セルフロウリュに対応。設備はジェット・バイブラ・水風呂・立ちシャワー・サウナ",
    "クラウドファンディングはCAMPFIREで2026年11月1日〜30日、目標100万円。リターンは入浴券・オリジナルタオル・Tシャツ・先行体験など",
    "東京都内の銭湯は2015年末628軒→2025年末417軒。10年で211軒、約34％減少（東京都の公表資料をもとにした発表元の数字）"
  ],
  "prefecture": "東京都",
  "publishedAt": "2026-11-26",
  "slug": "sengenyu-ekoda-renewal-2026",
  "searchTitle": "浅間湯（江古田）の事業承継とリニューアル予告｜2026年12月上旬、クラウドファンディング目標100万円",
  "sources": [
    {
      "label": "合同会社OFURO WORKS プレスリリース「約100年続く江古田の銭湯「浅間湯」を事業承継。2026年12月にリニューアルオープン」（PR TIMES、2026年10月22日発表、2026年11月26日確認）",
      "url": "https://prtimes.jp/main/html/rd/p/000000001.000193047.html"
    },
    {
      "label": "CAMPFIRE プロジェクトページ「江古田で100年続く銭湯を次世代へ。浅間湯を“また入りたくなる銭湯”にしたい」（2026年11月26日確認）",
      "url": "https://camp-fire.jp/projects/985962"
    }
  ],
  "sourcesCheckedAt": "2026-11-26",
  "status": "published",
  "title": "約100年の銭湯が12月上旬に生まれ変わる！江古田・浅間湯が事業承継でリニューアルオープン",
  "updatedAt": "2026-11-26"
},
{
  "action": "開業日・料金・予約方法の発表は、公式サイト（saden.jp）で確認してください。",
  "body": [
    {
      "text": "富士急行線の下吉田駅に、引退した鉄道車両を活用した日本初の常設サウナ施設「サ電（SADEN）」が、2026年12月中旬に開業します。車両は1000系1001号編成で、普通列車サウナ、寝台列車サウナ、水風呂列車の3つの車両空間を、列車を旅するように巡るサウナ体験です。富士急行の創立100周年事業の一環で、運営は富士急グループのピカが担います。",
      "type": "p"
    },
    {
      "text": "日本初のサウナ電車とは",
      "type": "h2"
    },
    {
      "text": "営業運行を終えた電車車両をサウナ施設として活用する試みは、日本初だ、と富士急行は発表しています（同社調べ）。富士急行創立100周年事業の一環として、長年親しまれてきた鉄道車両を富士山麓ならではの新たなエンターテインメント体験へと再生する、というのがこの施設の位置づけです。企画・プロデュースは富士急行と、日本最大級のサウナ検索サイト「サウナイキタイ」のコラボレーションによるもので、サウナイキタイのプロデュース協力のもと、施設づくりが進められています。",
      "type": "p"
    },
    {
      "text": "普通列車サウナ",
      "type": "h2"
    },
    {
      "text": "メインのサウナ室「普通列車サウナ」は、向かい合うベンチシートや吊り革など、普段乗っている電車のようなレイアウトを採用しています。ベンチに座って過ごすのはもちろん、吊り革につかまりながら立ちサウナを楽しむこともできます。熱源には薪ストーブを採用し、窓際には実際のホームや行き交う電車を眺められるカウンター席を設けています。座面は低めで比較的穏やかな温度帯を目指しているため、サウナに普段あまり入らない方でも過ごしやすい設計です。電車をモチーフにした演出を取り入れたオートロウリュや、運転席からギミックを操作できる仕掛けも導入予定です。",
      "type": "p"
    },
    {
      "text": "寝台列車サウナと水風呂列車",
      "type": "h2"
    },
    {
      "text": "「寝台列車サウナ」は、寝台列車をモチーフにした二段ベッドのサウナ室で、横になって楽しむ「寝サウナ」ができます。天井に近い上段はしっかり熱さを感じたい方に、下段は穏やかな温度でじっくり温まりたい方に、と上段と下段で異なる熱の感じ方を楽しめる設計です。電気ヒーターによるセルフロウリュも楽しめる予定です。「水風呂列車」は2つのサウナ室の間に設置され、車内には深さ70cmの水風呂があります。車両のすぐそばには、踏切をモチーフにしたガッシングシャワーも設置予定です。冷え込んだ冬場には、水風呂をスキップしてシャワーで体を冷やし、そのまま外気浴でクールダウンするのもおすすめだ、と発表元のリリースは紹介しています。",
      "type": "p"
    },
    {
      "caption": "サ電の3つの車両空間（公式サイト・プレスリリース）",
      "head": [
        "車両",
        "特徴",
        "熱源・設備"
      ],
      "rows": [
        [
          "普通列車サウナ",
          "向かい合うベンチシート、吊り革につかまる立ちサウナ、窓際カウンター席",
          "薪ストーブ、電車モチーフのオートロウリュ、運転席からのギミック（導入予定）"
        ],
        [
          "寝台列車サウナ",
          "二段ベッドで寝サウナ。上段はしっかり熱く、下段は穏やか",
          "電気ヒーターによるセルフロウリュ（導入予定）"
        ],
        [
          "水風呂列車",
          "2つのサウナ室をつなぐ。車内でサウナと水風呂を行き来できる",
          "深さ70cmの水風呂、踏切モチーフのガッシングシャワー（設置予定）"
        ]
      ],
      "type": "table"
    },
    {
      "text": "外気浴と富士山",
      "type": "h2"
    },
    {
      "text": "サ電は、水着着用で男女一緒に楽しめるサウナ施設です。ホームに停まる車両の中にサウナと水風呂があり、受付や外気浴スペースも備えています。富士急グループが推進する「富士急サウナリゾート」は、「ととのいの最高峰へ」をコンセプトに、富士山を望むロケーション、富士山の天然水、富士山麓の風を感じる外気浴など、富士山の恵みを全身で感じながら極上のととのい体験を提供することを目指しています。現在は富士山エリアの「ホテルマウント富士」「ふじやま温泉」「PICA Fujiyama」の3施設に加え、相模湖エリアの「うるり」、静岡エリアの「熱海シーサイドスパ＆リゾート」「THE GLAMPING 箱根十国峠」の計6施設を展開しており、今回の「サ電」が7施設目となります。",
      "type": "p"
    },
    {
      "text": "開業日・料金・予約は発表待ち",
      "type": "h2"
    },
    {
      "text": "開業は2026年12月中旬で、詳細な日程は改めて発表されます。開業日や営業時間、料金、予約方法などの営業情報は、2026年10月23日の発表時点で「11月下旬頃に改めてお知らせする予定」とされていました。2026年11月26日時点で公式サイトに料金・営業時間の掲載はなく、未公表のままです。発表が出しだい、公式サイトで確認するのが確実です。なお、サ電の車両運行は予定しておらず、車両は下吉田駅に停まったまま施設として使われます。",
      "type": "p"
    },
    {
      "rows": [
        {
          "label": "名称",
          "value": "サ電（SADEN）"
        },
        {
          "label": "開業",
          "value": "2026年12月中旬（詳細の日程は改めて発表）"
        },
        {
          "label": "所在地",
          "value": "富士急行線 下吉田駅"
        },
        {
          "label": "住所",
          "value": "山梨県富士吉田市新町二丁目8-12"
        },
        {
          "label": "アクセス",
          "value": "電車：JR中央本線大月駅で富士急行線に乗換、下吉田駅下車徒歩0分。車：中央自動車道・西桂スマートICから約10分、河口湖ICから約15分"
        },
        {
          "label": "車両",
          "value": "富士山麓電気鉄道 1000系1001号編成（京王電鉄から譲受、1994年から富士急行線で運行、2024年12月15日に定期運用終了）"
        },
        {
          "label": "運営",
          "value": "株式会社ピカ（富士急グループ）"
        }
      ],
      "title": "サ電（SADEN）の基本情報（公式サイト・プレスリリース）",
      "type": "factbox"
    }
  ],
  "category": "opening",
  "caution": "完成イメージの画像はイメージです（公式サイト）。料金・営業時間・予約方法は2026年11月26日時点で未公表です（公式サイト・プレスリリース）。サ電の車両運行は予定していません（公式サイト）。",
  "facilityIds": [
    "manual-yamanashi-saden"
  ],
  "heroAlt": "12月中旬に開業する富士吉田のサウナ電車「サ電」のタイトルカード",
  "lead": "富士急行線の下吉田駅に、引退した鉄道車両を活用した日本初の常設サウナ施設「サ電（SADEN）」が、2026年12月中旬に開業します。車両は1000系1001号編成。普通列車サウナ、寝台列車サウナ、水風呂列車の3つの車両空間を、列車を旅するように巡ります。料金・営業時間・予約方法は11月下旬に発表予定で、現時点では未公表です。公式サイトと富士急行の発表をもとに整理しました。",
  "points": [
    "2026年12月中旬に開業（詳細な日程は改めて発表）。場所は富士急行線 下吉田駅、住所は山梨県富士吉田市新町二丁目8-12",
    "車両は1000系1001号編成。京王電鉄から譲り受け、1994年から富士急行線で運行し、2024年12月15日に定期運用を終了",
    "普通列車サウナは薪ストーブ、吊り革につかまる立ちサウナ、窓際カウンター席。電車モチーフのオートロウリュや運転席からのギミックも導入予定",
    "寝台列車サウナは二段ベッドで寝サウナ。上段と下段で熱さが異なり、電気ヒーターでセルフロウリュ。水風呂列車は深さ70cmの水風呂と踏切モチーフのガッシングシャワー",
    "水着着用で男女一緒に利用可。富士山を望む外気浴スペース。運営は富士急グループのピカ。富士急サウナリゾートの7施設目"
  ],
  "prefecture": "山梨県",
  "publishedAt": "2026-11-26",
  "slug": "saden-fujiyoshida-opening-2026",
  "searchTitle": "サ電（SADEN）のオープン（富士吉田・下吉田駅）｜2026年12月中旬、日本初のサウナ電車",
  "sources": [
    {
      "label": "サ電 SADEN 公式サイト（2026年11月26日確認）",
      "url": "https://saden.jp/"
    },
    {
      "label": "富士急行株式会社 プレスリリース「実際に運行していた電車を活用したサウナ施設サウナ電車「サ電（SADEN）」情報解禁第2弾」（PR TIMES、2026年10月23日発表、2026年11月26日確認）",
      "url": "https://prtimes.jp/main/html/rd/p/000002099.000001110.html"
    }
  ],
  "sourcesCheckedAt": "2026-11-26",
  "status": "published",
  "title": "引退した電車がサウナに変身！富士吉田「サ電」12月中旬開業、日本初のサウナ電車",
  "updatedAt": "2026-11-26"
},
  {
    "action": "12月1日・10日のどちらかに行く日を決め、昼のハーバルアウフグース（13:00・16:00）か夜の通常アウフグース（20:00）か、参加したい回を先に選んでください。参加費は無料ですが、別途施設の入館料が必要です。",
    "body": [
      {
        "text": "千葉県香取市の農園リゾートTHE FARM内にある温浴施設「おふろcafé かりんの湯」で、農園のハーブとサウナを楽しむ「Mellow Sauna Day」が2026年12月1日（火）と10日（木）に開催されます。運営する株式会社ザファームが11月26日に発表しました。昼は男女共用サウナを約70℃に抑え、農園のハーブを使ったハーバルアウフグースを13時と16時に実施。夕方以降は通常の約85℃に戻し、20時には通常のアウフグースも行います。参加費は無料で、別途施設の入館料が必要です。",
        "type": "p"
      },
      {
        "text": "昼と夜で温度が変わる一日",
        "type": "h2"
      },
      {
        "text": "この日の男女共用サウナは、7時から17時まで通常より温度を抑えた約70℃に設定されます。熱いサウナが苦手な人や初心者でも、ハーブの香りをゆったり楽しめる時間帯です。16時のハーバルアウフグースが終わると、サウナは通常の約85℃に戻ります。17時から24時まではいつもの熱さで、20時には通常のアウフグースも実施されます。昼はやさしい熱で香りを楽しみ、夜はしっかり汗をかく。同じ施設で一日のうちに二つの楽しみ方ができる、というのがこの企画の位置づけです。温度の切り替えは16時の回を境に行われるため、昼の回と夜の回ではサウナ室の熱さがはっきり違います。",
        "type": "p"
      },
      {
        "text": "ハーバルアウフグースとは",
        "type": "h2"
      },
      {
        "text": "ハーバルアウフグースは、農園のハーブを蒸気とともにサウナ室へ広げるプログラムです。季節やその日の状態に合わせてスタッフがハーブを選び、蒸気とともにサウナ室いっぱいへ香りを広げます。アロマオイルとはまた異なる、農園で育ったハーブならではの自然な香りが特徴で、目を閉じて深呼吸すると植物そのもののみずみずしい香りが広がる、と発表では紹介されています。開催時刻は、これまでの16時・20時から13時・16時に変更されました。より早い時間にも参加したいという声を受けた変更で、日中のサウナをゆっくり楽しみたい人にも参加しやすくなっています。",
        "type": "p"
      },
      {
        "text": "農園のハーブをその場で楽しむ仕組み",
        "type": "h2"
      },
      {
        "text": "おふろcafé かりんの湯は、農園リゾートTHE FARMの園内にあります。園内のハーブ畑で収穫したハーブを、そのままサウナ体験に取り入れることができるのが、この施設ならではの強みです。ハーブを育てた場所のすぐそばで、その香りを蒸気とともに楽しむ。農園リゾートならではのひとときだ、と発表では位置づけています。施設にはセルフロウリュ式のバレルサウナがあり、アウフグースイベントも人気です。天然温泉と食事も楽しめる複合施設で、館内には1万冊の漫画・雑誌やハンモックもあり、家族連れや友人同士で一日中ゆったり過ごせる空間になっています。",
        "type": "p"
      },
      {
        "caption": "「Mellow Sauna Day」12月1日・10日の流れ（株式会社ザファームのプレスリリース）",
        "head": [
          "時間帯",
          "内容",
          "サウナ室の温度"
        ],
        "rows": [
          [
            "7:00〜17:00",
            "男女共用サウナを低温設定で開放",
            "約70℃"
          ],
          [
            "13:00・16:00",
            "農園のハーブを使ったハーバルアウフグース",
            "約70℃"
          ],
          [
            "17:00〜24:00",
            "通常の温度に戻して営業",
            "約85℃"
          ],
          [
            "20:00",
            "通常のアウフグースイベント",
            "約85℃"
          ]
        ],
        "type": "table"
      },
      {
        "text": "参加方法と注意点",
        "type": "h2"
      },
      {
        "text": "参加費は無料ですが、別途施設の入館料が必要です。イベント内容や開催時間は変更となる場合があります。発表では、体調に合わせて無理のない範囲で利用することと、サウナ・入浴前後には十分な水分補給をするよう呼びかけています。12月1日と10日の2日間だけの開催で、ハーバルアウフグースは1日2回だけです。昼の回に参加するなら13時か16時、夜の熱いサウナとアウフグースを楽しむなら20時に合わせるのが目安です。詳細は施設の公式サイトで確認してください。",
        "type": "p"
      },
      {
        "rows": [
          {
            "label": "名称",
            "value": "「Mellow Sauna Day」"
          },
          {
            "label": "開催日",
            "value": "2026年12月1日（火）・10日（木）"
          },
          {
            "label": "会場",
            "value": "おふろcafé かりんの湯"
          },
          {
            "label": "所在地",
            "value": "千葉県香取市西田部1-1（農園リゾートTHE FARM内）"
          },
          {
            "label": "参加費",
            "value": "無料（別途、施設入館料が必要）"
          },
          {
            "label": "運営",
            "value": "株式会社ザファーム"
          }
        ],
        "title": "「Mellow Sauna Day」の基本情報（プレスリリース・公式サイト）",
        "type": "factbox"
      }
    ],
    "category": "event",
    "caution": "イベント内容・開催時間は変更となる場合があります（プレスリリース）。体調に合わせて無理のない範囲で利用し、サウナ・入浴前後には十分な水分補給をしてください（プレスリリース）。",
    "facilityIds": [
      "st-chiba-1781"
    ],
    "heroAlt": "12月1日・10日に開催されるおふろcafé かりんの湯「Mellow Sauna Day」のタイトルカード",
    "lead": "千葉県香取市の「おふろcafé かりんの湯」で、農園のハーブとサウナを楽しむ「Mellow Sauna Day」が2026年12月1日（火）と10日（木）に開催されます。昼は男女共用サウナを約70℃に抑えてハーバルアウフグースを13時と16時に実施。夕方以降は通常の約85℃に戻し、20時には通常のアウフグースも行います。参加費は無料で、別途入館料が必要です。運営会社の発表をもとに整理しました。",
    "points": [
      "2026年12月1日（火）・10日（木）に開催。会場は千葉県香取市西田部1-1の「おふろcafé かりんの湯」（農園リゾートTHE FARM内）",
      "7:00〜17:00は男女共用サウナを約70℃に設定。13:00と16:00に農園のハーブを使ったハーバルアウフグースを実施",
      "16時のハーバルアウフグース終了後、サウナは通常の約85℃に戻る。17:00〜24:00は通常の熱さで営業",
      "20:00には通常のアウフグースイベントも実施。昼は香りを楽しみ、夜はしっかり汗をかく一日になる",
      "参加費は無料。別途、施設の入館料が必要。ハーバルアウフグースの開催時刻は、従来の16時・20時から13時・16時に変更された"
    ],
    "prefecture": "千葉県",
    "publishedAt": "2026-11-27",
    "slug": "ofurocafe-karin-mellow-sauna-day-2026",
    "searchTitle": "おふろcafé かりんの湯のMellow Sauna Day｜2026年12月1日・10日、参加無料で入館料は別",
    "sources": [
      {
        "label": "株式会社ザファーム プレスリリース「昼は農園のハーブ、夜はしっかり熱いサウナを。千葉・香取「おふろcafé かりんの湯」にて「Mellow Sauna Day」開催」（PR TIMES、2026年11月26日発表、2026年11月27日確認）",
        "url": "https://prtimes.jp/main/html/rd/p/000000329.000020935.html"
      },
      {
        "label": "おふろcafé かりんの湯 公式サイト（2026年11月27日確認）",
        "url": "https://www.thefarm.jp/karinnoyu/"
      }
    ],
    "sourcesCheckedAt": "2026-11-27",
    "status": "published",
    "title": "昼は70℃のハーブ蒸気、夜は85℃の本気サウナ。おふろcafé かりんの湯「Mellow Sauna Day」は12月1日・10日",
    "updatedAt": "2026-11-27"
  },
  {
    "action": "大みそか・元日に小浜島へ行く予定がある人は、12月31日の「月桃×ウィスキング」（7:30〜18:00）と「月桃の生葉湯」（15:00〜23:00）、元日からの温冷交代浴（7:30〜18:00）の時間を先に確認してください。「整いサウンドバス」（1月1日〜2月28日）は1名8,500円の有料プログラムです。",
    "body": [
      {
        "text": "沖縄県・小浜島のアイランドビーチリゾート「はいむるぶし」で、2026〜2027年の年末年始プログラムが発表されました。運営する株式会社はいむるぶしが11月18日に発表しました。目玉は、大みそか限定の「月桃×ウィスキング」と露天風呂の「月桃の生葉湯」、元日から始まる海を望む温冷交代浴、そして1月1日から2月28日まで続く「整いサウンドバス」です。12月から1月の小浜島は平均気温18〜22度と温暖で、南の島で心身を調律する年末年始になる、と発表では紹介されています。",
        "type": "p"
      },
      {
        "text": "12月31日「月桃×ウィスキング」と生葉湯",
        "type": "h2"
      },
      {
        "text": "大みそかの主役は、沖縄で古くから厄除け・魔除けの神聖なハーブとして親しまれてきた月桃です。海を望むプールサイドに設けられたサウナ施設「SAUNA BLOCK」では、年末限定で小浜島に自生する月桃の葉を使った特別なウィスキング体験が用意されます。サウナ室のなかで束ねた植物の効能を体にゆきわたらせて心身を整えるウィスキングは、12月31日の7時30分から18時まで、料金は無料です。同じ日の15時から23時までは、石西礁湖の海と西表島を望む露天風呂「Public View Bath」が、生の月桃の葉を浮かべた「月桃の生葉湯（年の湯）」になります。こちらも無料です。発表では、生の月桃は爽やかでスパイシーな甘い香りがストレスを緩和して高いリラックス効果をもたらすほか、フラボノイドやポリフェノールを豊富に含み、肌を滑らかに保つといわれている、と紹介されています。",
        "type": "p"
      },
      {
        "text": "元日から始まる温冷交代浴とサウンドバス",
        "type": "h2"
      },
      {
        "text": "2027年1月1日からは、新年の絶景サウナ体験として「温冷交代浴」が始まります。サンゴ礁に囲まれた小浜島の青く輝く海を眺めながら、海を望むサウナ、水風呂または温水プール、外気浴を繰り返すプログラムで、7時30分から18時まで、料金は無料です。さらに1月1日から2月28日までは、SAUNA BLOCK内で温浴と音浴を同時に楽しむ「整いサウンドバス」が21時から22時まで開催されます。星空や月明かりが差し込む低温サウナのプライベート空間で、クリスタルボウルの音色に包まれながら過ごす瞑想タイムで、料金は1名8,500円です。元日の朝にはモーニングヨガ（7:00〜8:00、無料）もあり、新年は体を動かすところから始めることもできます。",
        "type": "p"
      },
      {
        "text": "カウントダウンと初日の出",
        "type": "h2"
      },
      {
        "text": "大みそかの夜は、海を望むプールサイドの「ファイヤーピット・テラス」でカウントダウンライブが23時から24時まで開催され、新年を迎える瞬間に南の島の夜空へ打ち上げ花火が上がります。料金は無料です。悪天候の場合、カウントダウンライブはロビーで開催され、打ち上げ花火は中止となります。元日には、カタマランヨットの船上から初日の出を拝む「初日の出クルーズ」（7:00〜8:30、1名7,700円）や、はいむるぶしビーチで初日の出を鑑賞しながらコーヒーを楽しむ「モーニング珈琲」（6:45〜7:45、無料）も用意されています。レストラン「ザ・ビュッフェ」では、1月1日から3日まで「正月スペシャルモーニングビュッフェ」（7:00〜10:00、大人4,500円）も開催されます。",
        "type": "p"
      },
      {
        "caption": "はいむるぶし 年末年始のサウナ・温浴プログラム（株式会社はいむるぶしの発表）",
        "head": [
          "日程",
          "プログラム",
          "時間・料金"
        ],
        "rows": [
          [
            "12月31日",
            "SAUNA BLOCK「月桃×ウィスキング」",
            "7:30〜18:00・無料"
          ],
          [
            "12月31日",
            "Public View Bath「月桃の生葉湯（年の湯）」",
            "15:00〜23:00・無料"
          ],
          [
            "12月31日",
            "カウントダウンライブ＆打ち上げ花火",
            "23:00〜24:00・無料"
          ],
          [
            "1月1日〜",
            "新年の絶景サウナ体験「温冷交代浴」",
            "7:30〜18:00・無料"
          ],
          [
            "1月1日〜2月28日",
            "温×音「整いサウンドバス」",
            "21:00〜22:00・1名8,500円"
          ]
        ],
        "type": "table"
      },
      {
        "text": "料金と予約の注意点",
        "type": "h2"
      },
      {
        "text": "サウナと温浴のプログラムは、月桃のウィスキング、生葉湯、温冷交代浴、カウントダウンライブと花火が無料です。有料なのは「整いサウンドバス」（1名8,500円）と「初日の出クルーズ」（1名7,700円）で、正月スペシャルモーニングビュッフェは大人4,500円です。はいむるぶしは1979年に開業したリゾートホテルで、客室数は156室です。小浜島は西表石垣国立公園に含まれ、2018年には日本初の星空保護区（ダークスカイ・パーク）の認定を受けています。「はいむるぶし」は南十字星を意味する八重山地方の言葉で、冬から初夏にかけて敷地内から南十字星を観測できます。年末年始の各プログラムは宿泊者向けの内容が中心のため、参加条件や予約方法は公式サイトで確認してください。",
        "type": "p"
      },
      {
        "rows": [
          {
            "label": "名称",
            "value": "はいむるぶし"
          },
          {
            "label": "所在地",
            "value": "〒907-1221 沖縄県八重山郡竹富町字小浜2930-1"
          },
          {
            "label": "開業",
            "value": "1979年"
          },
          {
            "label": "客室数",
            "value": "156室（2026年7月15日〜）"
          },
          {
            "label": "年末年始",
            "value": "2026年12月31日〜2027年1月3日ほか（整いサウンドバスは2月28日まで）"
          },
          {
            "label": "運営",
            "value": "株式会社はいむるぶし（三井不動産グループ）"
          }
        ],
        "title": "はいむるぶしの基本情報（プレスリリース）",
        "type": "factbox"
      }
    ],
    "category": "event",
    "caution": "月桃の香りや成分に関する記述は、発表元の紹介（「といわれています」）に基づくものです。断定的な健康効果の主張ではありません。参加条件や予約方法は公式サイトで確認してください。",
    "facilityIds": [
      "manual-okinawa-haimurubushi"
    ],
    "heroAlt": "大みそかの月桃ウィスキングと元日の温冷交代浴を楽しめる小浜島「はいむるぶし」のタイトルカード",
    "lead": "沖縄県・小浜島のアイランドビーチリゾート「はいむるぶし」で、2026〜2027年の年末年始プログラムが発表されました。大みそかは小浜島に自生する月桃の葉を使ったウィスキングと生葉湯、元日からは海を望む温冷交代浴と「整いサウンドバス」が始まります。12月から1月の小浜島は平均気温18〜22度と温暖です。運営会社の発表をもとに整理しました。",
    "points": [
      "2026年12月31日、SAUNA BLOCKで小浜島に自生する月桃の葉を使った「月桃×ウィスキング」を7:30〜18:00に開催。料金は無料",
      "12月31日の15:00〜23:00は、露天風呂「Public View Bath」が生の月桃の葉を浮かべた「月桃の生葉湯（年の湯）」に。料金は無料",
      "2027年1月1日からは、海を望むサウナ・水風呂または温水プール・外気浴を繰り返す「温冷交代浴」が7:30〜18:00に始まる。料金は無料",
      "1月1日〜2月28日は、クリスタルボウルの音色に包まれる「整いサウンドバス」を21:00〜22:00に開催。料金は1名8,500円",
      "12〜1月の小浜島は平均気温18〜22度。はいむるぶしは1979年開業、客室数156室。発表は2026年11月18日"
    ],
    "prefecture": "沖縄県",
    "publishedAt": "2026-11-27",
    "slug": "haimurubushi-yearend-2026",
    "searchTitle": "はいむるぶし（小浜島）の年末年始のサウナ｜2026年12月31日に月桃のウィスキング、無料",
    "sources": [
      {
        "label": "株式会社はいむるぶし プレスリリース「日本最南端のアイランドビーチリゾートでイヤーエンド＆ニューイヤーを祝福する“癒やし”と“感動”の島時間」（PR TIMES、2026年11月18日発表、2026年11月27日確認）",
        "url": "https://prtimes.jp/main/html/rd/p/000000053.000091059.html"
      },
      {
        "label": "はいむるぶし 公式サイト（2026年11月27日確認）",
        "url": "https://www.haimurubushi.co.jp/"
      }
    ],
    "sourcesCheckedAt": "2026-11-27",
    "status": "published",
    "title": "大みそかは月桃の香りでサウナ納め。小浜島「はいむるぶし」の年末年始はウィスキングと温冷交代浴",
    "updatedAt": "2026-11-27"
  },
  {
    "action": "12月の女性フロアに行く日を決めたら、参加したいプログラムの日時と参加費、事前予約が必要かどうかを公式ページで確認してください。事前予約制のイベントは前日の15:00までに公式LINEから申し込みます。",
    "body": [
      {
        "text": "神奈川県川崎市のsaunahouseで、女性フロアの12月プログラムが発表されました。テーマは「あたためて、ゆるめる。心地よいサウナ時間」で、12月9日の「夜のご自愛サウナ」、12月20日の「温活のすすめ -女性のサウナ文化を広めようDAY-」を軸に、ウィスキングやアウフグースの予約制イベント、平日フリータイムの特典、冬季限定のホットバスまで、女性限定の企画が一か月にわたって並びます。12月25日・26日の「シェアサウナDAY」については、すでに別記事で紹介しています。",
        "type": "p"
      },
      {
        "text": "12月9日「夜のご自愛サウナ」",
        "type": "h2"
      },
      {
        "text": "12月9日（水）の19時30分からは、女性フロア限定の「夜のご自愛サウナ」が開催されます。「お疲れ様、私。―頑張った1日を、やさしくほどくサウナ時間―」をテーマに、5月から始まった2・3時間プランを活用した、仕事帰りにちょうどいいリセットプログラムです。「何セットも入る元気はないけど、整えたい」そんな日にこそおすすめの、無理のないサウナ体験だ、と公式ページでは紹介されています。低めの温度からゆっくりスタートし、やさしく蒸気を重ねながら、香りに包まれてじんわり発汗。途中でクールダウンも挟みながら、身体と気持ちを少しずつゆるめていきます。定員は20名、所要時間は約30分、参加費は無料です。2階レストランで食事を済ませて、あとは帰って眠るだけ。そんなご褒美のような夜を、というのがこの企画の狙いです。",
        "type": "p"
      },
      {
        "text": "12月20日「温活のすすめ」DAY",
        "type": "h2"
      },
      {
        "text": "12月20日（日）は、女性限定のスペシャルDAY「温活のすすめ -女性のサウナ文化を広めようDAY-」が開催されます。1日に様々なプログラムを詰め込み、はじめての人もいつもの人も一緒にサウナの心地よさを分かち合える日です。当日は、薬草香浴「Herbal Ritual」、和漢ハーブ浴、氷ロウリュ、アウフグース、和漢ハーブリラックスタイム、塩×バブルなど、8つのプログラムが11時30分から21時30分まで並びます。参加料は入館料のみで、すべてのプログラムに予約なしで参加できます。初めての人でも安心して体験できるよう、プログラムはサポートスタッフ常駐で実施され、当日は全エリアで黙浴を解除してスタッフへ気軽に質問できる特別な運営になります。ビギナーバンドを着けた人にはプログラムへの優先入場や積極的なサポートも行われます。女性の新規来館者には、LINE友だち登録で次回以降使える500円チケットのプレゼントもあります。",
        "type": "p"
      },
      {
        "text": "ウィスキングとアウフグースの予約制イベント",
        "type": "h2"
      },
      {
        "text": "12月の女性フロアでは、事前予約制のイベントも並びます。12月6日（日）は、智楓によるグループウィスキング（14:00、参加費2,000円、定員8名）とボタニカルロウリュ（18:00、参加費500円、定員25名）が開催されます。12月5日（土）と12月25日（金）はヨギーニ原田のアウフグース（13:30・15:30ほか、参加費300円）で、12月25日18時30分の回はシェアサウナ水着イベントでの開催です。12月27日（日）は「もう蒸されずにはいられない。」と題したsteam treatment（ソロプログラム5,800円、グループプログラム2,800円）、12月29日（火）は五塔熱子のアウフグース（15:30・19:00、参加費500円）が開催されます。事前予約制のイベントは、前日の15時までにsaunahouseの公式LINEから申し込みます。公式LINEのお友だち登録が必要です。",
        "type": "p"
      },
      {
        "caption": "saunahouse 12月の女性フロア 主なイベント（公式ページ）",
        "head": [
          "日付",
          "イベント",
          "参加費"
        ],
        "rows": [
          [
            "12月5日（土）",
            "ヨギーニ原田のアウフグース（13:30・15:30）",
            "300円"
          ],
          [
            "12月6日（日）",
            "智楓のグループウィスキング（14:00）・ボタニカルロウリュ（18:00）",
            "2,000円・500円"
          ],
          [
            "12月9日（水）",
            "夜のご自愛サウナ（19:30〜、約30分）",
            "無料"
          ],
          [
            "12月20日（日）",
            "温活のすすめDAY（8プログラム、入館料のみ）",
            "入館料のみ"
          ],
          [
            "12月27日（日）",
            "steam treatment（ソロ・グループ）",
            "5,800円・2,800円"
          ],
          [
            "12月29日（火）",
            "五塔熱子のアウフグース（15:30・19:00）",
            "500円"
          ]
        ],
        "type": "table"
      },
      {
        "text": "平日フリータイムと冬のサービス",
        "type": "h2"
      },
      {
        "text": "イベント以外にも、12月の女性フロアにはお得なサービスがあります。12月1日から25日までの平日限定で、フリータイム利用者に3つの特典が追加されます。追加レンタルタオル1セット（バスタオル1枚・フェイスタオル1枚）、自販機ドリンク1本、途中外出1回です。フリータイム回数券の利用時も特典が使えます。冬季限定では、5階のソーダバスが温かいホットバス（白湯）に変わります。サウナ前の湯通しや、外気浴・水風呂後の冷えた身体を芯から温める場所として使えます。ヘアケアブランド「レチスパ」とのコラボも12月7日まで開催中で、シャワーブースにクリームシャンプー2種類、パウダールームに炭酸頭皮ケア美容液やヘアオイル、ヘアミルクが設置されています。日曜日の塩サウナ（12月13日、無料）も、女性フロア限定のサービスとして続いています。",
        "type": "p"
      },
      {
        "rows": [
          {
            "label": "名称",
            "value": "saunahouse（サウナハウス）"
          },
          {
            "label": "所在地",
            "value": "神奈川県川崎市"
          },
          {
            "label": "女性フロア",
            "value": "サウナ5室・水風呂4種、温度の異なるサウナを選べる設計"
          },
          {
            "label": "12月のテーマ",
            "value": "あたためて、ゆるめる。心地よいサウナ時間"
          },
          {
            "label": "公式ページ",
            "value": "12月／女性フロア イベント＆キャンペーン開催のお知らせ"
          }
        ],
        "title": "saunahouse 12月女性フロアの基本情報（公式ページ）",
        "type": "factbox"
      }
    ],
    "category": "event",
    "caution": "イベント内容・開催時間は変更となる場合があります（公式ページ）。事前予約制のイベントは前日の15:00までに公式LINEから申し込みます。参加には入館料とは別に参加費がかかるイベントがあります。",
    "facilityIds": [
      "si-kanagawa-82473"
    ],
    "heroAlt": "12月の女性フロアが温活づくしの川崎・saunahouseのタイトルカード",
    "lead": "神奈川県川崎市のsaunahouseで、女性フロアの12月プログラムが発表されました。12月9日の「夜のご自愛サウナ」、12月20日の「温活のすすめDAY」を軸に、ウィスキングやアウフグースの予約制イベント、平日フリータイムの特典、冬季限定のホットバスまで、女性限定の企画が一か月にわたって並びます。公式ページをもとに整理しました。",
    "points": [
      "12月9日（水）19:30〜、女性フロア限定「夜のご自愛サウナ」を開催。定員20名、約30分、参加費は無料",
      "12月20日（日）は「温活のすすめ -女性のサウナ文化を広めようDAY-」。8つのプログラムを入館料のみ・予約なしで楽しめる",
      "12月6日（日）は智楓のグループウィスキング（2,000円・定員8名）とボタニカルロウリュ（500円・定員25名）。事前予約制",
      "12月27日（日）はsteam treatment（ソロ5,800円・グループ2,800円）、12月29日（火）は五塔熱子のアウフグース（500円）",
      "12月1日〜25日の平日はフリータイム利用者にタオル1セット・ドリンク1本・途中外出1回の特典。ソーダバスは冬季限定でホットバスに"
    ],
    "prefecture": "神奈川県",
    "publishedAt": "2026-11-27",
    "slug": "saunahouse-december-ladies-2026",
    "searchTitle": "saunahouse（川崎）の女性フロア12月イベント｜夜のご自愛サウナは12月9日、温活DAYは12月20日",
    "sources": [
      {
        "label": "saunahouse 公式サイト「イベント&キャンペーン開催のお知らせ」（2026年11月27日確認）",
        "url": "https://nus-saunahouse.com/news/p261120_ladies"
      },
      {
        "label": "saunahouse 公式サイト「温活のすすめ ー女性のサウナ文化を広めようDAYー」（2026年11月27日確認）",
        "url": "https://nus-saunahouse.com/news/p261220"
      }
    ],
    "sourcesCheckedAt": "2026-11-27",
    "status": "published",
    "title": "女性フロアの12月は“温活”づくし。saunahouseのご自愛サウナ、ウィスキング、年末のアウフグースまで",
    "updatedAt": "2026-11-27"
  },
  {
    "action": "店舗公式ページとプレスリリースで、開業日・プレオープン期間・キャンペーンの条件を確認してください。サウナの利用時間はスタッフ駐在時間に限られるため、訪れる前に公式ページで確認してください。",
    "body": [
      {
        "text": "フィットイージー株式会社は、2026年12月1日（火）に「FIT-EASY 有賀園千葉店」をグランドオープンすると発表しました。11月18日（水）から11月30日（月）まではプレオープン期間で、10:00〜21:00に予約なしの無料見学ができます。同店は千葉県内2店舗目、千葉市内では初めての出店で、全国の店舗数は325店舗（2026年11月18日現在）です。場所は千葉県千葉市美浜区幸町1丁目26-4で、有賀園ゴルフ千葉店の2階と3階に入ります。月会費のみで利用できるアミューズメントサービスも提供する、新しい形のフィットネスクラブだと同社は説明しています。",
        "type": "p"
      },
      {
        "text": "完全個室サウナは男性に水風呂、ととのいスペースも",
        "type": "h2"
      },
      {
        "text": "有賀園千葉店の目玉は、サウナとゴルフ、酸素ルームをそろえた温活・リカバリー設備です。完全個室の「FIT-SAUNA」は、男性は水風呂完備、女性は水風呂なしで、ととのいスペースを備えています。店舗公式ページによれば、サウナの利用は要予約で、原則としてスタッフ駐在時間（11:00〜20:00）のみです。トレーニングで身体を温めたあとに個室サウナでじっくり汗をかき、ととのいスペースで休む「サウナ×運動」の組み合わせが、この店舗の特徴だと同社は説明しています。なお、サウナの利用時間は店舗により異なる場合があるため、訪れる前に公式ページで確認してください。",
        "type": "p"
      },
      {
        "text": "ゴルフも酸素ルームも。月会費7,678円で24時間利用可",
        "type": "h2"
      },
      {
        "text": "サウナのほかにも、シミュレーションゴルフ（両打ち2室）、高濃度酸素ルーム2台、AI体組成計、水素水サーバー、コワーキングスペース、女性専用の美容機器「FIT-BEAUTY」などを完備しています。月会費は7,678円（税込）で、年中無休・24時間利用できます。入会から31日が経過したあとは、全国のFIT-EASY店舗をどこでも利用できるため、出張先や帰省先の店舗と使い分けることもできます。トレーニングで身体を動かしたあと、個室サウナや酸素ルームで身体をケアできるのが、この店舗の魅力です。",
        "type": "p"
      },
      {
        "text": "開業キャンペーン：入会金などが無料、月会費は永久に550円引き",
        "type": "h2"
      },
      {
        "text": "オープニングキャンペーンでは、入会金（顔認証ID発行料3,300円）・事務手数料（2,200円）・12月分月会費（日割り）・2027年1月分月会費・水素水サーバー2ヶ月分が無料になります。店舗公式ページによれば、今なら最大20,856円（税込）分お得だとしています。さらに、11月30日までの入会で「永久割」が適用され、月会費が永久に550円（税込）割引になります。ただし永久割には入会から3ヶ月間の在籍が必要で、3ヶ月未満で退会する場合は退会手数料として1ヶ月分の月会費がかかります。キャンペーンの内容や条件は予告なく変更になる場合があるため、入会前に公式ページで最新の条件を確認してください。",
        "type": "p"
      },
      {
        "text": "のりかえキャンペーンも11月18日から12月31日まで実施中で、ほかのジムに在籍していることを証明するとギフトカード2,000円分がもらえます。受け取り期間は2027年1月11日から2月28日までです。入会の手続きはスマートフォンからもでき、免許証などの身分証とクレジットカードがあれば店頭へ行かずに登録できます。なお、事務手数料はクレジットカード決済の場合は0円です。",
        "type": "p"
      },
      {
        "text": "アクセスと見学のしかた",
        "type": "h2"
      },
      {
        "text": "店舗は〒261-0001 千葉県千葉市美浜区幸町1丁目26-4、有賀園ゴルフ千葉店の2階・3階です。共用駐車場を52台備え、京成千葉線の西登戸駅からは徒歩約10分です。プレオープン期間（11月18日〜11月30日、10:00〜21:00）は予約なしで無料見学ができるため、グランドオープン前に設備を確かめたい人はこの期間の見学がおすすめです。見学はスタッフ勤務時間帯（10時〜20時）に店舗へ行き、見学したい旨を伝えると案内してもらえます。",
        "type": "p"
      },
      {
        "caption": "有賀園千葉店の基本情報（プレスリリース・店舗公式ページ）",
        "rows": [
          {
            "label": "グランドオープン",
            "value": "2026年12月1日（火）"
          },
          {
            "label": "プレオープン",
            "value": "2026年11月18日（水）〜11月30日（月）、10:00〜21:00（予約なし・無料見学可）"
          },
          {
            "label": "所在地",
            "value": "〒261-0001 千葉県千葉市美浜区幸町1丁目26-4（有賀園ゴルフ千葉店 2階・3階）"
          },
          {
            "label": "月会費",
            "value": "7,678円（税込）、24時間・年中無休"
          },
          {
            "label": "個室サウナ",
            "value": "完全個室、男性は水風呂あり・女性は水風呂なし、要予約（原則スタッフ駐在時間11:00〜20:00のみ）"
          },
          {
            "label": "アクセス",
            "value": "京成千葉線 西登戸駅から徒歩約10分、共用駐車場52台"
          }
        ],
        "title": "有賀園千葉店の基本情報",
        "type": "factbox"
      }
    ],
    "category": "opening",
    "caution": "サウナの利用は原則としてスタッフ駐在時間（11:00〜20:00）のみです。キャンペーンの内容や条件は予告なく変更になる場合があるため、入会前に公式ページで最新の条件を確認してください。",
    "facilityIds": [
      "manual-fiteasy-shop338"
    ],
    "heroAlt": "FIT-EASY 有賀園千葉店のイメージ（生成画像）",
    "lead": "2026年12月1日（火）、千葉市美浜区に「FIT-EASY 有賀園千葉店」がグランドオープンします。プレオープンは11月18日から始まっていて、11月30日までの入会で月会費が永久に550円引きになる「永久割」も実施中です。",
    "points": [
      "2026年12月1日（火）にグランドオープン。プレオープンは11月18日〜11月30日、10:00〜21:00で予約なしの無料見学ができます。",
      "個室サウナ（男性は水風呂完備）とととのいスペースを備え、シミュレーションゴルフ両打ち2室、高濃度酸素ルーム2台も利用できます。",
      "月会費7,678円（税込）で24時間・年中無休。11月30日までの入会で月会費が永久に550円（税込）割引になります。",
      "千葉県千葉市美浜区幸町1丁目26-4（有賀園ゴルフ千葉店の2階・3階）。共用駐車場52台、西登戸駅から徒歩約10分です。"
    ],
    "prefecture": "千葉県",
    "publishedAt": "2026-11-28",
    "slug": "fit-easy-arigaen-chiba-opening-2026",
    "searchTitle": "FIT-EASY 有賀園千葉店のオープン｜2026年12月1日、月会費7,678円（千葉市美浜区）",
    "sources": [
      {
        "label": "フィットイージー株式会社 プレスリリース「FIT-EASY 有賀園千葉店 2026年12月1日（火）グランドオープン」",
        "url": "https://prtimes.jp/main/html/rd/p/000001121.000099487.html"
      },
      {
        "label": "FIT-EASY 有賀園千葉店 店舗公式ページ",
        "url": "https://lp.fiteasy.jp/lp-chiba-arigaenchiba/"
      }
    ],
    "sourcesCheckedAt": "2026-11-28",
    "status": "published",
    "title": "24時間ジムに個室サウナとゴルフ！ FIT-EASY 有賀園千葉店が12月1日グランドオープン",
    "updatedAt": "2026-11-28"
  },
  {
    "action": "SPA EASの公式イベントページで応募方法と参加条件を確認し、応募期間中に館内で税込5,000円以上を利用して応募券を受け取ってください。当日は別途入館料が必要です。",
    "body": [
      {
        "text": "株式会社ミツウロコスポーツが運営する横浜天然温泉SPA EASは、2026年12月18日（金）に横浜DeNAベイスターズの選手を招いた「横浜天然温泉SPA EAS 横浜DeNAベイスターズSpecial Talk Event2026」を開催すると発表しました。発表は2026年11月20日です。登壇するのは、度会隆輝選手と勝又温史選手（ともに外野手）です。当日は選手によるトークショーやサイン入りグッズ抽選会、特別観覧券の当選者だけが参加できる撮影会を実施します。選手のプレー姿だけでなく素顔の魅力も、天然温泉やサウナとともに楽しんでほしいと同社は呼びかけています。",
        "type": "p"
      },
      {
        "text": "トークショーとサイン入りグッズ抽選会、撮影会も",
        "type": "h2"
      },
      {
        "text": "イベントは2026年12月18日（金）の19時開演で、20時終演の予定です。会場はSPA EASの6階レストラン「碧和音（みわね）」です。トークショーでは、度会選手と勝又選手の素顔の魅力が紹介されます。サイン入りグッズの抽選会はイベント当日に会場で行われ、選手のサインが入ったグッズが当たります。撮影会は特別観覧券の当選者だけが参加できる企画です。特別観覧券（20名）の当選者は座席の優待に加えて選手との記念撮影ができ、通常観覧券（60名）の当選者はイベントの観覧ができます。",
        "type": "p"
      },
      {
        "text": "応募のしかた：館内で税込5,000円以上の利用で応募券",
        "type": "h2"
      },
      {
        "text": "応募期間は2026年11月7日（土）から12月6日（日）までです。期間中にSPA EASの館内で、1回のお会計につき税込5,000円以上を利用した人に、応募券が渡されます。応募券の二次元バーコードからSPA EASの公式LINEを友だち追加し、メニューから応募画面に進みます。レシートを手元に用意し、必要事項を入力して応募します。レシート1枚につき応募は1回までで、フロントで支払った会計だけが対象です。前売りチケットなどの事前決済分は対象外になるため注意してください。",
        "type": "p"
      },
      {
        "text": "当選は80名。当日は入館料4,000円が別途必要",
        "type": "h2"
      },
      {
        "text": "招待されるのは、特別観覧券20名と通常観覧券60名の合わせて80名です。当選発表は2026年12月8日（火）頃の予定で、当選者にだけ連絡があります。落選した人への連絡はありません。イベント当日は、入館料が別途必要です。イベント参加者の入館料は一律4,000円（入湯税・消費税込み）です。SPA EASは16歳以上の方を対象とした施設で、タトゥーやペイント、シールなどのボディーアートがある方は入館できません。また、館内はキャッシュレス決済のみで、現金は利用できません。",
        "type": "p"
      },
      {
        "text": "リニューアルしたSPA EASと応援メニュー",
        "type": "h2"
      },
      {
        "text": "横浜天然温泉SPA EASは、2026年7月28日（火）に約1年半の休業を経てグランドオープンしました。2フロアで延床面積は約3,000平方メートルあり、地下から湧き出る源泉かけ流しの天然温泉や多種多様なお風呂はそのままに、巨大スクリーンを伴う新たなサウナや、光が差し込む開放的な休憩エリアなどが加わりました。休業前からあった天然温泉やお風呂はそのまま残し、新しいサウナと休憩エリアが加わった形です。施設の新しいコンセプトは「Wellness Quest（ウェルネス クエスト）」で、日常から一歩離れた癒しの旅を提供するとしています。イベントにあわせて、11月21日（土）から12月6日（日）まで、6階レストラン「碧和音」で応援メニューも販売されています。",
        "type": "p"
      },
      {
        "caption": "横浜DeNAベイスターズSpecial Talk Event2026の概要（SPA EAS公式ページ・プレスリリース）",
        "head": [
          "項目",
          "内容"
        ],
        "rows": [
          [
            "日時",
            "2026年12月18日（金）19時開演（20時終演予定）"
          ],
          [
            "会場",
            "横浜天然温泉SPA EAS 6階レストラン「碧和音（みわね）」"
          ],
          [
            "登壇選手",
            "度会隆輝選手・勝又温史選手（ともに外野手）"
          ],
          [
            "応募期間",
            "2026年11月7日（土）〜12月6日（日）"
          ],
          [
            "応募条件",
            "館内で1回のお会計につき税込5,000円以上の利用で応募券"
          ],
          [
            "招待人数",
            "特別観覧券20名・通常観覧券60名の計80名"
          ],
          [
            "当選発表",
            "2026年12月8日（火）頃（当選者のみに連絡）"
          ],
          [
            "当日入館料",
            "一律4,000円（入湯税・消費税込み、別途必要）"
          ]
        ],
        "type": "table"
      }
    ],
    "category": "event",
    "caution": "イベント参加者は別途入館料が一律4,000円（入湯税・消費税込み）必要です。16歳以上対象で、ボディーアートのある方は入館できません。館内はキャッシュレス決済のみです。",
    "facilityIds": [
      "si-kanagawa-2212"
    ],
    "heroAlt": "横浜天然温泉SPA EASと横浜DeNAベイスターズのトークイベントのイメージ（生成画像）",
    "lead": "2026年12月18日（金）、横浜天然温泉SPA EASで横浜DeNAベイスターズの度会隆輝選手と勝又温史選手を招いたトークイベントが開かれます。応募は12月6日（日）までで、館内で税込5,000円以上の利用で応募できます。",
    "points": [
      "2026年12月18日（金）19時開演（20時終演予定）。会場はSPA EAS 6階レストラン「碧和音（みわね）」です。",
      "登壇は横浜DeNAベイスターズの度会隆輝選手と勝又温史選手（ともに外野手）。トークショーとサイン入りグッズ抽選会、特別観覧券の当選者だけの撮影会があります。",
      "応募期間は2026年11月7日〜12月6日。館内で1回のお会計につき税込5,000円以上の利用で応募券がもらえます。",
      "招待は特別観覧券20名と通常観覧券60名の計80名。当選発表は2026年12月8日頃で、当選者のみに連絡があります。"
    ],
    "prefecture": "神奈川県",
    "publishedAt": "2026-11-28",
    "slug": "spa-eas-baystars-talk-event-2026",
    "searchTitle": "SPA EAS（横浜）のベイスターズ選手トークイベント｜2026年12月18日、5,000円以上の利用で応募",
    "sources": [
      {
        "label": "横浜天然温泉SPA EAS 公式イベントページ「横浜DeNAベイスターズSpecial Talk Event2026」",
        "url": "https://spa-eas.com/event/586/"
      },
      {
        "label": "株式会社ミツウロコグループホールディングス プレスリリース（2026年11月20日）",
        "url": "https://prtimes.jp/main/html/rd/p/000000395.000070816.html"
      }
    ],
    "sourcesCheckedAt": "2026-11-28",
    "status": "published",
    "title": "ベイスターズ選手がSPA EASに登場！ 度会・勝又選手のトークイベント、12月18日開催",
    "updatedAt": "2026-11-28"
  },
  {
    "action": "コラボページで開催店舗とコラボ風呂のスケジュールを確認し、プラスセットやグッズの在庫状況は各店舗の案内で確認してください。",
    "body": [
      {
        "text": "株式会社極楽湯ホールディングスは、VTuberグループ「にじさんじ」と極楽湯・RAKU SPAグループのコラボ第4弾「ととのうにじさんじ」を、2026年11月12日（木）から12月8日（火）まで開催すると発表しました。開催店舗は極楽湯・RAKU SPAグループの39店舗です。撮り下ろしビジュアルのマフラータオルが付くプラスセットや、コラボグッズ、コラボメニュー、期間ごとに香りが変わるコラボ風呂、録り下ろしの館内放送など、サウナとお風呂をまるごと楽しめる内容になっています。",
        "type": "p"
      },
      {
        "text": "プラスセットとグッズ：撮り下ろしビジュアルのマフラータオル",
        "type": "h2"
      },
      {
        "text": "プラスセットは入館料金に1,100円（税込）を加えると、撮り下ろしビジュアルのマフラータオルが付きます。1度の入館につき1人1枚までで、絵柄はランダムです。グッズは、等身アクリルスタンド各1,650円、銭湯錠風キーホルダー各880円、六角形缶バッジ2種セット各1,540円、缶入りチョコクランチ2,090円、ジャガードバスタオル各4,400円です。オンライン限定の「もちころりんぬいぐるみマスコット」は各1,375円で、オンラインショップは11月12日の12時から販売しています。",
        "type": "p"
      },
      {
        "text": "店舗での購入特典として、グッズを2,000円（税込）買うごとにポストカードが1枚、5,000円ごとにコラボ装飾の抽選券が1枚もらえます。ポストカードは第1弾が11月12日から11月23日までミニキャラ8種、第2弾が11月24日から12月8日まで等身8種です。抽選の当選発表は12月28日で、引き換え期間は12月28日から2027年1月31日までです。グッズや特典は数に限りがあり、なくなり次第終了する可能性があります。",
        "type": "p"
      },
      {
        "text": "コラボ風呂は5種類。期間ごとに香りが変わる",
        "type": "h2"
      },
      {
        "text": "コラボ風呂は、開催期間中に5種類が順番に登場します。11月12日から15日までは「にじさんじの湯」で、香りはフローラルムスクです。11月19日から23日までは「石神のぞみ＆倉持めるとの湯」で、香りはゼラニウムです。11月25日から28日までは「戌亥とこ＆ルンルンの湯」で、香りはヒーリングアロマです。11月29日から12月2日までは「赤城ウェン＆佐伯イッテツの湯」で、香りは本格生薬です。12月5日から8日までは「宇佐美リト＆緋八マナの湯」で、香りはよもぎです。なお、RAKU CAFEではコラボ風呂は実施されません。コラボ風呂のスケジュールは、訪れる前にコラボページで確認してください。",
        "type": "p"
      },
      {
        "text": "コラボメニューと館内放送",
        "type": "h2"
      },
      {
        "text": "コラボメニューは、ドリンクが全8種で各880円、フードとデザートが6種で1,650円から2,200円です。パフェが1,650円、混ぜそばが1,760円、中華定食が1,870円、ピザとオムライスが2,200円です。コラボメニューを1品注文するごとに、コースター全16種のうちランダムで1枚がもらえます。館内放送では、録り下ろし音源の全8種が1時間ごとに流れます。Xではハッシュタグ「#ととのうにじさんじ」のキャンペーンも実施中で、公式Xをフォローしてハッシュタグを付けて投稿すると、ポストカードがもらえる企画もあります。",
        "type": "p"
      },
      {
        "text": "開催店舗と参加のしかた",
        "type": "h2"
      },
      {
        "text": "開催店舗は、極楽湯・RAKU SPAグループの39店舗です。どの店舗で開催しているかは、コラボページで確認してください。サ印帳の関連施設としては、RAKU SPA 鶴見、RAKU SPA GARDEN 名古屋、RAKU SPA 1010 神田を挙げています。プラスセットは入館時に申し込む形で、入館料金に1,100円（税込）を加えます。コラボ風呂やグッズ、コラボメニューの在庫状況は店舗ごとに異なるため、訪れる前に各店舗の案内を確認してください。",
        "type": "p"
      },
      {
        "caption": "「ととのうにじさんじ」コラボ風呂のスケジュール（プレスリリース）",
        "head": [
          "期間",
          "コラボ風呂",
          "香り"
        ],
        "rows": [
          [
            "11月12日〜15日",
            "にじさんじの湯",
            "フローラルムスク"
          ],
          [
            "11月19日〜23日",
            "石神のぞみ＆倉持めるとの湯",
            "ゼラニウム"
          ],
          [
            "11月25日〜28日",
            "戌亥とこ＆ルンルンの湯",
            "ヒーリングアロマ"
          ],
          [
            "11月29日〜12月2日",
            "赤城ウェン＆佐伯イッテツの湯",
            "本格生薬"
          ],
          [
            "12月5日〜8日",
            "宇佐美リト＆緋八マナの湯",
            "よもぎ"
          ]
        ],
        "type": "table"
      }
    ],
    "category": "event",
    "caution": "プラスセットのマフラータオルは1度の入館につき1人1枚までで、絵柄はランダムです。グッズや特典は数に限りがあり、なくなり次第終了する可能性があります。コラボ風呂はRAKU CAFEでは実施されません。",
    "facilityIds": [
      "si-kanagawa-2147",
      "manual-aichi-raku-spa-garden-nagoya",
      "si-5454"
    ],
    "heroAlt": "にじさんじと極楽湯・RAKU SPAのコラボ「ととのうにじさんじ」のイメージ（生成画像）",
    "lead": "VTuberグループ「にじさんじ」と極楽湯・RAKU SPAグループのコラボ第4弾「ととのうにじさんじ」が、2026年11月12日から12月8日まで全国39店舗で開催中です。撮り下ろしビジュアルのマフラータオル付きプラスセットや、5種類のコラボ風呂が楽しめます。",
    "points": [
      "2026年11月12日〜12月8日に極楽湯・RAKU SPAグループ39店舗で開催中。にじさんじとのコラボは第4弾です。",
      "プラスセットは入館料金＋1,100円（税込）で、撮り下ろしビジュアルのマフラータオルが付きます（1度の入館につき1人1枚まで、ランダム）。",
      "コラボ風呂は5種類。11月12日〜15日は「にじさんじの湯」（フローラルムスク）など、期間ごとに香りとテーマが変わります。",
      "グッズは等身アクリルスタンド各1,650円など。店舗でグッズを2,000円（税込）買うごとにポストカードが1枚もらえます。"
    ],
    "prefecture": "全国",
    "publishedAt": "2026-11-28",
    "slug": "nijisanji-gokurakuyu-rakuspa-4th-2026",
    "searchTitle": "にじさんじ×極楽湯・RAKU SPAのコラボ第4弾｜2026年11月12日〜12月8日、39店舗",
    "sources": [
      {
        "label": "株式会社極楽湯ホールディングス プレスリリース「にじさんじ×極楽湯・RAKU SPA 第4弾『ととのうにじさんじ』」（2026年10月22日）",
        "url": "https://prtimes.jp/main/html/rd/p/000000279.000108434.html"
      },
      {
        "label": "極楽湯・RAKU SPA コラボページ「ととのうにじさんじ」",
        "url": "https://rakuspa.com/nijisanji4/"
      }
    ],
    "sourcesCheckedAt": "2026-11-28",
    "status": "published",
    "title": "にじさんじと極楽湯が4度目のコラボ！ 撮り下ろしタオルとコラボ風呂、12月8日まで39店舗で開催中",
    "updatedAt": "2026-11-28"
  },
  {
    "action": "おふろの王様 花小金井店の公式サイトで、リニューアル後の営業時間と料金を確認してから訪れてください。",
    "body": [
      {
        "text": "東京建物リゾート株式会社は2026年11月27日、「おふろの王様 花小金井店」（東京都小平市）を2026年12月9日（水）にリニューアルオープンすると発表しました。約8か月にわたる改装工事を経た、開業以来初となる大規模リニューアルです。天然温泉を中心に、食事や岩盤浴、サウナ、休憩などを楽しめる温浴施設として親しまれてきた同店は、大きな魅力である天然温泉「黒湯」をそのままに、食事、岩盤浴、休憩エリア、サウナを刷新しました。お風呂そのものだけでなく、その前後の食事や休憩、一人でゆっくり過ごす時間、家族や友人との時間まで快適に楽しめる施設へ生まれ変わります。",
        "type": "p"
      },
      {
        "text": "主役は地下1,500mから湧出する天然温泉「黒湯」",
        "type": "h2"
      },
      {
        "text": "花小金井店の主役は、これからも「お風呂」です。なかでも大きな魅力が、地下1,500mから湧出する天然温泉「黒湯」です。黒褐色のお湯が特徴で、開業以来、同店を代表するお湯として多くの利用者に親しまれてきました。今回のリニューアルでは、この天然温泉を中心とする魅力を大切にしながら、その周辺の設備を刷新しました。ゆっくりとお風呂を楽しみ、その前後の時間も自分らしく過ごせる、花小金井店ならではの魅力をさらに高めたと同社は説明しています。",
        "type": "p"
      },
      {
        "text": "サウナは3つの異なる熱と蒸気へ。キングスサウナにオートロウリュ",
        "type": "h2"
      },
      {
        "text": "サウナも大きくアップデートしました。メインとなる「キングスサウナ」では、遠赤外線の熱とオートロウリュによる蒸気を組み合わせ、しっかりとした熱を体感できる環境を整えました。男性側にはシーリングファンを設置し、ロウリュで発生した蒸気をゆっくりと室内全体へ届けます。男性側にはもう1つ、メインとは異なるサウナも用意しました。天井を低めにし、オートロウリュを備えた電気ヒーターを採用した、熱をより身近に感じられるサウナです。女性側には、香りと濃密な蒸気に包まれるウェットな体感のスチームサウナを用意し、過熱蒸気でじっくりと身体を温められるようにしました。その日の気分や好みに合わせて、特徴の異なるサウナと天然温泉を選べる環境になっています。",
        "type": "p"
      },
      {
        "text": "岩盤浴ラウンジと約1万冊のコミックがある無料休憩エリア",
        "type": "h2"
      },
      {
        "text": "岩盤浴エリアは、岩盤浴そのものだけでなく前後の時間までゆっくり過ごせる空間へリニューアルしました。「温癒 Onyu Lounge」にはフリードリンクのほか、半個室感覚でくつろげるソファブースや、読書や作業にも利用できるカウンター席を用意しています。岩盤浴室も間接照明を取り入れた落ち着きのある空間として刷新しました。無料休憩エリアには「The Woodland Lounge」が誕生し、ロフト型ブースや半個室など過ごし方に合わせて選べるスペースを設けました。約1万冊のコミックを楽しめるほか、Wi-Fiと電源を備えたワークスペースもあり、入浴後の休憩はもちろん、読書や仕事にも使えます。食事処「王寿庵」も全面的に刷新し、大きな窓から緑と自然光が差し込む開放的な空間になりました。和食を中心に多彩なメニューを揃え、そばの実から石臼で挽いたそば粉を使う「十割蕎麦」はリニューアル前から一番人気のメニューです。",
        "type": "p"
      },
      {
        "text": "営業は9時から24時まで。入浴料金は会員価格で平日1,100円",
        "type": "h2"
      },
      {
        "text": "所在地は東京都小平市花小金井南町三丁目9番10号で、西武新宿線「花小金井駅」から徒歩13分です。営業時間は9時から24時まで（最終受付23時）で、定休日は年中無休（メンテナンス休館等を除く）と案内されています。入浴料金は大人で平日1,100円、土日祝1,250円（いずれも会員価格・税込）です。岩盤浴料金は大人で平日750円、土日祝800円（中学生以上・税込）です。リニューアルオープンの2026年12月9日以降は混雑も予想されるため、訪れる前に公式サイトで最新の営業時間と料金を確認してください。",
        "type": "p"
      },
      {
        "caption": "おふろの王様 花小金井店 リニューアルの概要（東京建物リゾート プレスリリース）",
        "head": [
          "項目",
          "内容"
        ],
        "rows": [
          [
            "リニューアルオープン",
            "2026年12月9日（水）"
          ],
          [
            "所在地",
            "東京都小平市花小金井南町三丁目9番10号"
          ],
          [
            "アクセス",
            "西武新宿線「花小金井駅」徒歩13分"
          ],
          [
            "営業時間",
            "9:00〜24:00（最終受付23:00）"
          ],
          [
            "入浴料金（大人・会員価格）",
            "平日1,100円／土日祝1,250円（税込）"
          ],
          [
            "岩盤浴料金（大人）",
            "平日750円／土日祝800円（税込・中学生以上）"
          ],
          [
            "天然温泉",
            "地下1,500mから湧出する「黒湯」"
          ]
        ],
        "type": "table"
      }
    ],
    "category": "renewal",
    "caution": "入浴料金は会員価格（税込）の案内です。営業時間・料金等の詳細は、おふろの王様 花小金井店の公式サイトで確認してください。",
    "facilityIds": [
      "manual-tokyo-ofuronosama-hanakoganei"
    ],
    "heroAlt": "リニューアルするおふろの王様 花小金井店のイメージ（生成画像）",
    "lead": "東京都小平市の「おふろの王様 花小金井店」が、約8か月の改装を経て2026年12月9日（水）にリニューアルオープンします。開業以来初の大規模リニューアルで、地下1,500mの天然温泉「黒湯」はそのままに、サウナ・岩盤浴・休憩エリア・食事処を刷新しました。",
    "points": [
      "2026年12月9日（水）にリニューアルオープン。約8か月の改装工事を経た、開業以来初の大規模リニューアルです（2026年11月27日発表）。",
      "天然温泉は地下1,500mから湧出する「黒湯」。メインのキングスサウナは遠赤外線とオートロウリュを組み合わせ、男性側にはもう1種のサウナ、女性側にはスチームサウナを用意しました。",
      "無料休憩エリア「The Woodland Lounge」には約1万冊のコミックとWi-Fi・電源付きワークスペース。岩盤浴エリアにはフリードリンク付きの「温癒 Onyu Lounge」ができました。",
      "営業時間は9:00〜24:00（最終受付23:00）。入浴料金は大人・会員価格で平日1,100円／土日祝1,250円（税込）です。"
    ],
    "prefecture": "東京都",
    "publishedAt": "2026-11-29",
    "slug": "ofuro-no-ousama-hanakoganei-renewal-2026",
    "searchTitle": "おふろの王様 花小金井店のリニューアル｜2026年12月9日オープン、平日1,100円、黒湯と3種のサウナ",
    "sources": [
      {
        "label": "東京建物リゾート株式会社 プレスリリース「『おふろの王様 花小金井店』開業以来初の大規模リニューアル」（2026年11月27日）",
        "url": "https://prtimes.jp/main/html/rd/p/000000013.000169530.html"
      },
      {
        "label": "おふろの王様 花小金井店 店舗公式ページ",
        "url": "https://www.ousama2603.com/hanakoganei/"
      }
    ],
    "sourcesCheckedAt": "2026-11-29",
    "status": "published",
    "title": "開業以来初の大改造！ おふろの王様 花小金井店、黒湯と3種のサウナで12月9日リニューアルオープン",
    "updatedAt": "2026-11-29"
  },
  {
    "action": "いつでもサウナの公式サイトで料金と営業時間を確認し、2026年12月1日のグランドオープン以降に訪れてください。",
    "body": [
      {
        "text": "福島県福島市・飯坂温泉の入口に残る旧・福島銀行飯坂支店の建物が、サウナ施設「いつでもサウナ」として生まれ変わります。運営する株式会社ニタカの発表では、グランドオープンは2026年12月1日（火）で、11月26日から29日まではプレオープン期間と案内されました。舞台は、かつて地域の暮らしを支えてきた銀行の建物です。実際に使われていた金庫室がそのまま残されており、その金庫室をサウナ室として再活用する、全国でも類を見ない施設です。プロジェクトを立ち上げたのは、福島市出身の高橋勇飛さんです。近くに毎日でも通いたいと思える場所をつくりたいという思いから、銀行跡地に新たな交流の場をつくる挑戦が始まりました。",
        "type": "p"
      },
      {
        "text": "本物の金庫室がサウナ室に。2種類のストーブのダブル仕様",
        "type": "h2"
      },
      {
        "text": "施設の象徴が、旧銀行の金庫室を活用した「金庫室サウナ」です。分厚いコンクリートの壁と重い鉄の扉に囲まれた空間に、フィンランドのサウナブランド「HARVIA」のサウナストーブと、サウナメーカー「SAUNEA」のペレットストーブを導入しました。公式サイトでは、ペレットストーブは東北で初めての導入と案内されています。2種類のストーブを組み合わせるダブルストーブだからこそ実現できる高い熱量と安定した室温に、ペレットストーブ特有のやわらかく包み込むような熱が加わります。金庫室という建物そのものの特徴を取り壊さずに生かした点が、この施設ならではの設計です。",
        "type": "p"
      },
      {
        "text": "深さ140cmの水風呂と、飯坂温泉の源泉を引く浴室",
        "type": "h2"
      },
      {
        "text": "サウナの後に入る水風呂は、深さ140cmです。肩までではなく頭まで浸かれる深さで、全身をしっかり包み込み、サウナ後の余韻をより深く味わえる設計だと公式サイトは案内しています。浴室には飯坂温泉の源泉を引き、火照った体をこの土地の湯で締めくくれます。休憩の設備も充実しており、整い椅子は約30脚を用意しました。映像・香り・音・風の演出が時間ごとに移り変わるヒーリングルームと、4〜6人で利用できるコミュニティルームもあり、静かに過ごす時間と会話を楽しむ時間の両方を選べます。",
        "type": "p"
      },
      {
        "text": "料金は平日60分1,200円から。時間で選べる3コース",
        "type": "h2"
      },
      {
        "text": "料金は時間制で、平日は60分1,200円、90分1,500円、120分1,700円です。土日・祝日は60分1,300円、90分1,600円、120分1,800円で、延長は30分ごとに300円です。公式サイトの案内では、営業時間は平日12時から24時まで、休日は9時から24時までとされています。月1〜2回のペースでレディースDAYの開催も予定されています。所在地は福島県福島市飯坂町字若葉町6番1で、旧・福島銀行飯坂支店の建物です。無料駐車場があります。飯坂温泉街の入口という立地のため、サウナの前後に温泉街を歩いたり、地元のお店で食事をしたりする楽しみ方もできます。",
        "type": "p"
      },
      {
        "text": "プレオープンは11月29日まで。12月1日にグランドオープン",
        "type": "h2"
      },
      {
        "text": "いつでもサウナは2026年11月26日から29日までプレオープンを行い、12月1日（火）にグランドオープンする予定です。開業に先駆けて実施されたクラウドファンディングは11月25日に終了しました。「サウナへ行く」ではなく「飯坂へ行く」新しい理由をつくりたい、というのが施設の掲げる思いです。サウナを目的に訪れた人が温泉街を歩き、地元のお店で食事をし、旅館に泊まる。そんな新しい人の流れを、この場所から生み出したいとしています。銀行だった頃に人が集まり街の暮らしを支えてきた建物の役割を、今度はサウナという形で受け継ぐ挑戦に注目です。",
        "type": "p"
      },
      {
        "text": "支配人を務めるのは、プロジェクトを立ち上げた高橋勇飛さんです。「毎日でも通いたくなる場所」を目指し、関東や東海で暮らすうちに書き留めてきた「こうだったらいいのに」というサウナへの思いを、この施設の設計に落とし込んだと公式サイトは紹介しています。地元・福島市出身の28歳による挑戦です。",
        "type": "p"
      },
      {
        "caption": "いつでもサウナの概要（公式サイト・株式会社ニタカ プレスリリース）",
        "head": [
          "項目",
          "内容"
        ],
        "rows": [
          [
            "グランドオープン",
            "2026年12月1日（火）（プレオープン11月26日〜29日）"
          ],
          [
            "所在地",
            "福島県福島市飯坂町字若葉町6番1（旧・福島銀行飯坂支店）"
          ],
          [
            "サウナ",
            "金庫室サウナ（HARVIAストーブ＋SAUNEAペレットストーブ）"
          ],
          [
            "水風呂",
            "深さ140cm"
          ],
          [
            "料金（平日）",
            "60分1,200円／90分1,500円／120分1,700円"
          ],
          [
            "料金（土日・祝日）",
            "60分1,300円／90分1,600円／120分1,800円"
          ],
          [
            "営業時間",
            "平日12:00〜24:00／休日9:00〜24:00"
          ]
        ],
        "type": "table"
      }
    ],
    "category": "opening",
    "caution": "営業時間と料金は公式サイトの案内に基づきます。グランドオープン直後は変更になる場合があるため、訪れる前に公式サイトで最新の案内を確認してください。",
    "facilityIds": [
      "manual-fukushima-anytime-sauna"
    ],
    "heroAlt": "旧銀行の金庫室を活用した「いつでもサウナ」のイメージ（生成画像）",
    "lead": "福島・飯坂温泉の旧・福島銀行飯坂支店が、サウナ施設「いつでもサウナ」として2026年12月1日（火）にグランドオープンします。本物の金庫室をサウナ室に再活用し、深さ140cmの水風呂と飯坂温泉の源泉を備えた、銀行跡地ならではの施設です。",
    "points": [
      "2026年12月1日（火）にグランドオープン。プレオープンは11月26日〜29日です。所在地は福島県福島市飯坂町字若葉町6番1（旧・福島銀行飯坂支店）。",
      "金庫室サウナにはHARVIAのストーブとSAUNEAのペレットストーブ（公式サイトで東北初の導入と案内）の2種類を導入しました。",
      "水風呂は深さ140cm。浴室には飯坂温泉の源泉を引き、整い椅子は約30脚、ヒーリングルームとコミュニティルーム（4〜6人）も備えます。",
      "料金は平日60分1,200円／90分1,500円／120分1,700円、土日・祝日は各100円増し。延長は30分ごとに300円です。"
    ],
    "prefecture": "福島県",
    "publishedAt": "2026-11-29",
    "slug": "anytime-sauna-fukushima-iizaka-opening-2026",
    "searchTitle": "いつでもサウナの料金（福島・飯坂温泉）｜平日60分1,200円・90分1,500円、金庫室サウナ",
    "sources": [
      {
        "label": "いつでもサウナ 公式サイト",
        "url": "https://anytime-sauna.com/"
      },
      {
        "label": "株式会社ニタカ プレスリリース「福島・飯坂温泉の旧銀行がサウナに。『いつでもサウナ』2026年12月1日オープンへ」（PR TIMES配信）",
        "url": "https://www.mapion.co.jp/news/release/000000002.000192036-all/"
      }
    ],
    "sourcesCheckedAt": "2026-11-29",
    "status": "published",
    "title": "銀行の金庫室がサウナ室に！ 飯坂温泉「いつでもサウナ」が12月1日グランドオープン",
    "updatedAt": "2026-11-29"
  },
  {
    "action": "予約ページでプランの空き状況と定員を確認してください。男女各20名限定で、定員に達し次第販売終了です。",
    "body": [
      {
        "text": "一般社団法人加賀市観光交流機構は2026年11月16日、石川県加賀市・山代温泉の老舗旅館「吉田屋 山王閣」で、熱波師ユニット「しゃけのこ」とサウナの聖地「北欧」がコラボレーションするサウナイベントを開催すると発表しました。開催日は2026年11月30日（月）と12月1日（火）の2日間で、宿泊のお客様限定の特別プランです。石川県への「しゃけのこ」登場は初めてと案内されています。吉田屋山王閣の2か所のサウナで朝も夜も「しゃけのこ」によるアウフグースを楽しめ、夕食は「しゃけのこ」と「北欧」のトークやクイズ大会が楽しめる特別メニューのディナーショーが用意されます。プランは男女各20名限定で、定員に達し次第販売終了です。",
        "type": "p"
      },
      {
        "text": "「しゃけのこ」の2人と、「北欧」の菅支配人・たくぞうちゃんが来館",
        "type": "h2"
      },
      {
        "text": "「しゃけのこ」は、鮭山未菜美さんとのこのこ窪田さんの熱波師ユニットです。鮭山未菜美さんは「日本一予約が取れない熱波師」と紹介され、アウフグース世界大会日本選手権の団体部門で2022年・2024年・2025年に優勝しています。のこのこ窪田さんは同選手権で2024年に個人優勝、2025年に団体優勝、2026年に個人優勝を果たしました。ゲストとして、サウナブームの火つけ役「サ道」の舞台となったサウナの聖地「北欧」の菅支配人と、たくぞうちゃんも来館します。ここでしか聞けないサウナトークや、「北欧」と「加賀温泉郷サウナ部」のコラボ記念グッズのプレゼントもあります。",
        "type": "p"
      },
      {
        "text": "11月30日は17時からアウフグース、19時からディナーショー",
        "type": "h2"
      },
      {
        "text": "11月30日（月）のスケジュールは、17時からアウフグース（女性は1階大浴場内サウナで鮭山未菜美さん、男性は3階大浴場内サウナでのこのこ窪田さん）、18時からは男性3階大浴場内サウナで「しゃけのこ」によるアウフグースが行われます。19時からは3階宴会場で「しゃけのこ＆北欧ディナーショー」が開かれ、サウナトークやクイズ大会を楽しめます。夕食はこの日だけの特別メニューで、ビールなどのアルコールを含むフリードリンク（飲み放題）付きです。22時からは女性1階大浴場内サウナで、鮭山未菜美さんによる「おやすみロウリュ」が行われます。吉田屋山王閣のサウナは、1階大浴場内サウナ「無限の命」と3階大浴場内サウナ「森の幸」の2か所です。",
        "type": "p"
      },
      {
        "text": "12月1日は朝食の後に「おはようロウリュ」",
        "type": "h2"
      },
      {
        "text": "12月1日（火）は、7時から9時まで4階お食事処「和味」で和洋バイキングの朝食を取った後、9時から「おはようロウリュ」が行われます。会場は男性1階大浴場内サウナで、担当はのこのこ窪田さんです。プランの内容には、「しゃけのこ」によるアウフグース・ロウリュ、しゃけのこ＆北欧ディナーショー、「北欧」と「加賀温泉郷サウナ部」のコラボ記念グッズのプレゼント、「しゃけのこ」グッズの販売、コラボグッズの限定販売が含まれます。当日の状況によりプログラムや時間を変更する場合があると案内されています。",
        "type": "p"
      },
      {
        "text": "宿泊者限定・男女各20名。山代温泉の老舗旅館で受ける熱波",
        "type": "h2"
      },
      {
        "text": "このイベントは吉田屋 山王閣への宿泊が前提のプランで、日帰りでの参加はできません。定員は男女各20名で、定員に達し次第販売が終了します。加賀温泉郷・山代温泉の老舗旅館の2か所のサウナで、朝も夜も熱波を受けられる2日間です。日本を代表する熱波師の風と、サウナの聖地「北欧」のトークを同じ宿泊で楽しめる機会は限られます。参加を希望する場合は、予約ページでプランの空き状況を確認してください。",
        "type": "p"
      },
      {
        "text": "吉田屋 山王閣は、石川県加賀市山代温泉13-1にある旅館です。加賀温泉郷の一つである山代温泉にあり、1階と3階の大浴場にそれぞれサウナを備えています。今回のイベントは、その2か所のサウナを舞台に、夜のアウフグースから翌朝のロウリュまで、宿泊の時間全体を使って楽しむ構成になっています。",
        "type": "p"
      },
      {
        "caption": "「しゃけのこ×北欧×吉田屋山王閣」イベントの概要（加賀市観光交流機構 プレスリリース）",
        "head": [
          "項目",
          "内容"
        ],
        "rows": [
          [
            "開催日",
            "2026年11月30日（月）・12月1日（火）"
          ],
          [
            "会場",
            "吉田屋 山王閣（石川県加賀市・山代温泉）"
          ],
          [
            "対象",
            "宿泊のお客様限定（男女各20名限定）"
          ],
          [
            "出演",
            "しゃけのこ（鮭山未菜美・のこのこ窪田）、「北欧」菅支配人・たくぞうちゃん"
          ],
          [
            "11月30日",
            "17:00 アウフグース／19:00 ディナーショー／22:00 おやすみロウリュ"
          ],
          [
            "12月1日",
            "7:00〜9:00 朝食／9:00 おはようロウリュ"
          ]
        ],
        "type": "table"
      }
    ],
    "category": "event",
    "caution": "宿泊者限定のプランです。男女各20名限定で、定員に達し次第販売終了となります。当日の状況によりプログラムや時間が変更になる場合があります。",
    "facilityIds": [
      "st-ishikawa-4770"
    ],
    "heroAlt": "吉田屋 山王閣で開かれる「しゃけのこ×北欧」サウナイベントのイメージ（生成画像）",
    "lead": "石川県加賀市・山代温泉の老舗旅館「吉田屋 山王閣」で、熱波師ユニット「しゃけのこ」とサウナの聖地「北欧」がコラボするサウナイベントが、2026年11月30日（月）と12月1日（火）に開かれます。宿泊者限定・男女各20名の特別プランです。",
    "points": [
      "開催日は2026年11月30日（月）・12月1日（火）。吉田屋 山王閣の宿泊のお客様限定で、男女各20名限定（定員に達し次第販売終了）です。",
      "「しゃけのこ」は鮭山未菜美さんとのこのこ窪田さんのユニット。ゲストに「北欧」の菅支配人・たくぞうちゃんも来館します。",
      "11月30日は17時からアウフグース、19時から特別メニューのディナーショー（フリードリンク付き）、22時から「おやすみロウリュ」を行います。",
      "12月1日は7時〜9時の朝食の後、9時から「おはようロウリュ」。コラボ記念グッズのプレゼントやグッズ販売もあります。"
    ],
    "prefecture": "石川県",
    "publishedAt": "2026-11-29",
    "slug": "shakenoko-hokuo-yoshidaya-sannoukaku-2026",
    "searchTitle": "吉田屋山王閣の宿泊限定サウナイベントの日程｜2026年11月30日17時アウフグース、12月1日おはようロウリュ",
    "sources": [
      {
        "label": "一般社団法人加賀市観光交流機構 プレスリリース「しゃけのこ×北欧×吉田屋山王閣 加賀温泉郷の老舗旅館で新感覚サウナイベント開催！」（2026年11月16日）",
        "url": "https://prtimes.jp/main/html/rd/p/000000128.000076294.html"
      },
      {
        "label": "一般社団法人加賀市観光交流機構 公式サイト",
        "url": "https://kaga-kikou.jp/"
      }
    ],
    "sourcesCheckedAt": "2026-11-29",
    "status": "published",
    "title": "熱波師「しゃけのこ」と聖地「北欧」が山代温泉に集結！ 吉田屋 山王閣で11月30日から宿泊限定イベント",
    "updatedAt": "2026-11-29"
  },
  {
    "slug": "gachisauna-yamagata-opening-2026",
    "searchTitle": "本気サウナ（山形市嶋北）のオープン｜2026年12月19日、60分900円から、薪火の大型ストーブ",
    "status": "published",
    "category": "opening",
    "title": "600kgの石を薪で熱する“本気”のサウナ、山形に12月19日誕生！ 毎日先着100名に次回60分無料券",
    "lead": "山形市嶋北に、薪火の大型ストーブと600kgのサウナストーンを備えた都市型サウナ「本気サウナ（ガチサウナ）」が、2026年12月19日（土）にオープンする予定です。通常営業は男性専用、料金は60分900円から。12月31日までは毎日先着100名に次回60分無料券が配られます。",
    "publishedAt": "2026-11-30",
    "updatedAt": "2026-11-30",
    "prefecture": "山形県",
    "facilityIds": [
      "manual-yamagata-gachisauna"
    ],
    "points": [
      "オープン予定は2026年12月19日（土）。山形市嶋北2丁目5-77、共用駐車場57台、年中無休・予約不要です。",
      "薪火の大型ストーブが600kgの石を温め、定員28名・約95℃のサウナ室「FIRE WOOD」をつくります。水風呂は9℃と15℃の2槽です。",
      "料金は60分900円・90分1,200円・120分1,500円・フリー2,000円（いずれも税込）。アウフグースは毎日・毎時00分に無料で開催されます。",
      "12月19日〜31日は毎日先着100名に次回60分無料券を配布（利用は2027年1月1日〜2月28日の平日）。期間中は毎日9:00〜25:00営業です。"
    ],
    "body": [
      {
        "type": "p",
        "text": "山形市嶋北に、都市型の薪火サウナ「本気サウナ」が2026年12月19日（土）にオープンする予定です。「本気」と書いて「ガチ」と読むこの施設は、薪を燃やす大型ストーブと600kgのサウナストーンを看板に掲げる、通常営業は男性専用のサウナです。公式サイトでは「サウナに本気で向き合いたい人にも、はじめてで何もわからない人にも」と案内され、仕事帰りに立ち寄れる都市型の立地で、炎のゆらぎと石の熱に包まれる時間を用意するとしています。オープン日は変更になる場合があると明記されています。"
      },
      {
        "type": "h2",
        "text": "薪火の大型ストーブがつくる、約95℃・定員28名のサウナ室"
      },
      {
        "type": "p",
        "text": "サウナ室「FIRE WOOD」は定員28名です。薪火の大型ストーブが600kgの石をじっくり温め、約95℃のサウナ室をつくります。石に水を注ぐロウリュで蒸気が室を満たし、熱波師が熱風を送るアウフグース（熱波）を毎日開催します。開催は毎時00分で、参加は無料です。熱波師は4名が所属し、サウナランド浅草の元支配人で、「SAUNACHELIN（サウナシュラン）2022」に選ばれた当時の支配人「浅草の風神」も熱波師として加わると案内されています。お昼時と夕飯時には、熱波のない「ノー熱波タイム」もあります。"
      },
      {
        "type": "h2",
        "text": "水風呂は9℃のシングルと15℃の2槽、休憩は3つの空間から"
      },
      {
        "type": "p",
        "text": "水風呂は2槽あります。9℃で2〜3人が入れるシングルの「鼓動」と、15℃で7〜8人が入れる「明鏡止水」です。体調や好みに合わせて水温を選べます。休憩スペースは25席で、宇宙をイメージした「the GALAXY」、香りにつつまれる「the MELLOW」、森や鳥のさえずりを感じる「the EDEN」という3つの空間から、気分に合わせて選べます。薪火の熱、2つの水温の水風呂、3つの休憩空間と、選べる要素が多いのがこの施設の組み立てです。"
      },
      {
        "type": "h2",
        "text": "料金は60分900円から。120分とフリーはドリンク飲み放題込み"
      },
      {
        "type": "p",
        "text": "料金はすべて税込で、60分900円、90分1,200円、120分1,500円、時間無制限のフリー2,000円です。ドリンク飲み放題プラン（デトックスウォーター、ポカリ、ほうじ茶）は60分と90分では＋150円で、120分とフリーには含まれます。小学生から中学生までは半額、高校生以上は大人料金です。営業時間は平日13:00〜25:00、土日・祝日は9:00〜25:00で年中無休、予約は不要です。アメニティは無料、レンタルタオルは有料です。"
      },
      {
        "type": "h2",
        "text": "オープン特典は毎日先着100名に無料券、段位カードもスタート"
      },
      {
        "type": "p",
        "text": "グランドオープン特典として、12月19日から31日までは毎日、利用した先着100名に次回60分無料券が配られます。無料券が使えるのは2027年1月1日から2月28日までの平日で、配布も利用も1人1枚までです。この期間は毎日9:00〜25:00の営業です。あわせて、来店ごとにスタンプが貯まる「ガチサウナー」のカードも12月19日から来店者全員に配られ、6個貯めると次の段位「レッド」へ昇格します。2027年1月からは、貸し切りプラン（アウフグース3回付き、2時間30分で20,000円から）も始まる予定です。"
      },
      {
        "type": "p",
        "text": "本気サウナは山形市嶋北2丁目5-77にあり、共用駐車場は57台です。通常営業は男性専用ですが、貸し切りなら女性グループや男女混合でも利用できます（水着が必須です）。レディースデーも企画中と案内されています。内容は開業準備の状況により変更になる場合があるため、出かける前に公式サイトで最新の案内を確認してください。"
      },
      {
        "type": "table",
        "caption": "「本気サウナ」の概要（施設公式サイト）",
        "head": [
          "項目",
          "内容"
        ],
        "rows": [
          [
            "開業予定日",
            "2026年12月19日（土）※変更になる場合があります"
          ],
          [
            "所在地",
            "山形県山形市嶋北2丁目5-77（共用駐車場57台）"
          ],
          [
            "サウナ室",
            "薪火の大型ストーブ、約95℃、定員28名、サウナストーン600kg"
          ],
          [
            "水風呂",
            "9℃（シングル）と15℃の2槽"
          ],
          [
            "料金",
            "60分900円／90分1,200円／120分1,500円／フリー2,000円（税込）"
          ],
          [
            "営業時間",
            "平日13:00〜25:00、土日・祝日9:00〜25:00（12月19〜31日は毎日9:00〜25:00）、年中無休"
          ]
        ]
      }
    ],
    "caution": "通常営業は男性専用です（貸し切りは2027年1月からで、女性グループや男女混合でも利用できますが水着が必須です）。オープン日や内容は開業準備の状況により変更になる場合があります。未就学児は利用できません。",
    "action": "予約は不要です。オープン日は変更になる場合があるため、出かける前に公式サイトで最新の案内を確認してください。",
    "statusNote": "単一の公式情報源（施設公式サイト）に基づく記事です。開業前の施設のため、内容は変更になる場合があります。",
    "sources": [
      {
        "label": "本気サウナ 公式サイト",
        "url": "https://gachisauna.netlify.app/"
      }
    ],
    "sourcesCheckedAt": "2026-11-30",
    "heroAlt": "山形市にオープン予定の薪火サウナ「本気サウナ」のイメージ（生成画像）"
  },
  {
    "slug": "kusuriya-gokurakuyu-rakuspa-2nd-2026",
    "searchTitle": "薬屋の湯（極楽湯・RAKU SPAのコラボ）｜2026年12月10日〜2027年1月5日、馬閃の湯は1月4〜5日",
    "status": "published",
    "category": "event",
    "title": "『薬屋のひとりごと』×極楽湯・RAKU SPA「薬屋の湯」、コラボ風呂は5種を順番に――最後は1月4〜5日の馬閃の湯",
    "lead": "『薬屋のひとりごと』×極楽湯・RAKU SPAの「薬屋の湯」（第2弾）は、2026年12月10日から2027年1月5日まで9店舗で開催中です。コラボ風呂は5種類を順番に実施し、2026年12月28日時点で残るのは2027年1月4日（月）〜5日（火）の「馬閃の湯」だけです。風呂を行うのは7店舗で、東京RAKU CAFE 池袋2号店と大阪RAKU CAFE 心斎橋2号店では実施しません。",
    "publishedAt": "2026-11-30",
    "updatedAt": "2026-12-28",
    "prefecture": "全国",
    "facilityIds": [
      "si-646",
      "si-1357",
      "manual-tokyo-gokurakuyu-tama",
      "si-2206",
      "si-707",
      "shiga-user-elefe9"
    ],
    "eventEndDate": "2027-01-05",
    "points": [
      "開催期間は2026年12月10日（木）〜2027年1月5日（火）。極楽湯・RAKU SPAグループ9店舗（コラボ風呂の7店舗＋RAKU CAFE 2店舗）で開催されます。",
      "コラボ風呂の日程は、猫猫の湯12/10〜12、羅半の湯12/13〜15、壬氏の湯12/18〜20、陸孫の湯12/25〜27、馬閃の湯2027年1/4〜5（特設サイト）。12月28日時点で残るのは馬閃の湯のみ。",
      "企画は全8種。キャラクターをイメージしたコラボ風呂5種類、猫猫の録り下ろしボイスによる館内放送（1時間ごと）などが行われます。",
      "店舗でコラボグッズを2,000円（税込）購入ごとに、オリジナルデザインのクリアカードをランダムで1枚プレゼント（無くなり次第終了）。",
      "オンラインショップでのグッズ販売は12月10日12時〜2027年1月11日（月・祝）。入館時に買えるプラスセットでは限定マフラータオルがランダムで渡されます。"
    ],
    "body": [
      {
        "type": "p",
        "text": "株式会社極楽湯ホールディングスは、子会社の株式会社極楽湯と株式会社GK Marketingが、アニメ『薬屋のひとりごと』とのコラボキャンペーン第2弾「薬屋の湯」を、2026年12月10日（木）から極楽湯・RAKU SPAグループで開催すると発表しました。第1弾に続くコラボで、開催は9店舗、期間は2027年1月5日（火）までです。猫猫たちをイメージしたコラボ風呂や、録り下ろしボイスの館内放送など、全8種の企画が用意されます。"
      },
      {
        "type": "h2",
        "text": "第2弾「薬屋の湯」は9店舗、企画は全8種"
      },
      {
        "type": "p",
        "text": "企画は、プラスセットの販売、コラボグッズの販売、コラボメニューの販売、コラボ風呂、コラボ装飾、ARフォトフレーム、Xキャンペーン、オリジナル館内放送の8種です。開催店舗は9店舗です。特設サイトによると、コラボ風呂の対象は極楽湯 多賀城店（宮城）、極楽湯 羽生温泉（埼玉）、極楽湯 多摩センター店（東京）、RAKU SPA BAY 横浜（神奈川、小学生以上の入館）、RAKU SPA Cafe 浜松（静岡）、極楽湯 松崎店（新潟）、極楽湯 彦根店（滋賀）の7店舗で、東京RAKU CAFE 池袋2号店と大阪RAKU CAFE 心斎橋2号店では風呂を実施しません。関連施設として挙げたのは、このうちサ印帳に収録のある6店舗（浜松を除く）です。『薬屋のひとりごと』はシリーズ全世界累計5,700万部を突破した作品で、TVアニメ第3期が2026年10月から放送中、劇場版は2026年12月11日（金）公開と案内されています。"
      },
      {
        "type": "h2",
        "text": "コラボ風呂は5種類、猫猫の館内放送は1時間ごと"
      },
      {
        "type": "table",
        "caption": "コラボ風呂5種類の実施日程（コラボ特設サイト、2026年12月28日確認）",
        "head": [
          "コラボ風呂",
          "実施日",
          "12月28日時点"
        ],
        "rows": [
          [
            "猫猫の湯",
            "12月10日（木）〜12日（土）",
            "終了"
          ],
          [
            "羅半の湯",
            "12月13日（日）〜15日（火）",
            "終了"
          ],
          [
            "壬氏の湯",
            "12月18日（金）〜20日（日）",
            "終了"
          ],
          [
            "陸孫の湯",
            "12月25日（金）〜27日（日）",
            "終了"
          ],
          [
            "馬閃の湯",
            "2027年1月4日（月）〜5日（火）",
            "これから"
          ]
        ]
      },
      {
        "type": "p",
        "text": "特設サイトの注意事項では、コラボ風呂の利用には入館受付が必要で、整理券が配られる日があります。整理券は先着順ではなく番号がランダムで、再発行や譲渡はできません。入館受付前は屋外で待つ場合があり、脱衣所と浴場は撮影禁止です。店舗ごとに収容人数が違い、入場制限がかかることもあります。浴室の設置は各店舗の開店時間からとされています。"
      },
      {
        "type": "p",
        "text": "コラボ風呂は、各キャラクターをイメージした5種類が登場します。浴室には特別にデザインしたタペストリーが装飾されます（RAKU CAFEでは実施されません）。館内放送は、猫猫による録り下ろしのオリジナルボイスで、1時間ごとに放送されます。館内にはオリジナルイラストのパネルやのぼりなどのコラボ装飾も並び、開催店舗内限定で、スマートフォンのカメラでミニキャラと一緒に記念撮影ができるARフォトフレームも登場します。"
      },
      {
        "type": "h2",
        "text": "プラスセットで限定マフラータオル、グッズ特典は2,000円ごと"
      },
      {
        "type": "p",
        "text": "入館時に「入館料金＋薬屋のひとりごとプラスセット」を購入すると、オリジナルイラストを使ったコラボ限定のマフラータオルがランダムで渡されます。コラボグッズは店舗のほか、12月10日（木）12時から2027年1月11日（月・祝）までオンラインショップ（GK Store）でも販売されます。店舗限定の特典として、店舗でコラボグッズを2,000円（税込）購入ごとに、オリジナルデザインのクリアカードがランダムで1枚渡されます（無くなり次第終了。プラスセットとオンラインショップでの購入は対象外です）。コラボメニューを注文すると、オリジナルコースターがランダムでプレゼントされます。"
      },
      {
        "type": "h2",
        "text": "Xキャンペーンでイラストカードと抽選券。詳細は特設サイトで確認を"
      },
      {
        "type": "p",
        "text": "Xキャンペーンでは、極楽湯／RAKU SPAとGK Marketingの公式Xアカウントをフォローし、ハッシュタグ「#薬屋の湯」をつけてコラボにまつわる内容を投稿して店舗の受付で提示すると、コラボオリジナルデザインのイラストカードと、コラボ装飾（のぼり・タペストリー）が当たる抽選券がプレゼントされます。グッズや景品には個数制限が設けられる場合があり、記載の内容は予告なく変更になる場合があると案内されています。各コラボの詳細と注意事項、対象店舗はコラボ特設サイトで確認してください。"
      },
      {
        "type": "table",
        "caption": "「薬屋の湯」コラボキャンペーン第2弾の概要（極楽湯ホールディングス プレスリリース）",
        "head": [
          "項目",
          "内容"
        ],
        "rows": [
          [
            "開催期間",
            "2026年12月10日（木）〜2027年1月5日（火）"
          ],
          [
            "開催店舗",
            "極楽湯・RAKU SPAグループ9店舗"
          ],
          [
            "企画",
            "全8種（プラスセット、グッズ、メニュー、コラボ風呂、装飾、ARフォトフレーム、Xキャンペーン、館内放送）"
          ],
          [
            "コラボ風呂",
            "キャラクターをイメージした5種類"
          ],
          [
            "館内放送",
            "猫猫の録り下ろしボイスを1時間ごとに放送"
          ],
          [
            "グッズ購入特典",
            "店舗で2,000円（税込）購入ごとにクリアカードをランダムで1枚"
          ],
          [
            "オンライン販売",
            "2026年12月10日12時〜2027年1月11日（月・祝）"
          ]
        ]
      }
    ],
    "caution": "コラボ風呂は5種類を日程ごとに入れ替えるため、行く日の風呂が見たいものか特設サイトで確かめてください。営業時間・休館日は店舗ごとに違い、年末年始は各店舗のサイトで確認が必要です。内容は予告なく変更・中止になる場合があります。",
    "action": "残る馬閃の湯（2027年1月4日〜5日）を見たい人は、風呂を実施する7店舗のうち行ける店の営業時間を確かめ、整理券の有無に備えて開店前に着く計画にしてください。",
    "sources": [
      {
        "label": "株式会社極楽湯ホールディングス プレスリリース「アニメ『薬屋のひとりごと』×極楽湯・RAKU SPAコラボキャンペーン第2弾を12月10日(木)より開催！」（2026年11月18日）",
        "url": "https://prtimes.jp/main/html/rd/p/000000284.000108434.html"
      },
      {
        "label": "アニメ『薬屋のひとりごと』×極楽湯・RAKU SPA コラボ特設サイト",
        "url": "https://rakuspa.com/kusuriyanohitorigoto2/"
      }
    ],
    "sourcesCheckedAt": "2026-12-28",
    "heroAlt": "極楽湯・RAKU SPAで開催される『薬屋のひとりごと』コラボ「薬屋の湯」のイメージ（生成画像）"
  },
  {
    "slug": "manyo-numazu-december-events-2026",
    "searchTitle": "沼津・湯河原温泉 万葉の湯の12月イベントと年末年始｜ゆず湯は12月19日・20日・22日、12月31日〜1月3日は土日祝料金",
    "status": "published",
    "category": "event",
    "title": "歳末謝恩祭は宝くじとゆず湯で！ 万葉の湯・沼津館の12月はアロマアウフグースからビンゴ大会まで全部入り",
    "lead": "沼津・湯河原温泉 万葉の湯が12月のイベント情報を公開しました。入館時にもらえる万葉宝くじ（配布は12月13日まで）、男性限定のアロマアウフグース（12月5日・12日）、冬至のゆず湯（12月19日・20日・22日）など、歳末謝恩祭の企画が並びます。年末年始は2026年12月31日（木）〜2027年1月3日（日）が特別期間で、料金は土日祝料金になります（公式サイトで2026年12月29日に確認）。",
    "publishedAt": "2026-11-30",
    "updatedAt": "2026-12-29",
    "prefecture": "静岡県",
    "facilityIds": [
      "manual-shizuoka-manyo-numazu"
    ],
    "eventEndDate": "2026-12-23",
    "points": [
      "万葉宝くじは2026年12月1日〜13日、入館時に1人1枚配布。当選発表は12月25日（金）です。同じ期間、お子様入館料550円とゲームコイン1枚プレゼントもあります。",
      "男性限定のアロマアウフグースは12月5日（土）・12日（土）の17時30分と18時30分、男性ドライサウナで開催。西浦みかんと静岡茶の天然原料のブレンドアロマを使います。",
      "ゆず湯は12月19日（土）・20日（日）・22日（火）の10時〜20時、ひのき露天風呂で。12月13日には歳末ビンゴ大会も開かれます。",
      "健康プログラム（美容ストレッチ12月7日、芸人健康体操60 12月13日、チェアヨガ12月23日）は事前予約制です。"
    ],
    "body": [
      {
        "type": "p",
        "text": "沼津・湯河原温泉 万葉の湯（静岡県沼津市）は、2026年12月のイベント情報を公式サイトで公開しました。歳末謝恩祭として、入館時にもらえる「万葉宝くじ」、お子様入館料550円の企画、男性限定のアロマアウフグース、冬至のゆず湯、ステージイベントとビンゴ大会、健康プログラムまで、12月1日から23日にかけて企画が並びます。ページの掲載は2026年11月23日で、11月29日に更新されています。"
      },
      {
        "type": "h2",
        "text": "万葉宝くじとお子様入館料550円は12月13日まで"
      },
      {
        "type": "p",
        "text": "沼津館限定の「万葉宝くじ」は、期間中に入館すると1人1枚プレゼントされます。配布期間は2026年12月1日（火）から12月13日（日）までで、当選発表は12月25日（金）です。空くじ5枚で粗品がもらえるWチャンスもあります。同じ期間、お子様入館料550円とゲームコイン1枚プレゼントの企画も行われます。対象は3歳から小学生以下のお子様で、入館は保護者の同伴が必要です（深夜3時以降は別途入館料がかかります）。宝くじの配布もお子様企画も12月13日までで、歳末謝恩祭の前半に集中しています。12月前半に行く場合は、この2つの企画が重なる期間です。"
      },
      {
        "type": "h2",
        "text": "アロマアウフグースは12月5日・12日、男性ドライサウナで"
      },
      {
        "type": "p",
        "text": "男性限定のアロマアウフグースは、2026年12月5日（土）と12月12日（土）に、男性ドライサウナで17時30分と18時30分の2回ずつ開催されます。高橋健次さんによるイベントで、静岡の西浦みかんと静岡茶の天然原料のみを使用したブレンドアロマが使われます。同じ両日の19時からは、キッズコーナーでキッズイベント「ボールプールde宝探し」も開かれます。サウナの熱波と子どもの宝探しが同じ日に重なる構成です。大人はサウナ、子どもは宝探しと、家族で来てもそれぞれの楽しみがある日になっています。"
      },
      {
        "type": "h2",
        "text": "冬至はゆず湯。12月19日・20日・22日に、ひのき露天風呂で"
      },
      {
        "type": "p",
        "text": "「冬至は万葉で！」のゆず湯は、2026年12月19日（土）、20日（日）、22日（火）の3日間、10時から20時まで、ひのき露天風呂で楽しめます。12月22日が冬至です。ステージ企画も多く、12月6日（日）19時からは伊倉啓太さんのミニライブと抽選会、12月13日（日）は14時から佐藤兄弟。とAquaPopのスペシャルエンタメステージ、14時40分頃から歳末ビンゴ大会（ビンゴカードは当日入館時に配布、3歳以上限定）、19時からはジャグリング＆マジックショーが開かれます。"
      },
      {
        "type": "h2",
        "text": "健康プログラムは事前予約制。美容ストレッチ、体操、チェアヨガ"
      },
      {
        "type": "p",
        "text": "万葉健康促進プロジェクトとして、女性限定の美容ストレッチが12月7日（月）15時から16時、芸人健康体操60が12月13日（日）16時から17時、チェアヨガが12月23日（水）15時から16時に開かれます。3コースとも事前予約制で、公式ページの予約フォームから申し込みます。お風呂とサウナだけでなく、体を動かすプログラムまで館内で完結するのが、今回の12月イベントの特徴です。沼津・湯河原温泉 万葉の湯は沼津市岡宮1208-1にあり、電話は055-927-4126です。企画ごとに日程と対象が違うため、出かける前に公式ページの12月イベント情報で当日の内容を確認してください。"
      },
      {
        "type": "h2",
        "text": "年末年始は12月31日〜1月3日が特別期間、土日祝料金"
      },
      {
        "type": "p",
        "text": "公式サイトの「2026年末年始特別期間のご案内」（2026年12月1日掲載）によると、2026年12月31日（木）から2027年1月3日（日）は「当社指定特別期間」で、入館料は土日祝日料金になります。館内施設の料金や内容にも一部変更があり、具体的な金額は公式の案内画像で確かめる必要があります。営業は年末年始も24時間で休まず行うと案内されていますが、施設メンテナンスなどによる臨時休館の場合があります。12月26日掲載の「2026-2027 年末年始イベントのお知らせ」には年越しそば（12月31日11時30分〜、いなり付きとろろそば980円）、元日15時からのぜんざい振る舞い、1月1日〜3日12時からの甘酒振る舞いが載っています。12月の万葉宝くじは、当選番号が12月25日に公式サイトで発表され、景品の交換は2027年1月4日（月）から1月31日（日）まで、沼津館のフロントです。1月の企画は公式の「2027年1月イベント情報」（12月24日掲載）で、1月16日の高橋建次さんによる男性限定アロマアウフグースや、1月31日のビンゴ大会などが案内されています。"
      },
      {
        "type": "table",
        "caption": "万葉の湯 沼津館 12月イベントの概要（施設公式サイト）",
        "head": [
          "項目",
          "内容"
        ],
        "rows": [
          [
            "万葉宝くじ",
            "配布 2026年12月1日〜13日（入館時1人1枚）、当選発表 12月25日"
          ],
          [
            "お子様企画",
            "入館料550円＋ゲームコイン1枚、12月1日〜13日、対象は3歳〜小学生以下"
          ],
          [
            "アロマアウフグース",
            "12月5日・12日、17時30分〜／18時30分〜、男性ドライサウナ（男性限定）"
          ],
          [
            "ゆず湯",
            "12月19日・20日・22日、10時〜20時、ひのき露天風呂"
          ],
          [
            "歳末ビンゴ大会",
            "12月13日、エンタメステージ14時〜、ビンゴ14時40分頃〜"
          ],
          [
            "健康プログラム",
            "美容ストレッチ12月7日／芸人健康体操60 12月13日／チェアヨガ12月23日（事前予約制）"
          ]
        ]
      }
    ],
    "caution": "企画ごとに開催日と対象が異なります。お子様企画は保護者の同伴が必要です。最新の内容は公式ページの12月イベント情報で確認してください。",
    "action": "公式ページで当日のイベントを確認してから出かけてください。健康プログラムは事前予約制のため、参加したい場合は先に予約フォームから申し込んでください。",
    "sources": [
      {
        "label": "沼津・湯河原温泉 万葉の湯 公式サイト「12月イベント情報」（2026年11月23日掲載）",
        "url": "https://www.manyo.co.jp/numazu/event2026-12/"
      },
      {
        "label": "沼津・湯河原温泉 万葉の湯 公式サイト",
        "url": "https://www.manyo.co.jp/numazu/"
      },
      {
        "label": "沼津・湯河原温泉 万葉の湯 公式サイト「2026年末年始特別期間のご案内」「2026-2027 年末年始イベントのお知らせ」「万葉宝くじ当選番号」「2027年1月イベント情報」",
        "url": "https://www.manyo.co.jp/numazu/tokubetukikan2026-12/"
      }
    ],
    "sourcesCheckedAt": "2026-12-29",
    "heroAlt": "万葉の湯 沼津館の12月イベント、ゆず湯とアウフグースのイメージ（生成画像）"
  },
{
  "slug": "kinnokame-8am-open-december-2026",
  "searchTitle": "生姜サウナ 金の亀（赤坂）の営業時間変更｜2026年12月1日から全日8時オープン",
  "status": "published",
  "category": "event",
  "title": "朝ウナが毎日になる！ 赤坂「金の亀」が12月1日から全日8時オープン、毎朝1鍋限定で「赤サミソ」無料",
  "lead": "生姜サウナ「金の亀」（東京都港区赤坂）が、2026年12月1日から全日8時オープンに営業時間を変更しました。これまで9時開店だった月・火・木も8時から入れるようになり、12月のスペシャル特典として毎朝1鍋限定で「赤サミソ」が無料提供されます。",
  "publishedAt": "2026-12-01",
  "updatedAt": "2026-12-01",
  "prefecture": "東京都",
  "facilityIds": [
    "si-tokyo-63706"
  ],
  "points": [
    "営業時間の変更は2026年12月1日から。月・火・木・金・土・日・祝は8時〜23時30分（最終受付22時30分）です。",
    "毎週水曜日のレディースデイは8時〜23時（最終受付22時）で、水曜日以外は男性専用、水曜日は女性専用です。",
    "これまでの営業時間は月・火・木が9時開店だったため、対象の曜日は開店が1時間早まります。",
    "12月のスペシャル特典は、毎朝1鍋限定で「赤サミソ」の無料提供。白サミソとの味比べができます。"
  ],
  "body": [
    {
      "type": "p",
      "text": "生姜サウナ「金の亀」（東京都港区赤坂）は、2026年12月1日から営業時間を全日8時オープンに変更しました。施設公式サイトが2026年11月29日に「【営業時間変更】2026年12月1日より全日8時オープンになります！」と発表しています。これまで曜日によって9時開店だった時間帯がそろい、朝からサウナに入る「朝ウナ」が曜日を問わず選べるようになりました。あわせて、朝イチ限定の特典も用意されています。"
    },
    {
      "type": "h2",
      "text": "新しい営業時間は全日8時から。水曜日だけ閉店が23時"
    },
    {
      "type": "p",
      "text": "2026年12月1日からの営業時間は、月・火・木・金・土・日・祝日が8時から23時30分までで、最終受付は22時30分です。毎週水曜日はレディースデイで、8時から23時まで、最終受付は22時です。レディースデイの日は23時閉店になる点が、ほかの曜日と違います。金の亀は水曜日以外の毎日が男性専用、毎週水曜日がレディースデイという利用区分で、水曜日は女性が利用する日です。行く曜日によって対象と閉店時刻が変わるため、出かける前に曜日を確認してください。"
    },
    {
      "type": "h2",
      "text": "月・火・木は開店が1時間早く。朝の使い方が広がる変更"
    },
    {
      "type": "p",
      "text": "変更前の営業時間は、公式サイトのご利用案内では月・火・木が9時から23時30分、水曜が8時から23時、金・土・日・祝日が8時から23時30分でした。今回の変更で、9時開店だった月・火・木も8時開店にそろいました。平日の仕事前や、休日の朝の早い時間に1セットだけ入るといった使い方が、曜日を問わずできるようになります。開店直後は混雑の程度が日によって変わるため、時間に余裕を持って訪れるのがおすすめです。最終受付は通常日が22時30分、水曜日が22時で、夜の利用でも受付時刻は従来の区分のままです。"
    },
    {
      "type": "h2",
      "text": "12月の特典は毎朝1鍋限定「赤サミソ」無料。白サミソと味比べ"
    },
    {
      "type": "p",
      "text": "12月のスペシャル特典として、毎朝1鍋限定で「赤サミソ」が無料で提供されます。公式発表は「ぜひ、赤サミソと白サミソの味比べをお楽しみください」と案内しています。1鍋限定のため、朝の早い時間ほど出合える可能性が高い特典です。金の亀は生姜焼き定食専門店が生み出した生姜サウナで、高知県日高村の国産生姜を使った生姜水出しロウリュ、生姜入りの水風呂、ヒマラヤ岩塩ブロックを埋め込んだサウナ室などが特徴です。サ飯には生姜焼き定食も提供されています。朝のサウナと生姜の組み合わせを、開店直後の時間帯にまとめて楽しめるのが今回の変更のポイントです。 高知県日高村の生姜は、奇跡の清流と呼ばれる仁淀川の水で育てられ、ずっしり重く、鼻に抜ける香りと辛味が強いことが、公式サイトの施設紹介で特徴として挙げられています。生姜は直送され、ロウリュの水や水風呂にも使われるため、香りまで含めて生姜を楽しめる構成です。"
    },
    {
      "type": "h2",
      "text": "赤坂の生姜サウナ。水曜日はレディースデイという区分も確認を"
    },
    {
      "type": "p",
      "text": "金の亀は東京都港区赤坂4-2-4、赤坂LeeBLDの2階と3階にある、サウナと水風呂に特化した施設で、温かいお風呂などの温浴施設はありません。施設の案内では、サウナそのものと、ととのうことに集中できるコンテンツとして、岩塩ブロックサウナ、生姜水出しロウリュ、生姜もみ出し水風呂、ととのい森林浴スペース、生姜焼き定食のサ飯の5つが紹介されています。12月1日からは全日8時オープンです。 平日の朝は仕事前の短時間利用、休日の朝はゆっくり複数セットというように、同じ8時開店でも曜日に応じて使い方を選べます。朝イチ限定の特典は12月のスペシャル特典として案内されているため、12月中に朝の利用を考えている人は、公式サイトのニュースで最新の案内を確認してから出かけてください。"
    },
    {
      "type": "table",
      "caption": "金の亀 2026年12月1日からの営業時間（施設公式サイト）",
      "head": [
        "区分",
        "営業時間"
      ],
      "rows": [
        [
          "月・火・木・金・土・日・祝",
          "8時〜23時30分（最終受付22時30分）"
        ],
        [
          "水曜日（レディースデイ）",
          "8時〜23時（最終受付22時）"
        ],
        [
          "利用区分",
          "水曜日以外は男性専用、毎週水曜日はレディースデイ"
        ],
        [
          "12月の特典",
          "毎朝1鍋限定で「赤サミソ」を無料提供"
        ]
      ]
    }
  ],
  "caution": "水曜日はレディースデイで閉店が23時です。「赤サミソ」の無料提供は毎朝1鍋限定です。最新の営業時間は公式サイトのニュースとご利用案内で確認してください。",
  "action": "朝の利用は8時開店に合わせて計画してください。水曜日に行く場合はレディースデイの区分と22時の最終受付を確認してから出かけてください。",
  "sources": [
    {
      "label": "生姜サウナ「金の亀」公式サイト「【営業時間変更】2026年12月1日より全日8時オープンになります！」（2026年11月29日掲載）",
      "url": "https://kinnokame.com/news/information/1020/"
    },
    {
      "label": "生姜サウナ「金の亀」公式サイト（ご利用案内・施設案内）",
      "url": "https://kinnokame.com/"
    }
  ],
  "sourcesCheckedAt": "2026-12-01",
  "heroAlt": "赤坂の生姜サウナ「金の亀」の朝サウナのイメージ（生成画像）"
},
{
  "slug": "spa-eas-guest-aufguss-december-2026",
  "searchTitle": "SPA EAS（横浜）のゲストアウフグース｜2026年12月6日・13日、各日3回、参加費300円",
  "status": "published",
  "category": "event",
  "title": "熱波師2人が横浜に集結！ SPA EASのゲストアウフグースは12月6日・13日、各日3回・定員30名・参加費300円",
  "lead": "横浜天然温泉SPA EAS（横浜市西区）の男女共用サウナ「SAUNA IMMERSIA」で、ゲスト熱波師による特別アウフグースが2026年12月6日と13日に開催されます。出演は野獣ヒロキさん（6日）とオジ・マービックさん（13日）で、各日13時・15時・17時の3回、定員は各回30名です。",
  "publishedAt": "2026-12-01",
  "updatedAt": "2026-12-01",
  "prefecture": "神奈川県",
  "facilityIds": [
    "si-kanagawa-2212"
  ],
  "eventEndDate": "2026-12-13",
  "points": [
    "開催日は2026年12月6日（野獣ヒロキさん）と12月13日（オジ・マービックさん）。各日13時・15時・17時の3回開催です。",
    "会場は5階の男女共用サウナ「SAUNA IMMERSIA」。定員は各回30名、参加費は税込300円／回です。",
    "参加は予約制。事前予約はニフティ温泉のチケットページで各イベント当日朝8時まで、当日予約は入館後に館内の予約機で申し込みます。",
    "チケットに入館料は含まれていません。事前予約で定員に達した場合は、当日の予約は受け付けません。"
  ],
  "body": [
    {
      "type": "p",
      "text": "横浜天然温泉SPA EAS（神奈川県横浜市西区）は、男女共用サウナ「SAUNA IMMERSIA（サウナイマーシア）」で、ゲスト熱波師による特別アウフグースイベントを開催します。開催日は2026年12月6日と12月13日で、施設公式サイトのイベントページで案内されています。プロとして活躍するゲスト熱波師のパフォーマンスと熱波を体験できる、12月の2日間だけの企画です。"
    },
    {
      "type": "h2",
      "text": "出演は野獣ヒロキさんとオジ・マービックさん。各日3回開催"
    },
    {
      "type": "p",
      "text": "出演は、2026年12月6日が野獣ヒロキさん、12月13日がオジ・マービックさんです。両日とも13時、15時、17時の3回開催されます。会場は5階の男女共用サウナ「SAUNA IMMERSIA」です。男女共用サウナでの開催のため、カップルやグループでも同じ回に参加しやすい形式です。各回の定員は30名で、参加費は税込300円／回です。このイベントは複数回の予約も可能と案内されているため、同じ日に違う時間の回を続けて受けることもできます。熱波師ごとに熱の送り方や演出が違うため、日程で選ぶか、出演者で選ぶかで楽しみ方が変わります。"
    },
    {
      "type": "h2",
      "text": "予約は2通り。事前予約は当日朝8時まで、当日は館内の予約機で"
    },
    {
      "type": "p",
      "text": "参加方法は予約制で、方法は2つあります。事前予約は、ニフティ温泉のSPA EASチケットページでイベント参加チケットを購入する方法で、販売期間は各イベント当日朝8時までです。チケットに入館料は含まれていないため、入館料は別に必要です。当日予約は、入館後に館内の「アウフグース予約機」で申し込む方法で、予約機は5階ウェアカウンター前とVALO TERRACE入口に設置されています。当日予約は本人の分のみで、事前予約で定員に達した場合は当日の予約は受け付けません。確実に参加したい回がある場合は、当日朝8時までの事前予約が先に締め切られる点に注意してください。"
    },
    {
      "type": "h2",
      "text": "毎週水曜日の「サウナーデー」も開催中。男性サウナ100℃・水風呂15℃"
    },
    {
      "type": "p",
      "text": "SPA EASでは、毎週水曜日に「サウナーデー」も開催されています。運営会社の2026年11月30日の発表によると、男性浴室のドライサウナ「コオラウ」は100℃設定（通常約90℃）、水風呂は15℃設定（通常約16〜17℃）になり、男女浴室の水風呂にはミントの入浴剤が使われます。女性浴室のドライサウナでは、サウナーデー限定のアロマによる蒸気浴が10時から21時の間、毎時20分と50分頃に楽しめます。フロント前の物販コーナーでは、サウナグッズなどが10％OFFになります。サウナーデーは2027年3月31日まで実施予定です。ゲストアウフグースの週末と、水曜日のサウナーデーを組み合わせると、12月のSPA EASは曜日に応じて違う楽しみ方ができます。"
    },
    {
      "type": "h2",
      "text": "横浜駅西口から徒歩5分。ハマボールビルディング5階・6階"
    },
    {
      "type": "p",
      "text": "横浜天然温泉SPA EASは、神奈川県横浜市西区北幸2-2-1、ハマボールビルディングの5階と6階（フロント6階）にあり、横浜駅西口から徒歩5分です。「Wellness Quest（ウェルネス クエスト）」をコンセプトに、天然温泉や多彩なサウナに加えて、コワーキングスペースやライブラリーも備えています。ゲストアウフグースは12月6日と13日の2日間で、各回定員30名の予約制です。 なお、SPA EASの公式イベント一覧では、このゲストアウフグースは「開催予定」として12月6日から13日の期間で掲載されており、サウナーデーは「開催中」として案内されています。2つの企画は開催曜日が違うため、週末の熱波イベントと平日水曜日の温度変更を、それぞれ別の日に楽しむ形になります。参加したい人は、公式サイトのイベントページで開催概要を確認し、事前予約の締め切り（当日朝8時）までにチケットを購入してください。"
    },
    {
      "type": "table",
      "caption": "SPA EAS ゲストアウフグースの概要（施設公式サイト）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "開催日・出演",
          "2026年12月6日 野獣ヒロキさん／12月13日 オジ・マービックさん"
        ],
        [
          "開催時間",
          "各日13時・15時・17時（各日3回）"
        ],
        [
          "会場",
          "5階 男女共用サウナ「SAUNA IMMERSIA」"
        ],
        [
          "定員・参加費",
          "各回定員30名、参加費は税込300円／回（入館料は別）"
        ],
        [
          "予約",
          "事前予約は当日朝8時まで（チケットページ）／当日予約は館内の予約機"
        ]
      ]
    }
  ],
  "caution": "参加費のチケットに入館料は含まれていません。事前予約で定員に達した回は当日予約ができません。温度設定は利用状況により前後する場合があります。",
  "action": "公式サイトのイベントページで出演日と時間を確認し、参加したい回は当日朝8時までの事前予約でチケットを購入してください。",
  "sources": [
    {
      "label": "横浜天然温泉SPA EAS 公式サイト「12月6日(日)・13日(日) ゲストアウフグース開催」",
      "url": "https://spa-eas.com/event/532/"
    },
    {
      "label": "横浜天然温泉SPA EAS 公式サイト「【毎週水曜日】サウナーデー開催」（開催期間2026年11月4日〜2027年3月31日）",
      "url": "https://spa-eas.com/event/308/"
    },
    {
      "label": "株式会社ミツウロコグループホールディングス プレスリリース「横浜天然温泉SPA EAS、毎週水曜日は『サウナーデー』！」（2026年11月30日配信）",
      "url": "https://prtimes.jp/main/html/rd/p/000000398.000070816.html"
    }
  ],
  "sourcesCheckedAt": "2026-12-01",
  "heroAlt": "SPA EASの男女共用サウナでのゲストアウフグースのイメージ（生成画像）"
},
{
  "slug": "naniwa-utopia-fukubukuro-2026",
  "searchTitle": "なにわ健康ランド 湯〜トピアの福袋｜2026年12月1日〜2027年1月11日、湯〜トピア金券入り",
  "status": "published",
  "category": "event",
  "title": "初の「湯～トピア金券」が入った！ なにわ健康ランドの『なにけん福袋』は12月1日から1月11日まで、なくなり次第終了",
  "lead": "なにわ健康ランド 湯～トピア（大阪府東大阪市）が、毎年恒例の『なにけん福袋』を2026年12月1日から2027年1月11日まで販売します。今年は湯～トピアで初めての『湯～トピア金券』が入り、買ったその日から館内利用料金に使えます。なくなり次第終了です。",
  "publishedAt": "2026-12-01",
  "updatedAt": "2026-12-01",
  "prefecture": "大阪府",
  "facilityIds": [
    "osaka-user-1c8nzmu"
  ],
  "eventEndDate": "2027-01-11",
  "points": [
    "販売期間は2026年12月1日〜2027年1月11日。なくなり次第終了です。",
    "今年の福袋には、湯～トピアで初めての『湯～トピア金券』が入ります。館内利用料金に使えます（フロント精算以外は除く）。",
    "金券は買ったその日から利用可能で、ポイントもつきます。",
    "同じ施設では12月1日〜13日にリラクゼーションイベントも開催。期間中に6,000円以上の施術を受けると、次回使える入館ギフト券1枚がもらえます。"
  ],
  "body": [
    {
      "type": "p",
      "text": "なにわ健康ランド 湯～トピア（大阪府東大阪市）は、お得な『なにけん福袋』を2026年12月1日から販売します。施設公式サイトが2026年11月30日に「12/1～1/11 お得な『なにけん福袋』を販売！」と発表しました。毎年大好評という福袋で、今年は湯～トピアで初めてとなる『湯～トピア金券』が入ることが目玉です。販売は期間限定で、なくなり次第終了します。"
    },
    {
      "type": "h2",
      "text": "販売は12月1日から1月11日まで。なくなり次第終了"
    },
    {
      "type": "p",
      "text": "販売期間は2026年12月1日（火）から2027年1月11日（月）までです。公式の案内には「※なくなり次第終了となります」と明記されているため、期間内でも在庫がなくなれば販売は終わります。年末年始をまたぐ販売期間で、帰省や大阪観光のタイミングに合わせて買うこともできます。湯～トピアは24時間営業で年中無休（施設点検日は除く）の施設のため、福袋を買う日と使う日の組み合わせを考えやすい販売期間です。年始の1月11日まで売られていますが、確実に手に入れたい場合は早めの時期に訪れるのが安全です。"
    },
    {
      "type": "h2",
      "text": "目玉は初の『湯～トピア金券』。買ったその日から使えてポイントもつく"
    },
    {
      "type": "p",
      "text": "今年の福袋について、公式サイトは「今年は湯～トピアで初めての『湯～トピア金券』を販売いたします！館内利用料金に使える！（※フロント精算以外は除く）とってもお得な金券福袋！買ったその日から利用可能！ポイントもつくよ！」と紹介しています。金券が使えるのは館内利用料金で、フロント精算以外は対象外という条件が付いています。買ったその日から利用可能という案内のため、購入した日の滞在から使うこともできます。金券の額面や福袋の価格・中身の詳細は公式ページの案内画像で紹介されているため、購入前に公式サイトの販売ページと館内の案内で内容を確認してください。この記事では、公式の文章で確認できた範囲だけを紹介しています。"
    },
    {
      "type": "h2",
      "text": "12月1日〜13日はリラクゼーションイベントも。6,000円以上の施術で入館ギフト券"
    },
    {
      "type": "p",
      "text": "同じ湯～トピアでは、2026年12月1日から12月13日までリラクゼーションイベントも開催されます。韓国コルギエステ『ミオ』、大西一郎サロン『つきあたり』、ボディ＆フェイシャルエステ『ソレイ優』の3つのサロンが対象で、公式サイトは「上記期間中に6,000円以上の施術を受けていただいたお客様に次回利用できる『入館ギフト券』1枚がもらえます」と案内しています。クリスマスプレゼントと位置付けられた企画です。福袋の販売開始日とリラクゼーションイベントの開始日が同じ12月1日のため、12月前半に訪れると、福袋の購入と施術の特典を同じ滞在で狙えます。施術の予約方法や営業日はサロンごとに違うため、公式サイトのお知らせで当日の営業を確認してください。"
    },
    {
      "type": "h2",
      "text": "東大阪市長堂の24時間営業の健康ランド。布施駅から徒歩5分"
    },
    {
      "type": "p",
      "text": "なにわ健康ランド 湯～トピアは、大阪府東大阪市長堂3-4-21にあります。公式サイトによると24時間営業で年中無休（施設点検日は除く）、浴場清掃時間は午前3時から6時で、この時間は浴場が閉鎖されます。アクセスは近鉄「布施駅」から徒歩5分、JR「河内永和駅」からも徒歩5分で、梅田まで約30分、難波まで約20分です。男女ともに温度や雰囲気が異なるサウナが複数あり、すべてのサウナに湿度があることが特徴と紹介されています。福袋の販売は2027年1月11日までですが、なくなり次第終了です。出かける前に公式サイトのお知らせで販売状況を確認してください。"
    },
    {
      "type": "table",
      "caption": "なにけん福袋と12月の関連企画の概要（施設公式サイト）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "なにけん福袋 販売期間",
          "2026年12月1日〜2027年1月11日（なくなり次第終了）"
        ],
        [
          "湯～トピア金券",
          "館内利用料金に使用可（フロント精算以外は除く）、買ったその日から利用可能、ポイント付き"
        ],
        [
          "リラクゼーションイベント",
          "2026年12月1日〜13日、6,000円以上の施術で入館ギフト券1枚"
        ],
        [
          "営業時間",
          "24時間営業・年中無休（施設点検日は除く）、浴場清掃は午前3時〜6時"
        ]
      ]
    }
  ],
  "caution": "福袋はなくなり次第終了です。金券はフロント精算以外には使えません。福袋の価格や中身の詳細は、公式サイトの販売ページと館内の案内で確認してください。",
  "action": "公式サイトのお知らせで販売状況を確認してから出かけてください。12月前半はリラクゼーションイベントも重なるため、施術を希望する場合はあわせて確認してください。",
  "sources": [
    {
      "label": "なにわ健康ランド 湯～トピア 公式サイト「12/1～1/11 お得な『なにけん福袋』を販売！」（2026年11月30日掲載）",
      "url": "https://naniwa-utopia.com/news/12-1%ef%bd%9e1-11%e3%80%80%e3%81%8a%e5%be%97%e3%81%aa%e3%80%8e%e3%81%aa%e3%81%ab%e3%81%91%e3%82%93%e7%a6%8f%e8%a2%8b%e3%80%8f%e3%82%92%e8%b2%a9%e5%a3%b2%ef%bc%81/"
    },
    {
      "label": "なにわ健康ランド 湯～トピア 公式サイト「12/1～13 リラクゼーションイベント開催！」（2026年11月30日掲載）",
      "url": "https://naniwa-utopia.com/news/12-1%ef%bd%9e13%e3%80%80%e3%83%aa%e3%83%a9%e3%82%af%e3%82%bc%e3%83%bc%e3%82%b7%e3%83%a7%e3%83%b3%e3%82%a4%e3%83%99%e3%83%b3%e3%83%88%e9%96%8b%e5%82%ac%ef%bc%81/"
    },
    {
      "label": "なにわ健康ランド 湯～トピア 公式サイト（施設案内・アクセス）",
      "url": "https://naniwa-utopia.com/"
    }
  ],
  "sourcesCheckedAt": "2026-12-01",
  "heroAlt": "なにわ健康ランド 湯～トピアの福袋と金券のイメージ（生成画像）"
},
{
 "action": "温浴目的の利用を考えている人は、2026年12月14日の募集開始に合わせて公式サイトの募集要項を確認してください。プログラムの導入状況は、毎月配信のお風呂カレンダーで確かめられます。",
 "body": [
  {
   "text": "株式会社ルネサンスが運営し、東急不動産株式会社が事業主の総合ウェルビーイング施設「CARAPPO 虎ノ門ヒルズ」（東京都港区虎ノ門）は、人気銭湯「堀田湯」と協業し、2026年12月14日（月）より「CARAPPO GYM & BATH HOUSE」へとリニューアルオープンします。運営会社のルネサンスが2026年12月1日に発表しました。ジムの付帯設備だったスパを、温浴とサウナを目的に通う場所へ作り替えるという、都心の大型施設としては珍しい転換です。",
   "type": "p"
  },
  {
   "text": "ジムのスパを「目的地」に。堀田湯が温浴全体を総合監修",
   "type": "h2"
  },
  {
   "text": "発表は、サウナや温浴が日常のウェルネス習慣として定着する一方で、多くのジムのスパはいまなお「運動後に汗を流すための付帯設備」にとどまっている、という現状認識から始まります。今回のリニューアルでは、サウナを含むSPAエリアを、トレーニング後に立ち寄る場所から、温浴とサウナを目的に通う「BATH HOUSE」へ刷新します。パートナーの堀田湯は、都内の老舗銭湯をはじめ温浴施設の企画・運営プロデュースを手がけてきた温浴運営のプロフェッショナルで、CARAPPOのBATH HOUSE全体を、空間と体験づくりから日々の運営まで総合監修します。フィットネス運営の知見を持つルネサンスと、銭湯文化を知る堀田湯の組み合わせが、このリニューアルの核です。",
   "type": "p"
  },
  {
   "text": "サウナは2つ。「KU:」は熱と蒸気、「MU:」は薬草の香り",
   "type": "h2"
  },
  {
   "text": "BATH HOUSEのコンセプトは「Farm to Spa」です。産地で育まれた薬草やハーブなどの植物素材を活かし、人気の薬草サウナやハーブ湯を、素材本来の香りや個性を感じられる形で提供します。サウナは2つで、「熱と蒸気を味わうサウナ『KU:』」と、「薬草の香りを楽しむサウナ『MU:』」です。サウナ監修は、「ととのえ親方」こと松尾大と「サウナ師匠」こと秋山大輔が主宰するサウナクリエイティブ集団TTNE。1950年にフィンランドで創業したHARVIAのヒーターを空間ごとに選定し、2つのサウナ体験をアップデートします。さらに、アウフグースやアイスバスなどのプログラムを順次導入し、毎月配信するお風呂カレンダーを通じて季節ごとに変化する体験も用意されます。セルフケアでは、トータルビューティーカンパニーのukaが参加し、浴場内のシャンプー、トリートメント、ボディウォッシュにはukaの商品が設置され、館内にはuka商品のPOP UPコーナーも展開されます。",
   "type": "p"
  },
  {
   "text": "限定50名の「BATH HOUSEメンバー」は12月14日から募集",
   "type": "h2"
  },
  {
   "text": "リニューアルに合わせて、サウナ・温浴・セルフケアを日常的に楽しめる限定50名の「BATH HOUSEメンバー」の募集が、リニューアルオープンと同日の2026年12月14日（月）から始まります。既存会員の満足度向上に加えて、感度の高いサウナ・温浴ファンにも日常的に選ばれる施設を目指す、というのが発表の狙いです。募集の人数が50名と限られているため、温浴目的の利用を考えている人は、募集開始のタイミングを逃さないよう、公式サイトの案内を確認しておくのが確実です。料金や募集要項の詳細は、発表資料では画像表で示されている部分もあるため、申し込み前に公式サイトで最新の募集要項を確認してください。",
   "type": "p"
  },
  {
   "text": "場所は虎ノ門ヒルズ ステーションタワー5階。駅直結の都心サウナに",
   "type": "h2"
  },
  {
   "text": "CARAPPO 虎ノ門ヒルズは、東京都港区虎ノ門2-6-3、虎ノ門ヒルズステーションタワーの5階にある総合ウェルビーイング施設です。今回のリニューアルで、ジム・サウナ・セルフケアをシームレスにつなぐ都市型ウェルビーイング空間へと進化します。仕事帰りにトレーニングだけでなく温浴そのものを目的に立ち寄れる施設が、都心の駅直結ビルに生まれることになります。12月14日のリニューアルオープン後は、BATH HOUSEメンバー以外の利用方法やプログラムの導入時期も順次案内される見込みです。出かける前に、公式サイトで最新の営業案内とプログラムを確認してください。",
   "type": "p"
  },
  {
   "caption": "CARAPPO GYM & BATH HOUSE リニューアルの概要（運営会社ルネサンスの発表）",
   "head": [
    "項目",
    "内容"
   ],
   "rows": [
    [
     "リニューアルオープン",
     "2026年12月14日（月）、「CARAPPO GYM & BATH HOUSE」へ"
    ],
    [
     "サウナ",
     "「KU:」（熱と蒸気）と「MU:」（薬草の香り）の2つ、TTNE監修・HARVIAのヒーター"
    ],
    [
     "BATH HOUSEメンバー",
     "限定50名、2026年12月14日から募集"
    ],
    [
     "協業・監修",
     "堀田湯（温浴運営）、TTNE（サウナ監修）、uka（セルフケア）"
    ],
    [
     "所在地",
     "東京都港区虎ノ門2-6-3 虎ノ門ヒルズステーションタワー5F"
    ]
   ],
   "type": "table"
  }
 ],
 "category": "renewal",
 "caution": "「BATH HOUSEメンバー」は限定50名の募集です。料金や募集要項の詳細は公式サイトの募集案内で確認してください。アウフグースやアイスバスは順次導入の予定で、リニューアルオープン時点の実施内容は公式案内を確認してください。",
 "facilityIds": [
  "manual-tokyo-carappo-toranomon"
 ],
 "heroAlt": "虎ノ門ヒルズのCARAPPOがBATH HOUSEへリニューアルするイメージ（生成画像）",
 "lead": "虎ノ門ヒルズの総合ウェルビーイング施設「CARAPPO 虎ノ門ヒルズ」（東京都港区）が、2026年12月14日に「CARAPPO GYM & BATH HOUSE」へリニューアルオープンします。人気銭湯「堀田湯」との協業と、サウナクリエイティブ集団TTNEの監修で、サウナは「KU:」と「MU:」の2つに生まれ変わり、限定50名の「BATH HOUSEメンバー」の募集も同日から始まります。",
 "points": [
  "リニューアルオープンは2026年12月14日（月）。施設名は「CARAPPO GYM & BATH HOUSE」になります。",
  "サウナ・温浴・セルフケアを日常的に楽しめる「BATH HOUSEメンバー」は限定50名で、募集は12月14日からです。",
  "サウナは「熱と蒸気を味わうサウナ『KU:』」と「薬草の香りを楽しむサウナ『MU:』」の2つ。コンセプトは「Farm to Spa」です。",
  "サウナ監修はTTNE。HARVIAのヒーターを空間ごとに選定し、アウフグースやアイスバスのプログラムも順次導入されます。"
 ],
 "prefecture": "東京都",
 "publishedAt": "2026-12-02",
 "slug": "carappo-toranomon-bath-house-renewal-2026",
 "searchTitle": "CARAPPO 虎ノ門ヒルズのリニューアル｜2026年12月14日にBATH HOUSEへ、堀田湯×TTNE監修",
 "sources": [
  {
   "label": "株式会社ルネサンス プレスリリース「CARAPPOが温浴を目的に通うウェルビーイング拠点へ進化」（2026年12月1日発表、PR TIMES配信・時事ドットコム掲載）",
   "url": "https://www.jiji.com/jc/article?k=000000477.000027019&g=prt"
  },
  {
   "label": "CARAPPO 虎ノ門ヒルズ 公式サイト",
   "url": "https://www.carappo-official.com/"
  }
 ],
 "sourcesCheckedAt": "2026-12-02",
 "status": "published",
 "title": "虎ノ門ヒルズのジムが「湯屋」に変わる！ CARAPPOが堀田湯×TTNE監修で12月14日に『BATH HOUSE』へ、限定50名の温浴メンバー募集も",
 "updatedAt": "2026-12-02"
},
{
 "action": "沖縄旅行でサウナ付きの宿を探している人は、公式サイトで浜の湯の営業時間と朝風呂の実施日を確認してから予約してください。",
 "body": [
  {
   "text": "マリオット・インターナショナルは2026年12月1日、沖縄西海岸に位置する全831室のビーチフロントリゾート「沖縄マリオット・リザン・リゾート＆スパ」を開業しました。同ホテルは、沖縄県初のマリオットホテルのリゾートであり、日本国内では13軒目となります。前身は、恩納村で長く営業してきた「リザンシーパークホテル谷茶ベイ」で、リブランドを経てマリオットホテルとして再出発しました。付帯施設には、大浴場とサウナを備えたスパ「浜の湯」があります。",
   "type": "p"
  },
  {
   "text": "スパ「浜の湯」は大浴場とサウナ。夕方16時から23時30分まで",
   "type": "h2"
  },
  {
   "text": "リラクゼーション施設の中心は、大浴場とサウナを備えたスパ「浜の湯」です。ホテル公式サイトの案内では、営業時間は16時から23時30分までで、朝風呂は特定日のみ6時30分から10時に利用できます。「広々とした大浴場とサウナで、沖縄観光の疲れを癒し、ゆったりとしたリラックスタイムを」と案内されており、ビーチやプールで過ごした日の締めくくりに湯とサウナを使える構成です。そのほか、ボディやフェイシャルなどのトリートメントを提供するアロママッサージ「月桃」、タイ式リラクゼーション「デイゴ」も備えています。浜の湯の利用条件や朝風呂の実施日は宿泊プランや日によって変わる可能性があるため、宿泊前に公式サイトで最新の案内を確認してください。",
   "type": "p"
  },
  {
   "text": "全831室、アジア最大級のビーチフロントリゾートのひとつ",
   "type": "h2"
  },
  {
   "text": "客室は、スーペリアやデラックス、エグゼクティブルーム、ファミリー向けの客室、スイートまで全831室で、多くの客室にはバルコニーが備わり、海を望むことができます。マリオットホテルブランドの中でも、アジア最大級のビーチフロントリゾートのひとつと位置づけられています。100室以上の客室はファミリー向けに設計され、子どもがのびのび遊べるスペースと家族がゆったり過ごせる空間が確保されています。チェックインは15時、チェックアウトは12時です。レストラン＆バーは、オールデイダイニング「谷茶ベイ」や海辺の居酒屋「島唄」をはじめ、和食、琉球料理、中華料理、各国料理を楽しめる8つを備えます。会議・イベントでは、1,232平方メートルの「ブリリアントホール」が最大1,000名を収容できます。",
   "type": "p"
  },
  {
   "text": "目の前は約800メートルの白砂。「日本の水浴場88選」のビーチ",
   "type": "h2"
  },
  {
   "text": "リゾートの目の前には、約800メートルにわたって白砂のビーチが広がります。「リザン・シーパークビーチ」は、環境省が選定する「日本の水浴場88選」にも選ばれているビーチです。館内には、年間を通して利用できる温水の屋内プール（公式サイトの案内では1時間600円）とガーデンプール、海を望むフィットネスセンター、キッズクラブもあり、シュノーケリングやカヤックなどのビーチアクティビティも用意されています。夜にはロビーで、琉球舞踊やエイサーのパフォーマンスを無料で楽しめます。近隣には、真栄田岬の「青の洞窟」や万座毛があり、北部観光の拠点としても使える立地です。",
   "type": "p"
  },
  {
   "text": "所在地は恩納村・谷茶。那覇空港から約60分の西海岸リゾート",
   "type": "h2"
  },
  {
   "text": "所在地は沖縄県国頭郡恩納村字谷茶1496で、沖縄海岸国定公園の海岸に抱かれた立地です。ホテル公式サイトは那覇空港から約60分と案内しています。沖縄本島西海岸のほぼ中央に位置し、恩納村のダイナミックな海岸線と、琉球諸島に息づく文化や伝統から着想を得たデザインが館内の随所に取り入れられています。サウナ目当てで沖縄を訪れる人にとっては、海とビーチを主役にしながら、大浴場とサウナで一日を締められる宿が西海岸にひとつ加わったことになります。開業直後は館内で工事が行われている旨も公式サイトに案内があるため、静かな滞在を希望する場合は、宿泊前に公式サイトのお知らせを確認してください。",
   "type": "p"
  },
  {
   "caption": "沖縄マリオット・リザン・リゾート＆スパの概要（マリオット・インターナショナルの発表とホテル公式サイト）",
   "head": [
    "項目",
    "内容"
   ],
   "rows": [
    [
     "開業",
     "2026年12月1日（前身：リザンシーパークホテル谷茶ベイ）"
    ],
    [
     "客室数",
     "全831室（チェックイン15時／チェックアウト12時）"
    ],
    [
     "スパ「浜の湯」",
     "大浴場・サウナ、16時〜23時30分（朝風呂は特定日のみ6時30分〜10時）"
    ],
    [
     "ビーチ",
     "約800メートルの白砂、「日本の水浴場88選」に選定"
    ],
    [
     "所在地",
     "沖縄県国頭郡恩納村字谷茶1496"
    ]
   ],
   "type": "table"
  }
 ],
 "category": "opening",
 "caution": "スパ「浜の湯」の朝風呂は特定日のみの実施です。利用条件とあわせて、宿泊前に公式サイトで最新の案内を確認してください。館内の工事に関するお知らせも公式サイトに掲載されています。",
 "facilityIds": [
  "si-5374"
 ],
 "heroAlt": "沖縄・恩納村に開業した沖縄マリオット・リザン・リゾート＆スパとスパ浜の湯のイメージ（生成画像）",
 "lead": "沖縄県恩納村のリゾートホテル「リザンシーパークホテル谷茶ベイ」がリブランドし、「沖縄マリオット・リザン・リゾート＆スパ」として2026年12月1日に開業しました。全831室のビーチフロントリゾートで、付帯施設には大浴場とサウナを備えたスパ「浜の湯」があります。沖縄県初のマリオットホテルのリゾートで、日本国内では13軒目です。",
 "points": [
  "開業は2026年12月1日。前身は「リザンシーパークホテル谷茶ベイ」で、リブランドしてマリオットホテルになりました。",
  "客室は全831室。沖縄県初のマリオットホテルのリゾートで、日本国内では13軒目です。",
  "スパ「浜の湯」は大浴場とサウナを備え、営業時間は16時から23時30分。朝風呂は特定日のみ6時30分から10時です。",
  "目の前のビーチは約800メートルにわたる白砂で、環境省が選定する「日本の水浴場88選」に選ばれています。"
 ],
 "prefecture": "沖縄県",
 "publishedAt": "2026-12-02",
 "slug": "okinawa-marriott-rizzan-opening-2026",
 "searchTitle": "沖縄マリオット・リザン・リゾート＆スパのオープン｜2026年12月1日、スパ浜の湯は16時〜23時30分",
 "sources": [
  {
   "label": "マリオット・インターナショナル プレスリリース「沖縄に831室のビーチフロントリゾート『沖縄マリオット・リザン・リゾート＆スパ』を開業」（2026年12月1日発表、PR TIMES）",
   "url": "https://prtimes.jp/main/html/rd/p/000000162.000124910.html"
  },
  {
   "label": "沖縄マリオット・リザン・リゾート＆スパ 公式サイト（スパ「浜の湯」・施設案内）",
   "url": "https://www.marriott.com/ja/hotels/okarr-okinawa-marriott-rizzan-resort-and-spa/overview/"
  }
 ],
 "sourcesCheckedAt": "2026-12-02",
 "status": "published",
 "title": "沖縄にマリオット初のリゾート誕生！ 全831室「沖縄マリオット・リザン・リゾート＆スパ」が12月1日開業、大浴場とサウナのスパ『浜の湯』は16時から23時30分",
 "updatedAt": "2026-12-02"
},
{
 "action": "和倉温泉へのサウナ旅を考えている人は、開業日と予約受付開始日の発表を待ってから計画してください。日帰り利用の料金も未発表です。",
 "body": [
  {
   "text": "株式会社ゼン・ランドは2026年11月26日、石川県七尾市の和倉温泉で改修を進めるサウナ特化型ホテル「HOTEL ZEN SAUNA RESORT -和倉-」について、施設の中心となる1階・2階のSPAエリアの詳細を公開しました。本施設は、能登半島地震で被災し廃業した旧「ホテル十番館」を再生するものです。あわせて、当初2026年12月末としていた開業時期を2027年3月に変更することも発表されました。サウナ室の構成、水風呂の深さ、客室数まで具体的な数字がそろった、開業前の全体像の公開です。",
   "type": "p"
  },
  {
   "text": "開業は2027年3月へ。水道引込管を40mmから100mmに広げる全面更新が理由",
   "type": "h2"
  },
  {
   "text": "開業延期の背景には、改修工事の過程で見つかった設備の不具合があります。発表に挙げられたのは、山側斜面からの地下水への対応、給水設備の全面更新、給湯設備の切替、既存サッシの補修・交換、資材価格の高騰の5点です。給水設備については、屋上の既存受水槽に破損があり使い続けることができないと判明したため、水道引込管の口径を40mmから100mmに広げ、建物内の給水配管もすべて更新します。発表は「サウナ施設にとって、水は体験の要です。水風呂、シャワー、客室の半露天風呂を長く安定して使うため、部分的な補修ではなく、水の引き込みから建物内の配管までを更新すると判断しました」と説明しています。工事は2027年2月上旬に完了する見込みで、その後、設備の作動確認、試運転、スタッフ研修を経て開業します。開業日と予約の受付開始日は、決まり次第お知らせするとされています。",
   "type": "p"
  },
  {
   "text": "1階は水着で男女一緒に。サウナ2室と水深約140cmの水風呂",
   "type": "h2"
  },
  {
   "text": "1階は、水着を着て男女一緒に楽しめる共用サウナエリアです。サウナ室から水風呂、休憩スペースまでを同じ空間で共有できます。平面図では、サウナ（大）が約23平方メートル・21名程度、サウナ（中）が約15平方メートル・8名程度と示されています。サウナは、能登ヒバを使い七輪をモチーフにした「HIBA SAUNA（仮称）」と、サウナ室の中で水を浴びながら熱と冷水を行き来する「∞ SAUNA（仮称）」の2室が紹介されています。冷水浴は2種類で、ひとつはチラーで水温を管理する水深約140cmの深い水風呂、もうひとつは季節の水温の変化を活かした浅めの水風呂です。温浴槽も設けられます。1階エリアの監修は、TTNEの松尾大氏（ととのえ親方）で、サウナストーブにはハルビア社製を採用します。屋内のリラクゼーションエリアにはドリンクカウンターを併設し、小さな屋外休憩スペースでは外気浴も楽しめます。",
   "type": "p"
  },
  {
   "text": "2階は「最上段だけ」のHORIZON SAUNA。時間帯で男性専用と宿泊者専用を切替",
   "type": "h2"
  },
  {
   "text": "2階は専用サウナエリアで、時間帯によって運用を切り替えます。「男性専用」の時間帯は、宿泊しない男性も利用でき、「宿泊者専用」の時間帯は、宿泊者が男女とも水着を着て利用できます。中心の「HORIZON SAUNA（仮称）」は、能登ヒバを使ったフィンランド式サウナで、16名程度。一般的なサウナが収容人数を増やすためにベンチを多段にするところを、あえて最上段の席だけで構成し、熱が集まる上部にゆとりある広いベンチを置くことで、どの席に座っても同じ質の熱を味わえる設計です。窓の向こうには七尾湾がわずかにのぞきます。水風呂は深さの異なる2槽を設け、温浴槽と4席の洗い場も備えます。3階から5階の客室は全24室（1室あたり約25〜48平方メートル）で、各階に1室ずつ、計3室の特別客室「SAUNA SUITE」（約48平方メートル）には、専用サウナと、水風呂・温浴を切り替えられる半露天風呂が備わります。",
   "type": "p"
  },
  {
   "text": "温泉は引かない。和倉温泉に「サウナの宿」を加える復興の形",
   "type": "h2"
  },
  {
   "text": "このホテルは和倉温泉にありながら、あえて温泉を引きません。発表は「温泉は既存の旅館に、サウナは本施設に。役割を分け、温泉街に新しい来訪の理由を加えることで、地域と共に復興を目指します」と説明しています。建物は地上5階建て・延床面積約1,700平方メートルで、旧ホテル十番館を全面改修します。利用形態は宿泊と日帰りの両方が予定されていますが、料金は決定次第のお知らせとされています。日帰り営業が始まる前の朝と、日帰りの利用者が帰ったあとの夜は宿泊者専用の時間帯になる予定です。アクセスは、JR七尾線「和倉温泉」駅から車で約5分、能越自動車道「和倉IC」から約5分、のと里山空港から車で約50分です。サウナ名称、設備仕様、運営内容は計画段階のもので変更となる場合がある、と発表は注記しています。開業日と予約開始日の続報を待って、計画を立てるのが確実です。",
   "type": "p"
  },
  {
   "caption": "HOTEL ZEN SAUNA RESORT -和倉- の施設概要（運営会社ゼン・ランドの発表）",
   "head": [
    "項目",
    "内容"
   ],
   "rows": [
    [
     "開業予定",
     "2027年3月（当初予定：2026年12月末から変更）。工事完了は2027年2月上旬の見込み"
    ],
    [
     "所在地",
     "〒926-0175 石川県七尾市和倉町6-6-5（旧ホテル十番館を全面改修）"
    ],
    [
     "客室数",
     "全24室（うちSAUNA SUITE 3室）"
    ],
    [
     "1階 共用エリア",
     "水着着用・男女共用。サウナ（大）約23平方メートル・21名程度、サウナ（中）約15平方メートル・8名程度、水深約140cmの水風呂"
    ],
    [
     "2階 専用エリア",
     "HORIZON SAUNA（仮称）16名程度、最上段の席だけで構成。時間帯制（男性専用／宿泊者専用）"
    ],
    [
     "利用形態",
     "宿泊／日帰り（料金は決定次第お知らせ）"
    ]
   ],
   "type": "table"
  }
 ],
 "category": "opening",
 "caution": "開業は2027年3月の予定で、まだ開業していません。サウナ名称・設備仕様・運営内容は計画段階のもので、変更となる場合があります。開業日・予約開始日・料金は、運営会社の続報で確認してください。",
 "facilityIds": [
  "manual-ishikawa-hotel-zen-wakura"
 ],
 "heroAlt": "和倉温泉のサウナ特化型ホテルHOTEL ZEN SAUNA RESORT -和倉-のSPAエリアのイメージ（生成画像）",
 "lead": "石川県七尾市・和倉温泉で改修が進むサウナ特化型ホテル「HOTEL ZEN SAUNA RESORT -和倉-」について、運営会社の株式会社ゼン・ランドが2026年11月26日、1階・2階のSPAエリアの詳細を公開しました。能登半島地震で被災し廃業した旧「ホテル十番館」を再生する施設で、当初2026年12月末としていた開業時期は2027年3月に変更されています。",
 "points": [
  "開業予定は2027年3月（当初予定は2026年12月末）。工事は2027年2月上旬に完了する見込みです。",
  "客室は全24室（うちSAUNA SUITE 3室）。所在地は石川県七尾市和倉町6-6-5、旧「ホテル十番館」の全面改修です。",
  "1階は水着着用で男女一緒に楽しめる共用エリア。サウナ（大）は約23平方メートル・21名程度、サウナ（中）は約15平方メートル・8名程度です。",
  "水風呂は、チラーで水温を管理する水深約140cmの深い水風呂を含む2種類。2階のHORIZON SAUNA（仮称）は最上段の席だけで構成され、16名程度です。"
 ],
 "prefecture": "石川県",
 "publishedAt": "2026-12-02",
 "slug": "hotel-zen-wakura-spa-reveal-2027",
 "searchTitle": "HOTEL ZEN SAUNA RESORT -和倉-のオープン時期｜2027年3月に変更、水深約140cmの水風呂",
 "sources": [
  {
   "label": "株式会社ゼン・ランド プレスリリース「能登・和倉温泉のサウナ特化型ホテル『HOTEL ZEN SAUNA RESORT -和倉-』、男女が一緒に入れる水着サウナなどSPAエリアの全貌を公開」（2026年11月26日発表）",
   "url": "https://news.jp/i/1498821762428158263"
  }
 ],
 "sourcesCheckedAt": "2026-12-02",
 "status": "published",
 "statusNote": "単独出典：本記事の事実は、運営会社である株式会社ゼン・ランドの公式発表（2026年11月26日）のみで確認しています。ホテルは開業前のため、施設公式サイトの個別案内はまだありません。",
 "title": "水深140cmの水風呂と最上段だけのサウナ！ 和倉温泉「HOTEL ZEN SAUNA RESORT -和倉-」のSPA全貌が公開、開業は2027年3月へ変更",
 "updatedAt": "2026-12-02"
},
{
  "slug": "saden-sauna-train-shimoyoshida-opening-2026",
  "searchTitle": "サ電（SADEN）の料金と開業日｜2026年12月22日、平日2,900円・土日祝3,300円（120分）",
  "status": "published",
  "category": "opening",
  "title": "電車がサウナになった！ 引退車両を丸ごと使う「サ電（SADEN）」が12月22日に下吉田駅で開業、平日2,900円・120分制",
  "lead": "富士急行線・下吉田駅の線路上で、引退した鉄道車両「1000系1001号編成」を活用した日帰りサウナ施設「サ電（SADEN）」が2026年12月22日に開業します。車掌アナウンスと連動するオートロウリュや、運転席のボタンで始まる自動アウフグースなど、電車ならではの仕掛けがそろいます。",
  "publishedAt": "2026-12-03",
  "updatedAt": "2026-12-03",
  "prefecture": "山梨県",
  "facilityIds": [
    "manual-yamanashi-saden"
  ],
  "points": [
    "開業は2026年12月22日。場所は富士急行線・下吉田駅（山梨県富士吉田市新町二丁目8-12）で、引退車両「1000系1001号編成」を活用します。",
    "料金は平日2,900円、土日祝3,300円の120分制。営業時間は平日14時〜21時（最終入場19時30分）など曜日で変わります。",
    "予約は12月8日に先行予約（フジヤマコネクトシルバー会員以上）、12月15日に一般予約（フジヤマコネクト全会員）が始まります。",
    "開業記念として「サ電オリジナル開業記念ステッカー」を先着1,137名にプレゼント。水風呂列車の水風呂は深さ約70cmです。"
  ],
  "body": [
    {
      "type": "p",
      "text": "富士急行株式会社は、富士急行線・下吉田駅の線路上で開発を進めてきた日帰りサウナ施設「サ電（SADEN）」を、2026年12月22日に開業すると発表しました。使うのは、営業運行を終えた鉄道車両「1000系1001号編成」です。富士急行によると、営業運行を終えた電車車両をサウナ施設として活用する試みは日本初（同社調べ）で、富士急行創立100周年事業の一環として進められてきました。運営は、富士急グループでアウトドアリゾート事業を展開する株式会社ピカが担います。"
    },
    {
      "type": "h2",
      "text": "サウナは2両編成。「普通列車サウナ」と「寝台列車サウナ」"
    },
    {
      "type": "p",
      "text": "メインの「普通列車サウナ」は、向かい合うベンチシートや吊り革など、普段乗っている電車のようなレイアウトのサウナ室です。熱源には薪ストーブを採用し、座面を低めにして比較的穏やかな温度帯を目指すと案内されています。車窓からは富士山を望むことができ、窓際には実際のホームや行き交う電車を眺められるカウンター席も設けられます。「寝台列車サウナ」は寝台列車をモチーフにした二段ベッドのサウナ室で、天井に近い上段はしっかり熱く、下段は穏やかな温度で、電気ヒーターでのセルフロウリュも楽しめます。2つのサウナ室の間には「水風呂列車」があり、車内に深さ約70cmの水風呂を設けています。"
    },
    {
      "type": "h2",
      "text": "車掌アナウンスでロウリュ、運転席ボタンでアウフグース"
    },
    {
      "type": "p",
      "text": "電車ならではの仕掛けも公開されました。「普通列車サウナ」では、30分おきに本物の車掌によるアナウンスとともにロウリュが行われるオートロウリュを導入します。さらに、運転席のボタンを押すと自動でアウフグースが始まる仕掛けも用意され、運転士気分で熱波を起こせます。「寝台列車サウナ」では、寝台のボタンを押すと頭に水を浴びることができるギミックがあり、寝サウナの合間も演出が続きます。水風呂列車のそばには、踏切をモチーフにしたガッシングシャワーも設ける予定で、冷え込んだ冬場は水風呂の代わりにシャワーで体を冷やして外気浴へ進む使い方も勧められています。"
    },
    {
      "type": "h2",
      "text": "料金は平日2,900円・120分制。予約は12月8日と15日から"
    },
    {
      "type": "p",
      "text": "利用料金は平日2,900円、土日祝3,300円で、いずれも120分制です。営業時間は平日が14時から21時（最終入場19時30分）、土曜・連休初日と中日が11時から21時（最終入場19時30分）、日祝日が11時から20時（最終入場18時30分）です。予約の開始日は2段階で、12月8日にフジヤマコネクトのシルバー会員以上を対象とした先行予約、12月15日にフジヤマコネクト全会員を対象とした一般予約が始まります。開業を記念して、「サ電オリジナル開業記念ステッカー」が先着1,137名にプレゼントされます。グッズではサウナハット（税込3,700円）なども用意されます。"
    },
    {
      "type": "h2",
      "text": "1000系1001号編成は2024年12月に定期運用を終了した車両"
    },
    {
      "type": "p",
      "text": "使われる1000系1001号編成は、京王電鉄から譲り受けて1994年から富士急行線で運行を開始した車両です。2012年には京王電鉄で運行していた当時の塗装色に復元され、2024年12月15日に定期運用を終了しました。「サ電」は、富士急グループの「富士急サウナリゾート」の7施設目にあたります。同リゾートは「ととのいの最高峰へ」をコンセプトに、富士山エリアの「ホテルマウント富士」「ふじやま温泉」「PICA Fujiyama」など6施設を展開してきました。プロデュース協力はサウナ検索サイト「サウナイキタイ」で、下吉田駅の下車徒歩0分という立地とあわせて、駅そのものを楽しむサウナとして準備が進められています。"
    },
    {
      "type": "table",
      "caption": "サ電（SADEN）の概要（富士急行のプレスリリース）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "開業日",
          "2026年12月22日"
        ],
        [
          "料金",
          "平日2,900円／土日祝3,300円（120分制）"
        ],
        [
          "営業時間",
          "平日14時〜21時／土曜・連休初日・中日11時〜21時／日祝日11時〜20時"
        ],
        [
          "予約開始",
          "12月8日 先行予約／12月15日 一般予約"
        ],
        [
          "所在地",
          "山梨県富士吉田市新町二丁目8-12（富士急行線 下吉田駅）"
        ]
      ]
    }
  ],
  "caution": "営業時間は曜日で異なり、最終入場は閉店の1時間30分前です。予約はフジヤマコネクト会員向けに段階的に始まるため、対象と開始日を公式発表で確認してください。",
  "action": "一般予約は12月15日からです。開業記念ステッカーは先着1,137名のため、開業直後に行く場合は予約開始日に合わせて申し込んでください。",
  "sources": [
    {
      "label": "富士急行株式会社 プレスリリース「日本初！実際に運行していた電車を活用したサウナ施設サウナ電車『サ電（SADEN）』12月22日（火）オープン決定！」（2026年12月1日発表）",
      "url": "https://prtimes.jp/main/html/rd/p/000002126.000001110.html"
    },
    {
      "label": "富士急行株式会社「富士急サウナリゾート」公式ページ",
      "url": "https://www.fujikyu.co.jp/fujikyusaunaresort/index.html"
    }
  ],
  "sourcesCheckedAt": "2026-12-03",
  "heroAlt": "下吉田駅の線路上に停まる電車サウナ「サ電（SADEN）」のイメージ（生成画像）"
},
{
  "slug": "centurion-sauna-edo-tokyo-renewal-2026",
  "searchTitle": "ザ・センチュリオンサウナ 江戸東京のサウナ設備｜上野、2026年12月12日、最大26人のデュアルヒーター",
  "status": "published",
  "category": "renewal",
  "title": "上野で40年のサウナが「江戸下町の稽古場」に！ センチュリオンサウナ江戸東京が12月12日にリニューアル、最大26人のデュアルヒーターサウナ",
  "lead": "上野で40年親しまれた「上野ステーションホステル オリエンタル1」が、2026年12月12日に「ザ・センチュリオンサウナ レスト＆ステイ 江戸東京」としてリニューアルオープンします。4階大浴場には最大26人収容のデュアルヒーターサウナを計画し、サウナ・浴場・飲食・フィットネスを刷新します。",
  "publishedAt": "2026-12-03",
  "updatedAt": "2026-12-03",
  "prefecture": "東京都",
  "facilityIds": [
    "manual-tokyo-centurion-edo-tokyo"
  ],
  "points": [
    "リニューアルオープンは2026年12月12日。前身の「上野ステーションホステル オリエンタル1」は上野で40年続いた施設です。",
    "4階大浴場のサウナ室は最大26人収容のデュアルヒーターを計画。水温一桁台のシングル水風呂も計画されています。",
    "洗い場は17台、ロッカーは108人分を予定。1階フロント、2階飲食スペース、フィットネスエリアも新装します。",
    "コンセプトは「江戸下町の稽古場」。掲げるのは「地元貢献！王道昭和ストロングサウナ」で、オリジナルキャラクター「ポンさく家族」も登場します。"
  ],
  "body": [
    {
      "type": "p",
      "text": "株式会社センチュリオンインターナショナルは、上野の街で40年にわたり親しまれてきた「上野ステーションホステル オリエンタル1」を、2026年12月12日に「ザ・センチュリオンサウナ レスト＆ステイ 江戸東京」としてリニューアルオープンすると発表しました。長年受け継いできた下町の人情と、働く人々の日常に寄り添う姿勢を大切にしながら、サウナ・浴場をはじめ、フロント、飲食スペース、フィットネスエリアを刷新します。所在地は東京都台東区上野6丁目9番9号です。"
    },
    {
      "type": "h2",
      "text": "コンセプトは「江戸下町の稽古場」。鍛え、禊ぎ、清める場所へ"
    },
    {
      "type": "p",
      "text": "新たな空間コンセプトは「江戸下町の稽古場」です。力士が日々の稽古を通して自らの心身と向き合うように、日常を生きる人々が自分を整え、再び明日の一歩を踏み出すための場所と捉え、相撲に着想を得た「邪気を踏み鎮める」という発想を世界観の核にしています。掲げるメッセージは「奮い立たせよ。黄金の己を。」で、目指す姿として「地元貢献！王道昭和ストロングサウナ」が挙げられています。妥協知らずな熱さと冷たさ、ととのいエリア、肩肘張らずに過ごせる温かさを磨き、長年の利用者にも初めて訪れる人にも愛される施設を目指すとしています。"
    },
    {
      "type": "h2",
      "text": "4階大浴場に最大26人収容のデュアルヒーターサウナを計画"
    },
    {
      "type": "p",
      "text": "リニューアルの中心となる4階大浴場には、最大26人を収容するデュアルヒーターのサウナ室を計画しています。浴場には、大きな湯船と水風呂に加え、水温一桁台のシングル水風呂を計画し、休息スペースには、ととのいベンチやギャラクシーチェアを配置します。洗い場は17台、ロッカーは108人分を予定しています。サウナ室の収容人数と水風呂の温度帯は、いずれも公式発表では「計画」「予定」とされている段階の内容です。1階フロント、2階飲食スペース、フィットネスエリアも新装され、汗を流す時間から食事、休息まで館内での過ごし方が広がります。フィットネスエリアにはコワーキングスペース「ととのい道場」も設けられます。"
    },
    {
      "type": "p",
      "text": "館内のほかのエリアも新装されます。ロッカーエリアは「シックかつ大人が落ち着ける」空間として紹介され、フィットネスエリアとコワーキングスペース「ととのい道場」は、汗を流したあとの仕事や休息にも使える場所として計画されています。サウナと浴場だけでなく、着替え、食事、運動、仕事、休息までを1つの館内でつなぐ構成にすることで、仕事帰りの短時間利用から休日の滞在まで、滞在時間の長さに応じた使い方を選べる施設を目指しています。"
    },
    {
      "type": "h2",
      "text": "下町の温かさを届ける「ポンさく家族」も登場"
    },
    {
      "type": "p",
      "text": "江戸東京の世界観を彩るのが、オリジナルキャラクター「ポンさく家族」です。親しみやすいタヌキの姿で描かれた表情豊かな5人の家族で、江戸の伝統色「四十八茶百鼠」をイメージした落ち着いた色合いも特徴とされています。「熱いサウナ」と「温かい人情」の両方を大切にする施設の親しみやすさを、このキャラクターを通じて届けるとしています。仕事帰りに汗を流し、湯につかってひと息つき、街で食事を楽しみ、サウナで一日を締めくくる。そんな上野の日常とともに歩んできた場所の空気を引き継ぐことが、今回のリニューアルの前提になっています。"
    },
    {
      "type": "h2",
      "text": "40年から、その先の60年へ。上野の日常に根づくサウナの再出発"
    },
    {
      "type": "p",
      "text": "発表では「40年から、その先の60年へ」とうたい、上野の街の人々が誇れるサウナとして新しい歴史を重ねていくとしています。仕事に向かう人も、街を楽しむ人も、自分の時間を取り戻したい人も、ここで汗を流してくつろぎ、それぞれの日常へ戻っていく場所を目指すという位置づけです。リニューアルオープンは2026年12月12日です。設備の仕様には計画段階のものが含まれるため、実際の営業内容や料金は、オープン後に施設公式サイトの案内で確認してください。"
    },
    {
      "type": "table",
      "caption": "ザ・センチュリオンサウナ レスト＆ステイ 江戸東京 リニューアルの概要（運営会社のプレスリリース）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "リニューアルオープン",
          "2026年12月12日"
        ],
        [
          "前身施設",
          "上野ステーションホステル オリエンタル1（上野で40年）"
        ],
        [
          "サウナ室",
          "4階大浴場に最大26人収容のデュアルヒーターを計画"
        ],
        [
          "水風呂",
          "大きな水風呂に加え、水温一桁台のシングル水風呂を計画"
        ],
        [
          "洗い場・ロッカー",
          "洗い場17台、ロッカー108人分を予定"
        ],
        [
          "所在地",
          "東京都台東区上野6丁目9番9号"
        ]
      ]
    }
  ],
  "caution": "サウナ室の収容人数、水風呂、洗い場、ロッカーはいずれも公式発表で「計画」「予定」とされた内容です。確定した仕様や料金は、オープン後の施設公式サイトで確認してください。",
  "action": "リニューアルオープンは2026年12月12日です。オープン直後は混雑も予想されるため、営業時間と料金を公式サイトで確認してから出かけてください。",
  "sources": [
    {
      "label": "株式会社センチュリオンインターナショナル プレスリリース「上野で40年。下町に愛されたサウナが、新たな歴史へ。『ザ・センチュリオンサウナ レスト＆ステイ 江戸東京』12月12日リニューアルオープン。」（PR TIMES配信）",
      "url": "https://adv.tokyo-np.co.jp/prtimes/article215345/"
    },
    {
      "label": "ザ・センチュリオンサウナ レスト＆ステイ 江戸東京 公式サイト",
      "url": "https://www.centurion-hotel.com/edo_tokyo/"
    }
  ],
  "sourcesCheckedAt": "2026-12-03",
  "heroAlt": "上野の「ザ・センチュリオンサウナ レスト＆ステイ 江戸東京」の大浴場のイメージ（生成画像）"
},
{
  "slug": "totonoi-osama-2026-facility-battle",
  "searchTitle": "ととのい王決定戦2026（サの国）｜2026年12月1日〜31日、施設対抗戦を新設、参加無料",
  "status": "published",
  "category": "event",
  "title": "推し施設を全国一にできる！ 「ととのい王決定戦 2026」が12月1日開幕、今年は施設対抗戦が新設・参加費無料",
  "lead": "サウナ記録アプリ「サの国」（株式会社100plus）が、「ととのい王決定戦 2026」を2026年12月1日から31日まで開催しています。サウォッチで計測する「ととのい値」を競う個人戦に加え、今年は施設ごとの順位を競う「施設対抗戦」が新たに始まりました。",
  "publishedAt": "2026-12-03",
  "updatedAt": "2026-12-03",
  "prefecture": "全国",
  "facilityIds": [
    "manual-aichi-wellbe-imaike",
    "st-chiba-1764",
    "st-iwate-1350"
  ],
  "eventEndDate": "2026-12-31",
  "points": [
    "開催期間は2026年12月1日から12月31日まで。事前エントリーは2026年11月24日から受付中です。",
    "部門は個人戦と、今年新設の施設対抗戦。参加費は無料で、挑戦は1日1回、期間中は何度でもできます。",
    "施設対抗戦の対象は、期間中の参加者（ユニークユーザー）が10名以上の施設。スコアは参加者の最高ととのい値の上位30%の平均です。",
    "2025年大会のエントリーは4,982人。個人戦1位にはオリジナルサウナハットとオリジナルタオル（限定品）が贈られます。"
  ],
  "body": [
    {
      "type": "p",
      "text": "株式会社100plusが運営するサウナ記録アプリ「サの国」は、2026年12月1日から12月31日まで「ととのい王決定戦 2026」を開催しています。全国のサウナ施設でサウナウォッチ（サウォッチ）を着けて心拍を計測し、サ録に表示される「ととのい値」の高さを競う大会です。2026年大会では、これまでの個人戦に加えて、施設ごとの順位を競う「施設対抗戦」が新たに始まりました。参加費は無料で、必要なのはサの国アプリとサウォッチ、そして対象施設でのチェックインです。"
    },
    {
      "type": "h2",
      "text": "スコアは「ととのい値」。我慢の強さが有利になる設計ではない"
    },
    {
      "type": "p",
      "text": "競うのは、サウォッチで計測した「ととのい値」です。ととのい値は安全性に関わる要素も含めて算出する指標で、無理な入り方をするとスコアは大きく下がると案内されています。経験の長さや我慢の強さが有利になる設計ではないため、サウナ歴に関係なく優勝を狙えます。個人戦は、期間中に挑戦したサ録のうち、いちばん高いととのい値で順位が決まります。挑戦できるのは1日1回で、毎日午前4時にリセットされ、期間中は何度でも挑戦できます。昨年の2025年大会には4,982人がエントリーし、1位から3位は99点台の小数点の差で争われました。"
    },
    {
      "type": "h2",
      "text": "新設の施設対抗戦は「上位30%の平均」。小規模店にも同じ土俵"
    },
    {
      "type": "p",
      "text": "今年から始まる施設対抗戦では、通い慣れたホームサウナや推しサウナで挑戦すると、自分のととのい値がそのままその施設のスコアになります。施設対抗戦のために別のエントリーは要りません。対象になるのは、期間中の参加者（ユニークユーザー）が10名以上の施設です。施設のスコアは、参加者ごとにその施設で記録した期間中の最高ととのい値を取り、高い順に並べた上位30%の平均で決まります。端数は切り上げで、30%が5名に満たない施設は上位5名の平均です。人数ではなく割合で決めるため、参加者が多い施設ほど多くの人の記録で平均され、一部の突出した記録の影響が薄まります。同点のときは参加者の多い施設が上位になります。"
    },
    {
      "type": "h2",
      "text": "参加は3ステップ。対応サウォッチは3機種"
    },
    {
      "type": "p",
      "text": "参加の手順は3ステップです。まず、サの国アプリのイベント「トトノイ-１」から「ととのい王決定戦 2026」にエントリーします。次に、対象施設でチェックインし、サウォッチで心拍を計測しながらサウナに入ります。最後にサ録を作成し、基本情報の「挑戦できるトトノイ-１の選択」で「ととのい王決定戦 2026」にチェックを入れて送信します。対応するサウォッチはSAWATCH-3、SHOWDOWN 1、Gakkenモデルの3機種です。対象施設は、施設として運営され、サの国に登録されているサウナ施設で、自宅などの完全なプライベートサウナや、スマートウォッチを使えない施設では挑戦できません。挑戦したあとは、そのサ録の施設を変更できない点にも注意が必要です。"
    },
    {
      "type": "h2",
      "text": "記念品と限定サ印も。結果の途中経過は公開されない"
    },
    {
      "type": "p",
      "text": "上位入賞者には記念品が贈られます。個人戦は1位にオリジナルサウナハットとオリジナルタオル（限定品）、2〜10位にMOKU Tech マーベラスタオル（限定品）、11〜37位にMOKU Tech サの国タオル（限定品）です。施設対抗戦は、優勝施設の上位5名にオリジナルタオル（限定品）が贈られます。順位に応じた限定サ印も用意され、個人戦100位以内には順位ごとのバッジが、大会に挑戦した全員には「ととのい王決定戦 -挑戦者-」のサ印が付与されます。大会の結果は確定したあとに公開され、開催中の途中経過は公開されません。開催は12月31日までです。大会の速報や、ととのうためのコツ、ウォッチとアプリの使い方は、主催者のXアカウント（@100plusSanokuni）でも案内されます。ルールの詳しい解説は、ととのいハックTVの解説動画（約6分）でも公開されています。"
    },
    {
      "type": "table",
      "caption": "ととのい王決定戦 2026の概要（株式会社100plusのプレスリリース）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "開催期間",
          "2026年12月1日〜12月31日"
        ],
        [
          "部門",
          "個人戦、施設対抗戦（新設）"
        ],
        [
          "参加費",
          "無料（施設の利用料は各自負担）"
        ],
        [
          "挑戦回数",
          "1日1回、期間中は何度でも可"
        ],
        [
          "施設対抗戦の対象",
          "期間中の参加者が10名以上の施設（スコアは上位30%の平均）"
        ]
      ]
    }
  ],
  "caution": "参加にはサの国アプリと対応サウォッチ（SAWATCH-3、SHOWDOWN 1、Gakkenモデル）が必要です。挑戦したサ録の施設はあとから変更できません。記念品は制作中のものを含むため、内容が一部変わる可能性があります。",
  "action": "アプリのイベント「トトノイ-１」からエントリーし、対象施設でチェックインしてから計測してください。施設対抗戦の対象まであと何人かは、アプリの施設詳細で確認できます。",
  "sources": [
    {
      "label": "株式会社100plus プレスリリース「『ととのい王決定戦 2026』12月1日開幕。今年は個人戦＋施設別対抗戦！」（2026年12月1日発表）",
      "url": "https://prtimes.jp/main/html/rd/p/000000013.000089156.html"
    },
    {
      "label": "株式会社100plus「ととのい王決定戦 2026」大会ページ（サの国）",
      "url": "https://info.sanokuni.com/ja/articles/1161-totonoi-1-totonoi-championship-2026"
    }
  ],
  "sourcesCheckedAt": "2026-12-03",
  "heroAlt": "サウォッチを着けてサウナに入る「ととのい王決定戦 2026」参加者のイメージ（生成画像）"
},
{
  "slug": "fuua-atami-tenbo-sauna-renewal-2026",
  "searchTitle": "オーシャンスパ Fuua（熱海）展望サウナのリニューアル｜2026年12月20日、約70〜90℃に高温化",
  "status": "published",
  "category": "renewal",
  "title": "海を見ながら90℃！ 熱海Fuuaの展望サウナが12月20日に生まれ変わる、清水みさと監修・約45℃から高温化",
  "lead": "熱海のオーシャンスパ Fuua（ATAMI BAY RESORT KORAKUEN）の展望サウナが、2026年12月20日にリニューアルオープンします。清水みさとさんの監修で、これまで約45℃だった設定を約70〜90℃の高温に引き上げ、オートロウリュと循環ファンを新設します。",
  "publishedAt": "2026-12-04",
  "updatedAt": "2026-12-04",
  "prefecture": "静岡県",
  "facilityIds": [
    "manual-shizuoka-fuua"
  ],
  "points": [
    "展望サウナのリニューアルオープンは2026年12月20日。現在は改修工事のため展望サウナを休止中で、露天立ち湯や眺望内湯など他の浴槽は通常どおり利用できます。",
    "温度設定は従来の約45℃から約70〜90℃へ。清水みさとさんが最適な温度設定の検討にも加わり、新しいととのい椅子の選定も担当しました。",
    "リニューアル当日から、土日祝・特定日の割増料金が変わります。大人は330円から550円へ、小人は220円から440円へ改定されます。",
    "施設の営業時間は10時から22時まで（最終入館21時）。東京駅からJR熱海駅までは新幹線で約50分で、駅と施設の間には無料シャトルバスが運行されています。"
  ],
  "body": [
    {
      "type": "p",
      "text": "ATAMI BAY RESORT KORAKUENの日帰り温泉施設、オーシャンスパ Fuuaは、浴場内の展望サウナを2026年12月20日にリニューアルオープンします。運営する東京ドーム・リゾートオペレーションズが12月3日に発表しました。展望サウナは相模灘を見渡せる窓が特徴で、眺めはそのままに、熱の質を大きく変える改修です。改修工事の期間中、展望サウナは休止していますが、露天立ち湯、眺望内湯、水素泉、冷水泉は通常どおり利用できると案内されています。"
    },
    {
      "type": "h2",
      "text": "約45℃から約70〜90℃へ。監修は清水みさとさん"
    },
    {
      "type": "p",
      "text": "今回の監修は、サウナ好きとして知られる俳優・タレントの清水みさとさんです。清水さんは最適な温度設定の検討に加わり、新設するととのい椅子の選定も担当しました。温度は従来の約45℃から約70〜90℃の高温設定へ引き上げられます。清水さんのコメントは「この絶景を眺めながら、もっと熱いサウナに入れたら！」という思いから始まったことが、発表文で紹介されています。座席のレイアウトや快適さもあわせて見直され、高品質なサウナマットとしてエステック社製のマットが採用されます。"
    },
    {
      "type": "h2",
      "text": "オートロウリュと循環ファンで、熱を部屋全体へ"
    },
    {
      "type": "p",
      "text": "設備面では、サウナストーンへ自動で水をかけるオートロウリュを新たに導入し、蒸気と熱を室内に均一に行き渡らせる循環ファンも新設します。あわせて、スタッフが熱海の柑橘を使ったアロマでロウリュを行うサービスも予定されています。オートロウリュとスタッフによるアロマロウリュの頻度は、温度と心地よさを追求しながら清水さんとともに決めていくとしています。熱くなったあとの環境も変わります。清水さんが選んだととのい椅子が新しく置かれ、浴場内のととのい椅子の数も増えます。露天エリアでは海の景色と海風を受けながら休めます。"
    },
    {
      "type": "h2",
      "text": "部屋のための書き下ろしBGMと、今後のサ飯計画"
    },
    {
      "type": "p",
      "text": "室内のBGMは、ドラマ「サ道」の音楽も手がけた、とくさしけんごさんによる書き下ろしのオリジナル楽曲です。テーマは「海や心の水平」で、サウナ室から見える相模灘の水平線と調和する音楽を目指したと説明されています。今後の展開として、カレーやピザをサ飯メニューの候補とする計画や、オリジナルグッズなどのサービスも検討中とされ、決まり次第案内される予定です。こちらは計画段階の発表であり、提供が確定したメニューではない点に注意してください。"
    },
    {
      "type": "h2",
      "text": "料金は割増分が改定。営業時間は10時から22時まで"
    },
    {
      "type": "p",
      "text": "リニューアル当日の2026年12月20日から、土日祝・特定日の割増料金が改定されます。大人は330円から550円へ、小人は220円から440円へ変わります。改定後の料金の詳細と特定日のカレンダーは、Fuuaの公式ホームページで確認するよう案内されています。施設の営業時間は10時から22時まで、最終入館は21時です。アクセスは、東京駅から新幹線でJR熱海駅まで約50分、熱海駅とATAMI BAY RESORT KORAKUENの間は無料シャトルバスが運行されています。宿泊棟の熱海後楽園ホテルは全室オーシャンビューのタワー館とAQUA SQUAREからなり、客室数は189室です。"
    },
    {
      "type": "p",
      "text": "ATAMI BAY RESORT KORAKUENは、熱海後楽園ホテル、オーシャンスパ Fuua、レストラン「HARBOR'S W」、フードマーケット「ラ 伊豆マルシェ in IZU-ICHI」で構成されるリゾートです。Fuuaは熱海でも最大級の日帰り温泉施設と案内されており、今回のリニューアルは、その中核である展望サウナの熱の体験を、眺めの体験に負けない水準へ引き上げる改修と位置づけられます。予約センターの電話番号は0557-81-0041と発表文に記載されています。年末の熱海旅行と合わせる場合は、宿泊と日帰り入館で利用条件が異なるため、利用形態ごとに公式の案内を確認してください。"
    },
    {
      "type": "table",
      "caption": "展望サウナ リニューアルの概要（東京ドーム・リゾートオペレーションズの発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "リニューアルオープン",
          "2026年12月20日"
        ],
        [
          "温度設定",
          "約45℃から約70〜90℃へ変更"
        ],
        [
          "新設備",
          "オートロウリュ、循環ファン、書き下ろしBGM"
        ],
        [
          "割増料金（土日祝・特定日）",
          "大人330円→550円、小人220円→440円"
        ],
        [
          "営業時間",
          "10:00〜22:00（最終入館21:00）"
        ]
      ]
    }
  ],
  "caution": "展望サウナは改修工事のためリニューアルオープンまで休止中です。改定後の料金の詳細と特定日の扱いは、訪問前にFuua公式ホームページで確認してください。サ飯やグッズは計画・検討段階の発表で、提供確定ではありません。",
  "action": "12月20日以降に訪れる場合は、公式ホームページで当日の料金区分（特定日に当たるかどうか）と展望サウナの運行状況を確認してから出かけてください。",
  "sources": [
    {
      "label": "株式会社東京ドーム・リゾートオペレーションズ プレスリリース「オーシャンスパ Fuua 展望サウナ リニューアル」（2026年12月3日発表、PR TIMES）",
      "url": "https://prtimes.jp/main/html/rd/p/000000046.000080835.html"
    },
    {
      "label": "オーシャンスパ Fuua 公式サイト（ATAMI BAY RESORT KORAKUEN）",
      "url": "https://www.atamibayresort.com/fuua/"
    }
  ],
  "sourcesCheckedAt": "2026-12-04",
  "heroAlt": "相模灘を見渡す熱海Fuua展望サウナのリニューアルを伝えるイメージ（生成画像）"
},
{
  "slug": "awakamura-tateyama-opening-2026",
  "searchTitle": "安房神邨（館山・波左間）のオープン｜2026年12月22日開業、Sea Sauna Shackから徒歩約3分",
  "status": "published",
  "category": "opening",
  "title": "古民家が「養生」の宿に！ Sea Sauna Shackのバリカラーが館山・波左間に『安房神邨』を12月22日開業",
  "lead": "貸切サウナSea Sauna Shackを運営するバリカラーが、千葉県館山市波左間に古民家を再生した小規模宿泊施設「安房神邨（AWAKAMURA）」を2026年12月22日に開業します。Sea Sauna Shackから徒歩約3分の場所で、サウナと露天風呂、食、ハーブガーデンと畑を組み合わせた宿です。",
  "publishedAt": "2026-12-04",
  "updatedAt": "2026-12-04",
  "prefecture": "千葉県",
  "facilityIds": [
    "si-chiba-10970"
  ],
  "points": [
    "開業は2026年12月22日。所在地は千葉県館山市波左間932で、姉妹施設Sea Sauna Shackから徒歩約3分の古民家を再生した宿です。",
    "Sea Sauna Shackは同じ波左間で2021年3月に開業。館山湾と富士山の眺望、薪ストーブの熱、天然地下水の水風呂が特徴と案内されています。",
    "プロジェクトは館山市のふるさと納税型クラウドファンディングの対象で、実施期間は2026年10月3日から12月31日まで、目標金額は1,000万円です。",
    "客室数・定員・宿泊料金は発表文に記載がありません。食事や体験は開業後、運営状況に応じて段階的に展開するとしています。"
  ],
  "body": [
    {
      "type": "p",
      "text": "株式会社バリカラーは、千葉県館山市波左間の古民家を再生した小規模宿泊施設「安房神邨（AWAKAMURA）」を2026年12月22日に開業します。同社は同じ波左間で貸切サウナSea Sauna Shackを運営しており、新しい宿はそこから徒歩約3分の場所にあります。テーマは入浴と自然の循環で、コンセプトには「ととのう」だけでなく自分を養う「養生」が掲げられています。発表は12月1日に行われました。"
    },
    {
      "type": "h2",
      "text": "4つの体験：入浴・滞在・食・自然の循環"
    },
    {
      "type": "p",
      "text": "宿の体験は4つで構成されます。第一は入浴で、Sea Sauna Shackで培った入浴のノウハウを受け継ぐサウナと露天風呂を、数時間の枠ではなく1泊の滞在の中で自分のタイミングで繰り返し楽しめる形にします。第二は滞在で、波左間の日本家屋が持つ古い柱や梁、真壁の造りを残し、地元の土を使った土壁など自然素材を生かして改修しました。第三は食で、館山の海と里山の食材を中心に、自家栽培のハーブや野菜も使い、薪火の調理や素材そのものの味わいを大切にした料理を提供します。第四は自然の循環で、敷地内のハーブガーデンと畑で育てたハーブを、ハーブティーや料理、サウナの香りに使います。将来的には養蜂や加工品、季節の体験も計画しているとしています。"
    },
    {
      "type": "h2",
      "text": "「邨」に込めた狙い。大規模リゾートではない"
    },
    {
      "type": "p",
      "text": "施設名の「邨（むら）」には、この場所が1軒の宿で終わらず、人・自然・食・文化・仕事を少しずつつなぎ、館山へのリピーターを増やしていきたいという意図が込められていると説明されています。大規模なリゾート開発ではないことが、発表文でも明確にされています。Sea Sauna Shackは2021年3月に波左間で開業し、館山湾と富士山の眺望、薪ストーブの熱、天然地下水の水風呂が魅力と案内されてきました。新しい宿は、その日帰り・貸切の体験を「泊まって繰り返す」形へ広げる試みです。"
    },
    {
      "type": "h2",
      "text": "市の制度とクラウドファンディングで進む再生"
    },
    {
      "type": "p",
      "text": "このプロジェクトは、館山市の「クラウドファンディング型企業誘致・起業支援補助金」の認定を受けています。あわせて、館山市のふるさと納税型クラウドファンディングが2026年10月3日から12月31日まで実施されており、目標金額は1,000万円です。集まった資金は、古民家の改修、入浴環境の整備、土地の循環を育てる取り組みに充てるとしています。運営するバリカラーは、館山でSea Sauna Shackを運営するほか、不動産・建築・デザイン・施設運営を手がける会社です。"
    },
    {
      "type": "h2",
      "text": "予約は専用ページから。料金は発表に記載なし"
    },
    {
      "type": "p",
      "text": "予約は専用の予約ページで受け付けています。ただし今回の発表文には、客室数や定員、宿泊料金の記載はありません。食事や体験についても、開業後の運営状況に応じて段階的に展開するとしているため、泊まりたい内容がいつから利用できるかは、予約ページと公式の案内で最新情報を確認してください。施設概要として公表されているのは、施設名「安房神邨（AWAKAMURA）」、古民家を使った小規模宿泊施設という形態、客室・サウナ・露天風呂・食事提供・ハーブガーデン・畑などの主な設備と体験です。"
    },
    {
      "type": "p",
      "text": "Sea Sauna Shackについては、発表文で、サウナ検索サイト「サウナイキタイ」の貸切サウナカテゴリーで「イキタイ」登録数が1位だったこと（2026年11月時点の同サイトの貸切サウナ一覧に基づく、発表文の注記）と、2021年のサウナシュラン受賞も紹介されています。実績のある貸切サウナの運営者が、その徒歩圏内に「泊まれる場所」を作ることで、波左間という地域そのものへの滞在を提案する形です。"
    },
    {
      "type": "table",
      "caption": "安房神邨（AWAKAMURA）の概要（バリカラーの発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "開業日",
          "2026年12月22日"
        ],
        [
          "所在地",
          "千葉県館山市波左間932"
        ],
        [
          "形態",
          "古民家を再生した小規模宿泊施設"
        ],
        [
          "主な設備・体験",
          "客室、サウナ、露天風呂、食事、ハーブガーデン、畑"
        ],
        [
          "姉妹施設",
          "Sea Sauna Shack（徒歩約3分、2021年3月開業）"
        ]
      ]
    }
  ],
  "caution": "客室数・定員・宿泊料金は発表文に記載がありません。食事や体験は開業後に段階的な展開とされているため、予約前に公式の案内で提供内容を確認してください。",
  "action": "予約ページで空き状況と提供内容を確認してください。Sea Sauna Shackと組み合わせる場合は、両施設の予約枠と移動時間（徒歩約3分）をあわせて確認すると計画が立てやすくなります。",
  "sources": [
    {
      "label": "株式会社バリカラー プレスリリース「安房神邨（AWAKAMURA）開業」（2026年12月1日発表、PR TIMES）",
      "url": "https://prtimes.jp/main/html/rd/p/000000001.000195692.html"
    },
    {
      "label": "安房神邨 予約ページ",
      "url": "https://go-kamura.reservation.jp/ja/hotels/awakamura"
    }
  ],
  "sourcesCheckedAt": "2026-12-04",
  "heroAlt": "館山市波左間の古民家を再生した宿「安房神邨」の開業を伝えるイメージ（生成画像）"
},
{
  "slug": "okazaki-rakunoyu-traffic-safety-2026",
  "searchTitle": "おかざき楽の湯の交通安全フェア（岡崎警察署とコラボ）｜2026年12月1日〜25日",
  "status": "published",
  "category": "event",
  "title": "金色の湯と赤い塩！ おかざき楽の湯で岡崎警察署と「湯断大敵！交通安全フェア」、12月25日まで・6日はパトカー展示",
  "lead": "愛知県岡崎市のおかざき楽の湯が、岡崎警察署と連携した「湯断大敵！交通安全フェア」を2026年12月1日から12月25日まで開催しています。ゴールド免許をイメージした金色の湯、赤い塩のパトカーサウナ、パトカー型の器のキッズメニューが登場し、12月6日には駐車場で実物のパトカー展示も行われます。",
  "publishedAt": "2026-12-04",
  "updatedAt": "2026-12-04",
  "prefecture": "愛知県",
  "facilityIds": [
    "manual-aichi-okazaki-rakunoyu"
  ],
  "eventEndDate": "2026-12-25",
  "points": [
    "開催期間は2026年12月1日から12月25日までの25日間。会場は愛知県岡崎市庄司田のおかざき楽の湯です。",
    "パトカー展示は2026年12月6日11時から15時まで、施設の駐車場で実施。岡崎警察署のパトカーを間近で見て、車内も見学できます。",
    "館内レストラン「楽然」のコラボキッズメニューは、パトカー型の器のパトカープレート790円と、キッズおかざきまぜめん（温・冷）480円。いずれも税込価格です。",
    "おかざき楽の湯の開業は2007年1月。運営するナカシロは名古屋市守山区に本社を置き、「サステナブロ®」として銭湯を地域交流の拠点にする取り組みを進めています。"
  ],
  "body": [
    {
      "type": "p",
      "text": "大庭園露天風呂 おかざき楽の湯（愛知県岡崎市）は、岡崎警察署と連携した「湯断大敵！交通安全フェア」を2026年12月1日から12月25日まで開催しています。タイトルは「油断大敵」を湯にかけた言葉遊びで、入浴・サウナ・食を交通安全のモチーフに変え、家族で安全について話すきっかけにする企画です。運営する株式会社ナカシロが12月1日に発表しました。"
    },
    {
      "type": "h2",
      "text": "金色の「ゴールド免許の湯」と、赤い塩の「パトカーサウナ」"
    },
    {
      "type": "p",
      "text": "フェアの中心は2つのコラボレーション風呂とサウナです。露天の季節の香り湯では、優良運転者のゴールド免許をイメージした金色の湯「ゴールド免許の湯」を、12月1日から25日までの期間中ずっと実施します。もう一つはスチーム塩サウナの「パトカーサウナ」で、パトカーの赤い警告灯をイメージした赤い塩が塩サウナに用意されます。どちらも既存の浴槽とサウナを使った期間限定の演出で、サウナの温度設定の変更は発表されていません。"
    },
    {
      "type": "h2",
      "text": "12月6日は駐車場に実物のパトカーが来る"
    },
    {
      "type": "p",
      "text": "子ども向けの目玉は、2026年12月6日11時から15時まで施設の駐車場で行われるパトカー展示です。岡崎警察署のパトカーを間近で見られるほか、車内も見学できます。発表では、子どもの「かっこいい！見てみたい！」という興味が、親子で交通安全について話す入り口になることを狙いとしています。通勤・通学・買い物など日常の移動で欠かせない交通安全を、地域の人が集まるお風呂の場で扱うことが、警察署と連携した理由として説明されています。"
    },
    {
      "type": "h2",
      "text": "レストラン「楽然」にはパトカー型の器のキッズメニュー"
    },
    {
      "type": "p",
      "text": "館内レストラン「楽然」では、パトカー型の器で提供するキッズメニュー2品が登場します。パトカープレートは790円、キッズおかざきまぜめん（温・冷）は480円で、いずれも税込価格です。提供期間はフェアと同じ12月1日から25日までです。入浴とサウナだけでなく、食事の時間まで交通安全のテーマで統一し、家族連れが1日を通して企画に参加できる構成になっています。なお、施設自体の入館料は今回の発表に記載がありません。"
    },
    {
      "type": "h2",
      "text": "「サステナブロ®」の一環。お風呂から地域を温める"
    },
    {
      "type": "p",
      "text": "ナカシロは、持続可能な銭湯を目指すプロジェクト「サステナブロ®」を進めており、温泉施設を地域交流の拠点と位置づけています。今回のフェアもその一環で、「お風呂から地域を温める」という考えのもと、今後も地域・行政・企業と連携していく方針が発表文に記されています。おかざき楽の湯は2007年1月に開業した施設で、所在地は岡崎市庄司田1丁目14-14です。フェアは12月25日までで、パトカー展示は12月6日の1日限りなので、日程を間違えないよう注意してください。"
    },
    {
      "type": "p",
      "text": "年末の帰省や冬休みで家族連れが増える時期の開催であることも、このフェアの背景です。子どもがパトカーに興味を持つ入口と、大人がゴールド免許を意識する入口の両方を用意し、世代の違う来館者がそれぞれの形で交通安全に触れられるよう設計されています。お風呂という日常の場で、説教ではなく体験として安全を扱う点が、警察署と温浴施設の連携ならではの形です。フェアの内容は発表時点のもので、塩や湯の演出内容が変更になる場合は施設の案内が優先します。"
    },
    {
      "type": "p",
      "text": "会場のおかざき楽の湯は「大庭園露天風呂」を掲げる施設で、施設の電話番号は0564-71-1010と発表文に記載されています。岡崎市内から家族で訪れる場合は、パトカー展示のある12月6日と、それ以外のフェア期間中で、駐車場や館内の混み具合が変わることも考えられます。展示の時間帯は11時から15時までの4時間に限られるため、展示を目的に行く日は到着時刻をこの時間帯に合わせるのが確実です。"
    },
    {
      "type": "table",
      "caption": "湯断大敵！交通安全フェアの概要（ナカシロの発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "開催期間",
          "2026年12月1日〜12月25日"
        ],
        [
          "コラボ風呂・サウナ",
          "ゴールド免許の湯、パトカーサウナ（赤い塩）"
        ],
        [
          "パトカー展示",
          "2026年12月6日 11:00〜15:00（駐車場）"
        ],
        [
          "キッズメニュー",
          "パトカープレート790円、キッズおかざきまぜめん480円"
        ],
        [
          "連携先",
          "岡崎警察署"
        ]
      ]
    }
  ],
  "caution": "パトカー展示は2026年12月6日11時から15時までの1日限りです。施設の入館料は発表に記載がないため、訪問前に施設公式サイトで料金を確認してください。",
  "action": "パトカー展示を見たい場合は12月6日の11時から15時に合わせて訪れてください。コラボ風呂・サウナとキッズメニューは12月25日までです。",
  "sources": [
    {
      "label": "株式会社ナカシロ プレスリリース「湯断大敵！交通安全フェア」（2026年12月1日発表、PR TIMES）",
      "url": "https://prtimes.jp/main/html/rd/p/000000145.000134252.html"
    },
    {
      "label": "おかざき楽の湯 公式サイト",
      "url": "https://rakunoyu.com/okazaki/"
    }
  ],
  "sourcesCheckedAt": "2026-12-04",
  "heroAlt": "おかざき楽の湯の交通安全フェアで展示されるパトカーと金色の湯のイメージ（生成画像）"
},
{
  "slug": "obu-matsumoto-24th-anniversary-2026",
  "searchTitle": "林檎の湯屋おぶ～の24周年祭（松本）｜2026年12月9日〜20日、生りんご風呂は12月10日",
  "status": "published",
  "category": "event",
  "title": "生りんご風呂は開湯日の1日だけ！ 松本「林檎の湯屋おぶ～」24周年祭は12月9日〜20日、景品総額30万円相当の大抽選会も",
  "lead": "長野県松本市の「林檎の湯屋おぶ～」が、2026年12月9日から20日まで「24周年祭」を開催します。開湯日の12月10日には露天風呂「酸素の湯」で生りんご風呂を実施。期間中は景品総額30万円相当の大抽選会、優勝賞金10万円の第2回長野県アマチュアアウフグースコンテスト、岩盤温浴370円の特別料金などが並びます。",
  "publishedAt": "2026-12-05",
  "updatedAt": "2026-12-05",
  "prefecture": "長野県",
  "facilityIds": [
    "st-nagano-377"
  ],
  "eventEndDate": "2026-12-20",
  "points": [
    "開催期間は2026年12月9日（水）から20日（日）までの12日間。会場は長野県松本市石芝3-9-44の林檎の湯屋おぶ～です。",
    "生りんご風呂は開湯日の2026年12月10日（木）限定で、露天風呂「酸素の湯」で実施します。",
    "第2回長野県アマチュアアウフグースコンテストは12月16日（水）と19日（土）に岩盤温浴「松蒸洞」で開催。優勝賞金10万円、準優勝5万円です。",
    "期間中は岩盤温浴が特別料金370円（追加200円で蜂蜜ドリンク付き）。周年祭限定サウナくじは1回500円です。",
    "2026年12月10日（木）の「おぶ～RISE会員謝恩デー」は会員の入浴料が半額になります（当日入会は対象外）。"
  ],
  "body": [
    {
      "type": "p",
      "text": "長野県松本市の温浴施設「林檎の湯屋おぶ～」が、2026年12月9日（水）から20日（日）まで「24周年祭」を開催します。運営する株式会社オーチャードが12月4日に発表しました。期間中は、景品総額30万円相当の大抽選会をはじめ、アマチュアアウフグースコンテストや親子向けの入浴マナーかるた大会などを実施し、家族連れからサウナファンまで楽しめる企画を用意したとしています。施設名の由来でもある「りんご」を主役にした開湯日限定の風呂が、今回の目玉です。"
    },
    {
      "type": "h2",
      "text": "12月10日だけの「生りんご風呂」と、3日替わりの生薬・ハーブ風呂"
    },
    {
      "type": "p",
      "text": "開湯日の12月10日（木）は、露天風呂「酸素の湯」で「生りんご風呂」を開催します。湯面に浮かぶ生のりんごを眺めながら入る、開湯日ならではの入浴です。屋内風呂「石芝の湯」では、3日ごとに内容を替えて生薬風呂とハーブ風呂を実施します。発表で名前が挙がっているのは、生薬風呂「火龍湯」と、レモングラスジンジャー、ラベンダーカモミール、ペパーミントのハーブ風呂です。生りんご風呂は10日の1日限りなので、目当ての場合は日付を間違えないよう注意してください。"
    },
    {
      "type": "h2",
      "text": "優勝賞金10万円のアマチュアアウフグースコンテスト"
    },
    {
      "type": "p",
      "text": "サウナファン向けの中心企画が、12月16日（水）と19日（土）に岩盤温浴「松蒸洞」で開かれる「第2回長野県アマチュアアウフグースコンテスト」です。アマチュアの出場者が演目を披露し、優勝者には10万円、準優勝者には5万円の賞金が贈られます。観覧は参加無料ですが、別途岩盤温浴料が必要です。このほか、施設所属スタッフによる「プレミアムアウフグース」が事前予約制で開かれ、12月11日（金）にBIBI、12日（土）にオカミチオ、13日（日）になみきんぐ、20日（日）にたくとが出演します。12月18日（金）22:00から24:00までは、サウナぶ～会員限定の「サウナぶ～忘年会」も事前予約制で開催されます。"
    },
    {
      "type": "h2",
      "text": "抽選会、かるた大会、岩盤温浴370円の特別料金"
    },
    {
      "type": "p",
      "text": "期間中は、館内で抽選券や補助券を集めて参加する「大抽選会」を開催します。景品は総額30万円相当です。12月19日（土）18:00からは2階ラウンジで「入浴マナーかるた大会」を参加無料で開き、親子でかるたを楽しみながらお風呂のマナーを学べます。こぶ～会員限定の「めざせ！こぶ～マスター!!」では、館内を巡るマナークイズに全問正解した子どもに「こぶ～マスター認定証」が進呈されます。周年祭期間中は岩盤温浴を特別料金370円で利用でき、追加200円で蜂蜜ドリンクも楽しめます。サウナ関連グッズが当たる「周年祭限定サウナくじ」は1回500円です。"
    },
    {
      "type": "h2",
      "text": "12月10日は会員の入浴料が半額。ビンゴラリーも"
    },
    {
      "type": "p",
      "text": "12月10日（木）の「おぶ～RISE会員謝恩デー」では、会員の入浴料が半額になります。当日入会は適用対象外です。期間中は同会員向けに「24th ビンゴラリー」も開催し、岩盤温浴利用券や入浴招待券などの特典が用意されます。会場の林檎の湯屋おぶ～は長野県松本市石芝3-9-44にあります。生りんご風呂と会員半額が重なる10日、コンテストのある16日と19日は館内が混み合うことも考えられるため、目的に合わせて日を選ぶのがおすすめです。施設の詳細は公式サイトで確認してください。"
    },
    {
      "type": "p",
      "text": "おぶ～では施設所属のスタッフが毎週土曜日と日曜日にアウフグースイベントを定期開催しており、岩盤温浴でも定期開催があるため、カップルや女性も体験しやすい体制が周年祭の前から続いています。周年祭は、その日常の積み重ねのうえに抽選会やコンテストを重ねた12日間です。松本方面へ出かける予定がある人は、期間中の特別料金や限定企画を公式サイトで確認してから日程を組むと、通常営業日との違いを逃さずに楽しめます。"
    },
    {
      "type": "table",
      "caption": "林檎の湯屋おぶ～ 24周年祭の概要（オーチャードの発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "開催期間",
          "2026年12月9日（水）〜20日（日）"
        ],
        [
          "生りんご風呂",
          "2026年12月10日（木）、露天風呂「酸素の湯」"
        ],
        [
          "アウフグースコンテスト",
          "12月16日・19日、優勝賞金10万円・準優勝5万円"
        ],
        [
          "岩盤温浴",
          "期間中特別料金370円（蜂蜜ドリンクは追加200円）"
        ],
        [
          "大抽選会",
          "景品総額30万円相当"
        ]
      ]
    }
  ],
  "caution": "生りんご風呂は2026年12月10日の1日限りです。アウフグースコンテストの観覧は無料ですが岩盤温浴料が別途必要で、プレミアムアウフグースとサウナぶ～忘年会は事前予約制です。",
  "action": "生りんご風呂なら12月10日、コンテスト観覧なら12月16日か19日が狙い目です。岩盤温浴の特別料金370円は12月20日までです。",
  "sources": [
    {
      "label": "株式会社オーチャード プレスリリース「林檎の湯屋おぶ～ 24周年祭」（2026年12月4日発表、PR TIMES）",
      "url": "https://prtimes.jp/main/html/rd/p/000000016.000115466.html"
    },
    {
      "label": "林檎の湯屋おぶ～ 公式サイト",
      "url": "http://www.orchard.co.jp/obu/index.htm"
    }
  ],
  "sourcesCheckedAt": "2026-12-05",
  "heroAlt": "林檎の湯屋おぶ～の露天風呂に生りんごが浮かぶ周年祭のイメージ（生成画像）"
},
{
  "slug": "karinnoyu-singing-bowl-sauna-2026",
  "searchTitle": "おふろcafé かりんの湯のシンギングボウルサウナ｜2026年12月15日、16名限定・参加無料",
  "status": "published",
  "category": "event",
  "title": "約60℃のサウナで「音を浴びる」！ おふろcafé かりんの湯「シンギングボウルサウナ」は12月15日、16名限定・参加無料",
  "lead": "千葉県香取市の農園リゾートTHE FARM内「おふろcafé かりんの湯」が、2026年12月15日に「シンギングボウルサウナ」を開催します。通常約80℃の男女共用サウナを約60℃に設定し、横になりながらシンギングボウルの倍音を浴びる16名限定のプログラムです。参加費は無料で、当日11時からフロントで整理券を配布します。",
  "publishedAt": "2026-12-05",
  "updatedAt": "2026-12-05",
  "prefecture": "千葉県",
  "facilityIds": [
    "st-chiba-1781"
  ],
  "eventEndDate": "2026-12-15",
  "points": [
    "開催は2026年12月15日（火）13:30から。場所はサウナガーデンの男女共用サウナです。",
    "通常約80℃のサウナを約60℃に設定します。定員は16名、参加費は無料（別途、施設入館料が必要）です。",
    "参加方法は当日11:00より、かりんの湯フロントにて整理券を配布します。",
    "男女共用サウナでは水着または館内着の着用が必要で、水着は持ち込み可能です。",
    "施設は千葉県香取市の農園リゾートTHE FARM内にあり、天然温泉とセルフロウリュ式バレルサウナを備え、館内には1万冊の漫画・雑誌があります。"
  ],
  "body": [
    {
      "type": "p",
      "text": "千葉県香取市の農園リゾートTHE FARM内にある温浴施設「おふろcafé かりんの湯」が、2026年12月15日（火）に「シンギングボウルサウナ」を開催します。運営する株式会社ザファームが12月3日に発表しました。通常約80℃の男女共用サウナを約60℃に設定し、サウナ室で横になりながらシンギングボウルが奏でる倍音と自分の呼吸に意識を向ける、16名限定の「音浴」プログラムです。年末に向けて予定や情報が増える季節に、画面から離れて音と熱に身をゆだねる時間を届ける企画と説明されています。"
    },
    {
      "type": "h2",
      "text": "約60℃設定。熱さを競わず、音と呼吸を感じる"
    },
    {
      "type": "p",
      "text": "会場はサウナガーデンの男女共用サウナです。通常は約80℃に設定しているサウナを、イベント時は約60℃に下げます。高温による強い刺激を抑えた空間で横になり、ゆっくり呼吸しながらシンギングボウルの響きと余韻を味わう構成で、熱さに耐えることを目的としません。発表では、高温のサウナが苦手な人や、いつもとは違うサウナ時間を過ごしたい人にも参加しやすいプログラムだとしています。シンギングボウルは金属製の器を鳴らす楽器で、1つの音の中に異なる高さの響きが重なる「倍音」が生まれ、余韻がサウナ室全体へ広がります。参加者は耳だけで聴くのではなく、身体の周囲を満たす響きを全身で浴びるように味わいます。"
    },
    {
      "type": "h2",
      "text": "定員16名・参加無料。整理券は当日11時から"
    },
    {
      "type": "p",
      "text": "開催時間は13:30からで、定員は16名です。参加費は無料ですが、別途施設の入館料が必要です。参加方法は、当日11:00よりかりんの湯のフロントで配布する整理券を受け取る形です。16名という小さな定員のため、参加したい場合は当日の早い時間に施設へ着いて整理券を確保するのが確実です。男女共用サウナでの開催ですが、水着だけでなく館内着でも参加できるため、特別な準備は必要ありません。男女共用サウナでは水着または館内着の着用が必要で、水着は持ち込みが可能です。"
    },
    {
      "type": "h2",
      "text": "会場は農園リゾートTHE FARM内の温浴施設"
    },
    {
      "type": "p",
      "text": "おふろcafé かりんの湯は、千葉県香取市の農園リゾートTHE FARM内にある、天然温泉とサウナ、食事が楽しめる複合施設です。セルフロウリュ式のバレルサウナやアウフグースイベントも人気で、館内には1万冊の漫画・雑誌やハンモックがあり、裸足でくつろげる空間が広がっています。運営の株式会社ザファームは2016年5月創業で、本社は千葉県香取市西田部1309-29です。イベントの注意事項として、体調に合わせて無理のない範囲で参加すること、サウナ・入浴の前後に十分な水分補給をすることが案内されています。イベント内容や開催時間は当日の状況により変更となる場合があります。"
    },
    {
      "type": "h2",
      "text": "年末の「頭の中まで休ませる」時間として"
    },
    {
      "type": "p",
      "text": "発表が繰り返し触れているのは、年末特有の情報量の多さです。スマートフォンの通知、仕事の連絡、SNS、ニュースに加え、クリスマスや年末年始の予定も増えていく12月は、身体を休めているつもりでも頭の中では次の予定を考え続けてしまいがちです。このプログラムでは、サウナ室で横になって目を閉じ、聞こえてくるのはシンギングボウルの音と自分自身の呼吸だけという環境を用意します。約60℃という設定は、強い熱刺激で追い込むのではなく、音と呼吸に意識を戻すための温度として選ばれています。一年の終わりに自分の感覚へ意識を戻すひととき、という位置づけが発表全体を通じたテーマです。なお、かりんの湯ではセルフロウリュ式バレルサウナやアウフグースイベントも通常営業で人気があり、同じ施設の中で「熱いサウナ」と「穏やかな音浴」を選び分けられる点も、このイベントならではの対比になっています。いつものサウナとの違いを確かめたい人にとっても、入り口にしやすい1日です。"
    },
    {
      "type": "table",
      "caption": "シンギングボウルサウナの概要（ザファームの発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "開催日",
          "2026年12月15日（火）13:30〜"
        ],
        [
          "場所",
          "サウナガーデン 男女共用サウナ"
        ],
        [
          "設定温度",
          "約60℃（通常は約80℃）"
        ],
        [
          "定員・参加費",
          "16名、参加無料（入館料は別途）"
        ],
        [
          "参加方法",
          "当日11:00からフロントで整理券を配布"
        ]
      ]
    }
  ],
  "caution": "定員は16名で、整理券は当日11時からの配布です。イベント内容や開催時間は当日の状況により変更となる場合があります。体調に合わせて無理のない範囲で参加し、前後の水分補給をしてください。",
  "action": "参加したい場合は2026年12月15日の11時にフロントで整理券を受け取ってください。水着の持ち込みも可能です。",
  "sources": [
    {
      "label": "株式会社ザファーム プレスリリース「シンギングボウルサウナ 12月15日開催」（2026年12月3日発表、PR TIMES）",
      "url": "https://prtimes.jp/main/html/rd/p/000000332.000020935.html"
    },
    {
      "label": "おふろcafé かりんの湯 公式サイト（THE FARM）",
      "url": "https://www.thefarm.jp/karinnoyu/"
    }
  ],
  "sourcesCheckedAt": "2026-12-05",
  "heroAlt": "約60℃のサウナ室でシンギングボウルの音に包まれるイメージ（生成画像）"
},
{
  "slug": "karinnoyu-yuzu-toji-buro-2026",
  "searchTitle": "おふろcafé かりんの湯の柚子イベント｜柚子2kg持参で入館1,000円、冬至のゆず風呂は12月19〜25日",
  "status": "published",
  "category": "event",
  "title": "柚子2kgで入館料が1,000円に！ かりんの湯「柚子、ゆずってください」は12月9日・16日、冬至のゆず風呂は19日〜25日",
  "lead": "千葉県香取市の「おふろcafé かりんの湯」が、家庭で余った柚子の寄付を募る「柚子、ゆずってください」を2026年12月9日と16日に実施します。柚子を2kg以上持参すると入館料が割引になり、集まった柚子は12月19日から25日の「冬至のゆず風呂」に使われます。昨年は地域から約900kgの柚子が集まりました。",
  "publishedAt": "2026-12-05",
  "updatedAt": "2026-12-05",
  "prefecture": "千葉県",
  "facilityIds": [
    "st-chiba-1781"
  ],
  "eventEndDate": "2026-12-25",
  "points": [
    "実施日は2026年12月2日（水）・9日（水）・16日（水）の3日間で、2日は実施済み。残る機会は9日と16日です。",
    "割引条件は家庭で余った柚子を2kg以上持参した人で、持ち込み上限は1人10kgまでです。",
    "割引後の入館料はフリータイムコース1,000円、120分コース850円、朝風呂500円です。",
    "寄せられた柚子は2026年12月19日（土）から25日（金）まで開催する「冬至のゆず風呂」に使用します。",
    "昨年は地域から約900kgの柚子が集まりました。"
  ],
  "body": [
    {
      "type": "p",
      "text": "千葉県香取市の農園リゾートTHE FARM内にある「おふろcafé かりんの湯」が、家庭で余った柚子の寄付を募る「柚子、ゆずってください」を実施しています。実施日は2026年12月2日（水）・9日（水）・16日（水）の3日間で、運営する株式会社ザファームが12月2日に発表しました。庭の木に実って家庭では使い切れなかった柚子を地域から集め、冬至の時期に湯船に浮かべる取り組みです。昨年は地域の人々から約900kgもの柚子が集まったと発表されています。"
    },
    {
      "type": "h2",
      "text": "柚子2kg以上で入館割引。上限は1人10kgまで"
    },
    {
      "type": "p",
      "text": "割引の条件は、家庭で余った柚子を2kg以上持参することです。持ち込みの上限は1人10kgまでとされています。割引後の入館料は、フリータイムコースが1,000円、120分コースが850円、朝風呂が500円です。実施日は3日間で、12月2日はすでに実施済みのため、この記事の公開時点で残る機会は12月9日（水）と16日（水）の2日です。自宅の庭や実家で柚子が余っている人は、重さを確認してから持参すると、当日に条件を満たせず困る事態を避けられます。"
    },
    {
      "type": "h2",
      "text": "集まった柚子は12月19日〜25日の「冬至のゆず風呂」に"
    },
    {
      "type": "p",
      "text": "寄せられた柚子は、2026年12月19日（土）から25日（金）まで開催する「冬至のゆず風呂」で湯船に浮かべられます。ご近所の庭で実った柚子の香りを、まちのお風呂で分け合うという位置づけの企画です。柚子を持参する側は入館割引を受けられ、持参しない側も期間中に訪れれば地域の柚子が浮かぶ湯を楽しめるため、寄付と入浴の両方に開かれた形になっています。冬至は2026年12月21日で、開催期間はその前後1週間を覆います。"
    },
    {
      "type": "h2",
      "text": "会場は天然温泉とバレルサウナのある農園リゾートの温浴施設"
    },
    {
      "type": "p",
      "text": "おふろcafé かりんの湯は、千葉県香取市の農園リゾートTHE FARM内にある、天然温泉とサウナ、食事が楽しめる複合施設です。セルフロウリュ式のバレルサウナやアウフグースイベントも人気で、館内には1万冊の漫画・雑誌やハンモックがあります。運営の株式会社ザファームは2016年5月創業、本社は千葉県香取市西田部1309-29です。ゆず風呂の期間は12月25日までで、クリスマスと重なる週末を含みます。割引の適用条件や当日の混雑状況は変わることがあるため、訪問前に施設の公式ページで最新情報を確認してください。"
    },
    {
      "type": "h2",
      "text": "昨年は約900kg。「使い切れない」を地域で分け合う仕組み"
    },
    {
      "type": "p",
      "text": "この企画の土台にあるのは、柚子という果物の性質です。庭木に実ると一度に大量に収穫でき、家庭では使い切れずに余らせてしまうことが少なくありません。かりんの湯は、その「余り」を地域から集めて冬至のゆず風呂に使うことで、捨てられかねない柚子を地域の楽しみに変えています。昨年集まった約900kgという量は、この仕組みが地域に定着していることの表れです。持参する側には入館料の割引という形で還元され、上限を1人10kgとすることで、特定の人だけが大量に持ち込む形にならないよう線も引かれています。ゆず風呂の湯を楽しむ来館者まで含めると、地域の庭と地域のお風呂をつなぐ循環がこの企画の実像です。柚子を持参する日は水曜日、ゆず風呂を楽しむ期間は19日から25日と、役割の違う2つの楽しみ方が用意されているため、庭に柚子の木がある人は寄付側として、ない人は入浴側として、それぞれの形で参加できます。冬至のゆず風呂は多くの温浴施設が行う季節の定番ですが、材料そのものを地域の家庭から集める形は珍しく、香りの出どころが来館者自身の地域にある点が、この施設のゆず風呂の個性になっています。"
    },
    {
      "type": "table",
      "caption": "「柚子、ゆずってください」と冬至のゆず風呂の概要（ザファームの発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "実施日",
          "2026年12月2日・9日・16日（いずれも水曜）"
        ],
        [
          "割引条件",
          "柚子2kg以上の持参（上限1人10kg）"
        ],
        [
          "割引後の入館料",
          "フリータイム1,000円／120分850円／朝風呂500円"
        ],
        [
          "冬至のゆず風呂",
          "2026年12月19日（土）〜25日（金）"
        ],
        [
          "昨年の実績",
          "地域から約900kgの柚子が集まった"
        ]
      ]
    }
  ],
  "caution": "12月2日は実施済みで、残る実施日は12月9日と16日です。割引は柚子2kg以上の持参が条件で、上限は1人10kgまでです。",
  "action": "柚子が余っている場合は12月9日か16日に2kg以上を持参してください。ゆず風呂だけを楽しみたい場合は12月19日から25日の期間が対象です。",
  "sources": [
    {
      "label": "株式会社ザファーム プレスリリース「柚子、ゆずってください／冬至のゆず風呂」（2026年12月2日発表、PR TIMES）",
      "url": "https://prtimes.jp/main/html/rd/p/000000331.000020935.html"
    },
    {
      "label": "おふろcafé かりんの湯 公式サイト（THE FARM）",
      "url": "https://www.thefarm.jp/karinnoyu/"
    }
  ],
  "sourcesCheckedAt": "2026-12-05",
  "heroAlt": "湯船に地域の柚子が浮かぶ冬至のゆず風呂のイメージ（生成画像）"
},
{
  "action": "キャンペーンページで対象14スポットと各スポットのスタンプ取得範囲を確認し、6スポット以上を目標に温泉地めぐりの計画を立ててください。",
  "body": [
    {
      "text": "栃木県は、県内周遊の促進と観光の魅力発信を目的に、「湯るっととちぎデジタルスタンプラリー」を実施しています。期間は2026年12月1日（火）から2027年2月28日（日）まで。県内14か所の対象温泉スポットを巡り、スマートフォンの位置情報を利用してデジタルスタンプを集める企画で、集めたスタンプの数に応じて抽選に応募できます。冬の温泉地めぐりを、そのまま応募につなげられる仕組みです。",
      "type": "p"
    },
    {
      "text": "参加は3ステップ。ポスターのQRコードからキャンペーンページへ",
      "type": "h2"
    },
    {
      "text": "参加方法は3つのステップです。まず、ポスターに記載されたQRコードやページへのリンクからキャンペーンページを閲覧します。次に、対象スポットでキャンペーンページを開き、スマートフォンの位置情報（GPS）を利用してデジタルスタンプを取得します。最後に、6スポット以上のスタンプが集まったら、キャンペーンページから抽選に応募します。本キャンペーンではGPSを使うため、スマートフォンの位置情報の設定を有効にしておく必要があります。スタンプを押下できる範囲はスポットごとに異なるため、現地ではキャンペーンページの案内を確認してください。",
      "type": "p"
    },
    {
      "text": "対象は鬼怒川・日光・那須・塩原など14スポット",
      "type": "h2"
    },
    {
      "text": "対象スポットは、鬼怒川温泉、日光温泉、奥日光湯元・中禅寺温泉、川治温泉、湯西川温泉、奥鬼怒・川俣温泉、那須温泉郷、塩原温泉郷、板室温泉、喜連川温泉、馬頭温泉郷、真岡いがしら温泉、芳賀温泉、小山思川温泉の14か所です。日光・鬼怒川方面と那須・塩原方面という県北の温泉地に加え、喜連川や馬頭、真岡など県内各地の温泉地が並びます。1回の旅行で複数を回るルートも、週末ごとに少しずつ集める進め方も選べる構成です。サ印帳にも鬼怒川・那須・塩原エリアの施設を掲載していますので、温泉地ごとの施設探しとあわせて計画を立てられます。",
      "type": "p"
    },
    {
      "text": "6スポットで応募、全14スポット制覇で当選確率が3倍に",
      "type": "h2"
    },
    {
      "text": "応募条件は、対象スポットのうち6スポット以上のデジタルスタンプを取得していることです。抽選で300名にオリジナル手ぬぐいが贈られます。さらに、14スポット全てのスタンプを集めると当選確率が3倍になります。応募は1人1回限り有効で、応募締切は実施期間の最終日と同じ2027年2月28日（日）です。6スポットでまず応募資格を得て、期間内に残りを回って確率を上げる、という段階的な楽しみ方ができます。期間は約3か月あるため、年末年始の帰省や冬の温泉旅行に合わせて無理なく進められます。",
      "type": "p"
    },
    {
      "text": "問い合わせは栃木県観光交流課へ。詳細はキャンペーンページで確認を",
      "type": "h2"
    },
    {
      "text": "応募方法などの詳細は、キャンペーンページに掲載されています。問い合わせ先は栃木県産業労働観光部観光交流課観光プロモーション班で、電話番号は028-623-3305、受付時間は平日8時30分から17時15分（土曜・日曜・祝日を除く）です。各スポットでスタンプを押せる範囲や、キャンペーンページの使い方はスポットごとに案内が異なる場合があるため、出かける前にキャンペーンページを確認してください。冬の栃木は温泉地ごとに雪景色や食事の楽しみも変わります。スタンプの数だけを急がず、1湯ごとの滞在も楽しみながら回るのがおすすめです。",
      "type": "p"
    },
    {
      "type": "p",
      "text": "栃木県は、県内周遊の促進と本県観光の魅力発信を目的にこのラリーを実施するとしています。温泉スポットを巡る旅そのものが応募につながるため、スタンプの対象エリアを先に確認し、行きたい温泉地から順に計画へ組み込むと、無理なく6スポットのラインに近づけます。応募締切は期間最終日の2027年2月28日（日）です。"
    },
    {
      "caption": "湯るっととちぎデジタルスタンプラリーの概要（栃木県の発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "実施期間",
          "2026年12月1日（火）〜2027年2月28日（日）"
        ],
        [
          "対象スポット",
          "県内14か所の温泉スポット"
        ],
        [
          "応募条件",
          "6スポット以上のデジタルスタンプ取得"
        ],
        [
          "賞品",
          "オリジナル手ぬぐい（抽選で300名）"
        ],
        [
          "全制覇特典",
          "14スポット全取得で当選確率が3倍"
        ],
        [
          "応募",
          "1人1回限り、締切は2027年2月28日"
        ]
      ],
      "type": "table"
    }
  ],
  "category": "event",
  "caution": "スタンプを押せる範囲はスポットごとに異なります。応募は1人1回限りで、スマートフォンの位置情報（GPS）を使用します。",
  "eventEndDate": "2027-02-28",
  "facilityIds": [
    "st-tochigi-1559",
    "si-875",
    "st-tochigi-1524"
  ],
  "heroAlt": "栃木の温泉地を巡るデジタルスタンプラリーのイメージ（生成画像）",
  "lead": "栃木県が、県内14か所の温泉スポットを巡る「湯るっととちぎデジタルスタンプラリー」を2026年12月1日から2027年2月28日まで実施しています。スマートフォンの位置情報でデジタルスタンプを集め、6スポット以上で抽選に応募できます。当選は300名で、オリジナル手ぬぐいが贈られます。",
  "points": [
    "実施期間は2026年12月1日（火）から2027年2月28日（日）まで。対象は県内14か所の温泉スポットです。",
    "6スポット以上のスタンプを集めると抽選に応募でき、当選した300名にオリジナル手ぬぐいが贈られます。",
    "14スポット全てのスタンプを集めると当選確率が3倍になります。応募は1人1回限りで、締切は2027年2月28日です。",
    "スタンプはスマートフォンの位置情報（GPS）で取得します。スタンプを押せる範囲はスポットごとに異なります。"
  ],
  "prefecture": "栃木県",
  "publishedAt": "2026-12-06",
  "slug": "tochigi-yurutto-digital-stamp-rally-2026",
  "searchTitle": "湯るっととちぎ デジタルスタンプラリー｜栃木14スポット、2026年12月1日〜2027年2月28日",
  "sources": [
    {
      "label": "栃木県 公式ページ「『湯るっととちぎデジタルスタンプラリー』の実施について」",
      "url": "http://www.pref.tochigi.lg.jp/f05/kokunai/yuruttotochigikisya.html"
    },
    {
      "label": "湯るっととちぎデジタルスタンプラリー キャンペーンページ",
      "url": "https://www.stamprally.net/cvgfttyrtskcydpf"
    }
  ],
  "sourcesCheckedAt": "2026-12-06",
  "status": "published",
  "title": "6スポットで応募、全14スポット制覇で当選確率3倍！ 栃木の温泉地を巡る「湯るっととちぎデジタルスタンプラリー」は2月28日まで、抽選で300名に手ぬぐい",
  "updatedAt": "2026-12-06"
},
{
  "action": "巾着と生ビール300円が目当てなら12月15日に、イベントが目当てなら6日・12日・18日・26日の開催日に合わせて来館計画を立ててください。",
  "body": [
    {
      "text": "名古屋市東区東大曽根町28-7の日帰り温浴施設「大曽根温泉 湯の城」が、16周年を迎えました。運営する株式会社真城ホールディングスが2026年11月30日に発表しました。感謝を伝える「16周年記念限定イベント」は12月からスタートし、12月15日（火）にはプレゼントや特別価格が集中する一日が用意されます。12種類のお風呂の湯巡りが自慢の施設で、周年月間ならではの企画が並びます。",
      "type": "p"
    },
    {
      "text": "12月15日限定：ポン吉くん巾着のプレゼントと生ビール300円",
      "type": "h2"
    },
    {
      "text": "12月15日（火）は、公式キャラクター「ポン吉くん」のオリジナル巾着を、大人の有料入泉者限定で配布します。ここでしか手に入らない限定アイテムですが、数量限定で、なくなり次第終了です。同じ15日は、お食事処「あおい亭」の生ビールが特別価格になります。通常は会員600円、一般650円のところ、この日は会員・一般を問わず300円です。サウナや温泉で温まったあとの一杯を、通常の半額以下で楽しめる一日です。巾着も生ビールも15日だけの企画なので、周年祭の中心日に狙いを定めるのが確実です。",
      "type": "p"
    },
    {
      "text": "回数券の特別販売は12月15日から。有効期限は2027年12月31日",
      "type": "h2"
    },
    {
      "text": "周年祭限定の「回数券特別販売」は、12月15日（火）から始まります。内容は全日入泉回数券で、価格は会員6,500円、一般7,000円（いずれも税込）。販売はなくなり次第終了です。有効期限は2027年12月31日（金）までで、約1年間使えるため、年末年始の利用はもちろん、四季折々の湯を楽しむ「お守り」として手元に置けます。自分用にはもちろん、家族や友人への贈り物にもおすすめと案内されています。常連はもちろん、これから通い始めたい人にとっても、通うほどお得になる回数券を周年価格で手に入れる機会です。",
      "type": "p"
    },
    {
      "text": "12月の来館イベントは4日間。熱波からサックスの生演奏まで",
      "type": "h2"
    },
    {
      "text": "12月は、来館のたびに違う楽しみに出会えるよう、個性豊かなイベントが4日間開催されます。12月6日（日）はハーバルプログラム「U」さん（15時・18時）、12月12日（土）はマッチョロウリュウ（15時・18時）、12月18日（金）はサックス侍さん（13時）、12月26日（土）は小学生熱波師えいきちさん（15時・18時）です。ハーブの香りのプログラム、ロウリュウ、音楽ライブと、サウナ好きから家族連れまで楽しめる顔ぶれがそろいました。湯の城の岩盤浴「癒の城」では、雰囲気の異なる2種類のロウリュウを日常的に楽しめます。イベント日と重ねて訪れると、普段の湯巡りに周年企画が加わります。",
      "type": "p"
    },
    {
      "text": "JR大曽根駅から徒歩約5分。営業は朝6時から翌1時まで",
      "type": "h2"
    },
    {
      "text": "大曽根温泉 湯の城は、キャッスルタウン大曽根内にあり、JR大曽根駅南口から徒歩約5分、バンテリンドームナゴヤにも近い立地です。車の場合は立体駐車場900台を完備しています。営業時間は6時から翌1時まで（最終受付0時30分）で、金曜・土曜・祝前日は翌2時まで営業します。施設のコンセプトは「四季彩湯」で、ほぐし処ゆらく、エステ、あかすりなどのリラクゼーションメニューや、お食事処「あおい亭」の朝食も用意されています。朝風呂にも仕事帰りの一息にも使える営業時間のため、15日の特別デーも、都合のよい時間帯に合わせて訪れやすい施設です。",
      "type": "p"
    },
    {
      "type": "p",
      "text": "16周年記念の企画は、15日の特別デーを中心に、月末の26日のイベントまで続きます。"
    },
    {
      "caption": "大曽根温泉 湯の城 16周年記念イベントの概要（真城ホールディングスの発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "ポン吉くん巾着",
          "2026年12月15日（火）、大人の有料入泉者に配布（数量限定）"
        ],
        [
          "あおい亭 生ビール",
          "12月15日限定、会員・一般とも300円（通常 会員600円／一般650円）"
        ],
        [
          "回数券特別販売",
          "12月15日から、全日入泉回数券 会員6,500円／一般7,000円（税込）、有効期限2027年12月31日"
        ],
        [
          "12月の来館イベント",
          "6日ハーバルプログラム／12日マッチョロウリュウ／18日サックス侍／26日小学生熱波師えいきち"
        ],
        [
          "所在地",
          "愛知県名古屋市東区東大曽根町28-7（JR大曽根駅南口より徒歩約5分）"
        ]
      ],
      "type": "table"
    }
  ],
  "category": "event",
  "caution": "巾着のプレゼントは数量限定で、なくなり次第終了します。回数券の特別販売も、なくなり次第終了です。",
  "eventEndDate": "2026-12-26",
  "facilityIds": [
    "manual-aichi-ozone-yunoshiro"
  ],
  "heroAlt": "16周年を迎えた名古屋の温浴施設の湯巡りのイメージ（生成画像）",
  "lead": "名古屋市東区の「大曽根温泉 湯の城」が16周年を迎え、2026年12月から記念イベントを開催しています。12月15日（火）は大人の有料入泉者に公式キャラクター「ポン吉くん」のオリジナル巾着を配布し、お食事処の生ビールは会員・一般とも300円に。同日からは全日入泉回数券の特別販売も始まります。",
  "points": [
    "12月15日（火）限定で、大人の有料入泉者に公式キャラクター「ポン吉くん」のオリジナル巾着をプレゼントします（数量限定）。",
    "12月15日はお食事処「あおい亭」の生ビールが会員・一般とも300円。通常価格は会員600円、一般650円です。",
    "全日入泉回数券の特別販売は12月15日（火）から。会員6,500円／一般7,000円（税込）で、有効期限は2027年12月31日までです。",
    "12月の来館イベントは4日間。6日ハーバルプログラム、12日マッチョロウリュウ、18日サックス侍、26日小学生熱波師えいきちが登場します。"
  ],
  "prefecture": "愛知県",
  "publishedAt": "2026-12-06",
  "slug": "ozone-yunoshiro-16th-anniversary-2026",
  "searchTitle": "大曽根温泉 湯の城の16周年イベント｜2026年12月15日は生ビール300円、回数券の特別販売",
  "sources": [
    {
      "label": "株式会社真城ホールディングス プレスリリース「大曽根温泉 湯の城が16周年」（2026年11月30日発表、PR TIMES）",
      "url": "https://prtimes.jp/main/html/rd/p/000000031.000155880.html"
    },
    {
      "label": "大曽根温泉 湯の城 公式サイト",
      "url": "https://www.p-castle.co.jp/yunoshiro/"
    }
  ],
  "sourcesCheckedAt": "2026-12-06",
  "status": "published",
  "title": "12月15日だけ生ビール300円！ 名古屋・大曽根温泉 湯の城が16周年、ポン吉くん巾着のプレゼントと回数券の特別販売も",
  "updatedAt": "2026-12-06"
},
{
  "action": "生のゆずが2kg以上ある場合は12月21日までに持ち込み、冬至の12月22日には集まったゆずの「ゆず風呂」を楽しんでください。",
  "body": [
    {
      "text": "大阪府豊中市の温浴施設「SPA&SAUNA水春 服部緑地」が、ゆずの募集企画「温まりすぎます あなたのゆずは」を実施しています。期間は2026年12月1日（火）から21日（月）まで。家庭で余った生のゆずを持ち込むと、重さに応じて入浴招待券がもらえる企画です。集まったゆずは、冬至の日のゆず風呂に使われます。自分のゆずが招待券になり、地域の子どもたちへの招待にもつながる、二重の楽しみがある取り組みです。",
      "type": "p"
    },
    {
      "text": "ゆず2kgごとに招待券1枚。1日の上限は10枚まで",
      "type": "h2"
    },
    {
      "text": "期間中に生のゆず2kgをお持ちいただいた方へ、「入浴招待券1枚」がプレゼントされます。お一人（一組）様、1日1回で、2kgごとに1枚、最大10枚までです。庭や畑で実って使い切れないゆずを、入浴の楽しみに換えられる仕組みです。ただし、衛生上の観点から、傷みがひどくお風呂に浮かべられない物は受け取りを断る場合があると案内されています。持ち込む前に、ゆずの状態を確認しておきましょう。12月のイベントカレンダーでも同じ条件が案内されており、募集は21日（月）までです。冬至前日の締切なので、週末のうちに準備しておくと安心です。",
      "type": "p"
    },
    {
      "text": "ゆず2kgごとに、子ども食堂へ「おやこ入浴招待券1セット」も",
      "type": "h2"
    },
    {
      "text": "この企画のもう一つの柱が、地域への還元です。来館者がおお持ちいただいたゆず2kgごとに、水春が「地域の子ども食堂」さんに「おやこ入浴招待券1セット」をプレゼントします。イベントカレンダーには「お客様のゆずが子供達の笑顔につながります」と記されています。自分のゆずが招待券に換わるだけでなく、同じ量だけ親子の入浴の機会も生まれる計算です。ゆずを持ち込む側にとっては、余りがちな季節の実りを、自分の楽しみと地域の子どもの楽しみの両方に変えられる企画になっています。",
      "type": "p"
    },
    {
      "text": "集まったゆずは冬至の12月22日、「不感の湯」のゆず風呂へ",
      "type": "h2"
    },
    {
      "text": "集まったゆずは、2026年12月22日（火）の冬至の日に、お風呂に浮かべる「ゆず風呂」に使われます。12月のイベントカレンダーでは、替り湯として12月22日に男女の「不感の湯」で「ゆず風呂」が案内されています。施設は「ゆずの爽やかな香りに癒されながら体を温めて、一年の健康と幸せを願いましょう」と呼びかけています。ゆずを持ち込んだ人は、自分が届けたゆずの行方を冬至の湯で確かめられます。持ち込みが難しい人も、22日のゆず風呂そのものは来館して楽しめます。なお、12月2日（水）はメンテナンスのため休館だったため、残りの募集日は12月21日までです。",
      "type": "p"
    },
    {
      "text": "会場は服部緑地。SPAは平日9時〜25時、土日祝は6時から",
      "type": "h2"
    },
    {
      "text": "SPA&SAUNA水春 服部緑地は、大阪府豊中市服部緑地1番68号にあり、電話番号は06-6868-1126です。SPAの営業時間は平日9時から25時、土日祝は6時から25時で、最終受付は24時です。岩盤ラウンジは平日9時から24時30分、土日祝6時から24時30分（最終受付24時）で、年中無休（メンテナンスで臨時休業する場合があります）。12月はアウフグースイベントやコンサートも別途開催されています。ゆずの持ち込みと冬至のゆず風呂を軸に、月間のイベントカレンダーもあわせて確認すると、1日を通して楽しむ計画が立てられます。",
      "type": "p"
    },
    {
      "type": "p",
      "text": "募集の締切は冬至の前日、12月21日（月）です。週明けの締切を過ぎると持ち込みは受け付けられないため、週末のうちに重さをはかって準備しておくのが確実です。ゆず風呂だけが目当ての場合は、22日の来館計画を先に立てておきましょう。持ち込みは受付での手続きが必要です。"
    },
    {
      "caption": "水春 服部緑地「温まりすぎます あなたのゆずは」と冬至ゆず風呂の概要（施設公式案内）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "ゆず募集期間",
          "2026年12月1日（火）〜21日（月）"
        ],
        [
          "持ち込み特典",
          "生のゆず2kgごとに「入浴招待券1枚」（1日1回、最大10枚）"
        ],
        [
          "子ども食堂への贈呈",
          "ゆず2kgごとに「おやこ入浴招待券1セット」"
        ],
        [
          "冬至のゆず風呂",
          "2026年12月22日（火）、男女「不感の湯」"
        ],
        [
          "所在地",
          "大阪府豊中市服部緑地1番68号"
        ]
      ],
      "type": "table"
    }
  ],
  "category": "event",
  "caution": "傷みがひどくお風呂に浮かべられないゆずは、受け取りを断る場合があります。招待券は1人（一組）1日1回、2kgごとに1枚で、最大10枚までです。",
  "eventEndDate": "2026-12-22",
  "facilityIds": [
    "si-117838"
  ],
  "heroAlt": "湯船にゆずが浮かぶ冬至のゆず風呂のイメージ（生成画像）",
  "lead": "大阪府豊中市の「SPA&SAUNA水春 服部緑地」が、ゆずの募集企画「温まりすぎます あなたのゆずは」を2026年12月1日から21日まで実施しています。生のゆず2kgごとに「入浴招待券1枚」がもらえ、同じ2kgごとに地域の子ども食堂へ「おやこ入浴招待券1セット」が贈られます。集まったゆずは冬至の12月22日の「ゆず風呂」で湯船に浮かべられます。",
  "points": [
    "ゆずの募集期間は2026年12月1日（火）から21日（月）まで。生のゆず2kgごとに「入浴招待券1枚」がもらえます（1人〈一組〉1日1回、最大10枚）。",
    "持ち込まれたゆず2kgごとに、水春から地域の子ども食堂へ「おやこ入浴招待券1セット」がプレゼントされます。",
    "集まったゆずは、冬至の2026年12月22日（火）の「ゆず風呂」で、男女の「不感の湯」に浮かべられます。",
    "会場は大阪府豊中市服部緑地1番68号。SPAの営業時間は平日9時〜25時、土日祝6時〜25時（最終受付24時）です。"
  ],
  "prefecture": "大阪府",
  "publishedAt": "2026-12-06",
  "slug": "suisyun-hattori-yuzu-toji-2026",
  "searchTitle": "SPA&SAUNA水春 服部緑地のゆず企画｜ゆず2kgで入浴招待券、冬至のゆず風呂は2026年12月22日",
  "sources": [
    {
      "label": "SPA&SAUNA水春 服部緑地 公式案内「『温まりすぎます あなたのゆずは』＆『冬至 ゆず風呂』」",
      "url": "https://suisyun.jp/hattori-ryokuchi/event/2612yuzu-event/"
    },
    {
      "label": "SPA&SAUNA水春 服部緑地 公式案内「12月イベントカレンダー」",
      "url": "https://suisyun.jp/hattori-ryokuchi/event/2612event-calender/"
    }
  ],
  "sourcesCheckedAt": "2026-12-06",
  "status": "published",
  "title": "ゆず2kgで入浴招待券、子ども食堂にも1セット！ 水春服部緑地「温まりすぎます あなたのゆずは」は12月21日まで、冬至のゆず風呂は22日",
  "updatedAt": "2026-12-06"
},
{
  "slug": "kariyushi-kanai-sauna-opening-2027",
  "searchTitle": "KANΛI（沖縄・恩納村のサウナ）のオープン｜2026年12月19日プレオープン、2027年1月16日グランドオープン",
  "status": "published",
  "category": "opening",
  "title": "沖縄・恩納村に県内最大級のサウナエリア「KANΛI」誕生へ！ 12月19日にプレオープン、グランドオープンは2027年1月16日",
  "lead": "沖縄県恩納村の「沖縄かりゆしビーチリゾート・オーシャンスパ」に、サウナエリア「KANΛI（カナイ）」が誕生します。管理運営を担う沖縄サウナ・スパ協会が、クラウドファンディングの活動報告でオープンスケジュールを発表。一般向けのプレオープンは2026年12月19日、グランドオープンは2027年1月16日の予定です。薪ストーブのテントサウナでは、沖縄の植物カラキや月桃の香りが楽しめます。",
  "publishedAt": "2026-12-07",
  "updatedAt": "2026-12-07",
  "prefecture": "沖縄県",
  "facilityIds": [
    "st-okinawa-4310"
  ],
  "eventEndDate": "2027-01-16",
  "points": [
    "一般向けのプレオープンは2026年12月19日開始、グランドオープンは2027年1月16日（土）です。",
    "クラウドファンディングは2026年11月30日に終了し、目標100万円に対して1,374,600円（137%）、支援者171人が集まりました。",
    "薪ストーブのテントサウナ2基を新設し、カラキの枝や月桃の葉の香りを楽しめます。水着着用で男女一緒に利用できます。",
    "会場は沖縄県恩納村の「沖縄かりゆしビーチリゾート・オーシャンスパ」。管理運営は沖縄サウナ・スパ協会です。"
  ],
  "body": [
    {
      "type": "p",
      "text": "沖縄県恩納村の「沖縄かりゆしビーチリゾート・オーシャンスパ」に、新しいサウナエリア「KANΛI（カナイ）」が誕生します。管理運営を担う沖縄サウナ・スパ協会が、クラウドファンディングサイトCAMPFIREの活動報告でオープンスケジュールを発表しました。一般のお客さま向けのプレオープンは2026年12月19日から、グランドオープンは2027年1月16日（土）の予定です。沖縄×サウナの文化的融合を目指す「MADE IN OKINAWA」なサウナエリアで、カチャーシーと熱波を組み合わせた「サチャーシー」も掲げられています。"
    },
    {
      "type": "h2",
      "text": "スケジュールは3段階、支援者向けの最速体験は12月17日・18日"
    },
    {
      "type": "p",
      "text": "オープンまでの流れは3段階です。まず2026年12月17日（木）・18日（金）に、クラウドファンディングで「最速プレオープン体験チケット」を購入した支援者向けの体験が行われます。続いて12月19日（土）からプレオープンが始まり、一般のお客さまも利用できるようになります。そして2027年1月16日（土）にグランドオープンを迎える予定です。活動報告では、工事の進捗やその他の事情により日程が変更となる可能性があるとも案内されています。訪問を計画する際は、直前に最新の案内を確認してください。"
    },
    {
      "type": "h2",
      "text": "クラウドファンディングは171人・137万円超、目標の137%で終了"
    },
    {
      "type": "p",
      "text": "KANΛIの創生を後押ししたクラウドファンディングは、2026年10月16日に募集を開始し、11月30日に終了しました。集まった支援は総額1,374,600円で、目標金額100万円に対する達成率は137%、支援者は171人に上りました。支援へのリターンは現在、制作・手配が順次進められており、お届けは12月から始まり、一部は2027年1月になる見込みと案内されています。各リターンの準備状況やお届け時期も、順次案内される予定です。地域のサウナ文化を自分たちで作る取り組みに、県内外から多くの応援が集まった形です。"
    },
    {
      "type": "h2",
      "text": "薪ストーブのテントサウナ2基、カラキと月桃の香りを楽しむ"
    },
    {
      "type": "p",
      "text": "設備の中心は新設されるテントサウナです。沖縄タイムスの報道によると、既存のドライサウナとミストサウナに加え、まきストーブを設置したテントサウナ2つが新設されます。一つのテントにはカラキの枝を置いて香りを楽しめるようにし、もう一つには月桃の葉を飾り、テントの上部から水滴を垂らすことで乾燥を防ぐ構造にしました。水着の着用が必要で、男女ともに入れるエリアです。プロジェクトページでは「沖縄の自然が息づく『新感覚テントサウナ』」と紹介され、日常を脱ぎ捨てる浄化体験を提供するとしています。沖縄の自然素材の香りに包まれる、リゾートならではのサウナ体験が用意されます。県内最大級とされるサウナエリアが、既存の温泉・スパ施設の中に新たに加わる形です。"
    },
    {
      "type": "h2",
      "text": "「沖縄をサウナアイランドに」冬の観光拠点づくりを目指す"
    },
    {
      "type": "p",
      "text": "沖縄サウナ・スパ協会は「沖縄を『サウナアイランド』に。そして、サウナを通じて沖縄県民の健康に貢献し、サウナ業界全体を盛り上げていく」と掲げています。同協会の伊波徹郎代表理事は冬の観光拠点として北部を盛り上げたい考えを、ホテルの中山清志宿泊統括支配人は地元の利用とリピーターの獲得につなげたい考えを、それぞれ沖縄タイムスの取材に語りました。冬場の新たな観光コンテンツとして、観光需要の平準化や地元客の集客につなげる狙いです。会場は沖縄県恩納村の沖縄かりゆしビーチリゾート・オーシャンスパです。"
    },
    {
      "type": "table",
      "caption": "サウナエリア「KANΛI」のオープンスケジュール（沖縄サウナ・スパ協会の活動報告）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "最速プレオープン体験",
          "2026年12月17日（木）・18日（金）、クラウドファンディング支援者向け"
        ],
        [
          "プレオープン開始",
          "2026年12月19日（土）から一般のお客さまも利用可能"
        ],
        [
          "グランドオープン",
          "2027年1月16日（土）予定"
        ],
        [
          "クラウドファンディング",
          "支援総額1,374,600円・支援者171人（目標100万円、2026年11月30日終了）"
        ],
        [
          "所在地",
          "沖縄県恩納村（沖縄かりゆしビーチリゾート・オーシャンスパ）"
        ]
      ]
    }
  ],
  "caution": "オープンスケジュールは工事の進捗などにより変更となる可能性があります。テントサウナの利用には水着の着用が必要です。訪問前にプロジェクトページやホテルの案内で最新の情報を確認してください。",
  "action": "一般向けのプレオープンは2026年12月19日からです。年末年始の沖縄旅行の計画に入れる場合は、日程変更の可能性を踏まえて直前に最新スケジュールを確かめてください。",
  "sources": [
    {
      "label": "沖縄サウナ・スパ協会 CAMPFIREプロジェクト「沖縄サウナKANΛI創生」活動報告「クラファン終了のお礼と、今後のオープンスケジュールについて」",
      "url": "https://camp-fire.jp/projects/953525/view/activities/923416"
    },
    {
      "label": "沖縄タイムス「カラキや月桃の香りで『ととのう』 恩納村に県内最大級のサウナエリア 2027年1月にオープン」（2026年11月25日）",
      "url": "https://www.okinawatimes.co.jp/articles/-/1973525"
    }
  ],
  "sourcesCheckedAt": "2026-12-07",
  "heroAlt": "海辺のリゾートに立つテントサウナのイメージ（生成画像）"
},
{
  "slug": "karinnoyu-premium-aufguss-yushi-mashimo-2026",
  "searchTitle": "おふろcafe かりんの湯のPREMIUM AUFGUSS｜2026年12月13日、ユーシましも氏、参加料300円",
  "status": "published",
  "category": "event",
  "title": "ハーバルカップ王者が香取に来る！ かりんの湯「PREMIUM AUFGUSS」は12月13日、ユーシましも氏が16時・18時・20時の3回登場",
  "lead": "千葉県香取市の農園リゾートTHE FARM内「おふろcafe かりんの湯」で、2026年12月13日（日）にゲストイベント「PREMIUM AUFGUSS」が開催されます。ゲストはSAUNA HERBAL CUP JAPAN 2026で1位に輝いたユーシましも氏。サウナガーデンの大型ロウリュサウナで16時・18時・20時の3回行われ、参加料金は各回300円（税込）、整理券は当日10時からフロントで販売されます。",
  "publishedAt": "2026-12-07",
  "updatedAt": "2026-12-07",
  "prefecture": "千葉県",
  "facilityIds": [
    "st-chiba-1781"
  ],
  "eventEndDate": "2026-12-13",
  "points": [
    "開催は2026年12月13日（日）、16時・18時・20時の3回。会場はサウナガーデンの大型ロウリュサウナです。",
    "ゲストのユーシましも氏はSAUNA HERBAL CUP JAPAN 2026で1位。YUBUNE SAUNA PARKの店長で、Sauna Elements所属です。",
    "参加料金は各回300円（税込、別途入館料）。整理券は当日10時から、おふろcafe かりんの湯のフロントで販売されます。",
    "サウナ室は30名以上を収容でき、ドイツ製ストーブ「EOS Zeus／Zeus L」を採用。館内着または水着で男女一緒に参加できます。"
  ],
  "body": [
    {
      "type": "p",
      "text": "千葉県香取市の農園リゾート「THE FARM」内にある温浴施設「おふろcafe かりんの湯」で、2026年12月13日（日）にゲストアウフグースイベント「PREMIUM AUFGUSS」が開催されます。運営する株式会社ザファームが2026年12月5日に発表しました。ゲストは、SAUNA HERBAL CUP JAPAN 2026で1位に輝いたアウフギーサーのユーシましも氏です。当日は16時・18時・20時の3回、サウナガーデンの大型ロウリュサウナに登場します。天然温泉とサウナを備えるかりんの湯で、冬のサウナと外気浴を楽しむ一日として提案されています。"
    },
    {
      "type": "h2",
      "text": "ゲストはハーバルカップ王者、ユーシましも氏"
    },
    {
      "type": "p",
      "text": "ユーシましも氏は、SAUNA HERBAL CUP JAPAN 2026で1位に輝いたアウフギーサーです。2024年の同大会では2位、Aufguss Championship Japan 2023では3位に入賞しています。現在はYUBUNE SAUNA PARKの店長を務め、Sauna Elementsに所属しています。ハーブを使うアウフグースの大会で頂点に立ったゲストが、農園リゾートの中のサウナに登場する組み合わせです。農園のハーブを生かしたイベントを続けてきたかりんの湯にとって、象徴的なゲストと言えます。同施設では通常のアウフグースイベントも行われていますが、今回は外部のゲストアウフギーサーを迎える特別開催です。"
    },
    {
      "type": "h2",
      "text": "会場は30名以上収容の大型ロウリュサウナ、ストーブはドイツ製EOS"
    },
    {
      "type": "p",
      "text": "会場は、男女一緒に楽しめる「サウナガーデン」の大型ロウリュサウナです。30名以上を収容できるサウナ室には、ドイツ製のサウナストーブ「EOS Zeus／Zeus L」が採用されています。男女共用サウナのため、館内着または水着を着用して利用でき、友人やパートナーとも一緒に参加できます。アウフグースのあとは、井戸水を使用した水風呂や冬の外気浴も楽しめます。熱波、冷水、外気浴までをサウナガーデンの中で一通り体験できる構成です。"
    },
    {
      "type": "h2",
      "text": "参加は各回300円、整理券は当日10時からフロントで販売"
    },
    {
      "type": "p",
      "text": "参加料金は各回300円（税込）で、別途、施設の入館料が必要です。参加方法は、当日10時より、おふろcafe かりんの湯のフロントで整理券を購入する形です。開催時間は16時・18時・20時の3回で、仕事帰りにも間に合う夜の回まで用意されています。人気ゲストの回は整理券が早めに売り切れる可能性もあるため、参加したい回が決まっている場合は、当日の早い時間にフロントで確認するのが確実です。イベント内容は変更となる場合があるため、出かける前に施設のお知らせもあわせて確認してください。"
    },
    {
      "type": "h2",
      "text": "会場は農園リゾートTHE FARM、天然温泉と1万冊の漫画も"
    },
    {
      "type": "p",
      "text": "おふろcafe かりんの湯は、千葉県香取市西田部1-1、農園リゾートTHE FARMの園内にあります。天然温泉とサウナ、食事が楽しめる複合施設で、セルフロウリュ式バレルサウナやアウフグースイベントも人気です。館内には1万冊の漫画・雑誌やハンモックもあり、裸足でくつろげる空間が広がっています。運営する株式会社ザファームは2016年5月創業で、関東最大級のグランピング施設を有するTHE FARMを運営し、アウトドア・イノベーションサミットでは6年連続でアワードを受賞して殿堂入りしています。「農ある暮らしをすべての人に」を経営理念に掲げ、新しいスタイルの手軽な農業体験やアウトドアの楽しみ方を提供する会社です。イベントの前後も含めて1日過ごせる施設です。"
    },
    {
      "type": "table",
      "caption": "おふろcafe かりんの湯「PREMIUM AUFGUSS」開催概要（株式会社ザファーム発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "開催日",
          "2026年12月13日（日）"
        ],
        [
          "開催時間",
          "16:00／18:00／20:00の3回"
        ],
        [
          "ゲスト",
          "ユーシましも氏（SAUNA HERBAL CUP JAPAN 2026 1位）"
        ],
        [
          "参加料金",
          "各回300円（税込）。別途、施設入館料が必要"
        ],
        [
          "参加方法",
          "当日10:00よりフロントにて整理券を販売"
        ],
        [
          "所在地",
          "千葉県香取市西田部1-1（農園リゾートTHE FARM内）"
        ]
      ]
    }
  ],
  "caution": "男女共用サウナでは館内着または水着の着用が必要です。整理券は当日販売のみで、各回とも定員があります。イベント内容や開催時間は変更となる場合があります。",
  "action": "参加したい回を決めて、当日10時の整理券販売開始に合わせてフロントへ。アウフグースの後は井戸水の水風呂と冬の外気浴まで、サウナガーデンで一通り楽しんでください。",
  "sources": [
    {
      "label": "株式会社ザファーム プレスリリース「PREMIUM AUFGUSS 12月13日開催」（2026年12月5日発表、PR TIMES）",
      "url": "https://prtimes.jp/main/html/rd/p/000000333.000020935.html"
    },
    {
      "label": "おふろcafé かりんの湯 公式サイト（THE FARM）",
      "url": "https://www.thefarm.jp/karinnoyu/"
    }
  ],
  "sourcesCheckedAt": "2026-12-07",
  "heroAlt": "大型ロウリュサウナでタオルを振るアウフギーサーのイメージ（生成画像）"
},
{
  "slug": "nifty-onsen-annual-ranking-2026",
  "searchTitle": "ニフティ温泉 年間ランキング2026（第21回）｜結果発表は2026年12月17日、投票は11月30日まで",
  "status": "published",
  "category": "award",
  "title": "第21回「ニフティ温泉 年間ランキング2026」は12月17日発表！ 投票は11月30日で締切、10月の注目1位は横濱スパヒルズ竜泉寺の湯",
  "lead": "温泉・スパ情報サイト「ニフティ温泉」が、第21回「ニフティ温泉 年間ランキング2026」の結果を2026年12月17日（木）に発表する予定です。ユーザー投票は11月30日に締め切られました。発表に先立つ10月のアプリデータでは、アクセス数1位は「横濱スパヒルズ 竜泉寺の湯」、口コミ投稿数と保存数の1位は「竜泉寺の湯 草加谷塚店」でした。",
  "publishedAt": "2026-12-07",
  "updatedAt": "2026-12-07",
  "prefecture": "全国",
  "facilityIds": [
    "si-kanagawa-2187",
    "si-saitama-1545",
    "si-kanagawa-2147"
  ],
  "eventEndDate": "2026-12-17",
  "points": [
    "第21回「ニフティ温泉 年間ランキング2026」の結果発表は2026年12月17日（木）予定。全国総合TOP100のほか、エリア・都道府県ランキングとジャンル別賞が発表されます。",
    "ユーザー投票は2026年9月1日から11月30日まで受け付けられ、対象は11月30日時点でニフティ温泉に掲載中の温浴施設です。",
    "10月のアプリデータでは口コミ9,496件、投稿があった施設は全国3,175施設。アクセス数1位は横濱スパヒルズ 竜泉寺の湯でした。",
    "口コミ投稿数と保存数の1位は竜泉寺の湯 草加谷塚店。ただし10月のデータは年間ランキングの途中順位や最終結果ではありません。"
  ],
  "body": [
    {
      "type": "p",
      "text": "温泉・スパ情報の専門サイト「ニフティ温泉」を運営するニフティライフスタイル株式会社は、第21回「ニフティ温泉 年間ランキング2026」の結果を2026年12月17日（木）に発表する予定です。ユーザー投票の受付は2026年9月1日（火）から11月30日（月）23時59分まで行われ、締め切られました。対象は、2026年11月30日時点でニフティ温泉に掲載中の温浴施設です。全国約2.3万件の温浴施設を母体に、ユーザー投票や施設詳細ページの閲覧件数、口コミ評価、クーポン・電子チケットの利用状況など独自の指標で集計されます。"
    },
    {
      "type": "h2",
      "text": "発表は12月17日、全国総合TOP100とジャンル別賞"
    },
    {
      "type": "p",
      "text": "今年で21回目となる2026年のランキングでは、全国総合TOP100のほか、エリア・都道府県ランキング、ジャンル別賞などが発表される予定です。ニフティ温泉では毎年12月に年間ランキングを発表しており、2019年からは10万人を超える温泉ファンが投票を行っています。あわせて開催された「口コミレビュワーグランプリ2026」では、最優秀賞1名にe-GIFT 10,000円分とデジタル賞状、優秀賞9名にe-GIFT 5,000円分、参加賞90名にe-GIFT 500円分が用意され、応募は11月30日で締め切られました。結果は特設サイトで発表されます。"
    },
    {
      "type": "h2",
      "text": "10月のアクセス数TOP5は首都圏が独占、1位は横濱スパヒルズ竜泉寺の湯"
    },
    {
      "type": "p",
      "text": "発表に先立ち、ニフティ温泉は2026年10月のアプリ利用データをもとにした「温泉・スーパー銭湯・サウナ注目ランキング」を公開しました。10月1日から31日までの1か月間にアプリへ寄せられた口コミは9,496件、口コミ投稿があった温浴施設は全国3,175施設にのぼります。アクセス数のTOP5は、1位が横濱スパヒルズ 竜泉寺の湯（神奈川県横浜市）、2位が竜泉寺の湯 草加谷塚店（埼玉県草加市）、3位がRAKU SPA 鶴見（神奈川県横浜市）、4位がJFA夢フィールド 幕張温泉 湯楽の里（千葉県千葉市）、5位が横浜青葉温泉 喜楽里 別邸（神奈川県横浜市）で、すべて首都圏の施設が占め、神奈川県の施設が3施設入りました。"
    },
    {
      "type": "h2",
      "text": "口コミ投稿数と保存数は草加谷塚店が1位、複数指標で上位の施設が目立つ"
    },
    {
      "type": "p",
      "text": "切り口を変えると順位も変わります。口コミ投稿数の1位は竜泉寺の湯 草加谷塚店で、2位が横濱スパヒルズ 竜泉寺の湯、3位が有馬温泉 太閤の湯でした。「行った」「行ってみたい」の保存数でも草加谷塚店が1位となり、2位は美楽温泉 SPA-HERBS、3位はつくば温泉 喜楽里 別邸です。ほかのユーザーからのリアクションが最も多かった口コミは、クア・アンド・ホテル 駿河健康ランド（静岡県静岡市）への投稿でした。発表では、複数指標で上位に入る施設が目立ち、閲覧から投稿、保存まで幅広い関心が示されたと分析されています。口コミには岩盤浴やお風呂の種類の豊富さ、食事のおいしさ、施設の清潔感など、施設全体の体験を語る内容が見られたといいます。"
    },
    {
      "type": "h2",
      "text": "10月の数字は年間ランキングの結果ではない点に注意"
    },
    {
      "type": "p",
      "text": "注意したいのは、この10月の注目ランキングは年間ランキング2026の途中順位や最終結果を示すものではないと、発表の中で明記されている点です。年間ランキングの集計には、ユーザー投票、施設詳細ページの閲覧数、口コミ評価、クーポン・電子チケットの利用状況が使われます。10月に注目を集めた施設がそのまま上位に入るとは限りません。12月17日の発表で、全国総合TOP100と各地のランキング、ジャンル別賞が明らかになります。贔屓の施設がどこに入るか、特設サイトで確認してください。"
    },
    {
      "type": "table",
      "caption": "ニフティ温泉 2026年10月の注目ランキング（アクセス数）と年間ランキング2026の概要（ニフティライフスタイル発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "アクセス数1位",
          "横濱スパヒルズ 竜泉寺の湯（神奈川県横浜市）"
        ],
        [
          "アクセス数2位",
          "竜泉寺の湯 草加谷塚店（埼玉県草加市）"
        ],
        [
          "アクセス数3位",
          "RAKU SPA 鶴見（神奈川県横浜市）"
        ],
        [
          "10月の口コミ数",
          "9,496件（投稿があった施設は全国3,175施設）"
        ],
        [
          "年間ランキング2026 結果発表",
          "2026年12月17日（木）予定（全国総合TOP100ほか）"
        ],
        [
          "年間ランキング2026 投票期間",
          "2026年9月1日（火）〜11月30日（月）23:59（受付終了）"
        ]
      ]
    }
  ],
  "caution": "2026年10月の注目ランキングは、年間ランキング2026の途中順位や最終結果を示すものではありません。年間ランキングの結果は2026年12月17日に特設サイトで発表される予定です。",
  "action": "2026年12月17日（木）の発表日に、特設サイトで全国総合TOP100と地元エリアのランキングを確認してください。10月に上位だった施設の最終順位も見どころです。",
  "sources": [
    {
      "label": "ニフティライフスタイル プレスリリース「月間約9,500件の口コミから見えた人気施設とは？」（2026年11月27日発表、PR TIMES）",
      "url": "https://prtimes.jp/main/html/rd/p/000000286.000049786.html"
    },
    {
      "label": "ニフティ温泉 年間ランキング2026 特設サイト",
      "url": "https://onsen.nifty.com/rank/year/event_start_2026/"
    }
  ],
  "sourcesCheckedAt": "2026-12-07",
  "heroAlt": "ランキング発表と温泉施設のイメージ（生成画像）"
},
{
  "slug": "saukatsu-stamp-rally-8-tokai-2026",
  "searchTitle": "第8回 サウ活スタンプラリー（東海71店舗）｜2026年11月1日〜2027年2月28日、3ポイントから抽選",
  "status": "published",
  "category": "event",
  "title": "東海71店舗を巡る「第8回 サウ活スタンプラリー」開催中！ 3ポイントから抽選、応募してもポイントは減らない",
  "lead": "東海エリアのサウナ・温泉71店舗を巡る「第8回 サウ活スタンプラリー」が、2026年11月1日から2027年2月28日まで開催されています。主催は株式会社名起通信社。サウ活LINE公式アカウントを友だち登録し、対象店舗のポスターのQRコードを読み取ってスタンプを集める企画で、ほっこり・いやし・ととのいの3コースから選べます。",
  "publishedAt": "2026-12-07",
  "updatedAt": "2026-12-07",
  "prefecture": "愛知県",
  "facilityIds": [
    "manual-aichi-korona-anjo"
  ],
  "eventEndDate": "2027-02-28",
  "points": [
    "開催期間は2026年11月1日から2027年2月28日まで。対象は東海エリアのサウナ・温泉71店舗で、1店舗で1ポイント貯まります。",
    "コースは、ほっこり（対象23店舗）、いやし（対象24店舗）、ととのい（対象24店舗）の3つ。1コースからの参加も、3コース同時の挑戦もできます。",
    "スタンプが3ポイント貯まれば3ポイントの抽選に、5ポイントで5ポイントの抽選に、コース全店舗の23または24ポイントで最終の抽選に応募できます。応募してもポイントは減りません。",
    "参加方法は、サウ活LINE公式アカウントの友だち登録と、店舗ポスターのQRコードの読み取りです。参加自体は無料で、施設の利用料は別にかかります。"
  ],
  "body": [
    {
      "type": "p",
      "text": "東海エリアのサウナ・温泉71店舗を巡る「第8回 サウ活スタンプラリー」が開催中です。主催は株式会社名起通信社で、開催期間は2026年11月1日から2027年2月28日まで。対象店舗を巡ってスタンプを集め、貯まったポイントで抽選に応募する企画です。8回目を数える継続企画で、東海の温浴施設を広く回るきっかけとして設計されています。"
    },
    {
      "type": "h2",
      "text": "参加方法はLINE登録とQRコードの読み取り"
    },
    {
      "type": "p",
      "text": "参加の手順はシンプルです。まず、サウ活LINE公式アカウントを友だち登録します。対象店舗では、ポスターのQRコードをLINEのカメラで読み取るとスタンプが1つ貯まります。「認証」などのメッセージが表示された場合は、画面の指示に従ってください。スタンプカードや対象店舗の地図は、LINEのリッチメニューから確認できます。参加自体に費用はかかりませんが、対象施設の利用料は別にかかります。"
    },
    {
      "type": "h2",
      "text": "3コース制で、節目ごとに抽選"
    },
    {
      "type": "p",
      "text": "コースは、ほっこり（対象23店舗）、いやし（対象24店舗）、ととのい（対象24店舗）の3つです。1コースからの参加も、3コース同時の挑戦もできます。各コースとも、スタンプ3ポイントで最初の抽選に、5ポイントで次の抽選に、コース全店舗の23または24ポイントで最終の抽選に応募できます。景品はコースごとに異なり、商品券やギフトカード、オリジナルのサウナハットやバッグ、サウナウォッチなどが用意されています。応募してもポイントは減らないため、節目ごとに挑戦しながら先を目指せます。"
    },
    {
      "type": "p",
      "text": "景品の例を公式サイトから挙げると、3ポイントの抽選では、ほっこりコースで選べるPay3,000円分や入浴招待券、コーヒーチケット、いやしコースでQUOカードPay5,000円分やバスタオルセット、ととのいコースでオリジナルサウナハットやサウナバッグ、サウナウォッチが用意されています。5ポイントでは、ほっこりコースで選べるギフト券10,000円分、いやしコースでQUOカード10,000円分、ととのいコースでReFaのヘアドライとサウナハットのセットに上がります。コース全店舗を回った最終の抽選では、5万円分の商品券や旅のギフト券、Dysonのヘアドライヤーとサウナバッグのセットなどが案内されています。景品の内容と当選数は公式サイトが正本で、応募の前に確認してください。"
    },
    {
      "type": "h2",
      "text": "対象店舗の休業情報にも注意"
    },
    {
      "type": "p",
      "text": "公式サイトでは、対象店舗のうち天然温泉コロナの湯 安城店が工事のため休業中で、12月18日にリニューアルオープン予定と案内されています。対象店舗の営業状況は変わることがあるため、巡る前に主催者の公式ページと各施設の公式情報で最新の状況を確認してください。サ印帳では、開催中の主なサウナスタンプラリーを「サウナスタンプラリーをスマホで楽しむ」のページに公式情報つきでまとめています。対象施設へ行った記録は、サ印帳の押印としても残せます。"
    },
    {
      "type": "h2",
      "text": "回り方のコツと記録の残し方"
    },
    {
      "type": "p",
      "text": "71店舗すべてを短期間で回る必要はありません。応募の節目は3ポイントからで、応募してもポイントは減らないため、まずは近場の店舗で3ポイントを貯め、最初の抽選に応募してから先を目指す進め方が現実的です。エリアごとにまとめて回ると移動の負担が減ります。どの店舗に行ったかは、サウ活のスタンプに加えてサ印帳にも押印しておくと、イベントが終わった後も自分の訪問記録として残ります。期間は2027年2月28日までと長めですが、店舗の休館や営業時間の変更があり得るため、遠くの店舗は早めに計画しておくと安心です。"
    },
    {
      "type": "table",
      "caption": "第8回 サウ活スタンプラリーの概要（主催者公式サイト）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "開催期間",
          "2026年11月1日〜2027年2月28日"
        ],
        [
          "主催",
          "株式会社名起通信社"
        ],
        [
          "対象",
          "東海エリアのサウナ・温泉71店舗"
        ],
        [
          "コース",
          "ほっこり（23店舗）／いやし（24店舗）／ととのい（24店舗）"
        ],
        [
          "抽選の節目",
          "3ポイント／5ポイント／コース全店舗の23または24ポイント（応募してもポイントは減らない）"
        ],
        [
          "参加方法",
          "サウ活LINE公式アカウントの友だち登録と、店舗ポスターのQRコードの読み取り"
        ]
      ]
    }
  ],
  "caution": "対象店舗、期間、景品、応募条件は主催者の公式情報が正本です。変更される場合があるため、参加前に公式サイトで最新の内容を確認してください。",
  "action": "LINE公式アカウントを友だち登録して、近くの対象店舗から1ポイント目を貯めてみましょう。行った施設はサ印帳にも押印しておくと、イベント終了後も記録が残ります。",
  "sources": [
    {
      "label": "第8回 サウ活スタンプラリー公式サイト（主催：株式会社名起通信社。期間・コース・景品を確認）",
      "url": "https://sau-katu.meikitsushinsya.com/"
    },
    {
      "label": "第8回 サウ活スタンプラリー「参加方法」（LINE登録とQRコードの手順、お問い合わせ先を確認）",
      "url": "https://sau-katu.meikitsushinsya.com/howto.html"
    }
  ],
  "sourcesCheckedAt": "2026-12-07",
  "heroAlt": "東海のサウナを巡るスタンプラリーのイメージ（生成画像）"
},
{
  "slug": "success-sauna-collection-ryusenji-2026",
  "searchTitle": "サクセスサウナコレクション第4弾（竜泉寺の湯6施設）｜2026年12月7日〜2027年1月6日、5個でサウナハット",
  "status": "published",
  "category": "event",
  "title": "サウナ納めもサウナ初めも竜泉寺で！「サクセスサウナコレクション」第4弾は12月7日から6施設、スタンプ5個で特製サウナハット",
  "lead": "花王の男性向けヘアケアブランド「サクセス」とサウナメディア「サウナコレクション」の連携施策第4弾が、2026年12月7日から2027年1月6日まで、竜泉寺の湯グループの関東・愛知6施設で開催中です。浴室でサクセス製品を試せるうえ、再来館でも貯まるデジタルスタンプラリーが加わりました。主催者の発表で内容を整理します。",
  "publishedAt": "2026-12-08",
  "updatedAt": "2026-12-08",
  "prefecture": "全国",
  "facilityIds": [
    "st-kanagawa-424",
    "si-kanagawa-2187",
    "si-1973",
    "si-saitama-1545",
    "si-2456",
    "si-4656"
  ],
  "points": [
    "開催期間は2026年12月7日から2027年1月6日まで。対象は竜泉寺の湯グループの関東・愛知6施設",
    "スタンプ1個でサクセス製品（計120名）、2個で無料入浴券（計60名）、5個で特製サウナハット（10名）の抽選",
    "全6施設コンプリートでは特製サウナハットとサクセス製品1年分が10名に当たる",
    "第1弾から第3弾までの対象施設への来場は延べ約15万3,000人（推計を含む）と発表されている"
  ],
  "body": [
    {
      "type": "p",
      "text": "花王株式会社の男性向けヘアケアブランド「サクセス」は、株式会社HIDANEが運営するサウナメディア「サウナコレクション」と連携した体験施策「サクセスサウナコレクション」の第4弾を、2026年12月7日から2027年1月6日まで、竜泉寺の湯グループの関東・愛知6施設で開催しています。花王サクセスPR事務局が12月7日に発表しました。年末年始に合わせ、「サウナ納め」も「サウナ初め」も竜泉寺の湯で楽しめる機会として打ち出されています。"
    },
    {
      "type": "h2",
      "text": "対象は関東・愛知の6施設"
    },
    {
      "type": "p",
      "text": "対象施設は、湘南RESORT SPA竜泉寺の湯（神奈川県茅ヶ崎市）、横濱スパヒルズ竜泉寺の湯（神奈川県横浜市）、竜泉寺の湯八王子みなみ野店（東京都八王子市）、竜泉寺の湯草加谷塚店（埼玉県草加市）、天空SPA HILLS竜泉寺の湯名古屋守山本店（愛知県名古屋市）、竜泉寺の湯豊田浄水店（愛知県豊田市）の6施設です。期間中は館内にオリジナルのポスターやロールアップバナーが登場し、洗い場にはサクセス製品が設置されて、使い方を案内するPOPが掲示されます。製品には数量に限りがあり、なくなり次第終了と案内されています。"
    },
    {
      "type": "table",
      "caption": "サクセスサウナコレクション第4弾の対象6施設（主催者発表）",
      "head": [
        "地域",
        "施設"
      ],
      "rows": [
        [
          "神奈川県",
          "湘南RESORT SPA 竜泉寺の湯／横濱スパヒルズ 竜泉寺の湯"
        ],
        [
          "東京都",
          "竜泉寺の湯 八王子みなみ野店"
        ],
        [
          "埼玉県",
          "竜泉寺の湯 草加谷塚店"
        ],
        [
          "愛知県",
          "天空SPA HILLS 竜泉寺の湯 名古屋守山本店／竜泉寺の湯 豊田浄水店"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "同じ施設の再来館でも貯まるスタンプラリー"
    },
    {
      "type": "p",
      "text": "デジタルスタンプラリーは、館内に掲示された二次元コードをスマートフォンで読み取ると来館スタンプが獲得できる仕組みです。複数施設を巡るだけでなく、同じ施設への再来館でもスタンプが貯まるため、行きつけの1施設に通うだけでも参加できます。集めたスタンプの数と、全6施設の達成状況に応じて、景品の抽選に参加できます。"
    },
    {
      "type": "table",
      "caption": "スタンプ数と景品（主催者発表）",
      "head": [
        "条件",
        "景品",
        "人数"
      ],
      "rows": [
        [
          "スタンプ1個",
          "サクセス製品",
          "計120名"
        ],
        [
          "スタンプ2個",
          "対象施設の無料入浴券",
          "計60名"
        ],
        [
          "スタンプ5個",
          "特製サウナハット",
          "10名"
        ],
        [
          "全6施設コンプリート",
          "特製サウナハットとサクセス製品1年分（シャンプー・育毛トニック・シェービング製品）",
          "10名"
        ]
      ]
    },
    {
      "type": "p",
      "text": "サクセス製品と無料入浴券に当選した場合は、館内の指定窓口でスタッフの案内に沿って引き換えます。スタンプ5個と全6施設コンプリートの景品は、応募のうえ当選者へ後日届けられます。年末の通い納めでスタンプを貯め始め、年始の初サウナで続きを狙う、という回り方もできます。"
    },
    {
      "type": "h2",
      "text": "第1弾から続く施策で、来場は延べ約15万3,000人"
    },
    {
      "type": "p",
      "text": "この施策は2026年5月の第1弾が首都圏4施設、6月の第2弾が全国7エリアで開かれ、第1・第2弾の体験後アンケートでは購入意向・共感度が98％になったと発表されています。第3弾では寄せられた声を館内ポスターに反映し、関東3施設で展開しました。第1弾から第3弾までの開催期間中、対象施設には延べ約15万3,000人（推計を含む）が来場したとされています。第4弾はエリアを竜泉寺の湯グループに絞り、スタンプラリーを加えた形です。"
    },
    {
      "type": "factbox",
      "title": "サクセスサウナコレクション第4弾の概要",
      "rows": [
        {
          "label": "期間",
          "value": "2026年12月7日〜2027年1月6日"
        },
        {
          "label": "対象",
          "value": "竜泉寺の湯グループの関東・愛知6施設"
        },
        {
          "label": "内容",
          "value": "浴室でのサクセス製品の試用（数量限定）とデジタルスタンプラリー"
        },
        {
          "label": "景品",
          "value": "サクセス製品・無料入浴券・特製サウナハット・サクセス製品1年分"
        }
      ]
    },
    {
      "type": "h2",
      "text": "参加前に確かめること"
    },
    {
      "type": "list",
      "items": [
        "入館料は施策の発表には含まれないため、各施設の公式サイトで通常料金を確認する",
        "試用できるサクセス製品は数量限定で、なくなり次第終了する",
        "スタンプは館内の二次元コードの読み取りで獲得する。再来館でも貯まる",
        "景品の引き換え方法は景品ごとに違う（窓口引き換えと後日配送）"
      ]
    },
    {
      "type": "p",
      "text": "サウナコレクションは、インスタグラムのフォロワー数約15.8万人（2026年7月時点）、月間インプレッション数700万以上と発表されているサウナメディアです。サクセスは1987年に誕生した男性の頭皮・髪・肌のケアブランドで、サウナの前後に使う心地よさを広げることが施策の狙いと説明されています。対象施設へ行く日は、サ印帳にも押印して訪問記録を残しておくと、年末年始のサウナ巡りを後から振り返れます。"
    }
  ],
  "caution": "試用製品は数量限定で、なくなり次第終了します。入館料や営業時間は各施設の公式案内で確認してください。",
  "action": "行きつけの対象施設がある人は、まず1回行ってスタンプ1個の抽選圏内に入るのがおすすめです。再来館でも貯まるため、年末年始の予定に合わせて無理なく続けられます。",
  "sources": [
    {
      "label": "花王サクセスPR事務局「『サクセスサウナコレクション』第4弾を竜泉寺の湯グループ6施設で開催」（PR TIMES、2026年12月7日）",
      "url": "https://prtimes.jp/main/html/rd/p/000000050.000097285.html"
    },
    {
      "label": "サクセス ブランドサイト（花王公式）",
      "url": "https://www.kao.co.jp/success/"
    }
  ],
  "sourcesCheckedAt": "2026-12-08",
  "heroAlt": "竜泉寺の湯6施設で開かれるサクセスサウナコレクション第4弾を伝えるタイトルカード"
},
{
  "slug": "tanada-sauna-kamimomi-detox-plan-2026",
  "searchTitle": "THE TANADA SAUNA（岡山・上籾）の冬限定デトックスプラン｜2026年12月12日開始、デイユース2名12,000円から",
  "status": "published",
  "category": "event",
  "title": "棚田を見ながら柚子サウナと柚子水風呂！岡山・上籾「THE TANADA SAUNA」の冬限定デトックスプランは12月12日開始、デイユース2名12,000円から",
  "lead": "岡山県久米南町の上籾棚田にある「THE TANADA SAUNA」で、冬期限定の「上籾デトックスプラン」が2026年12月12日から始まります。柚子チップのサウナと柚子水風呂、生姜と生搾り柚子の特製鍋を組み合わせた日帰り・宿泊プランです。運営会社の発表で整理します。",
  "publishedAt": "2026-12-08",
  "updatedAt": "2026-12-08",
  "prefecture": "岡山県",
  "facilityIds": [
    "si-okayama-81579"
  ],
  "points": [
    "実施期間は2026年12月12日から2027年3月上旬ごろ。柚子の在庫がなくなれば早期終了の可能性あり",
    "料金はデイユース12,000円（税込・2名）から、宿泊18,500円（税込・1名）から",
    "サウナは11時から14時。乾燥させた地元産柚子チップを室内に置き、水風呂にも地元産の柚子を浮かべる",
    "14時からは籾庵で特製鍋ランチ。宿泊者は部屋での夕食としても選べる"
  ],
  "body": [
    {
      "type": "p",
      "text": "「日本棚田百選」に選ばれた岡山県久米郡久米南町の上籾棚田で、泊まれるサウナ「THE TANADA SAUNA」とカフェレストラン「上籾棚田テラス 籾庵」が、冬期限定企画「上籾デトックスプラン」を2026年12月12日から始めます。運営する株式会社インプリージョンが12月7日に発表しました。久米南町は岡山県内で一番の生産量を誇る特産品「柚子」の産地として知られており、その柚子と棚田を望むサウナを組み合わせた冬の体験です。"
    },
    {
      "type": "h2",
      "text": "柚子チップのサウナと、柚子を浮かべた水風呂"
    },
    {
      "type": "p",
      "text": "デイユースでは11時から14時までTHE TANADA SAUNAで過ごします。プランでは、地元産の柚子をスライスして乾燥させた「柚子チップ」をサウナ室内にたっぷりと配置し、熱とともに立ち上る柚子の香りに包まれながら上籾棚田の風景を眺められます。水風呂にも地元産の柚子を浮かべ、香りと涼感の両面から演出するとしています。発表で示された過ごし方の目安は、柚子サウナ10分、オーバーヘッドシャワーで汗を流し、水風呂1分、棚田を眺めるインフィニティチェアで外気浴、という流れです。"
    },
    {
      "type": "factbox",
      "title": "上籾デトックスプランの概要（運営会社発表）",
      "rows": [
        {
          "label": "期間",
          "value": "2026年12月12日〜2027年3月上旬ごろ（柚子の在庫がなくなれば早期終了の可能性あり）"
        },
        {
          "label": "料金",
          "value": "デイユース12,000円（税込）2名から／宿泊18,500円（税込）1名から"
        },
        {
          "label": "予約",
          "value": "THE TANADA SAUNA公式オンライン予約サイトで事前予約"
        },
        {
          "label": "場所",
          "value": "岡山県久米郡久米南町上籾（上籾棚田エリア）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "14時からは生姜と生搾り柚子の特製鍋"
    },
    {
      "type": "p",
      "text": "サウナの後は上籾棚田テラス 籾庵へ移動し、14時から特製鍋ランチを味わいます。ベースは鰹と昆布の合わせだしを活かした鶏ガラスープで、地元産の新鮮な野菜と豚肉を合わせ、仕上げにたっぷりの生姜をのせた鍋です。食べ進める途中で「生搾り柚子果汁」を回しかけて味を変えるのがポイントと案内されています。期間中は宿泊者向けに、部屋での夕食メニューとしてもこの鍋を選べます。"
    },
    {
      "type": "h2",
      "text": "宿泊プランは夜サウナと日の出サウナまで"
    },
    {
      "type": "list",
      "items": [
        "15:00 チェックイン。部屋で棚田の景色を眺めてくつろぐ",
        "18:00から部屋で特製デトックス鍋。部屋の飲み物はオールインクルーシブ",
        "21:00ごろから夜サウナ。冬の星空を望む外気浴",
        "翌朝は日の出サウナのあと、土鍋で炊いた棚田米のたまごかけご飯の朝食",
        "10:00 チェックアウト"
      ]
    },
    {
      "type": "p",
      "text": "宿泊プランでは昼・夜・朝と表情を変える棚田サウナを満喫できる構成です。朝食は土鍋ごはんで棚田の米を炊いた炊きたてのたまごかけご飯で、食後はネスプレッソのコーヒーが案内されています。お土産にはTHE TANADA SAUNAのグッズが当たるガチャも勧められています。 料理を担う上籾棚田テラス 籾庵は、上籾棚田で採れた米や地元野菜を使った料理を楽しめるカフェレストランで、テラス席では愛犬と一緒に食事もできると案内されています。サウナだけでなく、地元の米と野菜、柚子まで、棚田の恵みを丸ごと味わう構成になっているのがこのプランの特徴です。冬の棚田は静けさを増し、凛とした空気が漂うと発表は表現しており、混雑しがちな年末の外出先とは違う、静かな山あいの滞在として提案されています。山間部の冬は冷え込みが深まる季節で、発表は「冷え込む季節だからこそ、自然の中で深く息をつける時間を届けたい」という狙いを記しています。"
    },
    {
      "type": "h2",
      "text": "予約と注意点"
    },
    {
      "type": "p",
      "text": "予約はTHE TANADA SAUNAの公式オンライン予約サイトでの事前予約です。実施期間は2027年3月上旬ごろまでですが、柚子のストックがなくなった場合は早期に終了する可能性があると明記されています。行く日が決まったら、空きと実施状況を公式予約サイトで早めに確かめてください。サ印帳ではTHE TANADA SAUNAを岡山県の施設として掲載しています。訪問したら押印して、棚田の季節の違いを記録に残すのも楽しみ方の一つです。"
    }
  ],
  "caution": "期間は柚子の在庫しだいで早期終了の可能性があります。料金は「から」の表示で、予約時に公式予約サイトで総額を確認してください。",
  "action": "日帰りなら11時のサウナ開始に合わせて予約し、14時の鍋ランチまでを一続きの計画にするのがおすすめです。宿泊は夜と朝のサウナまで楽しめます。",
  "sources": [
    {
      "label": "株式会社インプリージョン「冬の棚田で楽しむ『上籾デトックスプラン』がスタート」（PR TIMES、2026年12月7日）",
      "url": "https://prtimes.jp/main/html/rd/p/000000009.000049441.html"
    },
    {
      "label": "THE TANADA SAUNA 公式サイト（予約）",
      "url": "https://www.tanadasauna.jp/"
    }
  ],
  "sourcesCheckedAt": "2026-12-08",
  "heroAlt": "上籾棚田の冬限定デトックスプランを伝えるタイトルカード"
},
{
  "slug": "ondo-dojo-yuzu-saitama-2026",
  "searchTitle": "温泉道場の埼玉6店舗のゆずキャンペーン｜2026年12月11日〜18日、柚子2kgで無料招待券",
  "status": "published",
  "category": "event",
  "title": "埼玉6店舗で柚子2kgが無料招待券に！温泉道場「ゆず、ゆずってください！」は12月11日から18日、集めた柚子は冬至のゆず風呂へ",
  "lead": "株式会社温泉道場が、埼玉県内の温浴施設6店舗で毎年恒例の「ゆず、ゆずってください！キャンペーン」を2026年12月11日から18日まで開催します。家庭で採れた柚子2kgと次回使える無料招待券1枚を交換し、集めた柚子は12月22日の冬至に合わせたゆず風呂に使われます。運営会社の発表で整理します。",
  "publishedAt": "2026-12-08",
  "updatedAt": "2026-12-08",
  "prefecture": "埼玉県",
  "facilityIds": [
    "manual-saitama-tamagawa-onsen",
    "manual-saitama-hakujyu",
    "si-saitama-1470",
    "si-saitama-1346",
    "si-1459",
    "si-1435"
  ],
  "points": [
    "開催期間は2026年12月11日から12月18日まで。対象は埼玉県内の温泉道場の6店舗",
    "交換ルールは柚子2kgで次回使える無料招待券1枚。1日1人4kgまで交換できる",
    "対象は入館した人。柚子の持ち込みだけは不可で、腐っている・傷んでいる柚子は交換できない",
    "集めた柚子を使うゆず風呂は12月18日から。各店で終了時期が異なる"
  ],
  "body": [
    {
      "type": "p",
      "text": "株式会社温泉道場（埼玉県比企郡ときがわ町）は、運営する埼玉県内の温浴施設で「ゆず、ゆずってください！キャンペーン」を2026年12月11日から開催します。株式会社ONDOホールディングスが12月4日に発表しました。家庭の庭などで採れた柚子を譲ってもらい、お礼として店舗の招待券を渡す毎年恒例の取り組みで、集めた柚子は2026年12月22日の冬至に合わせて各店舗で開催する「ゆず風呂」に使われます。"
    },
    {
      "type": "h2",
      "text": "対象は埼玉の6店舗"
    },
    {
      "type": "table",
      "caption": "キャンペーン開催店舗（運営会社発表）",
      "head": [
        "店舗",
        "所在地"
      ],
      "rows": [
        [
          "昭和レトロな温泉銭湯 玉川温泉",
          "埼玉県比企郡ときがわ町玉川3700"
        ],
        [
          "温泉と発酵 おふろcafe 白寿の湯",
          "埼玉県児玉郡神川町渡瀬337-1"
        ],
        [
          "おふろcafe utatane",
          "埼玉県さいたま市北区大成町4丁目179-3"
        ],
        [
          "おふろcafe ハレニワの湯",
          "埼玉県熊谷市久保島939"
        ],
        [
          "BIO-RESORT HOTEL&SPA O Park OGOSE",
          "埼玉県入間郡越生町上野3083-1"
        ],
        [
          "秩父湯元 武甲温泉",
          "埼玉県秩父郡横瀬町横瀬4628-3"
        ]
      ]
    },
    {
      "type": "p",
      "text": "埼玉県は柚子の産地が多く、庭に柚子の木がある家庭も少なくないと発表は紹介しています。食べきれない柚子や販売しきれない余った柚子を近くの店舗に譲ってほしいと呼びかけています。6店舗はいずれもサ印帳に掲載のある施設で、ときがわ町、神川町、さいたま市、熊谷市、越生町、横瀬町と県内に広く散らばっています。"
    },
    {
      "type": "h2",
      "text": "交換ルールは2kgで招待券1枚、1日4kgまで"
    },
    {
      "type": "factbox",
      "title": "キャンペーンのルール（運営会社発表）",
      "rows": [
        {
          "label": "期間",
          "value": "2026年12月11日〜12月18日"
        },
        {
          "label": "交換",
          "value": "柚子2kgで、次回使える無料招待券1枚と交換"
        },
        {
          "label": "上限",
          "value": "1日1人4kgまで交換可能"
        },
        {
          "label": "対象",
          "value": "店舗に入館した人（柚子の持ち込みのみは不可）"
        },
        {
          "label": "対象外",
          "value": "腐っている柚子、傷んでいる柚子は交換できない"
        }
      ]
    },
    {
      "type": "p",
      "text": "期間は12月11日から18日までの8日間で、冬至の12月22日より前に締め切られる点に注意が必要です。柚子を譲る日と、集めた柚子のお風呂に入る日がずれる設計のため、交換で受け取る招待券をゆず風呂の期間に使うと、自分の譲った柚子が浮かぶお風呂に入れる可能性もあります。ゆず風呂は12月18日から始まるため、期間の重なる18日は、交換の最終日でありながらゆず風呂の初日でもあります。招待券は次回使える無料招待券です。その日の入館が割引になる仕組みではないため、柚子を持って行く日は通常どおり入館し、招待券は次の訪問で使う計画になります。4kg持って行けば招待券2枚分が上限で、それを超える分は交換の対象になりません。持参する前に重さを量り、傷んだ実を取り除いておくと受付がスムーズです。"
    },
    {
      "type": "h2",
      "text": "集めた柚子のゆず風呂は12月18日から"
    },
    {
      "type": "p",
      "text": "譲ってもらった柚子を使ったゆず風呂は、2026年12月18日から各店舗で始まります。終了時期は店舗ごとに異なり、各店の公式サイトで確認するよう案内されています。冬至は12月22日で、発表は「冬至にゆず風呂に入ると風邪をひかないという古くからの風習がある」と紹介し、地域の人と一緒にゆず風呂の準備をしたいという狙いを記しています。柚子を譲る側も、後日ゆず風呂に入る側も楽しめる循環の形です。"
    },
    {
      "type": "h2",
      "text": "行く前に確かめること"
    },
    {
      "type": "list",
      "items": [
        "期間は12月18日まで。冬至当日はキャンペーン期間の外なので、交換は前日までに済ませる",
        "対象は入館した人だけ。柚子だけを届けに行っても交換できない",
        "ゆず風呂の終了時期は店舗ごとに違うため、各店の公式サイトで確かめる",
        "招待券の有効期限や利用条件は店舗で確認する（発表には明記がない）"
      ]
    },
    {
      "type": "p",
      "text": "温泉道場は2011年3月創業で、埼玉県を中心に「おふろcafe」ブランドなどの温浴施設やリゾート施設の運営・コンサルティングを行う会社です。「おふろから文化を発信する／地域を沸かす」を企業理念に掲げています。このキャンペーンも、地域の家庭で余りがちな柚子を地域の風習につなげる取り組みとして位置づけられます。対象店舗へ行ったら、サ印帳にも押印して記録を残してください。"
    }
  ],
  "caution": "交換できるのは入館した人だけで、柚子の持ち込みのみは対象外です。腐っている・傷んでいる柚子は交換できません。",
  "action": "庭の柚子がある人は、12月18日までに重さを量って対象店舗へ。招待券は次回の訪問で使う計画を立て、ゆず風呂の期間と合わせて2回楽しむのがおすすめです。",
  "sources": [
    {
      "label": "株式会社ONDOホールディングス「ご家庭の『ゆず』が無料入館券に変わる！『ゆず、ゆずってください！キャンペーン』を実施」（PR TIMES、2026年12月4日）",
      "url": "https://prtimes.jp/main/html/rd/p/000001557.000034897.html"
    },
    {
      "label": "株式会社ONDOホールディングス 公式サイト",
      "url": "https://ondoholdings.com/"
    }
  ],
  "sourcesCheckedAt": "2026-12-08",
  "heroAlt": "埼玉6店舗のゆずキャンペーンを伝えるタイトルカード"
}
,
{
  "slug": "aquaignis-kataoka-sauna-renewal-2026",
  "searchTitle": "アクアイグニス片岡温泉のサウナ新設（リニューアル）｜2026年12月8日オープン、定員12名",
  "status": "published",
  "category": "renewal",
  "title": "源泉100％かけ流しに、ついにサウナができた！ アクアイグニス片岡温泉が12月8日に全面リニューアル、ikiのストーブに100kgの石",
  "lead": "三重県菰野町の複合温泉リゾート「アクアイグニス」が2026年12月8日にリニューアルオープンしました。中心施設の片岡温泉には、長年の要望に応えてサウナと水風呂が新設され、離れ宿「檜」にはプライベートサウナも生まれています。運営会社の発表で整理します。",
  "publishedAt": "2026-12-09",
  "updatedAt": "2026-12-09",
  "prefecture": "三重県",
  "facilityIds": [
    "manual-mie-aquaignis"
  ],
  "points": [
    "リニューアルオープンは2026年12月8日。コンセプトは「心地よさを、つくろう。」で、施設内の内装と家具をBoConceptの家具で刷新",
    "片岡温泉の露天風呂エリアにサウナと水風呂を新設。サウナは定員12名、フィンランド「iki」社のストーブに100kgのサウナストーンを積むオープン構造",
    "水風呂は鈴鹿山脈から湧き出る地下水を使用。100年以上の歳月をかけて自然に磨かれた天然水と案内されている",
    "サウナの建築面積はA棟（北側）16.94㎡／B棟（南側）14.38㎡。設計はONE SAUNAが監修した",
    "所在地は三重県三重郡菰野町菰野4800-1。駐車場は600台、近鉄湯の山線「湯の山温泉」駅から徒歩約8分"
  ],
  "body": [
    {
      "type": "p",
      "text": "株式会社アクアイグニスは、三重県菰野町の複合温泉リゾート「アクアイグニス」を2026年12月8日にリニューアルオープンしました。2012年10月の開業から14年を経て、施設内の空間とホスピタリティを刷新する全面リニューアルです。なかでも注目は、中心施設である源泉かけ流しの「片岡温泉」に、長年多くの利用者から要望があったというサウナと水風呂が新設されたことです。温泉だけだった施設に、サウナの1セットが組み込まれました。"
    },
    {
      "type": "h2",
      "text": "片岡温泉にサウナと水風呂を新設、ストーブはフィンランド「iki」"
    },
    {
      "type": "factbox",
      "title": "片岡温泉の新サウナ（運営会社発表）",
      "rows": [
        {
          "label": "新設",
          "value": "露天風呂エリアにサウナと水風呂を新設"
        },
        {
          "label": "ストーブ",
          "value": "フィンランドの老舗ブランド「iki」社製。100kgのサウナストーンを積むオープン構造"
        },
        {
          "label": "定員",
          "value": "12名"
        },
        {
          "label": "建築面積",
          "value": "A棟（北側）16.94㎡／B棟（南側）14.38㎡"
        },
        {
          "label": "設計監修",
          "value": "ONE SAUNA"
        },
        {
          "label": "水風呂",
          "value": "鈴鹿山脈から湧き出る地下水を使用"
        }
      ]
    },
    {
      "type": "p",
      "text": "大浴場のサウナには、サウナの本場フィンランドの老舗ブランド「iki（イキ）」社のストーブが導入されました。網目状のフレームに100kgもの大量のサウナストーンを積み上げるオープン構造で、熱源を石で包み込むことで石全体がしっかり蓄熱し、水をかけても温度が落ちにくく、柔らかく湿度のある蒸気がゆっくり長く立ちのぼるのが特徴だと説明されています。内部はヒーターを囲むコの字型で高低差をつけた構造になっており、座る位置で好みの温度帯を選べます。設計は温熱・体感設計のノウハウを持つONE SAUNAが監修し、フレッシュエアを取り込むことで息苦しくない本場フィンランドのようなサウナを目指したといいます。"
    },
    {
      "type": "h2",
      "text": "水風呂は鈴鹿山脈の地下水、源泉は加水・加温・循環なし"
    },
    {
      "type": "p",
      "text": "新設の水風呂には、鈴鹿山脈から湧き出る地下水が使われます。100年以上の歳月をかけて自然に磨かれた天然水で、ゆったりと寝ながら全身で体感できる造りです。片岡温泉そのものは、加水・加温・循環を一切しない源泉100％かけ流しが看板です。熱い源泉、ikiの蒸気、山の地下水という3つの温度を1か所で行き来できるようになったことが、今回のリニューアルの核心です。入浴後の休憩スペースも見直され、より快適に過ごせるよう改修されました。"
    },
    {
      "type": "h2",
      "text": "離れ宿「檜」にはプライベートサウナ、宿泊棟は和室から洋室へ"
    },
    {
      "type": "p",
      "text": "サウナの新設は大浴場だけではありません。離れ宿「檜」にはプライベートサウナが新設され、宿泊客が自分の空間でサウナを楽しめるようになりました。宿泊棟は高齢の利用者や海外からの利用者も使いやすいよう和室から洋室に変更され、ベーカリー「マリアージュ ドゥ ファリーヌ」にはキッズスペースが新設されています。施設全体では、デンマークの家具ブランドBoConceptのソファやイスを各店舗に取り入れ、既存の建築と店舗の個性を残しながら照明・色彩・素材・家具配置を再構成しました。リニューアルのコンセプトは「心地よさを、つくろう。」です。"
    },
    {
      "type": "h2",
      "text": "行く前に確かめること"
    },
    {
      "type": "table",
      "caption": "アクアイグニスの基本情報（運営会社発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "所在地",
          "三重県三重郡菰野町菰野4800-1"
        ],
        [
          "リニューアルオープン",
          "2026年12月8日"
        ],
        [
          "駐車場",
          "600台"
        ],
        [
          "アクセス（車）",
          "新名神自動車道「菰野IC」から約5分／東名阪自動車道「四日市IC」から約15分"
        ],
        [
          "アクセス（鉄道）",
          "近鉄湯の山線「湯の山温泉」駅から徒歩約8分"
        ]
      ]
    },
    {
      "type": "list",
      "items": [
        "片岡温泉の入浴料金と営業時間は公式サイトで最新情報を確かめる（発表には個別の料金表記がない）",
        "サウナは大浴場（定員12名）と離れ宿「檜」のプライベートサウナの2か所。檜のサウナは宿泊利用が前提",
        "駐車場は600台あるが、リニューアル直後は混雑が予想されるため、鉄道（湯の山温泉駅から徒歩約8分）も候補に入れる"
      ]
    },
    {
      "type": "p",
      "text": "アクアイグニスは温泉、レストラン、パティスリー、ベーカリー、宿泊施設、いちご園を備える複合温泉リゾートで、運営会社は2021年に三重県多気町の商業リゾートVISONも開業しています。今回のリニューアルで「食とデザイン」に「サウナ」が加わりました。菰野町へ行ったら、サ印帳にも押印して記録を残してください。"
    }
  ],
  "caution": "片岡温泉の入浴料金・営業時間の個別表記は発表に含まれていません。訪問前に公式サイトで最新情報を確認してください。",
  "action": "源泉かけ流しとikiのサウナを同じ日に楽しめるようになった菰野の新定番です。湯の山温泉駅から徒歩約8分なので、電車での日帰り計画も立てやすくなりました。",
  "sources": [
    {
      "label": "株式会社アクアイグニス「三重県菰野町の複合温泉リゾート『アクアイグニス』が全面リニューアル！」（PR TIMES、2026年12月8日）",
      "url": "https://prtimes.jp/main/html/rd/p/000000167.000072765.html"
    },
    {
      "label": "アクアイグニス 公式サイト",
      "url": "https://aquaignis.jp"
    }
  ],
  "sourcesCheckedAt": "2026-12-09",
  "heroAlt": "アクアイグニス片岡温泉のサウナ新設を伝えるタイトルカード"
},
{
  "slug": "cocofuro-plus-misato-open-date-2026",
  "searchTitle": "COCOFURO plus みさと温泉のオープン日｜2026年12月15日グランドオープン、プレオープンは大人500円",
  "status": "published",
  "category": "opening",
  "title": "開業日が決まった！「COCOFURO plus みさと温泉」は12月15日グランドオープン、プレオープンは12月13日・14日で大人500円",
  "lead": "群馬県高崎市箕郷町の「COCOFURO plus みさと温泉」の開業日が、2026年12月15日に決まりました。運営の株式会社楽久屋が12月8日に発表し、12月13日・14日のプレオープンや、オープン記念企画の詳細も明らかになっています。11月13日の続報として、確定した日程と数字を整理します。",
  "publishedAt": "2026-12-09",
  "updatedAt": "2026-12-09",
  "prefecture": "群馬県",
  "facilityIds": [
    "manual-gunma-cocofuro-misato"
  ],
  "points": [
    "グランドオープンは2026年12月15日（火）8:00〜24:00（最終入館23:30）。通常料金での営業開始",
    "プレオープンは12月13日（日）12:00〜22:00（最終入館21:00）と12月14日（月）12:00〜18:00（最終入館17:00）。入浴料金は大人500円、小人・幼児は無料",
    "12月15日限定の来館記念は、来館者全員にオリジナルロゴ入りタオル、中学生以上には次回使える無料入浴券（有効期限2026年12月31日）",
    "12月15日〜20日は、カード式入浴回数券（10回分・8,000円）1枚の購入につき無料入浴券1枚をプレゼント。回数券と特典券の有効期限は発行日から6か月間",
    "源泉「箕郷元湯」は47.4℃。通常料金は大人 平日880円／土日祝980円、営業時間は8:00〜24:00、駐車場は約300台（予定）"
  ],
  "body": [
    {
      "type": "p",
      "text": "全国で温浴施設を運営する株式会社楽久屋は、群馬県高崎市箕郷町に「COCOFURO plus みさと温泉」を2026年12月15日（火）にグランドオープンすると、12月8日に発表しました。サ印帳では11月13日に、12月中のグランドオープン予定と施設の詳細を伝えていましたが、正式な開業日は未発表でした。今回の発表で日程が確定し、プレオープンの時間と料金、オープン記念企画の中身までが明らかになりました。確定した数字を中心に続報として整理します。"
    },
    {
      "type": "h2",
      "text": "日程が確定。プレオープンは2日間、大人500円"
    },
    {
      "type": "factbox",
      "title": "オープン日程（運営会社発表）",
      "rows": [
        {
          "label": "プレオープン",
          "value": "12月13日（日）12:00〜22:00（最終入館21:00）／12月14日（月）12:00〜18:00（最終入館17:00）"
        },
        {
          "label": "プレオープン料金",
          "value": "大人（中学生以上）500円／小人（3歳以上・中学生未満）・幼児（3歳未満）無料"
        },
        {
          "label": "グランドオープン",
          "value": "2026年12月15日（火）8:00〜24:00（最終入館23:30）、通常料金"
        },
        {
          "label": "注意",
          "value": "14日はグランドオープン準備のため短縮営業"
        }
      ]
    },
    {
      "type": "p",
      "text": "プレオープンは12月13日と14日の2日間です。13日は12:00から22:00まで、14日はグランドオープン準備のため12:00から18:00までの短縮営業となります。プレオープン期間の入浴料金は大人（中学生以上）500円で、小人と幼児は無料です。本番の前に半額近い料金で新しいお風呂とサウナを試せる機会で、週末の13日は混雑も予想されます。時間をずらすか、最終入館の1時間前までに着く計画が無難です。"
    },
    {
      "type": "h2",
      "text": "15日限定の記念企画と、回数券の購入特典"
    },
    {
      "type": "p",
      "text": "グランドオープン当日の12月15日には、来館者全員にオリジナルロゴ入りタオルがプレゼントされます。中学生以上には次回使える無料入浴券（有効期限は2026年12月31日）も渡され、中学生未満にはCOCOFUROオリジナルソフトクリームが用意されます。さらに12月15日から20日までは、カード式入浴回数券（10回分・8,000円）1枚の購入につき、無料入浴券1枚がプレゼントされる購入特典も実施されます。回数券と特典の無料入浴券の有効期限は、発行日から6か月間です。ポイントカードも用意され、入浴1回につきスタンプ1個、20個で無料入浴券1枚と交換できます（有効期限は20個目の押印日から6か月間）。"
    },
    {
      "type": "h2",
      "text": "お風呂とサウナのおさらい。源泉47.4℃と2つのサウナ"
    },
    {
      "type": "p",
      "text": "施設の中身は11月の発表から変わりません。源泉「箕郷元湯」は47.4℃のナトリウム-塩化物・炭酸水素塩温泉で、生源泉かけ流しの風呂や源泉炭酸泉、天然地下水の深水風呂などが並びます。サウナは、浅間山の天然溶岩を使う「溶岩サウナ」と、音楽に連動してロウリュが始まる「ミュージックロウリュサウナ」の2種類です。ミュージックロウリュは毎時00分と30分、サイレントロウリュは毎時15分と45分に実施されます。なお、中学生未満はサウナを利用できないため、家族で行く場合はお風呂中心の計画になります。休憩処には約5,000冊の漫画がそろいます。"
    },
    {
      "type": "h2",
      "text": "料金とアクセス"
    },
    {
      "type": "table",
      "caption": "COCOFURO plus みさと温泉の基本情報（運営会社発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "所在地",
          "群馬県高崎市箕郷町上芝853-1"
        ],
        [
          "営業時間",
          "8:00〜24:00（最終入館23:30）"
        ],
        [
          "通常料金",
          "大人 平日880円／土日祝980円、小人 平日350円／土日祝450円、幼児無料（税込）"
        ],
        [
          "駐車場",
          "約300台（予定）"
        ],
        [
          "アクセス",
          "JR高崎駅西口から群馬バスで約30分／関越自動車道 前橋ICから車で約19分"
        ]
      ]
    },
    {
      "type": "list",
      "items": [
        "プレオープンの14日は18:00閉館の短縮営業。最終入館は17:00",
        "12月15日の中学生以上向け無料入浴券の有効期限は2026年12月31日と短い。年内に使う計画を",
        "中学生未満はサウナを利用できない。家族連れはお風呂と漫画コーナー中心の滞在計画を立てる"
      ]
    },
    {
      "type": "p",
      "text": "COCOFUROは楽久屋が展開する温浴ブランドで、「町から銭湯の灯を消さない」という想いのもと、地域で親しまれてきた温浴施設を受け継ぐ形で各地に広がっています。みさと温泉は、その銭湯の気軽さに天然温泉を主役とする新しいかたち「plus」を掲げる施設です。開業したら、サ印帳にも押印して記録を残してください。"
    }
  ],
  "caution": "プレオープンの料金と時間は通常営業と異なります。12月14日は短縮営業で最終入館17:00です。詳細は公式ホームページ・公式SNSで確認してください。",
  "action": "まず12月13日・14日のプレオープンで大人500円で試し、気に入れば15日〜20日の特典期間に回数券を買うのが、最もお得な入り方です。",
  "sources": [
    {
      "label": "株式会社楽久屋「群馬・高崎『COCOFURO plus みさと温泉』12月15日グランドオープン 12月13日・14日はプレオープンを実施」（@Press、2026年12月8日）",
      "url": "https://www.atpress.ne.jp/news/655744"
    },
    {
      "label": "COCOFURO plus みさと温泉 公式サイト",
      "url": "https://misato.cocofuro.com/"
    }
  ],
  "sourcesCheckedAt": "2026-12-09",
  "heroAlt": "COCOFURO plus みさと温泉の開業日決定を伝えるタイトルカード"
}
,
{
  "slug": "spa-laqua-wonjungyo-christmas-2026",
  "searchTitle": "スパ ラクーアのWonjungyoクリスマスコラボ｜2026年12月1日〜27日、館内3か所のスタンプラリー",
  "status": "published",
  "category": "event",
  "title": "サウナの後の「ご褒美」が主役！ スパ ラクーア×Wonjungyoのクリスマスコラボは12月27日まで、館内3か所のスタンプラリーも",
  "lead": "東京ドーム天然温泉 Spa LaQua（スパ ラクーア）で、コスメブランド「Wonjungyo」とのクリスマスコラボイベントが2026年12月1日から27日まで開催されています。無料の肌診断や館内3か所を巡るスタンプラリー、大晦日のカウントダウンまで、東京ドームの発表で整理します。",
  "publishedAt": "2026-12-09",
  "updatedAt": "2026-12-09",
  "prefecture": "東京都",
  "facilityIds": [
    "si-tokyo-1757"
  ],
  "points": [
    "開催期間は2026年12月1日から12月27日まで。会場は文京区春日1-1-1、ラクーアビル5〜9Fのスパ ラクーア",
    "5FのPOPUPエリアでは専用iPadの肌診断・ヘア診断が無料で体験できる。体験可能時間は11:00〜19:00",
    "館内3か所を巡るスタンプラリーは、台紙と景色を一緒に撮った写真を指定ハッシュタグ付きでSNSに投稿すると、抽選でWonjungyo商品セットが当たる",
    "大晦日は年越しカウントダウンを12月31日23:45〜翌0:15に5Fラクーアダイニングで開催。乾杯用スパークリングワインの配布は23:30から",
    "営業時間は11:00〜翌9:00。入館料は18歳以上3,500円から、ナイト料金（19:00〜）は2,500円から"
  ],
  "body": [
    {
      "type": "p",
      "text": "東京ドーム天然温泉 スパ ラクーア（東京都文京区春日1-1-1、ラクーアビル5〜9F）は、人気メイクアップ＆ヘアケアブランド「Wonjungyo（ウォンジョンヨ）」とのコラボレーションイベント『Wonjungyo×Spa LaQua〜きらめくクリスマスに。素肌から髪まで輝く、多幸感ビューティースパ〜』を、2026年12月1日から12月27日まで開催しています。テーマは「今年1年頑張った自分への最高のご褒美」。温泉やサウナで心身を解きほぐした後のお手入れまでを、1つの体験として設計した期間限定イベントです。"
    },
    {
      "type": "h2",
      "text": "5FのPOPUPでは無料診断とカプセルくじ、体験は11:00〜19:00"
    },
    {
      "type": "factbox",
      "title": "コラボイベントの主な内容（東京ドーム発表）",
      "rows": [
        {
          "label": "期間",
          "value": "2026年12月1日〜12月27日"
        },
        {
          "label": "POPUP",
          "value": "5Fラクーアリビング。専用iPadで「トーンアップベース診断」「Wonjungyo Hair診断」が無料"
        },
        {
          "label": "体験時間",
          "value": "診断・カプセルくじは11:00〜19:00"
        },
        {
          "label": "特典",
          "value": "診断体験のうえ公式InstagramまたはXをフォローすると、ノベルティやサンプルが当たるカプセルくじに参加できる"
        }
      ]
    },
    {
      "type": "p",
      "text": "5Fラクーアリビングに登場した特設POPUPエリアでは、専用iPadで肌と髪の診断を無料で試せます。診断を体験し、Wonjungyo公式InstagramまたはXをフォローすると、ノベルティやサンプルが当たるカプセルくじに参加できます。男女浴室やパウダーコーナーでは、Wonjungyoのシャンプーやヘアエッセンスなどのアイテムを実際に試せるコーナーも展開され、女性コスメティックバーではWonjungyoのメイクアイテムに加え、＆beやSoruleなど複数のブランドの商品が試せます。サウナと温泉で汗を流した直後の肌と髪で試せることが、このコラボの実用的な価値です。"
    },
    {
      "type": "h2",
      "text": "館内3か所のスタンプラリー、投稿で商品セットの抽選"
    },
    {
      "type": "p",
      "text": "期間中は、スパ ラクーア館内の3カ所を巡るスタンプラリーも開催されています。スタンプをすべて集め、スタンプラリー台紙とスパ ラクーアの景色が一緒に写った写真を、指定ハッシュタグ「#ウォンジョンヨスパラクーアコラボ」をつけてInstagramまたはXに投稿すると、抽選でWonjungyo商品セットが当たります。館内にはWonjungyoコスメのオーナメントをあしらったクリスマスツリーやフォトスポットも登場しています。ただし浴室・ロッカー内での撮影は禁止です。写真は撮影が認められた場所でのみ撮ってください。エステ＆リラクゼーションでは冬季限定メニュー「プレミアムご褒美ケア」が提供され、対象メニューを期間内に体験した先着1,500名にはシャンプー・トリートメントのサンプルパウチセットがプレゼントされます。"
    },
    {
      "type": "h2",
      "text": "大晦日はカウントダウンも。23:45から5Fダイニングで"
    },
    {
      "type": "p",
      "text": "イベント期間の後には、大晦日の年越しカウントダウンも控えています。2026年12月31日23:45から翌0:15まで、5Fのラクーアダイニングで、モニター映像に合わせたカウントダウンとスパークリングワインでの乾杯が行われます。乾杯用の配布は23:30からで、20歳未満へのアルコール提供はなく、ノンアルコール飲料も用意されます。館内の「THE BAR」は深夜特別営業となり、よ志のやダイニングでは12月29日から31日まで「年越しそば」、2027年1月1日から7日まで「新春うどん」などの年末年始限定メニューも提供されます。スパ ラクーアの営業時間は11:00から翌9:00までと長いため、年越しを温泉とサウナで迎える計画が立てられます。"
    },
    {
      "type": "h2",
      "text": "料金と行く前の確認"
    },
    {
      "type": "table",
      "caption": "スパ ラクーアの基本情報（東京ドーム発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "所在地",
          "東京都文京区春日1-1-1 ラクーアビル5〜9F"
        ],
        [
          "営業時間",
          "11:00〜翌9:00"
        ],
        [
          "入館料",
          "18歳以上 3,500円〜／6〜17歳 2,300円〜（来館日により異なる）"
        ],
        [
          "ナイト料金",
          "19:00〜入館で2,500円〜"
        ],
        [
          "その他",
          "深夜割増料（深夜1:00〜6:00在館）2,500円／ヒーリング バーデ 1,100円（18歳未満利用不可）"
        ]
      ]
    },
    {
      "type": "list",
      "items": [
        "コラボイベントは12月27日まで。POPUPの診断とカプセルくじは19:00で終わるため、夜だけの訪問では体験できない",
        "スタンプラリーの写真撮影は浴室・ロッカー内は禁止。撮影可能な場所で撮る",
        "入館料は来館日で変わる。カウントダウン当日の料金と混雑は公式サイトで確かめる"
      ]
    },
    {
      "type": "p",
      "text": "スパ ラクーアは東京ドームシティの中核施設で、天然温泉とサウナ、岩盤浴にあたるヒーリング バーデを備える都心の大型スパです。今回のコラボは、入浴そのものではなく「湯上がりのお手入れ」に光を当てた企画で、サウナの後の時間を楽しみに変える試みとして注目できます。後楽園・水道橋方面へ行ったら、サ印帳にも押印して記録を残してください。"
    }
  ],
  "caution": "会期・内容は変更になる場合があります。浴室・ロッカー内での撮影は禁止です。最新の状況は公式ホームページで確認してください。",
  "action": "診断とカプセルくじは19:00までなので、昼過ぎに入館して温泉・サウナ→診断→スタンプラリーの順で回るのが、全部を体験できる入り方です。",
  "sources": [
    {
      "label": "株式会社東京ドーム「東京ドーム天然温泉 Spa LaQua 人気コスメブランド『Wonjungyo』とのクリスマスコラボイベント開催」（PR TIMES、2026年11月12日）",
      "url": "https://prtimes.jp/main/html/rd/p/000000523.000077656.html"
    },
    {
      "label": "スパ ラクーア コラボイベント公式ページ",
      "url": "https://www.tokyo-dome.co.jp/spa/event/wonjungyo"
    }
  ],
  "sourcesCheckedAt": "2026-12-09",
  "heroAlt": "スパ ラクーアのクリスマスコラボイベントを伝えるタイトルカード"
},
{
  "slug": "buko-onsen-wine-toji-week-2026",
  "searchTitle": "秩父湯元 武甲温泉のワイン湯治ウィーク（秩父ワインとコラボ）｜2026年12月11日〜22日、ドリンク各500円",
  "status": "published",
  "category": "event",
  "title": "ワインの香りでロウリュ！ 秩父湯元 武甲温泉「ワイン湯治ウィーク」は12月22日まで、限定ドリンクは各500円",
  "lead": "埼玉県横瀬町の秩父湯元 武甲温泉で、老舗ワイナリー・秩父ワインとのコラボイベント「ワイン湯治ウィーク」が2026年12月11日から22日まで開催されます。ワインのオリを使ったロウリュ、赤ワイン風呂、各500円（税込）の限定カクテルまで、運営する温泉道場（ONDOホールディングス）の発表で整理します。",
  "publishedAt": "2026-12-10",
  "updatedAt": "2026-12-10",
  "prefecture": "埼玉県",
  "facilityIds": [
    "si-1435"
  ],
  "points": [
    "開催期間は2026年12月11日から12月22日まで。会場は埼玉県秩父郡横瀬町横瀬4628-3の秩父湯元 武甲温泉",
    "「源作ワインの余韻ロウリュ」は男性サウナ室で実施。ワインのオリを使ったキューゲル（氷の塊）の投入時間は20:00",
    "「赤ワイン風呂」は男女内湯で実施。ワインの香りの入浴剤を浴槽に投入するもので、浴槽内でワインは飲めない",
    "秩父ワインを使った限定ドリンクは各500円（税込）。スプリッツァー、レッドスプリッツァー、キティ、オペレーターの4種がメニュー例",
    "営業時間は10:00〜21:00。西武鉄道・横瀬駅から徒歩約10分で、宿泊施設とキャンプ場も併設する"
  ],
  "body": [
    {
      "type": "p",
      "text": "秩父湯元 武甲温泉（埼玉県秩父郡横瀬町横瀬4628-3）は、秩父の老舗ワイナリー・秩父ワインとコラボしたイベント「ワイン湯治ウィーク」を、2026年12月11日から12月22日まで開催します。運営は株式会社温泉道場（ONDOホールディングス傘下）です。期間中はお風呂とサウナの限定イベントに加え、秩父ワインを使ったドリンクの販売も行われます。武甲山の麓、横瀬川沿いの温浴施設が、ワインの香りに包まれる12日間です。"
    },
    {
      "type": "h2",
      "text": "ワインのオリのキューゲルでロウリュ、投入は20:00"
    },
    {
      "type": "factbox",
      "title": "ワイン湯治ウィークの主な内容（ONDOホールディングス発表）",
      "rows": [
        {
          "label": "期間",
          "value": "2026年12月11日〜12月22日"
        },
        {
          "label": "ロウリュ",
          "value": "男性サウナ室。ワインのオリを使ったキューゲルをサウナストーンへ投入、投入時間は20:00"
        },
        {
          "label": "赤ワイン風呂",
          "value": "男女内湯。ワインの香りの入浴剤を投入"
        },
        {
          "label": "限定ドリンク",
          "value": "各500円（税込）。スプリッツァー／レッドスプリッツァー／キティ／オペレーターなど"
        }
      ]
    },
    {
      "type": "p",
      "text": "目玉の「源作ワインの余韻ロウリュ」は、秩父ワインのオリ（ワイン造りの過程で生まれる沈殿物）を使ったキューゲルをサウナストーンの上に投入する企画です。キューゲルは氷の塊のことで、ストーンの上でゆっくり溶けながら蒸気を上げるため、サウナ室にワインの香りがじんわりと広がります。実施場所は男性サウナ室で、キューゲルの投入時間は20:00と案内されています。夜の時間帯に合わせた一回性の演出なので、狙うなら夕方までに入館しておくのが確実です。"
    },
    {
      "type": "h2",
      "text": "赤ワイン風呂は男女内湯、ドリンクは各500円"
    },
    {
      "type": "p",
      "text": "お風呂側では「赤ワイン風呂」が男女内湯に登場します。ワインの香りの入浴剤を浴槽に投入するもので、発表では「浴槽内でワインはお飲みいただけません」と明記されています。写真はイメージとの注記もあるため、色や香りの強さは当日の湯で確かめるのがよいでしょう。飲み物としてのワインは、湯上がりのドリンクで楽しめます。秩父ワインを使ったカクテルなどは各500円（税込）で、メニュー例は白ワインとスパークリングウォーターのスプリッツァー、赤ワインとスパークリングウォーターのレッドスプリッツァー、赤ワインとジンジャーエールのキティ、白ワインとジンジャーエールのオペレーターの4種です。普段ワインを飲まない人でも飲みやすい構成と案内されています。"
    },
    {
      "type": "h2",
      "text": "相手は1940年創業の秩父ワイン、受賞歴も"
    },
    {
      "type": "p",
      "text": "コラボ相手の有限会社秩父ワインは1940年創業で、埼玉県秩父郡小鹿野町、両神山の麓にあります。創業者・浅見源作のワイン造りを受け継ぎ、現在は5代目のもと、長年親しまれてきた「源作印」と、自社畑の葡萄を中心とした少量生産ブランド「DOMAINE CHICHIBU（ドメーヌ秩父）」を展開しています。2025年と2026年の日本ワイナリーアワードでは2年連続で四つ星の評価を獲得した実績も発表で紹介されています。ロウリュのキューゲルに使われる「源作ワイン」の名は、この源作印に由来します。地元の名産と地元の湯が組む、地域密着型のコラボです。"
    },
    {
      "type": "h2",
      "text": "営業時間とアクセス、行く前の確認"
    },
    {
      "type": "table",
      "caption": "秩父湯元 武甲温泉の基本情報（ONDOホールディングス発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "所在地",
          "埼玉県秩父郡横瀬町横瀬4628-3"
        ],
        [
          "営業時間",
          "10:00〜21:00"
        ],
        [
          "アクセス",
          "西武鉄道・横瀬駅より徒歩約10分"
        ],
        [
          "併設",
          "宿泊施設、キャンプ場"
        ],
        [
          "イベント期間",
          "2026年12月11日〜12月22日（ワイン湯治ウィーク）"
        ]
      ]
    },
    {
      "type": "list",
      "items": [
        "ロウリュのキューゲル投入は20:00の1回。営業は21:00までなので、サウナは早めの時間から回しておく",
        "赤ワイン風呂は入浴剤の投入。浴槽のワインは飲めない。飲みたい人は湯上がりの限定ドリンク（各500円）で",
        "限定ドリンクはアルコールを含む。車の運転がある人は注文しない"
      ]
    },
    {
      "type": "p",
      "text": "武甲温泉は、露天風呂やジェットバス、サウナを備え、秩父・長瀞観光の拠点にもなる施設です。今回の企画は、サウナの香りの演出に地元ワイナリーの副産物を使う点が新しく、湯治という言葉どおり「地域の恵みで温まる」構成になっています。横瀬方面へ行ったら、サ印帳にも押印して記録を残してください。"
    }
  ],
  "caution": "会期・内容は変更になる場合があります。ロウリュの実施場所は男性サウナ室です。限定ドリンクはアルコールを含みます。最新の状況は公式ホームページで確認してください。",
  "action": "ロウリュは20:00の投入が目当てになるため、夕方までに入館し、内湯の赤ワイン風呂→サウナ→20:00のロウリュ→湯上がりに限定ドリンクの順で回るのが、全部を体験できる入り方です。",
  "sources": [
    {
      "label": "株式会社ONDOホールディングス「秩父湯元 武甲温泉と秩父ワインのコラボイベント『ワイン湯治ウィーク』を開催」（PR TIMES、2026年12月8日）",
      "url": "https://prtimes.jp/main/html/rd/p/000001560.000034897.html"
    },
    {
      "label": "秩父湯元 武甲温泉 公式サイト",
      "url": "http://www.buko-onsen.co.jp/"
    }
  ],
  "sourcesCheckedAt": "2026-12-10",
  "heroAlt": "秩父湯元 武甲温泉のワイン湯治ウィークを伝えるタイトルカード"
},
{
  "slug": "gokurakuyu-yuzu-toji-2026",
  "searchTitle": "極楽湯・RAKU SPAの冬至ゆず湯｜2026年12月22日、全国39店舗、ゆず持参で入館無料券",
  "status": "published",
  "category": "event",
  "title": "冬至のゆず湯は全国39店舗！ 極楽湯・RAKU SPA「ゆずを譲ってください」は12月20日まで、ゆず持参で入館無料券",
  "lead": "極楽湯・RAKU SPAグループ39店舗で、冬至の2026年12月22日に「ゆず湯」が開催されます。地元のゆずを募る「ゆずを譲ってくださいキャンペーン」は12月11日から20日まで30店舗で実施され、ゆずを持参すると入館無料券がプレゼントされます。株式会社極楽湯ホールディングスの発表で整理します。",
  "publishedAt": "2026-12-10",
  "updatedAt": "2026-12-10",
  "prefecture": "全国",
  "facilityIds": [
    "si-5454",
    "si-kanagawa-2147",
    "manual-aichi-raku-spa-garden-nagoya"
  ],
  "points": [
    "ゆず湯の開催は2026年12月22日（冬至）限定。極楽湯・RAKU SPAグループ39店舗で実施する",
    "「ゆずを譲ってくださいキャンペーン」の募集期間は2026年12月11日から20日まで、対象は30店舗。ゆずを持参すると入館無料券をプレゼント",
    "ゆず湯では本物のゆずを浴槽に投入する。家庭の風呂とは違う広い浴槽での開催が売りと案内されている",
    "ゆず湯の内訳は東北8店舗・関東16店舗・東海5店舗・甲信越・北陸5店舗・近畿4店舗・九州1店舗の計39店舗",
    "募集期間や参加条件は店舗で異なる場合がある。対象店舗と条件は各店の案内で確認が必要"
  ],
  "body": [
    {
      "type": "p",
      "text": "株式会社極楽湯（極楽湯ホールディングスの子会社）は、2026年12月22日（火）の冬至に、極楽湯・RAKU SPAグループ39店舗で店舗イベント「ゆず湯」を開催します。あわせて、冬至に先立つ2026年12月11日から20日まで、地元の人から余っているゆずを譲り受ける「極楽湯×SDGs ゆずを譲ってくださいキャンペーン」を30店舗で実施します。集まったゆずは各店のゆず湯に使われ、ゆずを持参した人には入館無料券がプレゼントされます。冬の風物詩を、地域の余りもの活用と結びつけた企画です。"
    },
    {
      "type": "h2",
      "text": "冬至12月22日、本物のゆずを39店舗の浴槽へ"
    },
    {
      "type": "factbox",
      "title": "ゆず湯イベントの概要（極楽湯ホールディングス発表）",
      "rows": [
        {
          "label": "開催日",
          "value": "2026年12月22日（火）冬至限定"
        },
        {
          "label": "開催店舗",
          "value": "極楽湯・RAKU SPAグループ39店舗"
        },
        {
          "label": "内容",
          "value": "本物のゆずを浴槽に投入する「ゆず湯」"
        },
        {
          "label": "地域内訳",
          "value": "東北8・関東16・東海5・甲信越・北陸5・近畿4・九州1"
        }
      ]
    },
    {
      "type": "p",
      "text": "ゆず湯は、冬至の日に入ると一年間風邪をひかないともいわれる日本の風習で、「冬至＝湯治」「ゆず＝融通が利くように」と願いを込めてお風呂にゆずを浮かべるものです。極楽湯・RAKU SPAグループでは毎年好評の企画として続いており、2026年も本物のゆずを投入して開催すると発表されています。発表では、ゆずの香りがお湯に入れることでさらに立つことや、家庭のお風呂とは違った広いお風呂で楽しめる点が案内されています。対象は東北の極楽湯 青森店・八戸店・古川店・富谷店・多賀城店・名取店・鷹山の湯・福島郡山店から、九州の極楽湯 宮崎店まで、全国に広がります。"
    },
    {
      "type": "h2",
      "text": "ゆずを持参すると入館無料券、募集は12月20日まで30店舗"
    },
    {
      "type": "p",
      "text": "「ゆずを譲ってくださいキャンペーン」は、地元の人から余っているゆずを譲り受け、そのゆずでゆず湯を開くSDGs連動の取り組みです。募集期間は2026年12月11日から20日までで、対象は30店舗です。対象店にゆずを持参すると入館無料券がプレゼントされます。庭先で採れすぎたゆずの行き場に困っている人と、大量のゆずを必要とする温浴施設の需要がつながる仕組みです。ただし発表には「募集期間が異なる店舗がございます」「ご参加条件、プレゼント内容は各店舗にご確認ください」との注記があり、持参する個数の目安や受付方法は店ごとに確認が必要です。対象30店舗にはRAKU SPA 1010 神田、RAKU SPA 鶴見、RAKU SPA GARDEN 名古屋なども含まれます。"
    },
    {
      "type": "h2",
      "text": "対象店舗の探し方と、サウナと合わせる楽しみ方"
    },
    {
      "type": "table",
      "caption": "ゆず湯・キャンペーンの実施規模（極楽湯ホールディングス発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "ゆず湯",
          "2026年12月22日（冬至）限定・39店舗"
        ],
        [
          "ゆず募集",
          "2026年12月11日〜20日・30店舗"
        ],
        [
          "特典",
          "ゆず持参で入館無料券をプレゼント"
        ],
        [
          "確認先",
          "イベントHP・各店HP（店舗で条件が異なる場合あり）"
        ]
      ]
    },
    {
      "type": "list",
      "items": [
        "ゆず湯は12月22日の1日だけ。行ける店舗が対象39店舗に入っているかを先に確かめる",
        "ゆずを持参する場合は12月20日までの募集期間内に対象30店舗へ。条件は店舗で異なるため各店HPで確認する",
        "冬至当日は混雑しやすい。サウナとゆず湯の両方を楽しむなら、早めの時間の入館が無難"
      ]
    },
    {
      "type": "h2",
      "text": "サウナと合わせる冬至の回り方"
    },
    {
      "type": "p",
      "text": "冬至は1年で最も昼が短い日とされ、各地の温浴施設が同じ日にゆず湯を開く季節の行事になっています。対象39店舗は全国に散らばるため、帰省や旅行の行き先で対象店が見つかることもあります。ゆず湯の浴槽は香りを楽しむ場所として入り、熱さはサウナと水風呂で調整すると、香りと温かさの両方を無理なく楽しめます。当日は混雑も予想されるので、時間に余裕を持って訪れるのがおすすめです。対象店の詳細はイベントHPや各店HPで確認できます。"
    },
    {
      "type": "p",
      "text": "極楽湯・RAKU SPAグループの多くの店舗はサウナと水風呂を備えており、冬至の日は「サウナで温まる→ゆず湯で香りを楽しむ」という回り方ができます。ゆず湯は全国各地の施設が同じ日に開く季節の行事でもあるため、近所の対象店を探すこと自体が冬の楽しみになります。行った店舗はサ印帳にも押印して、冬至の記録として残してください。"
    }
  ],
  "caution": "記載の内容は予告なく変更になる場合があります。募集期間・参加条件・プレゼント内容は店舗で異なる場合があるため、各店舗の案内で確認してください。",
  "action": "ゆずがある人は12月20日までに対象店へ持参して入館無料券を受け取り、冬至の12月22日にその券でゆず湯とサウナを楽しむのが、この企画を最も活かせる使い方です。",
  "sources": [
    {
      "label": "株式会社極楽湯ホールディングス「全国の極楽湯で12月22日(火)冬至に『ゆず湯』や入浴無料券がもらえる“ゆずを譲って”キャンペーンを開催」（PR TIMES、2026年12月9日）",
      "url": "https://prtimes.jp/main/html/rd/p/000000286.000108434.html"
    },
    {
      "label": "極楽湯 公式サイト",
      "url": "https://www.gokurakuyu.ne.jp/"
    }
  ],
  "sourcesCheckedAt": "2026-12-10",
  "heroAlt": "極楽湯・RAKU SPAグループの冬至ゆず湯を伝えるタイトルカード"
},
{
  "slug": "suisyun-higashikori-renewal-2026",
  "searchTitle": "東香里湯元水春のリニューアル｜2026年12月23日、薪サウナ「ゆらぎ」登場、平日1,050円",
  "status": "published",
  "category": "renewal",
  "title": "東香里湯元水春が12月23日にリニューアル、薪サウナ「ゆらぎ」が登場――大人の入浴は平日1,050円に",
  "lead": "大阪府寝屋川市の東香里湯元水春は、2026年12月23日にリニューアルオープンしました。男性露天エリアの拡張と薪サウナ「ゆらぎ」の新登場、女湯の美泡風呂（計5つ）、岩盤処の「おこもり2段ベッド」などが加わり、大人の入浴料金は同日から平日1,050円・土日祝1,150円（改定前は1,000円・1,100円）です。年末年始の12月30日〜1月3日は朝6時オープンで、土日祝料金になります。施設の公式発表で整理します。",
  "publishedAt": "2026-12-10",
  "updatedAt": "2026-12-28",
  "prefecture": "大阪府",
  "facilityIds": [
    "si-2937"
  ],
  "points": [
    "リニューアルオープンは2026年12月23日。男性露天エリアを拡張し、新サウナとして薪サウナ「ゆらぎ」が登場。女湯は壺湯がすべて美泡風呂になり、美泡風呂は計5つ（施設公式ブログ）",
    "記念アウフグースは12月23日から27日までの5日間、岩盤処「熱響発汗房」で各日12:00／15:20／18:20。整理券は開催15分前に配布",
    "ゲストは日替わり。12月23日JOY、24日Shiny、25日熱波師バジル、26日HAYATE、27日D＆白鷺＆月次朗",
    "入浴料金は12月23日から、大人（中学生以上）が平日1,050円・土日祝1,150円。12月30日〜1月3日は朝6時オープンで土日祝料金。営業は平日9:00〜深夜1:00、土日祝6:00〜深夜1:00（最終受付24:00）",
    "京阪・香里園駅から無料送迎バスを運行。リニューアル当日の12月23日には柚子風呂も予定されている"
  ],
  "body": [
    {
      "type": "p",
      "text": "東香里湯元水春（大阪府寝屋川市寝屋北町2-1）は、2026年12月23日にリニューアルオープンしました。施設の公式発表と公式ブログによると、岩盤処、男性露天、女性露天、フロア、レストラン「水春亭」、癒し処「ゆめみ」が改装され、男性露天エリアの拡張にあわせて薪サウナ「ゆらぎ」が新登場しました。女湯では壺湯がすべて美泡風呂になり、美泡風呂は計5つです。オープン当日からの5日間は、岩盤処で記念アウフグースが案内されていました。寝屋川・枚方エリアの大型スーパー銭湯が、年末の書き入れ時に合わせて生まれ変わりました。"
    },
    {
      "type": "h2",
      "text": "男湯露天に新サウナエリア、女湯は美泡風呂とナノクラ増設"
    },
    {
      "type": "factbox",
      "title": "リニューアルの主な内容（東香里湯元水春 公式発表）",
      "rows": [
        {
          "label": "オープン日",
          "value": "2026年12月23日"
        },
        {
          "label": "男湯",
          "value": "露天エリアを拡張し、薪サウナ「ゆらぎ」が登場。「ととのいエリア」は「天空テラス」"
        },
        {
          "label": "女湯",
          "value": "壺湯がすべて美泡風呂になり、美泡風呂は計5つ。寝湯にミストを加えた「雲海寝湯」が新登場"
        },
        {
          "label": "その他",
          "value": "岩盤処に「おこもり2段ベッド」「コワーキングスペース」「女性専用リクライナー」が新登場。コミックも増量。レストランなど館内も改装"
        }
      ]
    },
    {
      "type": "p",
      "text": "今回の改装の中心は浴室側です。男湯は露天エリアを拡張し、そこに新たなサウナエリアを設ける構成で、露天の外気浴とサウナの動線がどう変わるかが注目点です。女湯では壺湯がすべて美泡風呂になって計5つとなり、寝湯にミストを加えた「雲海寝湯」も加わりました。岩盤処エリアもリニューアル対象で、後述の記念アウフグースはその岩盤処「熱響発汗房」で行われます。サウナ、お風呂、岩盤浴の3要素を同時に更新する、全館規模の改装です。公式ブログによると、新サウナは薪サウナ「ゆらぎ」で、整いの場は「天空テラス」と名付けられています。男湯露天には冷水風呂が2種あります。薪サウナの温度や定員は、公式ブログの本文には書かれていません。"
    },
    {
      "type": "h2",
      "text": "記念アウフグースは5日間、各日12:00／15:20／18:20"
    },
    {
      "type": "p",
      "text": "リニューアル記念のアウフグースは、2026年12月23日から27日までの5日間、岩盤処「熱響発汗房」で開催されます。時間は各日12:00、15:20、18:20の3回です。ゲストは日替わりで、12月23日はJOYさん、24日はShinyさん、25日は熱波師バジルさん、26日はHAYATEさん、27日はD＆白鷺＆月次朗さんと発表されています。岩盤処でのアウフグースは開催15分前に整理券が配布され、定員になり次第受付終了となります。狙う回がある人は、整理券の配布時間に合わせて岩盤処へ向かう段取りが必要です。なお施設の公式ブログでは、リニューアル当日12月23日の柚子風呂や、12月23日から25日のクリスマスイベントも案内されています。"
    },
    {
      "type": "h2",
      "text": "営業時間・料金とアクセス、行く前の確認"
    },
    {
      "type": "table",
      "caption": "東香里湯元水春の基本情報（施設公式サイト）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "所在地",
          "大阪府寝屋川市寝屋北町2-1"
        ],
        [
          "営業時間",
          "平日9:00〜深夜1:00／土日祝6:00〜深夜1:00（最終受付 深夜12:00）"
        ],
        [
          "アクセス",
          "京阪・香里園駅から無料送迎バス運行"
        ],
        [
          "入浴料金（2026年12月23日から）",
          "大人（中学生以上）平日1,050円／土日祝1,150円、小人（5歳〜小学生）520円／570円、幼児（3・4歳）260円／270円。岩盤浴は大人＋950円（平日）／＋1,050円（土日祝）"
        ],
        [
          "年末年始（12月30日〜1月3日）",
          "朝6時オープン、土日祝料金（公式イベント案内）"
        ],
        [
          "電話",
          "072-825-4126"
        ],
        [
          "リニューアル",
          "2026年12月23日オープン済み"
        ]
      ]
    },
    {
      "type": "list",
      "items": [
        "アウフグースの整理券は開催15分前の配布。定員で締め切られるため、12:00の回は午前中に入館しておく",
        "薪サウナ「ゆらぎ」の温度・定員は公式ブログに記載なし。初回は施設の館内案内で確かめる",
        "オープン直後の12月23日〜27日は混雑が予想される。土日祝は朝6:00から開くため、朝の時間帯も選択肢になる"
      ]
    },
    {
      "type": "h2",
      "text": "当日の12月23日は柚子風呂とクリスマスイベントも"
    },
    {
      "type": "p",
      "text": "施設の公式ブログの新着案内では、リニューアルオープン当日の12月23日に「柚子風呂」が予定されているほか、12月23日から25日にはクリスマスイベントも案内されています。冬至（12月22日）の翌日にあたるオープン日は、改装で新しくなった浴室と季節の湯を同時に楽しめる日取りです。さらに年明けには「新春 日本酒白鹿の湯」（1月1日〜3日）や水春お年玉イベント（1月1日〜5日）も公式ブログで予告されており、リニューアルを起点に年末年始の企画が続く構成になっています。初訪問の人は、まず新しいサウナエリアと露天の動線を確かめ、岩盤処のアウフグースと合わせて1日の流れを組むと、改装点の全体像をつかめます。"
    },
    {
      "type": "p",
      "text": "東香里湯元水春は、水春グループの中でもサウナと岩盤浴に力を入れる店舗として知られます。今回のリニューアルで男湯露天のサウナエリアがどう進化したかは、関西のサウナ好きにとって年末の大きな話題です。オープン後に訪れたら、サ印帳にも押印して新しい姿を記録してください。"
    }
  ],
  "caution": "イベントや営業時間は急遽変更になる場合があります。公式の料金ページには閉店時刻が「25時」とも「深夜1時」とも書かれているため、遅い時間に行く人は館内の案内で確かめてください。薪サウナの温度・定員は公式ブログに記載がありません。",
  "action": "年末年始に行くなら、12月30日〜1月3日は朝6時オープンで土日祝料金（大人1,150円）になる点を押さえ、朝風呂と薪サウナ「ゆらぎ」を組み合わせて回る計画が向きます。",
  "sources": [
    {
      "label": "東香里湯元水春 公式ブログ「12月23日(水) 東香里湯元水春 リニューアルOPEN！」（2026年11月19日公開）",
      "url": "https://suisyun.jp/neyagawa/uncategorized/261223renewal/"
    },
    {
      "label": "東香里湯元水春 公式イベント案内「《12月開催》アウフグース」（2026年12月2日公開）",
      "url": "https://suisyun.jp/neyagawa/events/2612aufguss/"
    },
    {
      "label": "東香里湯元水春 公式「12月23日(水) 料金改定のお知らせ」（2026年11月12日公開）",
      "url": "https://suisyun.jp/neyagawa/news/261223ryokinkaitei/"
    },
    {
      "label": "東香里湯元水春 公式イベント案内「《年末年始 朝風呂》朝6時オープン！」（2026年12月24日公開）",
      "url": "https://suisyun.jp/neyagawa/events/2612nenmatsu-asaburo/"
    },
    {
      "label": "東香里湯元水春 公式「ご利用料金・営業のご案内」",
      "url": "https://suisyun.jp/neyagawa/fee/"
    }
  ],
  "sourcesCheckedAt": "2026-12-28",
  "heroAlt": "東香里湯元水春のリニューアルオープンを伝えるタイトルカード"
},
{
  "slug": "yunessun-shishi-yuzu-toji-2026",
  "searchTitle": "箱根小涌園ユネッサンの獅子ゆず風呂｜冬至の2026年12月22日限定、獅子ゆず100個",
  "status": "published",
  "category": "event",
  "title": "約300㎡の浴槽に獅子ゆず100個！ 箱根小涌園ユネッサン、冬至12月22日限定で獅子ゆず風呂＆森の湯ゆず湯を同時開催",
  "lead": "箱根小涌園ユネッサンで、冬至の2026年12月22日限定で「獅子ゆず風呂」と「ゆず湯」が同時開催されます。約300㎡の浴槽に、最大外周60cm・重さ1kgの獅子ゆずを100個浮かべる水着エリアの企画と、本格日帰り温泉「元湯 森の湯」の露天風呂に花ゆずを浮かべる企画の2本立てです。藤田観光の発表で整理します。",
  "publishedAt": "2026-12-11",
  "updatedAt": "2026-12-11",
  "prefecture": "神奈川県",
  "facilityIds": [
    "manual-kanagawa-yunessun"
  ],
  "points": [
    "開催は2026年12月22日（冬至）限定。ユネッサンの「獅子ゆず風呂」と元湯 森の湯の「ゆず湯」を同日に開催する",
    "獅子ゆず風呂は屋内エリア「神々のエーゲ海」で開催。約300㎡の浴槽に獅子ゆず100個を浮かべる",
    "獅子ゆずは最大外周60cm・重さ1kg、神奈川県山北町産の「やまきたブランド認定品」。出荷農家は現在10軒ほどで、JAかながわ西湘の協力で開催する",
    "ユネッサンの営業時間は10:00〜18:00（最終入場17:00）。入場料は大人（中学生以上）2,500円〜、こども（3歳〜）1,400円〜（いずれも税込）",
    "森の湯のゆず湯は露天風呂（男女）で開催し、花ゆずを浮かべる。森の湯の営業時間は11:00〜20:00（最終入場19:30）"
  ],
  "body": [
    {
      "type": "p",
      "text": "箱根小涌園ユネッサン（神奈川県足柄下郡箱根町二ノ平1297）は、2026年12月22日（火）の冬至に合わせ、「獅子ゆず風呂」と「ゆず湯」を同時開催します。運営する藤田観光が2026年12月9日に発表しました。日本では古くから、冬至の日にゆず湯に入って無病息災を願う風習が受け継がれてきました。ユネッサンは、お風呂をきっかけに日本の伝統的な季節行事を楽しく体験してもらいたいという思いから、JAかながわ西湘の協力のもと、今年も冬至イベントを開きます。水着で遊べる温泉エリアと、本格日帰り温泉の両方でゆずの湯が楽しめる、1日限りの2本立てです。"
    },
    {
      "type": "h2",
      "text": "約300㎡の浴槽に獅子ゆず100個、水着エリアの「獅子ゆず風呂」"
    },
    {
      "type": "p",
      "text": "「獅子ゆず風呂」は、水着で遊べる温泉「ユネッサン」の屋内エリア「神々のエーゲ海」で開催されます。約300㎡の巨大な浴槽に、100個もの獅子ゆずを浮かべます。獅子ゆずは最大で外周60cm・重さ1kgにもなる大きな柑橘で、神奈川県山北町で生産される「やまきたブランド認定品」です。ただし現在、出荷している農家は10軒ほどで、生産量・販路ともに減少しているといいます。ユネッサンはJAかながわ西湘と連携することで、地域の特産品に親しむ機会をつくり、地域農業の支援・PRにもつなげるとしています。大きな浴槽いっぱいに大きなゆずが浮かぶ光景は、家庭のゆず湯では味わえない規模感です。"
    },
    {
      "type": "factbox",
      "title": "獅子ゆず風呂の概要（藤田観光 発表）",
      "rows": [
        {
          "label": "開催日",
          "value": "2026年12月22日（冬至）限定"
        },
        {
          "label": "場所",
          "value": "ユネッサン屋内エリア「神々のエーゲ海」"
        },
        {
          "label": "内容",
          "value": "約300㎡の浴槽に獅子ゆず100個"
        },
        {
          "label": "営業時間",
          "value": "10:00〜18:00（最終入場17:00）"
        },
        {
          "label": "入場料",
          "value": "大人（中学生以上）2,500円〜／こども（3歳〜）1,400円〜（税込）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "森の湯では花ゆずの「ゆず湯」、泉質はナトリウム-塩化物泉"
    },
    {
      "type": "p",
      "text": "もうひとつの「ゆず湯」は、本格日帰り温泉「元湯 森の湯」の露天風呂（男女）で開催されます。こちらは神奈川県西部で収穫された「花ゆず」を浮かべる企画で、浴槽の色付けにはゆず入浴料も使用すると案内されています。森の湯の泉質はナトリウム-塩化物泉です。水着エリアのにぎやかな獅子ゆず風呂と、温泉の露天風呂で静かに香りを楽しむゆず湯。同じ冬至でも、施設内の2つのエリアで異なるゆず湯の楽しみ方が用意されています。森の湯の営業時間は11:00〜20:00（最終入場19:30）です。"
    },
    {
      "type": "h2",
      "text": "料金と営業時間、1日の回り方"
    },
    {
      "type": "table",
      "caption": "箱根小涌園ユネッサンの冬至イベント（藤田観光 発表）",
      "head": [
        "項目",
        "ユネッサン（獅子ゆず風呂）",
        "元湯 森の湯（ゆず湯）"
      ],
      "rows": [
        [
          "開催日",
          "2026年12月22日",
          "2026年12月22日"
        ],
        [
          "場所",
          "屋内エリア「神々のエーゲ海」",
          "露天風呂（男女）"
        ],
        [
          "営業時間",
          "10:00〜18:00（最終入場17:00）",
          "11:00〜20:00（最終入場19:30）"
        ],
        [
          "入場料",
          "大人2,500円〜／こども1,400円〜（税込）",
          "公式サイトで確認"
        ]
      ]
    },
    {
      "type": "p",
      "text": "ユネッサンは2001年に開業し、2026年1月1日に開業25周年を迎えました。2023年には開業以来最大規模のリニューアルを行っています。自家源泉から湧き出る温泉と広大な敷地を生かした全天候型の温泉テーマパークで、冬至の当日は、まず午前中にユネッサンエリアで獅子ゆず風呂を楽しみ、夕方に森の湯の露天風呂でゆず湯に浸かる回り方が、両方の企画を逃さない組み立てです。最終入場はユネッサンが17:00、森の湯が19:30と異なるため、順番を逆にすると獅子ゆず風呂に入れない可能性があります。"
    },
    {
      "type": "h2",
      "text": "行く前に確かめること"
    },
    {
      "type": "list",
      "items": [
        "開催は12月22日の1日限り。冬至を過ぎると翌年まで待つことになる",
        "ユネッサンの入場料は大人2,500円〜（税込）。料金は利用日で変わる場合があるため公式サイトで確認する",
        "森の湯のゆず湯は露天風呂（男女）での開催。浴槽の色付けにゆず入浴料を使う点も公式発表に明記されている"
      ]
    },
    {
      "type": "p",
      "text": "冬至のゆず湯は多くの施設が開く季節の定番ですが、約300㎡の浴槽に100個の獅子ゆずを浮かべる規模と、出荷農家10軒ほどという希少な地域特産品を使う点で、ユネッサンの企画は際立っています。箱根へ冬の温泉旅行を計画している人は、12月22日を軸に日程を組む価値があります。訪れたら、サ印帳にも押印して冬至の記録を残してください。"
    }
  ],
  "caution": "開催は2026年12月22日限定です。料金や営業時間は変更になる場合があるため、訪問前に公式サイトで最新情報を確認してください。",
  "action": "12月22日は、午前中にユネッサン（最終入場17:00）で獅子ゆず風呂、夕方に森の湯（最終入場19:30）でゆず湯という順番で回ると、両方の企画を楽しめます。",
  "sources": [
    {
      "label": "藤田観光 プレスリリース「JAかながわ西湘ご協力！冬至のお風呂を、もっと楽しく！獅子ゆず風呂＆ゆず湯」（2026年12月9日発表、PR TIMES）",
      "url": "https://prtimes.jp/main/html/rd/p/000001268.000001368.html"
    },
    {
      "label": "箱根小涌園ユネッサン 公式サイト",
      "url": "https://www.yunessun.com/"
    }
  ],
  "sourcesCheckedAt": "2026-12-11",
  "heroAlt": "箱根小涌園ユネッサンの冬至・獅子ゆず風呂を伝えるタイトルカード"
},
{
  "slug": "mizuhanoyu-tenkawa-renewal-2026",
  "searchTitle": "天川薬湯センター みずはの湯のリニューアル｜2026年12月4日オープン、入浴料は大人800円",
  "status": "published",
  "category": "renewal",
  "title": "薬湯露天とハーブサウナが帰ってきた！ 天川薬湯センターみずはの湯、12月4日にリニューアルオープン",
  "lead": "奈良県吉野郡天川村の天川薬湯センター「みずはの湯」が、リニューアル工事の休館を経て2026年12月4日にリニューアルオープンしました。営業時間は11:00〜20:00（最終受付19:30）、定休日は木曜日と年末年始です。天川村の公式発表と施設の公式案内で整理します。",
  "publishedAt": "2026-12-11",
  "updatedAt": "2026-12-11",
  "prefecture": "奈良県",
  "facilityIds": [
    "st-nara-2844"
  ],
  "points": [
    "リニューアルオープンは2026年12月4日。天川村が2026年11月12日に日程を発表した",
    "営業時間は11:00〜20:00（最終受付19:30）。定休日は木曜日・年末年始",
    "看板はトウキなどの薬草を使う薬湯露天風呂とハーブサウナ。清流・天の川に接する施設で、バーベキュー場も併設する",
    "所在地は奈良県吉野郡天川村山西298-3、電話0747-65-0333。入浴料は施設公式サイトで大人800円・小人（3歳から12歳まで）400円と案内されている",
    "駐車場は利用者が無料で使える（施設公式サイト）"
  ],
  "body": [
    {
      "type": "p",
      "text": "奈良県吉野郡天川村の天川薬湯センター「みずはの湯」が、2026年12月4日（金）にリニューアルオープンしました。天川村は2026年11月12日、村の公式サイトでリニューアルオープンの日程を発表していました。施設はリニューアル工事のため休館が続いていましたが、営業時間11:00〜20:00（最終受付19:30）、定休日は木曜日と年末年始という形で営業を再開します。清流と山々に囲まれた山村の薬湯施設が、冬の天川村に戻ってきました。再開を待っていた利用者にとって、年末の大きな知らせです。"
    },
    {
      "type": "h2",
      "text": "看板は薬湯露天風呂とハーブサウナ"
    },
    {
      "type": "p",
      "text": "みずはの湯の看板は、トウキなどの薬草を使った生薬配合の薬湯露天風呂と、ハーブサウナです。施設の公式案内では「お風呂は、トウキなどの薬草を使った生薬配合の薬湯露天風呂とハーブサウナで心身ともにリラックスした状態へと導いて参ります」と説明されています。施設は清流・天の川に接し、露天風呂からは清流と滝の景色が望めると案内されています。天川村は奈良県南部の山村で、みずはの湯は村の西部地域に位置します。都会の大型温浴施設とは対照的に、森と川の環境そのものが施設の魅力になっているタイプの湯です。"
    },
    {
      "type": "factbox",
      "title": "みずはの湯の基本情報（天川村公式発表・施設公式サイト）",
      "rows": [
        {
          "label": "リニューアルオープン",
          "value": "2026年12月4日"
        },
        {
          "label": "営業時間",
          "value": "11:00〜20:00（最終受付19:30）"
        },
        {
          "label": "定休日",
          "value": "木曜日・年末年始"
        },
        {
          "label": "所在地",
          "value": "奈良県吉野郡天川村山西298-3"
        },
        {
          "label": "電話",
          "value": "0747-65-0333"
        },
        {
          "label": "入浴料",
          "value": "大人800円／小人（3歳から12歳まで）400円（施設公式サイト）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "バーベキュー場も併設、1日過ごせる構成"
    },
    {
      "type": "p",
      "text": "施設にはバーベキュー場も併設されています。施設の公式案内によると、バーベキューは食材や飲み物を持ち込んで利用する形で、営業時間は9:00〜17:00、テントは10基あります。料金は大人（中学生以上）2,500円、子ども（小学生）1,500円で、いずれも入浴料込みと案内されています（小学生未満は無料）。駐車場は利用者が無料で使えます。川のほとりでバーベキューを楽しみ、薬湯とハーブサウナで温まるという、山村ならではの1日の組み立てができる施設です。バーベキューの利用は事前に連絡すると安心と案内されています。"
    },
    {
      "type": "h2",
      "text": "行く前に確かめること"
    },
    {
      "type": "list",
      "items": [
        "定休日は木曜日と年末年始。年末の訪問は営業日を先に確かめる",
        "最終受付は19:30。営業終了20:00のため、夕方以降は滞在時間が短くなる",
        "入浴料は施設公式サイトの案内（大人800円）。リニューアル後の料金は現地・公式案内で再確認する"
      ]
    },
    {
      "type": "h2",
      "text": "休館を経ての再開、村の湯が戻る意味"
    },
    {
      "type": "p",
      "text": "施設の公式サイトには、リニューアル工事のため2025年10月1日から休館する旨のお知らせが掲載されていました。当初の想定を上回る期間の延長があったことも、そのお知らせの中で触れられています。長い休館を経ての再開だけに、今回のリニューアルオープンは、村の人にとっても、遠方から天川村を訪れる人にとっても、待ちわびた再開といえます。天川村は修験道の聖地・大峯山の登山口を抱える村で、登山や参拝、渓谷歩きの帰りに立ち寄れる日帰り湯の存在は、村の旅の組み立てに欠かせません。再開後の営業は11:00〜20:00と、山歩きの帰りに寄れる時間帯を押さえた設定です。薬湯露天風呂で山の疲れをほぐし、ハーブサウナで香りに包まれる流れは、この施設ならではの締め方になります。"
    },
    {
      "type": "p",
      "text": "天川村は、洞川温泉やみたらい渓谷で知られる山あいの村です。みずはの湯のリニューアルオープンは、村の観光の受け皿がひとつ戻ったことも意味します。冬の天川は冷え込みが厳しい季節ですが、その分、薬湯の温かさとハーブサウナの香りが際立つ時期でもあります。村を訪れる際は、防寒と移動時間に余裕を持った計画で出かけてください。訪れたら、サ印帳にも押印して再開した湯を記録しましょう。"
    }
  ],
  "caution": "入浴料は施設公式サイトに掲載された案内です。リニューアル後の料金・営業内容は変更になる場合があるため、訪問前に施設の公式案内で確認してください。定休日は木曜日・年末年始です。",
  "action": "木曜日と年末年始を避け、11:00の開館に合わせて着く日程にすると、バーベキュー（9:00〜17:00）と薬湯・ハーブサウナの両方に余裕を持って回れます。",
  "sources": [
    {
      "label": "天川村公式サイト「天川薬湯センターみずはの湯リニューアルオープン！」（2026年11月12日発表）",
      "url": "https://www.vill.tenkawa.nara.jp/tourism/news/8020/"
    },
    {
      "label": "天川薬湯センターみずはの湯 公式サイト",
      "url": "https://mizuhanoyu.wixsite.com/my-site"
    }
  ],
  "sourcesCheckedAt": "2026-12-11",
  "heroAlt": "天川薬湯センターみずはの湯のリニューアルオープンを伝えるタイトルカード"
},
{
  "slug": "spametsa-otaka-renewal-price-2026",
  "searchTitle": "スパメッツァおおたか竜泉寺の湯のリニューアルと新料金｜12月26日から平日1,100円→1,200円、土日祝3時間1,380円",
  "status": "published",
  "category": "renewal",
  "title": "12日間休んで生まれ変わる！ スパメッツァおおたか竜泉寺の湯、12月26日リニューアルオープン――新料金は平日1,200円",
  "lead": "千葉県流山市のスパメッツァおおたか竜泉寺の湯は、2026年12月26日のリニューアルオープン（予定）から、大人の入浴を平日1,100円から1,200円、土日祝の3時間を1,280円から1,380円に改定します。改装のため12月14日から25日は休業。新カフェの誕生と合わせ、12月7日の価格改定のお知らせを施設の公式発表で整理します。",
  "publishedAt": "2026-12-11",
  "updatedAt": "2026-12-11",
  "prefecture": "千葉県",
  "facilityIds": [
    "si-chiba-23546"
  ],
  "points": [
    "休業は2026年12月14日から25日までの12日間。リニューアルオープンは12月26日の予定",
    "改装の柱は1Fフロアの大型リニューアル、ドラゴンサウナへのウエスタンレッドシダー採用、1Fの新カフェ「Luana」誕生",
    "12月26日からの新料金は、大人の入浴が平日1,200円（改定前1,100円）、土日祝3時間1,380円（改定前1,280円）。岩盤浴の追加は平日1,000円・土日祝1,200円",
    "65歳以上のシルバー割は950円（祝日を除く火曜・木曜）。有効期限が休業期間を含む無料ご入浴券・各種クーポンは2027年1月31日まで延長される",
    "所在地は千葉県流山市おおたかの森西1丁目15番1。流山おおたかの森駅西口から徒歩2分、営業時間は朝6:00〜深夜2:00（最終受付 深夜1:30）"
  ],
  "body": [
    {
      "type": "p",
      "text": "スパメッツァおおたか竜泉寺の湯（千葉県流山市おおたかの森西1丁目15番1）は、店舗の一部改修工事に伴い、2026年12月14日（月）から25日（金）まで休業し、12月26日（土）にリニューアルオープンする予定です。施設が2026年11月14日に休業のお知らせを出し、12月7日には価格改定のお知らせも発表しました。SAUNACHELIN 2022で全国1位に選ばれた人気施設が、年末年始を前に12日間休んで生まれ変わります。改装前の料金で入れるのは12月13日までです。"
    },
    {
      "type": "h2",
      "text": "改装の中身：1F大型リニューアルとドラゴンサウナ改修"
    },
    {
      "type": "p",
      "text": "施設の案内では、リニューアルの柱として「1Fフロアが大型リニューアル」「ドラゴンサウナにウエスタンレッドシダーを採用」「1Fに新カフェ『Luana』が誕生」の3点が挙げられています。ドラゴンサウナは、毎時00分にストーブ5基が一斉にロウリュを始める名物「ドラゴンロウリュ」の舞台です。その内装材にウエスタンレッドシダーが採用されることで、木の香りと見た目がどう変わるかが注目点です。1Fフロアの大型リニューアルと新カフェの誕生で、入浴前後の滞在空間も大きく変わる見込みです。あわせて、お正月限定の開運干支タオルも案内されています。"
    },
    {
      "type": "factbox",
      "title": "休業とリニューアルの日程（スパメッツァおおたか 公式発表）",
      "rows": [
        {
          "label": "休業期間",
          "value": "2026年12月14日〜25日（店舗の一部改修工事）"
        },
        {
          "label": "リニューアルオープン",
          "value": "2026年12月26日（予定）"
        },
        {
          "label": "改装内容",
          "value": "1Fフロア大型リニューアル／ドラゴンサウナにウエスタンレッドシダー採用／新カフェ「Luana」"
        },
        {
          "label": "券の延長",
          "value": "有効期限が休業期間を含む無料ご入浴券・各種クーポンは2027年1月31日まで延長（対象はスパメッツァおおたかの分のみ）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "12月26日からの新料金、大人は平日1,200円へ"
    },
    {
      "type": "p",
      "text": "価格改定のお知らせによると、リニューアルオープンにあわせて料金が変わります。大人の入浴は平日1,200円（改定前1,100円）、土日祝の3時間は1,380円（改定前1,280円）です。朝割（9時までの入館）は平日1,050円、小学生は平日400円・土日祝500円、岩盤浴の追加料金は平日1,000円・土日祝1,200円となります。65歳以上のシルバー割950円（祝日を除く火曜・木曜）も案内されています。お知らせでは、水光熱費や原材料費、設備の維持費などの上昇が改定の理由として挙げられています。"
    },
    {
      "type": "table",
      "caption": "スパメッツァおおたかの料金の新旧（施設公式・価格改定のお知らせ）",
      "head": [
        "区分",
        "12月13日まで",
        "12月26日から"
      ],
      "rows": [
        [
          "大人の入浴（平日）",
          "1,100円",
          "1,200円"
        ],
        [
          "大人の入浴（土日祝・3時間）",
          "1,280円",
          "1,380円"
        ],
        [
          "朝割（平日・9時までの入館）",
          "950円",
          "1,050円"
        ],
        [
          "小学生（平日／土日祝）",
          "300円／400円",
          "400円／500円"
        ],
        [
          "岩盤浴の追加（平日／土日祝）",
          "800円／1,000円",
          "1,000円／1,200円"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "手元の券は2027年1月31日まで延長、対象はおおたかだけ"
    },
    {
      "type": "p",
      "text": "休業にあわせた救済措置もあります。有効期限が休業期間（12月14日〜25日）を含む「無料ご入浴券」と「各種クーポン」は、有効期限が2027年1月31日まで延長されます。対象はスパメッツァおおたかの分のみで、他店の券は対象外です。手元に券がある人は、捨てずに期限と対象店舗を券面で確かめておきましょう。施設の営業時間は朝6:00から深夜2:00まで（最終受付は深夜1:30）で、つくばエクスプレス・東武アーバンパークラインの流山おおたかの森駅西口から徒歩2分の立地です。"
    },
    {
      "type": "h2",
      "text": "年末年始は休まず営業、初日の狙い方"
    },
    {
      "type": "p",
      "text": "施設の案内では、リニューアル後の年末年始も休まず営業するとされています。12月26日のリニューアル初日は土曜日にあたるため、開運干支タオルなどのお正月企画とあわせて、初日から多くの来館が見込まれます。混雑を避けたい人は、朝6:00の開館直後や、深夜2:00まで開いている夜の時間帯を使う組み立てもできます。岩盤浴ラウンジ「metsä Neliö」にはマンガ・書籍15,000冊以上とコワーキングスペースがあり、入浴と岩盤浴を軸に長く滞在する使い方もこの施設の特徴です。新しい1Fとカフェ「Luana」の様子を確かめるなら、滞在時間を長めに取って館内を一巡する計画が向きます。"
    },
    {
      "type": "p",
      "text": "改装前の料金で入れる最後の週末は12月12日・13日です。旧料金で名残を楽しむか、26日のリニューアル初日に新しい1Fとドラゴンサウナを体験するかで、年末の予定の組み方が変わります。リニューアル後は年末年始も休まず営業すると案内されています。訪れたら、サ印帳にも押印して生まれ変わった姿を記録してください。"
    }
  ],
  "caution": "リニューアルオープンは12月26日の予定です。日程・料金は変更になる場合があるため、訪問前に公式サイトで最新情報を確認してください。券の延長対象はスパメッツァおおたかの券のみです。",
  "action": "旧料金で入りたい人は12月13日までに、新しい姿を見たい人は12月26日以降に予定を組み、手元の無料入浴券・クーポンは期限が2027年1月31日まで延びることを覚えておきましょう。",
  "sources": [
    {
      "label": "スパメッツァおおたか竜泉寺の湯 公式「」（2026年11月14日）",
      "url": "https://www.ryusenjinoyu.com/spametsaotaka/news/%e3%80%90%e5%ba%97%e8%88%97%e6%94%b9%e8%a3%85%e3%81%ab%e4%bc%b4%e3%81%86%e4%bc%91%e6%a5%ad%e3%81%ae%e3%81%8a%e7%9f%a5%e3%82%89%e3%81%9b%e3%80%91/"
    },
    {
      "label": "スパメッツァおおたか竜泉寺の湯 公式「価格改定のお知らせ」（2026年12月7日）",
      "url": "https://www.ryusenjinoyu.com/spametsaotaka/news/%e3%80%90%e3%82%b9%e3%83%91%e3%83%a1%e3%83%83%e3%83%84%e3%82%a1%e3%81%8a%e3%81%8a%e3%81%9f%e3%81%8b%e3%80%91%e4%be%a1%e6%a0%bc%e6%94%b9%e5%ae%9a%e3%81%ae%e3%81%8a%e7%9f%a5%e3%82%89%e3%81%9b/"
    }
  ],
  "sourcesCheckedAt": "2026-12-11",
  "heroAlt": "スパメッツァおおたか竜泉寺の湯のリニューアルオープンを伝えるタイトルカード"
},
{
  "slug": "fit-easy-ichigaya-opening-2027",
  "searchTitle": "FIT-EASY 市ヶ谷店のオープン｜2027年1月12日、月会費8,778円、個室サウナと個室岩盤浴",
  "status": "published",
  "category": "opening",
  "title": "個室サウナと個室岩盤浴が都内初そろい踏み！ FIT-EASY市ヶ谷店、2027年1月12日グランドオープン――プレオープンは12月18日から",
  "lead": "東京都千代田区に「FIT-EASY 市ヶ谷店」が2027年1月12日にグランドオープンします。男性専用の完全個室サウナと、都内初導入となる女性専用の個室岩盤浴を備え、プレオープンは2026年12月18日から始まります。フィットイージー株式会社の公式発表で整理します。",
  "publishedAt": "2026-12-12",
  "updatedAt": "2026-12-12",
  "prefecture": "東京都",
  "facilityIds": [
    "manual-fiteasy-shop355"
  ],
  "points": [
    "グランドオープンは2027年1月12日。プレオープンは2026年12月18日から2027年1月11日まで（10:00〜21:00、12月26日〜1月4日は休業）",
    "温活設備は男性専用の完全個室サウナと、都内初導入の女性専用・個室岩盤浴。新サービス「FIT-RELEASE」（筋膜リリース）も初導入される",
    "月会費は8,778円（税込）。2027年1月11日までに入会すると「永久割」で月会費が永久に550円（税込）割引になる",
    "所在地は東京都千代田区五番町6番地1 AKビルディング2階。都内18店舗目で、千代田区では初出店",
    "定休日なし・24時間利用可能（グランドオープン後）。入会から31日経過後は全国のFIT-EASY店舗を利用できる"
  ],
  "body": [
    {
      "type": "p",
      "text": "フィットイージー株式会社は2026年12月11日、東京都千代田区五番町に「FIT-EASY 市ヶ谷店」を2027年1月12日（火）にグランドオープンすると発表しました。同店は都内18店舗目で、千代田区では初出店です。グランドオープンに先立つプレオープンは2026年12月18日から2027年1月11日までで、営業時間は10:00から21:00までです。ただし2026年12月26日から2027年1月4日までは休業となるため、年末年始にプレオープンを狙う場合は日程の確認が欠かせません。所在地は東京都千代田区五番町6番地1、AKビルディングの2階です。"
    },
    {
      "type": "h2",
      "text": "温活の目玉は個室サウナと都内初の個室岩盤浴"
    },
    {
      "type": "p",
      "text": "市ヶ谷店の温活設備は2つあります。1つ目は男性専用の「完全個室サウナ」で、発表では「短時間で整う本格サウナ」として紹介され、周囲を気にせずくつろげる個室形式が特徴です。2つ目は女性専用の「個室岩盤浴」で、都内のFIT-EASYでは初導入と案内されています。こちらも個室形式で、人目を気にせず自分の空間で温まれる設計です。あわせて、新アミューズメントサービス「FIT-RELEASE」（筋膜リリース）も同店で初導入されます。トレーニングマシンやシミュレーションゴルフ（右打ち1室）、健康カラオケの個室2室、高濃度酸素ルーム2台など、月会費で使えるアミューズメントサービスがそろう店舗です。"
    },
    {
      "type": "factbox",
      "title": "FIT-EASY 市ヶ谷店の開業日程（フィットイージー公式発表）",
      "rows": [
        {
          "label": "プレオープン",
          "value": "2026年12月18日〜2027年1月11日（10:00〜21:00、12月26日〜1月4日は休業）"
        },
        {
          "label": "グランドオープン",
          "value": "2027年1月12日"
        },
        {
          "label": "営業時間",
          "value": "定休日なし・24時間利用可能（グランドオープン後）"
        },
        {
          "label": "月会費",
          "value": "8,778円（税込）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "月会費8,778円、1月11日までの入会で永久550円割引"
    },
    {
      "type": "p",
      "text": "利用料金は月会費8,778円（税込）です。オープニングキャンペーンでは、早期入会で入会金3,300円（税込）と事務手数料2,200円（税込）が無料になり、2027年1月分（日割）と2月分の月会費も無料になります。さらに、2027年1月11日までに入会すると「永久割」として月会費が永久に550円（税込）割引されます。のりかえキャンペーンも2026年12月18日から2027年1月31日まで実施され、他ジムの在籍証明書などを提示するとギフトカード2,000円分がプレゼントされます（受け取りは2027年2月11日から3月31日まで、スタッフタイム内）。入会から31日が経過すると全国のFIT-EASY店舗を利用できる仕組みも従来どおりです。"
    },
    {
      "type": "table",
      "caption": "FIT-EASY 市ヶ谷店の料金とキャンペーン（フィットイージー公式発表）",
      "head": [
        "項目",
        "内容",
        "条件・期間"
      ],
      "rows": [
        [
          "月会費",
          "8,778円（税込）",
          "通常料金"
        ],
        [
          "入会金・事務手数料",
          "無料（通常は入会金3,300円・事務手数料2,200円）",
          "早期入会"
        ],
        [
          "月会費の無料期間",
          "2027年1月分（日割）・2月分が無料",
          "早期入会"
        ],
        [
          "永久割",
          "月会費が永久に550円割引",
          "2027年1月11日までの入会"
        ],
        [
          "のりかえ特典",
          "ギフトカード2,000円分",
          "2026年12月18日〜2027年1月31日、他ジムの在籍証明などを提示"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "AIアプリと顔認証チェックも新機能として案内"
    },
    {
      "type": "p",
      "text": "発表では、AIを活用した「FIT-EASYアプリ」の機能アップデートも紹介されています。入館時の顔認証カメラで表情などを解析し、コンディションを100点満点でスコア化する「コンディショニングチェック」と、健康診断書を撮影してアップロードするとAIが数値を読み取り推移を管理する機能が新機能として挙げられています。運動・食事・睡眠のデータをAIが分析し、トレーニングプランやカロリー計算を提示する自動パーソナライズも案内されています。サウナや岩盤浴といった温活設備と、こうしたデータ管理を同じ月会費の中で組み合わせられる点が、市ヶ谷店の打ち出し方です。"
    },
    {
      "type": "h2",
      "text": "プレオープンに行くなら休業期間を避けて計画を"
    },
    {
      "type": "p",
      "text": "プレオープン期間は2026年12月18日から2027年1月11日までですが、12月26日から1月4日までは休業です。年末年始を避け、年内の平日か年明けの1月5日以降に狙うのが確実です。永久割の締切も1月11日で、プレオープン最終日と同日です。個室サウナは男性専用、個室岩盤浴は女性専用と対象が分かれているため、同行者と一緒に行く場合は、それぞれが使える設備を事前に確かめておきましょう。グランドオープン後は24時間利用が可能になります。開業したら、サ印帳にも押印して市ヶ谷の新しい温活拠点を記録してください。"
    }
  ],
  "caution": "オープン日・キャンペーン内容は変更になる場合があります。プレオープン期間中は10:00〜21:00の営業で、2026年12月26日から2027年1月4日までは休業です。申込み前に店舗公式ページで最新情報を確認してください。個室サウナは男性専用、個室岩盤浴は女性専用です。",
  "action": "永久割を使いたい人は2027年1月11日までに入会手続きを済ませ、プレオープンの見学は休業期間（12月26日〜1月4日）を避けて計画しましょう。",
  "sources": [
    {
      "label": "フィットイージー株式会社 プレスリリース「FIT-EASY市ヶ谷店1/12（火）にグランドオープン決定」（PR TIMES、2026年12月11日）",
      "url": "https://prtimes.jp/main/html/rd/p/000001146.000099487.html"
    },
    {
      "label": "FIT-EASY 市ヶ谷店 店舗公式ページ",
      "url": "https://lp.fiteasy.jp/lp-tokyo-ichigaya/"
    }
  ],
  "sourcesCheckedAt": "2026-12-12",
  "heroAlt": "FIT-EASY市ヶ谷店のグランドオープンを伝えるタイトルカード"
},
{
  "slug": "sugoi-magma-sauna-yoyogi-opening-2027",
  "searchTitle": "スゴイマグマサウナ 代々木駅前店のオープン｜2027年2月予定、代々木駅から徒歩1分",
  "status": "published",
  "category": "opening",
  "title": "富士山の溶岩×霧の新マグマ室！ 「スゴイマグマサウナ」1号店が代々木駅徒歩1分に2027年2月オープン予定",
  "lead": "新ブランド「スゴイマグマサウナ」の1号店が、JR代々木駅から徒歩1分の場所に2027年2月オープン予定です。富士山の天然溶岩を使うマグマスパ式サウナに、ロウリュと連動してフォグ（霧）が広がる仕組みが加わります。株式会社マグマホールディングスの公式発表で整理します。",
  "publishedAt": "2026-12-12",
  "updatedAt": "2026-12-12",
  "prefecture": "東京都",
  "facilityIds": [
    "manual-tokyo-sugoi-magma-yoyogi"
  ],
  "points": [
    "オープンは2027年2月の予定。正式なオープン日・営業時間・料金は開業に向けて順次発表される",
    "サウナは富士山の天然溶岩を使ったマグマスパ式。室温65℃・湿度60％・育成光線60℃の組み合わせで温める仕組み",
    "代々木駅前店では、ロウリュのタイミングに合わせてフォグ（細かな霧）が広がる「新しいマグマ室」を導入する",
    "所在地は東京都渋谷区千駄ヶ谷5-18-1 サンブライト代々木駅前ビル4階。JR代々木駅から徒歩1分、男性専用（予定）",
    "水風呂は数十種類の天然鉱石層を通して作る「柔軟水」。会員情報と入退館ゲート・精算を連携させる新システムも導入される"
  ],
  "body": [
    {
      "type": "p",
      "text": "株式会社マグマホールディングスは2026年12月9日、新ブランド「スゴイマグマサウナ」の1号店となる代々木駅前店を、2027年2月にオープン予定と発表しました。店舗運営は同社、店舗オーナーは株式会社プロラボホールディングスです。先行する「スゴイサウナ五反田駅前店」のマグマスパ式サウナを新ブランドとして打ち出し、五反田駅前店も今後「スゴイマグマサウナ」へ名称変更される予定と案内されています。正式なオープン日や営業時間、料金は開業に向けて順次発表されます。"
    },
    {
      "type": "h2",
      "text": "マグマスパ式とは：富士山の天然溶岩を水蒸気で温める"
    },
    {
      "type": "p",
      "text": "マグマスパ式サウナは、富士山の噴火で生まれ冷えて固まった天然溶岩をプレートに加工し、専用のマグマスパ装置で水蒸気により加熱する仕組みです。温まった溶岩から届く遠赤外線の輻射熱と、室内の温度・湿度を組み合わせて体を温めます。発表では、室温65℃、湿度60％、育成光線60℃という組み合わせが示されています。一般的な高温ドライサウナとは違う温度帯で、湿度を保ちながらじっくり温まる設計が、このブランドの核です。代々木駅前店でもこのマグマスパ式が採用されます。"
    },
    {
      "type": "factbox",
      "title": "スゴイマグマサウナ 代々木駅前店の概要（マグマホールディングス公式発表）",
      "rows": [
        {
          "label": "オープン予定",
          "value": "2027年2月（正式な日付は後日発表）"
        },
        {
          "label": "所在地",
          "value": "東京都渋谷区千駄ヶ谷5-18-1 サンブライト代々木駅前ビル4階"
        },
        {
          "label": "アクセス",
          "value": "JR代々木駅から徒歩1分"
        },
        {
          "label": "利用について",
          "value": "男性専用（予定）。営業日・営業時間・料金は順次発表"
        }
      ]
    },
    {
      "type": "h2",
      "text": "新マグマ室はロウリュでフォグが広がる演出つき"
    },
    {
      "type": "p",
      "text": "代々木駅前店の新しい要素が、サウナ室にフォグ（細かな霧）を発生させる仕組みです。ロウリュのタイミングに合わせてフォグが広がり、目の前の景色が変わる演出が加わります。発表は「溶岩の温もりを全身で感じ、樹海を思わせる霧の中でじっくりと温まる」体験を打ち出しています。サウナの後は、数十種類の天然鉱石層を通して作る、肌あたりの柔らかな「柔軟水」の水風呂でクールダウンし、静かな休憩スペースでひと休みする流れが案内されています。霧と溶岩という、従来のスゴイサウナにはなかった視覚的な演出が1号店の目玉です。"
    },
    {
      "type": "h2",
      "text": "会員連携の入退館システムと日英ブランドサイト"
    },
    {
      "type": "p",
      "text": "繰り返し通う人が多い施設特性に合わせ、代々木駅前店では事前登録した会員情報と入退館ゲート・精算を連携させるシステムが導入されます。来店のたびの受付手続きを減らし、入館から会計までをスムーズにする狙いです。また、海外から東京を訪れる人にも立ち寄ってもらえるよう、日本語・英語に対応したブランドサイトを開業に向けて公開し、マグマスパ式の仕組みやよくある質問を紹介する予定とされています。キービジュアルは赤富士をモチーフにし、ロゴは3パターンが用意され、今後はサウナハットなどのオリジナルグッズ展開も予定されています。"
    },
    {
      "type": "table",
      "caption": "スゴイマグマサウナ代々木駅前店の発表内容まとめ",
      "head": [
        "項目",
        "発表内容",
        "状態"
      ],
      "rows": [
        [
          "オープン",
          "2027年2月",
          "予定（正式日は後日発表）"
        ],
        [
          "サウナ形式",
          "マグマスパ式（室温65℃・湿度60％）",
          "五反田駅前店と同方式"
        ],
        [
          "新しい要素",
          "ロウリュ連動のフォグが広がるマグマ室",
          "代々木駅前店で導入"
        ],
        [
          "水風呂",
          "天然鉱石層を通す「柔軟水」",
          "発表で案内"
        ],
        [
          "料金・営業時間",
          "未発表",
          "開業に向けて順次発表"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "続報は公式サイトとSNSで、開業日と料金の発表待ち"
    },
    {
      "type": "p",
      "text": "正式なオープン日、営業時間・料金、事前登録の受付開始は、公式サイト・Instagram・Xで順次案内される予定です。あわせて、オープニングスタッフ（正社員およびアルバイト・パート）の募集も始まっています。代々木駅から徒歩1分という立地は、仕事帰りや乗り換えの合間に立ち寄る使い方と相性がよい立地です。五反田でマグマスパ式を体験したことがある人も、フォグが加わった新しいマグマ室は別物として楽しめるはずです。続報が出たら、サ印帳でも開業日を押さえて初訪問の計画を立ててください。開業後は代々木駅前という都心の立地を生かし、短時間の立ち寄り利用でもマグマスパ式の湿度と熱を体験できる拠点になるはずです。"
    }
  ],
  "caution": "オープンは2027年2月の予定で、正式なオープン日・営業時間・料金は未発表です。男性専用も「予定」と案内されています。計画は公式サイト・公式SNSの続報で確認してください。",
  "action": "公式サイトと公式SNSをフォローして、正式なオープン日と料金の発表を待ちましょう。発表されたら開業初月の訪問計画を立ててください。",
  "sources": [
    {
      "label": "株式会社マグマホールディングス プレスリリース「スゴイマグマサウナ１号店が代々木駅前に2027年2月オープン予定！」（PR TIMES、2026年12月9日）",
      "url": "https://prtimes.jp/main/html/rd/p/000000011.000183139.html"
    },
    {
      "label": "スゴイマグマサウナ 公式サイト",
      "url": "https://sugoi-magmasauna.com/"
    }
  ],
  "sourcesCheckedAt": "2026-12-12",
  "heroAlt": "スゴイマグマサウナ代々木駅前店のオープンを伝えるタイトルカード"
},
{
  "slug": "oiden-toyota-18th-anniversary-2026",
  "searchTitle": "豊田挙母温泉 おいでんの湯の18周年創業祭｜2026年12月10〜13日、回数券特売は12月27日まで",
  "status": "published",
  "category": "event",
  "title": "5人に1人当たる総額150万円の大抽選会！ 豊田挙母温泉おいでんの湯、18周年創業祭は12月13日まで、回数券特売は27日まで",
  "lead": "愛知県豊田市の「豊田挙母温泉おいでんの湯」が創業18周年を迎え、2026年12月10日から13日まで創業祭を開催しています。大人入浴者全員への特別クーポン冊子配布に加え、回数券特売と総額150万円の大抽選会は12月27日まで続きます。株式会社ミズプラの公式発表で整理します。",
  "publishedAt": "2026-12-12",
  "updatedAt": "2026-12-12",
  "prefecture": "愛知県",
  "facilityIds": [
    "si-2595"
  ],
  "points": [
    "創業祭は2026年12月10日から13日までの4日間。大人入浴料金で入浴した人全員に「特別クーポン冊子」をプレゼント",
    "回数券特売は12月27日まで。1冊（10枚）7,100円、5冊（50枚）34,500円、10冊（100枚）67,000円で、通常価格より割安",
    "特売回数券の購入者は「ロットナンバー大抽選会」の対象。当選確率は5人に1人（当選本数1,200本）、賞品総額は150万円",
    "創業祭期間の入浴料金は平日（12月10日・11日）が会員670円・一般720円。通常の平日料金（会員800円・一般850円）より割安",
    "所在地は愛知県豊田市司町1-1-1。愛知環状鉄道「新上挙母」駅から徒歩5分、駐車場は250台"
  ],
  "body": [
    {
      "type": "p",
      "text": "株式会社ミズプラは2026年12月7日、愛知県豊田市の温浴施設「豊田挙母温泉おいでんの湯」の創業18周年創業祭の開催を発表しました。おいでんの湯は2008年にオープンし、2022年12月に全館リニューアルを実施した施設です。創業祭は2026年12月10日（木）から13日（日）までの4日間で、あわせて1階にカフェエリアが新設されたことも発表されています。回数券の特売と抽選会は創業祭の後も12月27日（日）まで続きます。"
    },
    {
      "type": "h2",
      "text": "大人入浴者全員に特別クーポン冊子、創業祭は13日まで"
    },
    {
      "type": "p",
      "text": "創業祭の入浴特典は、大人入浴料金で入浴した人全員への「特別クーポン冊子」のプレゼントです。配布期間は12月10日から13日までの4日間です。冊子には、おいでんの湯の入浴500円券とレンタルタオル無料券のほか、レストランのポテトフライ480円を240円に割引する券、カレーうどんの麺大盛無料券、リラクゼーションのあかすり30分4,500円を4,200円に割引する券、カットサロンの100円引き券、長久手温泉ござらっせの入浴優待750円券が掲載されています。入浴だけでなく、食事やリラクゼーションまで施設全体で使える構成です。"
    },
    {
      "type": "factbox",
      "title": "おいでんの湯 18周年創業祭の概要（ミズプラ公式発表）",
      "rows": [
        {
          "label": "創業祭",
          "value": "2026年12月10日〜13日（4日間）。大人入浴者全員に特別クーポン冊子"
        },
        {
          "label": "回数券特売",
          "value": "2026年12月10日〜27日"
        },
        {
          "label": "大抽選会",
          "value": "特売回数券購入者が対象。当選確率5人に1人・当選本数1,200本・賞品総額150万円"
        },
        {
          "label": "創業祭の入浴料金",
          "value": "平日（12月10日・11日）会員670円・一般720円"
        }
      ]
    },
    {
      "type": "h2",
      "text": "回数券特売は27日まで、まとめ買いほど1回あたりが下がる"
    },
    {
      "type": "p",
      "text": "回数券の特売は12月10日から27日までです。価格は1冊（10枚）が7,100円（通常7,500円、1回あたり710円）、5冊（50枚）が34,500円（通常37,500円、1回あたり690円）、10冊（100枚）が67,000円（通常75,000円、1回あたり670円）で、冊数が増えるほど1回あたりの料金が下がります。特売回数券を購入した人全員が、回数券の上部に印字された「ロットナンバー」で抽選する大抽選会の対象になります。当選確率は5人に1人、当選本数は1,200本、賞品には任天堂Switch2や電動自転車、ダイソン掃除機などが挙げられています。当選発表は特売期間終了後に、館内掲示とLINE・ホームページ等で行われます。"
    },
    {
      "type": "table",
      "caption": "おいでんの湯 回数券特売の価格（ミズプラ公式発表）",
      "head": [
        "冊数",
        "特売価格",
        "通常価格",
        "特売時の1回あたり"
      ],
      "rows": [
        [
          "1冊（10枚）",
          "7,100円",
          "7,500円",
          "710円"
        ],
        [
          "5冊（50枚）",
          "34,500円",
          "37,500円",
          "690円"
        ],
        [
          "10冊（100枚）",
          "67,000円",
          "75,000円",
          "670円"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "サウナはタワー型＋オートロウリュ、水風呂は2つの温度帯"
    },
    {
      "type": "p",
      "text": "おいでんの湯のサウナは、男女ともにタワー型のサウナ室にオートロウリュを備え、湿度管理にこだわった設計と案内されています。男性サウナ室ではスタッフによるアウフグースが1日3回開催され、毎回満席になるほどの人気と発表されています。水風呂は男女それぞれに異なる温度帯のものが2種類ずつあり、男性は16.5℃前後と10℃以下の刺激的な温度帯、女性は16.5℃前後と20℃台の常温水風呂が用意されています。お風呂も炭酸風呂を男女ともに2つずつ備えるなど充実しており、創業祭の来館はサウナとお風呂の両方を回る計画が向きます。営業時間は平日8:00から25:00、土日祝は6:00から25:00（最終受付はいずれも24:30）です。"
    },
    {
      "type": "h2",
      "text": "創業祭は13日まで、特売の判断は27日まで"
    },
    {
      "type": "p",
      "text": "日程の区別が大切です。クーポン冊子がもらえる創業祭は12月13日までで、創業祭料金の平日設定も12月10日・11日が対象です。一方、回数券特売と抽選会の対象期間は12月27日まで続きます。よく通う人は、創業祭の週末に入浴特典を受け取り、その場で回数券の冊数を決める流れが効率的です。所在地は愛知県豊田市司町1-1-1で、愛知環状鉄道の新上挙母駅から徒歩5分、駐車場は250台分あります。訪れたら、サ印帳にも押印して18周年の記録を残してください。"
    }
  ],
  "caution": "創業祭（クーポン冊子配布）は12月13日まで、回数券特売は12月27日までと期間が異なります。料金・特典内容は変更になる場合があるため、訪問前に公式サイトで最新情報を確認してください。抽選会の当選発表は特売期間終了後です。",
  "action": "クーポン冊子が欲しい人は12月13日までに大人料金で入浴し、回数券は通う頻度に合わせて冊数を選び、ロットナンバーは当選発表まで保管しておきましょう。",
  "sources": [
    {
      "label": "株式会社ミズプラ プレスリリース「『豊田挙母温泉おいでんの湯』創業１８周年」（PR TIMES、2026年12月7日）",
      "url": "https://prtimes.jp/main/html/rd/p/000000002.000187469.html"
    },
    {
      "label": "豊田挙母温泉おいでんの湯 公式サイト",
      "url": "http://www.oiden.info/"
    }
  ],
  "sourcesCheckedAt": "2026-12-12",
  "heroAlt": "豊田挙母温泉おいでんの湯の創業18周年創業祭を伝えるタイトルカード"
},
{
  "slug": "okazaki-rakunoyu-yuzu-recruit-2026",
  "searchTitle": "おかざき楽の湯のゆず募集｜2026年12月14〜20日、3kgで入泉招待券、ゆず湯は21〜23日",
  "status": "published",
  "category": "event",
  "title": "ゆず3kgで入泉招待券がもらえる！ おかざき楽の湯、ゆず湯のゆず募集は12月14日から20日まで、ゆず湯本番は21日から3日間",
  "lead": "愛知県岡崎市の「大庭園露天風呂 おかざき楽の湯」が、冬至のゆず湯に使うゆずの募集を2026年12月14日から20日まで行います。3kg以上持ち込むと全日入泉招待券が1枚もらえ、集まったゆずは12月21日から23日のゆず湯に使われます。株式会社ナカシロの公式発表で整理します。",
  "publishedAt": "2026-12-13",
  "updatedAt": "2026-12-13",
  "prefecture": "愛知県",
  "facilityIds": [
    "manual-aichi-okazaki-rakunoyu"
  ],
  "eventEndDate": "2026-12-23",
  "points": [
    "ゆずの募集は2026年12月14日から20日まで。受付はおかざき楽の湯のフロントで、持ち込みは1人1回限り",
    "ゆず3kg以上で「全日入泉招待券」を1枚プレゼント。数量にかかわらず一律1枚で、有効期限は2027年2月末まで",
    "集まったゆずを使う「ゆず湯」は12月21日から23日までの3日間、露天風呂「季節の香り湯」で開催される",
    "この取り組みは2020年から毎年続いて今年で7年目。昨年は品種も大きさもさまざまなゆずが約80kg集まった",
    "所在地は愛知県岡崎市庄司田1丁目14-14。おかざき楽の湯は2007年1月に創業した温浴施設"
  ],
  "body": [
    {
      "type": "p",
      "text": "株式会社ナカシロ（本社：愛知県名古屋市守山区）は2026年12月11日、運営する「大庭園露天風呂 おかざき楽の湯」（愛知県岡崎市）で、ゆず湯に使用するゆずの募集を行うと発表しました。募集期間は2026年12月14日（月）から12月20日（日）までで、受付場所は施設のフロントです。「庭のゆずがたくさん実った」「自宅だけでは使い切れない」という家庭のゆずを、地域のお風呂の香りづけに生かす企画で、持ち込まれたゆずは冬至の時期に合わせたゆず湯に使われます。庭先で余りがちな季節の実りを、施設と地域で分け合う形の募集です。"
    },
    {
      "type": "h2",
      "text": "3kg以上で全日入泉招待券1枚、持ち込みは1人1回限り"
    },
    {
      "type": "p",
      "text": "特典の条件は明快です。ゆずを3kg以上持ち込むと、「全日入泉招待券」が1枚プレゼントされます。招待券は持ち込んだ数量にかかわらず一律1枚のお渡しで、持ち込みは1人様1回限りと案内されています。招待券の有効期限は2027年2月末までです。一方で、衛生上の理由から、変色などの状態によっては受け取りできない場合があると注記されています。持ち込む前に、傷んだ実を取り除いて状態のよいものを選んでおくと、フロントでの受け渡しがスムーズです。重さの目安も自宅で量ってから向かうと確実です。"
    },
    {
      "type": "factbox",
      "title": "おかざき楽の湯 ゆず募集とゆず湯の概要（ナカシロ公式発表）",
      "rows": [
        {
          "label": "ゆず募集期間",
          "value": "2026年12月14日〜20日（受付はフロント、1人1回限り）"
        },
        {
          "label": "特典",
          "value": "ゆず3kg以上で全日入泉招待券1枚（有効期限は2027年2月末まで）"
        },
        {
          "label": "ゆず湯の開催",
          "value": "2026年12月21日〜23日、露天風呂「季節の香り湯」"
        },
        {
          "label": "所在地",
          "value": "愛知県岡崎市庄司田1丁目14-14"
        }
      ]
    },
    {
      "type": "h2",
      "text": "ゆず湯は12月21日から3日間、露天風呂「季節の香り湯」で"
    },
    {
      "type": "p",
      "text": "集まったゆずが使われる「ゆず湯」の開催期間は、2026年12月21日（月）から12月23日（水）までの3日間です。会場は露天風呂の「季節の香り湯」で、冬至（2026年は12月22日）を真ん中に挟む日程になっています。冬至にゆず湯に入る習慣は、季節の節目に香りのよい湯で温まる日本の風習として親しまれてきました。自宅の浴槽では一度に使い切れない量のゆずも、広い露天風呂では香りを楽しむための大切な材料になります。ゆずを譲る側は招待券で後日ゆっくり入浴でき、訪れる側は地域の実りで香る湯を楽しめる、双方に返りのある仕組みです。"
    },
    {
      "type": "table",
      "caption": "ゆず募集からゆず湯までの流れ（ナカシロ公式発表）",
      "head": [
        "日程",
        "内容",
        "場所・条件"
      ],
      "rows": [
        [
          "2026年12月14日〜20日",
          "ゆずの募集",
          "フロントで受付。3kg以上で招待券1枚"
        ],
        [
          "2026年12月21日〜23日",
          "ゆず湯の開催",
          "露天風呂「季節の香り湯」"
        ],
        [
          "2027年2月末まで",
          "招待券の有効期限",
          "全日入泉招待券として利用可能"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "2020年から7年目、昨年は約80kgが集まった地域の取り組み"
    },
    {
      "type": "p",
      "text": "地域からゆずを募ってゆず湯に活用する取り組みは、2020年から毎年続けられ、今年で7年目を迎えます。昨年は、品種も大きさもさまざまなゆずが約80kg集まったと発表されています。楽の湯では「お風呂から地域をあたためる」をテーマに、持続可能な銭湯を目指す「サステナブロ®」の取り組みを進めており、行政や地域団体、企業と連携した健康増進や地域活性化の活動を展開してきました。今回のゆず募集もその一環で、地域資源の有効活用と、季節の文化を楽しむ機会づくりが目的とされています。おかざき楽の湯は2007年1月に創業した施設で、岡崎警察署と連携した交通安全フェア（12月25日まで開催中）に続く、地域連携の催しが年末に重なります。"
    },
    {
      "type": "h2",
      "text": "ゆずがある人は20日までに、ない人は21日からのゆず湯へ"
    },
    {
      "type": "p",
      "text": "日程の使い分けがポイントです。自宅にゆずが余っている人は、12月20日までの募集期間に3kg以上をまとめてフロントへ持ち込み、招待券を受け取ってください。ゆずがない人は、12月21日から23日のゆず湯そのものを楽しみに訪れる計画が向きます。招待券の有効期限は2027年2月末までなので、年末の混雑を避けて年明けに使う楽しみ方もできます。岡崎市や近隣に住む人は、庭の実りの行き先と冬至の入浴計画を一度に決められる機会です。訪れたら、サ印帳にも押印して冬至の記録を残してください。"
    }
  ],
  "caution": "ゆずの状態（変色など）によっては受け取りできない場合があります。特典は3kg以上で一律1枚、持ち込みは1人1回限りです。募集・開催の内容は変更になる場合があるため、訪問前に公式サイトで最新情報を確認してください。",
  "action": "庭にゆずがある人は12月20日までに3kg以上をフロントへ持ち込み、招待券を受け取りましょう。ゆず湯を楽しみたい人は12月21日から23日の開催日に合わせて訪問計画を立ててください。",
  "sources": [
    {
      "label": "株式会社ナカシロ プレスリリース「ゆず湯のゆず、譲ってください！お礼は、お風呂で。」（PR TIMES、2026年12月11日）",
      "url": "https://prtimes.jp/main/html/rd/p/000000147.000134252.html"
    },
    {
      "label": "大庭園露天風呂 おかざき楽の湯 公式サイト",
      "url": "https://rakunoyu.com/okazaki/"
    }
  ],
  "sourcesCheckedAt": "2026-12-13",
  "heroAlt": "おかざき楽の湯のゆず募集とゆず湯の開催を伝えるタイトルカード"
},
{
  "slug": "kamakura-hotel-tea-sauna-winter-2027",
  "searchTitle": "KAMAKURA HOTELの貸切茶室サウナ｜宿泊者限定、2027年1月1日〜2月28日は3,000円から",
  "status": "published",
  "category": "event",
  "title": "新年は鎌倉で緑茶ロウリュのサウナ初め！ KAMAKURA HOTEL「貸切茶室サウナ」が2027年1月・2月は3,000円から、宿泊者限定",
  "lead": "神奈川県鎌倉市の「KAMAKURA HOTEL」が、2027年1月1日から2月28日まで、宿泊者限定の「貸切茶室サウナ」を通常5,000円からのところ3,000円からの特別料金で提供します。お茶をテーマにした完全貸切制のプライベートサウナです。湘南レーベル株式会社の公式発表で整理します。",
  "publishedAt": "2026-12-13",
  "updatedAt": "2026-12-13",
  "prefecture": "神奈川県",
  "facilityIds": [
    "si-kanagawa-9852"
  ],
  "eventEndDate": "2027-02-28",
  "points": [
    "実施期間は2027年1月1日から2月28日まで。対象はKAMAKURA HOTELの宿泊者限定",
    "利用料金は通常5,000円〜のところ、期間限定で3,000円〜。差額は2,000円からになる",
    "サウナは「お茶」がテーマの完全貸切制。茶室を思わせる空間で、選び抜いた緑茶を使ったロウリュを楽しめる",
    "予約は公式サイトからの宿泊予約時にオプションとして選択するか、電話（0467-55-5380）での直接予約も可能",
    "所在地は神奈川県鎌倉市御成町12-27。朝食はおむすびと漬物、味噌汁の和朝食で、テイクアウトにも対応する"
  ],
  "body": [
    {
      "type": "p",
      "text": "株式会社DDグループの連結子会社である湘南レーベル株式会社（本社：神奈川県藤沢市）は2026年12月9日、運営する「KAMAKURA HOTEL」で、2027年1月1日（金）から2月28日（日）までの期間、宿泊者限定で「貸切茶室サウナ」を特別料金で提供する冬季限定企画を発表しました。通常の利用料金は5,000円からですが、期間中は3,000円からで利用できます。新年の鎌倉散策の後に、お茶の香りに包まれる貸切サウナで温まる滞在を提案する企画です。年末のうちに年明けの宿泊計画を立てる人にとって、料金と期間がはっきりした案内になっています。"
    },
    {
      "type": "h2",
      "text": "茶室を思わせる完全貸切制、ロウリュは厳選した緑茶"
    },
    {
      "type": "p",
      "text": "KAMAKURA HOTELのサウナは、「お茶」をテーマにした完全貸切制のプライベートサウナです。茶室を思わせる落ち着いた空間で、サウナのために選び抜いた緑茶をロウリュに使用し、室内にはお茶の香りが広がります。完全貸切制のため、周囲を気にすることなく自分たちだけのペースで過ごせる点が特徴と案内されています。大浴場型のサウナとは違い、予約した組だけが使う形式なので、初めて貸切サウナを使う人でも時間の使い方を自分たちで決められます。緑茶の香りという、このホテルならではのテーマがロウリュの水にまで一貫している点が、通常の貸切サウナとの違いです。"
    },
    {
      "type": "factbox",
      "title": "KAMAKURA HOTEL 貸切茶室サウナ冬季企画の概要（湘南レーベル公式発表）",
      "rows": [
        {
          "label": "実施期間",
          "value": "2027年1月1日〜2月28日"
        },
        {
          "label": "利用料金",
          "value": "通常5,000円〜 → 期間限定3,000円〜"
        },
        {
          "label": "対象",
          "value": "KAMAKURA HOTELの宿泊者限定"
        },
        {
          "label": "予約方法",
          "value": "公式サイトの宿泊予約時にオプション選択、または電話 0467-55-5380"
        }
      ]
    },
    {
      "type": "h2",
      "text": "予約は宿泊予約時のオプションか電話で、対象は宿泊者のみ"
    },
    {
      "type": "p",
      "text": "予約方法は2通りです。公式サイトから宿泊を予約する際に、オプションとして貸切茶室サウナを選択する方法と、電話（0467-55-5380）で直接予約する方法があります。対象はあくまで宿泊者限定で、日帰りでのサウナのみの利用はこの企画には含まれません。料金は「3,000円から」という表記で、条件によって金額が変わる可能性があるため、予約時に総額を確認しておくことが大切です。期間は2027年1月1日から2月28日までの2か月間で、週末や連休は宿泊自体の予約も早めに埋まることが考えられます。サウナ初めを新年の計画に入れるなら、宿泊とサウナのオプションを同時に押さえる進め方が確実です。"
    },
    {
      "type": "table",
      "caption": "貸切茶室サウナの通常料金と期間限定料金（湘南レーベル公式発表）",
      "head": [
        "区分",
        "料金",
        "備考"
      ],
      "rows": [
        [
          "通常",
          "5,000円〜",
          "宿泊者向け貸切茶室サウナ"
        ],
        [
          "2027年1月1日〜2月28日",
          "3,000円〜",
          "冬季限定企画・宿泊者限定"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "抹茶体験のバーと和朝食、館内でも「お茶」と鎌倉を楽しむ滞在に"
    },
    {
      "type": "p",
      "text": "館内の過ごし方も発表で紹介されています。「KAMAKURA BAR」では、自分で抹茶を点てる体験のほか、日本酒や鎌倉食材を使ったお新香、ピクルスなどのつまみが用意され、銘酒の飲み比べも楽しめます。朝食は、季節の具材のおむすびと漬物、味噌汁を組み合わせた和朝食で、テイクアウトにも対応します。ホテルのコンセプトは「古都・鎌倉の伝統と現代を発信するホテル」で、鎌倉の歴史や文化に精通したスタッフが滞在をサポートすると案内されています。サウナだけでなく、バーと朝食まで含めて「お茶と鎌倉」で統一された滞在設計が、この企画の土台です。所在地は神奈川県鎌倉市御成町12-27です。"
    },
    {
      "type": "h2",
      "text": "新年の宿泊計画は、サウナのオプションまで一緒に押さえる"
    },
    {
      "type": "p",
      "text": "この企画を使うコツは、宿泊予約とサウナ予約を分けずに同時に済ませることです。公式サイトの予約時にオプションを選べば、到着後に空き枠を探す必要がありません。冬の鎌倉は散策で体が冷えやすく、夕方に貸切サウナで温まってからバーで抹茶や日本酒を楽しみ、翌朝は和朝食で締める流れが組み立てやすい季節です。料金が下がるのは2027年2月28日までなので、1月・2月の宿泊を考えている人は期間内に日程を置いてください。訪れたら、サ印帳にも押印して新年のサウナ初めを記録しましょう。"
    }
  ],
  "caution": "対象は宿泊者限定で、料金は「3,000円から」の表記です。条件で金額が変わる場合があるため、予約時に総額と利用時間を確認してください。内容は変更になる場合があるため、公式サイトで最新情報を確認してください。",
  "action": "2027年1月・2月に鎌倉への宿泊を計画する人は、公式サイトの宿泊予約と同時に貸切茶室サウナのオプションも選択し、特別料金の期間内にサウナ初めを組み込みましょう。",
  "sources": [
    {
      "label": "湘南レーベル株式会社（DDグループ）プレスリリース「新年は鎌倉でサウナ初め。宿泊者限定『貸切茶室サウナ』を期間限定3,000円～で提供」（PR TIMES、2026年12月9日）",
      "url": "https://prtimes.jp/main/html/rd/p/000001789.000007303.html"
    }
  ],
  "statusNote": "出典は運営会社の公式プレスリリース1件のみ（単独出典）",
  "sourcesCheckedAt": "2026-12-13",
  "heroAlt": "KAMAKURA HOTELの貸切茶室サウナ冬季限定企画を伝えるタイトルカード"
},
{
  "slug": "sengenyu-ekoda-renewal-open-2026",
  "searchTitle": "浅間湯（江古田の銭湯）がリニューアル｜2026年12月12日オープン、セルフロウリュ対応のサウナ",
  "status": "published",
  "category": "renewal",
  "title": "約100年の江古田の銭湯が復活！ 浅間湯、12月12日にリニューアルオープン――メトス製ヒーターでセルフロウリュ、クラウドファンディングは181人・168万円",
  "lead": "東京都練馬区江古田の銭湯「浅間湯（せんげんゆ）」が、事業承継と大規模改装を経て2026年12月12日にリニューアルオープンしました。サウナにはメトス製の電気ヒーターを導入してセルフロウリュに対応し、改装費を募ったクラウドファンディングには181人から1,680,010円が集まりました。合同会社OFURO WORKSの公式発表と運営者の報告で整理します。",
  "publishedAt": "2026-12-13",
  "updatedAt": "2026-12-13",
  "prefecture": "東京都",
  "facilityIds": [
    "manual-tokyo-sengenyu-ekoda"
  ],
  "points": [
    "リニューアルオープンは2026年12月12日。前日の12月11日にプレオープンを実施した（運営者の活動報告）",
    "浅間湯は1927年（昭和2年）開業で約100年の歴史を持つ。所在地は東京都練馬区栄町38-3",
    "サウナにはメトス製の電気サウナヒーターを新たに導入し、セルフロウリュに対応。外観・ロビー・脱衣所も刷新された",
    "クラウドファンディングは2026年11月30日に終了し、181人から1,680,010円（目標100万円の168％）が集まった",
    "事業承継は東京都公衆浴場承継マッチング事業を通じて成立。運営は合同会社OFURO WORKS（代表社員：宮井康太郎）"
  ],
  "body": [
    {
      "type": "p",
      "text": "東京都練馬区江古田の銭湯「浅間湯（せんげんゆ）」が2026年12月12日、リニューアルオープンしました。運営者の活動報告では、12月11日（金）にプレオープン、12月12日（土）にグランドオープンという日程が案内されています。浅間湯は1927年（昭和2年）に開業し、約100年にわたり地域に親しまれてきた銭湯です。前経営者は3代目で、ご家族の高齢化や設備の老朽化により今後の営業継続が難しい状況にあり、廃業も検討されていました。事業を引き継いだ合同会社OFURO WORKS（代表社員：宮井康太郎）が一時休業のうえ大規模改装を行い、約100年の歴史を次の世代へつなぐ形で営業を再開しました。所在地は東京都練馬区栄町38-3です。"
    },
    {
      "type": "h2",
      "text": "承継の決め手は東京都のマッチング事業、担い手講座の修了生が引き継いだ"
    },
    {
      "type": "p",
      "text": "事業承継は、東京都と東京都公衆浴場業生活衛生同業組合が連携して進める「東京都公衆浴場承継マッチング事業」を通じて成立しました。宮井氏は近隣地域で育ち、2021年に同組合主催の「銭湯の担い手養成講座」を受講・修了したうえでマッチングに応募し、浅間湯とのマッチングが成立したと発表されています。発表では、東京都内の銭湯が2015年末の628軒から2025年末の417軒へ、10年間で211軒（約34％）減少したという東京都の公表数字も引用され、後継者不足に悩む銭湯と新たに銭湯経営を志す人材をつなぐ取り組みの一例として位置づけられています。組合の副理事長は、入念な準備をしチャンスを待っていた方だけが事業承継の権利を得られるとコメントしています。"
    },
    {
      "type": "factbox",
      "title": "浅間湯 リニューアルの概要（OFURO WORKS公式発表・運営者報告）",
      "rows": [
        {
          "label": "リニューアルオープン",
          "value": "2026年12月12日（前日11日にプレオープン）"
        },
        {
          "label": "開業",
          "value": "1927年（昭和2年）。約100年の歴史を持つ銭湯"
        },
        {
          "label": "所在地",
          "value": "東京都練馬区栄町38-3"
        },
        {
          "label": "運営",
          "value": "合同会社OFURO WORKS（代表社員：宮井康太郎）。東京都公衆浴場承継マッチング事業で事業承継"
        }
      ]
    },
    {
      "type": "h2",
      "text": "サウナはメトス製電気ヒーターでセルフロウリュ対応、タイル絵とたぬきは残した"
    },
    {
      "type": "p",
      "text": "改装では、外観・ロビー・脱衣所・サウナを中心に設備と空間が刷新されました。外観は街並みに調和する落ち着いたデザインへ、ロビーや脱衣所は木の温もりを感じられる空間へと生まれ変わります。サウナにはメトス製の電気サウナヒーターが新たに導入され、セルフロウリュにも対応します。一方で、昔ながらの面影が残る浴室、「家族愛」をテーマに描かれたオリジナルのタイル絵、店先で長年お客様を迎えてきた信楽焼のたぬきなど、浅間湯ならではの象徴は大切に残されました。新しくするものと変わらず守るものを両立させる方針が、改装の軸として発表されています。"
    },
    {
      "type": "table",
      "caption": "浅間湯のリニューアルで変わるもの・残るもの（OFURO WORKS公式発表）",
      "head": [
        "区分",
        "内容",
        "備考"
      ],
      "rows": [
        [
          "刷新",
          "外観・ロビー・脱衣所・サウナ",
          "サウナはメトス製電気ヒーター導入・セルフロウリュ対応"
        ],
        [
          "継承",
          "浴室の面影・タイル絵・信楽焼のたぬき",
          "「家族愛」がテーマのタイル絵など"
        ],
        [
          "新設",
          "新ロゴ・公式キャラクター",
          "日本大学芸術学部との産学連携で制作"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "クラウドファンディングは181人・1,680,010円、日芸生がロゴとキャラクターを制作"
    },
    {
      "type": "p",
      "text": "改装費の一部を募ったクラウドファンディングは、CAMPFIREで2026年11月1日に募集を開始し、11月30日に終了しました。結果は支援者181人、支援総額1,680,010円で、目標金額100万円に対して168％の達成です。リターンにはオリジナルTシャツやタオルのほか、リニューアルオープン前の浴室やバックヤードを見学・撮影できる特別ツアーも用意されました。あわせて、近隣の日本大学芸術学部との産学連携では、デザイン学科の学生が新しいロゴと公式キャラクターを制作しました。キャラクターのモチーフは店先の信楽焼のたぬきで、ロゴはたぬきの「変身」の煙と湯気を重ねたデザインです。今後は店舗の暖簾やシャッターのデザインも学生とともに制作していく予定とされています。"
    },
    {
      "type": "h2",
      "text": "生まれ変わった浅間湯へ、料金と営業日は公式SNSで確かめてから"
    },
    {
      "type": "p",
      "text": "リニューアル直後の浅間湯は、長年の常連と初めて訪れる人の双方で混み合うことが予想されます。入浴料金やサウナの利用条件、営業日・営業時間の最新情報は、施設の公式SNSなどの案内で出かける前に確かめてください。江古田は日本大学芸術学部をはじめ大学が集まる学生の街でもあり、産学連携をきっかけに若い世代が銭湯に足を運ぶ流れも期待されています。約100年続いた銭湯が事業承継で残る事例は多くありません。訪れたら、サ印帳にも押印して、生まれ変わった浅間湯の最初の記録を残してください。"
    }
  ],
  "caution": "リニューアルオープン日は運営者の活動報告に基づきます。入浴料金・サウナ利用条件・営業時間は変更になる場合があるため、訪問前に施設の公式案内で最新情報を確認してください。",
  "action": "江古田方面へ行く機会があれば、公式案内で営業日と料金を確かめてから新生・浅間湯を訪れ、セルフロウリュ対応のサウナと残されたタイル絵を見比べてみましょう。",
  "sources": [
    {
      "label": "合同会社OFURO WORKS プレスリリース「約100年続く江古田の銭湯『浅間湯』を事業承継。2026年12月にリニューアルオープン」（PR TIMES、2026年10月22日）",
      "url": "https://prtimes.jp/main/html/rd/p/000000001.000193047.html"
    },
    {
      "label": "浅間湯 CAMPFIRE活動報告「ご支援頂きありがとうございました！」（プレオープン12月11日・グランドオープン12月12日の案内）",
      "url": "https://camp-fire.jp/projects/985962/view/activities/921514"
    }
  ],
  "sourcesCheckedAt": "2026-12-13",
  "heroAlt": "江古田の銭湯・浅間湯のリニューアルオープンを伝えるタイトルカード"
},
{
  "slug": "ooarai-sauna-terrace-opening-2027",
  "searchTitle": "大洗サウナテラス（大洗パークホテル）のオープン｜2027年5月14日予定、日帰り平日2,500円",
  "status": "published",
  "category": "opening",
  "title": "客船気分で巡るサウナが大洗に！ 大洗サウナテラス、2027年5月14日オープン――サウナ3種・水風呂3種、日帰り平日2,500円で手ぶらOK",
  "lead": "茨城県大洗町の大洗パークホテル敷地内に、サーマルサウナ施設「大洗サウナテラス」が2027年5月14日にオープン予定です。1961年に客船をイメージして造られたレストラン棟「松濤」を再生し、趣向の異なるサウナ3種と水風呂3種を巡る施設になります。利用特典付きの24時間ステイプランの販売が始まった株式会社リロバケーションズの公式発表で整理します。",
  "publishedAt": "2026-12-14",
  "updatedAt": "2026-12-14",
  "prefecture": "茨城県",
  "facilityIds": [
    "si-7208"
  ],
  "points": [
    "開業予定は2027年5月14日。場所は大洗パークホテル（茨城県東茨城郡大洗町）の敷地内で、1961年築のレストラン棟「松濤」を再生する",
    "サウナは3種（メイン＝オートロウリュ＋オート熱波のフィンランド式高温ドライ／ASEMA＝屋外車両型・セルフロウリュ／イグルー＝セルフロウリュ対応の高温ミスト）、水風呂もチラー付き・温冷浴槽・樽型立ち水風呂の3種",
    "日帰りは3時間制で平日2,500円／土日祝2,900円（税込）。レンタル水着・タオル・ドリンク・軽食が料金に含まれ、営業時間は10:00〜22:00（最終入館21:00）、宿泊者専用時間は7:00〜10:00",
    "外気浴はインフィニティチェア18席の2階テラスと1階ガーデン。サウナテラスの利用特典が付いた24時間ステイプランの販売が発表と同時に始まった"
  ],
  "body": [
    {
      "type": "p",
      "text": "株式会社リロバケーションズは2026年12月10日、同社が運営する大洗パークホテル（茨城県東茨城郡大洗町）の敷地内に、サーマルサウナ施設「大洗サウナテラス」が2027年5月14日にオープン予定であると発表しました。あわせて、サウナテラスの利用特典が付いた24時間ステイプランの販売も開始されています。施設は、1961年に客船をイメージして造られ、地域に親しまれてきたレストラン棟「松濤（しょうとう）」を再生したもので、オールインクルーシブ型のサウナ施設として整備されます。かつての面影を残す上層甲板（アッパーデッキ）は外気浴テラスとなり、サウナや水風呂、カフェラウンジを船旅のように巡る体験がうたわれています。"
    },
    {
      "type": "h2",
      "text": "サウナは3種、水風呂も3種――趣向の違う熱と冷たさを巡る"
    },
    {
      "type": "p",
      "text": "サウナは3種類です。メインサウナは、オートロウリュとオート熱波を備えたフィンランド式の高温ドライサウナで、室内から眺めを楽しめる造りです。ASEMAサウナは屋外に設置された車両型の高温ドライサウナで、セルフロウリュが楽しめます。イグルーサウナは北欧のイグルーをイメージした高温ミストサウナで、こちらもセルフロウリュに対応します。水風呂も、チラー付き水風呂、季節によって温度が変わる温冷浴槽、樽型立ち水風呂の3種類が用意されます。外気浴は、インフィニティチェア18席を備えた2階テラスと、松林を抜ける風を感じられる1階ガーデンに加え、屋内の内気浴スペースも設けられます。"
    },
    {
      "type": "factbox",
      "title": "大洗サウナテラス 施設概要（リロバケーションズ公式発表）",
      "rows": [
        {
          "label": "開業予定",
          "value": "2027年5月14日"
        },
        {
          "label": "所在地",
          "value": "茨城県東茨城郡大洗町（大洗パークホテル敷地内）"
        },
        {
          "label": "営業時間",
          "value": "10:00〜22:00（日帰り利用／最終入館21:00）。宿泊者専用時間は7:00〜10:00"
        },
        {
          "label": "日帰り料金",
          "value": "3時間制。平日2,500円／土日祝2,900円（税込、レンタル水着・タオル・ドリンク・軽食含む）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "日帰りは3時間制・平日2,500円、水着もドリンクも込みの手ぶら設計"
    },
    {
      "type": "p",
      "text": "日帰り利用は3時間制で、料金は平日2,500円、土日祝2,900円（いずれも税込）です。水着やタオル、カフェラウンジでのドリンク・軽食まで利用料金に含まれているため、手ぶらで立ち寄れる設計になっています。営業時間は10:00から22:00まで（最終入館21:00）で、宿泊者は7:00から10:00の宿泊者専用時間も利用でき、宿泊期間中は何度でも時間制限なく利用可能と案内されています。今回販売が始まった宿泊プランでは、サウナテラスに加えてホテルの食事や温泉も楽しみながら、最大24時間のリゾートステイができるとされています。なお、発表では記載内容は予定であり変更となる場合がある旨も明記されています。"
    },
    {
      "type": "table",
      "caption": "大洗サウナテラスのサウナ3種（リロバケーションズ公式発表）",
      "head": [
        "サウナ",
        "形式",
        "特徴"
      ],
      "rows": [
        [
          "メインサウナ",
          "フィンランド式・高温ドライ",
          "オートロウリュとオート熱波を完備"
        ],
        [
          "ASEMAサウナ",
          "屋外車両型・高温ドライ",
          "セルフロウリュを楽しめる"
        ],
        [
          "イグルーサウナ",
          "高温ミスト",
          "北欧のイグルーがモチーフ。セルフロウリュ対応"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "1961年のレストラン棟「松濤」を再生、船旅のような外気浴へ"
    },
    {
      "type": "p",
      "text": "再生されるレストラン棟「松濤」は、1961年に客船をイメージして造られた建物です。発表では、かつての面影を残すアッパーデッキ（上層甲板）を外気浴テラスとして活かし、趣向の異なるサウナや水風呂、カフェラウンジを備えることで、豪華客船で旅をするようなととのい体験を目指すと説明されています。運営するリロバケーションズは、「ゆとりろ」「風雅」「天翠」などのリゾートホテル・旅館を全国約40施設展開するグループで、大洗パークホテルもその運営施設です。海に近い大洗という立地で、ホテルの温泉と新しいサウナ施設を組み合わせた滞在型の提案が、開業に向けた軸になっています。"
    },
    {
      "type": "h2",
      "text": "開業は2027年5月14日、先行する24時間ステイプランで予定を押さえる"
    },
    {
      "type": "p",
      "text": "開業予定日は2027年5月14日で、宿泊対象期間も同日からと案内されています。開業までにはまだ時間があるため、料金や設備などの記載内容が変更になる可能性も発表文に明記されています。最新の情報は大洗パークホテルの公式サイト（サウナ特設ページ）で確かめてください。大洗方面への旅を計画する際は、開業後にサ印帳の対象施設である大洗パークホテルとあわせて訪れる楽しみも増えそうです。客船をモチーフにした再生建築と、3種のサウナ・3種の水風呂を巡る設計が、開業時にどう仕上がるか注目されます。"
    }
  ],
  "caution": "開業予定日・料金・設備は2026年12月10日時点の公式発表に基づく予定情報で、変更となる場合があります。訪問・予約の前に施設の公式案内で最新情報を確認してください。",
  "action": "2027年5月の大洗旅行を考えるなら、公式サイトで24時間ステイプランと開業スケジュールを確認し、大洗パークホテルの温泉と新しいサウナテラスの両方を巡る計画を立ててみましょう。",
  "sources": [
    {
      "label": "株式会社リロバケーションズ プレスリリース「客船をモチーフにしたサウナ施設が茨城・大洗に誕生！3種のサウナを巡る24時間ステイプラン販売開始」（PR TIMES、2026年12月10日）",
      "url": "https://prtimes.jp/main/html/rd/p/000000765.000010207.html"
    },
    {
      "label": "大洗パークホテル公式サイト サウナ特設ページ",
      "url": "https://www.ooarai.co.jp/sauna"
    }
  ],
  "sourcesCheckedAt": "2026-12-14",
  "heroAlt": "大洗パークホテル敷地内に開業予定の大洗サウナテラスを伝えるタイトルカード"
},
{
  "slug": "rakuten-stay-villa-furano-opening-2026",
  "searchTitle": "Rakuten STAY VILLA 富良野のオープン｜2026年12月10日、サウナ付き客室あり、1室39,600円から",
  "status": "published",
  "category": "opening",
  "title": "全室100平米超のヴィラにサウナ付き客室！ Rakuten STAY VILLA 富良野、12月10日にグランドオープン――道内3施設目、1室39,600円から",
  "lead": "楽天ステイ株式会社は2026年12月10日、北海道富良野市中御料にヴィラ型宿泊施設「Rakuten STAY VILLA 富良野」をグランドオープンしました。全18室すべて100平米以上・定員8〜10名で、一部の客室にはサウナ・水風呂・外気浴スペースが設置されています。楽天グループの公式プレスリリースで整理します。",
  "publishedAt": "2026-12-14",
  "updatedAt": "2026-12-14",
  "prefecture": "北海道",
  "facilityIds": [
    "manual-hokkaido-rakuten-stay-villa-furano"
  ],
  "points": [
    "グランドオープンは2026年12月10日で、宿泊受入開始も同日。北海道内では3施設目、全18室のヴィラ型宿泊施設",
    "全室100平米以上・定員8〜10名。2階建てメゾネット17室（うち15室は1棟貸し切り）とフラットタイプ1室で構成される",
    "一部の客室にジェットバス・サウナ・水風呂・外気浴スペースを設置。サウナ付き客室の数は公式発表に明記されていない",
    "宿泊料金は1室1泊39,600円〜（H type、税・手配手数料込）。チェックイン15時／チェックアウト10時。富良野スキー場まで車で約5分、JR富良野駅から車で約10分",
    "ドッグフレンドリールームは2室で、1室あたり合計2頭まで愛犬と宿泊できる"
  ],
  "body": [
    {
      "type": "p",
      "text": "楽天グループ株式会社の宿泊施設ブランド「Rakuten STAY」を運営する楽天ステイ株式会社は2026年12月10日、北海道富良野市中御料に「Rakuten STAY VILLA 富良野」をグランドオープンしました。北海道内では3施設目となるヴィラ型の宿泊施設で、宿泊受入も同日から始まっています。予約は「Rakuten STAY」公式サイトや公式アプリ、楽天トラベルのほか、提携する宿泊予約サイトで受け付けています。富良野の自然に囲まれた閑静なエリアに建ち、富良野スキー場まで車で約5分という立地から、ウインタースポーツや観光の拠点としても案内されています。"
    },
    {
      "type": "h2",
      "text": "全室100平米以上・定員8〜10名、一部の客室にサウナと水風呂"
    },
    {
      "type": "p",
      "text": "客室は全18室で、2階建てメゾネットタイプ17室（うち15室は1棟貸し切り）と、3世代でも利用しやすいフラットタイプ1室で構成されます。全室100平米以上・定員8〜10名の造りで、窓を多く設けた室内や、リビング・ダイニングとつながる屋根付きテラスから富良野の自然を楽しめます。各室にはキッチン、広々とした浴室、大画面で投影できるプロジェクターが備わり、一部の客室にはジェットバスやサウナ、水風呂、外気浴スペースなどが設置されています。サウナ付き客室の数やタイプは公式発表に明記されていないため、サウナ目的で予約する場合は特設ページや予約サイトで客室ごとの設備を確かめる必要があります。チェックインとチェックアウトは共用棟のタブレット端末で手続きし、客室の扉はスマートロック対応で、非対面で入退室できます。"
    },
    {
      "type": "factbox",
      "title": "Rakuten STAY VILLA 富良野 施設概要（楽天公式発表）",
      "rows": [
        {
          "label": "グランドオープン",
          "value": "2026年12月10日（宿泊受入開始も同日）"
        },
        {
          "label": "所在地",
          "value": "北海道富良野市中御料"
        },
        {
          "label": "客室数",
          "value": "全18室（メゾネット17室・フラット1室）。全室100平米以上・定員8〜10名"
        },
        {
          "label": "宿泊料金",
          "value": "1室1泊39,600円〜（H type、税・手配手数料込）。チェックイン15時／チェックアウト10時"
        }
      ]
    },
    {
      "type": "h2",
      "text": "料金は1室39,600円から、スキー場まで車で約5分の拠点立地"
    },
    {
      "type": "p",
      "text": "宿泊料金は客室タイプごとに設定され、最も手頃なH type（定員8名・約111平米）が1室1泊39,600円から、A type（定員8名・約124平米）が52,800円からなどとなっています（いずれも税・手配手数料込、時期や予約サイトにより変動）。アクセスはJR富良野駅から車で約10分、旭川空港から車で約60分、新千歳空港から車で約120分で、富良野スキー場までは車で約5分です。全室に屋根付きのビルトインガレージがあり、客室の玄関にはスキー板・スノーボード用の壁付けラックやウェアとグローブを掛けるスペースも備わるなど、雪の日の滞在を前提にした工夫が発表されています。駐車場は1室1台です。"
    },
    {
      "type": "table",
      "caption": "客室タイプの例（楽天公式発表、1室1泊・税・手配手数料込）",
      "head": [
        "タイプ",
        "定員・面積",
        "料金"
      ],
      "rows": [
        [
          "A type",
          "8名・約124平米",
          "52,800円〜"
        ],
        [
          "C type",
          "10名・約106平米",
          "44,000円〜"
        ],
        [
          "H type",
          "8名・約111平米",
          "39,600円〜"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "愛犬と泊まれる部屋は2室、食事は道産食材のセットから選ぶ"
    },
    {
      "type": "p",
      "text": "小型犬から大型犬まで、1室あたり合計2頭まで愛犬と宿泊できるドッグフレンドリールームが2室あり、ケージやペット用ベッドなどの常備品に加え、客室専用のドッグランと吹き抜けの中庭が用意されています。食事付きプランでは、富良野市の企業「北の恵」と連携した道産食材のメニューが提供され、夕食は「かにの白味噌バター鍋＆おばんざいセット」など3種類、朝食は洋朝食と和朝食の2種類から選べます。浴室には中富良野町のラベンダー畑「ファーム富田」のバスパウダーが用意されるなど、富良野らしい滞在の要素が発表文の随所に並びます。"
    },
    {
      "type": "h2",
      "text": "サウナ付き客室は予約前に設備の確認を、冬の富良野の新しい拠点に"
    },
    {
      "type": "p",
      "text": "Rakuten STAYは全国に約60施設を展開するブランドで、富良野の新施設は道内3施設目です。グループで泊まれる大面積のヴィラに、一部の客室とはいえサウナ・水風呂・外気浴まで備わる選択肢が加わった点が、サウナ好きにとっての注目点です。料金や設備は発表日現在の情報で、最新の内容と異なる場合があると発表文にも注記されています。予約の際は公式の特設ページで、サウナ付き客室の有無と最新の料金を確かめてから申し込んでください。冬の富良野でスキーとサウナを組み合わせる旅の拠点として、選択肢が一つ増えました。"
    }
  ],
  "caution": "サウナ・水風呂・外気浴スペースは一部の客室のみの設置で、対象客室は公式発表に明記されていません。料金は時期・予約サイトで変動するため、予約前に公式特設ページで最新情報を確認してください。",
  "action": "富良野へのグループ旅行を計画するなら、公式特設ページでサウナ付き客室のタイプと料金を確かめ、スキー場まで車で約5分の立地を活かした滞在を組んでみましょう。",
  "sources": [
    {
      "label": "楽天グループ株式会社・楽天ステイ株式会社 プレスリリース「楽天ステイ、北海道富良野市に道内3施設目となる『Rakuten STAY VILLA 富良野』をグランドオープン」（2026年12月10日）",
      "url": "https://corp.rakuten.co.jp/news/press/2026/1210_01.html"
    },
    {
      "label": "「Rakuten STAY VILLA 富良野」特設ページ（楽天ステイ公式）",
      "url": "https://stay.rakuten.co.jp/villa/furano/"
    }
  ],
  "sourcesCheckedAt": "2026-12-14",
  "heroAlt": "富良野市にグランドオープンしたRakuten STAY VILLA 富良野を伝えるタイトルカード"
},
{
  "slug": "karinnoyu-countdown-aufguss-2026",
  "searchTitle": "おふろcafé かりんの湯の年末年始の営業｜大晦日は翌朝5時まで、23時30分からカウントダウンアウフグース",
  "status": "published",
  "category": "event",
  "title": "熱波で年越し！ おふろcafé かりんの湯、大晦日は翌朝5時まで営業――カウントダウンアウフグースは23時30分から、深夜料金は2,000円",
  "lead": "千葉県香取市のおふろcafé かりんの湯は、2026年12月31日の大晦日に翌朝5時まで営業し、23時30分からカウントダウンアウフグースを開催します。会場はサウナガーデンの男女共用サウナで、館内着または水着で参加できます。施設公式のお知らせで当日の流れを整理します。",
  "publishedAt": "2026-12-14",
  "updatedAt": "2026-12-14",
  "prefecture": "千葉県",
  "facilityIds": [
    "st-chiba-1781"
  ],
  "statusNote": "出典は施設公式お知らせの単独出典です。",
  "points": [
    "カウントダウンアウフグースは2026年12月31日23:30〜2027年1月1日0:30。会場はサウナガーデンの男女共用サウナで、館内着または水着を着用して参加する",
    "大晦日の営業時間は12月31日7:00〜翌1月1日5:00、最終入館は翌1月1日4:00",
    "12月31日は年末特別料金での営業で、24:00以降の利用には入館料に加えて深夜料金2,000円がかかる",
    "所在地は千葉県香取市西田部1-1（農園リゾート THE FARM内）。施設は年越しのあとの香取神宮への初詣も案内している"
  ],
  "body": [
    {
      "type": "p",
      "text": "農園リゾート THE FARM（千葉県香取市）内のおふろcafé かりんの湯は、2026年12月10日付の公式お知らせで、大晦日の特別営業とカウントダウンアウフグースの開催を発表しました。大晦日の営業は12月31日7:00から翌2027年1月1日5:00までで、サウナで年を越し、新年最初の温泉までゆっくり楽しめる一夜として案内されています。目玉は23:30から翌0:30まで行われるカウントダウンアウフグースで、2026年最後の熱波で「サウナ納め」をしたあと、その場でカウントダウンを迎え、年が明けたら新年最初の「ととのい初め」を楽しむ構成です。毎年好評の企画として紹介されています。"
    },
    {
      "type": "h2",
      "text": "カウントダウンアウフグースは23時30分から、会場は男女共用サウナ"
    },
    {
      "type": "p",
      "text": "カウントダウンアウフグースの開催時間は、2026年12月31日23:30から2027年1月1日0:30までです。会場はサウナガーデンの男女共用サウナで、館内着または水着を着用して参加します。男女共用のため、友人や家族と一緒に年越しの熱波を受けられるのがこのイベントの特徴です。公式お知らせでは、年越しのあとに香取神宮へ初詣に出かける過ごし方も提案されています。香取神宮は全国の香取神社の総本社で、鹿島神宮・息栖神社とともに「東国三社」の一社として知られ、施設のある香取市内から初詣に向かえる案内になっています。"
    },
    {
      "type": "factbox",
      "title": "かりんの湯 大晦日営業とカウントダウンアウフグース（施設公式お知らせ）",
      "rows": [
        {
          "label": "開催日時",
          "value": "2026年12月31日23:30〜2027年1月1日0:30"
        },
        {
          "label": "会場",
          "value": "おふろcafé かりんの湯 サウナガーデン・男女共用サウナ"
        },
        {
          "label": "大晦日の営業時間",
          "value": "12月31日7:00〜翌1月1日5:00（最終入館は翌4:00）"
        },
        {
          "label": "深夜料金",
          "value": "24:00以降の利用は入館料＋深夜料金2,000円（12月31日は年末特別料金）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "大晦日は翌朝5時まで営業、最終入館は翌4時"
    },
    {
      "type": "p",
      "text": "大晦日当日の営業時間は7:00から翌朝5:00までで、最終入館は翌1月1日4:00です。通常営業とは異なる年末特別料金での営業となり、24:00以降の利用には入館料に加えて深夜料金2,000円がかかります。年越しを館内で過ごす計画の場合は、入館のタイミングと深夜料金の発生時刻を先に押さえておくと当日の計算がしやすくなります。イベントの時間帯は深夜にまたがるため、帰りの交通手段や、館内で朝まで過ごすかどうかも含めて、無理のない計画を立てることが大切です。体調に合わせて休憩と水分補給を取りながら、年越しの熱波を楽しんでください。"
    },
    {
      "type": "table",
      "caption": "大晦日から元日の流れ（施設公式お知らせ）",
      "head": [
        "時刻",
        "内容",
        "備考"
      ],
      "rows": [
        [
          "12月31日 7:00",
          "大晦日営業の開始",
          "年末特別料金での営業"
        ],
        [
          "12月31日 23:30〜翌0:30",
          "カウントダウンアウフグース",
          "男女共用サウナ、館内着または水着着用"
        ],
        [
          "翌1月1日 4:00",
          "最終入館",
          "24:00以降は深夜料金2,000円が加算"
        ],
        [
          "翌1月1日 5:00",
          "営業終了",
          "年越し後は香取神宮への初詣も案内"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "参加は館内着か水着で、年越しのあとは香取神宮へ初詣も"
    },
    {
      "type": "p",
      "text": "男女共用サウナでは館内着または水着の着用が必要です。友人や家族と一緒に参加できる形のため、年越しをサウナで過ごしたいグループにも向いた企画です。施設の所在地は千葉県香取市西田部1-1で、農園リゾート THE FARM内にあります。公式お知らせでは、熱波とともに新年を迎えたあと、香取神宮への初詣をきっかけに東国三社を巡る年始のお出かけも提案されています。深夜の移動になる場合は、事前に交通手段と安全な帰り方を確認しておきましょう。当日の営業内容や料金は変更になる場合があるため、出かける前に施設の公式案内で最新情報を確かめてください。"
    },
    {
      "type": "h2",
      "text": "熱波で納めて、熱波で迎える――予約と当日の確認事項"
    },
    {
      "type": "p",
      "text": "「熱波で納めて、熱波で迎える」という施設の呼びかけどおり、サウナ納めとととのい初めを一夜でつなぐのが今回の企画です。参加を考える場合は、まず大晦日の営業時間（7:00〜翌5:00）と最終入館（翌4:00）、24:00以降の深夜料金2,000円の3点を押さえ、館内着か水着の用意と帰りの手段を決めておきましょう。イベントの詳細や当日の案内は施設公式サイトのお知らせで確認できます。2026年の最後の熱波を受けに、香取の農園リゾートへ出かけてみてはいかがでしょうか。サ印帳にも押印して、年越しサウナの記録を残してください。"
    }
  ],
  "caution": "大晦日は年末特別料金での営業です。営業時間・深夜料金・イベント内容は変更になる場合があるため、訪問前に施設の公式案内で最新情報を確認してください。深夜の移動は交通手段と安全を事前に確かめてください。",
  "action": "年越しサウナを計画するなら、公式お知らせで営業時間と深夜料金を確認し、館内着か水着と帰りの手段を用意して、23時30分のカウントダウンアウフグースに合わせて訪れてみましょう。",
  "sources": [
    {
      "label": "おふろcafé かりんの湯 公式お知らせ「熱波で納めて、熱波で迎える。カウントダウンアウフグース開催」（2026年12月10日）",
      "url": "https://www.thefarm.jp/karinnoyu/news/3057/"
    }
  ],
  "sourcesCheckedAt": "2026-12-14",
  "heroAlt": "おふろcafé かりんの湯のカウントダウンアウフグースを伝えるタイトルカード"
},
{
  "slug": "livemax-echigoyuzawa-renewal-2026",
  "searchTitle": "リブマックスリゾート越後湯沢のリニューアル｜2026年12月19日、日帰り温泉開始、バレルサウナ新設",
  "status": "published",
  "category": "renewal",
  "title": "日帰り温泉が12月19日スタート！ リブマックスリゾート越後湯沢がリニューアルオープン――セルフロウリュの新設サウナとバレルサウナで雪見のととのい",
  "lead": "新潟県湯沢町のリブマックスリゾート越後湯沢は、改装工事を終えて2026年12月19日にリニューアルオープンし、同日から日帰り温泉の利用も始まります。セルフロウリュができるサウナが新設され、水風呂と整いスペースも備わりました。男性大浴場にはバレルサウナも新設されています。施設公式のお知らせで変更点を整理します。",
  "publishedAt": "2026-12-15",
  "updatedAt": "2026-12-15",
  "prefecture": "新潟県",
  "facilityIds": [
    "si-107476"
  ],
  "statusNote": "",
  "points": [
    "リニューアルオープンは2026年12月19日。同日から日帰り温泉の利用がスタートする",
    "新設サウナはセルフロウリュが可能で、水風呂と整いスペースを完備。男性大浴場にはバレルサウナも新設された",
    "地域最大級の信楽焼の半露天風呂付き客室や、マンガ読み放題の湯上がり処も新設された",
    "所在地は新潟県南魚沼郡湯沢町湯沢330。電話は025-784-2610"
  ],
  "body": [
    {
      "type": "p",
      "text": "リブマックスリゾート越後湯沢（新潟県南魚沼郡湯沢町）は、館内・客室の改装工事を終え、2026年12月19日にリニューアルオープンしました。施設公式のお知らせによると、今回のリニューアルでは館内・客室ともに大幅に刷新され、あわせて日帰り温泉の利用が12月19日からスタートしました。これまで宿泊中心だった施設に日帰りの選択肢が加わり、スキーや観光の途中に立ち寄る使い方もしやすくなります。湯沢は新幹線の駅から温泉街が近く、冬は雪見の湯めぐりができる土地です。生まれ変わった施設の目玉の一つが、温泉とあわせて楽しめる新設のサウナです。"
    },
    {
      "type": "h2",
      "text": "新設サウナはセルフロウリュ、水風呂と整いスペースを完備"
    },
    {
      "type": "p",
      "text": "リニューアルで新設されたサウナでは、自分でサウナストーンに水をかけるセルフロウリュが楽しめます。水風呂と整いスペースも備わっており、温めて、冷やして、休むという一連の流れを館内で完結できる設計です。改装工事のお知らせでは、男性大浴場にバレルサウナと水風呂を新設する工事が行われたことも案内されていました。樽型のバレルサウナは熱が回りやすい形で知られ、雪国の温泉地で外の冷たい空気とあわせて楽しめるのが魅力です。女性大浴場側には湯上がり処が新設され、入浴後のくつろぎの場所も広がりました。サウナで汗をかいたあとは、湯沢の天然温泉でゆっくり温まる使い方ができます。"
    },
    {
      "type": "factbox",
      "title": "リブマックスリゾート越後湯沢 リニューアルの要点（施設公式お知らせ）",
      "rows": [
        {
          "label": "リニューアルオープン",
          "value": "2026年12月19日"
        },
        {
          "label": "日帰り温泉",
          "value": "12月19日からスタート"
        },
        {
          "label": "新設サウナ",
          "value": "セルフロウリュ可能、水風呂・整いスペース完備"
        },
        {
          "label": "所在地",
          "value": "新潟県南魚沼郡湯沢町湯沢330"
        },
        {
          "label": "電話",
          "value": "025-784-2610"
        }
      ]
    },
    {
      "type": "h2",
      "text": "半露天風呂付き客室とマンガ湯上がり処、館内の楽しみも大幅増"
    },
    {
      "type": "p",
      "text": "客室側では、地域最大級とうたう信楽焼の半露天風呂付き客室が用意され、プライベートな空間で越後の天然温泉を楽しめるようになりました。館内の共用部では、マンガ読み放題の湯上がり処が新設されたほか、カラオケやゲームが楽しめるエンターテインメントスペースも整えられています。アメニティや備品のラインアップも見直され、滞在の快適さを上げる工夫が随所に盛り込まれました。日帰り利用の人も、湯上がり処でマンガを読みながら休憩する過ごし方ができます。温泉、サウナ、湯上がりの休憩までを一つの施設でまかなえる構成になった点が、今回のリニューアルの大きな変化です。"
    },
    {
      "type": "h2",
      "text": "大浴場の改修は10月から、工事を終えての再スタート"
    },
    {
      "type": "p",
      "text": "今回のリニューアルに先立ち、施設では10月下旬から大浴場の改修工事が行われていました。工事期間中は女性大浴場の露天風呂が休止され、営業時間も変更されるなど、利用には一部制限がありました。その工事が終わり、12月19日に館内・客室の刷新とあわせてリニューアルオープンを迎えた形です。もともとこの施設は、2025年10月に「湯沢ニューオータニ」からリブマックスリゾート越後湯沢へリブランドオープンした経緯があり、今回の改装はその後の大きな設備更新となります。冬の湯沢はスキー客で温泉街がにぎわう季節です。新しいサウナと日帰り温泉の開始は、宿泊客だけでなく日帰りの湯めぐり客にとっても選択肢が増える知らせです。"
    },
    {
      "type": "table",
      "caption": "リニューアルの主な内容（施設公式お知らせ）",
      "head": [
        "区分",
        "内容",
        "開始"
      ],
      "rows": [
        [
          "日帰り温泉",
          "日帰り入浴の利用を開始",
          "12月19日"
        ],
        [
          "サウナ",
          "セルフロウリュのサウナを新設、水風呂・整いスペース完備",
          "リニューアルオープン時"
        ],
        [
          "男性大浴場",
          "バレルサウナと水風呂を新設",
          "改装工事で実施"
        ],
        [
          "湯上がり処",
          "マンガ読み放題の湯上がり処を新設",
          "リニューアルオープン時"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "雪見の湯めぐりに新しい選択肢、訪問前の確認を"
    },
    {
      "type": "p",
      "text": "越後湯沢は、上越新幹線の越後湯沢駅を中心に温泉街とスキー場が集まる、新潟を代表する温泉地です。リブマックスリゾート越後湯沢のリニューアルで、セルフロウリュのサウナと日帰り温泉がそろい、雪を見ながらの湯めぐりの選択肢が一つ増えました。日帰り利用の料金や受付時間、駐車場の案内は時期によって変わる場合があります。施設公式のお知らせでは、日帰り利用の人は公共の駐車場や公共交通機関の利用を呼びかける案内も出ています。出かける前に公式サイトで最新の営業案内を確認し、冬道の交通状況にも気をつけて訪れてください。サ印帳にも押印して、リニューアル後の初訪問を記録しましょう。"
    }
  ],
  "caution": "日帰り利用の料金・受付時間・営業時間は変更になる場合があります。駐車場は宿泊客が優先のため、日帰り利用では公共交通機関の利用が案内されています。訪問前に施設の公式サイトで最新情報を確認してください。",
  "action": "湯沢方面へ出かけるなら、公式サイトで日帰り温泉の案内を確認し、セルフロウリュの新設サウナと天然温泉をあわせて楽しんでみましょう。",
  "sources": [
    {
      "label": "リブマックスリゾート越後湯沢 公式サイト「リニューアルオープンのお知らせ」ほか公式お知らせ",
      "url": "https://www.livemax-resort.com/niigata/echigoyuzawa/"
    },
    {
      "label": "株式会社リブマックス発表（PR原文配信）「リブマックスリゾート越後湯沢、館内・客室を大幅刷新しリニューアルオープン」",
      "url": "https://www.mapion.co.jp/news/release/000000055.000162689-all/"
    }
  ],
  "sourcesCheckedAt": "2026-12-15",
  "heroAlt": "リブマックスリゾート越後湯沢のリニューアルオープンを伝えるタイトルカード"
},
{
  "slug": "kawayu-senninburo-winter-2026",
  "searchTitle": "川湯温泉の仙人風呂｜2026年12月1日〜2月末、入浴料は無料、水着で入る大露天風呂",
  "status": "published",
  "category": "event",
  "title": "川そのものが湯船！ 川湯温泉の冬の風物詩「仙人風呂」が12月1日にオープン――73℃の源泉を清流で40℃前後に、水着で入る大露天風呂",
  "lead": "和歌山県田辺市本宮町の川湯温泉で、冬の風物詩「仙人風呂」が2026年12月1日にオープンしました。大塔川をせき止めて作る巨大な露天風呂で、期間は2月末まで、入浴料は無料です。川底から湧く73℃の源泉に清流を引き入れて40℃前後に調整する仕組みと、毎週土曜夜の「湯けむり灯篭」を、熊野本宮観光協会と山水館 川湯みどりやの公式案内で整理します。",
  "publishedAt": "2026-12-15",
  "updatedAt": "2026-12-15",
  "prefecture": "和歌山県",
  "facilityIds": [
    "manual-wakayama-kawayu-midoriya"
  ],
  "statusNote": "",
  "points": [
    "仙人風呂の期間は12月から2月末日まで。入浴時間は6:30〜22:00（最終入場21:30）、入浴料は無料",
    "川底から湧く73℃の源泉に大塔川の清流を引き入れて40℃前後に調整する、川をせき止めた大露天風呂",
    "混浴のため水着の着用が必須。毎週土曜の20:00頃〜22:00頃には「湯けむり灯篭」が行われる",
    "駐車場は無料で約36台（仙人風呂より下流約200m）。天候や川・水温の状態により入浴禁止となる場合がある"
  ],
  "body": [
    {
      "type": "p",
      "text": "熊野本宮温泉郷の川湯温泉（和歌山県田辺市本宮町）で、冬の風物詩として知られる「仙人風呂」が2026年12月1日にオープンしました。仙人風呂は、熊野川の支流である大塔川をせき止めて作られる巨大な露天風呂で、川の水量が少なくなる12月から2月だけ姿を現す、全国でも珍しい季節限定の湯船です。1,000人が入れるほどの規模とうたわれ、周囲はよしず張りの囲いだけという開放的な造りで、青空や星空を見上げながら入浴できます。山水館 川湯みどりやの公式案内でも、毎年多くの観光客が訪れる川湯温泉の冬の風物詩として紹介されています。入浴料は無料で、誰でも利用できます。"
    },
    {
      "type": "h2",
      "text": "73℃の源泉と清流を合わせて40℃前後に、湯加減は自然まかせ"
    },
    {
      "type": "p",
      "text": "仙人風呂の仕組みは独特です。川底から湧き出す73℃の源泉に、大塔川の清流を引き入れて、湯温を40℃前後に調整します。自然の恵みが相手のため、その年の川の状態によって湯船の大きさも変わる、野趣あふれる大露天風呂です。湯船に寝そべれば、昼は青空、夜は満点の星空を眺められます。一方で、天候や川・水温の状態によっては入浴禁止となる場合があります。熊野本宮観光協会は、期間中は基本的に無休としつつ、降雨量などにより利用できない場合があると案内しており、荒天のあとは電話で確認してから出かけるよう呼びかけています。当日の開湯状況は同協会ホームページのトップページにある温泉営業状況で確認できます。"
    },
    {
      "type": "factbox",
      "title": "仙人風呂の利用案内（熊野本宮観光協会）",
      "rows": [
        {
          "label": "期間",
          "value": "12月〜2月末日（天候により開湯が遅れる場合あり）"
        },
        {
          "label": "入浴時間",
          "value": "6:30〜22:00（最終入場21:30）"
        },
        {
          "label": "入浴料",
          "value": "無料"
        },
        {
          "label": "湯温の仕組み",
          "value": "川底の源泉73℃に大塔川の清流を引き入れ40℃前後に調整"
        },
        {
          "label": "駐車場",
          "value": "無料・約36台（下流約200m）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "混浴のため水着は必須、石けん・シャンプーは使用禁止"
    },
    {
      "type": "p",
      "text": "仙人風呂は混浴の露天風呂のため、入浴には水着の着用が必須です。熊野本宮観光協会の利用案内では、河川での裸の入浴は避けるよう明記され、水着を持参するよう呼びかけています。川の環境を守るため、石けんやシャンプーの使用は禁止です。飲食も厳禁で、とくにアルコール飲料は危険なため絶対にやめるよう案内されています。体調のすぐれない人や飲酒をした人の入浴は遠慮するよう求められており、お湯には急に入らず、徐々に慣らしながら入ることが注意点として挙げられています。更衣室は用意されています。川湯温泉の宿に泊まる場合も、水着を荷物に入れておくのがおすすめです。"
    },
    {
      "type": "h2",
      "text": "毎週土曜の夜は「湯けむり灯篭」、星空と灯りの一夜"
    },
    {
      "type": "p",
      "text": "期間中の毎週土曜日には、夜のイベント「湯けむり灯篭」が行われます。時間は20:00頃から22:00頃までで、温泉から立ち上る湯気が河原を彩る灯篭に照らされ、幻想的な風景が広がります。夜は温泉街の灯りと星空しか見えない静けさの中で、湯船に寝そべって満点の星空を眺める贅沢な時間が楽しめると案内されています。天候により中止する場合があるため、土曜の夜を狙う場合は当日の状況確認が欠かせません。川湯温泉は熊野本宮大社まで車で10分ほどの場所にあり、世界遺産の熊野古道歩きとあわせて訪れる人も多い温泉地です。冬の熊野詣での締めくくりに、川の湯船で温まる計画を立ててみてはいかがでしょうか。"
    },
    {
      "type": "table",
      "caption": "仙人風呂の基本情報（熊野本宮観光協会・施設公式案内）",
      "head": [
        "項目",
        "内容",
        "備考"
      ],
      "rows": [
        [
          "場所",
          "川湯温泉（大塔川）",
          "和歌山県田辺市本宮町"
        ],
        [
          "期間",
          "12月〜2月末日",
          "天候で開湯が遅れる場合あり"
        ],
        [
          "入浴時間",
          "6:30〜22:00",
          "最終入場21:30"
        ],
        [
          "湯けむり灯篭",
          "毎週土曜20:00頃〜22:00頃",
          "天候により中止の場合あり"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "宿は川湯温泉で、開湯状況は当日に確認を"
    },
    {
      "type": "p",
      "text": "仙人風呂のそばには川湯温泉の宿が集まっています。河原から湧き出る天然温泉が自慢の山水館 川湯みどりやは、大塔川を望む大浴場や河原の露天風呂を持つ宿で、仙人風呂の季節案内も公式サイトで発信しています。所在地は和歌山県田辺市本宮町川湯13、熊野本宮大社まで車で10分です。仙人風呂は自然相手の湯船のため、せっかく訪れても天候次第で入れない日があります。出発前に熊野本宮観光協会のホームページで開湯状況を確認し、水着と防寒の用意をしてから出かけましょう。川そのものが湯船になる冬だけの光景は、サ印帳の記録にも残したくなる一湯です。"
    }
  ],
  "caution": "仙人風呂は天候や川・水温の状態により入浴禁止となる場合があります。混浴のため水着の持参が必須で、石けん・シャンプーは使用できません。訪問前に熊野本宮観光協会の開湯状況を確認してください。",
  "action": "2月末までの期間中に熊野方面へ行くなら、協会サイトで開湯状況を確認し、水着を用意して、土曜夜の湯けむり灯篭に合わせて訪れてみましょう。",
  "sources": [
    {
      "label": "熊野本宮観光協会「仙人風呂」（期間・入浴時間・利用にあたって）",
      "url": "https://www.hongu.jp/onsen/kawayu/senninburo/"
    },
    {
      "label": "山水館 川湯みどりや公式「冬の風物詩『仙人風呂』12/1よりオープン」（2026年11月14日）",
      "url": "https://urashimaresortsandspa.jp/wakayama-kawayumidoriya/news/%e5%86%ac%e3%81%ae%e9%a2%a8%e7%89%a9%e8%a9%a9%e3%80%8c%e4%bb%99%e4%ba%ba%e9%a2%a8%e5%91%82%e3%80%8d12-1%e3%82%88%e3%82%8a%e3%82%aa%e3%83%bc%e3%83%97%e3%83%b3/"
    }
  ],
  "sourcesCheckedAt": "2026-12-15",
  "heroAlt": "川湯温泉の仙人風呂オープンを伝えるタイトルカード"
},
{
  "slug": "mimata-onsen-ururu-opening-2026",
  "searchTitle": "美又温泉うるる（島根・浜田市）のオープン｜2026年12月20日、貸切風呂3室とサウナ",
  "status": "published",
  "category": "opening",
  "title": "「美肌の湯」に待望の新外湯！ 美又温泉うるる、12月20日にオープン――56年の歴史を継ぐ日帰り施設にフィンランド式サウナと貸切風呂3室",
  "lead": "島根県浜田市金城町の美又温泉に、日帰り入浴施設「美又温泉うるる」が2026年12月20日にオープンします。老朽化で閉館した美又温泉国民保養センターの跡地に浜田市が整備した施設で、11月26日に竣工式が行われました。旧施設にはなかった露天風呂やサウナ、貸切風呂が備わります。市の公表資料と竣工の報道で確認できた内容を整理します。",
  "publishedAt": "2026-12-15",
  "updatedAt": "2026-12-15",
  "prefecture": "島根県",
  "facilityIds": [
    "manual-shimane-mimata-ururu"
  ],
  "statusNote": "料金と営業時間の正式発表は未確認のため、本記事では扱っていません。",
  "points": [
    "美又温泉うるるのオープンは2026年12月20日。11月26日に竣工式が行われ、関係者約50人が出席した",
    "前身の美又温泉国民保養センターは56年の歴史を持ち、2026年3月末に老朽化のため閉館。その跡地に総工費約17億円をかけて整備された",
    "旧施設にはなかった露天風呂とサウナが新設され、貸切風呂は3室。うち1室はサウナ付き、1室はバリアフリー仕様",
    "所在地は島根県浜田市金城町追原31番地3。浜田市は年間約7万人の来館を目標に掲げている"
  ],
  "body": [
    {
      "type": "p",
      "text": "「美肌の湯」として知られる島根県浜田市の美又温泉に、新しい日帰り入浴施設「美又温泉うるる」が2026年12月20日にオープンします。美又温泉は、肌がうるおうような泉質で知られ、愛称の「うるる」もそのイメージから名付けられました。施設は浜田市が整備し、2026年11月26日に竣工式が行われ、浜田市の三浦市長をはじめ関係者約50人が出席して完成を祝いました。前身の美又温泉国民保養センターは56年間親しまれた施設でしたが、老朽化のため2026年3月いっぱいで閉館しました。その跡地に、総工費約17億円を投じて建てられたのが「うるる」です。温泉街の玄関口が、約9か月ぶりに新しい姿で戻ってきます。"
    },
    {
      "type": "h2",
      "text": "旧施設にはなかった露天風呂とサウナ、炭酸風呂も新設"
    },
    {
      "type": "p",
      "text": "新しい「うるる」では、広々とした大浴場で源泉かけ流しの湯を楽しめるほか、旧施設にはなかった露天風呂とサウナが新たに備わりました。サウナはフィンランド式と紹介されており、サウナに温泉の水風呂を組み合わせた使い方も案内されています。浴場には炭酸風呂も整えられ、湯の種類が増えました。女湯には、周りを気にせず身支度ができる個室感覚のパウダールームが設けられるなど、美容に関心の高い人を意識した設備が特徴です。木の温もりを感じる待合スペースと、有料の休憩室も用意され、湯上がりにゆっくり過ごせる造りになっています。日帰りの湯めぐりで、温泉とサウナの両方を一か所で楽しめる施設になりました。"
    },
    {
      "type": "factbox",
      "title": "美又温泉うるるの概要（浜田市公表資料・竣工報道）",
      "rows": [
        {
          "label": "オープン",
          "value": "2026年12月20日"
        },
        {
          "label": "所在地",
          "value": "島根県浜田市金城町追原31番地3"
        },
        {
          "label": "整備主体",
          "value": "浜田市（総工費約17億円）"
        },
        {
          "label": "主な設備",
          "value": "大浴場、露天風呂、サウナ、炭酸風呂、貸切風呂3室、有料休憩室"
        },
        {
          "label": "前身",
          "value": "美又温泉国民保養センター（2026年3月閉館）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "貸切風呂は3室、サウナ付きとバリアフリー仕様を用意"
    },
    {
      "type": "p",
      "text": "家族やグループで使える貸切風呂は3室あります。内訳は、バリアフリーに配慮した貸切風呂、落ち着いた和室を備えた貸切風呂、そしてサウナを独り占めできる貸切風呂で、用途に合わせて選べる構成です。車椅子でも使いやすいバリアフリー仕様があることで、高齢の家族と一緒の湯めぐりでも選択肢が広がります。また、スマートフォンを使ったデジタル会員サービスも用意され、登録すると貸切風呂の予約や混雑状況の確認ができるほか、入浴料の割引や周遊クーポンなどの特典が案内されています。髙岩綾子館長は、近くのレストランや旅館もあわせて使ってもらい、美又地区全体を盛り上げたいと話しています。"
    },
    {
      "type": "h2",
      "text": "年間約7万人の来館が目標、美肌観光の新しい拠点に"
    },
    {
      "type": "p",
      "text": "浜田市は「うるる」の年間来館者数について約7万人を目標に掲げています。美又温泉は、保湿成分を含む泉質が売りで、肌に悩む人にも選ばれてきた温泉地です。市は美肌観光の拠点としてこの施設を位置づけており、温泉街の旅館や周辺の飲食店とあわせた周遊が期待されています。一方で、飲食や物販を担う併設施設については、運営事業者がまだ決まっていないと報じられています。入浴料や営業時間の正式な案内は、本記事の確認時点では公表を確認できていません。12月20日のオープンが近づいたら、浜田市の発表で最新の案内を確かめてから出かけてください。"
    },
    {
      "type": "table",
      "caption": "旧施設と「うるる」の違い（公表資料・報道）",
      "head": [
        "項目",
        "美又温泉国民保養センター",
        "美又温泉うるる"
      ],
      "rows": [
        [
          "開館・閉館",
          "56年間営業、2026年3月閉館",
          "2026年12月20日オープン"
        ],
        [
          "露天風呂",
          "なし",
          "あり"
        ],
        [
          "サウナ",
          "なし",
          "フィンランド式サウナを新設"
        ],
        [
          "貸切風呂",
          "案内なし",
          "3室（サウナ付き・バリアフリー含む）"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "山あいの温泉街へ、オープン日は12月20日"
    },
    {
      "type": "p",
      "text": "美又温泉は、浜田市中心部から車で約30分の山あいにあります。温泉街には旅館が点在し、共同の入浴施設も複数あるため、「うるる」を起点に湯めぐりを組み立てることもできます。新施設のオープンは、コロナ禍で落ち込んだ温泉街のにぎわいを取り戻すきっかけとしても期待されています。冬の山陰旅行の予定がある人は、12月20日以降の日程で、できたばかりの外湯とサウナを体験してみてはいかがでしょうか。料金や営業時間は浜田市の公式発表で確認のうえ、サ印帳にも押印して開業初年度の記録を残しましょう。"
    }
  ],
  "caution": "入浴料・営業時間・定休日は、本記事の確認時点で正式発表を確認できていません。併設の商業施設は運営事業者が未定と報じられています。訪問前に浜田市の公式発表で最新情報を確認してください。",
  "action": "12月20日以降に浜田方面へ行くなら、浜田市の発表で料金と営業時間を確認し、新しい外湯「うるる」で温泉とサウナをあわせて楽しんでみましょう。",
  "sources": [
    {
      "label": "浜田市「美又温泉うるる」整備に関する公表資料（浜田市公式）",
      "url": "https://www.city.hamada.shimane.jp/www/contents/1786521854127/simple/bosyuuyoukou.pdf"
    },
    {
      "label": "浜田市公式サイト（市の発表窓口）",
      "url": "https://www.city.hamada.shimane.jp/"
    }
  ],
  "sourcesCheckedAt": "2026-12-15",
  "heroAlt": "美又温泉うるるのオープンを伝えるタイトルカード"
},
{
  "action": "12月22日か26日に富士山麓へ行くなら、営業時間の違いを確認したうえで、パノラマ風呂のゆず湯と1階のサウナを組み合わせた1日を組んでみましょう。",
  "body": [
    {
      "text": "富士山の麓、山梨県鳴沢村の標高1,000mに位置する日帰り温泉「富士眺望の湯ゆらり」で、2026年12月22日（火）の冬至と12月26日（土）の「風呂の日」の2日限定で、変わり風呂「ゆず湯」が開催されます。運営する富士観光開発株式会社が12月14日に発表した内容です。ゆず湯の会場になるのは、雄大な富士山を一望できる名物の「パノラマ風呂」。湯面に浮かぶ鮮やかな黄色のゆずと、眼前に広がる富士山の絶景を同時に楽しめる、この時期・この場所でしか味わえない湯浴みです。空気が澄み渡る12月は、雪化粧をまとった富士山が最も美しく見える季節のひとつと案内されています。年の瀬の締めくくりに、標高1,000mの澄んだ空気の中で2026年の疲れをリセットする、そんな2日間になりそうです。",
      "type": "p"
    },
    {
      "text": "開催は冬至と風呂の日の2日だけ、営業時間は日ごとに違う",
      "type": "h2"
    },
    {
      "text": "開催日は2026年12月22日（火・冬至）と12月26日（土・風呂の日）の2日間です。営業時間は日によって異なり、22日は10時から21時まで（最終入館20時）、26日は10時から22時まで（最終入館21時）となっています。冬至は平日の火曜日、風呂の日は土曜日なので、仕事帰りに寄るなら26日の方が1時間長く営業します。どちらに行く場合も最終入館の時刻を過ぎると入れないため、到着時刻には余裕を持ちたいところです。ゆず湯が楽しめるのはパノラマ風呂で、開催はこの2日限りです。日程を逃すと来年まで待つことになるため、富士山麓へのドライブを計画している人は、この2日間に合わせて予定を組むのがおすすめです。",
      "type": "p"
    },
    {
      "rows": [
        {
          "label": "開催日",
          "value": "2026年12月22日（火・冬至）、12月26日（土・風呂の日）"
        },
        {
          "label": "会場",
          "value": "パノラマ風呂"
        },
        {
          "label": "営業時間",
          "value": "12月22日 10:00〜21:00（最終入館20:00）／12月26日 10:00〜22:00（最終入館21:00）"
        },
        {
          "label": "所在地",
          "value": "山梨県南都留郡鳴沢村8532-5（標高1,000m）"
        },
        {
          "label": "風呂の種類",
          "value": "全16種類（霊峰露天風呂、パノラマ風呂、洞窟風呂、炭酸泉、サウナほか）"
        }
      ],
      "title": "富士眺望の湯ゆらり「ゆず湯」開催概要（富士観光開発の公式発表）",
      "type": "factbox"
    },
    {
      "text": "全16種類の風呂、1階にはサウナと炭酸泉も",
      "type": "h2"
    },
    {
      "text": "「ゆらり」は、富士山を眺めながら浸かれる霊峰露天風呂やパノラマ風呂のほか、炭酸泉や洞窟風呂など全16種類のお風呂が揃う日帰り温泉施設です。1階には霊峰露天風呂、霊峰湧水風呂、洞窟風呂、香り風呂、蒸し風呂に加えてサウナと炭酸泉があり、2階に高見風呂とパノラマ風呂、3階には幸福の石風呂や桧風呂など6種の貸切風呂と迎賓風呂が並びます。泉質はカルシウム・マグネシウム・ナトリウム―硫酸塩・塩化物温泉（弱アルカリ性低張性低温泉）です。ゆず湯のパノラマ風呂だけでなく、サウナで汗を流してから露天で富士山を眺める、といった組み立てもできます。館内には地元山梨の食材を使った料理が味わえるお食事処「ふじざくら」や、SL列車が食事を運ぶ個室のお食事処「お狩場」、ボディリフレッシュルーム「おあしす」、無料休憩室と有料休憩室もあり、湯上がりにゆっくり過ごせる造りです。",
      "type": "p"
    },
    {
      "text": "「冬至にゆず湯に入ると風邪を引かない」言い伝えの湯",
      "type": "h2"
    },
    {
      "text": "古くから日本では「冬至にゆず湯に入ると風邪を引かない」と言い伝えられ、邪気を払い無病息災を願う風習として親しまれてきました。冬至は1年で最も昼が短い日で、昔の暦ではここから再び日が長くなる節目とされてきた日です。ゆらりの発表でも、年の瀬が迫る12月下旬に、爽やかなゆずの香りと富士山の絶景に包まれながら、2026年一年の疲れをじっくり癒せると案内されています。ゆずの香りは湯気と一緒に立ちのぼるため、湯船に浸かりながら深呼吸するだけでも季節感が増します。サウナーの目線で言えば、ゆず湯は温泉側の楽しみですが、同じ館内にサウナと水風呂代わりの湧水風呂があるため、温泉とサウナを交互に楽しむ1日にできます。冬至の夕方は日が短く、夕景から夜景へ移る富士山を湯船から眺められる時間帯でもあります。",
      "type": "p"
    },
    {
      "text": "アクセスは河口湖ICから約10分、バスなら河口湖駅から約20分",
      "type": "h2"
    },
    {
      "text": "所在地は山梨県南都留郡鳴沢村8532-5です。車では、中央道の河口湖ICで降りて国道139号線を富士宮・本栖方面へ進み、約10分で到着します。新宿方面からは大月JCT経由で河口湖方面へ向かうルートが案内されています。電車とバスの場合は、富士急行線の河口湖駅から本栖湖方面行きバスに約20分乗り、「富士緑の休暇村前」で下車します。バスタ新宿から河口湖駅までは高速バスでおよそ1時間45分です。標高1,000mの山あいの施設のため、12月下旬は路面の凍結や積雪に備え、車の場合は冬用タイヤやチェーンの準備を公式のアクセス案内とあわせて確認してから出かけてください。2日間とも週末・祝日ではないため、混雑は比較的穏やかと見込まれますが、冬至当日は夕方の時間帯に来館が集中する可能性があります。",
      "type": "p"
    },
    {
      "caption": "ゆず湯2日間の営業時間（富士観光開発の公式発表）",
      "head": [
        "日付",
        "曜日・行事",
        "営業時間",
        "最終入館"
      ],
      "rows": [
        [
          "2026年12月22日",
          "火曜日・冬至",
          "10:00〜21:00",
          "20:00"
        ],
        [
          "2026年12月26日",
          "土曜日・風呂の日",
          "10:00〜22:00",
          "21:00"
        ]
      ],
      "type": "table"
    }
  ],
  "category": "event",
  "caution": "入館料は富士観光開発の発表ページでは確認できていません。料金や当日の混雑状況は、施設の公式サイトで確認してから出かけてください。標高1,000mのため、冬季は路面状況にも注意が必要です。",
  "facilityIds": [
    "st-yamanashi-386"
  ],
  "heroAlt": "富士眺望の湯ゆらりのゆず湯開催を伝えるタイトルカード",
  "lead": "山梨県鳴沢村の標高1,000mにある日帰り温泉「富士眺望の湯ゆらり」で、2026年12月22日（冬至）と12月26日（風呂の日）の2日限定で、変わり風呂「ゆず湯」が開催されます。名物のパノラマ風呂がゆず湯になる特別な2日間を、運営する富士観光開発の公式発表で確認しました。",
  "points": [
    "ゆず湯の開催は2026年12月22日（火・冬至）と12月26日（土・風呂の日）の2日限定。会場は富士山を一望できる「パノラマ風呂」",
    "営業時間は日によって異なり、12月22日は10時から21時（最終入館20時）、12月26日は10時から22時（最終入館21時）",
    "施設は標高1,000mに位置し、霊峰露天風呂や洞窟風呂、炭酸泉、サウナなど全16種類の風呂が揃う",
    "所在地は山梨県南都留郡鳴沢村8532-5。河口湖駅から本栖湖方面行きバスで約20分、「富士緑の休暇村前」下車"
  ],
  "prefecture": "山梨県",
  "publishedAt": "2026-12-16",
  "slug": "fuji-yurari-yuzu-toji-2026",
  "searchTitle": "富士眺望の湯ゆらりのゆず湯｜2026年12月22日と26日の2日限定、パノラマ風呂",
  "sources": [
    {
      "label": "富士観光開発「富士眺望の湯ゆらりにて12月22日・26日限定で『ゆず湯』を開催」（運営会社の公式発表、2026年12月14日）",
      "url": "https://www.fujikanko.co.jp/newsrelease/4202"
    },
    {
      "label": "富士眺望の湯ゆらり 公式サイト",
      "url": "https://www.fuji-yurari.jp/"
    }
  ],
  "sourcesCheckedAt": "2026-12-16",
  "status": "published",
  "title": "標高1,000mで富士山とゆず湯！ 富士眺望の湯ゆらり、冬至の12月22日と風呂の日の26日に2日限定開催――パノラマ風呂が黄色に染まる",
  "updatedAt": "2026-12-16"
},
{
  "action": "倉敷方面へ行く機会があれば、完成した8アップデートを体験し、2027年春のオートロウリュ導入前に現在のサウナの記録を残しておきましょう。",
  "body": [
    {
      "text": "岡山県倉敷市の総合温浴施設「瀬戸大橋温泉 やま幸」が、2026年の総括を発表しました。運営する山本幸株式会社によると、1年間を通じて順次進めてきた全館リニューアルプロジェクト「Re-Born 2026」で掲げた「8つの優しさアップデート」がすべて形になり、集大成を迎えたとのことです。プロジェクトのコンセプトは「愉しみにつかる」。子ども連れの家族から一人客、サウナファンまで、多様なライフスタイルに寄り添う「優しさ」を1年かけてひとつずつ形にしてきた取り組みです。そして発表は2026年で終わらず、2027年春に向けてオートロウリュやガッシングシャワーの導入をはじめとするサウナリニューアルプロジェクトの始動もあわせて予告されました。温浴施設が1年単位の計画で進化を公表する例は珍しく、来春のサウナ改装まで含めて追える施設として注目です。",
      "type": "p"
    },
    {
      "text": "完成した8アップデート：漫画は3,000冊から8,000冊へ",
      "type": "h2"
    },
    {
      "text": "完成した8つのアップデートは次のとおりです。おひとり様専用ラウンジ席の増設、外気浴の「ととのい椅子」増設、生絞りオレンジジュース自販機の導入、漫画・雑誌ライブラリーの拡充、ゲームコーナーの刷新、子供風呂の「あひる風呂」への進化、キッズコーナーの全面刷新、そして「サウナ飯」とサウナドリンクの開発です。数字で目を引くのは漫画・雑誌で、3,000冊から8,000冊へと2倍以上に増え、地域の温浴施設として最大級のスケールと案内されています。ととのい椅子の増設は大浴場と露天風呂エリアが対象で、サウナ人気の高まりを受けた対応です。湯上がりの水分・ビタミン補給として、その場でオレンジを搾る自販機も稼働を始めました。サウナ飯では塩分と旨味を追求した特製「とり飯」と「石焼麻婆豆腐飯」、新サウナドリンク「モンボ（モンスターボックス）」の提供が始まっています。",
      "type": "p"
    },
    {
      "rows": [
        {
          "label": "休憩",
          "value": "おひとり様専用ラウンジ席の増設、キッズコーナーの全面刷新"
        },
        {
          "label": "サウナ周辺",
          "value": "ととのい椅子の増設（大浴場・露天風呂エリア）"
        },
        {
          "label": "飲食",
          "value": "生絞りオレンジジュース自販機、サウナ飯「とり飯」「石焼麻婆豆腐飯」、サウナドリンク「モンボ」"
        },
        {
          "label": "読み物",
          "value": "漫画・雑誌ライブラリー 3,000冊→8,000冊"
        },
        {
          "label": "遊び",
          "value": "ゲームコーナー刷新、あひる風呂（アヒル1,126羽、7月後半）"
        }
      ],
      "title": "瀬戸大橋温泉 やま幸「Re-Born 2026」完成8項目（山本幸のプレスリリース）",
      "type": "factbox"
    },
    {
      "text": "あひる風呂は1,126羽、子どもが自分から湯船へ",
      "type": "h2"
    },
    {
      "text": "8項目の中で最も写真映えするのが「あひる風呂」です。7月後半、女性大浴場内の「子供風呂」に1,126羽のアヒルを浮かべる期間限定イベントが開かれ、小さな子どもが自発的にお風呂に入りたくなる「夏のワクワク体験」として提供されました。広報担当の岸本氏は、あひる風呂で子どもの弾ける笑顔に出会えたことが大きな励みになったとコメントしています。ゲームコーナーは昔ながらの雰囲気を残しつつ体験型ゲームへ刷新され、キッズコーナーは見守りやすいコンパクトな空間として再整備されました。家族連れ向けの3項目（あひる風呂、ゲーム、キッズコーナー）と、一人客向けのラウンジ席、サウナー向けのととのい椅子とサウナ飯という配分で、客層ごとに「優しさ」を割り当てた構成が見て取れます。1年かけて順次導入したため、常連客は来るたびに何かが変わっている状態が続いたことになります。",
      "type": "p"
    },
    {
      "text": "2027年春のサウナリニューアルは6項目、目玉はオートロウリュ",
      "type": "h2"
    },
    {
      "text": "2027年春に向けて準備が進むサウナリニューアルは6項目です。男性サウナへのオートロウリュ導入、男女浴室へのガッシングシャワー設置、サウナグッズの販売開始、アウフグースイベントの開催、館内装飾のリニューアル、女性浴室への高級シャワーヘッドと高級ドライヤーの導入が並びます。オートロウリュはサウナストーンに自動で水が注がれ、蒸気で発汗を促す本格システムと説明されています。ガッシングシャワーは頭上の桶から、ひもを引くと一気に大量の水を浴びられる冷水装置で、水風呂とは違う形のクールダウンが加わります。アウフグースは熱波師がタオルでアロマの蒸気を仰ぐパフォーマンスイベントで、順次開催の予定です。具体的な開始日は発表では示されていないため、春の続報を待つ必要がありますが、ととのい椅子の増設に続いてサウナ本体へ投資が移る流れは明確です。",
      "type": "p"
    },
    {
      "text": "営業は10時から23時30分、定休日は毎月第2火曜日",
      "type": "h2"
    },
    {
      "text": "瀬戸大橋温泉 やま幸の所在地は岡山県倉敷市下庄140-1で、営業時間は10時から23時30分、定休日は毎月第2火曜日です。運営は山本幸株式会社で、同じ敷地には別館のいけす料理店とホテルやま幸もあります。2026年の8アップデートはすでに全て利用できる状態のため、年末年始の帰省や旅行で倉敷方面へ行く人は、8,000冊の漫画ライブラリーや新しいサウナ飯を今すぐ体験できます。2027年春のサウナリニューアルが始まると、工事に伴う利用制限が出る可能性もあります。オートロウリュ導入前の現在のサウナを記録しておきたい人は、春までに一度訪ねておくと、改装前後の違いを比べられます。最新の運営状況は施設の公式サイトで確認してから出かけてください。",
      "type": "p"
    },
    {
      "caption": "2027年春サウナリニューアルの予告6項目（山本幸のプレスリリース）",
      "head": [
        "項目",
        "内容",
        "対象"
      ],
      "rows": [
        [
          "オートロウリュ",
          "サウナストーンへ自動で注水する本格システム",
          "男性サウナ"
        ],
        [
          "ガッシングシャワー",
          "ひもを引くと大量の水を一気に浴びる冷水装置",
          "男女浴室"
        ],
        [
          "サウナグッズ販売",
          "サウナハット等の関連アイテム",
          "館内"
        ],
        [
          "アウフグース",
          "熱波師によるアロマ蒸気のパフォーマンス",
          "順次開催"
        ],
        [
          "館内装飾",
          "暖簾・インテリアを和モダンへ刷新",
          "館内"
        ],
        [
          "シャワーヘッド・ドライヤー",
          "高品質な美容設備の導入",
          "女性浴室"
        ]
      ],
      "type": "table"
    }
  ],
  "category": "renewal",
  "caution": "2027年春のサウナリニューアルについて、具体的な開始日や工事期間は発表されていません。訪問前に施設の公式サイトで最新の運営状況を確認してください。",
  "facilityIds": [
    "st-okayama-3642"
  ],
  "heroAlt": "瀬戸大橋温泉やま幸のリニューアル完成を伝えるタイトルカード",
  "lead": "岡山県倉敷市の総合温浴施設「瀬戸大橋温泉 やま幸」で、2026年の1年間をかけて進めてきた全館リニューアルプロジェクト「Re-Born 2026」の全8アップデートが完成しました。さらに2027年春には、男性サウナへのオートロウリュ導入など6項目のサウナリニューアルが始動します。運営する山本幸株式会社のプレスリリースで確認しました。",
  "points": [
    "「Re-Born 2026」の8アップデートが全て完成。漫画・雑誌ライブラリーは3,000冊から8,000冊へ拡充され、ととのい椅子の増設や生絞りオレンジジュース自販機の導入も含まれる",
    "7月後半の「あひる風呂」では女性大浴場の子供風呂に1,126羽のアヒルを浮かべた",
    "2027年春のサウナリニューアルは6項目。男性サウナへのオートロウリュ、男女浴室へのガッシングシャワー、アウフグース開催、サウナグッズ販売などが準備中",
    "営業時間は10時から23時30分、定休日は毎月第2火曜日。所在地は岡山県倉敷市下庄140-1"
  ],
  "prefecture": "岡山県",
  "publishedAt": "2026-12-16",
  "slug": "yamakou-reborn-2026-sauna-2027",
  "searchTitle": "瀬戸大橋温泉 やま幸のリニューアル「Re-Born 2026」｜全8項目が完成、2027年春にオートロウリュ導入",
  "sources": [
    {
      "label": "山本幸株式会社プレスリリース「瀬戸大橋温泉やま幸『Re-Born 2026』の全8つのアップデートが順次完成」（PR TIMES、2026年12月8日配信）",
      "url": "https://prtimes.jp/main/html/rd/p/000000014.000178590.html"
    },
    {
      "label": "瀬戸大橋温泉 やま幸 公式サイト（運営：山本幸株式会社）",
      "url": "https://s-yamakou.co.jp/"
    }
  ],
  "sourcesCheckedAt": "2026-12-16",
  "status": "published",
  "title": "漫画8,000冊・あひる1,126羽！ 瀬戸大橋温泉やま幸「Re-Born 2026」全8アップデートが完成――2027年春はオートロウリュ導入のサウナ改装へ",
  "updatedAt": "2026-12-16"
},
{
  "action": "年末に秩父方面へ行くなら、13時か19時の背中流しに合わせて入館し、熱波カレンダーも入館直後に確かめてみましょう。",
  "body": [
    {
      "text": "埼玉県横瀬町の秩父湯元 武甲温泉が、年末の1週間に特別な催しを開きます。「感謝のおもてなし週間」は2026年12月25日（金）から31日（木）までの7日間、温泉総選挙2026でONSEN CHICHIBU（秩父温泉郷）が「おもてなし部門」1位になったことを記念して実施されるものです。運営する株式会社温泉道場（株式会社ONDOホールディングス傘下）が12月15日に発表しました。温泉総選挙は2016年から旅して日本プロジェクトが主催し、環境省・内閣府・総務省・経済産業省・観光庁の5省庁が後援する国民参加型の温泉地活性化プロジェクトで、応援投票の結果でランキングが決まります。その「おもてなし部門」で1位になった秩父温泉郷の一角として、武甲温泉が「おもてなし」をそのまま体験の形にしたのが今回の週間です。用意されるのは、三助による背中流し、おもてなし熱波、泥パックの3つです。",
      "type": "p"
    },
    {
      "text": "三助の背中流しは毎日13時と19時、男性浴室で復活",
      "type": "h2"
    },
    {
      "text": "目玉のひとつが「三助による背中流しのおもてなし」です。三助とは、お風呂で客の背中を流す仕事のことで、かつての銭湯や温泉場にいた専門の職です。武甲温泉ではこの三助が復活し、12月25日から31日までの期間中毎日、13時からと19時からの2回、男性浴室で背中流しが受けられます。1日2回・7日間で計14回の実施枠があり、昼の湯と夜の湯のどちらでも体験できる時刻設定です。背中は自分の手が届きにくい場所で、人に流してもらう感覚はセルフの入浴では得られないものです。実施場所は男性浴室のみのため、女性は対象外となりますが、代わりに男女浴室の両方で提供される泥パックが用意されています。年末の帰省や秩父観光の途中で立ち寄るなら、13時か19時に合わせて入館すると背中流しの時間に重なります。",
      "type": "p"
    },
    {
      "rows": [
        {
          "label": "期間",
          "value": "2026年12月25日（金）〜12月31日（木）"
        },
        {
          "label": "きっかけ",
          "value": "温泉総選挙2026で秩父温泉郷が「おもてなし部門」1位"
        },
        {
          "label": "三助の背中流し",
          "value": "期間中毎日13:00〜／19:00〜、男性浴室"
        },
        {
          "label": "おもてなし熱波",
          "value": "男性サウナ室、時刻は館内の熱波カレンダーで確認。熱波後は横瀬産の冷たいお茶"
        },
        {
          "label": "泥パック",
          "value": "12月25日〜31日、男女浴室"
        }
      ],
      "title": "武甲温泉「感謝のおもてなし週間」概要（温泉道場のプレスリリース）",
      "type": "factbox"
    },
    {
      "text": "おもてなし熱波の後は、横瀬産の冷たいお茶でクールダウン",
      "type": "h2"
    },
    {
      "text": "サウナー向けの目玉は「おもてなし熱波」です。1年間の感謝を込めた特別な熱波が男性サウナ室で提供され、熱波の後には地元・横瀬産の冷たいお茶でクールダウンしてくつろげるという構成です。熱波の実施時刻は固定されておらず、館内の熱波カレンダーで確認する形のため、受けたい人は入館時にカレンダーを最初に確かめるのが確実です。武甲温泉は武甲山の麓、横瀬川沿いにある温浴施設で、緑に囲まれた露天風呂やジェットバス、サウナを備えています。熱波でしっかり温まった後に冷たいお茶で喉を潤し、露天で秩父の冬の空気に当たる流れは、この週間のためだけの組み立てです。お茶が横瀬産という地元密着の選び方も、「おもてなし部門」1位の温泉地らしい細部と言えます。熱波カレンダーは日によって時刻が変わる可能性があるため、当日の館内案内を見落とさないようにしましょう。",
      "type": "p"
    },
    {
      "text": "泥パックは男女浴室で、12月25日から31日まで",
      "type": "h2"
    },
    {
      "text": "3つ目の「おもてなし泥パック」は、12月25日から31日まで男女浴室の両方で提供されます。発表では、余分な皮脂や古い角質をやさしく落とし、しっとりなめらかな肌へ導くミネラルたっぷりの泥パックと紹介されています。背中流しと熱波が男性浴室・男性サウナ室向けであるのに対し、泥パックは女性も体験できる唯一の項目です。年末は帰省や旅行で家族連れの来館が増える時期で、男女それぞれに「おもてなし」が届く構成になっています。武甲温泉には宿泊施設とキャンプ場も併設されているため、秩父・長瀞観光の拠点として泊まりがけで訪ね、この週間の催しを日帰り入浴と組み合わせることもできます。西武鉄道・横瀬駅から徒歩約10分と、電車でもアクセスしやすい立地です。",
      "type": "p"
    },
    {
      "text": "営業は10時から21時、大晦日まで毎日開催",
      "type": "h2"
    },
    {
      "text": "武甲温泉の営業時間は10時から21時で、所在地は埼玉県秩父郡横瀬町横瀬4628-3です。「感謝のおもてなし週間」は大晦日の12月31日まで途切れなく続くため、年内の「サウナ納め」「温泉納め」の行き先として組み込みやすい日程です。背中流しの19時の回を狙うなら、21時の閉館までの残り時間で熱波と泥パックも回れるよう、18時頃までの入館が目安になります。なお、武甲温泉では12月22日まで「ワイン湯治ウィーク」も開催中で、12月下旬の武甲温泉はイベントが途切れない月になっています。入館料や当日の混雑状況は発表では示されていないため、訪問前に施設の公式サイトで最新情報を確認してください。温泉総選挙の結果ページでは、秩父温泉郷の「おもてなし部門」1位もあわせて確認できます。",
      "type": "p"
    },
    {
      "caption": "「感謝のおもてなし週間」の3つのおもてなし（温泉道場のプレスリリース）",
      "head": [
        "内容",
        "日程・時刻",
        "場所"
      ],
      "rows": [
        [
          "三助の背中流し",
          "12月25日〜31日、毎日13:00〜／19:00〜",
          "男性浴室"
        ],
        [
          "おもてなし熱波",
          "期間中、時刻は館内の熱波カレンダーで確認",
          "男性サウナ室"
        ],
        [
          "おもてなし泥パック",
          "12月25日〜31日",
          "男女浴室"
        ]
      ],
      "type": "table"
    }
  ],
  "category": "event",
  "caution": "おもてなし熱波の実施時刻は館内の熱波カレンダーでの確認が必要です。入館料は発表では示されていません。訪問前に施設の公式サイトで最新情報を確認してください。",
  "facilityIds": [
    "si-1435"
  ],
  "heroAlt": "武甲温泉の感謝のおもてなし週間を伝えるタイトルカード",
  "lead": "埼玉県横瀬町の秩父湯元 武甲温泉で、2026年12月25日から31日まで「感謝のおもてなし週間」が実施されます。温泉総選挙2026で秩父温泉郷が「おもてなし部門」1位になったことを記念した催しで、三助による背中流し、おもてなし熱波、泥パックが用意されます。運営する温泉道場のプレスリリースで確認しました。",
  "points": [
    "「感謝のおもてなし週間」は2026年12月25日（金）から31日（木）まで。温泉総選挙2026で秩父温泉郷が「おもてなし部門」1位になった記念の催し",
    "三助による背中流しは期間中毎日13時と19時から、男性浴室で実施。お風呂で客の背中を流す仕事「三助」が武甲温泉で復活する",
    "おもてなし熱波は男性サウナ室で提供され、熱波の後には横瀬産の冷たいお茶でクールダウン。実施時刻は館内の熱波カレンダーで確認する",
    "おもてなし泥パックは12月25日から31日まで男女浴室で提供。施設の営業時間は10時から21時、所在地は埼玉県秩父郡横瀬町横瀬4628-3"
  ],
  "prefecture": "埼玉県",
  "publishedAt": "2026-12-16",
  "slug": "buko-onsen-omotenashi-week-2026",
  "searchTitle": "秩父湯元 武甲温泉の感謝のおもてなし週間｜2026年12月25日〜31日、三助の背中流し",
  "sources": [
    {
      "label": "株式会社ONDOホールディングス／温泉道場プレスリリース「温泉総選挙2026で秩父温泉郷が『おもてなし部門』で1位になったことを記念して、武甲温泉で感謝イベントを実施します」（時事ドットコム配信、2026年12月15日）",
      "url": "https://www.jiji.com/jc/article?k=000001567.000034897&g=prt"
    },
    {
      "label": "秩父湯元 武甲温泉 公式サイト",
      "url": "http://www.buko-onsen.co.jp/"
    }
  ],
  "sourcesCheckedAt": "2026-12-16",
  "status": "published",
  "title": "三助の背中流しが復活！ 武甲温泉「感謝のおもてなし週間」は12月25日から31日まで――おもてなし熱波と泥パックで温泉総選挙1位に感謝",
  "updatedAt": "2026-12-16"
},
{
  "action": "新年の群馬行きを考えているなら、公式サイトからの予約で1,000円引きになる2027年1月4日から3月31日までの期間を狙い、水着を持って水沼ヴィレッジへ向かいましょう。",
  "body": [
    {
      "type": "p",
      "text": "群馬県桐生市の複合型リゾート施設「駅の天然温泉＆サウナの森 水沼ヴィレッジ」が、思わぬ朗報を引っさげて年末を迎えます。運営する株式会社ホットランドネクステージ（株式会社ホットランドホールディングスの連結子会社）が2026年12月16日に発表したところによると、水沼ヴィレッジは2026年12月2日に楽天トラベルが発表した「グランピングが楽しめる高評価の宿ランキング」で第1位を獲得しました。この第1位は、対象期間中に100件以上のクチコミが寄せられた宿泊施設のうち、グランピングテント型の客室を提供するなどの条件を満たした施設を対象に、クチコミの総合評価をもとに集計されたものです。集計日は2026年10月20日、対象期間は2025年10月20日から2026年10月19日までの1年間でした。実際に泊まった人の評価で頂点に立った施設が、その感謝をサウナの割引という形で返すのが今回の発表です。"
    },
    {
      "type": "h2",
      "text": "感謝祭は2027年1月4日から3月31日まで、全5種の日帰りサウナが1,000円引き"
    },
    {
      "type": "p",
      "text": "第1位獲得を記念する「水沼ヴィレッジ感謝祭」は、2027年1月4日（月）から3月31日（水）までの約3か月間開催されます。内容は、水沼ヴィレッジ公式サイトからの予約限定で、全5種類の日帰りサウナを通常料金から1,000円引きで提供するというものです。対象者は、公式サイトから予約し、実施期間中に日帰りサウナを利用するすべてのお客様とされています。割引の単位には注意が必要で、パブリックサウナは1名あたり、プライベートサウナは1組あたり、それぞれ通常料金から1,000円引きとなります。公式サイト以外の経路からの予約では適用されないため、予約は必ず公式サイトから行うことが条件です。年明けから春先までの長い期間が対象なので、年末の混雑を避けて新年のサウナ初めを計画する人にも組み込みやすい日程です。"
    },
    {
      "type": "factbox",
      "title": "水沼ヴィレッジ感謝祭の概要（ホットランドホールディングスのプレスリリース）",
      "rows": [
        {
          "label": "きっかけ",
          "value": "楽天トラベル「グランピングが楽しめる高評価の宿ランキング」第1位（2026年12月2日発表）"
        },
        {
          "label": "実施期間",
          "value": "2027年1月4日（月）〜3月31日（水）"
        },
        {
          "label": "内容",
          "value": "公式サイトからの予約限定で、全5種類の日帰りサウナが通常料金から1,000円引き"
        },
        {
          "label": "対象サウナ",
          "value": "パブリック2種（MUIST・TONTTU）とプライベート3種（MONT BLANC・VIHTA・TAPIO）"
        },
        {
          "label": "所在地",
          "value": "群馬県桐生市黒保根町八木原宮原579-1（わたらせ渓谷鐵道「水沼駅」直結）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "対象はパブリック2種とプライベート3種、水深約2mの水風呂を備えたMUISTも含まれる"
    },
    {
      "type": "p",
      "text": "対象となる5種類の内訳は、パブリックサウナ2種類とプライベートサウナ3種類です。パブリック側は、水深約2mの大型水風呂を備えた「MUIST（ムイスト）」と、本格薪サウナの「TONTTU（トントゥ）」。プライベート側は「MONT BLANC（モンブラン）」「VIHTA（ヴィヒタ）」「TAPIO（タピオ）」の3つです。MUISTについては、土日祝日に90分制と120分制が用意されており、料金表に記載のない90分制も本キャンペーンの対象になると案内されています。プライベートサウナの掲載料金は1〜2名で利用する場合の1組あたりの料金で、3名以上で利用する場合は1名あたりの料金が割安になる仕組みです。いずれのサウナも利用には水着の着用が必要です。水深約2mという数字が示すとおり、MUISTの水風呂は全身をすっぽり浸かれる本格派で、2026年9月に誕生した新しいパブリックサウナです。"
    },
    {
      "type": "h2",
      "text": "駅直結の複合リゾート、2026年はオールインクルーシブ導入と新客室も誕生した"
    },
    {
      "type": "p",
      "text": "水沼ヴィレッジは、わたらせ渓谷鐵道「水沼駅」に直結する天然温泉をはじめ、多彩なサウナ、グランピングやコテージなどの宿泊施設、群馬県産食材を生かした飲食施設がそろう複合型リゾートです。2026年4月には、食事やドリンクなどを宿泊料金に含むオールインクルーシブ形式の宿泊プランを導入し、夕食には群馬県産の上州牛をはじめとした食材を楽しむバーベキューや、地元の食材を生かしたフレンチコースが用意されました。宿泊者向けのフリーラウンジ「TUPA（トゥパ）」では、アルコールを含むドリンクやお菓子、アイスなども楽しめます。さらに2026年9月には、MUISTと、専用のログサウナと浴室を完備し4名でもゆったり過ごせるグランピング客室「ジュピター（Jupiter）」「マーキュリー（Mercury）」が誕生しています。日帰りサウナの割引は、この1年で大きく姿を変えた施設を試す入口にもなります。"
    },
    {
      "type": "h2",
      "text": "クリスマスプランは12月25日まで、1日2組限定で販売中"
    },
    {
      "type": "p",
      "text": "感謝祭に先立つ年末の動きとして、水沼ヴィレッジでは2026年12月25日（金）までの宿泊を対象に、1日2組限定のクリスマス宿泊プラン「Xmasスペシャルプラン」も販売しています。対象客室はクリスマス仕様に模様替えされた「ジュピター」と「マーキュリー」で、夕食には群馬県のブランド鶏「赤城鶏」を使ったローストチキンをメインに、地元食材のフレンチ料理やクリスマスケーキが、スパークリングワインやビール、カクテルなどの飲み放題とともに提供されます。希望者には、滞在中に撮影された写真や動画をもとにした記念ムービーの制作も用意されています。なお、宿泊は小学生以上、サウナの利用は中学生以上が対象です。「水沼の湯」の冬季営業については、来館前に公式サイトで最新の営業情報を確認するよう案内されています。感謝祭の予約も含め、訪問計画は公式サイトの最新情報で確かめてから固めましょう。"
    },
    {
      "type": "table",
      "caption": "水沼ヴィレッジ感謝祭の対象サウナ5種（ホットランドホールディングスのプレスリリース）",
      "head": [
        "種別",
        "サウナ名",
        "特徴・割引の単位"
      ],
      "rows": [
        [
          "パブリック",
          "MUIST（ムイスト）",
          "水深約2mの大型水風呂を備える。1名あたり1,000円引き"
        ],
        [
          "パブリック",
          "TONTTU（トントゥ）",
          "本格薪サウナ。1名あたり1,000円引き"
        ],
        [
          "プライベート",
          "MONT BLANC（モンブラン）",
          "貸切タイプ。1組あたり1,000円引き"
        ],
        [
          "プライベート",
          "VIHTA（ヴィヒタ）",
          "貸切タイプ。1組あたり1,000円引き"
        ],
        [
          "プライベート",
          "TAPIO（タピオ）",
          "貸切タイプ。1組あたり1,000円引き"
        ]
      ]
    }
  ],
  "category": "event",
  "caution": "割引は水沼ヴィレッジ公式サイトからの予約に限って適用されます。サウナの利用には水着の着用が必要です。「水沼の湯」の冬季営業は、来館前に公式サイトで最新の営業情報を確認してください。",
  "facilityIds": [
    "si-gunma-80768"
  ],
  "heroAlt": "水沼ヴィレッジ感謝祭を伝えるタイトルカード",
  "lead": "群馬県桐生市の「駅の天然温泉＆サウナの森 水沼ヴィレッジ」が、楽天トラベルのグランピング高評価ランキング第1位を記念し、2027年1月4日から3月31日まで日帰りサウナ全5種を1,000円引きにする「水沼ヴィレッジ感謝祭」を開催します。運営会社のプレスリリースで確認しました。",
  "points": [
    "楽天トラベル「グランピングが楽しめる高評価の宿ランキング」で水沼ヴィレッジが第1位（2026年12月2日発表、集計日は2026年10月20日）",
    "感謝祭は2027年1月4日から3月31日まで。公式サイトからの予約限定で、全5種類の日帰りサウナが通常料金から1,000円引き",
    "対象は水深約2mの大型水風呂を備えたMUIST、本格薪サウナTONTTUのパブリック2種と、MONT BLANC・VIHTA・TAPIOのプライベート3種",
    "所在地は群馬県桐生市黒保根町八木原宮原579-1で、わたらせ渓谷鐵道「水沼駅」に直結。サウナ利用には水着の着用が必要"
  ],
  "prefecture": "群馬県",
  "publishedAt": "2026-12-17",
  "slug": "mizunuma-village-thanks-festival-2027",
  "searchTitle": "水沼ヴィレッジ（桐生市）の感謝祭｜2027年1月4日〜3月31日、日帰りサウナ全5種が1,000円引き",
  "sources": [
    {
      "label": "株式会社ホットランドホールディングスのプレスリリース「日帰りサウナ全5種が1,000円引き！楽天トラベルのグランピング高評価ランキング第1位獲得を記念し『水沼ヴィレッジ感謝祭』を開催！」（PR TIMES、2026年12月16日配信）",
      "url": "https://prtimes.jp/main/html/rd/p/000000823.000031747.html"
    },
    {
      "label": "駅の天然温泉＆サウナの森 水沼ヴィレッジ 公式サイト",
      "url": "https://mizunuma-village.jp/"
    }
  ],
  "sourcesCheckedAt": "2026-12-17",
  "status": "published",
  "title": "日帰りサウナ全5種が1,000円引き！ 水沼ヴィレッジ感謝祭は2027年1月4日から――楽天トラベル第1位の森のサウナへ",
  "updatedAt": "2026-12-17"
},
{
  "action": "三が日に行くなら、初詣のおみくじを捨てずに受付へ持っていきましょう。相模原は元日が休業のため、日付と施設の組み合わせを先に確かめてから出かけてください。",
  "body": [
    {
      "type": "p",
      "text": "初詣のあとは、銭湯で温まる――そんな正月の新しい過ごし方「初湯詣（はつゆもうで）」が提案されました。銭湯の運営・プロデュース・事業承継支援を行う株式会社yue（本社：東京都渋谷区、代表取締役：大澤秀征）が2026年12月14日に発表したもので、運営する東京・神奈川・大阪の3施設で、正月期間限定の3つの企画を開催します。テーマは「初詣のつづきは、銭湯で。」。三が日（1月1日〜3日）は、初詣で引いたおみくじを受付で見せた人に、日本画家・五嶋伶那氏のイラストをあしらった、のし紙付きのお年賀タオルを先着で進呈。入浴した人全員が引ける全20種のオリジナルおみくじ「ゆみくじ」と、三が日限定で松の香りの薬湯「松の湯」も用意されます。初詣、初日の出に続く第三の「初」として、銭湯とサウナで一年の始まりを整える提案です。"
    },
    {
      "type": "h2",
      "text": "対象は曙湯・しずのゆ福島・しずのゆ相模原の3施設、年末年始は営業時間が変わる"
    },
    {
      "type": "p",
      "text": "企画が実施されるのは、曙湯（東京都台東区浅草4丁目17-1）、しずのゆ 福島（大阪府大阪市福島区福島5丁目12-5、男性専用）、しずのゆ 相模原（神奈川県座間市相模が丘3丁目67-10、男性専用）の3施設です。年末年始は営業時間が通常と異なります。大晦日の12月31日は、曙湯が6時〜9時と11時〜18時、しずのゆ福島が13時〜23時、しずのゆ相模原が9時〜18時。元日の1月1日は、曙湯が9時〜22時、しずのゆ福島が15時〜23時で、しずのゆ相模原は休業です。1月2日・3日は3施設とも営業し、相模原は9時〜26時となります。また、しずのゆ福島・相模原は12月30日から1月3日まで特別料金1,980円となり、この期間は24時以降の退館料金がかかりません。元日に相模原へ行く計画は成り立たないため、日付と施設の組み合わせの確認が最初の一手です。"
    },
    {
      "type": "factbox",
      "title": "「初湯詣」3つのお正月企画（yueのプレスリリース）",
      "rows": [
        {
          "label": "お年賀タオル進呈",
          "value": "2027年1月1日〜3日、初詣のおみくじ（実物または写真）を受付で提示した入浴者に先着順・1回の来店につき1枚"
        },
        {
          "label": "ゆみくじ",
          "value": "2027年1月1日〜7日の7日間、入浴者全員が引ける全20種。次回使えるドリンク券付き"
        },
        {
          "label": "松の湯",
          "value": "2027年1月1日〜3日限定、松の香りの薬湯"
        },
        {
          "label": "対象施設",
          "value": "曙湯（東京・浅草）、しずのゆ福島（大阪、男性専用）、しずのゆ相模原（神奈川・座間、男性専用）"
        },
        {
          "label": "特別料金",
          "value": "しずのゆ福島・相模原は12月30日〜1月3日が1,980円（24時以降の退館料金なし）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "お年賀タオルは先着順、ゆみくじは1月7日まで全20種でドリンク券付き"
    },
    {
      "type": "p",
      "text": "3つの企画の期間はそれぞれ異なります。お年賀タオルの進呈は三が日限定で、対象は入浴の際に初詣で引いたおみくじ（実物または写真）を受付で提示した人。配布は先着順で、なくなり次第終了し、1回の来店につき1枚です。配布終了は公式Instagram・X等で知らされるため、三が日でも遅い時間に行く場合は事前の確認が安心です。「ゆみくじ」は1月1日から7日までの7日間、期間中に入浴した人全員が引け、全20種のオリジナルおみくじには次回来店時に使えるドリンク券が付いています（こちらも無くなり次第終了）。「松の湯」は三が日限定の薬湯で、門松にも用いられる松が、年神様を迎える依り代とされ、長寿や繁栄の象徴として古くから正月に親しまれてきたことにちなみます。タオルと松の湯は三が日だけ、ゆみくじだけが1月7日まで続く、という期間の違いを押さえておきましょう。"
    },
    {
      "type": "h2",
      "text": "浅草の曙湯は大人600円、しずのゆ2施設はサウナが自慢の男性専用施設"
    },
    {
      "type": "p",
      "text": "施設ごとの素性も押さえておきます。曙湯は浅草駅から徒歩15分、通常営業時間は平日6時〜9時と11時〜25時、土日祝は6時〜25時で、定休日は毎月第2火曜日。入浴料は大人（12歳以上）600円、中人200円、小人100円です。しずのゆ福島はJR大阪環状線「福島駅」徒歩2分、通常は平日13時〜26時、土日祝9時〜26時で定休日なし。しずのゆ相模原は小田急線「小田急相模原駅」徒歩12分、無料駐車場12台があり、通常営業時間は曜日によって13時〜23時30分から9時〜26時まで幅があります。両施設とも入浴料は1,480円（時間制限なし）で、24時以降の退館には通常500円が加わります。yue代表の大澤秀征氏は、新年の最初のお風呂を「初湯」と呼び、初詣のあとに湯船やサウナで体と心を整える過ごし方を「初湯詣」として提案したいとコメントしています。"
    },
    {
      "type": "h2",
      "text": "帰省客にも、年末年始も働く人にも開かれた正月の湯"
    },
    {
      "type": "p",
      "text": "発表では、帰省で久しぶりに地元へ戻った人、初詣のついでに立ち寄る人、年末年始も仕事で忙しい人など、それぞれが銭湯やサウナで一年の疲れを解きほぐし、気持ちよく一年の節目を迎えられることがうたわれています。3施設の所在地は東京・大阪・神奈川と分散しているため、帰省先や旅行先に合わせて選べる構成です。注意点は2つ。1つは一部店舗に休業日があることで、とりわけ元日のしずのゆ相模原は休業です。もう1つは、お年賀タオルが先着順で数に限りがあることです。初詣のおみくじは捨てずにポケットへ入れておくことが、この正月企画を最大限に楽しむ小さな準備になります。営業時間と配布状況は、各施設の公式発信で直前に確かめてから出かけてください。"
    },
    {
      "type": "table",
      "caption": "初湯詣の対象3施設と年末年始営業（yueのプレスリリース）",
      "head": [
        "施設",
        "12月31日",
        "1月1日",
        "通常入浴料"
      ],
      "rows": [
        [
          "曙湯（東京・浅草）",
          "6:00〜9:00／11:00〜18:00",
          "9:00〜22:00",
          "大人600円"
        ],
        [
          "しずのゆ 福島（大阪、男性専用）",
          "13:00〜23:00",
          "15:00〜23:00",
          "1,480円"
        ],
        [
          "しずのゆ 相模原（神奈川・座間、男性専用）",
          "9:00〜18:00",
          "休業",
          "1,480円"
        ]
      ]
    }
  ],
  "category": "event",
  "caution": "しずのゆ相模原は2027年1月1日が休業です。お年賀タオルは先着順で、なくなり次第終了します。年末年始は営業時間が通常と異なるため、訪問前に各施設の公式発信で確認してください。",
  "facilityIds": [
    "manual-tokyo-akebonoyu"
  ],
  "heroAlt": "銭湯の正月企画「初湯詣」を伝えるタイトルカード",
  "lead": "株式会社yueが運営する曙湯、しずのゆ福島、しずのゆ相模原の3施設で、正月期間限定企画「初湯詣」が開催されます。三が日は初詣のおみくじ提示でお年賀タオルを先着進呈、全20種の「ゆみくじ」は1月7日まで、松の香りの薬湯「松の湯」も三が日限定で用意されます。運営会社のプレスリリースで確認しました。",
  "points": [
    "「初湯詣」は2027年1月1日〜3日の三が日を中心に、曙湯・しずのゆ福島・しずのゆ相模原の3施設で開催",
    "初詣のおみくじ（実物または写真）を受付で見せると、五嶋伶那氏のイラスト入りお年賀タオルを先着で進呈。1回の来店につき1枚",
    "入浴者全員が引ける全20種の「ゆみくじ」は1月1日〜7日の7日間で、次回使えるドリンク券付き。松の香りの薬湯「松の湯」は三が日限定",
    "元日はしずのゆ相模原が休業。しずのゆ福島・相模原は12月30日〜1月3日が特別料金1,980円"
  ],
  "prefecture": "東京都",
  "publishedAt": "2026-12-17",
  "slug": "yue-hatsuyumoude-2027",
  "searchTitle": "曙湯・しずのゆの初湯詣（年始企画）｜2027年1月1日〜3日はおみくじでタオル、ゆみくじは7日まで",
  "sources": [
    {
      "label": "株式会社yueのプレスリリース「初詣、初日の出、そして『初湯詣』。」（PR TIMES、2026年12月14日配信）",
      "url": "https://prtimes.jp/main/html/rd/p/000000010.000155357.html"
    },
    {
      "label": "株式会社yue 公式サイト",
      "url": "https://yue.co.jp"
    }
  ],
  "sourcesCheckedAt": "2026-12-17",
  "status": "published",
  "title": "初詣のつづきは銭湯で！ 「初湯詣」は三が日におみくじでタオル進呈――曙湯としずのゆ2施設の正月企画、全20種のゆみくじは1月7日まで",
  "updatedAt": "2026-12-17"
},
{
  "action": "ゆずが余っているなら今日17日が最終日です。3kgをまとめて最寄りの対象店舗のフロントへ持っていき、招待券と交換しましょう。冬至の生ゆず湯は12月22日に3店舗で実施されます。",
  "body": [
    {
      "type": "p",
      "text": "冬至のゆず湯の主役は、来店客が持ち寄ったゆずです。朝陽物産株式会社（代表：太田惠三）が運営する温浴施設3店舗で、2026年12月16日（水）と17日（木）の2日間、「ゆずをゆずって下さい！！」が実施されています。対象は壬生温泉 はなの湯（京都府京都市中京区）、守山天然温泉 ほたるの湯（滋賀県守山市）、水口温泉 つばきの湯（滋賀県甲賀市）の3店舗。生ゆず3kgを提供するごとに、大人1名分の入浴特別招待券1枚と交換してもらえます。集まったゆずは、12月22日（火）の冬至に各店舗の「生ゆず湯」で使われる予定です。この取り組みは、形や色が悪いなどの理由で市場に流通せず廃棄されてしまうゆずがあることを知り、2019年から続いているもので、昨年は3店舗合計で600kgを超えるゆずが寄せられました。本日17日が受付の最終日です。"
    },
    {
      "type": "h2",
      "text": "交換は3kgで招待券1枚、上限は1人6kg・2枚まで。有効期限は2027年6月30日"
    },
    {
      "type": "p",
      "text": "交換の条件は明快です。ゆず3kgにつき大人1名分の入浴特別招待券1枚、6kgなら2枚と交換できます。ただし期間中の上限は1人につき合計6kgまで、特別招待券は2枚までです。受付方法は、お持ちいただいたゆずを各店舗のフロントスタッフへ渡すだけと案内されています。特別招待券の有効期限は2027年6月30日までで、半年以上先まで使えるため、冬至当日に行けない人でも後日の入浴に充てられます。家庭や地域で使いきれないゆず、出荷できずに残っているゆずが対象として呼びかけられており、廃棄される予定だったゆずを少しでも削減したいという狙いも発表で述べられています。ゆずは実際には浴槽に直接浮かべず、袋に入れてから浮かべる運用です。持参する側は、3kgという重さを量ってから出かけると受付がスムーズです。"
    },
    {
      "type": "factbox",
      "title": "「ゆずをゆずって下さい！！」の概要（朝陽物産のプレスリリース）",
      "rows": [
        {
          "label": "受付期間",
          "value": "2026年12月16日（水）〜17日（木）の2日間"
        },
        {
          "label": "実施店舗",
          "value": "壬生温泉 はなの湯（京都市中京区）、守山天然温泉 ほたるの湯（滋賀県守山市）、水口温泉 つばきの湯（滋賀県甲賀市）"
        },
        {
          "label": "交換内容",
          "value": "生ゆず3kgにつき大人1名分の入浴特別招待券1枚（上限は1人6kg・2枚まで）"
        },
        {
          "label": "招待券の有効期限",
          "value": "2027年6月30日まで"
        },
        {
          "label": "生ゆず湯の実施",
          "value": "2026年12月22日（火）の冬至に3店舗で実施。昨年は3店舗合計600kg超のゆずが集まった"
        }
      ]
    },
    {
      "type": "h2",
      "text": "3店舗はいずれもサウナを備える日帰り温泉、料金と営業時間は店舗ごとに違う"
    },
    {
      "type": "p",
      "text": "対象3店舗の素性を数字で押さえます。壬生温泉 はなの湯は京都市中京区壬生松原町15-3にあり、営業時間は10時〜25時、大人料金は平日890円、土日祝1,020円。タワーサウナと蒸気塩サウナ、備長炭水風呂などを備えます。守山天然温泉 ほたるの湯は滋賀県守山市吉身4丁目5-20で、営業時間は10時〜24時、大人料金は平日1,050円、土日祝1,150円。露天エリアの薪暖炉サウナやロウリュサウナ、高濃度人工炭酸泉があり、漫画コーナーはコミック6,000冊を備えます。水口温泉 つばきの湯は滋賀県甲賀市水口町水口5572で、営業時間は10時〜23時、大人料金は平日900円、土日祝1,000円。オートロウリュサウナやナノミストサウナ、月替わりの「全国湯めぐり温泉」が楽しめます。ゆずの持ち込み先は、普段使いの店舗で選ぶのが自然です。"
    },
    {
      "type": "h2",
      "text": "冬至の生ゆず湯は12月22日、ゆず湯の由来は「みそぎ」と案内される"
    },
    {
      "type": "p",
      "text": "集まったゆずの行き先は、12月22日（火）の冬至に3店舗で実施される「生ゆず湯」です。発表では、12月22日「冬至の日」に実施すること、ゆず湯の由来は身体を清めて厄払いするための「みそぎ」と言われていること、風邪の予防や保湿効果があると言われていることが案内されています。あわせて、実際は浴槽には直接浮かべずに、袋に入れてから浮かべることも明記されています。昨年は3店舗合計600kg超のゆずで生ゆず湯が実施され、多くの来店客が楽しんだと振り返られています。2019年から続く地域参加型の取り組みで、今年も地域の人々から譲り受けたゆずを大切に活用し、冬至ならではの季節の風物詩を届けたいとしています。ゆずを持ち寄る側も、冬至にその湯へ入る側も、同じ地域の循環に参加する形です。"
    },
    {
      "type": "h2",
      "text": "受付は本日17日まで。持っていく前に重さと店舗を確認"
    },
    {
      "type": "p",
      "text": "注意点は日程です。受付期間は12月16日と17日の2日間だけで、本日17日を過ぎると今回分の持ち込みはできません。ゆず湯そのものを楽しみたい人は、12月22日の冬至に3店舗のいずれかへ行く計画に切り替えましょう。持ち込む場合は、3kg単位で分け、上限の6kgを超えないよう自宅で量っておくと確実です。開催の詳細や注意事項は各店舗のホームページで確認するよう案内されており、内容は予告なく変更になる場合があります。京都と滋賀の3店舗は距離が離れているため、行きやすい店舗を1つ決めてから動くのがおすすめです。冬至の生ゆず湯の実施時間などの詳細も、訪問前に店舗の公式案内で確かめてください。"
    },
    {
      "type": "table",
      "caption": "ゆず募集の対象3店舗（朝陽物産のプレスリリース）",
      "head": [
        "施設",
        "所在地",
        "営業時間",
        "大人料金"
      ],
      "rows": [
        [
          "壬生温泉 はなの湯",
          "京都市中京区壬生松原町15-3",
          "10時〜25時",
          "平日890円／土日祝1,020円"
        ],
        [
          "守山天然温泉 ほたるの湯",
          "滋賀県守山市吉身4丁目5-20",
          "10時〜24時",
          "平日1,050円／土日祝1,150円"
        ],
        [
          "水口温泉 つばきの湯",
          "滋賀県甲賀市水口町水口5572",
          "10時〜23時",
          "平日900円／土日祝1,000円"
        ]
      ]
    }
  ],
  "category": "event",
  "caution": "ゆずの受付は2026年12月17日までです。交換の上限は1人につき合計6kg・招待券2枚まで。開催の詳細・注意事項は各店舗のホームページで確認してください。",
  "facilityIds": [
    "kyoto-user-1a97bp3",
    "shiga-user-1ibupig",
    "shiga-user-dz0wm7"
  ],
  "heroAlt": "冬至のゆず湯プロジェクトを伝えるタイトルカード",
  "lead": "朝陽物産が運営する壬生温泉はなの湯、守山天然温泉ほたるの湯、水口温泉つばきの湯の3店舗で、生ゆず3kgと入浴招待券1枚を交換する「ゆずをゆずって下さい！！」が12月16日・17日に実施されています。集まったゆずは12月22日の冬至に生ゆず湯で使われます。運営会社のプレスリリースで確認しました。",
  "points": [
    "ゆずの受付は2026年12月16日・17日の2日間。対象は京都・滋賀の3店舗で、本日17日が最終日",
    "生ゆず3kgにつき大人1名分の入浴特別招待券1枚と交換。上限は1人合計6kg・2枚まで、招待券の有効期限は2027年6月30日",
    "集まったゆずは2026年12月22日（火）の冬至に、3店舗の生ゆず湯で使用予定。昨年は3店舗合計で600kg超が集まった",
    "2019年から続く取り組みで、市場に流通せず廃棄されるゆずの活用が狙い。ゆずは浴槽に直接浮かべず袋に入れて浮かべる"
  ],
  "prefecture": "京都府",
  "publishedAt": "2026-12-17",
  "slug": "choyo-yuzu-toji-2026",
  "searchTitle": "壬生温泉 はなの湯・ほたるの湯・つばきの湯のゆず募集｜2026年12月16日・17日、3kgで招待券",
  "sources": [
    {
      "label": "朝陽物産株式会社のプレスリリース「捨てられるかもしれない『ゆず』に、もう一度活躍の場を。朝陽物産が地域と取り組む冬至のゆず湯プロジェクト」（PR TIMES原文、産経ニュース配信）",
      "url": "https://www.sankei.com/pressrelease/prtimes/IOHEV77IFFIDFBBXSLIGHFXY64/"
    }
  ],
  "sourcesCheckedAt": "2026-12-17",
  "status": "published",
  "statusNote": "出典は朝陽物産のプレスリリース原文（産経ニュース配信）1件のみ（単独出典）。",
  "title": "ゆず3kgで招待券1枚！ 京都・滋賀3店舗のゆず募集は本日17日が最終日――冬至12月22日の生ゆず湯へ、昨年は600kg超が集まった",
  "updatedAt": "2026-12-17"
},
{
  "action": "年末年始に越後湯沢へ行くなら、1月1日・2日の初湯と元日7:00からのおとそサービスを軸に、NASPAニューオータニの滞在計画を立ててみましょう。",
  "body": [
    {
      "type": "p",
      "text": "新潟県湯沢町のリゾートホテル「NASPAニューオータニ（ナスパニューオータニ）」が、2026-2027シーズンのお正月イベントの内容を公式サイトで案内しています。温泉大浴場では2027年1月1日・2日に「初湯」が行われ、新年最初に越後湯沢の名湯を楽しめます。元日朝には無料の「新春 おとそサービス」と地元酒造の日本酒を振る舞う「迎春 祝い酒」が用意され、大晦日には花火とトーチ滑走の「スノーライトパレード」、12月30日と1月2日にはペア宿泊券などが当たるビンゴ大会も開かれます。ホテル内の神殿「大峰殿」での初詣や開運おみくじ、もちまき大会まで、雪国のリゾートホテルらしい正月行事が年末から三が日にかけて並ぶ内容です。公式サイトの「2026-2027 お正月イベント」の案内で確認しました。"
    },
    {
      "type": "h2",
      "text": "初湯は2027年1月1日・2日、温泉大浴場で終日（清掃時間を除く）"
    },
    {
      "type": "p",
      "text": "お正月イベントの中で湯に直結するのが「初湯」です。日程は2027年1月1日・2日で、時間は終日（清掃時間を除く）、会場は温泉大浴場と案内されています。「新年最初に越後湯沢の名湯をご堪能ください」という呼びかけのとおり、年が明けて最初に入る湯をホテルの大浴場で迎える企画です。越後湯沢は上越新幹線の駅を中心に温泉街とスキー場が集まる土地で、NASPAニューオータニはスキーガーデンを備えるリゾートホテルです。元日の朝は、おとそサービスを受けたあとに初湯へ向かう流れが組み立てやすく、1月2日は書初めワークショップやお年玉ビンゴと組み合わせる楽しみ方もできます。催物の内容は予告なく変更になる場合があるため、滞在前に公式サイトで最新の案内を確認してください。"
    },
    {
      "type": "factbox",
      "title": "NASPAニューオータニ お正月イベントの主な日程（公式サイト「2026-2027 お正月イベント」）",
      "rows": [
        {
          "label": "初湯",
          "value": "2027年1月1日・2日、温泉大浴場で終日（清掃時間を除く）"
        },
        {
          "label": "新春 おとそサービス／迎春 祝い酒",
          "value": "2027年1月1日 7:00〜9:30、料金無料"
        },
        {
          "label": "スノーライトパレード",
          "value": "2026年12月31日 22:00〜22:30（花火打ち上げは22:15前後の約3分）、料金無料"
        },
        {
          "label": "ビンゴ大会",
          "value": "年忘れNASPAビンゴは12月30日 21:00〜21:50、お年玉NASPAビンゴは2027年1月2日 21:00〜21:50"
        },
        {
          "label": "お正月手形",
          "value": "11枚綴り5,000円。各種お正月イベントに利用可（綴りでの販売のみ）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "元日7:00からは無料のおとそと祝い酒、大峰殿の初詣は三が日"
    },
    {
      "type": "p",
      "text": "2027年1月1日の朝7:00〜9:30には、メイン1F鳳凰ホワイエで「新春 おとそサービス」が無料で行われます。元旦におとそを飲むと一年の邪気を除き家族が健康で幸福を迎えるという言い伝えを紹介する案内です。同時刻には「迎春 祝い酒」として、新春を祝う地元酒造の日本酒が鳳凰ホワイエと4Fオーロラホワイエで振る舞われます（いずれも無料）。ホテル内の神殿「大峰殿」では、1月1日〜3日の7:00〜18:00に初詣ができ（参拝無料）、同じ場所で開運おみくじ（100円）も引けます。大峰殿には厄除け、五穀豊穣で知られる諏訪大明神が祀られていると案内されています。元日13:00からは新潟万代太鼓 華龍による獅子舞の披露、14:00からは小学生までが参加できる新春もちまき大会（無料）も予定されています。"
    },
    {
      "type": "h2",
      "text": "大晦日は花火と年越しそば、ビンゴは12月30日と1月2日の夜"
    },
    {
      "type": "p",
      "text": "年末側の目玉は、2026年12月31日22:00〜22:30の「ありがとう2026 スノーライトパレード 〜2027年へ 雪に願いを〜」です。会場はスキーガーデンで、松明滑走の後に打ち上げ花火が始まる予定で、花火の打ち上げは22:15前後の約3分と案内されています（料金無料）。同じ大晦日の22:00〜23:00には、メイン4階オーロラで年越しそば（1人前1,300円）の提供と日本酒の振る舞いが同時開催されます。ビンゴ大会は、12月30日21:00〜21:50の「年忘れ NASPAビンゴ」と、2027年1月2日21:00〜21:50の「お年玉 NASPAビンゴ」の2回で、どちらもペア宿泊券や景品が当たる内容です。参加にはビンゴ引換券1枚、またはお正月手形1枚でビンゴカード1枚と引き換える形で、お正月手形は11枚綴り5,000円で販売されます。各ビンゴの前には20:30〜20:50のプレイベントも予定されています。"
    },
    {
      "type": "h2",
      "text": "書初めやシャボン玉ショーも、滞在前に公式の最新案内を確認"
    },
    {
      "type": "p",
      "text": "このほか、2027年1月2日には書家・下田彩水氏による書道パフォーマンス（8:30〜8:40予定、無料）と書初めワークショップ（11:00〜17:00、500円またはお正月手形1枚）、1月3日にはシャボン玉ショー（13:30・15:30・17:30の3部制、500円またはお正月手形1枚）、大晦日11:00〜18:00には似顔絵コーナー（15分1,500円から）など、家族で過ごせる催しが並びます。公式サイトでは、催物の内容は予告なく変更になる場合があること、料金には税金が含まれることが注記されています。初湯の時間帯も清掃時間を除く終日という案内のため、当日の大浴場の清掃時間は現地で確認するのが確実です。雪の越後湯沢で、初湯と初詣と花火をまとめて迎える正月滞在を計画してみてください。サ印帳にも押印して、新年最初の記録を残しましょう。"
    },
    {
      "type": "table",
      "caption": "NASPAニューオータニ お正月イベントの日程一覧（公式サイト）",
      "head": [
        "日程",
        "催し",
        "時間・料金"
      ],
      "rows": [
        [
          "2026年12月30日",
          "年忘れ NASPAビンゴ",
          "21:00〜21:50、ビンゴ引換券またはお正月手形1枚"
        ],
        [
          "2026年12月31日",
          "スノーライトパレード／年越しそば",
          "22:00〜22:30（花火は約3分）／年越しそばは22:00〜23:00・1,300円"
        ],
        [
          "2027年1月1日",
          "おとそサービス・祝い酒／初湯／もちまき大会",
          "7:00〜9:30・無料／初湯は終日／もちまきは14:00〜14:15・無料"
        ],
        [
          "2027年1月2日",
          "初湯／書初め／お年玉NASPAビンゴ",
          "初湯は終日／書初めは11:00〜17:00／ビンゴは21:00〜21:50"
        ],
        [
          "2027年1月3日",
          "シャボン玉ショー",
          "13:30・15:30・17:30、500円またはお正月手形1枚"
        ]
      ]
    }
  ],
  "category": "event",
  "caution": "催物の内容は予告なく変更になる場合があります。初湯は清掃時間を除く終日の案内のため、当日の清掃時間は現地で確認してください。お酒の振る舞いは飲酒後の入浴を避け、入浴を終えてから楽しんでください。",
  "facilityIds": [
    "si-919"
  ],
  "heroAlt": "NASPAニューオータニのお正月イベントを伝えるタイトルカード",
  "lead": "新潟県湯沢町のNASPAニューオータニが、2026-2027シーズンのお正月イベントを案内しています。温泉大浴場の初湯は2027年1月1日・2日、元日朝には無料のおとそサービスと祝い酒、大晦日には花火のスノーライトパレードが行われます。施設公式サイトで確認しました。",
  "points": [
    "初湯は2027年1月1日・2日、NASPAニューオータニの温泉大浴場で終日（清掃時間を除く）",
    "新春おとそサービスと迎春祝い酒は2027年1月1日7:00〜9:30で料金無料。大峰殿の初詣は1月1日〜3日の7:00〜18:00",
    "大晦日2026年12月31日22:00〜22:30はスノーライトパレード、花火打ち上げは22:15前後の約3分。年越しそばは1人前1,300円",
    "ビンゴ大会は12月30日と2027年1月2日の各21:00〜21:50。お正月手形は11枚綴り5,000円"
  ],
  "prefecture": "新潟県",
  "publishedAt": "2026-12-18",
  "slug": "naspa-new-year-hatsuyu-2027",
  "searchTitle": "NASPAニューオータニの年末年始（初湯）｜2027年1月1日・2日、元日朝のおとそは無料",
  "sources": [
    {
      "label": "NASPAニューオータニ（越後湯沢リゾートホテル）公式サイト「2026-2027 お正月イベント」",
      "url": "https://www.naspa.co.jp/news/entry-1161.html"
    }
  ],
  "sourcesCheckedAt": "2026-12-18",
  "status": "published",
  "statusNote": "出典はNASPAニューオータニ公式サイトのお正月イベント案内1件のみ（単独出典）。",
  "title": "新年最初の湯は雪の越後湯沢で！ NASPAニューオータニの初湯は2027年1月1日・2日――無料のおとそサービスと大晦日の花火で迎えるお正月",
  "updatedAt": "2026-12-18"
},
{
  "action": "2027年1月8日から4月4日までの期間に、おふろcaféの対象店舗で、コラボメニューと入浴剤の店舗を確認してから訪れてみましょう。",
  "body": [
    {
      "type": "p",
      "text": "サンエックス株式会社は2026年12月17日、株式会社温泉道場の温浴ブランド「おふろcafé」の全国12店舗で、リラックマとのコラボレーションイベント『おふろあがりのごゆるりタイム 2027』を2027年1月8日（金）から4月4日（日）まで開催すると発表しました。人気コラボの第3弾で、おふろやサウナでのんびり過ごすリラックマたちを表現したコラボメニュー5種、オリジナルアートのグッズ、そして今回初めて登場するコラボ限定デザインの「オリジナルぬいぐるみキーホルダー」が用意されます。おふろでは、キャラクターごとの香りのオリジナル入浴剤と、尾鷲ヒノキの間伐材で手作りした「リラックマ入浴木」が浮かぶ企画も行われます。店舗によって開催時期・内容が異なるため、狙いの企画がある店舗の案内を事前に確認することが大切です。"
    },
    {
      "type": "h2",
      "text": "開催は2027年1月8日から4月4日まで、全国のおふろcafé12店舗"
    },
    {
      "type": "p",
      "text": "イベント名は、リラックマ × おふろcafé「おふろあがりのごゆるりタイム 2027」。開催期間は2027年1月8日（金）〜4月4日（日）で、実施店舗は全国のおふろcafé 12店舗です。おふろcaféは温泉道場が展開する長時間滞在型の温浴ブランドで、コーヒーや雑誌・コミック、マッサージチェア、PCレンタルなどのサービスが無料で、埼玉県の3店舗（utatane、ハレニワの湯、白寿の湯）を中心に全国13店舗を展開しています。今回のコラボは、そのうち12店舗での実施です。企画は2段階に分かれており、第1弾は1月8日から、第2弾は2月5日（金）から内容が加わります。メニューやグッズの一部は第2弾からの登場になるため、訪問時期によって楽しめる内容が変わります。イベント内容は変更になる可能性があり、詳細は各店舗のウェブサイトで随時案内されます。"
    },
    {
      "type": "factbox",
      "title": "リラックマ × おふろcafé「おふろあがりのごゆるりタイム 2027」の概要（サンエックスのプレスリリース）",
      "rows": [
        {
          "label": "開催期間",
          "value": "2027年1月8日（金）〜4月4日（日）。第2弾は2027年2月5日（金）から"
        },
        {
          "label": "実施店舗",
          "value": "全国のおふろcafé 12店舗（店舗によって開催時期・内容が異なる）"
        },
        {
          "label": "コラボメニュー",
          "value": "第1弾5種（ハンバーガー1,780円、キーマカレー1,480円など）。提供は9店舗"
        },
        {
          "label": "入浴剤・入浴木",
          "value": "オリジナル入浴剤は6店舗で実施。入浴木は2027年2月5日〜2月28日に9店舗"
        },
        {
          "label": "購入特典",
          "value": "コラボグッズ・メニュー3,000円以上の購入で、第1弾は「ごゆるり免許証」、第2弾は「証明写真風ステッカー」を進呈"
        }
      ]
    },
    {
      "type": "h2",
      "text": "コラボメニューは5種から、第2弾でピザとフォンデュが追加"
    },
    {
      "type": "p",
      "text": "コラボメニューの第1弾（2027年1月8日〜4月4日）は、「リラックマのまくまくハンバーガー」1,780円、「チャイロイコグマのがおおキーマカレー」1,480円、「キイロイトリのなめらかプリン」780円、「コリラックマのいちごパンケーキ」1,380円、「大集合!!リラックマミルクボトル」各880円の5種です。仲良くおふろに入っているようなシチューやオムライス、サウナでくつろいでいるようなパフェなど、おふろとサウナで過ごすリラックマたちを表現したと紹介されています。第2弾（2027年2月5日〜4月4日）では、「みんなですやすや...おふとんハーフピザ」1,080円と「みんなでぽかぽかおふろフォンデュ」2,180円が加わります。メニューの提供店舗は、星遊館、いちごの湯、utatane、ハレニワの湯、白寿の湯、HITOMA、bijinyu、びわこ座、湯守座の9店舗で、全ての実施店舗で提供されるわけではない点に注意してください。価格はいずれも税込です。"
    },
    {
      "type": "h2",
      "text": "おふろの企画は入浴剤4種と入浴木、入浴木は2月5日から28日まで"
    },
    {
      "type": "p",
      "text": "温浴施設らしい企画が、おふろそのものを使う2つです。1つ目は「リラックマ × おふろcafé オリジナル入浴剤」で、リラックマの湯（リラックスハーブの香り）、コリラックマの湯（いちごの香り）、キイロイトリの湯（ビタミンフルーツの香り）、チャイロイコグマの湯（はちみつの香り）の4種が用意されます。実施期間は2027年1月8日〜4月4日で、実施店舗は星遊館、utatane、ハレニワの湯、bijinyu、びわこ座、湯守座の6店舗です。2つ目は、おふろに浮かぶ「リラックマ入浴木」で、2027年2月5日〜2月28日の期間に9店舗で実施されます。入浴木は、熊野古道の森の尾鷲ヒノキの間伐材を使って一つ一つ手作りしたもので、ヒノキの香りに包まれるおふろ時間が楽しめると案内されています。グッズでは、ヒノキ入浴木4種（各1,080円〜1,480円）も販売されます。"
    },
    {
      "type": "h2",
      "text": "グッズは数量限定で購入上限あり、入館しないと買えない点に注意"
    },
    {
      "type": "p",
      "text": "コラボグッズの第1弾（2027年1月8日〜）は、ランダムステッカー500円、ランダムアクリルキーホルダー500円、オリジナルハンドタオル980円、ヒノキ入浴木4種など。第2弾（2027年2月5日〜）では、ランダムもふもふマグネット880円、オリジナルマルチポーチ1,980円、そしてコラボ限定デザインのオリジナルぬいぐるみキーホルダー2,480円が登場します。商品はいずれも数量限定で、なくなり次第終了です。購入には決まりがあり、入館せずにグッズのみを購入することはできず、1回の入館につき、ぬいぐるみキーホルダーは2点まで、そのほかのグッズは1種類につき4点までの購入とされています。コラボグッズ・コラボメニューを3,000円（税込）以上購入すると、第1弾期間（1月8日〜2月4日）は「ごゆるり免許証」（ランダム4種）、第2弾期間（2月5日〜4月4日）は「証明写真風ステッカー」（ランダム4種）が進呈されますが、各店の枚数には限りがあります。狙いの店舗のウェブサイトで、展開グッズと販売状況を確認してから出かけましょう。サ印帳にも押印して、新年のコラボ湯めぐりを記録してください。"
    },
    {
      "type": "table",
      "caption": "企画ごとの実施店舗数の違い（サンエックスのプレスリリース）",
      "head": [
        "企画",
        "期間",
        "実施店舗"
      ],
      "rows": [
        [
          "コラボイベント全体",
          "2027年1月8日〜4月4日",
          "全国のおふろcafé 12店舗"
        ],
        [
          "コラボメニュー",
          "第1弾1月8日〜／第2弾2月5日〜",
          "9店舗（星遊館・いちごの湯・utatane・ハレニワの湯・白寿の湯・HITOMA・bijinyu・びわこ座・湯守座）"
        ],
        [
          "オリジナル入浴剤",
          "2027年1月8日〜4月4日",
          "6店舗（星遊館・utatane・ハレニワの湯・bijinyu・びわこ座・湯守座）"
        ],
        [
          "リラックマ入浴木",
          "2027年2月5日〜2月28日",
          "9店舗"
        ]
      ]
    }
  ],
  "category": "event",
  "caution": "店舗によって開催時期・内容が異なり、イベント内容は変更になる可能性があります。グッズは数量限定で購入上限があり、入館しないと購入できません。訪問前に各店舗のウェブサイトで最新の案内を確認してください。",
  "facilityIds": [
    "si-hokkaido-85",
    "si-saitama-1470",
    "si-saitama-1346",
    "manual-shizuoka-bijinyu",
    "shiga-user-4llpcp",
    "si-2734"
  ],
  "heroAlt": "リラックマとおふろcaféのコラボイベントを伝えるタイトルカード",
  "lead": "サンエックスと温泉道場の温浴ブランド「おふろcafé」が、リラックマコラボイベント『おふろあがりのごゆるりタイム 2027』を2027年1月8日から4月4日まで全国12店舗で開催します。コラボメニューや入浴剤、限定グッズが登場します。サンエックスのプレスリリースで確認しました。",
  "points": [
    "開催期間は2027年1月8日（金）〜4月4日（日）で、実施は全国のおふろcafé 12店舗。コラボは今回が第3弾",
    "コラボメニューは第1弾5種（ハンバーガー1,780円など）を提供する9店舗と、第2弾（2027年2月5日〜）のピザ1,080円・フォンデュ2,180円",
    "オリジナル入浴剤は香り4種を6店舗で実施。尾鷲ヒノキの入浴木は2027年2月5日〜2月28日に9店舗",
    "グッズは数量限定。ぬいぐるみキーホルダー2,480円は1回の入館につき2点まで、入館しないとグッズのみの購入は不可"
  ],
  "prefecture": "埼玉県",
  "publishedAt": "2026-12-18",
  "slug": "rilakkuma-ofurocafe-collab-2027",
  "searchTitle": "おふろcafé×リラックマのコラボ｜2027年1月8日〜4月4日、全国12店舗",
  "sources": [
    {
      "label": "サンエックス株式会社のプレスリリース「リラックマ × おふろcafé コラボレーションイベント『おふろあがりのごゆるりタイム 2027』が1月8日（金）からスタート！」（PR TIMES、2026年12月17日配信）",
      "url": "https://prtimes.jp/main/html/rd/p/000001015.000018631.html"
    },
    {
      "label": "おふろcafé 公式サイト（株式会社温泉道場）",
      "url": "https://ofurocafe.com/"
    }
  ],
  "sourcesCheckedAt": "2026-12-18",
  "status": "published",
  "title": "リラックマがおふろでごゆるり！ おふろcafé全国12店舗のコラボは2027年1月8日から――入浴剤とヒノキ入浴木、限定ぬいぐるみキーホルダーも登場",
  "updatedAt": "2026-12-18"
}
,
{
  "slug": "nifty-onsen-annual-ranking-2026-result",
  "searchTitle": "ニフティ温泉 年間ランキング2026の結果｜全国1位は竜泉寺の湯 草加谷塚店、殿堂入りはSPA-HERBS",
  "status": "published",
  "category": "award",
  "prefecture": "埼玉県",
  "title": "全国2.3万施設の頂点は草加の竜泉寺の湯！ ニフティ温泉年間ランキング2026結果発表――初の殿堂入りはSPA-HERBS",
  "lead": "ニフティ温泉は2026年12月17日、第21回「ニフティ温泉 年間ランキング2026」の結果を発表しました。全国総合1位は竜泉寺の湯 草加谷塚店（埼玉県草加市）、2位は横濱スパヒルズ 竜泉寺の湯（神奈川県）、3位は熊谷天然温泉 花湯スパリゾート（埼玉県熊谷市）。初の「殿堂入り」には美楽温泉 SPA-HERBSが選ばれました。12月7日の本サイトの予告記事でお伝えした発表が実際に行われたため、結果を公式発表で整理します。",
  "publishedAt": "2026-12-18",
  "updatedAt": "2026-12-18",
  "facilityIds": [
    "si-saitama-1545",
    "si-kanagawa-2187",
    "si-saitama-4583",
    "hyogo-user-ttbeet",
    "si-saitama-1469",
    "st-saitama-1686"
  ],
  "points": [
    "全国総合1位は竜泉寺の湯 草加谷塚店、2位は横濱スパヒルズ 竜泉寺の湯、3位は熊谷天然温泉 花湯スパリゾート。5位にも湘南RESORT SPA 竜泉寺の湯が入り、運営のオークランド観光開発は「TOP5に3施設」と発表した",
    "対象はニフティ温泉に掲載中の全国23,072施設。集計期間は2025年12月1日から2026年11月30日で、ユーザー投票・閲覧数・口コミ・クーポン利用状況などから選出。今年は20種類の賞が設けられた",
    "初の「殿堂入り」は美楽温泉 SPA-HERBS（埼玉県さいたま市）。連続で全国の頂点に立ち続けてきたことが理由とされる",
    "西日本総合1位は有馬温泉 太閤の湯（兵庫県）、ニューオープン部門の全国1位はOYUGIWA にいざ温泉（埼玉県、2026年5月オープン）。受賞記念クーポンは2026年12月17日から2027年3月31日まで配布中"
  ],
  "body": [
    {
      "type": "p",
      "text": "ニフティライフスタイルが運営する温泉・スパ情報サービス「ニフティ温泉」は2026年12月17日、第21回「ニフティ温泉 年間ランキング2026」を発表しました。このランキングは2005年に始まり、今年で21回目です。対象はニフティ温泉に掲載中の全国23,072件の温浴施設で、集計期間は2025年12月1日から2026年11月30日。ユーザー投票、閲覧数、口コミ、クーポン利用状況など総合的な観点から選出され、今年は20種類の賞が設けられました。12月7日に本サイトでお伝えした「12月17日発表」の予告どおりの発表で、ここでは結果を公式情報で整理します。"
    },
    {
      "type": "h2",
      "text": "全国総合TOP3は草加・横浜・熊谷。竜泉寺の湯が1位と2位を占めた"
    },
    {
      "type": "p",
      "text": "全国総合の第1位は、埼玉県草加市の「竜泉寺の湯 草加谷塚店」でした。公式の紹介では、水温や深さにこだわった水風呂や「ほたるの炭酸泉」など種類豊富なお風呂とサウナが好評で、1万冊以上の漫画がある休憩室にはコワーキングエリアも備えるとされています。第2位は神奈川県横浜市の「横濱スパヒルズ 竜泉寺の湯」で、天然温泉や3つの炭酸泉、多様なサウナと、岩盤浴が中心のリラクゼーションスペース「forest villa」が特徴と紹介されています。第3位は埼玉県熊谷市の「熊谷天然温泉 花湯スパリゾート」です。1位と2位を同じ「竜泉寺の湯」ブランドが占める結果になりました。"
    },
    {
      "type": "table",
      "caption": "ニフティ温泉 年間ランキング2026の主な結果（主催者公式発表・受賞企業発表）",
      "headers": [
        "区分",
        "施設",
        "所在地"
      ],
      "rows": [
        [
          "全国総合 第1位",
          "竜泉寺の湯 草加谷塚店",
          "埼玉県草加市"
        ],
        [
          "全国総合 第2位",
          "横濱スパヒルズ 竜泉寺の湯",
          "神奈川県横浜市"
        ],
        [
          "全国総合 第3位",
          "熊谷天然温泉 花湯スパリゾート",
          "埼玉県熊谷市"
        ],
        [
          "全国総合 第5位",
          "湘南RESORT SPA 竜泉寺の湯",
          "神奈川県茅ヶ崎市"
        ],
        [
          "西日本総合 第1位",
          "有馬温泉 太閤の湯",
          "兵庫県神戸市"
        ],
        [
          "ニューオープン部門 全国第1位",
          "OYUGIWA にいざ温泉",
          "埼玉県新座市"
        ],
        [
          "殿堂入り",
          "美楽温泉 SPA-HERBS",
          "埼玉県さいたま市"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "運営会社は「TOP5に3施設、22項目で1位」と発表"
    },
    {
      "type": "p",
      "text": "草加谷塚店などを運営するオークランド観光開発は同日、受賞のプレスリリースを出し、全国総合の第5位に「湘南RESORT SPA 竜泉寺の湯」（神奈川県茅ヶ崎市）が入ったこと、グループの3施設が全国総合TOP5に入ったこと、グループ全体で10施設が受賞し、全国・エリア・都県・部門を合わせて22項目で第1位を獲得したことを発表しました。部門別では、「行ってみたい施設」部門の全国第1位が草加谷塚店（2年連続）、「コスパがいい」部門の全国第1位が横濱スパヒルズ 竜泉寺の湯、「おふろパス人気施設」部門の全国第1位が天空スパヒルズ 竜泉寺の湯 名古屋守山本店とされています。また、2026年3月に開業した「サウナメッツァ大井町トラックス」は、ニューオープン部門（東日本）で第3位に選ばれたとしています。"
    },
    {
      "type": "h2",
      "text": "初の殿堂入りはSPA-HERBS。西日本1位は太閤の湯、ニューオープン1位はOYUGIWA にいざ温泉"
    },
    {
      "type": "p",
      "text": "今年は初めて「殿堂入り」が設けられ、連続で全国の頂点に立ち続けてきた埼玉県さいたま市の「美楽温泉 SPA-HERBS」が選出されました。SPA-HERBSはニフティ温泉のランキングで長く上位を占めてきた施設で、本サイトでも11月の感謝祭の記事で取り上げています。西日本総合の第1位は、兵庫県の「有馬温泉 太閤の湯」で、金泉・銀泉と両者をブレンドした「天下の湯」、炭酸泉や蒸し風呂、溶岩サウナが紹介されています。ニューオープン部門の全国第1位は、2026年5月にオープンした埼玉県新座市の「OYUGIWA にいざ温泉」で、天然温泉の黒湯やシルク湯、静岡産茶葉の香りのオートロウリュサウナが特徴とされています。"
    },
    {
      "type": "h2",
      "text": "受賞記念クーポンは2027年3月31日まで。年末年始の行き先選びに"
    },
    {
      "type": "p",
      "text": "発表にあわせて、ニフティ温泉では受賞記念の限定クーポン・チケットが配布されています。公式ページに掲載された例では、熊谷天然温泉 花湯スパリゾートの温活利用料800円引き（平日限定）などがあり、利用可能期間は2026年12月17日から2027年3月31日までです。年末年始や冬休みに、ランキング上位の施設へ出かける計画を立てる際の材料になります。なお、順位や部門の全体像は公式の年間ランキングページで確認できます。クーポンの内容と配布状況は変わることがあるため、利用前に公式ページで最新情報を確認してください。"
    }
  ],
  "action": "年末年始の行き先選びに、公式の年間ランキングページで上位施設と受賞記念クーポンを確認する",
  "caution": "順位はニフティ温泉の集計方法（投票・閲覧数・口コミ・クーポン利用状況など）によるものです。クーポンの内容・配布期間は変更される場合があるため、利用前に公式ページで最新情報を確認してください。",
  "sources": [
    {
      "type": "official",
      "label": "ニフティ温泉 年間ランキング2026 公式ページ",
      "url": "https://onsen.nifty.com/rank/year/"
    },
    {
      "type": "pr",
      "label": "オークランド観光開発 プレスリリース「全国約23,000施設の中から『竜泉寺の湯』が全国総合1位・2位をW受賞！」（PR Times、2026年12月17日）",
      "url": "https://prtimes.jp/main/html/rd/p/000000054.000030467.html"
    }
  ],
  "sourcesCheckedAt": "2026-12-18",
  "heroAlt": "温泉ランキングのトロフィーと湯けむりのイメージ（生成画像）"
},
{
  "slug": "carappo-gym-bath-house-renewal-2026",
  "searchTitle": "CARAPPO GYM & BATH HOUSE（虎ノ門ヒルズ）の料金｜限定50名のメンバー、入会金33,000円・月会費28,000円",
  "status": "published",
  "category": "renewal",
  "prefecture": "東京都",
  "title": "ジムのスパが「目的地」に変わる！ 虎ノ門ヒルズCARAPPOが12月14日に「GYM & BATH HOUSE」へ刷新――堀田湯が総合監修、サウナは4室をHARVIAでアップデート",
  "lead": "ルネサンスが運営する虎ノ門ヒルズの会員制ウェルビーイング施設「CARAPPO 虎ノ門ヒルズ」は2026年12月14日、「CARAPPO GYM & BATH HOUSE」へリニューアルオープンしました。銭湯「堀田湯」がSPAエリアを総合監修し、サウナはTTNEの監修で男女各2室・計4室を刷新。温浴を目的に通う限定50名の新プランも同日から募集が始まっています。ルネサンスの公式発表で確認しました。",
  "publishedAt": "2026-12-19",
  "updatedAt": "2026-12-19",
  "facilityIds": [
    "manual-tokyo-carappo-toranomon"
  ],
  "points": [
    "リニューアルオープンは2026年12月14日（月）。所在地は虎ノ門ヒルズ ステーションタワー5Fで、日比谷線「虎ノ門ヒルズ」駅直結",
    "新プラン「BATH HOUSEメンバー」は限定50名で同日募集開始。入会金33,000円（税込）・月会費28,000円（税込）",
    "サウナは「熱と蒸気を味わう KU:」と「薬草の香りを楽しむ MU:」の2体験を男女各2室・計4室で提供し、ヒーターはHARVIAを中心に選定",
    "営業時間は月〜金7:00〜23:00、土日祝9:00〜21:00。休館日は第2・第4日曜日、年末年始、施設メンテナンス日"
  ],
  "body": [
    {
      "type": "p",
      "text": "株式会社ルネサンスは2026年12月1日、同社が運営し東急不動産が事業主を務める総合ウェルビーイング施設「CARAPPO 虎ノ門ヒルズ」（東京都港区虎ノ門2-6-3、虎ノ門ヒルズ ステーションタワー5F）が、同年12月14日（月）より「CARAPPO GYM & BATH HOUSE」へリニューアルオープンすると発表しました。2024年10月に開業したワンフロア約2,000平方メートルの会員制施設で、今回の刷新の狙いは、トレーニング後に立ち寄るスパを、サウナや温浴そのものを目的に通う「BATH HOUSE」へ進化させることです。人気銭湯「堀田湯」との協業が、その中核に置かれています。"
    },
    {
      "type": "h2",
      "text": "堀田湯がSPAエリアを総合監修。温浴のプロが空間と運営を担う"
    },
    {
      "type": "p",
      "text": "SPAエリア「BATH HOUSE」の総合監修・運営は株式会社堀田湯が担います。堀田湯は都内の老舗銭湯をはじめ温浴施設の企画・運営プロデュースを手がけてきた温浴運営のプロフェッショナルで、CARAPPOでは空間と体験づくりから日々の運営までを総合監修します。コンセプトは「Farm to Spa」で、産地で育まれた薬草やハーブなどの植物素材を活かした温浴体験を展開します。人気の薬草サウナやハーブ湯を、素材本来の香りや個性を感じられる形で提供し、都市の中心にいながら自然とのつながりを感じられる時間を創出するとしています。さらに、アウフグースやアイスバスなどのプログラムを順次導入し、毎月配信するお風呂カレンダーを通じて季節ごとに変化する体験も用意されます。"
    },
    {
      "type": "h2",
      "text": "サウナは「KU:」と「MU:」の2体験、計4室。TTNEがHARVIAのヒーターを選定"
    },
    {
      "type": "p",
      "text": "サウナ監修パートナーは、サウナクリエイティブ集団のTTNEです。「ととのえ親方」こと松尾大と「サウナ師匠」こと秋山大輔が主宰するTTNEは、男湯・女湯それぞれの「KU:」「MU:」、計4室の空間特性やコンセプトに合わせ、1950年にフィンランドで創業しサウナヒーターで世界シェアNo.1を誇る「HARVIA（ハルビア）」を中心とした4台のサウナヒーターを選定しました。「KU:」は熱と蒸気を全身で味わうサウナ、「MU:」は薬草の香りと静けさを味わうサウナと位置づけられ、熱・蒸気・香りを楽しむ2つの体験がアップデートされています。セルフケアではトータルビューティーカンパニーのukaが参画し、浴場内のシャンプー、トリートメント、ボディウォッシュにuka商品を設置したほか、施設内にuka商品のPOP UPコーナーも展開します。"
    },
    {
      "type": "factbox",
      "title": "CARAPPO GYM & BATH HOUSEの概要（公式発表）",
      "rows": [
        {
          "label": "リニューアルオープン",
          "value": "2026年12月14日（月）"
        },
        {
          "label": "所在地",
          "value": "東京都港区虎ノ門2-6-3 虎ノ門ヒルズ ステーションタワー5F"
        },
        {
          "label": "営業時間",
          "value": "月〜金 7:00〜23:00／土日祝 9:00〜21:00"
        },
        {
          "label": "休館日",
          "value": "第2・第4日曜日、年末年始、施設メンテナンス日"
        },
        {
          "label": "BATH HOUSEメンバー",
          "value": "限定50名、入会金33,000円・月会費28,000円（いずれも税込）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "限定50名の「BATH HOUSEメンバー」は12月14日から募集開始"
    },
    {
      "type": "p",
      "text": "リニューアルに合わせて新設された「BATH HOUSEメンバー」は、サウナ・温浴・セルフケアを日常的に楽しめる会員プランで、募集は限定50名、募集開始日はリニューアル当日の2026年12月14日です。料金は入会金33,000円（税込）、月会費28,000円（税込）。申込みは公式のマイページでアカウントを作成し、「新規入会申込」ボタンから行う形です。ルネサンスは今回の刷新について、既存会員の満足度向上に加え、感度の高いサウナ・温浴ファンにも日常的に選ばれる施設を目指すとしています。ジムの付帯設備だったスパを、温浴を目的に通う場所へ作り替えるという今回の転換は、都市型施設のサウナの位置づけが変わりつつあることを示す事例と言えます。"
    },
    {
      "type": "h2",
      "text": "訪問前に公式サイトで休館日と募集状況の確認を"
    },
    {
      "type": "p",
      "text": "CARAPPOは会員制施設のため、利用には会員登録が必要です。第2・第4日曜日は休館日で、年末年始や施設メンテナンス日も休館となります。BATH HOUSEメンバーは50名の限定募集のため、検討する場合は公式サイトで募集状況を早めに確認してください。営業時間やプログラムの導入時期は変更される場合があるため、訪問前には公式サイトの最新案内を確認するのが確実です。"
    }
  ],
  "action": "会員制施設のため、公式サイトでBATH HOUSEメンバーの募集状況と休館日を確認してから検討する",
  "caution": "BATH HOUSEメンバーは限定50名の募集で、満員になり次第締め切られる可能性があります。営業時間・休館日・プログラム内容は変更される場合があるため、公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "株式会社ルネサンス プレスリリース「CARAPPOが温浴を目的に通うウェルビーイング拠点へ進化 虎ノ門ヒルズに『CARAPPO GYM & BATH HOUSE』誕生」（2026年12月1日）",
      "url": "https://www.s-renaissance.co.jp/file.jsp?id=13220"
    },
    {
      "label": "CARAPPO 公式サイト",
      "url": "https://www.carappo-official.com/"
    }
  ],
  "sourcesCheckedAt": "2026-12-19",
  "heroAlt": "虎ノ門ヒルズの温浴施設リニューアルを伝えるタイトルカード"
},
{
  "slug": "ofuro-no-osama-machida-renewal-2026",
  "searchTitle": "おふろの王様 町田店のリニューアル｜2026年12月21日、キングスサウナと冷浴SISU COOLING",
  "status": "published",
  "category": "renewal",
  "prefecture": "神奈川県",
  "title": "吉野桧の「キングスサウナ」と「浴びる冷浴」がやってくる！ おふろの王様 町田店が12月21日にリニューアルオープン――休憩スペースは約2,200冊のコミックで約30人規模に",
  "lead": "東京建物リゾートが運営する日帰り温浴施設「おふろの王様 町田店」（神奈川県相模原市）は2026年12月21日（月）にリニューアルオープンします。コンセプトは「マチのエンガワ」。奈良吉野桧の「キングスサウナ」、蒸気と気流を見直した「富士山溶岩蒸風呂」、水に浸からない冷浴「SISU COOLING」が新登場し、ゲームコーナーはコミック約2,200冊の休憩スペースへ生まれ変わります。運営会社の公式発表で確認しました。",
  "publishedAt": "2026-12-19",
  "updatedAt": "2026-12-19",
  "facilityIds": [
    "si-4356"
  ],
  "points": [
    "リニューアルオープンは2026年12月21日（月）。日帰り温浴施設「おふろの王様 町田店」（神奈川県相模原市）",
    "「キングスサウナ」は奈良吉野桧の内装とオートロウリュ。男性側には微細ミストと強力送風の「浴びる冷浴 SISU COOLING」を新設",
    "旧ゲームコーナーは休憩スペースへ転換し、コミック約2,200冊・マッサージ機を備えて約30人が過ごせる空間に",
    "食事処「王寿庵」は114席に再編しモバイルオーダーを導入。露天の壺風呂は電気箱風呂「揉兵衛」に変更"
  ],
  "body": [
    {
      "type": "p",
      "text": "東京建物リゾート株式会社は2026年12月16日、同社が運営する日帰り温浴施設「おふろの王様 町田店」（神奈川県相模原市）を、同年12月21日（月）にリニューアルオープンすると発表しました。コンセプトは「マチのエンガワ」で、地域の利用者が日常の中で気軽に立ち寄り、入浴前後も思い思いに過ごせる施設を目指し、館内空間と温浴設備を幅広く刷新します。木の質感や柔らかな照明を取り入れて館内の居心地を高めるとともに、従来のゲームコーナーを休憩スペースへ転換し、食事処の客席も再編しました。従来から親しまれている黒湯の天然温泉の魅力はそのままに、入浴、食事、休憩、サウナまで、施設で過ごす時間の質を高める改修です。"
    },
    {
      "type": "h2",
      "text": "奈良吉野桧の「キングスサウナ」と、蒸気を見直した「富士山溶岩蒸風呂」"
    },
    {
      "type": "p",
      "text": "サウナまわりの目玉は2つあります。1つ目は「キングスサウナ」で、古来より大規模木造建築で使われている奈良吉野桧を内装に採用しました。高い耐久性と節の少ない美しい木目が特徴で、オートロウリュによる熱と蒸気が桧の香りを引き立て、木の質感・熱・香りを楽しめるサウナ体験を提供します。2つ目は、富士山の溶岩を使用した町田店従来からの設備「富士山溶岩蒸風呂」（スチームサウナ）で、蒸気や気流を調整して室内の温度ムラを抑えるとともに、黒を基調とした内装、木目調の壁面や床面マットを見直し、清潔感と快適性を高めました。蒸気が湧き出す音に耳を傾けながら、身体を包み込む熱に身を委ねる空間へと生まれ変わるとしています。"
    },
    {
      "type": "h2",
      "text": "水に浸からない「浴びる冷浴 SISU COOLING」は男性側に新設"
    },
    {
      "type": "p",
      "text": "男性側には、「富士山溶岩蒸風呂」前の風除室に「SISU COOLING」を新設しました。微細ミストと強力送風による、水に浸からない「浴びる冷浴」が特徴で、水風呂が苦手な人やサウナを利用しない人にも、新しいクールダウンの楽しみ方を提案します。浴室ではこのほか、内風呂・露天風呂の一部浴槽の構成を見直して同時に入浴できる人数を増やすなど入浴環境を改善。男女の露天エリアでは従来の壺風呂2つを箱風呂へ変更し、電気による「おす・もむ・たたく」を繰り返すような刺激を楽しめる電子マッサージ風呂「揉兵衛」を導入しました。ととのいスペースも増設され、お風呂やサウナの後に外気に触れながら休める場所が充実しています。なお電気風呂には利用できない人や注意事項があるため、館内掲示の確認が必要です。"
    },
    {
      "type": "table",
      "caption": "おふろの王様 町田店リニューアルの主な内容（運営会社公式発表）",
      "headers": [
        "区分",
        "内容"
      ],
      "rows": [
        [
          "サウナ",
          "奈良吉野桧の「キングスサウナ」（オートロウリュ）／「富士山溶岩蒸風呂」の蒸気・気流を刷新"
        ],
        [
          "冷浴",
          "男性側に「SISU COOLING」（微細ミストと強力送風の浴びる冷浴）を新設"
        ],
        [
          "休憩",
          "旧ゲームコーナーを休憩スペースへ転換。コミック約2,200冊、約30人規模"
        ],
        [
          "食事",
          "食事処「王寿庵」を114席に再編、モバイルオーダーを導入"
        ],
        [
          "浴槽",
          "露天の壺風呂を電気箱風呂「揉兵衛」へ変更、ととのいスペースを増設"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "休憩スペースはコミック約2,200冊で約30人、食事処は114席に"
    },
    {
      "type": "p",
      "text": "入浴前後の過ごし方も大きく変わります。従来のゲームコーナーは、椅子でくつろぐ、寝転ぶ、コミックを読むなど利用の仕方を選べる休憩スペースへ転換され、マッサージ機も配置されました。約2,200冊のコミックを備え、約30人が過ごせる空間です。食事処「王寿庵」は客席の配置を見直して114席を備える空間にリニューアルし、一人での食事から家族・グループでの利用まで対応しやすい席構成に再編するとともに、モバイルオーダーを導入しました。リニューアル以前から人気があった、地元の養鶏場「小川フェニックス」でとれる鳳凰卵を使ったオムライスなどの卵料理は、引き続き味わえます。"
    },
    {
      "type": "h2",
      "text": "黒湯の天然温泉はそのままに。営業時間と料金は公式サイトで確認を"
    },
    {
      "type": "p",
      "text": "町田店では、黒湯の天然温泉を引き続き楽しめます。今回の改修は、従来から親しまれてきたお風呂の魅力を大切にしながら、入浴前後の食事・休憩、サウナや冷浴などの楽しみ方を広げたものです。リニューアルオープン当日の12月21日前後は混雑も予想されるため、営業時間・料金などの詳細は「おふろの王様 町田店」公式サイトで確認してから出かけてください。電気風呂の注意事項など、設備ごとの利用条件も館内掲示とあわせて確認するのが確実です。"
    }
  ],
  "action": "12月21日のリニューアルオープン後に、公式サイトで営業時間と料金を確認してから訪れる",
  "caution": "「SISU COOLING」は男性側のみの設備です。電気風呂には利用できない人や注意事項があります。営業時間・料金は変更される場合があるため、公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "東京建物リゾート株式会社 プレスリリース「『おふろの王様 町田店』12月21日リニューアルオープン」（2026年12月16日、PR TIMES配信）",
      "url": "https://beauty.oricon.co.jp/pressrelease/3137507/"
    },
    {
      "label": "おふろの王様 公式サイト",
      "url": "https://www.ousama2603.com/"
    }
  ],
  "sourcesCheckedAt": "2026-12-19",
  "heroAlt": "おふろの王様町田店のリニューアルオープンを伝えるタイトルカード"
},
{
  "slug": "goodsauna-sapporo-yuzu-campaign-2026",
  "searchTitle": "goodsauna & spa SAPPOROのゆずキャンペーン｜2026年12月14日〜20日、ゆずロウリュは週末3日間",
  "status": "published",
  "category": "event",
  "prefecture": "北海道",
  "title": "北海道で「本物のゆず湯」！ goodsauna & spa SAPPOROのゆずキャンペーン2026は12月20日まで――週末3日間はゆずロウリュと各500円のゆずドリンクも",
  "lead": "札幌・すすきのの「goodsauna & spa SAPPORO」は、冬至に合わせた「ゆずキャンペーン2026」を開催中です。埼玉県ときがわ町から直送したゆずの湯は12月20日（日）まで、週末3日間（18日〜20日）は4Fサウナ室の「ゆずロウリュ」と、ラウンジのゆずサワー・ゆずハイボール（各500円・税込）も提供されます。運営するグッドルームの公式発表で確認しました。",
  "publishedAt": "2026-12-19",
  "updatedAt": "2026-12-19",
  "facilityIds": [
    "si-105166"
  ],
  "points": [
    "ゆず湯は2026年12月14日（月）〜20日（日）。ゆずは埼玉県比企郡ときがわ町の農家から直送",
    "ゆずロウリュとゆずドリンクの提供は12月18日（金）〜20日（日）の週末3日間限定。ロウリュは女性17:00／男性19:00・21:00",
    "ゆずサワー・ゆずハイボールは各500円（税込）。お酒を飲まない人向けのゆずソフトドリンクも用意",
    "施設はCOCONO SUSUKINO 3階（札幌市中央区南4条西4-1-1）。営業時間は11:00〜翌10:00（最終入店9:30）"
  ],
  "body": [
    {
      "type": "p",
      "text": "グッドルーム株式会社は、北海道札幌市の複合施設「COCONO SUSUKINO」内にある「goodsauna & spa SAPPORO（グッドサウナ アンド スパ サッポロ）」で、冬至に合わせた「ゆずキャンペーン2026」を開催しています。寒冷地の北海道では、冬至の時期に肉厚で香り高い国産ゆずを大量に確保することが難しく、本州のような本格的なゆず湯は希少な体験です。昨年の初開催での好評を受け、今年も埼玉県比企郡ときがわ町の農家から、皮が厚く香りの強いブランドゆずを直接仕入れて実施しています。お風呂・サウナ・ラウンジの館内すべてで、冬の風物詩であるゆずの香りと味わいを楽しめる企画です。"
    },
    {
      "type": "h2",
      "text": "ゆず湯は12月20日まで。ときがわ町直送のゆずを大浴場に浮かべる"
    },
    {
      "type": "p",
      "text": "大浴場の湯船には、産地直送の新鮮なゆずが浮かべられています。厚い皮から溶け出す精油成分が湯気とともに豊かな香りを放ち、冷え込んだ体を温めます。ゆず湯の期間は2026年12月14日（月）から20日（日）までです。冬至（2026年は12月21日）の前日まで楽しめる設定で、週末にすすきのへ出かける予定のある人にとっては、この週末が今年のゆず湯の最終盤となります。ゆず湯は変わり湯の一種で、湯に浮かぶ実そのものの香りを楽しむのが醍醐味です。長湯をしすぎず、香りを楽しみながら区切って入るのがおすすめです。"
    },
    {
      "type": "h2",
      "text": "週末3日間は4Fサウナ室で「ゆずロウリュ」。時間は女性17:00、男性19:00と21:00"
    },
    {
      "type": "p",
      "text": "12月18日（金）から20日（日）の週末3日間限定で、4Fサウナ室では「ゆずロウリュ（アウフグース）」が実施されます。ゆずの香りをまとったロウリュと、アウフグースマスターによる熱波がサウナ室に広がり、柑橘の香りに包まれながら発汗できます。実施時間は女性17:00、男性19:00と21:00です。熱波の回はサウナ室が混み合うこともあるため、参加したい場合は時間に余裕を持ってサウナエリアへ向かってください。熱さが強ければ途中退出して問題ありません。香りの強い回は、通常のロウリュより体感が変わることもあるので、無理のない範囲で受けるのが基本です。"
    },
    {
      "type": "factbox",
      "title": "ゆずキャンペーン2026の概要（運営会社公式発表）",
      "rows": [
        {
          "label": "ゆず湯",
          "value": "2026年12月14日（月）〜20日（日）"
        },
        {
          "label": "ゆずロウリュ／ゆずドリンク",
          "value": "2026年12月18日（金）〜20日（日）の3日間"
        },
        {
          "label": "ロウリュ実施時間",
          "value": "女性 17:00／男性 19:00・21:00（4Fサウナ室）"
        },
        {
          "label": "ゆずドリンク価格",
          "value": "ゆずサワー・ゆずハイボール 各500円（税込）"
        },
        {
          "label": "営業時間",
          "value": "11:00〜翌10:00（最終入店 9:30）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "湯上がりはラウンジで「飲むゆず」。各500円、ソフトドリンクも用意"
    },
    {
      "type": "p",
      "text": "サウナやお風呂の後にそのまま立ち寄れる館内ラウンジでは、週末限定の「ゆずサワー」「ゆずハイボール」が各500円（税込）で販売されます。お酒を飲まない人向けにゆずのソフトドリンクも用意されており、誰でも「飲むゆず」を楽しめます。なお20歳未満へのお酒の提供はできません。同施設はすすきの駅直結で最大23時間滞在でき、エリア最大級とされる約100平方メートルのサウナエリアを備えます。2026年1月のリニューアルでは男女各サウナ室へのハーブ蒸留器設置やラウンジ拡張が行われ、漫画約1,000冊の増冊やボードゲームも導入されました。仕事帰りにゆずの熱波を浴び、そのままラウンジでゆずサワーを傾ける、という過ごし方が今回の企画の提案です。"
    },
    {
      "type": "h2",
      "text": "キャンペーンは12月20日まで。時間と混雑は公式情報で確認を"
    },
    {
      "type": "p",
      "text": "ゆず湯・ゆずロウリュ・ゆずドリンクはいずれも2026年12月20日（日）で終了します。残り期間が短いため、行きたい人はこの週末のうちに予定を組んでください。ロウリュの実施時間や館内の混雑状況は変わる場合があるため、訪問前に施設の公式サイトや公式SNSで最新情報を確認するのが確実です。飲酒後のサウナ利用は避け、ゆずドリンクを楽しむのは湯上がりにとどめるなど、安全な順番で楽しんでください。"
    }
  ],
  "action": "12月20日までの期間内に、ロウリュの実施時間（女性17:00／男性19:00・21:00）を確認して訪れる",
  "caution": "キャンペーンは2026年12月20日（日）で終了します。20歳未満へのお酒の提供はできません。飲酒後のサウナ・入浴は避けてください。実施時間は変更される場合があるため公式情報で確認してください。",
  "sources": [
    {
      "label": "グッドルーム株式会社 プレスリリース「北海道・すすきので叶う、『本物のゆず湯』でととのう冬至体験！ goodsauna & spa SAPPOROで『ゆず熱波』＆『ゆずサワー・ハイボール』」（2026年12月18日、PR TIMES配信）",
      "url": "https://www.toonippo.co.jp/articles/-/2427177"
    },
    {
      "label": "goodsauna & spa SAPPORO 公式ページ（グッドルーム）",
      "url": "https://office.goodrooms.jp/goodsauna/goodsaunaandspa"
    }
  ],
  "sourcesCheckedAt": "2026-12-19",
  "heroAlt": "札幌のサウナ施設のゆずキャンペーンを伝えるタイトルカード"
},
{
  "slug": "ofurocafe-bijinyu-renewal-2026",
  "searchTitle": "おふろcafe bijinyuのリニューアル｜2026年12月16日オープン、ボードゲーム約70種とDAZN導入",
  "status": "published",
  "category": "renewal",
  "prefecture": "静岡県",
  "title": "ボードゲーム約70種に倍増、スポーツ観戦まで入った！ 静岡・おふろcafe bijinyuが12月16日にリニューアルオープン――「ニュートロ」ラウンジと全22品の湯上りグルメ",
  "lead": "静岡県静岡市の温浴施設「おふろcafe bijinyu（びじんゆ）」が2026年12月16日、店舗ロゴの刷新と館内エリア・サービスのアップデートを行い、リニューアルオープンしました。テーマは「遊ぶ」「食べる」「くつろぐ」。ボードゲームは従来の約2倍となる約70種類に増え、2階レストランエリアにはスポーツ観戦サービス「DAZN」を導入、グランドメニューも一新されました。運営に関わる温泉道場グループの公式発表で確認しました。",
  "publishedAt": "2026-12-20",
  "updatedAt": "2026-12-20",
  "facilityIds": [
    "manual-shizuoka-bijinyu"
  ],
  "points": [
    "リニューアルオープンは2026年12月16日。店舗ロゴや館内の一部エリア、サービスをアップデート",
    "ボードゲームは従来の約2倍の約70種類に拡充し、囲んで過ごせるプレイスペースも新設",
    "2階レストランエリアにスポーツ動画配信サービス「DAZN」を導入し、湯上がりにスポーツ観戦が可能に",
    "グランドメニューを一新。静岡おでん定食などが新登場し、おつまみ・一品料理は全22品",
    "所在地は静岡県静岡市葵区籠上15-15。運営は小長井産業で、温泉道場の温浴ブランド「おふろcafe」のフランチャイズ店"
  ],
  "body": [
    {
      "type": "p",
      "text": "株式会社温泉道場の温浴ブランド「おふろcafe」の店舗「おふろcafe bijinyu（びじんゆ）」（静岡県静岡市）が、2026年12月16日に店舗ロゴや館内の一部エリア、サービスをアップデートし、リニューアルオープンしました。今回の刷新のテーマは「遊ぶ」「食べる」「くつろぐ」で、ボードゲームの拡充やスポーツ観戦サービスの導入、グランドメニューの刷新、ラウンジ・レストラン空間の改装など、館内で過ごす時間の楽しみ方を幅広く更新しています。おひとりでのんびり過ごす時間はもちろん、友人や家族、恋人と一緒に楽しむ時間まで、それぞれのスタイルに合わせた新しい温浴施設の楽しみ方を提案する改修です。"
    },
    {
      "type": "h2",
      "text": "2階ラウンジ＆お食事処は「ニュートロ」な空間へ"
    },
    {
      "type": "p",
      "text": "空間の目玉は2階です。ラウンジとお食事処は、懐かしさを感じるレトロな雰囲気に現代的なデザインや新しい感性を掛け合わせた「ニュートロ」をコンセプトにリニューアルされました。ひとりで読書を楽しむ、友人とボードゲームを囲む、恋人や家族とゆっくり会話を楽しむ、といった過ごし方を受け止める、遊び心と居心地の良さを兼ね備えた空間です。漫画・書籍コーナーもアップデートされ、話題の最新漫画や人気作品をはじめ、さまざまなジャンルの書籍が随時追加される形になりました。何度訪れても新しい作品と出会えるコーナーを目指すといいます。おふろcafeはもともと、コーヒーや雑誌・コミック、マッサージチェアなどのサービスを備えた長時間滞在型の温浴ブランドで、今回の改修はその「滞在の質」をさらに押し上げる内容です。"
    },
    {
      "type": "h2",
      "text": "ボードゲームは約70種類に倍増。2階レストランにはDAZNを導入"
    },
    {
      "type": "p",
      "text": "「遊ぶ」の主役はボードゲームです。館内で楽しめるボードゲームはこれまでの約2倍となる約70種類に拡充され、定番のゲームから友人同士で盛り上がれるパーティーゲーム、家族で楽しめるゲームまで幅広いラインナップになりました。あわせて、ボードゲームを囲んでゆったり過ごせるプレイスペースも新設されています。もうひとつの新サービスが、2階レストランエリアへのスポーツ動画配信サービス「DAZN（ダゾーン）」の導入です。おふろ上がりに食事やドリンクを楽しみながらスポーツ観戦ができるようになり、お気に入りのチームの応援や、家族・友人と白熱する試合を楽しむ過ごし方が館内で完結します。温浴施設の滞在コンテンツとして、観戦需要を取り込む新しい試みです。"
    },
    {
      "type": "factbox",
      "title": "おふろcafe bijinyu リニューアルの概要（運営グループ公式発表）",
      "rows": [
        {
          "label": "リニューアル日",
          "value": "2026年12月16日"
        },
        {
          "label": "テーマ",
          "value": "「遊ぶ」「食べる」「くつろぐ」"
        },
        {
          "label": "ボードゲーム",
          "value": "従来の約2倍、約70種類に拡充。プレイスペースを新設"
        },
        {
          "label": "新サービス",
          "value": "2階レストランエリアに「DAZN」を導入"
        },
        {
          "label": "所在地",
          "value": "静岡県静岡市葵区籠上15-15"
        }
      ]
    },
    {
      "type": "h2",
      "text": "「湯上りグルメ」は静岡の食文化を充実。おつまみ・一品は全22品"
    },
    {
      "type": "p",
      "text": "「食べる」では、館内レストランのグランドメニューを一新し、静岡の食文化を楽しめるメニューが充実しました。新登場は「紅富士サーモンの炙り丼」や「朝霧高原豚の陶板焼き定食」、静岡の名店「おでんやおばちゃん」監修の「静岡おでん定食」などです。さらに、黒はんぺんフライや味噌串カツなど、湯上がりの一杯に合うおつまみや一品料理を全22品取り揃えました。地元食材と地元の名店監修を組み合わせ、食事だけでも訪れる理由になる構成です。なお「おふろcafe」は全国に11店舗を展開するブランドで、bijinyuは静岡県内のフランチャイズ店、運営者は小長井産業株式会社です。"
    },
    {
      "type": "h2",
      "text": "訪問前に営業時間と料金を公式サイトで確認を"
    },
    {
      "type": "p",
      "text": "リニューアル後の館内サービスは、ゲームの種類や上映・配信される試合、メニュー内容など、時期によって変わる要素も含まれます。年末年始は営業時間や料金が通常と異なる場合もあるため、訪問前には「おふろcafe bijinyu」公式サイトで最新の営業案内を確認してください。ボードゲームやDAZNの利用条件、混雑する時間帯の目安もあわせて確認しておくと、滞在の組み立てがしやすくなります。"
    }
  ],
  "action": "公式サイトで営業時間と料金を確認し、ボードゲームやDAZN観戦まで含めた滞在計画で訪れる",
  "caution": "ボードゲームの種類、DAZNで観戦できる試合、メニュー内容は時期により変わる場合があります。年末年始は営業時間が通常と異なる場合があるため、公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "株式会社ONDOホールディングス プレスリリース「静岡県静岡市のおふろcafe bijinyuが2026年12月16日にロゴを刷新してリニューアルオープン！ 館内サービスもパワーアップしました」（2026年12月18日、PR TIMES配信）",
      "url": "https://prtimes.com/main/html/rd/p/000001572.000034897.html"
    },
    {
      "label": "おふろcafe bijinyu 公式サイト",
      "url": "https://ofurocafe-bijinyu.com/"
    }
  ],
  "sourcesCheckedAt": "2026-12-20",
  "heroAlt": "静岡おふろcafe bijinyuのリニューアルオープンを伝えるタイトルカード"
},
{
  "slug": "yunohana-island-renewal-2026",
  "searchTitle": "湯の華アイランド（可児・湯の華温泉）のリニューアル｜2026年12月16日、男湯にバレルサウナ2基",
  "status": "published",
  "category": "renewal",
  "prefecture": "岐阜県",
  "title": "男湯にバレルサウナ2基が新登場！ 可児「湯の華温泉」が12月16日にリニューアルオープン――高温サウナは男女ともオートロウリュ化、女湯の炭酸風呂も拡大",
  "lead": "岐阜県可児市の日帰り温泉施設「湯の華温泉」（湯の華アイランド）が2026年12月16日（水）にリニューアルオープンしました。男湯はサウナエリアを新設・増床し、バレルサウナ2基と水風呂を新設。男女とも浴室内の高温サウナがオートロウリュサウナに変わり、女湯の炭酸風呂は広く生まれ変わりました。施設の公式案内（リニューアル告知チラシと公式サイトのお知らせ）で確認しました。",
  "publishedAt": "2026-12-20",
  "updatedAt": "2026-12-20",
  "facilityIds": [
    "manual-gifu-yunohana-island"
  ],
  "points": [
    "リニューアルオープンは2026年12月16日（水）。男湯はサウナエリアを新設・増床する大型改修",
    "男湯にはバレルサウナ2基と水風呂を新設。男女とも浴室内の高温サウナがオートロウリュサウナに変更",
    "女湯の炭酸風呂は広くリニューアル。カラオケルームには「LIVE DAM Ai」を新導入（通常1ルーム1時間1,000円）",
    "12月22日（冬至）には生ゆず風呂を実施。年末年始の営業案内も公式チラシで公表されている",
    "施設は名勝・木曽川国定公園エリアの「湯の華アイランド」内。天然温泉と日本最大級の岩盤スパ「発汗洞」を備える"
  ],
  "body": [
    {
      "type": "p",
      "text": "岐阜県可児市の「Spa Resort 湯の華アイランド」にある日帰り温泉「湯の華温泉」が、2026年12月16日（水）にリニューアルオープンしました。施設は秋から段階的に工事を進めており、公式サイトのお知らせでは、女性用炭酸風呂の拡張、男性用バレルサウナの新設と水風呂の増設、高温サウナのオートロウリュ化が案内されてきました。今回のオープンで男性サウナエリアが全面的に生まれ変わり、湯の華温泉のサウナ環境は大きく更新されています。天然温泉と岩盤スパを軸に一日滞在できる施設として知られる同施設にとって、サウナまわりの強化は滞在価値の底上げにつながる改修です。"
    },
    {
      "type": "h2",
      "text": "男湯はエリア新設・増床。バレルサウナ2基と水風呂が新登場"
    },
    {
      "type": "p",
      "text": "男湯の目玉は、新エリアの増床によるサウナエリアの新設です。樽型のバレルサウナが2基新設され、水風呂もあわせて新設されました。バレルサウナは丸い樽型の室内に熱が回りやすい構造で、屋外に近い開放感のある環境で汗をかけるのが持ち味です。従来の浴室内サウナに加えてバレルサウナが加わったことで、男湯では「浴室内でしっかり温まる」「バレルで景色とともに温まる」という入り分けができるようになりました。水風呂の増設も含め、サウナ→水風呂→休憩の動線が男湯側で大きく改善された形です。工事期間中は炭酸風呂や寝湯などが使えない時期もありましたが、今回のオープンで改修分が揃いました。"
    },
    {
      "type": "h2",
      "text": "男女とも高温サウナがオートロウリュに。女湯は炭酸風呂が拡大"
    },
    {
      "type": "p",
      "text": "浴室内の高温サウナは、男女ともオートロウリュサウナに変わりました。自動でサウナストーンに注水される仕組みのため、人の手によるロウリュのタイミングに左右されず、安定した熱と蒸気が保たれます。女湯では炭酸風呂が広く生まれ変わり、ゆったり浸かれる面積が増えました。炭酸風呂は湯に溶けた炭酸ガスで体が温まりやすいとされる人気の浴槽で、拡張によって混雑時の入りやすさも改善が見込まれます。サウナだけでなく、湯船側の快適性もあわせて底上げした改修です。なお、館内のカラオケルームには新しいカラオケシステム「LIVE DAM Ai」が新導入され、通常1ルーム1時間1,000円（2ルームあり）で利用できます。"
    },
    {
      "type": "factbox",
      "title": "湯の華温泉 リニューアルの概要（施設公式案内）",
      "rows": [
        {
          "label": "リニューアル日",
          "value": "2026年12月16日（水）"
        },
        {
          "label": "男湯",
          "value": "サウナエリア新設・増床。バレルサウナ2基と水風呂を新設"
        },
        {
          "label": "男女共通",
          "value": "浴室内の高温サウナがオートロウリュサウナに変更"
        },
        {
          "label": "女湯",
          "value": "炭酸風呂を広くリニューアル"
        },
        {
          "label": "その他",
          "value": "カラオケルームに「LIVE DAM Ai」を新導入"
        }
      ]
    },
    {
      "type": "h2",
      "text": "12月22日は生ゆず風呂。年末年始の営業案内も公表中"
    },
    {
      "type": "p",
      "text": "リニューアル後の最初の季節イベントとして、12月22日（火）の冬至には「生ゆず風呂」が実施されます。湯船に生のゆずを浮かべる変わり湯で、冬の湯の華温泉の風物詩です。12月24日・25日にはクリスマスビンゴ大会（15:00〜、参加1枚700円）も予定されています。年末年始については、湯の華温泉と湯の華市場・食堂それぞれの営業時間が公式チラシで案内されており、大晦日や元旦は通常と異なる時間になるため、訪問前に公式サイトで確認してください。毎月の恒例では、18日の「岩の日」と26日の「風呂の日」に無料券の進呈などの特典も案内されています。湯の華温泉は来館1,000万人を達成した施設で、絶景の天然温泉「美肌の湯」と日本最大級の岩盤スパを掲げており、今回のリニューアルは公式チラシでも「天然温泉と岩盤スパ、リニューアルしたサウナエリアでリフレッシュしよう」と打ち出されています。温泉、岩盤浴、サウナの3つが揃ったことで、一日滞在の組み立て方の幅がさらに広がりました。"
    },
    {
      "type": "h2",
      "text": "訪問前に公式サイトで営業時間と料金の確認を"
    },
    {
      "type": "p",
      "text": "湯の華アイランドは、湯の華温泉のほか、岩盤スパ「発汗洞」、湯の華市場、湯の華食堂、BBQ場やRVパーク、テントキャンプ場などを備える複合施設で、無料送迎バスも毎日運行されています。リニューアル直後や年末年始は混雑が予想されるため、営業時間・料金・送迎バスの時刻は公式サイトで確認してから出かけてください。新しいバレルサウナは男湯のみの設備です。女湯を利用する場合は、拡大した炭酸風呂とオートロウリュ化した高温サウナが今回の新しい楽しみになります。"
    }
  ],
  "action": "公式サイトで営業時間と送迎バスの時刻を確認し、新設のバレルサウナとオートロウリュサウナを体験しに行く",
  "caution": "バレルサウナ2基と水風呂の新設は男湯の設備です。年末年始は営業時間が通常と異なります。イベント内容や特典は変更される場合があるため、公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "湯の華温泉 公式リニューアル告知チラシ「湯の華アイランド広場 12月中旬 12/16（水）予定 リニューアルOPEN！」（湯の華アイランド公式サイト掲載PDF）",
      "url": "https://spa-yunohana.com/img/pdf/renewal.pdf"
    },
    {
      "label": "湯の華温泉 公式サイト お知らせ一覧（リニューアルのご案内）",
      "url": "http://www.spa-yunohana.com/spa/information.php?page=2"
    }
  ],
  "sourcesCheckedAt": "2026-12-20",
  "heroAlt": "可児湯の華温泉のリニューアルオープンを伝えるタイトルカード"
},
{
  "slug": "hotel-ichinose-sauna-renewal-2026",
  "searchTitle": "ホテル一乃瀬（志賀高原）の大浴場リニューアル｜2026年12月、ロウリュサウナと貸切檜風呂を新設",
  "status": "published",
  "category": "renewal",
  "prefecture": "長野県",
  "title": "スキー場直結ホテルに待望のロウリュサウナ！ 志賀高原「ホテル一乃瀬」の大浴場がリニューアル――天然水の水風呂と貸切檜風呂も新設",
  "lead": "長野県・志賀高原のスキー場直結ホテル「ホテル一乃瀬」の大浴場がリニューアルし、ロウリュサウナと貸切檜風呂がオープンしました。公式発表は2026年12月12日で、前日の案内どおりスキーシーズンの開幕に合わせて公開されています。新設のサウナは「念願のロウリュサウナ」で、水風呂には志賀高原の天然水が湧き出る冷たい水を使います。ホテルの公式発表で確認しました。",
  "publishedAt": "2026-12-20",
  "updatedAt": "2026-12-20",
  "facilityIds": [
    "manual-nagano-hotel-ichinose"
  ],
  "points": [
    "大浴場リニューアルの公式発表は2026年12月12日（前日10日に「明日からオープン」と予告）。ロウリュサウナと貸切檜風呂がオープンした",
    "新設サウナは「念願のロウリュサウナ」。水風呂は志賀高原の天然水が湧き出る冷たい水風呂で、サウナと水風呂の2つが今回の新設の核",
    "希望の多かった貸切風呂（檜風呂）も新設。大浴場が苦手な人や家族連れが使える有料の貸切湯",
    "大浴場は光明石温泉。ホテルにはお風呂が付いていない部屋も多いため、大浴場と貸切湯が滞在の中心になる",
    "ホテルは志賀高原一の瀬のスキー場直結。滑った後の体をサウナと天然水で整える使い方ができる"
  ],
  "body": [
    {
      "type": "p",
      "text": "長野県下高井郡山ノ内町の志賀高原にある「ホテル一乃瀬」は、2026年12月12日、大浴場のリニューアルを公式発表しました。目玉はサウナと貸切檜風呂の新設です。同ホテルは一の瀬エリアのスキー場に直結するリゾートホテルで、冬はスキー客でにぎわいます。公式案内では前日（12月10日）に「明日からオープン」と予告されており、スキーシーズンの本格化に合わせたタイミングでの公開となりました。もともと光明石温泉の大浴場を備えるホテルですが、今回の改修で「温泉に浸かる」だけでなく「サウナで整える」滞在ができるようになったのが大きな変化です。"
    },
    {
      "type": "h2",
      "text": "「念願のロウリュサウナ」を新設。水風呂は志賀高原の天然水"
    },
    {
      "type": "p",
      "text": "新設されたサウナは、ホテルが「念願のロウリュサウナ」と表現する本格仕様です。サウナストーンに水をかけて蒸気を発生させるロウリュができるサウナが、スキーリゾートのホテル大浴場に入りました。水風呂には、志賀高原の天然水が湧き出る冷たい水が使われており、公式案内は「志賀高原の天然水が湧き出る冷たい水風呂で整う事ができます」と紹介しています。標高の高いスキー場エリアならではの冷たい天然水は、滑って火照った体をクールダウンするのに向いた組み合わせです。サウナ、水風呂、そして大浴場の光明石温泉を行き来できる動線が、冬の一乃瀬の新しい滞在スタイルになります。"
    },
    {
      "type": "h2",
      "text": "貸切檜風呂も新設。大浴場が苦手な人と家族連れの受け皿に"
    },
    {
      "type": "p",
      "text": "もうひとつの新設が貸切風呂（檜風呂）です。公式案内では「希望の多かった貸切風呂も新設しました」とされ、大浴場が苦手な方、家族で入りたい方が使える設備として案内されています。貸切湯は有料です。同ホテルにはお風呂が付いていない部屋も多いため、宿泊者にとって入浴は大浴場か貸切湯が中心になります。リニューアルで大浴場側にサウナが入り、貸切側に檜風呂ができたことで、「みんなで大浴場」「家族だけで貸切」と使い分けられるようになりました。貸切風呂の予約方法や料金は、宿泊プランとあわせて公式サイトで確認してください。"
    },
    {
      "type": "factbox",
      "title": "ホテル一乃瀬 大浴場リニューアルの概要（ホテル公式発表）",
      "rows": [
        {
          "label": "公式発表",
          "value": "2026年12月12日（大浴場リニューアル）"
        },
        {
          "label": "サウナ",
          "value": "ロウリュサウナを新設"
        },
        {
          "label": "水風呂",
          "value": "志賀高原の天然水が湧き出る冷たい水風呂"
        },
        {
          "label": "貸切湯",
          "value": "貸切檜風呂を新設（有料）"
        },
        {
          "label": "大浴場",
          "value": "光明石温泉"
        }
      ]
    },
    {
      "type": "h2",
      "text": "ホテルは「まだまだ進化中」。今後の拡張にも含み"
    },
    {
      "type": "p",
      "text": "公式発表には「でも、まだまだ進化中です」という一文も添えられており、今回のリニューアルを到達点ではなく継続中の改善として位置づけています。サウナ設備の詳細な仕様（温度設定やロウリュの頻度など）は公式発表では明記されていないため、利用前にホテルへ確認するか、現地の案内で確かめるのが確実です。志賀高原は冬の積雪エリアのため、アクセスは天候と道路状況の影響を受けます。訪問時は公式サイトで営業・運行情報もあわせて確認してください。"
    },
    {
      "type": "h2",
      "text": "滑った後の「サウナ→天然水→温泉」が一乃瀬の新しい定番に"
    },
    {
      "type": "p",
      "text": "スキー場直結ホテルにロウリュサウナと天然水の水風呂が入ったことで、ゲレンデで冷えた体を熱いサウナで温め直し、冷たい天然水で締め、最後に光明石温泉の湯でほぐす、という流れが一乃瀬で完結するようになりました。夕食はビュッフェスタイルのレストラン「ビクトリア」が案内されており、滑る、整える、食べる、をホテル内で回せる滞在です。館内にはカフェ＆レストラン「ロッキー」もあり、ランチではふわとろの「オムライス」が人気と公式サイトで案内されています。教育旅行や合宿の受け入れにも対応するホテルのため、個人のスキー旅行だけでなく、グループでの滞在でも大浴場と貸切湯の使い分けが効いてきます。サウナの新設は、こうした幅広い宿泊層に向けた設備更新と見ることができます。今シーズン志賀高原へ行く予定がある人は、宿選びの比較材料に加えてみてください。貸切檜風呂は人気が出ることも予想されるため、利用したい場合は早めの確認がおすすめです。"
    }
  ],
  "action": "志賀高原の宿泊候補として、公式サイトで貸切檜風呂の料金と予約方法、サウナの利用条件を確認する",
  "caution": "貸切檜風呂は有料です。サウナの温度やロウリュの運用など詳細仕様は公式発表に明記がないため、利用前にホテルへ確認してください。冬季は積雪でアクセスに影響が出る場合があります。",
  "sources": [
    {
      "label": "ホテル一乃瀬 公式ブログ「大浴場リニューアル！サウナと貸切檜風呂がオープンしました」（2026年12月12日）",
      "url": "https://www.shigakogen.jp/ichinose/blog/hotel/the-large-public-bath-has-been-renovated/"
    },
    {
      "label": "ホテル一乃瀬 公式サイト（館内施設・光明石温泉の大浴場の案内）",
      "url": "https://www.shigakogen.jp/ichinose"
    }
  ],
  "sourcesCheckedAt": "2026-12-20",
  "heroAlt": "志賀高原ホテル一乃瀬の大浴場リニューアルを伝えるタイトルカード"
},
{
  "slug": "kinnokame-santa-festival-2026",
  "searchTitle": "生姜サウナ 金の亀（赤坂）のクリスマスイベント｜2026年12月21〜25日、ガチャ1回3,700円",
  "status": "published",
  "category": "event",
  "prefecture": "東京都",
  "title": "生姜マシマシの5日間！ 赤坂「金の亀」の金亀★サンタ祭2026は12月21〜25日、プレミアムガチャ3,700円と1,000円ミッションチケット",
  "lead": "東京・赤坂の生姜サウナ「金の亀」が、クリスマスイベント「金亀★サンタ祭2026」を2026年12月21日（月）から25日（金）まで開催します。期間中は毎日10時と19時に生姜ウィンタースパイスロウリュを実施し、生姜水とサミソの生姜も増量。24日と25日は、同時間のサウナチケットが1,000円で買えるミッションチケットも登場します。施設の公式発表で確認しました。",
  "publishedAt": "2026-12-21",
  "updatedAt": "2026-12-21",
  "facilityIds": [
    "si-tokyo-63706"
  ],
  "statusNote": "単一の公式発表（施設公式サイトのお知らせ）に基づく記事です。特典の在庫や当日の運用は公式サイトでご確認ください。",
  "points": [
    "開催は2026年12月21日（月）〜25日（金）の5日間。期間中は曜日限定イベントが休みになる",
    "生姜ウィンタースパイスロウリュは期間中毎日10:00と19:00に実施。生姜水の甘みとサミソの生姜は増し増し仕様",
    "クリスマス限定プレミアムガチャは1回3,700円（税込）。回した人全員に金亀新ロゴステッカーをプレゼント",
    "24日と25日限定のミッションチケットは、当日選んだコースと同時間のサウナチケットを1,000円（税込）で購入可。1人2枚まで、有効期限1カ月",
    "店頭でサウナハットを買うと、お土産サミソを1個プレゼント"
  ],
  "body": [
    {
      "type": "p",
      "text": "東京・赤坂の生姜サウナ「金の亀」は、クリスマスにちなんだイベント「金亀★サンタ祭2026」を2026年12月21日（月）から25日（金）まで開催すると公式サイトで発表しました。同店は生姜を使ったロウリュや生姜水、生姜味噌の「サミソ」で知られる生姜特化型のサウナで、年末の5日間は通常の曜日限定イベントを休みにして、クリスマス仕様の特典を5つ並べます。仕事帰りの平日夜にも寄れる日程で、初日は本日21日です。"
    },
    {
      "type": "h2",
      "text": "特典1と2：生姜ウィンタースパイスロウリュは毎日2回、生姜は増し増し"
    },
    {
      "type": "p",
      "text": "目玉のひとつが、クリスマス限定の「生姜ウィンタースパイスロウリュ」です。期間中は毎日10:00と19:00に実施され、朝サウナ派も仕事帰り派も受けられる時間設定になっています。あわせて、毎年恒例というクリスマス限定仕様で、生姜水の甘みとサミソの生姜が増し増しになります。生姜の辛みと甘みが通常より濃くなる5日間で、冬の冷えた体を生姜づくしで温める設計です。ロウリュの回ごとに混雑の度合いは変わるため、受けたい回がある人は早めの入館が無難です。"
    },
    {
      "type": "h2",
      "text": "特典3と4：ハット購入でサミソ、3,700円のプレミアムガチャも登場"
    },
    {
      "type": "p",
      "text": "物販側の特典も2つあります。店頭でサウナハットを購入すると、お土産サミソが1個もれなく付いてきます。さらにクリスマス限定の「プレミアムガチャ」が1回3,700円（税込）で登場し、高級サウナハットや限定Tシャツ、サウナチケット、新作のカメキチぬいぐるみなどが入っていると案内されています。期間中にガチャを回した人には、金亀の新ロゴステッカーがもれなくプレゼントされます。ガチャの中身は運次第ですが、ステッカーは全員分が用意されている点が通常のガチャと違うところです。"
    },
    {
      "type": "factbox",
      "title": "金亀★サンタ祭2026の概要（金の亀 公式発表）",
      "rows": [
        {
          "label": "開催期間",
          "value": "2026年12月21日（月）〜25日（金）"
        },
        {
          "label": "ロウリュ",
          "value": "生姜ウィンタースパイスロウリュを毎日10:00／19:00に実施"
        },
        {
          "label": "プレミアムガチャ",
          "value": "1回3,700円（税込）。回した人全員に新ロゴステッカー"
        },
        {
          "label": "ミッションチケット",
          "value": "24日・25日限定。同時間チケット1,000円（税込）、1人2枚まで、有効期限1カ月"
        },
        {
          "label": "注意",
          "value": "期間中は曜日限定イベントが休み"
        }
      ]
    },
    {
      "type": "h2",
      "text": "特典5：24日と25日は「同時間チケットが1,000円」のミッションチケット"
    },
    {
      "type": "p",
      "text": "クリスマスイブと当日の2日間限定で、「クリスマスミッションチケット」が販売されます。当日に選択して購入したサウナコースと同じ時間のサウナチケットを、1,000円（税込）で購入できる仕組みです。対象は当日、施設料を支払って入館した人限定で、フリータイムコースを選んだ場合は120分サウナチケットの購入が可能です。購入は1人2枚まで、有効期限は1カ月と案内されています。年明けにもう一度来る予定を作れるチケットで、年末の自分へのごほうびと年始のサウナ初めをセットで押さえられます。"
    },
    {
      "type": "h2",
      "text": "生姜づくしの5日間。行くなら受けたいロウリュの回から逆算を"
    },
    {
      "type": "p",
      "text": "サンタ祭の5日間は、ロウリュ、生姜水とサミソ、ガチャ、ミッションチケットと、館内の楽しみが通常より多層になっています。とくにミッションチケットは24日と25日の入館者だけが対象のため、この2日に行く人は買い忘れに注意してください。プレミアムガチャの景品やサミソの在庫には限りがあると考えられるため、確実に手に入れたい特典がある場合は早い日程・早い時間の来館が安心です。営業時間や料金コースの詳細は、来館前に金の亀の公式サイトで最新情報を確認してください。なお、金の亀は生姜を主役にしたサウナとして、通常期も生姜ロウリュや生姜水を提供している施設です。今回のサンタ祭は、そのレギュラーメニューがクリスマス仕様で増量され、季節限定のロウリュと物販特典が重なる5日間として設計されています。ふだんの生姜サウナを体験したことがある人にとっては「いつもとの違い」を楽しむ機会に、初めての人にとっては生姜づくしの構成をまとめて体験できる入門の機会になります。曜日限定イベントが休みになる分、館内の催しはサンタ祭の特典に集中するため、期間中は通常週と館内の雰囲気が変わる点も含めて楽しんでください。"
    }
  ],
  "action": "公式サイトで営業時間と料金コースを確認し、受けたいロウリュ（10:00／19:00）に合わせて入館時間を決める。24日・25日に行く場合はミッションチケットの購入を忘れずに",
  "caution": "期間中は曜日限定イベントがお休みです。ガチャの景品内容や特典は変更・終了する場合があるため、公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "生姜サウナ 金の亀 公式サイト お知らせ「金亀★サンタ祭2026開催」",
      "url": "https://kinnokame.com/news/campaign/1033/"
    }
  ],
  "sourcesCheckedAt": "2026-12-21",
  "heroAlt": "赤坂・金の亀のクリスマスイベント「金亀★サンタ祭2026」を伝えるタイトルカード"
},
{
  "slug": "spa-eas-daiku-aufguss-2026",
  "searchTitle": "SPA EAS（横浜）の第九アウフグース｜2026年12月28日・31日、フルート熱波師ヨシカワ、各回30名",
  "status": "published",
  "category": "event",
  "prefecture": "神奈川県",
  "title": "第九を歌いながら熱波を浴びる！ 横浜SPA EASの「第九アウフグース」は12月28日と31日、フルート熱波師ヨシカワ出演・各回30名",
  "lead": "横浜天然温泉SPA EAS（横浜市西区）が、年末イベント「第九アウフグース」を2026年12月28日（月）と31日（木）に開催します。会場は男女共用の映像演出サウナ「SAUNA IMMERSIA」で、出演はフルート熱波師ヨシカワ。ベートーヴェンの第九に合わせ、歌詞のスクリーン投影とフルートの生演奏、熱波が重なる特別回です。運営会社の公式発表で確認しました。",
  "publishedAt": "2026-12-21",
  "updatedAt": "2026-12-21",
  "facilityIds": [
    "si-kanagawa-2212"
  ],
  "points": [
    "開催は2026年12月28日（月）18時と、12月31日（木）13時・18時の全3回",
    "会場は男女共用映像演出サウナ「SAUNA IMMERSIA」。定員は各回30名",
    "出演はフルート熱波師ヨシカワ。熱波とフルートの生演奏に、大型スクリーンへ歌詞の一部を投影し、口ずさみ・熱唱も歓迎",
    "予約は入館後、館内のアウフグース予約機で受付。館内着が付いていないプランでは利用できない",
    "施設は横浜駅西口から徒歩5分、ハマボールビルディング5階・6階（フロント6階）"
  ],
  "body": [
    {
      "type": "p",
      "text": "神奈川県横浜市の「横浜天然温泉SPA EAS」は、2026年の締めくくりに向けた特別イベント「第九アウフグース」を、12月28日（月）と12月31日（木）の2日間に開催すると発表しました。題材はベートーヴェン作曲の交響曲第9番《合唱付き》で、出演はフルート熱波師ヨシカワ。熱波にフルートの生演奏が重なる、年末ならではの参加型アウフグースです。会場は館内の男女共用サウナ「SAUNA IMMERSIA」で、友人や家族と一緒に受けられる回になっています。"
    },
    {
      "type": "h2",
      "text": "開催は全3回。28日は18時、31日は13時と18時"
    },
    {
      "type": "p",
      "text": "日時は、12月28日（月）が18時の1回、12月31日（木）が13時と18時の2回で、全3回です。定員は各回30名。予約は事前の電話やウェブではなく、入館後に館内へ設置された「アウフグース予約機」で行う方式です。受けたい回が決まっている人は、入館したら先に予約機で席を押さえるのが確実です。なお、館内着が付いていないプランでは利用できないと案内されているため、入館プランの選択にも注意が必要です。大みそかの13時の回は、夜の年越し前に整えて帰れる時間帯として使いやすい構成です。"
    },
    {
      "type": "h2",
      "text": "歌詞はスクリーンに投影。「熱唱も歓迎」の参加型アウフグース"
    },
    {
      "type": "p",
      "text": "この回の特徴は、音楽との一体感です。サウナ室内の大型スクリーンには楽曲の歌詞の一部が映し出され、口ずさみながらの参加はもちろん、熱唱も歓迎と案内されています。フルート熱波師ヨシカワは、熱波を送るだけでなくフルートの生演奏も披露します。第九の壮大な音楽とフルートの音色、熱波が重なり合う中で、一年の疲れを汗と一緒に流す設計で、発表では「笑顔で一年を締めくくるサウナ時間」と紹介されています。歌う側も聴く側も楽しめるため、サウナ仲間と年末の思い出作りに向いた回です。"
    },
    {
      "type": "factbox",
      "title": "第九アウフグースの概要（SPA EAS 運営会社 公式発表）",
      "rows": [
        {
          "label": "開催日時",
          "value": "2026年12月28日（月）18:00／12月31日（木）13:00・18:00"
        },
        {
          "label": "会場",
          "value": "横浜天然温泉SPA EAS「SAUNA IMMERSIA」（男女共用）"
        },
        {
          "label": "出演",
          "value": "フルート熱波師ヨシカワ"
        },
        {
          "label": "定員",
          "value": "各回30名"
        },
        {
          "label": "予約",
          "value": "入館後、館内のアウフグース予約機で受付"
        },
        {
          "label": "注意",
          "value": "館内着が付いていないプランでは利用不可"
        }
      ]
    },
    {
      "type": "h2",
      "text": "会場「SAUNA IMMERSIA」は映像演出の男女共用サウナ"
    },
    {
      "type": "p",
      "text": "会場の「SAUNA IMMERSIA」は、「Immersion（没入）」をコンセプトにしたサウナ空間で、視界いっぱいに広がる大型ワイドスクリーンとサウナの熱気が融合した演出が特徴です。男女一緒に利用できる空間として設計されており、友人同士や家族で同じ回に入れます。第九アウフグースの歌詞投影も、この大型スクリーンがあるからこそ成立する企画です。SPA EAS自体は「Wellness Quest」をコンセプトに、天然温泉や多彩なサウナに加え、コワーキングスペースやライブラリーも備える滞在型施設で、イベント前後に館内で長く過ごせます。"
    },
    {
      "type": "h2",
      "text": "年の瀬の横浜で「歌って整える」。予約は入館直後に"
    },
    {
      "type": "p",
      "text": "28日は仕事納めの前後、31日は年越し当日と、どちらの日も年末の区切りに合わせやすい日程です。各回30名の定員制で、予約は入館後の先着方式のため、当日は早めの入館と予約機での手続きが鍵になります。施設は横浜駅西口から徒歩5分のハマボールビルディング5階・6階にあり、フロントは6階です。入館料金や館内着付きプランの内容は変わる場合があるため、来館前にSPA EASの公式サイトで最新情報を確認してください。年末の横浜はイルミネーションや買い物で駅周辺がにぎわう時期で、SPA EASはその中心部から徒歩5分の場所にあります。買い物や食事の合間に天然温泉とサウナで温まり、夕方の回で第九を浴びてから帰る、という一日の組み立ても可能です。28日の回は平日夜の1回のみ、31日は昼と夕方の2回と、選べる時間帯が日によって違うため、予定に合わせて日を選ぶことが大切です。歌詞投影と生演奏のある回は通常のアウフグースより音の要素が強いため、音楽イベントとして楽しみたい人にも向いています。"
    }
  ],
  "action": "公式サイトで入館プラン（館内着付きか）を確認し、当日は入館直後にアウフグース予約機で受けたい回を予約する",
  "caution": "各回定員30名で、予約は入館後の予約機受付のみです。館内着が付いていないプランでは参加できません。イベント内容は変更される場合があるため、公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "株式会社ミツウロコスポーツ プレスリリース「横浜天然温泉SPA EAS、みんなで歌って熱波を楽しむ！フルート熱波師ヨシカワによる『第九アウフグース』を12月28日・31日に開催」（2026年12月18日発表）",
      "url": "https://prtimes.jp/main/html/rd/p/000000403.000070816.html"
    },
    {
      "label": "横浜天然温泉SPA EAS 公式サイト",
      "url": "https://spa-eas.com/"
    }
  ],
  "sourcesCheckedAt": "2026-12-21",
  "heroAlt": "横浜SPA EASの年末イベント「第九アウフグース」を伝えるタイトルカード"
},
{
  "slug": "karinnoyu-shinshun-garapon-2027",
  "searchTitle": "おふろcafé かりんの湯の新春ガラポン｜2027年1月1日〜3日、1回1,000円、1等は金券10,000円分",
  "status": "published",
  "category": "event",
  "prefecture": "千葉県",
  "title": "三が日は「初風呂＆初サウナ」で運試し！ おふろcafé かりんの湯の新春ガラポンは1日100口限定・1回1,000円、1等は金券10,000円分",
  "lead": "千葉・香取の農園リゾートTHE FARM内「おふろcafé かりんの湯」が、2027年1月1日（金）から3日（日）の三が日限定で「新春ガラポン抽選会」を開催します。1回1,000円（税込）、各日10時から1日100口限定のハズレなし抽選で、1等は金券10,000円分です。運営会社の公式発表で確認しました。",
  "publishedAt": "2026-12-21",
  "updatedAt": "2026-12-21",
  "facilityIds": [
    "st-chiba-1781"
  ],
  "points": [
    "開催は2027年1月1日（金）〜3日（日）の三が日。各日10:00から販売開始し、なくなり次第終了",
    "参加料金は1回1,000円（税込）、各日100口限定。ハズレなしの抽選会",
    "1等は金券10,000円分。2等は120分回数券、3等はフリータイム回数券、8等にもフリータイム招待券が入る",
    "4等サウナハット、5等・6等はMOKUタオル（大・小）、7等はサ飯1品無料、9等は芋けんぴ3種",
    "入館料は別途必要。施設はセルフロウリュ式バレルサウナと漫画・雑誌1万冊を備える滞在型温浴"
  ],
  "body": [
    {
      "type": "p",
      "text": "千葉県香取市の農園リゾートTHE FARM内にある温浴施設「おふろcafé かりんの湯」は、2027年1月1日（金）から3日（日）の三が日限定で「新春ガラポン抽選会」を開催すると発表しました。年のはじまりに湯に浸かる「初風呂」と初サウナに、新年の運試しを重ねる企画です。抽選はハズレなしで、1等には金券10,000円分が用意されます。正月の帰省や初詣のついでに寄れる、年始らしいイベントになっています。"
    },
    {
      "type": "h2",
      "text": "各日100口限定、10時から販売。1回1,000円のハズレなし"
    },
    {
      "type": "p",
      "text": "ガラポンの販売は各日10:00からで、1日100口限定、なくなり次第終了です。参加料金は1回1,000円（税込）。三が日は混雑が予想されるため、確実に引きたい人は午前中の早い時間に館内へ入るのが安全です。景品は「引いた瞬間にうれしい」を形にしたハズレなしの構成で、最下位の9等でも芋けんぴ3種が当たります。なお、抽選への参加とは別に入館料がかかります。転売目的での購入は控えるよう案内されている点にも注意してください。"
    },
    {
      "type": "h2",
      "text": "1等は金券10,000円分。回数券と招待券が厚い景品構成"
    },
    {
      "type": "p",
      "text": "景品は全9等です。1等は金券10,000円分で、1,000円の参加料の10倍の価値があります。2等は120分回数券、3等はフリータイム回数券、8等にもフリータイム招待券が入り、温浴そのものに使える景品が厚く配置されています。物販系では4等にサウナハット、5等にMOKUタオル（大）、6等にMOKUタオル（小）、飲食系では7等にサ飯1品無料が入ります。金券や回数券は年始以降の来館動機にもなるため、近隣で通える人ほど価値が出るラインナップです。"
    },
    {
      "type": "factbox",
      "title": "新春ガラポン抽選会の概要（かりんの湯 運営会社 公式発表）",
      "rows": [
        {
          "label": "開催期間",
          "value": "2027年1月1日（金）〜3日（日）"
        },
        {
          "label": "販売開始",
          "value": "各日10:00〜（なくなり次第終了）"
        },
        {
          "label": "販売数",
          "value": "各日100口限定"
        },
        {
          "label": "参加料金",
          "value": "1回1,000円（税込）。入館料は別途"
        },
        {
          "label": "1等",
          "value": "金券10,000円分"
        },
        {
          "label": "その他の景品",
          "value": "回数券、フリータイム招待券、サウナハット、MOKUタオル、サ飯1品無料、芋けんぴ3種など（ハズレなし）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "初風呂の先にある「もうひとつのワクワク」という設計"
    },
    {
      "type": "p",
      "text": "かりんの湯は、天然温泉とセルフロウリュ式バレルサウナ、アウフグースイベントで知られる滞在型の温浴施設で、館内には1万冊の漫画・雑誌やハンモックがあり、裸足でくつろげる空間が広がっています。発表では、湯あがりのほっとほどけるタイミングに運試しを添えることで、初風呂をさらに楽しんでもらう狙いが説明されています。農園リゾートの中にあるため、家族連れや友人同士で一日過ごす年始の行き先としても組み立てやすい施設です。ガラポンは館内での実施で、景品内容は予告なく変更となる場合があります。"
    },
    {
      "type": "h2",
      "text": "三が日に香取方面へ行くなら、10時の販売開始を軸に計画を"
    },
    {
      "type": "p",
      "text": "1日100口という上限があるため、計画の軸は「10時の販売開始に間に合う入館」です。初風呂と初サウナで体を整え、湯上がりにガラポンを引く流れが自然で、午後は館内の漫画やハンモックでゆっくり過ごせます。金券や回数券が当たれば、年内の再訪計画まで一気に具体化します。営業時間や入館料、イベントの最新情報は変更される場合があるため、出発前にかりんの湯の公式サイトで確認してください。また、三が日は家族連れの来館が増える時期です。抽選会場の場所や並び方は当日の館内案内に従い、湯上がりの子どもと一緒に引く場合は周囲の通行の妨げにならないよう配慮すると、施設側も参加者側も気持ちよく年始を迎えられます。かりんの湯のあるTHE FARMは、グランピングやコテージ、カフェなどを備える農園リゾートで、温浴だけの立ち寄りでも、リゾート内の滞在と組み合わせても使えます。三が日は初詣や帰省の移動と重なる時期のため、道路の混雑を見込んで早めに出発し、10時の販売開始に余裕を持って間に合う計画が安心です。ガラポンで当たった回数券や招待券には利用条件がある場合があるため、当選した景品はその場で利用期限や使い方を確認しておくと、年始の再訪計画が立てやすくなります。"
    }
  ],
  "action": "公式サイトで三が日の営業時間と入館料を確認し、ガラポン販売開始の10時に間に合うよう入館する",
  "caution": "各日100口限定で、なくなり次第終了します。入館料は別途必要です。景品内容は予告なく変更となる場合があります。2026年12月30日に確かめたところ、公式サイトのお知らせは景品を10等まで（2等サウナパーカー、3等サウナハット、4等MOKUタオル（L）、10等THE FARM BASEお買物券1,000円分など）と載せており、この記事のプレスリリースの9等までの一覧と等級の中身が違います。景品は店で最新の内容を確認してください。",
  "sources": [
    {
      "label": "株式会社ザファーム プレスリリース「新年は『初風呂＆初サウナ』でととのい、福を引く。おふろcafé かりんの湯、新春ガラポン開催」（2026年12月18日発表）",
      "url": "https://prtimes.jp/main/html/rd/p/000000343.000020935.html"
    },
    {
      "label": "おふろcafé かりんの湯 公式サイト お知らせ「2027年最初の運試し！『初風呂＆初サウナ』の湯上がりには、三が日限定ガラポン抽選会へ。」",
      "url": "https://www.thefarm.jp/karinnoyu/news/3114/"
    }
  ],
  "sourcesCheckedAt": "2026-12-21",
  "heroAlt": "おふろcafé かりんの湯の三が日限定「新春ガラポン抽選会」を伝えるタイトルカード"
},

{
  "slug": "kobe-sauna-yuzuyu-2026",
  "searchTitle": "神戸サウナ＆スパのゆず湯｜2026年12月20日〜22日、ゆず3,000個を使用",
  "status": "published",
  "category": "event",
  "prefecture": "兵庫県",
  "title": "冬至の3日間はゆず3,000個の湯！ 神戸サウナ＆スパの「ゆず湯」は12月22日まで、露天風呂と小浴槽で実施",
  "lead": "神戸市中央区の「神戸サウナ＆スパ・レディススパ」が、2026年12月20日（日）から22日（火）の3日間、冬至の「ゆず湯」を実施しています。高知県の農園から直送された柚子を3日間で3,000個使用し、場所はメンズフロア7階の露天風呂とレディスフロア3階の小浴槽です。施設の公式発表で確認しました。",
  "publishedAt": "2026-12-22",
  "updatedAt": "2026-12-22",
  "facilityIds": [
    "hyogo-user-yru0ya"
  ],
  "points": [
    "開催は2026年12月20日（日）・21日（月）・22日（火）の3日間。最終日は冬至当日",
    "高知県の農園から直送された柚子を、3日間で3,000個使用",
    "実施場所はメンズフロア7Fの露天風呂と、レディスフロア3Fの小浴槽",
    "公式案内では、ゆず湯には血行を促進したり冷え性を緩和したりする働きや、果皮のクエン酸・ビタミンCによる美肌効果が期待できると説明されている"
  ],
  "body": [
    {
      "type": "p",
      "text": "兵庫県神戸市中央区の「神戸サウナ＆スパ・レディススパ」は、2026年12月20日（日）から22日（火）の3日間、冬至の「ゆず湯」を実施しています。12月22日（火）は冬至当日で、古くから「冬至の日にゆず湯に入ると風邪をひかずに冬を越せる」と言われてきました。高知県の農園から直送された香り高い柚子を、3日間で3,000個も使用する贅沢な変わり湯です。サウナでしっかり温まったあとに、柚子の浮かぶ湯で仕上げる、冬至らしい一日を過ごせます。"
    },
    {
      "type": "h2",
      "text": "3日間で柚子3,000個。高知の農園から直送"
    },
    {
      "type": "p",
      "text": "今回のゆず湯の主役は、高知県の農園から直送された柚子です。使用量は3日間で3,000個と案内されており、1日あたりに換算すると約1,000個規模になります。湯船に浮かぶ柚子の量が多いほど、湯気と一緒に立ちのぼる柑橘の香りも濃くなります。施設の公式案内では、ゆず湯には血行を促進したり、冷え性を緩和したりする働きや、ゆずの果皮に含まれるクエン酸やビタミンCによる美肌効果などが期待できると説明されています。冬至は一年で昼が最も短い日とされ、この日を境に寒さが本格化する時期でもあります。香りの強い柚子の湯で体の芯まで温まるという昔ながらの知恵を、大型サウナ施設の露天風呂で体験できるのが今回の企画です。"
    },
    {
      "type": "h2",
      "text": "場所はメンズ7階の露天風呂と、レディス3階の小浴槽"
    },
    {
      "type": "p",
      "text": "ゆず湯の実施場所は、メンズフロア7階の露天風呂と、レディスフロア3階の小浴槽です。男性側は露天風呂での実施のため、冬の外気に触れながら柚子の香りを楽しめます。女性側は小浴槽での実施で、落ち着いたスペースで香りの湯に浸かれます。神戸サウナ＆スパは神戸・三宮エリアの大型サウナ施設として知られ、サウナ、水風呂、休憩と湯船を同じ館内で一巡できる滞在型の施設です。ゆず湯は湯船の企画のため、サウナのセットの合間に湯船へ寄る時間を組み込むと、香りと温もりの両方を無理なく取り入れられます。なお、イベントは予告なく変更となる場合があると案内されています。"
    },
    {
      "type": "factbox",
      "title": "神戸サウナ＆スパ「ゆず湯」の概要（施設公式発表）",
      "rows": [
        {
          "label": "期間",
          "value": "2026年12月20日（日）・21日（月）・22日（火）の3日間"
        },
        {
          "label": "柚子の使用量",
          "value": "3日間で3,000個（高知県の農園から直送）"
        },
        {
          "label": "場所（男性）",
          "value": "メンズフロア7F 露天風呂"
        },
        {
          "label": "場所（女性）",
          "value": "レディスフロア3F 小浴槽"
        },
        {
          "label": "備考",
          "value": "イベントは予告なく変更となる場合があります"
        }
      ]
    },
    {
      "type": "h2",
      "text": "冬至当日が最終日。行くなら22日のうちに"
    },
    {
      "type": "p",
      "text": "開催は12月22日（火）までで、冬至当日が最終日です。冬至のゆず湯は一年に一度の季節行事のため、来年まで待たずに体験したい人は当日のうちに訪れる必要があります。神戸サウナ＆スパは三宮駅周辺からのアクセス圏内にあり、仕事帰りの立ち寄りでも組み立てやすい立地です。サウナで汗を流し、水風呂と休憩で整えたあと、最後に柚子の湯でゆっくり温まる流れが自然です。湯上がりは冷えやすい時期のため、脱衣所で体をよく拭き、温かい服装で帰路につくと、湯の温もりを持ち帰りやすくなります。"
    },
    {
      "type": "h2",
      "text": "変わり湯は「湯船まで含めたサ活」の入口になる"
    },
    {
      "type": "p",
      "text": "サウナ通いに慣れると、ついサウナ室と水風呂の往復だけに意識が向きがちです。ゆず湯のような季節の変わり湯は、湯船にゆっくり浸かる時間を思い出させてくれる企画でもあります。柚子の香りは湯気とともに広がるため、露天風呂では外の冷たい空気との対比も楽しめます。施設の公式案内が伝える「ゆっくりあたたまって、この冬を元気にすごせますように」という言葉のとおり、冬至のゆず湯は一年の締めくくりに体をいたわる行事です。柚子は湯船に浮かぶだけでなく、湯気とともに香りが広がるため、目を閉じて深呼吸するだけでも季節を感じられます。サウナ、水風呂、休憩、そして柚子の湯という一巡は、冬至の日ならではの特別なセットとして記憶に残るはずです。混雑や実施状況は当日の館内案内が確実なため、訪問前に神戸サウナ＆スパの公式サイトで最新情報を確認してください。営業時間や料金もあわせて公式サイトで確かめてから出発すると安心です。"
    }
  ],
  "action": "公式サイトで当日の営業時間と料金を確認し、最終日の12月22日（火）のうちに訪れて、メンズは7F露天風呂、レディスは3F小浴槽のゆず湯を体験する",
  "caution": "開催は2026年12月22日（火）までです。イベントは予告なく変更となる場合があります。入館料は別途必要です。最新情報は公式サイトで確認してください。",
  "sources": [
    {
      "label": "神戸サウナ＆スパ 公式サイト トピックス「【12/20・21・22】冬至は『ゆず湯』でポカポカに♪」",
      "url": "https://www.kobe-sauna.co.jp/topics/20261220_yuzuyu/"
    }
  ],
  "statusNote": "出典は施設公式サイトの単独出典です（単独出典を明記）。",
  "sourcesCheckedAt": "2026-12-22",
  "heroAlt": "神戸サウナ＆スパの冬至の「ゆず湯」（3日間で柚子3,000個）を伝えるタイトルカード"
},
{
  "slug": "machida-okurayu-yuzuyu-2026",
  "searchTitle": "大蔵湯（町田の銭湯）のゆず湯｜2026年12月22日16時から、入浴料は大人600円",
  "status": "published",
  "category": "event",
  "prefecture": "東京都",
  "title": "冬至の今日16時からゆず湯！ 町田で唯一の銭湯「大蔵湯」は1月2日に先着でオリジナルタオルもプレゼント",
  "lead": "東京都町田市の公衆浴場「大蔵湯」が、冬至の2026年12月22日（火）午後4時から午後11時まで「ゆず湯」を実施します。新年1月2日（土）には午後4時から午後9時まで、先着順で大蔵湯オリジナルタオルをプレゼントします。料金は大人600円です。町田市の公式発表で確認しました。",
  "publishedAt": "2026-12-22",
  "updatedAt": "2026-12-22",
  "facilityIds": [
    "manual-tokyo-ookurayu"
  ],
  "points": [
    "ゆず湯は2026年12月22日（火）午後4時から午後11時まで。冬至当日の実施",
    "タオルプレゼントは2027年1月2日（土）午後4時から午後9時まで、先着順",
    "料金は大人（12歳以上）600円、中人（6歳以上12歳未満）200円、小人（6歳未満）100円",
    "大蔵湯は昭和41年創業、町田で唯一の銭湯。2016年12月にリニューアルオープンし、檜風呂や遠赤外線サウナ（別料金）を利用できる",
    "2027年1月2日〜4日は短縮営業（午後4時〜午後9時）、1月5日〜8日は休業"
  ],
  "body": [
    {
      "type": "p",
      "text": "東京都町田市の公衆浴場「大蔵湯」は、冬至の2026年12月22日（火）午後4時から午後11時まで「ゆず湯」を実施します。「冬至にゆず湯につかればかぜをひかない」と伝承され、ゆず湯は江戸時代から続く年末行事として親しまれてきました。大蔵湯は昭和41年創業の、町田で唯一の銭湯です。派手な大型施設ではなく、地域の日常に根ざした公衆浴場で迎える冬至のゆず湯は、年末の慌ただしさの中でほっと一息つける、町のお風呂屋さんらしい企画です。町田市の公式発表で確認しました。"
    },
    {
      "type": "h2",
      "text": "ゆず湯は今日16時から23時まで。料金は大人600円"
    },
    {
      "type": "p",
      "text": "ゆず湯の実施時間は、2026年12月22日（火）の午後4時から午後11時までです。入浴料は、大人（12歳以上）が600円、中人（6歳以上12歳未満の小学生）が200円、小人（6歳未満の未就学児）が100円と案内されています。仕事帰りや学校帰りに立ち寄れる夕方から夜の時間帯のため、冬至の当日でも無理なく組み込めます。大蔵湯には遠赤外線サウナもありますが、サウナは別料金です。ゆず湯だけを楽しむ日として割り切るのも、サウナと組み合わせて温まる日とするのも、予算と時間で選べます。冬至は一年で昼が最も短い日です。暗くなるのが早い分、湯上がりの帰り道は冷え込みます。脱衣所で体をよく拭き、防寒を整えてから出ると、湯の温もりが長持ちします。"
    },
    {
      "type": "h2",
      "text": "新年1月2日は先着でオリジナルタオルをプレゼント"
    },
    {
      "type": "p",
      "text": "年末年始の企画はゆず湯だけではありません。2027年1月2日（土）の午後4時から午後9時まで、先着順で大蔵湯オリジナルタオルがプレゼントされます。初風呂のお土産に、そのまま使えるタオルがもらえる企画です。ただし年始の営業は通常と異なり、2027年1月2日（土）から4日（月）は午後4時から午後9時までの短縮営業、1月5日（火）から8日（金）は休業と案内されています。タオルプレゼントは先着順のため、確実に受け取りたい人は1月2日の営業開始に近い時間の来館が安全です。短縮営業の時間帯を過ぎると入館できないため、訪問前に町田市の発表と施設の案内で当日の営業時間を確かめてください。"
    },
    {
      "type": "factbox",
      "title": "大蔵湯 ゆず湯と年始企画の概要（町田市公式発表）",
      "rows": [
        {
          "label": "ゆず湯",
          "value": "2026年12月22日（火）午後4時〜午後11時"
        },
        {
          "label": "タオルプレゼント",
          "value": "2027年1月2日（土）午後4時〜午後9時（先着順）"
        },
        {
          "label": "料金",
          "value": "大人600円／中人200円／小人100円（サウナは別料金）"
        },
        {
          "label": "年始の営業",
          "value": "2027年1月2日〜4日は短縮営業（午後4時〜午後9時）、1月5日〜8日は休業"
        },
        {
          "label": "施設",
          "value": "昭和41年創業、町田で唯一の銭湯。2016年12月にリニューアルオープン"
        }
      ]
    },
    {
      "type": "h2",
      "text": "2016年にリニューアルした檜風呂と遠赤外線サウナ"
    },
    {
      "type": "p",
      "text": "大蔵湯は2016年12月にリニューアルオープンしており、檜風呂や遠赤外線サウナ（別料金）を利用できます。創業は昭和41年で、半世紀以上にわたって町の入浴を支えてきた銭湯です。町田市内には公衆浴場がこの大蔵湯のみと案内されており、地域にとって代替のきかない存在です。大型温浴施設のイベントとは違い、銭湯のゆず湯は番台で挨拶を交わし、近所の人と湯を分け合う日常の延長にあります。冬至の日に地元の銭湯で柚子の香りに浸かる体験は、遠出しなくても季節行事を取り入れられる手軽さが魅力です。サウナ利用時は別料金がかかる点だけ、受付で確認してから入館すると会計で迷いません。"
    },
    {
      "type": "h2",
      "text": "冬至と年始、2つの日付を手帳に入れておく"
    },
    {
      "type": "p",
      "text": "今回の発表で押さえる日付は2つです。1つ目は今日、2026年12月22日（火）のゆず湯で、午後4時から午後11時まで。2つ目は2027年1月2日（土）のタオルプレゼントで、午後4時から午後9時までの先着順です。どちらも夕方始まりのため、日中の用事を済ませてから向かえます。年始は1月5日（火）から8日（金）まで休業となるため、年始に大蔵湯を計画する人は1月2日から4日の短縮営業の枠内で組み立ててください。施設の詳細は町田市の公式ページ「まちだの公衆浴場について」でも確認できます。営業時間や企画内容は変更される場合があるため、出発前に町田市と施設の最新情報を確認してください。"
    }
  ],
  "action": "今日12月22日（火）は午後4時から午後11時の間に訪れてゆず湯を楽しみ、年始は1月2日（土）午後4時の開始直後を狙ってタオルプレゼントを受け取る",
  "caution": "タオルプレゼントは先着順です。2027年1月2日〜4日は短縮営業（午後4時〜午後9時）、1月5日〜8日は休業です。サウナは別料金です。最新情報は町田市と施設の案内で確認してください。",
  "sources": [
    {
      "label": "町田市 プレスリリース「町田で唯一の銭湯『大蔵湯』で12月22日にゆず湯、新年1月2日には大蔵湯オリジナルタオルをプレゼント！」（2026年12月15日発表）",
      "url": "https://prtimes.jp/main/html/rd/p/000000959.000052170.html"
    },
    {
      "label": "町田市 公式サイト「まちだの公衆浴場について」",
      "url": "https://www.city.machida.tokyo.jp/iryo/iryo/kenkoujyouhou/kousyuuyokujyou.html"
    }
  ],
  "sourcesCheckedAt": "2026-12-22",
  "heroAlt": "町田の銭湯「大蔵湯」の冬至ゆず湯と新年のタオルプレゼントを伝えるタイトルカード"
},
{
  "slug": "narakenkoland-naraneppa-december-2026",
  "searchTitle": "奈良健康ランドのナラ熱波（2026年12月）｜25日はMerry Aufguss、大晦日は23時55分からカウントダウン",
  "status": "published",
  "category": "event",
  "prefecture": "奈良県",
  "title": "クリスマスは「Merry Aufguss」！ 奈良健康ランドの12月「ナラ熱波」は25日に男性6回・女性2回、大晦日は23時55分のカウントダウンも",
  "lead": "奈良県天理市の「奈良健康ランド」が、毎週火曜・金曜の「サウナの日」に熱波イベント「ナラ熱波」を開催しています。12月25日（金）はクリスマス特別編「Merry Aufguss」で男性6回・女性2回、12月22日（火）はゲスト熱波師・卍丸が3回、大晦日は23時55分からのカウントダウンアウフグースも予定されています。いずれも先着順・参加無料（入館料と有料サウナエリア利用料が必要）です。施設の公式発表で確認しました。",
  "publishedAt": "2026-12-22",
  "updatedAt": "2026-12-22",
  "facilityIds": [
    "st-nara-2836"
  ],
  "points": [
    "12月25日（金）「Merry Aufguss」は男性6回（13:00〜、15:00〜、18:00〜、19:00〜、20:00〜、21:00〜）・女性2回（15:00〜、21:00〜）",
    "12月22日（火）はゲスト熱波師・卍丸が17:30〜、19:30〜、21:30〜の3回出演",
    "大晦日は男性20:00〜、21:00〜、23:55〜カウントダウン、女性21:00〜、23:55〜カウントダウン",
    "参加は全て先着順で参加無料。ただし奈良健康ランド入館料と有料サウナエリア利用料が必要",
    "12月の「ナラ熱波」は毎週火曜・金曜の「サウナの日」に、ゲスト熱波師とならけんアウフグースチームが開催"
  ],
  "body": [
    {
      "type": "p",
      "text": "奈良県天理市の大型温浴施設「奈良健康ランド」は、毎週火曜日と金曜日を「サウナの日」として、ゲスト熱波師とならけんアウフグースチームによる熱波イベント「ナラ熱波」を開催しています。12月のスケジュールには、クリスマス当日の特別編と大晦日のカウントダウンまで並びました。12月25日（金）は「Merry Aufguss」と題したクリスマス特別編で、男性側6回・女性側2回のアウフグースが予定されています。今日12月22日（火）にもゲスト熱波師の出演があり、年末のサウナ納めをイベントと一緒に組み立てられる月になっています。施設の公式イベント案内で確認しました。"
    },
    {
      "type": "h2",
      "text": "12月25日「Merry Aufguss」は男性6回・女性2回"
    },
    {
      "type": "p",
      "text": "クリスマス当日の「Merry Aufguss」は、ならけんアウフグースチームのメンバーが時間帯ごとに入れ替わって熱波を届けます。男性側は13:00〜（スギ）、15:00〜（コンヤ）、18:00〜（ATSUKI）、19:00〜（ナカセ）、20:00〜（ななみん）、21:00〜（男子全員）の6回です。女性側は15:00〜（のりころ）、21:00〜（のりころ）の2回が予定されています。最終回の21:00〜は男性側が「男子全員」での実施と案内されており、クリスマスの締めくくりにチーム全員で熱波を送る特別な回になりそうです。回数が多い分、入館時間に合わせて狙う回を選べるのがこの日の強みです。午後の早い時間に入って13時の回から参加する計画も、夕方から入って18時以降の3回を軸にする計画も組み立てられます。"
    },
    {
      "type": "h2",
      "text": "今日22日はゲスト・卍丸が3回。29日は「つち」が出演"
    },
    {
      "type": "p",
      "text": "クリスマスを待たずに、今日12月22日（火）の「ナラ熱波」にはゲスト熱波師の卍丸が出演し、17:30〜、19:30〜、21:30〜の3回が予定されています。仕事帰りでも19時30分と21時30分の回には間に合う時間設定です。12月29日（火）にはゲストの「つち」が出演し、男性側で17:00〜、19:00〜、21:00〜の3回が予定されています。12月はこのほか、1日（火）のTATSUYA、4日（金）のJOY、8日（火）のさき、11日（火）の爆熱パッションズ、15日（火）のRe:バース足立、18日（金）のならけんアウフグースチームと、ほぼ毎週ゲストやチームの回が続いてきました。年末の駆け込みで熱波を受けたい人は、22日、25日、29日と候補日が3つ残っています。"
    },
    {
      "type": "factbox",
      "title": "奈良健康ランド 12月「ナラ熱波」の概要（施設公式発表）",
      "rows": [
        {
          "label": "12月22日（火）",
          "value": "ゲスト・卍丸：17:30〜、19:30〜、21:30〜"
        },
        {
          "label": "12月25日（金）",
          "value": "Merry Aufguss：男性6回（13:00〜／15:00〜／18:00〜／19:00〜／20:00〜／21:00〜）、女性2回（15:00〜／21:00〜）"
        },
        {
          "label": "12月29日（火）",
          "value": "ゲスト・つち：男性17:00〜、19:00〜、21:00〜"
        },
        {
          "label": "大晦日",
          "value": "男性20:00〜、21:00〜、23:55〜カウントダウン／女性21:00〜、23:55〜カウントダウン"
        },
        {
          "label": "参加",
          "value": "全て先着順・参加無料（入館料と有料サウナエリア利用料が必要）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "大晦日は23時55分からカウントダウンアウフグース"
    },
    {
      "type": "p",
      "text": "12月の締めくくりは大晦日のアウフグースです。男性側は20:00〜（ATSUKI）、21:00〜（キタ）に続いて、23:55〜にキタとATSUKIによるカウントダウン回が予定されています。女性側は21:00〜（のりころ）と、23:55〜に「たんころ」によるカウントダウン回です。熱波を受けながら年を越すという、サウナ好きならではの年越しの形が用意されています。23時55分開始の回は年越しの瞬間にサウナ室にいることになるため、当日は早めに入館して体調と時間を整えておくのが安全です。参加は全て先着順のため、人気の回は早めにサウナエリアへ向かう計画が要ります。"
    },
    {
      "type": "h2",
      "text": "参加無料でも入館料とサウナエリア利用料は必要。先着順に注意"
    },
    {
      "type": "p",
      "text": "「ナラ熱波」への参加は無料ですが、奈良健康ランドの入館料と、有料サウナエリアの利用料が別途必要です。イベントだけを目的に行って受付で慌てないよう、公式サイトで料金を確かめてから出発してください。また、公式案内では全ての回が先着順での案内とされています。定員のあるサウナ室での実施のため、開始直前に駆け込んでも入れない場合があります。狙う回が決まったら、その回の30分前には館内で待機し、水分補給を済ませておくと安心です。奈良健康ランドは天理市にある大型施設で、温浴以外にも滞在要素が多い施設です。熱波の回と回の間に湯船や休憩を挟む計画にすると、一日を通して無理なく過ごせます。スケジュールや出演者は変更となる場合があるため、訪問前に公式サイトのイベント案内で最新情報を確認してください。"
    }
  ],
  "action": "公式サイトで入館料と有料サウナエリア利用料を確認し、狙う回（22日の卍丸、25日のMerry Aufguss、大晦日のカウントダウン）の開始前に先着順の列へ並べるよう早めに入館する",
  "caution": "参加は全て先着順です。参加無料ですが入館料と有料サウナエリア利用料が必要です。出演者と時間は変更となる場合があるため、公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "奈良健康ランド 公式サイト イベント案内「◆12月サウナの日『ナラ熱波』」",
      "url": "https://www.narakenkoland.net/event/2026/12/1877"
    }
  ],
  "statusNote": "出典は施設公式サイトの単独出典です（単独出典を明記）。",
  "sourcesCheckedAt": "2026-12-22",
  "heroAlt": "奈良健康ランドの12月熱波イベント「ナラ熱波」とクリスマス「Merry Aufguss」を伝えるタイトルカード"
},
{
  "slug": "fuua-panoramic-sauna-renewal-2026",
  "searchTitle": "オーシャンスパ Fuuaの展望サウナ料金改定｜2026年12月20日から土日祝の割増は大人550円",
  "status": "published",
  "category": "renewal",
  "title": "海を見ながら約90℃！ 熱海「オーシャンスパ Fuua」の展望サウナが12月20日にリニューアルオープン――清水みさと監修、オートロウリュと専用BGMが新登場",
  "lead": "静岡県熱海市の日帰り温泉施設「オーシャンスパ Fuua」の展望サウナが、2026年12月20日（日）にリニューアルオープンしました。俳優・タレントの清水みさとさんの監修で、室温は従来の約45℃から約70〜90℃へ。オートロウリュと循環ファン、音楽家・とくさしけんごさんによる専用BGMが入り、土日祝・特定日の割増料金は大人330円から550円へ改定されました。熱海後楽園ホテルの公式発表で確認しました。",
  "publishedAt": "2026-12-23",
  "updatedAt": "2026-12-23",
  "prefecture": "静岡県",
  "facilityIds": [
    "manual-shizuoka-fuua"
  ],
  "points": [
    "展望サウナは2026年12月20日（日）にリニューアルオープン。改修のため9月28日から利用を休止していた",
    "室温は従来の約45℃から約70〜90℃へ引き上げ。オートロウリュと循環ファンを新設した",
    "音楽家・とくさしけんごさんが展望サウナ専用のオリジナルBGMを制作した",
    "12月20日から土日祝・特定日の割増料金を改定。大人は330円から550円、小人は220円から440円（いずれも税込）",
    "営業時間は10時から22時まで（最終入館21時）。入湯税150円が別途かかる"
  ],
  "body": [
    {
      "type": "p",
      "text": "静岡県熱海市の複合リゾート「ATAMI BAY RESORT KORAKUEN」にある日帰り温泉施設「オーシャンスパ Fuua」で、浴場内の展望サウナが2026年12月20日（日）にリニューアルオープンしました。監修を手がけたのは、サウナ好きとして知られる俳優・タレントの清水みさとさんです。相模湾を望む大きな窓はそのままに、ゆっくり温まる低温設定だったサウナが、本格的に汗をかける高温設定へ生まれ変わりました。運営する熱海後楽園ホテルの公式発表をもとに、変わった点を整理します。"
    },
    {
      "type": "h2",
      "text": "室温は約45℃から約70〜90℃へ。いちばんの変化は「熱さ」"
    },
    {
      "type": "p",
      "text": "今回の改修の中心は温度です。展望サウナはこれまで約45℃で、時間をかけてじんわり温まる設定でした。リニューアル後は約70〜90℃の高温設定になり、発汗を促す本格派のサウナに変わりました。最適な温度設定は清水みさとさんと相談しながら決めていくと公式発表は説明しています。海を眺めながら入るサウナは眺望が主役になりがちですが、今回は眺望と熱さの両方を楽しめる形を目指した改修です。温度が上がった分、初めての人は短い時間から入り、体調に合わせて出る判断が大切になります。"
    },
    {
      "type": "h2",
      "text": "オートロウリュと循環ファン、熱海の柑橘アロマも"
    },
    {
      "type": "p",
      "text": "熱を室内に行き渡らせる仕掛けも新しくなりました。サウナストーンへ自動で水をかけるオートロウリュを新設し、蒸気と熱をムラなく回す循環ファンを併せて導入しました。さらに、スタッフが熱海の柑橘を使ったアロマでロウリュを行うことも案内されています。オートロウリュの頻度とアロマロウリュの実施は、清水みさとさんと相談しながら最適な形を決めていくとしています。サウナマットは国内メーカー製のものに替えられ、Fuuaのロゴが入った清潔な環境が用意されました。"
    },
    {
      "type": "factbox",
      "title": "オーシャンスパ Fuua 展望サウナのリニューアル概要（公式発表）",
      "rows": [
        {
          "label": "リニューアルオープン",
          "value": "2026年12月20日（日）"
        },
        {
          "label": "室温",
          "value": "従来の約45℃から約70〜90℃へ"
        },
        {
          "label": "新設備",
          "value": "オートロウリュ、循環ファン、清水みさとさん選定のととのい椅子"
        },
        {
          "label": "専用BGM",
          "value": "とくさしけんごさん作曲のオリジナル楽曲「海と心の水平線」がテーマ"
        },
        {
          "label": "営業時間",
          "value": "10:00〜22:00（最終入館21:00）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "ととのい椅子も増設。露天エリアで海風に当たれる"
    },
    {
      "type": "p",
      "text": "サウナの後の休憩環境も手が入りました。清水みさとさんが選んだととのい椅子を新たに置き、浴場内のととのい椅子の数も増やしています。露天エリアでは相模湾の絶景と海風を感じながら深く休める形です。サウナ室の窓からの眺め、露天の海風という立地の強みはそのままに、熱さと休憩の質を引き上げたのが今回の改修の全体像です。今後はサウナ後の食事やオリジナルグッズなど、滞在全体でサウナを楽しめる関連サービスも検討中で、カレーやピザといったサ飯メニューが計画されていると案内されています。決まり次第、順次発表される予定です。"
    },
    {
      "type": "h2",
      "text": "料金は土日祝・特定日の割増が改定。平日料金は変更なし"
    },
    {
      "type": "p",
      "text": "リニューアルオープン日の12月20日から、土日祝・特定日の割増料金が改定されました。大人（中学生以上）は330円から550円へ、小人は220円から440円へ上がり、割増適用日の基本料金は大人3,630円、小人2,750円になります（いずれも税込、入湯税150円が別途必要）。平日の料金に変更はありません。アフター5やアフター8の割引料金も割増適用日は新しい金額になるため、週末や年末年始に行く場合は、公式サイトで対象日と料金を確かめてから出発するのが確実です。展望サウナは改修工事のため9月28日から休止していましたが、期間中も露天立ち湯や展望内湯などは通常どおり利用できました。年末の熱海旅行と組み合わせるなら、混雑する日を避けるか、平日を狙う組み立ても検討できます。熱海駅と施設の間では無料の送迎シャトルバスも運行されており、日帰りでも組み立てやすい立地です。新しい展望サウナはオープン直後で関心が高く、週末は混み合うことも予想されるため、時間に余裕を持った計画が安心です。"
    }
  ],
  "action": "公式サイトで土日祝・特定日の割増対象日と料金を確認し、高温化した展望サウナは短いセットから体調に合わせて楽しむ",
  "caution": "室温は約70〜90℃と高温です。体調が優れない日や飲酒後は利用を控え、無理のない範囲で入ってください。料金と特定日は変更される場合があるため、訪問前に公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "熱海後楽園ホテル公式「【オーシャンスパ Fuua】清水みさと氏監修の『展望サウナ』が2026年12月20日（日）にリニューアルオープン！」",
      "url": "https://www.atamikorakuen.co.jp/en/fuua-news-sauna-renovation-info202609/"
    },
    {
      "label": "オーシャンスパ Fuua 公式サイト（ATAMI BAY RESORT KORAKUEN）",
      "url": "https://www.atamibayresort.com/fuua/"
    }
  ],
  "sourcesCheckedAt": "2026-12-23",
  "heroAlt": "熱海オーシャンスパFuuaの展望サウナが2026年12月20日にリニューアルオープンしたことを伝えるタイトルカード"
},
{
  "slug": "yunowa-ishinomaki-opening-2026",
  "searchTitle": "ゆ～とぴあ温泉 YU NO WA（石巻）のオープン｜2026年12月26日、旧元気の湯に新サウナ2種",
  "status": "published",
  "category": "opening",
  "title": "石巻に「JUNGLE」と「FOREST」、2つの新サウナ誕生！ 「ゆ～とぴあ温泉 YU NO WA -湯の輪-」が12月26日にグランドオープン",
  "lead": "宮城県石巻市の温浴施設「ゆ～とぴあ温泉 YU NO WA -湯の輪-」が、2026年12月26日（土）にグランドオープンします。前身の「元気の湯」を事業承継した株式会社ベガスベガスが全面リニューアルし、オートロウリュサウナ「JUNGLE」とスチームサウナ「FOREST」が新登場。食事処「yunowa KITCHEN」では金華サバや鯨肉のメニューも並びます。同社のプレスリリース（2026年12月22日発表）で確認しました。",
  "publishedAt": "2026-12-23",
  "updatedAt": "2026-12-23",
  "prefecture": "宮城県",
  "facilityIds": [
    "si-629"
  ],
  "points": [
    "グランドオープンは2026年12月26日（土）。前身は地域で親しまれてきた「元気の湯」で、2026年にベガスベガスが事業承継した",
    "オートロウリュサウナ「JUNGLE」は、熱帯雨林のスコールのような熱と風を全身で浴びるアドベンチャーサウナ（新サウナ2種類のうち1つ）",
    "スチームサウナ「FOREST」は男女で中身が違い、男性用はソルトサウナ、女性用はクレイサウナ",
    "食事処「yunowa KITCHEN」では金華サバの塩焼き定食や鯨肉の合い盛り御前、ルーローハンなどを用意",
    "シャンプーバイキングと全台「ReFa」のドライヤーの2点を導入し、アメニティも刷新した"
  ],
  "body": [
    {
      "type": "p",
      "text": "宮城県石巻市に、新しい温浴施設が年末に生まれます。「ゆ～とぴあ温泉 YU NO WA -湯の輪-」が2026年12月26日（土）にグランドオープンすると、運営する株式会社ベガスベガスが12月22日に発表しました。この場所のルーツは地域初の天然温泉「やまと温泉」にあり、長く「元気の湯」として親しまれてきました。2026年に同社が事業承継し、全面リニューアルして名前も新たに開業します。施設名には「湯を通じて人と人をつなぎ、地域に新たな輪を広げる」という想いが込められていると発表は説明しています。"
    },
    {
      "type": "h2",
      "text": "目玉は2つのサウナ。「JUNGLE」と「FOREST」"
    },
    {
      "type": "p",
      "text": "サウナは個性の違う2種類が新登場します。オートロウリュサウナ「JUNGLE」は、熱したサウナストーンに自動で水をかけて蒸気を発生させる仕組みで、熱帯雨林に降り注ぐスコールのような熱と風を全身で浴びるアドベンチャーサウナと位置づけられています。もう一方のスチームサウナ「FOREST」は、薬草やヴィヒタの香りを含んだ蒸気に包まれる、霧深い森で深呼吸するような体験がテーマです。サウナ初心者やのぼせやすい人でも利用しやすいサウナとして案内されています。高温で一気に汗をかく場所と、香りの蒸気でゆっくり温まる場所。気分で選び分けられるのが新しい湯の輪の強みです。"
    },
    {
      "type": "h2",
      "text": "「FOREST」は男女で中身が違う。塩とクレイのセルフケア"
    },
    {
      "type": "p",
      "text": "「FOREST」は男性用と女性用でアプローチが異なります。男性用は細かな塩で発汗を促す「ソルトサウナ」で、皮脂やベタつきをすっきりさせる使い方を提案しています。女性用はミネラル豊富な天然クレイを使う「クレイサウナ」で、毛穴汚れや余分な皮脂をやさしく吸着するセルフケアの時間として案内されています。同じ名前のサウナでも男女で体験が違うため、家族や友人と感想を比べ合う楽しみもあります。館内は木々や植物に囲まれたリゾートオアシスを思わせるナチュラルな空間に改められ、露天風呂やととのいスペースも含めて非日常の滞在を演出するとしています。"
    },
    {
      "type": "factbox",
      "title": "ゆ～とぴあ温泉 YU NO WA -湯の輪- の概要（ベガスベガス発表）",
      "rows": [
        {
          "label": "グランドオープン",
          "value": "2026年12月26日（土）"
        },
        {
          "label": "所在地",
          "value": "宮城県石巻市（前身は「元気の湯」）"
        },
        {
          "label": "サウナ1",
          "value": "オートロウリュサウナ「JUNGLE」"
        },
        {
          "label": "サウナ2",
          "value": "スチームサウナ「FOREST」（男性用はソルト、女性用はクレイ）"
        },
        {
          "label": "食事",
          "value": "yunowa KITCHEN／yunowa Cafe"
        },
        {
          "label": "館内施設",
          "value": "リラクゼーション「Yasumin」、ヘアサロン「Oasis」"
        }
      ]
    },
    {
      "type": "h2",
      "text": "サ飯は石巻の恵み。金華サバと鯨肉がメニューに"
    },
    {
      "type": "p",
      "text": "入浴後の楽しみも用意されています。食事処「yunowa KITCHEN」では、石巻の食の魅力を感じられるメニューやアジアンフードを取り揃え、金華サバの塩焼き定食、鯨肉の合い盛り御前、ルーローハン、盛り合わせの「ユノワプレート」などが発表資料に並びました。館内にはカフェ「yunowa Cafe」も入ります。美容とケアの面では、リラクゼーション「Yasumin（ヤスミン）」とヘアサロン「Oasis（オアシス）」を館内に備え、アメニティでは好みで選べるシャンプーバイキングと、全台「ReFa」のドライヤーを導入しました。湯だけでなく、食事、休憩、美容まで含めた「自分を整える時間」を楽しめる滞在型の施設を目指すと同社は説明しています。"
    },
    {
      "type": "h2",
      "text": "東北で温浴施設を展開するベガスベガスの新拠点"
    },
    {
      "type": "p",
      "text": "ベガスベガスは東北エリアで温浴施設を展開しており、宮城県仙台市の「ゆ～とぴあ仙台南」（東北初の貸切バレルサウナと全6種類の風呂）と、福島県いわき市の「ゆ～とぴあ温泉 時の湯」を運営しています。石巻の湯の輪は、その系列に加わる新しい拠点です。復興を見守ってきた「元気の湯」の歴史を受け継ぎながら、幅広い世代が集える持続的な交流拠点を目指すとしています。オープン当日の12月26日は年末の帰省シーズンとも重なります。営業時間や料金、混雑の案内は施設の公式情報で確かめてから訪ねてください。サ印帳のカタログでは前身の「天然温泉 元気の湯」（石巻市）として収録しており、同じ場所の新しい船出として関連付けています。"
    }
  ],
  "action": "2026年12月26日のグランドオープン以降、施設の公式情報で営業時間と料金を確認してから訪ね、「JUNGLE」と「FOREST」の入り比べを楽しむ",
  "caution": "オープン直後は混雑が予想されます。営業時間・料金・メニューは変更される場合があるため、訪問前に施設の公式情報を確認してください。本文の施設情報は2026年12月22日の同社プレスリリースに基づきます。",
  "sources": [
    {
      "label": "株式会社ベガスベガス プレスリリース「石巻の歴史を受け継ぐ温浴施設が全面リニューアル！『ゆ～とぴあ温泉 YU NO WA -湯の輪-』が12月26日（土）グランドオープン！」（2026年12月22日、PR TIMES配信・毎日キレイ掲載）",
      "url": "https://mainichikirei.jp/prtimes/article/20261222prt00m100000214a.html"
    }
  ],
  "statusNote": "出典は運営会社のプレスリリース原文（PR TIMES配信）の単独出典です（単独出典を明記）。",
  "sourcesCheckedAt": "2026-12-23",
  "heroAlt": "石巻ゆ～とぴあ温泉YU NO WA湯の輪が2026年12月26日にグランドオープンすることを伝えるタイトルカード"
},
{
  "slug": "makkari-onsen-renewal-2026",
  "searchTitle": "まっかり温泉（北海道真狩村）のリニューアル｜2026年12月24日11時、入館料は大人600円",
  "status": "published",
  "category": "renewal",
  "title": "羊蹄山を望む源泉かけ流しが帰ってくる！ 北海道・まっかり温泉が12月24日11時にリニューアルオープン――男性浴室にサウナ棟を増築、女性サウナも改装",
  "lead": "北海道虻田郡真狩村の「まっかり温泉」が、約2か月の改修休館を経て、2026年12月24日（木）11時にリニューアルオープンします。当初予定の12月22日から最終点検のため2日延期されたもので、男性浴室にはサウナ棟が増築され、女性サウナも改装されました。入館料は大人600円・小人250円で、冬期（10月〜3月）は11時から21時までの営業です。真狩村の公式発表で確認しました。",
  "publishedAt": "2026-12-23",
  "updatedAt": "2026-12-23",
  "prefecture": "北海道",
  "facilityIds": [
    "manual-hokkaido-makkari-onsen"
  ],
  "points": [
    "リニューアルオープンは2026年12月24日（木）11時。当初の12月22日から最終点検のため2日延期された",
    "改修では男性浴室にサウナ棟を増築し、女性サウナを改装した",
    "休館期間は2026年10月22日から12月23日まで。落雷による設備故障で前倒し休館となった経緯がある",
    "入館料は大人（中学生以上）600円、小人（小学生）250円、未就学児は無料。回数券は15回で大人6,000円",
    "冬期（10月〜3月）の営業は11時から21時まで（最終受付20時30分）。定休日は毎週月曜日（祝日の場合は翌日）"
  ],
  "body": [
    {
      "type": "p",
      "text": "北海道虻田郡真狩村の村営温泉「まっかり温泉」が、館内設備の改修工事に伴う約2か月の休館を終え、2026年12月24日（木）11時にリニューアルオープンします。真狩村が12月16日に公式サイトで発表しました。露天風呂から羊蹄山（蝦夷富士）を望む源泉かけ流しの湯として知られる施設で、冬の本格シーズンに合わせた再開です。再開日は当初の案内から動いたため、経緯も含めて村の公式情報で整理します。"
    },
    {
      "type": "h2",
      "text": "オープンは12月24日11時。当初予定から2日延期"
    },
    {
      "type": "p",
      "text": "村の発表によると、リニューアルオープンは当初12月22日（火曜日）の予定でしたが、最終点検に伴い2日延期され、12月24日（木曜日）11時からになりました。村は「直前のご案内となり多大なるご迷惑をおかけいたしますことを、深くお詫び申し上げます」としています。休館期間は10月22日から12月23日までで、村の施設ページでは、落雷による設備故障のため休館が前倒しになったことも案内されています。月間券は休館期間分を延長して利用でき、スタッフへ申し出るよう案内されています。年末に帰省や旅行で訪ねる計画がある人は、古い案内の12月22日ではなく24日が正しい再開日である点に注意してください。"
    },
    {
      "type": "h2",
      "text": "男性浴室にサウナ棟を増築、女性サウナは改装"
    },
    {
      "type": "p",
      "text": "今回の改修の目玉はサウナです。村の発表では、男性浴室にサウナ棟を増築し、女性サウナの改装を行ったとしています。施設ページの設備案内では、サウナバスは男・女各1とされ、大浴場と露天風呂も男・女各1ずつ備えます。新しい男性サウナ棟からは、ウッドデッキに出て外気浴ができる形が村の広報でも紹介されています（村の発表文の範囲を超える設備の詳細は、現地の案内で確認してください）。泉質はナトリウム−塩化物・硫酸塩・炭酸水素塩泉で、源泉かけ流しの湯を堪能できる本格派と村は紹介しています。雪の羊蹄山を眺める露天風呂と新しいサウナ棟の組み合わせが、この冬のまっかり温泉の新しい顔になります。"
    },
    {
      "type": "factbox",
      "title": "まっかり温泉の基本情報（真狩村公式ページ）",
      "rows": [
        {
          "label": "リニューアルオープン",
          "value": "2026年12月24日（木）11:00"
        },
        {
          "label": "所在地",
          "value": "北海道虻田郡真狩村字緑岡174-3"
        },
        {
          "label": "入館料",
          "value": "大人（中学生以上）600円／小人（小学生）250円／未就学児無料"
        },
        {
          "label": "営業時間",
          "value": "10月〜3月は11:00〜21:00（最終受付20:30）。4月〜9月は10:00〜21:00"
        },
        {
          "label": "定休日",
          "value": "毎週月曜日（月曜が祝日の場合はその翌日）"
        },
        {
          "label": "泉質",
          "value": "ナトリウム−塩化物・硫酸塩・炭酸水素塩泉"
        },
        {
          "label": "駐車場",
          "value": "100台・無料"
        }
      ]
    },
    {
      "type": "h2",
      "text": "12月31日と1月1日は短縮営業。最終受付は17時30分"
    },
    {
      "type": "p",
      "text": "年末年始の営業には注意点があります。村の施設ページによると、12月31日と1月1日は11時から17時30分（最終受付）までの短縮営業です。通常の冬期営業は11時から21時（最終受付20時30分）で、定休日は毎週月曜日（月曜が祝日の場合は翌日）です。入館料は大人600円・小人250円・未就学児無料で、15回分の回数券は大人6,000円・小人2,500円と、1回あたりの負担を抑えられる設定になっています。温泉とパークゴルフがセットになった「まっかり周遊券」（900円）の取り扱いも案内されています。ニセコエリアのスキー帰りに立ち寄る計画なら、月曜定休と年末年始の短縮営業を先に予定へ組み込んでおくのが確実です。"
    },
    {
      "type": "h2",
      "text": "混浴は7歳以上不可。家族連れは先に確認を"
    },
    {
      "type": "p",
      "text": "家族連れで訪ねる場合の注意も公式ページにあります。まっかり温泉では、7歳以上のお子さんは混浴できないと案内されています。大広間（45畳）や和室の貸室（団体貸し切りの場合2,100円）もあり、湯上がりに大人数で休む使い方もできます。問い合わせ先はまっかり温泉（電話0136-45-2717）です。サ印帳のカタログには今回の再開に合わせてまっかり温泉を新規収録しました。冬の真狩村は積雪と冷え込みが厳しいため、行き帰りの道路状況と防寒を整えたうえで、新しくなったサウナ棟と羊蹄山の湯を楽しんでください。"
    }
  ],
  "action": "再開日は12月24日11時であることを確認し、月曜定休と12月31日・1月1日の短縮営業を避けて計画する。月間券を持っている人は期間延長の申し出をスタッフへ",
  "caution": "当初の再開予定日（12月22日）から変更されています。営業時間と休館日は変更される場合があるため、訪問前に真狩村の公式ページで最新情報を確認してください。冬期は積雪に注意してください。",
  "sources": [
    {
      "label": "真狩村公式「まっかり温泉のリニューアルオープンについて」（2026年12月16日）",
      "url": "https://www.vill.makkari.lg.jp/chiiki/2010/"
    },
    {
      "label": "真狩村公式「まっかり温泉」（施設案内：営業時間・入館料・泉質）",
      "url": "https://www.vill.makkari.lg.jp/kanko/tomaru_onsen/makkari_onsen/"
    }
  ],
  "sourcesCheckedAt": "2026-12-23",
  "heroAlt": "北海道真狩村のまっかり温泉が2026年12月24日にリニューアルオープンすることを伝えるタイトルカード"
},
{
  "slug": "akebono-no-sauna-opening-2027",
  "searchTitle": "akebono no shop and sauna（会津坂下）のオープン｜2027年1月14日、曙酒造のサウナ、60分2,000円から",
  "status": "published",
  "category": "opening",
  "title": "酒蔵にサウナが誕生！ 福島・会津坂下の曙酒造「akebono no shop and sauna」が2027年1月14日にオープン――水風呂は酒を搾った「槽」の再利用、仕込み水と同じ地下70mの地下水",
  "lead": "福島県河沼郡会津坂下町の酒蔵・曙酒造の敷地内に、2027年1月14日（木）13時、新施設「akebono no shop and sauna」がオープンします。サウナ室はストーンサウナ「TENMEI」と福島県製の薪ストーブを備えた薪サウナ「SEISHUN」の2室。水風呂には、かつて酒を搾るために実際に使われていた「槽（ふね）」を再利用し、蔵の仕込み水と同じ水源の地下70mから汲み上げた地下水を満たします。予約受付は2026年12月20日に始まっています。曙酒造の公式発表で確認しました。",
  "publishedAt": "2026-12-24",
  "updatedAt": "2026-12-24",
  "prefecture": "福島県",
  "facilityIds": [
    "manual-fukushima-akebono-no-sauna"
  ],
  "points": [
    "オープンは2027年1月14日（木）13時。曙酒造の敷地内に開く新施設で、予約受付は2026年12月20日に開始済み",
    "サウナ室は2室。酒蔵の静寂を表現したストーンサウナ「TENMEI」と、福島県で製造された薪ストーブの薪サウナ「SEISHUN」",
    "水風呂は酒を搾る「槽（ふね）」の再利用。中を満たすのは地下70mから汲み上げた、仕込み水と同じ水源の地下水",
    "通常料金は60分2,000円（平日）・2,500円（土日祝）から。90分・120分のコースもあり、全営業日とも水着着用",
    "貸切は120分15,000円から（1組最大6名）。男女共用日・男性専用日・女性専用日・貸切日と、毎月5日の「会津民デー」がある"
  ],
  "body": [
    {
      "type": "p",
      "text": "日本酒「天明」「一生青春」で知られる福島県河沼郡会津坂下町の酒蔵・曙酒造が、自社の敷地内にサウナ施設を開きます。新施設「akebono no shop and sauna」のオープンは2027年1月14日（木）13時で、曙酒造が2026年12月20日に公式サイトで発表し、同日からサウナの予約受付を開始しました。酒造りを育んできた水と土地の空気を、飲むのではなく「浴びて感じる」体験に変える試みです。発表の内容を、公式情報の範囲で整理します。"
    },
    {
      "type": "h2",
      "text": "サウナ室は2つ。ストーンサウナ「TENMEI」と薪サウナ「SEISHUN」"
    },
    {
      "type": "p",
      "text": "サウナ室は2室あります。1つは、酒蔵の静寂と凛とした空気を表現したというストーンサウナ「TENMEI」。蔵の看板銘柄「天明」の名を冠した、静かに熱と向き合う部屋です。もう1つは、福島県で製造された薪ストーブを備えた薪サウナ「SEISHUN」。揺らめく炎と薪の香り、やわらかな熱を楽しむ部屋で、こちらは銘柄「一生青春」の名を受けています。熱源も温度の作り方も違う2室を、同じ敷地で入り比べられるのがこの施設の個性です。どちらも銘柄の世界観をそのまま空間に移した設計で、酒蔵ならではの物語性が貫かれています。"
    },
    {
      "type": "h2",
      "text": "水風呂は酒を搾った「槽」。中身は仕込み水と同じ地下水"
    },
    {
      "type": "p",
      "text": "水風呂の作りも酒蔵そのものです。浴槽には、かつて酒を搾るために実際に使われていた「槽（ふね）」を再利用しました。満たしているのは、地下70メートルから汲み上げた地下水で、蔵の仕込み水と同じ水源の水だと曙酒造は案内しています。酒を搾った道具に、酒を仕込んだ水を張る。サウナで熱くなった体を冷やす一杯が、そのまま蔵の歴史に触れる体験になっています。外気浴では会津坂下の澄んだ空気と四季の移ろいを感じながら休める造りで、「ひとときを醸す」という施設の言葉どおり、熱・水・空気のすべてが土地の恵みで組み立てられています。"
    },
    {
      "type": "factbox",
      "title": "akebono no shop and sauna の利用案内（曙酒造公式発表）",
      "rows": [
        {
          "label": "オープン",
          "value": "2027年1月14日（木）13:00（予約受付は2026年12月20日開始）"
        },
        {
          "label": "所在地",
          "value": "福島県河沼郡会津坂下町・曙酒造の敷地内"
        },
        {
          "label": "サウナ室",
          "value": "ストーンサウナ「TENMEI」／薪サウナ「SEISHUN」の2室"
        },
        {
          "label": "通常料金（税込）",
          "value": "60分 平日2,000円・土日祝2,500円／90分 平日2,500円・土日祝3,000円／120分 平日3,000円・土日祝3,500円"
        },
        {
          "label": "貸切（税込）",
          "value": "120分 1組最大6名15,000円から／1組7〜10名20,000円から"
        },
        {
          "label": "営業スタイル",
          "value": "男女共用日・男性専用日・女性専用日・貸切サウナ日・会津民デー（毎月5日）。全日水着着用"
        }
      ]
    },
    {
      "type": "h2",
      "text": "営業日は5つのスタイル。水着着用が全日の共通ルール"
    },
    {
      "type": "p",
      "text": "営業スタイルは日によって切り替わります。男女一緒に水着で入る「UNISEX DAY（男女共用日）」、「MEN'S DAY（男性専用日）」、「WOMEN'S DAY（女性専用日）」、1組で貸し切る「PRIVATE SAUNA DAY（貸切サウナ日）」、そして毎月5日に開く「AIZU DAY（会津民デー）」の5つです。すべての営業日で水着着用がルールのため、共用日でも専用日でも水着の用意が必要です。料金は時間制で、通常利用は60分2,000円（平日）から、120分でも平日3,000円・土日祝3,500円。貸切は120分で1組最大6名15,000円から、7〜10名は20,000円からです。営業日と営業時間、利用方法の詳細は公式予約サイトで確認するよう案内されています。"
    },
    {
      "type": "h2",
      "text": "予約は公式予約サイトから。オープン日は1月14日13時"
    },
    {
      "type": "p",
      "text": "予約受付は2026年12月20日に始まっており、公式予約サイト（akebononoshopsauna.stores.jp）から申し込めます。オープン直後は混雑も予想されるため、狙う営業スタイル（共用日か専用日か貸切か）と日程を決めてから予約ページを開くのが確実です。曙酒造は今回の施設を、酒造りの原点である会津坂下の風土と魅力を五感で感じる体験の拠点と位置づけています。サウナだけでなく、ショップと蔵の体験を同じ敷地に集めることで、酒を買う・蔵を知る・熱と水で整う、を1回の訪問でつなぐ狙いです。会津坂下は会津若松からも足を延ばしやすい土地で、酒蔵サウナという新しい目的地が加わることになります。酒蔵見学の体験「akebono no KURAKEN」も同日に予約受付が始まっており、蔵の体験とサウナを組み合わせた会津坂下の新しい過ごし方が、2027年1月14日から始まります。サ印帳のカタログには、オープンに先立って同施設を新規収録しました。"
    }
  ],
  "action": "公式予約サイトで営業スタイル（男女共用日・男性専用日・女性専用日・貸切日・会津民デー）を確認し、水着を用意して予約する。オープンは2027年1月14日13時",
  "caution": "営業日・営業時間・利用方法の詳細は公式予約サイトの案内が正本です。全営業日とも水着着用が必要です。料金や営業スタイルは変更される場合があるため、予約前に曙酒造の公式発表と予約サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "曙酒造公式「akebono no sauna サウナ予約受付開始のお知らせ」（2026年12月20日）",
      "url": "https://akebono-syuzou.com/archives/2145"
    }
  ],
  "statusNote": "出典は曙酒造の公式発表の単独出典です（単独出典を明記）。",
  "sourcesCheckedAt": "2026-12-24",
  "heroAlt": "福島県会津坂下町の曙酒造に酒蔵サウナ「akebono no shop and sauna」が2027年1月14日にオープンすることを伝えるタイトルカード"
},
{
  "slug": "urban-qua-overnight-newyear-2026",
  "searchTitle": "天然温泉アーバンクアの年末年始の営業｜2026年12月25日〜2027年1月3日オーバーナイト、大晦日は24時間",
  "status": "published",
  "category": "event",
  "title": "名古屋で朝まで「サウナ納め」！ 天然温泉アーバンクアが12月25日から10日間連続オーバーナイト営業、大晦日は深夜料金なしの24時間入泉",
  "lead": "名古屋市中区の天然温泉アーバンクア SPA&LIVINGが、2026年12月25日（金）から2027年1月3日（日）まで、通常は金・土・祝前日限定の「オーバーナイト営業」を10日間連続で開催します。大晦日の12月31日は深夜料金なしで大浴場も24時間使える「オールナイト営業」。元日は先着1,500名への干支タオル進呈など、1月4日まで日替わりのお年玉企画が続きます。運営会社のプレスリリースで確認しました。",
  "publishedAt": "2026-12-24",
  "updatedAt": "2026-12-24",
  "prefecture": "愛知県",
  "facilityIds": [
    "manual-aichi-urban-quar"
  ],
  "points": [
    "オーバーナイト営業は2026年12月25日（金）から2027年1月3日（日）までの10日間連続。通常は金・土・祝前日限定の企画",
    "深夜滞在費は会員・一般とも共通で＋2,180円。温活フリーコースなら入館料と合わせて最大4,080円で朝まで滞在できる",
    "12月31日（木）は「オールナイト営業」で大浴場も24時間入泉OK、深夜料金は一切なし",
    "2027年1月1日（金）は朝6時以降の入泉者・先着1,500名に「ポン吉くん」オリジナル干支タオルを進呈",
    "1月1日〜3日は人気メニューが各200円になる「選べるお得なチケット」、1月4日（月）は大人の女性入泉者にフェイスパックを進呈"
  ],
  "body": [
    {
      "type": "p",
      "text": "名古屋の中心部で、年末年始を朝まで温まって過ごす選択肢が用意されます。天然温泉アーバンクア SPA&LIVING（名古屋市中区）は、2026年12月25日（金）から2027年1月4日（月）にかけて年末年始の特別企画を連続開催すると、運営する株式会社真城ホールディングスが2026年12月21日に発表しました。目玉は、通常は金・土・祝前日だけの「オーバーナイト営業」の10日間連続開催と、大晦日の24時間営業です。都心にいながら時間を気にせず過ごせる滞在型の年末年始として、内容を整理します。"
    },
    {
      "type": "h2",
      "text": "オーバーナイト営業は12月25日〜1月3日の10日間連続"
    },
    {
      "type": "p",
      "text": "オーバーナイト営業の期間は2026年12月25日（金）から2027年1月3日（日）までの10日間です。追加料金（深夜滞在費）は会員・一般共通で＋2,180円。温活フリーコースを利用すれば、入館料金と深夜滞在費を含めて最大4,080円で朝まで滞在できます（シーズン料金が別途追加になる場合があります）。利用できるのは3F温活リビングゾーンと5F温活ヒーリングゾーンで、5Fは深夜2時から朝6時まで消灯します。入館受付は深夜1時まで、翌朝10時を過ぎるとプラン料金が追加されます。大浴場・脱衣所は深夜1時30分から朝6時、岩盤浴房は深夜1時から朝6時のあいだ利用できず、朝6時から朝風呂が始まります。なお愛知県青少年条例により、夜23時から翌朝6時までは保護者同伴でも18歳未満は利用できません。"
    },
    {
      "type": "h2",
      "text": "大晦日は別格。深夜料金なしで24時間入泉できる「オールナイト営業」"
    },
    {
      "type": "p",
      "text": "12月31日（木）は特別に「オールナイト営業」となります。通常は深夜1時30分から朝6時まで止まる大浴場も24時間利用でき、深夜料金は一切かかりません。一年の汚れを落として、そのまま天然温泉で初風呂を迎える年越しができます。館内ではシーズカフェが終日営業し、シーズダイニングは通常営業（夜10時30分オーダーストップ）です。注意点として、12月31日営業分の深夜1時30分までに入館した人は、1月1日朝10時を過ぎると翌日の料金が追加されます。また深夜1時30分から2時の30分間はシステムの都合で受付・精算ができず、夜間はスタッフの清掃が入ります。"
    },
    {
      "type": "factbox",
      "title": "天然温泉アーバンクア 年末年始企画の概要（運営会社プレスリリース）",
      "rows": [
        {
          "label": "オーバーナイト営業",
          "value": "2026年12月25日（金）〜2027年1月3日（日）の10日間連続。深夜滞在費＋2,180円、入館受付は深夜1:00まで"
        },
        {
          "label": "オールナイト営業",
          "value": "2026年12月31日（木）。大浴場も24時間入泉OK、深夜料金なし"
        },
        {
          "label": "干支タオル進呈",
          "value": "2027年1月1日（金）、朝6:00以降の大人の有料入泉者・先着1,500名"
        },
        {
          "label": "選べるお得なチケット",
          "value": "2027年1月1日（金）〜3日（日）。対象メニューが各200円（税込）、有効期限は1月6日（水）まで"
        },
        {
          "label": "フェイスパック進呈",
          "value": "2027年1月4日（月）限定。大人の女性有料入泉者、なくなり次第終了"
        },
        {
          "label": "所在地",
          "value": "愛知県名古屋市中区富士見町16-17 キャッスルタウン記念橋3F"
        }
      ]
    },
    {
      "type": "h2",
      "text": "元日からは日替わり。干支タオルは先着1,500名、お年玉チケットは各200円"
    },
    {
      "type": "p",
      "text": "年が明けてからは日替わりの進呈企画が続きます。1月1日（金）は、朝6時以降に入泉した大人の有料入泉者・先着1,500名に、公式キャラクター「ポン吉くん」と2027年の干支（ひつじ）をデザインしたオリジナル干支タオルを進呈。1月1日から3日（日）は、有料入泉者を対象に、ビヨンドソフト バニラ（通常250円）かアーバンクアオリジナル サウナドリンク（通常450円）のいずれかを200円（税込）で楽しめる「選べるお得なチケット」を渡します（有効期限は1月6日（水）まで）。締めくくりの1月4日（月）は、大人の女性有料入泉者にフェイスパックをプレゼントします（数に限りがあり、なくなり次第終了）。"
    },
    {
      "type": "h2",
      "text": "地下800mの天然温泉と「天空サウナ」。朝まで滞在の組み立て方"
    },
    {
      "type": "p",
      "text": "アーバンクアは地下800mから湧き出る天然温泉と、地域最大級の広さという炭酸泉、多彩な風呂を備えた施設です。サウナは中学生以上限定のエリアにある「天空サウナ」で、黙浴環境が徹底された大人の空間と案内されています。休憩面では約20,000冊のコミックをそろえたエリアやコワーキングスペースもあり、オーバーナイト営業の長い夜を過ごす受け皿が館内にそろっています。計画のコツは、浴室が止まる深夜1時30分から朝6時の過ごし方を先に決めておくこと。温活ゾーンで休む時間を軸に、入館受付の深夜1時と、朝10時を過ぎると追加料金になる境界を予定へ組み込んでください。"
    }
  ],
  "action": "年末年始に名古屋で朝まで過ごすなら、12月25日〜1月3日のオーバーナイト営業（深夜滞在費＋2,180円）と、深夜料金なしで24時間入泉できる12月31日のオールナイト営業から日程を選ぶ。干支タオル狙いなら1月1日朝6時以降の入泉で先着1,500名に入る",
  "caution": "オーバーナイト営業中、大浴場・脱衣所は深夜1時30分〜朝6時、岩盤浴房は深夜1時〜朝6時に利用できません。夜23時〜翌朝6時は18歳未満の利用不可（保護者同伴でも）。料金・時間は変更される場合があるため、訪問前に公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "株式会社真城ホールディングス プレスリリース「天然温泉 アーバンクア 年末年始企画」（PR TIMES配信、2026年12月21日）",
      "url": "https://prtimes.jp/main/html/rd/p/000000044.000155880.html"
    },
    {
      "label": "天然温泉アーバンクア SPA&LIVING 公式サイト",
      "url": "https://p-castle.co.jp/urban_quar/"
    }
  ],
  "sourcesCheckedAt": "2026-12-24",
  "heroAlt": "名古屋の天然温泉アーバンクアが2026年12月25日から10日間連続でオーバーナイト営業を行うことを伝えるタイトルカード"
},
{
  "slug": "hareniwa-newyear-events-2026",
  "searchTitle": "おふろcafé ハレニワの湯の年末年始イベント｜2026年12月26日〜2027年1月3日、休まず営業",
  "status": "published",
  "category": "event",
  "title": "年越しはおふろでカウントダウン！ おふろcafé ハレニワの湯が12月26日〜1月3日に年末年始イベント――元日は日本酒風呂と新春朝熱波、餅つき、ビンゴまで",
  "lead": "埼玉県熊谷市のおふろcafé ハレニワの湯が、2026年12月26日（土）から2027年1月3日（日）まで年末年始イベントを多数開催します。期間中は休まず営業し、大晦日は年越しカウントダウンライブと地元・権田酒造の日本酒での鏡開き、元日からの3日間は日本酒風呂や餅つき、新春朝熱波まで。運営する株式会社温泉道場の公式プレスリリースで確認しました。",
  "publishedAt": "2026-12-24",
  "updatedAt": "2026-12-24",
  "prefecture": "埼玉県",
  "facilityIds": [
    "si-saitama-1346"
  ],
  "points": [
    "開催期間は2026年12月26日（土）〜2027年1月3日（日）。年末年始も休まず営業し、営業時間は10:00〜翌9:00",
    "12月31日（木）22:00〜24:00に年越しカウントダウンライブ＆鏡開き（1階暖炉前、参加費無料）。年越しそばは12月30日・31日に1,280円で販売",
    "日本酒風呂は2027年1月1日（金・祝）〜3日（日）、男女炭酸泉へ各日4回（7:30／14:30／18:30／22:30）投入",
    "元日1月1日6:30からは男性サウナ室で「新春朝熱波」。整理券なしの先着順",
    "ビンゴ大会は12月29日（火）・30日（水）と1月2日（土）の各日16:00から（カード1枚500円）。餅つきは1月1日〜3日の各日14:00から無料"
  ],
  "body": [
    {
      "type": "p",
      "text": "遠くへ出かけなくても、年末年始らしい体験を近場で。埼玉県熊谷市のおふろcafé ハレニワの湯が、2026年12月26日（土）から2027年1月3日（日）まで、年末年始イベントを多数開催します。運営する株式会社温泉道場が2026年12月21日に公式プレスリリースで発表しました。期間中は休まず営業し、営業時間は10時から翌9時まで。大晦日のカウントダウンから元日の初湯イベントまで、日付ごとに追えるよう公式発表の内容を整理します。"
    },
    {
      "type": "h2",
      "text": "大晦日はカウントダウンライブと鏡開き。年越しそばは1,280円"
    },
    {
      "type": "p",
      "text": "年末の山場は12月31日（木）です。1階暖炉前では22時から24時まで、3組のアーティストによる生演奏の年越しカウントダウンライブが開かれ、新年を迎える瞬間には地元・熊谷の酒蔵、権田酒造の日本酒で鏡開きを行います（参加費無料）。年越しそばはハレニワ食堂で12月30日（水）と31日（木）の11時から23時まで販売され、料金は1,280円（税込）、数量限定で売り切れ次第終了です。その前段にも催しが並びます。12月29日（火）と30日（水）の16時からは年末大ビンゴ大会（ビンゴカード1枚500円、ハズレなしで参加賞あり）、12月26日（土）14時からは深谷市のマスコット・ふっかちゃんのじゃんけん大会と、男女キッズ風呂にふっかちゃんの入浴木を浮かべる「ふっかちゃん風呂」が開かれます。"
    },
    {
      "type": "h2",
      "text": "元日から3日間は日本酒風呂。各日4回、男女炭酸泉へ投入"
    },
    {
      "type": "p",
      "text": "年始の目玉は日本酒風呂です。2027年1月1日（金・祝）から3日（日）までの3日間、大晦日の鏡開きに使った権田酒造の日本酒を男女炭酸泉に投入します。投入は各日7時30分、14時30分、18時30分、22時30分の4回。お酒の香りに包まれる新年の初湯が楽しめます（浴槽内での飲酒はできません）。サウナ派には元日朝の「新春朝熱波」も用意され、1月1日6時30分から男性サウナ室で熱波が届けられます。整理券はなく先着順のため、初サウナを朝熱波で始めたい人は早めの入館が前提です。同じ3日間は、1階暖炉前で各日14時からお客さま参加型の餅つき（無料、つきたてのお餅の振る舞いあり）、18時からは2階コワーキングスペースで書き初めタイムも開かれます。"
    },
    {
      "type": "factbox",
      "title": "ハレニワの湯 年末年始イベントの主な日程（温泉道場公式プレスリリース）",
      "rows": [
        {
          "label": "開催期間・営業",
          "value": "2026年12月26日（土）〜2027年1月3日（日）。休まず営業、営業時間10:00〜翌9:00"
        },
        {
          "label": "ふっかちゃんじゃんけん大会",
          "value": "2026年12月26日（土）14:00〜、1階暖炉前。参加費無料"
        },
        {
          "label": "ビンゴ大会",
          "value": "2026年12月29日（火）・30日（水）と2027年1月2日（土）の各日16:00〜。カード1枚500円（税込）"
        },
        {
          "label": "カウントダウンライブ＆鏡開き",
          "value": "2026年12月31日（木）22:00〜24:00、1階暖炉前。参加費無料"
        },
        {
          "label": "日本酒風呂",
          "value": "2027年1月1日（金・祝）〜3日（日）、各日7:30／14:30／18:30／22:30に男女炭酸泉へ投入"
        },
        {
          "label": "新春朝熱波",
          "value": "2027年1月1日（金・祝）6:30〜、男性サウナ室。整理券なし・先着順"
        },
        {
          "label": "餅つき",
          "value": "2027年1月1日（金・祝）〜3日（日）の各日14:00〜、1階暖炉前。参加費無料"
        }
      ]
    },
    {
      "type": "h2",
      "text": "ワークショップとゲームも連日。子ども連れの日程の組み方"
    },
    {
      "type": "p",
      "text": "子ども連れ向けの催しも年末年始を通して並びます。12月27日（日）は10時から17時まで似顔絵イベント（小学生以下先着20名まで無料）と、16時からバスボムワークショップ（2階カフェラウンジ、定員8名、無料）。12月28日（月）16時からはスクラブづくりワークショップ（定員8名、500円）、28日から31日（木）の各日14時からは小学生以下対象の凧あげづくりワークショップ（各回定員7名、無料）があります。射的やモルックなどに挑戦できるハレニワチャレンジゲームは12月28日（月）から1月3日（日）まで各日13時から22時、2階アソビバで1ゲーム300円（税込）。1月2日（土）15時からは新春ベイブレード大会（無料、フロントで整理券配布）も開かれます。いずれも入館料が別途必要です。定員のある催しは当日の早い時間に受付状況を確認し、ビンゴや餅つきの開始時刻から逆算して入館時間を決めるのが、家族での回り方のコツです。"
    },
    {
      "type": "h2",
      "text": "「カラダと心が晴れる庭」。初湯と初サウナを同じ場所で"
    },
    {
      "type": "p",
      "text": "ハレニワの湯のコンセプトは「カラダと心が晴れる庭」。おふろ・サウナに加え、採れたて野菜のごはんと、裸足で過ごせる緑豊かなラウンジを備えた滞在型の施設です。今回の年末年始は、湯の催し（日本酒風呂・朝熱波）と、食と遊びの催し（鏡開き・餅つき・ワークショップ）が同じ敷地で日替わりに回る構成で、初湯と初サウナを一度に済ませたい家庭の受け皿になっています。営業は10時から翌9時まで休みなし。混雑が見込まれる大晦日夜と元日の朝は、イベントの開始時刻に合わせて早めに動く計画が安全です。"
    }
  ],
  "action": "日程を決めてから行く。大晦日のカウントダウンは12月31日22:00開始、元日の新春朝熱波は6:30開始で先着順。日本酒風呂は1月1日〜3日の各日4回の投入時刻に合わせて入館する",
  "caution": "全イベント共通で入館料が別途必要です。年越しそばや餅の振る舞いは数量限定で、なくなり次第終了します。日本酒風呂の浴槽内での飲酒はできません。日程・料金は変更される場合があるため、訪問前に温泉道場の公式発表と施設の公式情報で最新情報を確認してください。",
  "sources": [
    {
      "label": "株式会社温泉道場 公式プレスリリース「おふろcafé ハレニワの湯 年末年始イベント」（2026年12月21日）",
      "url": "https://ondoholdings.com/news/33449"
    }
  ],
  "statusNote": "出典は運営会社・株式会社温泉道場の公式プレスリリースの単独出典です（単独出典を明記）。",
  "sourcesCheckedAt": "2026-12-24",
  "heroAlt": "埼玉県熊谷市のおふろcafé ハレニワの湯が2026年12月26日から2027年1月3日まで年末年始イベントを開催することを伝えるタイトルカード"
},
{
  "slug": "utatane-newyear-events-2026",
  "searchTitle": "おふろcafe utataneの年末年始イベント｜2026年12月26日〜2027年1月3日、大晦日は108回の熱波",
  "status": "published",
  "category": "event",
  "title": "お年玉は湯船で受け取る！ おふろcafe utataneの年末年始イベントは12月26日〜1月3日、大晦日は108回の年納め熱波とカウントダウン",
  "lead": "埼玉県さいたま市のおふろcafe utataneが、2026年12月26日（土）から2027年1月3日（日）まで年末年始特別イベントを開催します。期間中は10時から翌9時までの23時間営業で、大晦日は紅白熱波合戦と108回の年納め熱波、年越しカウントダウンと無料シャンパンタワー、元日からは浴室内でお年玉を渡す「お年玉風呂」まで。施設の公式ページで日程を確認しました。",
  "publishedAt": "2026-12-25",
  "updatedAt": "2026-12-25",
  "prefecture": "埼玉県",
  "facilityIds": [
    "si-saitama-1470"
  ],
  "points": [
    "開催期間は2026年12月26日（土）〜2027年1月3日（日）。年末年始も10:00〜翌9:00の23時間営業",
    "12月31日（木）の大晦日は紅白熱波合戦（女性16:00／男性16:30ほか）と、煩悩の数だけ仰ぐ108回の年納め熱波（女性20:00／男性21:30）",
    "12月31日23:30〜24:00に年越しカウントダウン。22:30のシャンパンタワーは無料振る舞い、26:00からはオールナイト風呂",
    "2027年1月1日（金・元日）〜3日（日）は浴室内でお年玉を渡す「お年玉風呂」を各日11:00と19:00に開催",
    "ビンゴ大会は12月30日（水）と1月2日（土）の17:00から、カード1枚500円。DJ餅つきは1月1日〜3日の各日14:00から無料"
  ],
  "body": [
    {
      "type": "p",
      "text": "年末年始の予定がまだ決まっていない人へ、近場で年越しまで楽しめる選択肢です。埼玉県さいたま市北区のおふろcafe utataneは、2026年12月26日（土）から2027年1月3日（日）まで年末年始特別イベントを開催します。施設の公式ページによれば、期間中も通常どおり10時から翌朝9時までの23時間営業を行い、大晦日の年越しカウントダウンから元日の初風呂イベントまで、日にちごとに異なる催しが並びます。サウナ納めとサウナ初めを同じ施設で済ませられる年末年始の過ごし方として、公式スケジュールを整理します。"
    },
    {
      "type": "h2",
      "text": "大晦日は紅白熱波合戦と108回の年納め熱波でサ活締め"
    },
    {
      "type": "p",
      "text": "サウナ派の山場は12月31日（木）です。男女それぞれのサウナ室では、アウフギーサーのペアによる「紅白熱波合戦」が女性16時・男性16時30分と、女性18時・男性18時30分の2回ずつ行われます。夜には「年納め熱波〜煩悩の数だけ仰ぐ（108回）〜」が女性20時、男性21時30分から始まり、煩悩の数とされる108回の熱風で1年を締めくくる趣向です。熱波はいずれもフロントでチケットを受け取って参加する形で、料金は無料と案内されています。大晦日にサウナへ行くなら、熱波の開始時刻から逆算して入館するのが確実です。"
    },
    {
      "type": "h2",
      "text": "年越しカウントダウンと無料シャンパンタワー、26時からはオールナイト風呂"
    },
    {
      "type": "p",
      "text": "ラウンジでは12月31日22時30分からシャンパンタワーの無料振る舞いがあり、23時30分から24時まで年越しカウントダウンが行われます。通常は深夜に休止する浴室も、大晦日限定で26時から翌朝まで休まず営業する「オールナイト風呂」が実施され、年をまたいで湯に浸かれます。21時からは限定の年越しそばも販売されます。カウントダウン後に帰宅するか、そのまま朝まで過ごすかで荷物と翌日の予定が変わるため、行く前にどちらにするか決めておくと当日の動きがぶれません。"
    },
    {
      "type": "factbox",
      "title": "おふろcafe utatane 年末年始イベントの主な日程（施設公式ページ）",
      "rows": [
        {
          "label": "開催期間・営業",
          "value": "2026年12月26日（土）〜2027年1月3日（日）。10:00〜翌9:00の23時間営業"
        },
        {
          "label": "紅白熱波合戦",
          "value": "2026年12月31日（木）女性16:00・18:00／男性16:30・18:30（イズネスサウナ室、無料）"
        },
        {
          "label": "年納め熱波",
          "value": "2026年12月31日（木）女性20:00／男性21:30。煩悩の数だけ仰ぐ108回"
        },
        {
          "label": "年越しカウントダウン",
          "value": "2026年12月31日（木）23:30〜24:00、ラウンジ。22:30からシャンパンタワー無料振る舞い"
        },
        {
          "label": "お年玉風呂",
          "value": "2027年1月1日（金・元日）〜3日（日）の各日11:00／19:00。浴室内でスタッフからお年玉を配布"
        },
        {
          "label": "DJ餅つき",
          "value": "2027年1月1日（金・元日）〜3日（日）の各日14:00〜、フロント前ラウンジ。無料（振る舞いはなくなり次第終了）"
        },
        {
          "label": "ビンゴ大会",
          "value": "2026年12月30日（水）と2027年1月2日（土）の17:00〜。カード1枚500円"
        }
      ]
    },
    {
      "type": "h2",
      "text": "元日からは「お年玉風呂」。日本酒風呂と年賀状風呂の替わり湯も"
    },
    {
      "type": "p",
      "text": "年始の目玉は、2027年1月1日（金・元日）から3日（日）まで各日11時と19時に開かれる「お年玉風呂」です。浴室内でスタッフが直接お年玉を渡すサプライズ企画で、中身は館内で使える食事券や招待券など、開けてからのお楽しみとされています。同じ3日間は、男女の露天風呂で日本酒を投入する「日本酒風呂」と、間伐材をリサイクルした年賀状型のヒノキを浮かべる「年賀状風呂」も5時から翌2時まで行われます。ラウンジでは各日14時からDJ餅つきと、つきたてのお餅の振る舞いがあり、甘酒の振る舞いやコーヒー書き初め、おみくじガチャ（1回500円）、総額1万円以上のグッズが入った福ロッカーの販売まで、正月らしい催しがそろいます。"
    },
    {
      "type": "h2",
      "text": "毎日21時からのレイトハッピーアワーも。日程を決めてから出かける"
    },
    {
      "type": "p",
      "text": "期間中は毎日21時から、対象ドリンクを199円（税込）で提供するレイトハッピーアワーも続きます。催しが多い分、施設の公式ページのタイムテーブルで「その日に何があるか」を先に確認し、熱波・カウントダウン・替わり湯のどれを主目的にするかで入館時刻を決めるのがおすすめです。年末年始は混雑が予想されるため、人気の熱波回は早めにフロントでチケットを受け取り、振る舞い系の催しは「なくなり次第終了」の前提で計画に入れてください。"
    }
  ],
  "action": "目的の日を先に決める。大晦日の熱波は12月31日16:00から順次、カウントダウンは23:30開始。元日のお年玉風呂は11:00と19:00の2回で、入りたい回に合わせて入館する",
  "caution": "イベントの参加には入館料が別途必要です。振る舞いや配布物は数量限定で、なくなり次第終了します。タイムテーブルは変更される場合があるため、訪問前に施設の公式ページで最新情報を確認してください。",
  "sources": [
    {
      "label": "おふろcafe utatane 公式ページ「年末年始も23時間営業中 年末年始はイベント尽くしなutataneで心も体もあたたまる1日を！」",
      "url": "https://ofurocafe-utatane.com/17887"
    }
  ],
  "statusNote": "出典は施設・おふろcafe utataneの公式ページの単独出典です（単独出典を明記）。",
  "sourcesCheckedAt": "2026-12-25",
  "heroAlt": "埼玉県さいたま市のおふろcafe utataneが2026年12月26日から2027年1月3日まで年末年始イベントを開催することを伝えるタイトルカード"
},
{
  "slug": "kanai-okinawa-grand-open-2027",
  "searchTitle": "KANΛI（沖縄・恩納村）のサウナ4種と料金｜営業12時〜21時の3部制、ビジター2,000円",
  "status": "published",
  "category": "opening",
  "title": "沖縄に「サウナの目的地」が誕生！ 恩納村のKANΛI（カナイ）は4つのサウナで2027年1月16日グランドオープン、プレオープンは12月19日から",
  "lead": "沖縄県恩納村の沖縄かりゆしビーチリゾート・オーシャンスパ内ラグーンパティオエリアに、県内最大級をうたうサウナエリア「KANΛI（カナイ）」が誕生します。一般社団法人沖縄サウナ・スパ協会の発表では、2026年12月19日にプレオープンが始まり、2027年1月16日にグランドオープンを迎えます。ドライ・琉球ハーブミスト・テント2基の4つのサウナを、水着着用・男女共用で楽しめる施設です。",
  "publishedAt": "2026-12-25",
  "updatedAt": "2026-12-25",
  "prefecture": "沖縄県",
  "facilityIds": [
    "st-okinawa-4310"
  ],
  "points": [
    "グランドオープンは2027年1月16日（土）。2026年12月19日（土）からプレオープンで一般利用が始まっている",
    "サウナは4つ。METOS社製ストーブのドライサウナ、琉球ハーブのミストサウナ、薪ストーブのテントサウナなど個性の異なる体験を集めた",
    "営業時間は12:00〜21:00の3部制（12:00〜15:00／15:00〜18:00／18:00〜21:00）。水着着用・男女共用",
    "料金はホテル宿泊者1,000円、ビジター2,000円（プロジェクト発表時点の計画）",
    "クラウドファンディングでは171人から1,374,600円の支援が集まり、目標の137%で終了した"
  ],
  "body": [
    {
      "type": "p",
      "text": "「このサウナに入りたいから、沖縄へ行く」。そんな旅の目的地を目指すサウナエリアが、沖縄県恩納村に生まれます。沖縄かりゆしビーチリゾート・オーシャンスパのラグーンパティオエリアに整備された「KANΛI（カナイ）」は、一般社団法人沖縄サウナ・スパ協会が手がける県内最大級のサウナエリアです。協会がクラウドファンディングの活動報告で示したスケジュールでは、2026年12月17日・18日に支援者向けの最速プレオープン体験が行われ、12月19日から一般のプレオープンが開始。2027年1月16日にグランドオープンを迎えます。"
    },
    {
      "type": "h2",
      "text": "4つのサウナは熱源も香りも別物。ドライ、ハーブミスト、薪のテント"
    },
    {
      "type": "p",
      "text": "KANΛIに集まるのは、個性の異なる4つのサウナ体験です。中心はMETOS社製ストーブを導入した本格的なドライサウナで、セルフロウリュが可能で熱波サービスも提供されます。もう1つは、月桃やヨモギ、シークヮーサーなど沖縄で親しまれてきた植物の香りを楽しむミストサウナで、内閣府認証のメディカルハーブセラピストが監修します。残る2つはテントサウナで、沖縄の植物や素材を取り入れてテントの中に独自の世界をつくる特別仕様。薪ストーブの熱は温度が一定に管理されたサウナとは違う自由さがあり、同じ体験が二度ないことも魅力だとプロジェクトは説明します。水風呂、プール、3つのジャグジーと、沖縄の空の下での外気浴までが同じエリアにそろいます。"
    },
    {
      "type": "h2",
      "text": "熱波とカチャーシーを合わせた「サチャーシー」、夜はリチュアル"
    },
    {
      "type": "p",
      "text": "体験の作り方にも沖縄らしさが貫かれています。アウフグースに沖縄の伝統的な踊り「カチャーシー」の動きを取り入れた新エンタメ「サチャーシー」は、両手を挙げて空気をかき混ぜる振りで、喜びと気をその場の全員で分かち合う趣向です。夕方以降は、サウナを一室ずつ楽しむのではなく「熱、水、休息、香り、音」という一連の時間そのものを一つの体験として設計する「オキナワサウナリチュアル」を提供し、シンギングボウルなども取り入れます。名前のKANΛIは、海の彼方にあるとされる理想郷「ニライカナイ」と、リゾート名の「かりゆし（嘉例吉）」に込められた祈りに由来します。"
    },
    {
      "type": "factbox",
      "title": "KANΛI（カナイ）の概要（沖縄サウナ・スパ協会のプロジェクト発表）",
      "rows": [
        {
          "label": "場所",
          "value": "沖縄県恩納村 沖縄かりゆしビーチリゾート・オーシャンスパ内 ラグーンパティオエリア"
        },
        {
          "label": "オープン日程",
          "value": "2026年12月19日（土）プレオープン開始、2027年1月16日（土）グランドオープン"
        },
        {
          "label": "営業時間",
          "value": "12:00〜21:00の3部制（12:00〜15:00／15:00〜18:00／18:00〜21:00）"
        },
        {
          "label": "料金",
          "value": "ホテル宿泊者1,000円、ビジター（外来）2,000円（計画時点の発表）"
        },
        {
          "label": "利用形式",
          "value": "水着着用・男女共用。タトゥー利用可（計画時点の発表）"
        },
        {
          "label": "予定設備",
          "value": "ドライサウナ、琉球ハーブミストサウナ、テントサウナ2基、水風呂、プール、ジャグジー"
        }
      ]
    },
    {
      "type": "h2",
      "text": "宿泊者以外も使える。支援171人・137%達成で生まれた場所"
    },
    {
      "type": "h2",
      "text": "営業は12時から21時の3部制。水着着用・男女共用で家族やグループでも入りやすい"
    },
    {
      "type": "p",
      "text": "営業時間は12時から21時までの3部制で、12時から15時、15時から18時、18時から21時（ナイトリチュアル）の3つの時間帯に分かれます。利用は水着着用・男女共用のため、パートナーやグループと一緒に4つのサウナを回れる形です。料金はホテル宿泊者が1,000円、ビジターが2,000円と発表されています（計画時点）。日帰りのビジター利用ができるため、恩納村周辺に宿泊する旅行の日程にも組み込めます。部ごとに体験の色が変わる設計のため、昼の開放感を楽しむか、夕方以降のリチュアルを選ぶかで、予約する部が変わります。"
    },
    {
      "type": "p",
      "text": "KANΛIはホテル宿泊者だけの施設ではなく、ビジター利用も可能な形で計画されています。県内在住の人も、別のホテルに泊まる人も、サウナを目的に沖縄を訪れた人も使える場所にする、というのがプロジェクトの掲げる姿です。資金面では、2026年10月16日に始まったクラウドファンディングで171人から1,374,600円の支援が集まり、目標100万円に対して137%で11月30日に募集を終了しました。協会は冬場の観光コンテンツが乏しい沖縄の課題に対して、温暖な気候だからこそ真冬でも快適に楽しめるサウナを、年間を通じた観光の柱に育てる狙いを掲げています。グランドオープン後の営業内容や予約方法は、協会とリゾートの公式案内で最新情報を確認してください。"
    }
  ],
  "action": "プレオープン中に行くなら12:00〜21:00の3部制のうち希望の部を決めてから。グランドオープンは2027年1月16日。水着着用・男女共用のため、水着の持参かレンタルの有無を公式案内で確認する",
  "caution": "料金・設備・営業時間はプロジェクト発表時点の計画で、変更となる可能性があります。オープン日程も工事の進捗などで変更される場合があると協会が案内しています。訪問前に沖縄サウナ・スパ協会と沖縄かりゆしビーチリゾートの公式情報で最新情報を確認してください。",
  "sources": [
    {
      "label": "一般社団法人沖縄サウナ・スパ協会 CAMPFIREプロジェクト「沖縄サウナKANΛI創生」（施設概要・料金・営業時間）",
      "url": "https://camp-fire.jp/projects/953525/view"
    },
    {
      "label": "一般社団法人沖縄サウナ・スパ協会 CAMPFIRE活動報告「クラファン終了のお礼と、今後のオープンスケジュールについて」（2026年12月19日プレオープン・2027年1月16日グランドオープン）",
      "url": "https://camp-fire.jp/projects/953525/view/activities/923416"
    }
  ],
  "sourcesCheckedAt": "2026-12-25",
  "heroAlt": "沖縄県恩納村の沖縄かりゆしビーチリゾートにサウナエリアKANΛI（カナイ）が2027年1月16日にグランドオープンすることを伝えるタイトルカード"
},
{
  "slug": "seagaia-shingetsu-renewal-2027",
  "searchTitle": "松泉宮「新月」（宮崎シーガイア）のリニューアル｜2027年2月1日オープン、ヒノキ座面のサウナ",
  "status": "published",
  "category": "renewal",
  "title": "男女の壁を取り払い79名の大空間へ！ 宮崎シーガイア松泉宮「新月」が2027年2月1日にリニューアルオープン、ヒノキ座面のオートロウリュサウナも新設",
  "lead": "宮崎県宮崎市のフェニックス・シーガイア・リゾートは、温泉施設「松泉宮（しょうせんきゅう）」の湯屋「新月」を2027年2月1日（月）にリニューアルオープンします。フェニックスリゾート株式会社が2026年12月23日に発表した内容では、男湯と女湯に分かれていた湯屋を一体化して収容79名の開放的な空間に一新し、ヒノキ座面とオートロウリュを備えたドライサウナや泥パックエリアを新たに設けます。",
  "publishedAt": "2026-12-25",
  "updatedAt": "2026-12-25",
  "prefecture": "宮崎県",
  "facilityIds": [
    "st-miyazaki-4074"
  ],
  "points": [
    "リニューアルオープンは2027年2月1日（月）。工事のため2027年1月31日まで休止中",
    "男湯・女湯の仕切りを取り払って一体化し、収容人数79名・延床面積322.795平方メートルの空間に一新。曜日による男女入れ替え制で運用",
    "ドライサウナは座面にヒノキを使い、設定時間ごとに自動で水を注ぐオートロウリュを導入",
    "利用時間は6:00〜11:00（最終入場10:30）と15:00〜23:30（最終入場23:00）。水曜の朝のみ6:00〜12:30",
    "料金は無料。ただしフェニックス・シーガイア・オーシャン・タワー宿泊者専用"
  ],
  "body": [
    {
      "type": "p",
      "text": "宮崎の松林に囲まれた温泉施設が、生まれ変わります。フェニックス・シーガイア・リゾートの温泉施設「松泉宮」にある湯屋「新月」が、2027年2月1日（月）にリニューアルオープンします。運営するフェニックスリゾート株式会社が2026年12月23日に発表しました。新月は改修工事のため2026年10月1日から2027年1月31日まで休止中で、今回の改修では浴室の和モダン化から露天風呂の景観、サウナの刷新までが一体で行われます。公式発表と公式ページの内容をもとに、新しい新月の姿を整理します。"
    },
    {
      "type": "h2",
      "text": "男女の湯屋を一体化。79名収容・322.795平方メートルの大空間に"
    },
    {
      "type": "p",
      "text": "最大の変更は、これまで男湯と女湯に分かれていた湯屋を、仕切りの壁を取り払って一体化することです。白やベージュ、木目を基調とした和モダンな空間に生まれ変わり、収容人数は79名、延床面積は322.795平方メートル（内湯296.875平方メートル、露天25.92平方メートル）になります。湯船からの風景は、日本神話に登場する海の神「綿津見（ワタツミ）」の世界に見立てた従来のデザインを生かし、2つの内湯から整えられた日本庭園を眺められます。一体化に伴い、利用は曜日による男女入れ替え制（月・水・金が女性専用、火・木・土・日が男性専用）で運用されます。訪れる曜日によって使える性別が決まるため、宿泊日と曜日の組み合わせの確認が欠かせません。"
    },
    {
      "type": "h2",
      "text": "サウナはヒノキ座面とオートロウリュへ。泥パックエリアも新設"
    },
    {
      "type": "p",
      "text": "ドライサウナは、明るい木材を使った温かみのある空間へリニューアルされ、ベンチの座面にはヒノキが採用されます。さらに、設定時間ごとにサウナストーンへ自動で水を注ぐオートロウリュが導入され、熱気と蒸気が体を包む設計です。新設される泥パックエリアでは、大きなガラス窓の向こうに日本庭園を眺めながら、松泉宮の温泉成分を使ったオリジナルの泥パックを楽しめます。露天風呂は既存の岩風呂の趣を残しつつ周囲の床面を黒玉砂利に変え、夜はライトアップされた五重塔の灯篭や植栽が水面に映る景観に整えられます。広いウッドデッキには休憩用のチェアやベンチが備わり、外気浴の場所としても使えます。脱衣室には間接照明を配した円形の鏡と、季節ごとに絵柄が変わる足元の光の演出も入ります。"
    },
    {
      "type": "factbox",
      "title": "松泉宮「新月」リニューアルの概要（フェニックス・シーガイア・リゾート公式発表）",
      "rows": [
        {
          "label": "オープン日",
          "value": "2027年2月1日（月）。改修工事のため2027年1月31日まで休止"
        },
        {
          "label": "場所",
          "value": "フェニックス・シーガイア・オーシャン・タワーに隣接する温泉施設「松泉宮」内"
        },
        {
          "label": "規模",
          "value": "収容人数79名、延床面積322.795平方メートル（内湯296.875平方メートル、露天25.92平方メートル）"
        },
        {
          "label": "利用時間",
          "value": "6:00〜11:00（最終入場10:30）／15:00〜23:30（最終入場23:00）。水曜の朝のみ6:00〜12:30（最終入場12:00）"
        },
        {
          "label": "利用条件",
          "value": "フェニックス・シーガイア・オーシャン・タワー宿泊者専用、料金は無料。曜日による男女入れ替え制（月・水・金：女性／火・木・土・日：男性）"
        },
        {
          "label": "主な設備",
          "value": "ヒノキ座面のドライサウナ（オートロウリュ）、内湯2つ、日本庭園を望む露天風呂、ウッドデッキ、泥パックエリア"
        }
      ]
    },
    {
      "type": "h2",
      "text": "宿泊者専用・無料。曜日で男女が入れ替わる点に注意"
    },
    {
      "type": "h2",
      "text": "利用時間は朝6時からと午後15時から。水曜の朝だけ12時30分まで延長"
    },
    {
      "type": "p",
      "text": "新しい新月の利用時間は、朝が6時から11時まで（最終入場10時30分）、午後が15時から23時30分まで（最終入場23時）で、水曜日の朝のみ6時から12時30分まで（最終入場12時）延長されます。朝の湯と夜の湯の2つの時間帯があるため、ゴルフや観光の日程に合わせて、朝は庭園の緑を眺める露天風呂、夜はライトアップされた庭園とサウナ、という組み立ても可能です。朝の最終入場は10時30分と早いため、朝サウナを狙う日は入場時刻から逆算して起床と朝食の順番を決めておくと慌てません。"
    },
    {
      "type": "p",
      "text": "新月はフェニックス・シーガイア・オーシャン・タワーの宿泊者専用で、利用料金は無料です。日帰りでは使えないため、狙うなら宿泊とセットで計画します。もう1つの注意点が男女入れ替え制で、月・水・金は女性専用、火・木・土・日は男性専用です。連泊する場合は日ごとに自分の使える日が変わるわけではなく、曜日ごとに固定されるため、サウナを主目的にする日は曜日に合わせて選ぶのが確実です。松泉宮にはもう1つの湯屋「満月」もあり、営業時間と男女の割り当ては公式ページで案内されています。写真はすべてイメージで、内容は変更となる場合があると発表されています。"
    }
  ],
  "action": "宿泊予約の前に曜日を確認する。月・水・金は女性専用、火・木・土・日は男性専用。2027年2月1日のオープン以降の日程で、使いたい曜日に当たるよう宿泊日を選ぶ",
  "caution": "新月はフェニックス・シーガイア・オーシャン・タワーの宿泊者専用で、日帰り利用はできません。2027年1月31日までは改修工事で休止中です。掲載内容は発表時点のもので変更となる場合があるため、訪問前にシーガイアの公式ページで最新情報を確認してください。",
  "sources": [
    {
      "label": "フェニックス・シーガイア・リゾート 公式ページ「新月」（リニューアル後の設備・サウナ・泥パックエリア）",
      "url": "https://seagaia.co.jp/wellness/onsen/222/"
    },
    {
      "label": "フェニックスリゾート株式会社 プレスリリース「松泉宮『新月』2027年2月1日リニューアルオープン」（2026年12月23日、PR TIMES）",
      "url": "https://prtimes.jp/main/html/rd/p/000000319.000017658.html"
    }
  ],
  "sourcesCheckedAt": "2026-12-25",
  "heroAlt": "宮崎県宮崎市のフェニックス・シーガイア・リゾート松泉宮の湯屋「新月」が2027年2月1日にリニューアルオープンすることを伝えるタイトルカード"
},
{
  "slug": "safi-spa-maiko-newyear-events-2026",
  "searchTitle": "さふぃスパ舞子の年末年始営業｜2026年12月30日〜2027年1月3日、元日は平日料金2,750円",
  "status": "published",
  "category": "event",
  "title": "年越しはカウントダウンアウフグースで！ さふぃスパ舞子の年末年始は12月30日〜1月3日、大晦日は翌1時まで営業で元日は平日料金2,750円のまま時間無制限",
  "lead": "兵庫県神戸市垂水区のシーサイドホテル舞子ビラ神戸別館SPAタワー地下1階にある「さふぃスパ舞子メンズサウナ」が、2026年12月30日（水）から2027年1月3日（日）まで年末年始特別企画を実施します。運営する明海グループが2026年12月24日に発表した内容では、大晦日は翌1時までの特別営業で23時55分のカウントダウンアウフグース、元日は平日料金2,750円のまま時間無制限、1月1日〜3日はサウナ「みるみる」を100℃に設定するなど、日替わりの催しが並びます。",
  "publishedAt": "2026-12-26",
  "updatedAt": "2026-12-26",
  "prefecture": "兵庫県",
  "facilityIds": [
    "si-95454"
  ],
  "points": [
    "開催期間は2026年12月30日（水）〜2027年1月3日（日）。12月31日（木）は14:00〜翌1:00の特別営業（最終入館は翌0:30）",
    "12月31日はスタッフアウフグースを15:00／18:00／20:00／23:55／24:30の全5回開催。年越しそばは19:00〜22:00に天ぷらそば1,000円・かけそば700円",
    "2027年1月1日（金・元日）は平日料金2,750円のまま時間無制限。14:00〜17:00は振る舞いビール（お酒を飲まない人にはポカリスエット）",
    "1月1日〜3日はサウナ「みるみる」を100℃に設定する「100℃祭」。スタッフアウフグースは1月1日・2日の15:00／18:00／20:00",
    "新春福袋は1月1日〜3日の販売で各6,000円（税込）。無料利用券とサウナグッズのセットで数量限定"
  ],
  "body": [
    {
      "type": "p",
      "text": "明石海峡を望むホテルの男性専用サウナが、年越しの舞台になります。シーサイドホテル舞子ビラ神戸の別館SPAタワー地下1階にある「さふぃスパ舞子メンズサウナ」は、2026年12月30日（水）から2027年1月3日（日）まで年末年始特別企画を実施します。運営する明海グループ株式会社が2026年12月24日に発表したスケジュールをもとに、大晦日の年越しサウナから元日のお年玉企画まで、5日間の楽しみ方を整理します。"
    },
    {
      "type": "h2",
      "text": "12月30日は豆乳の湯とスタッフアウフグース3回で幕開け"
    },
    {
      "type": "p",
      "text": "初日の12月30日（水）は、足湯スペース「なぎさ」で、いつもとはひと味違う特別な足湯「豆乳の湯」を用意します。あわせてスタッフアウフグースを15時、18時、20時の3回開催し、熱い風とともに今年一年の疲れを吹き飛ばす構成です。なお12月30日と31日は土日祝料金が適用されるため、料金は通常の平日2,750円ではなく土日祝の3,300円になります。年内のサウナ納めを平日料金で済ませたい人は、12月29日までに訪れるのが確実です。"
    },
    {
      "type": "h2",
      "text": "大晦日は翌1時まで営業。23時55分のカウントダウンアウフグースと年越しそば"
    },
    {
      "type": "p",
      "text": "12月31日（木）の大晦日は年越しサウナイベントの日です。メンズサウナは通常14時から24時までの営業時間を延長し、14時から翌1時まで営業します（最終入館は翌0時30分）。スタッフアウフグースは15時、18時、20時に加え、23時55分のカウントダウンアウフグース、さらに24時30分にスタッフ山田氏によるアウフグースまで、全5回が組まれています。19時から22時までは年越しそばを販売し、天ぷらそばが1,000円、かけそばが700円（いずれも税込）。23時55分からは別館SPAタワー地下1階のラウンジで、レストラン利用券などの賞品が用意されたじゃんけん大会も開かれます。サウナ室で年を越し、そばを食べて、じゃんけんで運試しをするという、館内だけで完結する年越しが可能です。"
    },
    {
      "type": "factbox",
      "title": "さふぃスパ舞子 年末年始特別企画の概要（明海グループ公式発表）",
      "rows": [
        {
          "label": "開催期間",
          "value": "2026年12月30日（水）〜2027年1月3日（日）"
        },
        {
          "label": "場所",
          "value": "さふぃスパ舞子メンズサウナ（兵庫県神戸市垂水区東舞子町18-11、シーサイドホテル舞子ビラ神戸 別館SPAタワー地下1階）"
        },
        {
          "label": "営業時間",
          "value": "通常14:00〜24:00。12月31日は14:00〜翌1:00（最終入館 翌0:30）"
        },
        {
          "label": "料金",
          "value": "平日2,750円／土日祝3,300円。12月30日・31日は土日祝料金。元日は平日料金のまま時間無制限"
        },
        {
          "label": "目玉",
          "value": "大晦日のカウントダウンアウフグース（23:55）、元日の振る舞いビール（14:00〜17:00）、1月1日〜3日の「みるみる」100℃設定"
        }
      ]
    },
    {
      "type": "h2",
      "text": "元日は時間無制限と振る舞いビール、昆布・梅・塩の「縁纏湯」"
    },
    {
      "type": "p",
      "text": "2027年1月1日（金・元日）は限定企画が重なります。まず料金面では、通常の平日料金2,750円のまま時間無制限で利用できます。14時から17時まではラウンジで振る舞い生ビールが提供され、お酒を飲まない人にはポカリスエットが用意されます。浴室では、縁起が良いとされる素材（昆布、梅、塩）を使った特製湯「縁纏湯（えんてんゆ）」に浸かって開運を祈願できます。1月2日（土）と3日（日）には、来館者に次回使える新春お年玉クーポンがプレゼントされます。"
    },
    {
      "type": "h2",
      "text": "1月3日は「なみきんぐ」新春スペシャル。福袋は各6,000円で1月3日まで"
    },
    {
      "type": "p",
      "text": "最終日の1月3日（日）は、ゲストによる「なみきんぐ 新春スペシャルアウフグース」を15時、17時、19時の3回開催します。新春福袋は1月1日から3日までの販売で、各6,000円（税込）。37（サウナ）福袋は37TシャツとMOKUタオル、無料利用券などのセット、ととのい福袋は靴下とMOKUタオル（Lサイズ）、無料利用券などのセットで、いずれも数量限定でなくなり次第終了です。年明け以降も1月9日〜11日の3連休は3日連続のゲストアウフグースが予定されています。日程と料金区分が日ごとに変わる企画のため、出かける前に公式サイトで当日の営業案内を確認してください。"
    }
  ],
  "action": "大晦日に行くなら23時55分のカウントダウンアウフグースと24時30分の回が狙い目。最終入館は翌0時30分なので、23時までの入館を目安に組み立てる。元日は平日料金2,750円で時間無制限のため、初サウナは元日が割安",
  "caution": "さふぃスパ舞子は男性専用施設です。12月30日・31日は土日祝料金（3,300円）が適用されます。福袋や振る舞いは数量限定で、なくなり次第終了します。イベントの時間は変更される場合があるため、訪問前に施設の公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "明海グループ株式会社 プレスリリース「【年末年始特別企画】2026-2027 年末年始イベントのご案内」（2026年12月24日、PR TIMES配信）",
      "url": "https://prtimes.com/main/html/rd/p/000000391.000165726.html"
    },
    {
      "label": "さふぃスパ舞子 公式サイト（施設案内・料金）",
      "url": "https://safi-spa.com/maiko/"
    }
  ],
  "sourcesCheckedAt": "2026-12-26",
  "heroAlt": "兵庫県神戸市垂水区のさふぃスパ舞子が2026年12月30日から2027年1月3日まで年末年始特別企画を開催することを伝えるタイトルカード"
},
{
  "slug": "ogaki-yunoshiro-newyear-2027",
  "searchTitle": "大垣天然温泉 湯の城の新春企画｜2027年1月1日、先着1,500名に干支タオル、豚汁150名無料",
  "status": "published",
  "category": "event",
  "title": "元日の初湯で先着1,500名に干支タオル！ 大垣天然温泉 湯の城の2027年新春企画は豚汁150名無料振る舞いと、1月11日までの「年明け麺フェア」",
  "lead": "岐阜県大垣市の温浴施設「大垣天然温泉 湯の城」が、2027年の新春企画を発表しました。運営する株式会社真城ホールディングスが2026年12月23日に発表した内容では、2027年1月1日（金）の元日限定で、大人の有料入泉者先着1,500名に公式キャラクター「ポン吉くん」と2027年の干支（ひつじ）をデザインしたオリジナル干支タオルを進呈し、先着150名には館内食事処「あおい亭」の特製豚汁を無料で振る舞います。1月1日〜11日（月・祝）は「年明け麺フェア」も開催します。",
  "publishedAt": "2026-12-26",
  "updatedAt": "2026-12-26",
  "prefecture": "岐阜県",
  "facilityIds": [
    "manual-gifu-ogaki-yunoshiro"
  ],
  "points": [
    "2027年1月1日（金）元日限定で、大人の有料入泉者・先着1,500名に「ポン吉くんオリジナル 干支タオル」を無料進呈（なくなり次第終了）",
    "同じく元日限定で、1階特設会場にて「あおい亭特製豚汁」を大人の入泉者・先着150名に無料振る舞い",
    "「年明け麺フェア」は2027年1月1日（金）〜1月11日（月・祝）。年明けうどん620円、年明け海老天うどん920円（いずれも税込・単品）",
    "湯の城は体感温度100℃超えのタワーサウナと、水の都・大垣の柔らかな水質の水風呂、30℃前後の「おも湯」が特徴",
    "所在地は岐阜県大垣市外野2丁目16番。名神高速道路「大垣IC」から車で約15分、大型駐車場1,100台完備"
  ],
  "body": [
    {
      "type": "p",
      "text": "初湯のお土産がタオルと豚汁、という元日が岐阜県大垣市にあります。温浴施設「大垣天然温泉 湯の城」は、2027年の新春企画として、元日限定の無料進呈と振る舞い、そして成人の日までの麺フェアを実施します。運営する株式会社真城ホールディングスが2026年12月23日に発表した内容をもとに、先着人数と期間を正確に整理します。どちらも先着順のため、元日に行く人は開館時間との兼ね合いが重要になります。"
    },
    {
      "type": "h2",
      "text": "元日先着1,500名に干支タオル。2027年の干支は「ひつじ」"
    },
    {
      "type": "p",
      "text": "2027年1月1日（金）の元日限定で、大人の有料入泉者・先着1,500名に干支タオルが無料進呈されます。タオルには、グループの公式キャラクター「ポン吉くん」と2027年の干支であるひつじがデザインされています。対象は大人の有料入泉者に限られ、なくなり次第終了です。1,500名という数は大型施設ならではの規模ですが、元日の初湯は例年混み合うため、タオルを確実に受け取りたい場合は午前中の早い時間の入泉が無難です。新しい一年の始まりに、大垣での初湯の記念として持ち帰れるノベルティです。"
    },
    {
      "type": "h2",
      "text": "先着150名には「あおい亭」の特製豚汁を無料振る舞い"
    },
    {
      "type": "p",
      "text": "同じく元日限定で、館内のお食事処「あおい亭」とコラボレーションした特製豚汁が無料で振る舞われます。対象は大人の入泉者・先着150名で、場所は1階特設会場です。湯上がりに湯気の立つ豚汁を囲む、お正月ならではの時間を想定した企画で、こちらはタオルの10分の1の人数枠しかありません。豚汁狙いの人は、入泉したらまず特設会場の場所と配布状況を確認する動き方が確実です。タオルと豚汁はどちらも「大人の入泉者」が対象で、子どもの分は対象外である点にも注意してください。"
    },
    {
      "type": "factbox",
      "title": "大垣天然温泉 湯の城 2027年新春企画の概要（真城ホールディングス公式発表）",
      "rows": [
        {
          "label": "干支タオル進呈",
          "value": "2027年1月1日（金）元日限定。大人の有料入泉者 先着1,500名、なくなり次第終了"
        },
        {
          "label": "豚汁の振る舞い",
          "value": "2027年1月1日（金）元日限定。1階特設会場、大人の入泉者 先着150名"
        },
        {
          "label": "年明け麺フェア",
          "value": "2027年1月1日（金）〜1月11日（月・祝）。年明けうどん620円／年明け海老天うどん920円（税込・単品）"
        },
        {
          "label": "所在地・アクセス",
          "value": "岐阜県大垣市外野2丁目16番。名神高速道路「大垣IC」より車で約15分、大型駐車場1,100台"
        },
        {
          "label": "施設の特徴",
          "value": "2つの泉質を持つ天然温泉、体感温度100℃超えのタワーサウナ、水風呂と30℃前後の「おも湯」"
        }
      ]
    },
    {
      "type": "h2",
      "text": "1月11日まで「年明け麺フェア」。うどんは長寿を願う縁起物"
    },
    {
      "type": "p",
      "text": "2027年1月1日（金）から1月11日（月・祝）までは、お食事処「あおい亭」で「年明け麺フェア」を開催します。うどんは太く長いことから、古くより長寿を願う縁起物として親しまれてきました。メニューは、白いうどんに紅色の梅干しを添えた「年明けうどん」が620円、そこに海老天を添えた「年明け海老天うどん」が920円（いずれも税込・単品）。元日に行けない人も、11日までの期間中なら新春メニューを味わえます。あわせて、市場直送で一度も冷凍していない「生まぐろ」を使った人気メニュー「特選海鮮丼」も、正月の贅沢な食事として案内されています。"
    },
    {
      "type": "h2",
      "text": "湯の城のサウナは体感100℃超えのタワーサウナと「おも湯」"
    },
    {
      "type": "p",
      "text": "湯の城は、「水の都・大垣」の豊かな地下水と、全国でも珍しい2つの泉質を持つ天然温泉が強みの施設です。サウナ環境は、体感温度100℃超えを体験できる本格タワーサウナ、大垣ならではの柔らかな水質の水風呂に加え、水風呂が苦手な人向けの30℃前後の「おも湯」まで揃い、初心者からヘビーユーザーまで対応します。畳の休憩エリアや、職人が握る寿司・十割そばなどの食事処も備えます。新春企画は「帰省した家族や地元の友人が顔を合わせ、一年の始まりを笑顔で迎えられる地域のコミュニティ拠点」を目指したもので、初湯とサウナ初めを兼ねて家族で訪れる使い方に向きます。元日は混雑が予想されるため、営業時間と配布状況は公式サイトで確認してから出かけてください。"
    }
  ],
  "action": "豚汁（先着150名）を狙うなら元日の早い時間に入泉し、まず1階特設会場の配布状況を確認する。タオル（先着1,500名）は午前中であれば受け取れる可能性が高い。元日に行けない場合は1月11日までの年明け麺フェアに合わせて計画する",
  "caution": "干支タオルと豚汁はいずれも大人の入泉者が対象で、なくなり次第終了します。元日は混雑が予想されます。営業時間や企画の詳細は変更される場合があるため、訪問前に施設の公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "株式会社真城ホールディングス プレスリリース「元日先着1,500名に『干支タオル』、先着150名に『特製豚汁』を無料進呈！大垣天然温泉 湯の城、2027年新春企画を開催」（2026年12月23日、PR TIMES配信）",
      "url": "https://prtimes.com/main/html/rd/p/000000045.000155880.html"
    },
    {
      "label": "大垣天然温泉 湯の城 公式サイト（施設概要・アクセス）",
      "url": "https://www.p-castle.co.jp/yunoshiroogaki/"
    }
  ],
  "sourcesCheckedAt": "2026-12-26",
  "heroAlt": "岐阜県大垣市の大垣天然温泉 湯の城が2027年1月1日に先着1,500名への干支タオル進呈など新春企画を開催することを伝えるタイトルカード"
},
{
  "slug": "nengajo-buro-2027",
  "searchTitle": "年賀状風呂（玉川温泉ほか全国27施設）｜2027年1月1日〜11日、ヒノキの入浴木を湯船に",
  "status": "published",
  "category": "event",
  "title": "湯船に浮かぶのはヒノキの年賀状！ 全国27施設の「年賀状風呂」は2027年1月1日〜11日、玉川温泉発の手書きの挨拶が1都1道10県に広がる",
  "lead": "株式会社温泉道場が運営する埼玉県比企郡ときがわ町の「昭和レトロな温泉銭湯 玉川温泉」が、2027年1月1日（金）から1月11日（月）まで「年賀状風呂」を開催します。同社が2026年12月25日に発表した内容では、従業員が感謝や新年の挨拶を書いた年賀状サイズのヒノキの入浴木を湯船に浮かべる恒例企画に、今年は全国27施設（1都1道10県）が賛同して参加します。入浴木には、ときがわ町のヒノキ間伐材が使われます。",
  "publishedAt": "2026-12-26",
  "updatedAt": "2026-12-26",
  "prefecture": "埼玉県",
  "facilityIds": [
    "si-saitama-1470",
    "si-saitama-1346"
  ],
  "points": [
    "開催期間は2027年1月1日（金）〜1月11日（月）。玉川温泉の男女浴室で実施し、料金は無料（別途入館料が必要）",
    "参加は全国27施設（1都1道10県）。北海道のおふろcafé 星遊館から滋賀県の大津温泉 おふろcafé びわこ座まで",
    "入浴木は年賀状サイズのヒノキで、埼玉県の「木の町」として知られるときがわ町のヒノキ間伐材を使用",
    "玉川温泉は地下1,700mから湧出するアルカリ性単純温泉（pH10）が特徴の天然温泉",
    "埼玉県内の参加施設は蔵の湯 東松山店・鶴ヶ島店、utatane、ハレニワ、白寿の湯、武甲温泉、O Park OGOSE、玉川温泉、かりんの湯（千葉県）など温泉道場系列を中心に広がる"
  ],
  "body": [
    {
      "type": "p",
      "text": "年賀状を送る機会が少なくなった時代に、湯船から手書きの挨拶を届ける企画があります。埼玉県比企郡ときがわ町の「昭和レトロな温泉銭湯 玉川温泉」は、2027年1月1日（金）から1月11日（月）まで「年賀状風呂」を開催します。株式会社温泉道場が2026年12月25日に発表した内容では、この恒例企画に賛同する施設が今年は全国27施設に広がりました。ヒノキの香りとスタッフの手書きメッセージが浮かぶ湯船という、他のイベント風呂にはない形を整理します。"
    },
    {
      "type": "h2",
      "text": "「年賀状風呂」とは。ヒノキの入浴木にスタッフの手書きの挨拶"
    },
    {
      "type": "p",
      "text": "年賀状風呂は、店舗で働く従業員がお客さまへの日頃の感謝や新年の挨拶を書いた、年賀状サイズのヒノキの入浴木をお風呂に浮かべるお正月恒例のイベントです。入浴木には、埼玉県の「木の町」として知られる、ときがわ町のヒノキ間伐材を使用します。ヒノキの年賀状には、スタッフそれぞれの個性あふれるイラストや、お客さまへのメッセージが書かれています。玉川温泉は「おふろから文化を発信する」という企業理念のもと、日本のお正月文化や、手書きで気持ちを伝えることの良さを次の世代にもつないでいきたいと考えており、年賀状を送る機会が少なくなっている昨今だからこそ続ける取り組みだとしています。"
    },
    {
      "type": "h2",
      "text": "参加は全国27施設、1都1道10県。福井県は7施設が参加"
    },
    {
      "type": "p",
      "text": "今年の参加施設は合計27施設で、1都1道10県に広がります。北海道はおふろcafé 星遊館（芦別市）と里の森 天然温泉森のゆ（北広島市）、福島県はひばり温泉ホテル、茨城県はおふろcafé りんねの湯、栃木県はお丸山ホテル、群馬県は尾瀬岩鞍リゾートホテル。埼玉県は蔵の湯の東松山店・鶴ヶ島店、おふろcafé utatane、おふろcafé ハレニワ、おふろcafé 白寿の湯、秩父湯元 武甲温泉、O Park OGOSE、そして玉川温泉の8施設が参加します。千葉県はおふろcaféかりんの湯とさわやかプラザ軽井沢、東京都は巣鴨湯、富山県はSauna Talo Toyamaです。福井県はONSEN&SAUNARESORTかいほつの湯、越のゆ鯖江店、御食国若狭おばま 濱の湯、大野市健康保養施設 あっ宝んど、余熱館ささおか、セントピアあわら、霞の郷温泉と、県内7施設がまとまって参加するのが目を引きます。愛知県は極楽湯 豊橋店、滋賀県は大津温泉 おふろcafé びわこ座です。帰省先や旅行先の施設が含まれていないか、公式発表の全リストで確認する楽しみもあります。"
    },
    {
      "type": "factbox",
      "title": "「年賀状風呂」の概要（温泉道場公式発表）",
      "rows": [
        {
          "label": "開催期間",
          "value": "2027年1月1日（金）〜1月11日（月）"
        },
        {
          "label": "開催場所",
          "value": "昭和レトロな温泉銭湯 玉川温泉 男女浴室ほか、全国27施設（1都1道10県）"
        },
        {
          "label": "料金",
          "value": "無料（別途入館料が必要）"
        },
        {
          "label": "入浴木の素材",
          "value": "年賀状サイズのヒノキ。埼玉県ときがわ町のヒノキ間伐材を使用し、スタッフの手書きメッセージとイラスト入り"
        },
        {
          "label": "玉川温泉の温泉",
          "value": "地下1,700mから湧出するアルカリ性単純温泉（pH10）"
        }
      ]
    },
    {
      "type": "h2",
      "text": "主催の玉川温泉はpH10のアルカリ性単純温泉と昭和レトロな空間"
    },
    {
      "type": "p",
      "text": "玉川温泉は、地下1,700mから湧出するアルカリ性単純温泉（pH10）を誇り、つるつるとした肌ざわりが特長の本格的な天然温泉です。ときがわ町ののどかな里山の中で、昭和の時代にタイムスリップしたような雰囲気を楽しめます。年賀状風呂の開催場所は男女浴室で、入浴しながらヒノキの年賀状を眺める形になります。木の香りと手書きの文字という、デジタルな挨拶では得られない質感がこの企画の核です。スタッフにとっても、日頃の感謝を改めて言葉にする大切な時間になっていると発表されています。"
    },
    {
      "type": "h2",
      "text": "行く前に参加施設と開催の有無を公式情報で確認する"
    },
    {
      "type": "p",
      "text": "注意点として、発表で案内されているのは玉川温泉での開催期間と参加施設の名前までで、各参加施設の開催日程や浴室の割り当ては施設ごとに異なる可能性があります。おふろcafé utataneやハレニワの湯など、埼玉県内の参加施設へ行く場合も、訪問前に各施設の公式サイトや公式SNSで年賀状風呂の実施日を確認してください。入浴木は湯船に浮かぶ展示物です。持ち帰りや移動ができるかどうかも施設の案内に従い、写真撮影は浴室では行わないという公衆浴場の基本ルールを守りましょう。初湯にヒノキの香りと手書きの挨拶を添える、静かなお正月企画です。"
    }
  ],
  "action": "埼玉県内なら玉川温泉のほか utatane（さいたま市）やハレニワの湯（熊谷市）も参加施設。帰省・旅行の予定に合わせて、行き先の都道府県の参加施設を公式発表のリストで探し、実施日を各施設の公式案内で確認してから出かける",
  "caution": "年賀状風呂の参加には別途入館料が必要です。各参加施設の開催日程は施設ごとに異なる場合があります。浴室内での写真撮影はできません。詳細は訪問前に各施設の公式情報を確認してください。",
  "sources": [
    {
      "label": "株式会社温泉道場（ONDOホールディングス）プレスリリース「全国27店の温浴施設が参加するお正月イベント。お客さまに新年の挨拶を伝える『年賀状風呂』を実施します」（2026年12月25日）",
      "url": "https://ondoholdings.com/news/33527"
    }
  ],
  "statusNote": "出典は運営会社・株式会社温泉道場の公式プレスリリースの単独出典です（単独出典を明記）。",
  "sourcesCheckedAt": "2026-12-26",
  "heroAlt": "全国27施設で2027年1月1日から1月11日までヒノキの入浴木を浮かべる年賀状風呂が開催されることを伝えるタイトルカード"
},
{
  "slug": "spa-eas-sauna-stretch-2026",
  "searchTitle": "SPA EAS（横浜）のととのいサウナストレッチ｜2026年12月16日開始、毎日11時と19時、各回12名",
  "status": "published",
  "category": "event",
  "title": "サウナの中で体を動かす新習慣！ 横浜天然温泉SPA EASの「ととのいサウナストレッチ」は12月16日から毎日2回、男女共用イマーシアで約10分のストレッチとアロマ蒸気浴",
  "lead": "神奈川県横浜市の「横浜天然温泉 SPA EAS」が、男女共用サウナ「SAUNA IMMERSIA」でサウナとストレッチを組み合わせた新プログラム「ととのいサウナストレッチ」を2026年12月16日（水）から始めました。運営する株式会社ミツウロコが12月25日に発表した内容では、開催は毎日11時と19時の2回、1回約10分で、各回12名。スタッフの動きに合わせて体を動かした後、アロマ蒸気浴で過ごします。",
  "publishedAt": "2026-12-27",
  "updatedAt": "2026-12-27",
  "prefecture": "神奈川県",
  "facilityIds": [
    "si-kanagawa-2212"
  ],
  "points": [
    "新プログラム「ととのいサウナストレッチ」は2026年12月16日（水）開始。開催は毎日11時と19時の2回",
    "会場は男女共用サウナ「SAUNA IMMERSIA」。館内着を着用して入るタイプで、友人や家族と一緒に参加できる",
    "内容は1回約10分。スタッフの動きに合わせて行うやさしいストレッチの後に、アロマ蒸気浴で過ごす構成。各回12名",
    "11時の回は朝の活動の始まりに、19時の回は一日の終わりのリフレッシュにと、時間帯ごとに狙いが案内されている",
    "所在地は横浜市西区北幸2-2-1 ハマボールビルディング5階・6階（フロント6階）。横浜駅西口から徒歩5分"
  ],
  "body": [
    {
      "type": "p",
      "text": "サウナ室の中で、座って熱を受けるだけでなく体を動かすプログラムが横浜に登場しました。「横浜天然温泉 SPA EAS」は、男女共用サウナ「SAUNA IMMERSIA（サウナ イマーシア）」で、サウナとストレッチを組み合わせた新プログラム「ととのいサウナストレッチ」を2026年12月16日（水）から開始しました。運営する株式会社ミツウロコが12月25日に発表した内容をもとに、プログラムの中身と参加の仕方を整理します。"
    },
    {
      "type": "h2",
      "text": "プログラムは約10分。ストレッチの後にアロマ蒸気浴"
    },
    {
      "type": "p",
      "text": "ととのいサウナストレッチは、サウナ イマーシアの中で行う約10分のプログラムです。参加者はスタッフの動きに合わせて一緒に体を動かします。内容はリラックスを主眼にしたやさしいストレッチで、無理なく体を動かした後は、アロマ蒸気浴でゆったりと時間を過ごす構成です。各回の定員は12名と発表されています。温まった体で関節や筋肉をゆっくり伸ばす時間と、香りの蒸気に包まれる時間を、1つのプログラムの中で続けて味わえるのが特徴です。激しい運動ではなく「身体をいたわる時間」として設計されているため、サウナに通い始めたばかりの人でも参加のイメージを持ちやすい内容です。"
    },
    {
      "type": "h2",
      "text": "開催は毎日11時と19時。朝と夜で狙いが違う"
    },
    {
      "type": "p",
      "text": "開催は毎日の2回で、11時の回と19時の回があります。施設の案内では、11時の回は朝のサウナとストレッチで健やかな一日のスタートを応援する位置づけ、19時の回は一日の終わりに体をやさしく動かしてリフレッシュする時間とされています。プログラムの前後には横浜天然温泉で温まったり、ラウンジで過ごしたりと、館内の時間を組み合わせられます。仕事帰りに19時の回へ参加してから湯船で温まる流れも、休日の午前中に11時の回から始める流れも組めるため、日常の中に置きやすい新習慣として提案されています。参加方法や当日の受付の詳細は、施設の公式案内で確認してください。"
    },
    {
      "type": "h2",
      "text": "会場のイマーシアは映像と熱気が融合する男女共用サウナ"
    },
    {
      "type": "p",
      "text": "会場のサウナ イマーシアは、「Immersion（没入）」をコンセプトにした男女共用サウナです。視界いっぱいに広がる大型ワイドスクリーンの映像とサウナの熱気が融合し、その世界に入り込んだような体験ができる空間と案内されています。館内着を着用して利用するタイプのため、ひとりでも、友人や家族と一緒でも参加できます。ととのいサウナストレッチも同じイマーシアで開催されるため、身近な人と一緒に気軽に参加できる点が、このプログラムの間口の広さになっています。SPA EAS自体は「Wellness Quest」をコンセプトに、天然温泉と多彩なサウナに加え、コワーキングスペースやライブラリーも備える施設です。"
    },
    {
      "type": "table",
      "caption": "「ととのいサウナストレッチ」の概要（ミツウロコ公式発表）",
      "head": [
        "項目",
        "内容"
      ],
      "rows": [
        [
          "開始日",
          "2026年12月16日（水）"
        ],
        [
          "開催時刻",
          "毎日11時・19時の2回"
        ],
        [
          "所要時間・定員",
          "1回約10分、各回12名"
        ],
        [
          "会場",
          "男女共用サウナ「SAUNA IMMERSIA」（館内着着用）"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "横浜駅西口から徒歩5分。フロントは6階"
    },
    {
      "type": "p",
      "text": "横浜天然温泉 SPA EASの所在地は、横浜市西区北幸2-2-1のハマボールビルディング5階・6階で、フロントは6階にあります。横浜駅西口から徒歩5分という立地のため、朝の回も夜の回も通いやすい場所です。プログラムに参加する日は、開始時刻に合わせてイマーシアへ入れるよう、受付と着替えの時間を逆算して計画すると慌てません。体を動かすプログラムである以上、体調がすぐれない日は参加を見送り、湯船と休憩だけの日に切り替える判断も大切です。開催状況は変更される場合があるため、訪問前に公式サイトで最新の案内を確認してください。"
    },
    {
      "type": "factbox",
      "title": "横浜天然温泉 SPA EASの概要（運営会社公式発表）",
      "rows": [
        {
          "label": "所在地",
          "value": "神奈川県横浜市西区北幸2-2-1 ハマボールビルディング5階・6階（フロント6階）"
        },
        {
          "label": "アクセス",
          "value": "横浜駅西口から徒歩5分"
        },
        {
          "label": "新プログラム",
          "value": "ととのいサウナストレッチ（2026年12月16日開始、毎日11時・19時）"
        },
        {
          "label": "会場サウナ",
          "value": "SAUNA IMMERSIA（男女共用・館内着着用・大型ワイドスクリーン）"
        }
      ]
    }
  ],
  "action": "横浜駅近くで予定がある日は、11時と19時のどちらかの回に合わせて入館時間を組むのがおすすめです。館内着で参加する男女共用サウナのため、友人や家族と一緒の日にも組み込みやすく、プログラムの前後に温泉とラウンジの時間を足すと滞在が組み立てやすくなる",
  "caution": "プログラムの開催時刻や定員、参加方法は変更される場合があります。体調がすぐれない日は無理に参加せず、訪問前に施設の公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "株式会社ミツウロコ プレスリリース「サウナ時間を、身体をいたわる時間へ。横浜天然温泉 SPA EAS、サウナ×ストレッチの新プログラム『ととのいサウナストレッチ』を12月16日（水）より開始。」（2026年12月25日、PR TIMES配信）",
      "url": "https://news.infoseek.co.jp/article/prtimes_000000406_000070816/"
    },
    {
      "label": "横浜天然温泉 SPA EAS 公式サイト（施設案内）",
      "url": "https://spa-eas.com/"
    }
  ],
  "sourcesCheckedAt": "2026-12-27",
  "heroAlt": "横浜天然温泉SPA EASで2026年12月16日から男女共用サウナでストレッチプログラムが始まったことを伝えるタイトルカード"
},
{
  "slug": "kyoryu-oyado-renewal-2026",
  "searchTitle": "恐竜のお宿＆SPA（勝山）のリニューアル｜2026年12月26日、大広間に半個室4区画とツイン2室",
  "status": "published",
  "category": "renewal",
  "title": "大広間が「恐竜の隠れ家」に変身！ 勝山「日帰り天然温泉 恐竜のお宿＆SPA」が12月26日にリニューアル、半個室4区画とツインルーム2室で泊まれる温泉になった",
  "lead": "福井県勝山市の「日帰り天然温泉 恐竜のお宿＆SPA」が、2026年12月26日（土）に大広間をリニューアルオープンしました。運営するサンフロンティアホテルマネジメントの発表では、大広間は恐竜の名前を付けた半個室タイプの宿泊スペース「恐竜の隠れ家」4区画（1区画最大4名）になり、新たにツインルーム2室も増設。同日から公式サイトで予約受付が始まっています。",
  "publishedAt": "2026-12-27",
  "updatedAt": "2026-12-27",
  "prefecture": "福井県",
  "facilityIds": [
    "si-fukui-1388"
  ],
  "points": [
    "リニューアルオープンは2026年12月26日（土）。大広間が「恐竜の隠れ家（ドミトリー・半個室タイプ）」になった",
    "隠れ家は畳敷きの4区画で、名前はティラノサウルス／トリケラトプス／ステゴサウルス／プテラノドン。各区画はパーティション仕切りで1区画最大4名、区画単位で販売",
    "ツインルームも2室増設。面積は14.9平方メートル、定員2名でベッド2台を配置",
    "予約受付はリニューアルと同日の12月26日から公式サイトで開始。寝具は布団が基本で、折りたたみ式ベッドの貸し出しもあり、いずれもセルフでセットする方式",
    "立地は福井県立恐竜博物館から車で約5分、スキージャム勝山から車で約15分。施設には天然温泉大浴場、水風呂、サウナ、外気浴コーナーがある"
  ],
  "body": [
    {
      "type": "p",
      "text": "恐竜のまち・福井県勝山市の温泉施設が、泊まり方を大きく広げました。「日帰り天然温泉 恐竜のお宿＆SPA」は2026年12月26日（土）、大広間を「恐竜の隠れ家（ドミトリー・半個室タイプ）」としてリニューアルオープンし、あわせてツインルーム2室を増設しました。運営するサンフロンティアホテルマネジメント株式会社の発表をもとに、新しい宿泊スペースの中身を整理します。予約受付は同日から公式サイトで始まっています。"
    },
    {
      "type": "h2",
      "text": "「恐竜の隠れ家」は畳の半個室4区画。1区画に最大4名まで"
    },
    {
      "type": "p",
      "text": "恐竜の隠れ家は、これまでの大広間を4つの半個室タイプの宿泊スペースに区切ったものです。各区画には畳が敷かれ、ティラノサウルス、トリケラトプス、ステゴサウルス、プテラノドンという、子どもにも人気の恐竜や翼竜の名前が付けられました。区画同士はパーティションで仕切られ、1区画最大4名まで、販売は区画単位のため家族や友人同士で気兼ねなく使えます。区画内には丸テーブル、ごみ箱、電気ケトル、マグカップ、金庫、洋服掛けが備えられます。壁面の恐竜や、カラフルな恐竜の足跡をたどって自分たちの隠れ家へ向かう演出もあり、泊まること自体を旅の思い出にする狙いです。注意点として、完全な個室ではなく半個室タイプであること、寝具は利用者が自分でセットするセルフスタイルであることが明記されています。"
    },
    {
      "type": "h2",
      "text": "ツインルーム2室も増設。14.9平方メートルにベッド2台"
    },
    {
      "type": "p",
      "text": "個室で泊まりたい人向けには、ツインルームが2室増設されました。木のぬくもりを感じるシンプルな客室で、面積は14.9平方メートル、定員は2名、ベッド2台とテーブル、椅子を配置し、冷蔵庫や電気ケトル、マグカップを備えます。宿泊エリアには洗面スペース、シャワールーム、共用トイレのほか、コインランドリーや自動販売機、電子レンジを備えたミニキッチンも用意されています。半個室の隠れ家と個室のツインという2つの選択肢がそろい、人数や旅のスタイルに合わせて泊まり方を選べるようになりました。寝具は布団が基本で、希望者には折りたたみ式ベッドの貸し出しもありますが、布団もベッドも利用者自身でセットする方式です。"
    },
    {
      "type": "h2",
      "text": "恐竜博物館まで車で約5分。温泉とサウナで温まる拠点に"
    },
    {
      "type": "p",
      "text": "施設は福井県勝山市村岡町浄土寺30-11にあり、福井県立恐竜博物館まで車で約5分、スキーやスノーボードを楽しめるスキージャム勝山まで車で約15分という立地です。施設内容には天然温泉大浴場、水風呂、サウナ、外気浴コーナーが含まれ、カフェや売店コーナー、大型駐車場（無料）も備えます。恐竜博物館で遊んだ日も、雪山で体を動かした日も、天然温泉とサウナで温まってから畳の隠れ家でくつろぐ、という滞在の組み立てができるようになりました。運営会社は当時、全国42ホテル・総客室数4,750室（2026年12月25日現在）を展開するグループの一員です。冬の勝山は冷え込みが厳しい季節だけに、移動の短さと温泉の近さは実務的な強みです。"
    },
    {
      "type": "table",
      "caption": "「恐竜の隠れ家」とツインルームの設備概要（運営会社公式発表）",
      "head": [
        "項目",
        "恐竜の隠れ家",
        "ツインルーム"
      ],
      "rows": [
        [
          "室数・区画数",
          "4区画",
          "2室"
        ],
        [
          "定員",
          "1区画最大4名",
          "2名"
        ],
        [
          "広さ・仕切り",
          "畳敷き、パーティション仕切りの半個室",
          "14.9平方メートル"
        ],
        [
          "寝具",
          "布団（折りたたみ式ベッドの貸し出しあり、セルフでセット）",
          "ベッド2台"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "予約は12月26日から公式サイトで受付開始"
    },
    {
      "type": "p",
      "text": "予約受付はリニューアルオープンと同日の2026年12月26日から、公式サイトで開始されました。隠れ家は区画単位の販売で完全個室ではない点、寝具のセットがセルフ方式である点は、予約前に家族や同行者と共有しておくと現地で迷いません。小さな子ども連れの家族旅行にも、友人同士のスキー・スノーボード旅行にも使える設計と案内されています。日帰り温泉としての利用に加えて「泊まれる温泉」としての選択肢が増えたことで、勝山観光の拠点としての幅が広がりました。料金や空き状況は公式サイトの予約ページで確認してください。"
    },
    {
      "type": "factbox",
      "title": "「日帰り天然温泉 恐竜のお宿＆SPA」リニューアルの概要（運営会社公式発表）",
      "rows": [
        {
          "label": "リニューアルオープン",
          "value": "2026年12月26日（土）"
        },
        {
          "label": "所在地",
          "value": "福井県勝山市村岡町浄土寺30-11"
        },
        {
          "label": "新しい宿泊",
          "value": "恐竜の隠れ家4区画（1区画最大4名）／ツインルーム2室（定員2名）"
        },
        {
          "label": "温泉設備",
          "value": "天然温泉大浴場、水風呂、サウナ、外気浴コーナー"
        },
        {
          "label": "アクセス目安",
          "value": "福井県立恐竜博物館から車で約5分、スキージャム勝山から車で約15分"
        }
      ]
    }
  ],
  "action": "勝山へ家族旅行やスキー旅行を計画するなら、恐竜博物館から車で約5分という近さを生かし、温泉とサウナで温まってから泊まれる日程を組むのがおすすめです。半個室の隠れ家か個室のツインかは、人数とプライバシーの希望で選び、予約は公式サイトで",
  "caution": "「恐竜の隠れ家」は完全個室ではなくパーティション仕切りの半個室で、寝具のセットはセルフ方式です。料金や空き状況、宿泊条件は変更される場合があるため、予約前に公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "サンフロンティアホテルマネジメント株式会社 プレスリリース「恐竜のまち・福井県勝山市『日帰り天然温泉 恐竜のお宿＆SPA』大広間をリニューアル、ツインルームも2室増設（12月26日）」（PR TIMES配信）",
      "url": "https://resemom.jp/release/prtimes/20261225/244515.html"
    },
    {
      "label": "日帰り天然温泉 恐竜のお宿＆SPA 公式サイト（施設案内・予約）",
      "url": "https://kyoryu-oyado.jp/"
    }
  ],
  "sourcesCheckedAt": "2026-12-27",
  "heroAlt": "福井県勝山市の日帰り天然温泉恐竜のお宿アンドスパが2026年12月26日に大広間を恐竜の隠れ家としてリニューアルしツインルーム2室を増設したことを伝えるタイトルカード"
},
{
  "slug": "tokyo-sento-newyear-hours-2027",
  "searchTitle": "東京の銭湯の年末年始営業｜港区は2027年1月1日休み・2日朝湯、江戸川区は元日全休",
  "status": "published",
  "category": "event",
  "title": "東京の銭湯の初湯は「何日に開くか」が全て違う！ 港区は全館が元日休みで1月2日に朝湯、江戸川区は大みそか21軒営業・元日全休・2日は22軒が朝湯中心の特別営業",
  "lead": "東京都内の銭湯の年末年始営業は、区ごと、銭湯ごとに大きく異なります。東京都浴場組合の港支部が公表した港区の予定では、区内4軒すべてが2027年1月1日（金・元日）を休みとし、1月2日（土）に朝湯を行います。江戸川支部の発表では、12月31日は区内21軒が営業し、元日は全銭湯が休み、1月2日は22軒が朝湯を中心とした特別営業を行います。組合の公式発表をもとに、初湯の計画の立て方を整理します。",
  "publishedAt": "2026-12-27",
  "updatedAt": "2026-12-27",
  "prefecture": "東京都",
  "facilityIds": [
    "si-1888",
    "manual-tokyo-azabukokubisuionsentakenoyu",
    "si-1739"
  ],
  "points": [
    "港区の銭湯4軒はすべて2027年1月1日（元日）が休業。初湯は1月2日（土）の朝湯で、南青山 清水湯は8時〜13時、ふれあいの湯は9時〜13時、麻布黒美水温泉 竹の湯は8時〜13時、三越湯は9時〜12時",
    "江戸川区は12月31日に21軒が営業し、元日は全銭湯が休み、1月2日は22軒が朝湯を中心に特別営業。庄楽の湯と武蔵湯は6時から、イーストランドは6時30分から営業する",
    "大みそかの遅い時間まで開く例として、江戸川区の鶴の湯は翌1時まで、仁岸湯・みどり湯・武蔵湯・吉野湯は24時まで営業する予定",
    "港区の南青山 清水湯は1月18日（月）〜22日（金）に工事に伴う冬季休業も予定されている。通常営業の再開日も銭湯ごとに異なる",
    "年末年始の予定は各銭湯へのアンケート調査をもとに作られており、変更になる場合がある。都内の銭湯の入浴料金は大人600円（2026年8月1日から）"
  ],
  "body": [
    {
      "type": "p",
      "text": "新年の初湯を近所の銭湯で、と考えたとき、最初に確かめるべきは「その銭湯が何日に開くか」です。東京都内の銭湯の年末年始営業は統一されておらず、元日に開く銭湯もあれば、元日を休んで1月2日の朝湯から始める地域もあります。東京都浴場組合の港支部と江戸川支部が公表した公式の営業予定をもとに、2つの区の対照的な姿と、計画の立て方を整理します。"
    },
    {
      "type": "h2",
      "text": "港区は4軒すべて元日休み。初湯は1月2日の朝湯に集まる"
    },
    {
      "type": "p",
      "text": "東京都浴場組合 港支部（港区浴場組合）の公式発表によると、港区の公衆浴場4軒は、そろって2027年1月1日（金・元日）を休業とし、1月2日（土）に朝湯を行います。南青山 清水湯は大みそかが12時から24時まで（最終入場23時30分）、1月2日は8時から13時までの朝湯（最終入場12時30分）で、1月3日は休み、通常営業は1月4日の12時から再開します。港区立公衆浴場 ふれあいの湯は1月2日が9時から13時、麻布黒美水温泉 竹の湯は1月2日が8時から13時ですが、竹の湯の通常営業再開は1月9日と遅めです。アクアガーデン 三越湯は12月30日と31日も休みで、1月2日は9時から12時の朝湯です。港区で元日に銭湯へ行く計画は成り立たないため、初湯は2日の朝に寄せるのが正解です。"
    },
    {
      "type": "h2",
      "text": "江戸川区は大みそか21軒、2日は22軒。始まる時刻は6時から10時まで幅がある"
    },
    {
      "type": "p",
      "text": "江戸川区では、江戸川区浴場組合が12月17日に年末年始の営業予定を発表しました。大みそかは通常営業を含めて区内21軒が営業し、元日は全銭湯が休み、1月2日は22軒が朝湯を中心とした特別営業を行います。大みそかの遅い時間では、鶴の湯が翌1時まで、仁岸湯、みどり湯、武蔵湯、吉野湯が24時まで営業する予定です。1月2日の開始時刻は銭湯ごとに幅があり、庄楽の湯と武蔵湯は6時から、イーストランドは6時30分から、辰己湯、第二寿湯、仁岸湯などは7時から、吉野湯は10時からと、同じ区の中でも4時間の開きがあります。年始の通常営業の再開日も銭湯ごとに異なるため、「2日に開いているか」だけでなく「何時からか」までを公式の予定表で確かめる必要があります。"
    },
    {
      "type": "table",
      "caption": "港区の銭湯4軒の年末年始営業（東京都浴場組合 港支部 公式発表）",
      "head": [
        "銭湯",
        "12月31日",
        "1月1日",
        "1月2日（朝湯）"
      ],
      "rows": [
        [
          "南青山 清水湯",
          "12時〜24時",
          "休業",
          "8時〜13時"
        ],
        [
          "ふれあいの湯",
          "15時〜23時",
          "休業",
          "9時〜13時"
        ],
        [
          "麻布黒美水温泉 竹の湯",
          "15時30分〜23時30分",
          "休業",
          "8時〜13時"
        ],
        [
          "アクアガーデン 三越湯",
          "休業",
          "休業",
          "9時〜12時"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "予定はアンケート調査がもと。変更の可能性を前提に最終確認を"
    },
    {
      "type": "p",
      "text": "これらの年末年始予定は、各銭湯へのアンケート調査をもとに作成されたもので、両支部とも変更になる場合があるとしています。調査時点で未定の項目は空欄のまま公表されることもあり、表に載っていない情報は「決まっていない」ことと同義ではありません。また、港区の南青山 清水湯のように、1月18日から22日まで工事に伴う冬季休業を予定している銭湯もあります。年末年始を過ぎた後の通常営業のリズムも、銭湯ごとに違うということです。都内の銭湯の入浴料金は、2026年8月1日から大人が600円に統一されています。初湯の計画は、行きたい銭湯の名前で公式の予定表を引き、営業日と開始時刻と最終入場時刻の3点をそろえて確認するところから始めてください。"
    },
    {
      "type": "h2",
      "text": "初湯の朝湯は短時間営業。最終入場は終了の30分前が目安"
    },
    {
      "type": "p",
      "text": "朝湯は通常営業より短い時間枠で、港区の例では最終入場が終了時刻の30分前に置かれています。清水湯なら13時終了で最終入場は12時30分、三越湯なら12時終了で最終入場は11時30分です。朝湯の時間帯は地元の常連も集まるため、終了間際の駆け込みは避け、余裕を持って入れる時刻に着く計画が向きます。サ印帳のカタログでは、南青山 清水湯、麻布黒美水温泉 竹の湯、イーストランドなどを都内の銭湯として収録しています。帰省や旅行で東京にいる人も、地元の人も、まずは自分の行きたい銭湯が「元日組」か「2日組」かを知ることが、2027年の初湯を外さないための第一歩です。"
    },
    {
      "type": "factbox",
      "title": "東京の銭湯の年末年始（組合の公式発表から）",
      "rows": [
        {
          "label": "港区",
          "value": "4軒すべて元日休業、1月2日に朝湯（8時〜13時など）"
        },
        {
          "label": "江戸川区",
          "value": "12月31日は21軒営業、元日は全休、1月2日は22軒が特別営業"
        },
        {
          "label": "入浴料金",
          "value": "都内の銭湯は大人600円（2026年8月1日から）"
        },
        {
          "label": "注意点",
          "value": "予定はアンケート調査がもとで、変更になる場合がある"
        }
      ]
    }
  ],
  "action": "初湯の計画は、行きたい銭湯の名前で区の浴場組合の公式予定表を引き、営業日・開始時刻・最終入場時刻の3点をそろえて確認することから始める。元日に開かない地域も多いため、2日の朝湯を軸に予定を組むと外しにくい",
  "caution": "年末年始の営業予定は変更になる場合があります。表にない銭湯や項目は未定のまま公表されていることがあるため、訪問前に各銭湯や区の浴場組合の公式情報で最新情報を確認してください。",
  "sources": [
    {
      "label": "東京都浴場組合 港支部（港区浴場組合）公式サイト「港区銭湯 年末年始の営業のお知らせ（2026-2027）」",
      "url": "https://minatobranch.com/news/1494"
    },
    {
      "label": "東京都公衆浴場業生活衛生同業組合 江戸川支部 公式サイト「年末年始営業（2026-2027）」（2026年12月17日）",
      "url": "https://oyunofuji1010.com/2026/12/?post_type=news"
    }
  ],
  "sourcesCheckedAt": "2026-12-27",
  "heroAlt": "東京の銭湯の2027年年始の初湯は区ごとに営業日が異なり港区は1月2日に朝湯を行うことを伝えるタイトルカード"
},
{
  "slug": "yokohama-spa-newyear-hours-2027",
  "searchTitle": "横浜の温浴施設の年末年始営業2026-27｜スカイスパと万葉倶楽部は元日も営業",
  "status": "published",
  "category": "event",
  "title": "元日の朝9時で営業終了、次は1月5日!? 横浜サウナ6施設の年末年始、元日も休まず入れるのは5軒",
  "lead": "横浜の温浴施設6軒のうち、元日に休まず開くのは5軒です。新横浜のBlueOceanだけは2027年1月1日朝9時で営業を終え、1月5日朝9時まで休業します。営業日・時間・料金期間・優待券の扱いを、各施設の公式告知から表にしました。",
  "publishedAt": "2026-12-28",
  "updatedAt": "2026-12-28",
  "prefecture": "神奈川県",
  "facilityIds": [
    "st-kanagawa-4",
    "si-kanagawa-2236",
    "si-2145",
    "si-4383",
    "si-kanagawa-2187"
  ],
  "points": [
    "横浜の6施設のうち、元日に休まず営業するのは5軒。新横浜のBlueOceanは2027年1月1日朝9時で営業を終え、1月5日（火）朝9時まで休業する",
    "スカイスパYOKOHAMAは年中無休の24時間営業。12月25日〜1月4日は年末年始の特別料金で、浴室（サウナ含む）は毎朝8:30〜10:30が清掃のため使えない",
    "スパ・リブール ヨコハマは12月29日〜1月3日が土日祝日料金。営業は10時〜翌8時で、レストランのフードLOは12月29日〜31日が24時、1月1日が22時、1月2日・3日が23時",
    "万葉倶楽部は12月30日〜1月3日、招待券・各種優待券・大得プラン・朝食付き電子チケット等が使えない。竜泉寺の湯も12月26日〜1月4日は各種招待券が使えない",
    "大みそかのBlueOceanは23時30分から年越しそばを無料配布（利用客対象、なくなり次第終了）"
  ],
  "body": [
    {
      "type": "p",
      "text": "横浜で年末年始にサウナと温泉を使うなら、まず確かめたいのは「元日に開いているか」と「優待券が使えるか」の2点です。スカイスパYOKOHAMA、横浜みなとみらい 万葉倶楽部、スパ・リブール ヨコハマ、すすき野 湯けむりの里、横濱スパヒルズ 竜泉寺の湯の5軒は、年末年始も休まず営業すると公式サイトで案内しています。一方、新横浜のBlueOceanは1月1日朝9時から1月5日朝9時まで休業します。2026年12月28日に各施設の公式サイトの告知を開いて確かめた内容を、大晦日・元日・1月2日・3日の営業と、料金・優待券の注意に分けて整理します。"
    },
    {
      "type": "h2",
      "text": "元日に開く5軒とBlueOceanの休業。営業日の一覧"
    },
    {
      "type": "p",
      "text": "施設ごとの営業の違いがはっきり出るのは元日です。24時間営業のスカイスパYOKOHAMAと万葉倶楽部は日付をまたいでそのまま初風呂に入れます。万葉倶楽部については、みなとみらい21の公式サイトも2026年12月25日付の年末年始のお知らせで「年末年始は休まず営業」と案内しています。リブールは年中無休で、入浴・サウナ・岩盤浴とも翌朝8時までの営業です。湯けむりの里と竜泉寺の湯は「年末年始も休まず営業」と告知しており、日別の時間変更は書かれていないため、通常の営業時間（湯けむりの里は7時〜22時、最終受付21時30分／竜泉寺の湯は朝6時〜深夜1時）が目安になります。BlueOceanだけは様子が違い、12月31日は翌朝9時まで営業したあと、1月1日朝9時で営業を終えます。1月1日朝9時から1月5日朝9時までは休業なので、1月2日・3日は利用できません。なおBlueOceanの告知本文には年の記載がありませんが、掲載日は2026年11月21日で、曜日（12月31日が木曜、1月1日が金曜）も2026年末から2027年始の暦と一致しています。"
    },
    {
      "type": "table",
      "caption": "横浜の温浴施設6軒の年末年始営業（各施設の公式サイトの告知、2026年12月28日確認）",
      "head": [
        "施設名",
        "大晦日（12月31日）",
        "元日（1月1日）",
        "1月2日・3日",
        "料金や注意"
      ],
      "rows": [
        [
          "スカイスパYOKOHAMA（西区）",
          "24時間営業",
          "24時間営業",
          "24時間営業",
          "12月25日〜1月4日は年末年始の特別料金。浴室は毎朝8:30〜10:30が清掃で利用不可"
        ],
        [
          "横浜みなとみらい 万葉倶楽部",
          "休まず営業",
          "休まず営業",
          "休まず営業",
          "12月30日〜1月3日は招待券・各種優待券・大得プラン・朝食付き電子チケット等が使えない"
        ],
        [
          "スパ・リブール ヨコハマ（鶴見区）",
          "10時〜翌8時（フードLO 24時）",
          "10時〜翌8時（フードLO 22時）",
          "10時〜翌8時（フードLO 23時）",
          "12月29日〜1月3日は土日祝日料金。年中無休"
        ],
        [
          "すすき野 湯けむりの里（青葉区）",
          "休まず営業",
          "休まず営業",
          "休まず営業",
          "12月29日〜1月3日は土日祝日の料金。平日限定の招待券・割引券は使えない"
        ],
        [
          "横濱スパヒルズ 竜泉寺の湯（旭区）",
          "休まず営業",
          "休まず営業",
          "休まず営業",
          "12月26日〜1月4日は特定日料金。期間中は各種招待券・シルバーデー・ヨガレッスンなし"
        ],
        [
          "BlueOcean（新横浜）",
          "通常営業、翌朝9時まで",
          "朝9時で営業終了",
          "休業（1月5日朝9時から通常営業）",
          "大みそか23時30分から年越しそばを無料配布（利用客対象、なくなり次第終了）"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "料金の呼び名は施設ごとに違う。特別料金・土日祝料金・特定日料金"
    },
    {
      "type": "p",
      "text": "年末年始の料金は、期間も呼び名も施設ごとに異なります。スカイスパYOKOHAMAは12月25日から1月4日まで年末年始の特別料金で、お盆や年末年始などの特定営業日は土日祝日料金が反映されると公式の料金ページに書かれています。リブールと湯けむりの里は12月29日から1月3日までが土日祝日の料金です。竜泉寺の湯は12月26日から1月4日までを特定日料金とし、大人の朝風呂は1,080円、ご入浴は1,200円、岩盤浴は1,150円、小学生のご入浴は500円と告知しています（2026年12月21日掲載）。同じ週に複数の施設を回る場合は、安い日を探すより、施設ごとに期間の端にあたる日の扱いを確かめておくと安心です。たとえば12月25日や26日、1月4日は、施設によって特別料金の対象かどうかが分かれます。"
    },
    {
      "type": "h2",
      "text": "優待券・招待券は使えない期間がある。万葉倶楽部は12月30日〜1月3日"
    },
    {
      "type": "p",
      "text": "招待券や割引券は、年末年始に使えなくなる施設が目立ちます。万葉倶楽部の公式サイトは、2026年12月30日（水）から2027年1月3日（日）まで、招待券・各種優待券・大得プラン・朝食付き電子チケット等が利用できないとしています。同じ期間は忘新年会プランとデイユースプランも利用不可です。湯けむりの里は平日限定の各種招待券・割引券が対象外、竜泉寺の湯は期間中の各種招待券が対象外です。すでに手元に券がある場合は、期限内の別日に回すか、年明けの通常期間まで持ち越す判断が必要になります。"
    },
    {
      "type": "h2",
      "text": "大みそかの夜は「24時間組」と「23時30分のそば」で動き方が変わる"
    },
    {
      "type": "p",
      "text": "大みそかの夜に長く過ごすなら、24時間営業のスカイスパYOKOHAMAと万葉倶楽部、翌朝8時まで営業するリブール、翌朝9時まで営業するBlueOceanの4軒が候補です。BlueOceanは23時30分から年越しそばの無料配布があり、対象は利用客で、なくなり次第終了です。万葉倶楽部は2026年12月31日（木）の22時から3時ごろまで、新港地区で交通規制があると告知していますが、送迎バスは通常運行です。営業時間そのものは変わりませんが、車で向かう場合は規制の時間帯を避けるか、公共交通を使う計画が向いています。リブールは大みそかのレストランのフードラストオーダーが24時で、元日は22時と早まる点にも注意してください。"
    },
    {
      "type": "factbox",
      "title": "横浜の年末年始営業の要点（公式サイトの告知から）",
      "rows": [
        {
          "label": "元日に営業",
          "value": "スカイスパYOKOHAMA、万葉倶楽部、リブール、湯けむりの里、竜泉寺の湯の5軒"
        },
        {
          "label": "元日朝9時で終了",
          "value": "BlueOcean（1月5日朝9時まで休業）"
        },
        {
          "label": "優待券が使えない期間",
          "value": "万葉倶楽部は12月30日〜1月3日（招待券・各種優待券・大得プラン・朝食付き電子チケット等）"
        },
        {
          "label": "料金が上がる期間",
          "value": "スカイスパ12月25日〜1月4日、竜泉寺の湯12月26日〜1月4日、リブール・湯けむりの里12月29日〜1月3日"
        }
      ]
    }
  ],
  "action": "元日に入る計画なら、スカイスパYOKOHAMA・万葉倶楽部・リブール・湯けむりの里・竜泉寺の湯から選ぶ。優待券を使う予定は、万葉倶楽部は12月30日〜1月3日、竜泉寺の湯は12月26日〜1月4日が対象外なので日程をずらす。新横浜のBlueOceanは1月1日朝9時から5日朝9時まで休業",
  "caution": "営業時間・料金は各施設の告知にもとづき、変更される場合があります。湯けむりの里・竜泉寺の湯は日別の時間変更が告知に書かれておらず、表の通常営業時間は目安です。BlueOceanの告知は本文に年の記載がなく、掲載日と曜日から2026年末〜2027年始と判断しています。竜泉寺の湯の告知は1月4日を「令和8年」と書いていますが、曜日（月）から2027年1月4日と読んでいます。訪問前に各施設の公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "スカイスパYOKOHAMA 公式サイト「営業時間、ご利用料金案内」",
      "url": "https://www.skyspa.co.jp/charge/"
    },
    {
      "label": "横浜みなとみらい 万葉倶楽部 公式サイト（年末年始の各種チケット・プランのご利用について）",
      "url": "https://manyo.co.jp/mm21/"
    },
    {
      "label": "横浜みなとみらい21公式ウェブサイト「【2026-2027 年末年始のお知らせ】各施設の営業状況について」（2026年12月25日）",
      "url": "https://minatomirai21.com/info/159285"
    },
    {
      "label": "スパ・リブール ヨコハマ 公式サイト「年末年始の営業のお知らせ」（2026年12月24日）",
      "url": "https://www.libur.co.jp/%e2%97%87%e5%b9%b4%e6%9c%ab%e5%b9%b4%e5%a7%8b%e3%81%ae%e5%96%b6%e6%a5%ad%e3%81%ae%e3%81%8a%e7%9f%a5%e3%82%89%e3%81%9b%e2%97%87/"
    },
    {
      "label": "すすき野 湯けむりの里 公式サイト「年末年始営業のお知らせ」（2026年12月9日）",
      "url": "https://www.yukemurinosato.com/susukino/news/3837/"
    },
    {
      "label": "横濱スパヒルズ 竜泉寺の湯 公式サイト「年末年始特定日料金のご案内」（2026年12月21日）",
      "url": "https://tsurugamine.ryusenjinoyu.com/2026/12/21/%e5%b9%b4%e6%9c%ab%e5%b9%b4%e5%a7%8b%e7%89%b9%e5%ae%9a%e6%97%a5%e6%96%99%e9%87%91%e3%81%ae%e3%81%94%e6%a1%88%e5%86%85-2/"
    },
    {
      "label": "BlueOcean 公式サイト「年末年始のお知らせ」（2026年11月21日）",
      "url": "https://blueocean.homepage.jp/archives/3302/"
    },
    {
      "label": "BlueOcean 公式サイト「大晦日限定！年越しそば無料配布のお知らせ」（2026年12月26日）",
      "url": "https://blueocean.homepage.jp/archives/3307/"
    }
  ],
  "sourcesCheckedAt": "2026-12-28",
  "heroAlt": "横浜の温浴施設の2026年から2027年の年末年始営業と優待券の扱いを伝えるタイトルカード"
},
{
  "slug": "osaka-spa-newyear-hours-2027",
  "searchTitle": "大阪の温浴施設の年末年始営業2026-27｜日之出湯は年越しオールナイト、水春は朝6時から",
  "status": "published",
  "category": "event",
  "title": "日之出湯が初の年越しオールナイト！ 大晦日の朝6時から元日の夜9時までぶっ通し、大阪の年末年始サウナ",
  "lead": "大阪のサウナ・温浴施設の公式告知を確かめたところ、日之出湯は2026年12月31日（木）朝6時から2027年1月1日（金・祝）夜21時まで休まず営業し、初の年越しオールナイト営業を行います。水春の鶴見緑地・服部緑地・箕面・東香里の4館は年末年始も営業し、朝6時から朝風呂を実施します。12月31日〜1月3日の営業と、特別料金・優待券の扱いを、各施設の公式サイトの告知にもとづいて表にまとめました。",
  "publishedAt": "2026-12-28",
  "updatedAt": "2026-12-28",
  "prefecture": "大阪府",
  "facilityIds": [
    "si-3282",
    "osaka-user-73bcpd",
    "si-117838",
    "si-2885",
    "si-2937"
  ],
  "points": [
    "日之出湯は12月31日（木）朝6時から1月1日（金・祝）夜21時まで休まず営業。1月2日・3日は6時〜21時、1月4日・5日は休業する",
    "鶴見緑地湯元水春は12月31日〜1月3日が特別料金で、土日祝の大人入浴は1,250円＋100円の1,350円、大人岩盤浴は1,100円＋100円の1,200円",
    "SPA&SAUNA水春 服部緑地は12月31日〜1月3日が朝6時〜25時の営業。年末年始特別料金は大人（フリーコース）が税込2,750円で、天然温泉の入湯税75円が別にかかる",
    "箕面湯元水春は12月30日〜1月3日が朝6時から営業で土日祝料金、東香里湯元水春は同じ期間に朝6時〜深夜1時の営業で祝日料金",
    "スパワールド 世界の大温泉は温泉が10時〜翌8:45で、8:45〜10:00は入浴できない。12月25日〜1月11日はプールが全日10時〜22時"
  ],
  "body": [
    {
      "type": "p",
      "text": "大阪で大みそかから元日にかけてサウナに入るなら、日之出湯の年越しオールナイト営業と、水春の朝6時からの朝風呂が軸になります。日之出湯は2026年12月31日（木）朝6時から2027年1月1日（金・祝）夜21時まで休まず営業し、公式サイトは「初の年越しオールナイト営業」と告知しています。水春の鶴見緑地・服部緑地・箕面・東香里の4館は、いずれも年末年始に朝6時から営業します。2026年12月28日に各施設の公式サイトの告知を開いて確かめた内容を、営業日・料金・注意に分けて整理します。"
    },
    {
      "type": "h2",
      "text": "日之出湯は12月31日朝6時から元日夜21時まで通し営業"
    },
    {
      "type": "p",
      "text": "日之出湯の公式サイトによると、年末年始は12月31日（木）6:00からオールナイト営業に入り、1月1日（金・祝）は21時まで営業します。1月2日（土）と3日（日）は6:00〜21:00、1月4日（月）と5日（火）は休業です。通常は月曜定休で6:00〜23:00（火曜のみ11:00〜23:00）と案内されているため、年末年始は通常と営業パターンが大きく変わります。12月24日付のお知らせでは、年越しオールナイトとして12月31日朝6:00から1月1日夜21時までの営業時間を告知し、泥酔している人や、ほかの客の迷惑になる騒がしい団体の入場は断ると明記しています。特別料金の記載は告知にはありません。"
    },
    {
      "type": "table",
      "caption": "大阪のサウナ・温浴施設6軒の年末年始営業（各施設の公式サイトの告知、2026年12月28日確認）",
      "head": [
        "施設名",
        "大晦日（12月31日）",
        "元日（1月1日）",
        "1月2日・3日",
        "料金や注意"
      ],
      "rows": [
        [
          "日之出湯（大阪市）",
          "6:00〜オールナイト",
          "オールナイト〜21:00",
          "6:00〜21:00（1月4日・5日は休業）",
          "12月31日朝6時から1月1日夜21時まで休まず営業。泥酔者・騒がしい団体は入場不可"
        ],
        [
          "鶴見緑地湯元 水春（鶴見区）",
          "朝6時オープン",
          "朝6時オープン",
          "朝6時オープン",
          "12月31日〜1月3日は土日祝の大人入浴1,350円、岩盤浴1,200円。水春チケット・アソビューの電子チケットは使えない"
        ],
        [
          "SPA&SAUNA水春 服部緑地（豊中市）",
          "6時〜25時",
          "6時〜25時",
          "6時〜25時",
          "12月31日〜1月3日は特別料金（フリーコース税込2,750円）。入湯税75円が別途必要"
        ],
        [
          "箕面湯元 水春（箕面市）",
          "朝6時から営業",
          "朝6時から営業",
          "朝6時から営業",
          "12月30日〜1月3日は土日祝料金"
        ],
        [
          "東香里湯元水春（寝屋川市）",
          "朝6時〜深夜1時",
          "朝6時〜深夜1時",
          "朝6時〜深夜1時",
          "12月30日〜1月3日は祝日料金"
        ],
        [
          "スパワールド 世界の大温泉（浪速区）",
          "温泉10:00〜翌8:45（通常表示）",
          "温泉10:00〜翌8:45（通常表示）",
          "温泉10:00〜翌8:45（通常表示）",
          "年末年始専用の告知ではなく通常の営業表示。8:45〜10:00は入浴不可。男女の浴場入れ替えは1月5日。プールは12月25日〜1月11日が全日10時〜22時"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "水春は4館とも朝6時から。料金の加算は鶴見緑地と服部緑地で金額が出ている"
    },
    {
      "type": "p",
      "text": "水春の公式サイトでは、鶴見緑地が2026年12月8日と11日に、服部緑地が12月9日に、箕面が11月16日に、東香里が12月24日に年末年始の案内を載せています。鶴見緑地は12月31日〜1月3日が特別料金で、土日祝の大人入浴料金1,250円と大人岩盤浴料金1,100円にそれぞれ100円が加わり、1,350円と1,200円になります。小学生・幼児料金は変わりません。この期間は水春チケットとアソビューの電子チケットが使えず、回数券は追加料金なしで使えます。服部緑地は12月31日〜1月3日の年末年始特別料金で、大人の90分コースが2,000円（税込2,200円）、フリーコースが2,500円（税込2,750円）、小人が1,000円（税込1,100円）、岩盤ラウンジが1,200円（税込1,320円）です。大人料金で天然温泉に入る場合は入湯税75円が別にかかり、12月28日〜30日は特定日料金になります。箕面は12月30日〜1月3日が土日祝料金、東香里は同期間が祝日料金で、金額は告知本文に書かれていないため、土日祝料金・祝日料金の金額は各館の公式サイトの料金表で確認してください。"
    },
    {
      "type": "h2",
      "text": "朝食は期間限定のメニュー。1月1日からは「お正月特別」の朝食バイキング"
    },
    {
      "type": "p",
      "text": "朝風呂とあわせて朝食を取る予定なら、各館の朝食の提供日も確認しておきます。鶴見緑地は12月31日〜1月3日の朝7時からレストランで朝食バイキングを提供し、1月1日〜3日は「お正月特別」の内容で大人1,600円、小学生以下900円（お風呂も利用なら100円引き）です。箕面は朝定食が12月30日〜1月2日、朝食バイキングが1月3日で、受付は朝7時〜10時（朝定食は9時30分、朝食バイキングは9時まで）。東香里は朝食セットが12月30日・31日、朝食バイキングが1月1日〜3日で、朝7時〜10時（ラストオーダー9時30分）です。混み具合や料理の状況によって受付が早く終わる場合があると箕面が断っているので、朝食目当ての場合は早めに入館してください。"
    },
    {
      "type": "h2",
      "text": "スパワールドは通常どおりの長時間営業。年末年始は「入れない時間」を確認する"
    },
    {
      "type": "p",
      "text": "スパワールド 世界の大温泉の公式サイトでは、温泉は10:00から翌8:45まで利用でき、毎日8:45〜10:00は施設点検のため入浴できません。岩盤浴は10:00〜翌5:00（最終受付は4:00）です。男女の浴場の入れ替えは2027年1月5日（火）に行われます。プールは12月25日（金）から1月11日（月）まで全日10:00〜22:00で、年末年始向けの個別告知は見当たらず、通常の営業表示にもとづく情報です。24時間近く使える施設でも、朝の入浴できない時間帯に入館するとタイムロスになるため、元日の早朝に初風呂へ行く場合は8:45までに入館するか、10時以降に行く計画なら入れない時間帯を避けられます。"
    },
    {
      "type": "factbox",
      "title": "大阪の年末年始営業の要点（公式サイトの告知から）",
      "rows": [
        {
          "label": "年越しオールナイト",
          "value": "日之出湯が12月31日朝6時〜1月1日夜21時（初の年越しオールナイト営業）"
        },
        {
          "label": "朝6時から朝風呂",
          "value": "水春の鶴見緑地・服部緑地（12月31日〜1月3日）、箕面・東香里（12月30日〜1月3日）"
        },
        {
          "label": "特別料金の例",
          "value": "鶴見緑地は大人入浴1,350円（土日祝＋100円）、服部緑地はフリーコース税込2,750円"
        },
        {
          "label": "休業日",
          "value": "日之出湯は1月4日・5日が休業"
        }
      ]
    }
  ],
  "action": "大阪で年越しの夜を通して過ごすなら日之出湯の12月31日朝6時〜1月1日夜21時、初風呂を朝6時から入るなら水春4館のどれかを選ぶ。水春は電子チケットや優待が使えない期間があるため、チケットで入る予定は日程をずらす。日之出湯は1月4日・5日が休業",
  "caution": "営業時間・料金は各施設の告知にもとづき、変更される場合があります。水春の告知は本文に年の記載がなく、掲載日（2026年11月〜12月）と曜日から2026年末〜2027年始と判断しています。スパワールドは年末年始専用の告知ではなく通常の営業表示にもとづくため、訪問前に公式サイトの最新情報を確認してください。",
  "sources": [
    {
      "label": "日之出湯 公式サイト お知らせ「【2026-2027】年末年始の営業時間のお知らせ」（2026年12月1日）・「年越しオールナイト営業」（12月24日）",
      "url": "https://hinodeyu-osaka.com/news/"
    },
    {
      "label": "鶴見緑地湯元 水春 公式サイト「年末年始 朝風呂」（2026年12月8日）",
      "url": "https://suisyun.jp/tsurumi/event/2612asaburo/"
    },
    {
      "label": "鶴見緑地湯元 水春 公式サイト「年末年始 特別料金のご案内」（2026年12月11日）",
      "url": "https://suisyun.jp/tsurumi/news/2612special-rates/"
    },
    {
      "label": "SPA&SAUNA水春 服部緑地 公式サイト「年末年始の営業について」（2026年12月9日）",
      "url": "https://suisyun.jp/hattori-ryokuchi/news/2612nenmatsunenshi/"
    },
    {
      "label": "箕面湯元水春 公式サイト「年末年始 朝風呂」（2026年11月16日）",
      "url": "https://suisyun.jp/mino/events/2612nenmatsu-asaburo/"
    },
    {
      "label": "東香里湯元水春 公式サイト「年末年始 営業時間」（2026年12月24日）",
      "url": "https://suisyun.jp/neyagawa/events/2612nenmatsu-asaburo/"
    },
    {
      "label": "スパワールド 世界の大温泉 公式サイト「OPENING HOURS」",
      "url": "https://www.spaworld.co.jp/english/info/eigyo/"
    }
  ],
  "sourcesCheckedAt": "2026-12-28",
  "heroAlt": "大阪のサウナ・温浴施設の2026年から2027年の年末年始営業を伝えるタイトルカード"
},
{
  "slug": "sento-price-2027-kyoto-niigata-gunma",
  "searchTitle": "銭湯の入浴料金改定（京都・新潟・群馬）｜2027年1月1日から、京都は大人580円、新潟・群馬は550円",
  "status": "published",
  "category": "event",
  "title": "群馬は一気に100円アップ！ 銭湯の大人料金が2027年1月1日に値上げ、京都580円・新潟と群馬は550円へ",
  "lead": "京都府・新潟県・群馬県の銭湯（一般公衆浴場）の入浴料金の上限額（統制額）が、2027年（令和9年）1月1日から上がります。大人（12歳以上）は京都府が550円から580円、新潟県が480円から550円、群馬県が450円から550円です。各府県の公式発表で確認した金額・施行日・中人（6〜11歳）と小人（6歳未満）の扱いを、表にまとめました。",
  "publishedAt": "2026-12-28",
  "updatedAt": "2026-12-28",
  "prefecture": "京都府",
  "facilityIds": [
    "st-kyoto-31",
    "kyoto-user-rnv4pe"
  ],
  "points": [
    "京都府の銭湯の大人（12歳以上）は2027年1月1日から550円→580円（30円上がる）。中人200円・小人100円は据え置き。告示は2026年12月18日",
    "新潟県は大人480円→550円（70円）、中人150円→200円（50円）、小人70円→100円（30円）。前回の改定は令和5年1月1日施行",
    "群馬県は大人450円→550円（100円）。中人200円・小人100円は据え置きで、令和5年8月1日以来の改定",
    "京都府の中人・小人は、銭湯の子ども入浴料金無料化事業で利用増を図っていることを踏まえて据え置かれる",
    "統制額は銭湯（一般公衆浴場）の入浴料金の上限で、スーパー銭湯やサウナ施設の料金とは別の仕組み"
  ],
  "body": [
    {
      "type": "p",
      "text": "2027年1月1日から、京都府の銭湯の大人（12歳以上）の入浴料金上限は580円になります。新潟県と群馬県はともに550円で、3府県とも年明けの同じ日に施行されます。京都府は2026年12月18日に告示し、新潟県は12月11日、群馬県は12月25日に公式ページで改定を公表しました。銭湯（いわゆる一般公衆浴場）の入浴料金は物価統制令にもとづき、知事が上限額（統制額）を指定する仕組みで、スーパー銭湯や日帰り温泉、サウナ施設の料金は対象になりません。この記事では3府県の公式発表をもとに、いくら上がるのか、子どもの料金はどうなるのかを整理します。"
    },
    {
      "type": "h2",
      "text": "3府県の大人料金は2027年1月1日から550〜580円に。改定前後の金額"
    },
    {
      "type": "p",
      "text": "3府県の表の中で大人の引き上げ幅が大きいのは群馬県で、450円から550円へ100円の引き上げです。新潟県は大人が70円、中人が50円、小人が30円の引き上げで、3区分すべてが変わります。京都府は大人だけが30円上がり、中人と小人は据え置きです。いずれも年齢区分は同じで、大人は12歳以上、中人は6歳以上12歳未満、小人は6歳未満です。表の金額はすべて、各府県が公式ページ・報道発表資料で公表した統制額（上限）で、実際にどの金額を設定するかは各銭湯が上限の範囲で決めます。"
    },
    {
      "type": "table",
      "caption": "京都府・新潟県・群馬県の銭湯入浴料金統制額（2027年1月1日施行、各府県の公式発表）",
      "head": [
        "府県",
        "大人（12歳以上）",
        "中人（6歳以上12歳未満）",
        "小人（6歳未満）",
        "公表日と経過"
      ],
      "rows": [
        [
          "京都府",
          "550円→580円（+30円）",
          "200円（据置）",
          "100円（据置）",
          "2026年12月18日告示。10月22日に諮問、12月10日に答申"
        ],
        [
          "新潟県",
          "480円→550円（+70円）",
          "150円→200円（+50円）",
          "70円→100円（+30円）",
          "2026年12月11日公表。10月29日に諮問、11月27日付で答申。前回は令和5年1月1日施行"
        ],
        [
          "群馬県",
          "450円→550円（+100円）",
          "200円（据置）",
          "100円（据置）",
          "2026年12月25日公表。12月14日付で諮問、審議会は要望どおりの改定を「やむを得ない」と答申。前回は令和5年8月1日"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "京都府は大人だけ30円。子どもの料金を据え置く理由は無料化事業"
    },
    {
      "type": "p",
      "text": "京都府の報道発表資料（2026年12月18日）によると、改定理由は、施設の老朽化や営業者の高齢化といった課題に加え、燃料費をはじめとする物価高騰で厳しい経営状況が続いていることです。公衆浴場業経営実態調査の結果を踏まえて大人料金を30円引き上げる一方、中人と小人の料金は、府の「銭湯の子ども入浴料金無料化事業」で利用増を図っていることから据え置くとしています。審議会は10月22日の第1回（諮問）、12月3日の第2回（答申案）を経て、12月10日に答申しました。無料化事業は、大人（18歳以上）が同伴する小学生以下の入浴料金を無料にする取り組みで、府の案内では実施期間は2026年4月1日〜2027年3月31日、予算の都合で変更の可能性があります。"
    },
    {
      "type": "h2",
      "text": "新潟県は3区分すべて、群馬県は大人だけ100円の引き上げ"
    },
    {
      "type": "p",
      "text": "新潟県の公式ページ「一般公衆浴場の入浴料金統制額を改定します。」（2026年12月11日更新）では、大人が480円から550円、中人が150円から200円、小人が70円から100円になります。県の公衆浴場入浴料金等審議会へ10月29日に諮問し、11月27日付で答申を受けました。前回の施行は令和5年1月1日です。群馬県の公式ページ（2026年12月25日更新）では、大人が現行450円から550円に上がる一方、中人は200円、小人は100円のまま据え置かれます。知事が12月14日付で群馬県生活衛生適正化審議会に諮問し、審議会は要望どおりの改定が「やむを得ない」と答申しました。前回の改定は令和5年8月1日で、約3年5か月ぶりの改定にあたります。FM GUNMAは、日帰り温泉やスーパー銭湯などの「その他の公衆浴場」は物価統制令の対象外だと報じています。"
    },
    {
      "type": "h2",
      "text": "徳島県も同日改定と報道。ただし県の公式発表は未確認"
    },
    {
      "type": "p",
      "text": "フロサウナは2026年12月24日付の記事で、徳島県も2027年1月1日から大人450円→500円、中人150円→200円、小人70円→100円に改定すると報じています。同記事は徳島県の答申を11月12日、告示を12月4日としていますが、この記事の確認時点では県の公式ページで該当する告示や発表を見つけられなかったため、表には載せていません。徳島県の銭湯を使う予定がある人は、県の告示や利用する銭湯の掲示で確認してください。"
    },
    {
      "type": "h2",
      "text": "年末年始に銭湯へ行く人が確かめること：料金は1月1日から切り替わる"
    },
    {
      "type": "p",
      "text": "新しい統制額の施行日は2027年1月1日の元日です。元日に営業する銭湯では、当日から上限が引き上げられた料金になる可能性があります。ただし、各銭湯は統制額を上限として料金を決めるため、実際の入浴料は店ごとの掲示で確認が必要です。大みそかまでの料金と元日以降の料金が違う銭湯もありえます。回数券を持っている人は、改定前に買った券を新料金でどう扱うかを銭湯ごとの案内で確かめておくと安心です。"
    },
    {
      "type": "factbox",
      "title": "銭湯の入浴料金統制額（2027年1月1日施行・公式発表）",
      "rows": [
        {
          "label": "京都府",
          "value": "大人550円→580円。中人200円・小人100円は据置（2026年12月18日告示）"
        },
        {
          "label": "新潟県",
          "value": "大人480円→550円、中人150円→200円、小人70円→100円（2026年12月11日公表）"
        },
        {
          "label": "群馬県",
          "value": "大人450円→550円。中人200円・小人100円は据置（2026年12月25日公表）"
        },
        {
          "label": "対象外",
          "value": "スーパー銭湯・日帰り温泉・サウナ施設の料金は別（群馬はFM GUNMAの報道）"
        }
      ]
    }
  ],
  "action": "京都・新潟・群馬で元日以降に銭湯へ行くなら、大人の上限は京都580円、新潟550円、群馬550円。実際の料金は銭湯ごとの掲示で確認し、回数券は改定前後の扱いを銭湯に確かめる",
  "caution": "表の金額は各府県が公表した統制額（上限）で、個々の銭湯の料金そのものではありません。群馬県の公式ページにはスーパー銭湯等の扱いの記載がなく、対象外とする記述はFM GUNMAの報道によります。徳島県は県の公式発表を確認できていないため、表に載せていません。",
  "sources": [
    {
      "label": "京都府 報道発表資料「銭湯の入浴料金の上限額が大人580円に」（2026年12月18日）",
      "url": "https://www.pref.kyoto.jp/press/documents/2026121805.pdf"
    },
    {
      "label": "京都府「銭湯の子ども入浴料金無料化事業」",
      "url": "https://www.pref.kyoto.jp/seikatsu/nyuyokumuryo_kodomo.html"
    },
    {
      "label": "新潟県「一般公衆浴場の入浴料金統制額を改定します。」（2026年12月11日更新）",
      "url": "https://www.pref.niigata.lg.jp/sec/seikatueisei/0258927.html"
    },
    {
      "label": "群馬県「一般公衆浴場入浴料金の統制額の改定について」（2026年12月25日更新）",
      "url": "https://www.pref.gunma.jp/site/houdou/785733.html"
    },
    {
      "label": "FM GUNMA NEWS「群馬県内の銭湯の入浴料 12歳以上の上限料金を1月から100円値上げ」（2026年12月25日）",
      "url": "https://www.fmgunma.com/fmgnews/?p=13103"
    },
    {
      "label": "フロサウナ「新潟・京都・徳島で2027年1月1日より銭湯料金改定」（2026年12月24日、徳島県の記述の根拠）",
      "url": "https://furosauna.com/2026/12/24/103845830/"
    }
  ],
  "sourcesCheckedAt": "2026-12-28",
  "heroAlt": "京都府・新潟県・群馬県の銭湯の入浴料金統制額が2027年1月1日に改定されることを伝えるタイトルカード"
},
{
  "slug": "spa-herbs-january-events-2027",
  "searchTitle": "美楽温泉 SPA-HERBSの2027年1月イベント｜新春抽選会は1月1日〜11日、大寒撃退祭りは18日〜22日",
  "status": "published",
  "category": "event",
  "title": "新春ガラポンは1万円以上で1回、大寒の5日間はサウナ室を2℃アップ！ 美楽温泉 SPA-HERBSの1月イベント",
  "lead": "さいたま市北区の美楽温泉 SPA-HERBS（スパハーブス）は、2027年1月に新春抽選会、20歳応援キャンペーン、大寒撃退祭り、週替わりのイベント風呂を開きます。1月1日（金・祝）〜11日（月・祝）の抽選会は税込10,000円以上の精算で1回、1月18日（月）〜22日（金）の大寒撃退祭りはサウナ室の温度を通常より2℃上げます。運営会社の発表（2026年12月23日）と公式サイトの営業案内から、日程・条件・料金を表に整理しました。",
  "publishedAt": "2026-12-29",
  "updatedAt": "2026-12-29",
  "prefecture": "埼玉県",
  "facilityIds": [
    "si-saitama-1469"
  ],
  "points": [
    "新春抽選会2027は2027年1月1日（金・祝）〜11日（月・祝）。税込10,000円以上の精算でガラガラ抽選に1回挑戦でき、期間中は1回のみ",
    "20歳応援キャンペーンは1月9日（土）〜11日（月・祝）。平成18年・19年生まれが対象で、退館時に身分証を見せると入浴料が200円引き（他のクーポン・チケットとは併用不可）",
    "大寒撃退祭りは1月18日（月）〜22日（金）の5日間。サウナ室の温度を通常より2℃引き上げ、来館スタンプを2個プレゼントする",
    "週替わりのイベント風呂は1月2日・3日の「福まねきの湯」から1月30日・31日の「ジャスミンの香り湯」まで全5回。入浴は9:00〜25:00（最終入館24:00）、岩盤浴は9:00〜24:00"
  ],
  "body": [
    {
      "type": "p",
      "text": "埼玉でお正月のサウナと温泉を楽しむなら、美楽温泉 SPA-HERBSの2027年1月イベントが日程を決める材料になります。運営する株式会社BEST HERBSは、2026年12月23日にプレスリリース「2027年1月 美楽温泉SPA-HERBS 館内イベント概要」を発表しました。新春抽選会は1月1日から11日まで、20歳応援キャンペーンは9日から11日まで、サウナ室の温度を上げる大寒撃退祭りは18日から22日までです。各イベントの条件と日程、通常の営業時間と料金を、公式サイトの案内とあわせて確かめました。"
    },
    {
      "type": "h2",
      "text": "新春抽選会は1月1日〜11日、税込10,000円以上の精算で1回"
    },
    {
      "type": "p",
      "text": "新春抽選会2027は、2027年1月1日（金・祝）から11日（月・祝）までの11日間です。税込10,000円以上の精算をすると、ガラガラ抽選に1回挑戦でき、挑戦できるのは期間中に1回のみです。入浴料だけでなく、館内の飲食などを合わせた精算額が対象かどうかは、発表の本文には書かれていません。同じ日に1万円を超えるかどうかが条件に見えるため、利用日の会計の締めくくりに、精算額と抽選の対象になる範囲をスタッフへ確かめておくと安心です。景品の内容や数も発表には示されておらず、当日の館内案内で確かめることになります。"
    },
    {
      "type": "h2",
      "text": "1月9日〜11日は20歳応援、200円引きの対象は平成18年・19年生まれ"
    },
    {
      "type": "p",
      "text": "20歳応援キャンペーンは、2027年1月9日（土）から11日（月・祝）の3日間です。対象は平成18年・平成19年生まれで、退館時に身分証を提示すると入浴料が200円引きになります。他のクーポン・チケットとは併用できません。身分証は退館時に見せる決まりなので、入館前に持ち物へ入れ、会計の前に取り出せる場所へ移しておくとスムーズです。1月9日から11日は土曜から月曜（祝日）の3連休にあたります。"
    },
    {
      "type": "h2",
      "text": "大寒撃退祭りは1月18日〜22日、サウナ室が通常より2℃高く、スタンプ2個"
    },
    {
      "type": "p",
      "text": "大寒撃退祭りは、2027年1月18日（月）から22日（金）までの平日5日間です。期間中はサウナ室の温度を通常より2℃引き上げ、来館スタンプを2個プレゼントします。通常のサウナ室の温度は発表に書かれていないため、何℃になるかは施設の掲示で確かめてください。温度を上げる企画なので、いつもより発汗が早まることがあります。体調に不安のある人や長く入りがちな人は、入る時間を短めにして、出たら水分を取る習慣をつけると安全です。"
    },
    {
      "type": "table",
      "caption": "美楽温泉 SPA-HERBSの2027年1月イベント（運営会社BEST HERBSの2026年12月23日発表）",
      "head": [
        "期間",
        "イベント",
        "条件・内容"
      ],
      "rows": [
        [
          "1月1日（金・祝）〜11日（月・祝）",
          "新春抽選会2027",
          "税込10,000円以上の精算でガラガラ抽選に1回（期間中1回のみ）"
        ],
        [
          "1月9日（土）〜11日（月・祝）",
          "20歳応援キャンペーン",
          "平成18年・19年生まれが対象。退館時に身分証を提示で入浴料200円引き（他クーポン・チケットと併用不可）"
        ],
        [
          "1月18日（月）〜22日（金）",
          "大寒撃退祭り",
          "サウナ室の温度を通常より2℃アップ。来館スタンプを2個プレゼント"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "イベント風呂は週末ごとに入れ替わる全5回"
    },
    {
      "type": "p",
      "text": "1月の週替わりのイベント風呂は、1月2日（土）・3日（日）が「福まねきの湯」、9日（土）〜11日（月・祝）が「じんわり温浴の湯」、16日（土）・17日（日）が「薔薇の香り湯」、23日（土）・24日（日）が「ムスクの香り湯」、30日（土）・31日（日）が「ジャスミンの香り湯」です。1月9日から11日は20歳応援と同じ3連休にあたり、入れる湯は「じんわり温浴の湯」です。イベント風呂の追加料金は、運営会社の発表にも公式サイトの料金案内にも書かれていません。なお発表は、イベントの内容が変更または中止になる場合があると断っています。"
    },
    {
      "type": "h2",
      "text": "営業時間と料金は公式サイトで。特定期間は特別料金になる場合がある"
    },
    {
      "type": "p",
      "text": "公式サイトによると、入浴は9:00〜25:00（最終入館受付24:00）、岩盤浴は9:00〜24:00です。通常料金は税込で、平日（9時〜20時）が大人1,265円・子供（4歳〜小学生）650円、土日祝が大人1,520円・子供780円で、3歳以下は無料です。公式の料金ページは、お盆・年末年始・ゴールデンウィークなどの連休は特別料金になる場合があると案内しています。1月1日から3日の料金は、出かける前に公式サイトで確かめてください。"
    },
    {
      "type": "factbox",
      "title": "美楽温泉 SPA-HERBSの基本情報（公式サイト、2026年12月29日確認）",
      "rows": [
        {
          "label": "所在地",
          "value": "埼玉県さいたま市北区"
        },
        {
          "label": "営業時間",
          "value": "入浴9:00〜25:00（最終入館24:00）、岩盤浴9:00〜24:00"
        },
        {
          "label": "通常料金（税込）",
          "value": "平日 大人1,265円・子供650円、土日祝 大人1,520円・子供780円、3歳以下無料"
        },
        {
          "label": "年末年始の料金",
          "value": "特定期間は特別料金になる場合があると公式ページが案内"
        }
      ]
    }
  ],
  "action": "初詣のあとに行くなら1月1日〜11日の新春抽選会、友人と使うなら1月9日〜11日の20歳応援、冷え込む時期にしっかり温まるなら1月18日〜22日の大寒撃退祭りが目安。出かける前に公式サイトで、1月1日〜3日の料金と各イベントの条件を確かめる",
  "caution": "イベントの内容・日程は変更または中止になる場合があります。抽選の景品、イベント風呂の追加料金、年末年始の特別料金は運営会社の発表と料金ページに金額が書かれていないため、公式サイトで確かめてください。ジョルダンの記事にはアウフグースなどの記載がありますが、運営会社の発表の本文では確認できなかったため、この記事では扱っていません。",
  "sources": [
    {
      "label": "株式会社BEST HERBS プレスリリース「2027年1月 美楽温泉SPA-HERBS 館内イベント概要」（PR TIMES、2026年12月23日配信）",
      "url": "https://prtimes.com/main/html/rd/p/000000224.000081054.html"
    },
    {
      "label": "美楽温泉 SPA-HERBS 公式サイト（営業時間・料金のご案内）",
      "url": "https://spa-herbs.jp/guide/flow.html"
    }
  ],
  "sourcesCheckedAt": "2026-12-29",
  "heroAlt": "美楽温泉 SPA-HERBSの2027年1月の新春抽選会・20歳応援・大寒撃退祭りを伝えるタイトルカード"
},
{
  "slug": "tonbo-no-yu-sauna-day-2027",
  "searchTitle": "星野温泉 トンボの湯のサウナDAY｜2027年2月12日・13日、6,000円でウィスキングとトークショー",
  "status": "published",
  "category": "event",
  "title": "ウィスキングとトークショー付き6,000円！ 星野温泉 トンボの湯のサウナDAYは2027年2月12・13日",
  "lead": "長野県軽井沢町の星野温泉 トンボの湯は、2027年2月12日（金）と13日（土）に「トンボのサウナDAY」を開きます。時間は各日10:00〜13:00、料金は入浴料・ウィスキング体験・ドリンク・サウナハットとポンチョのレンタルを含む6,000円で、定員は各日30名、対象は中学生以上です。予約は前日の20時までで、公式のイベントページの内容を表にまとめました。",
  "publishedAt": "2026-12-29",
  "updatedAt": "2026-12-29",
  "prefecture": "長野県",
  "facilityIds": [
    "st-nagano-414"
  ],
  "points": [
    "開催は2027年2月12日（金）・13日（土）の各日10:00〜13:00。軽井沢町の星野温泉 トンボの湯で、定員は各日30名、対象は中学生以上",
    "料金は6,000円。入浴料、タオルセット、ウィスキング体験、ドリンク、トークショー参加費、サウナハットとポンチョのレンタルが含まれる",
    "予約は前日の20時まで（asoview経由）。ウィスキングは10:30・11:15・11:45の3回から予約時に選び、12:30〜13:00にマグ万平さんのトークショーがある",
    "サウナは85〜90℃で20分ごとにオートロウリュ、イベント限定の白樺ミストを用意。水風呂は約12℃、テントサウナでグループウィスキングを行う"
  ],
  "body": [
    {
      "type": "p",
      "text": "冬の軽井沢でサウナの体験を丸ごと楽しむなら、星野温泉 トンボの湯の「トンボのサウナDAY」が候補になります。星野リゾートのイベントページによると、開催は2027年2月12日（金）と13日（土）の各日10:00〜13:00で、料金は6,000円、定員は各日30名です。ウィスキング（葉のついた枝の束を使うサウナの作法）の体験、トークショー、限定のサウナドリンクまでが1つにまとまった企画で、公式の案内にもとづいて内容を整理しました。"
    },
    {
      "type": "h2",
      "text": "2月12日・13日の各日10:00〜13:00、定員は各日30名で中学生以上"
    },
    {
      "type": "p",
      "text": "開催日は2027年2月12日（金）と13日（土）で、時間は各日とも10:00〜13:00です。定員は各日30名で、対象は中学生以上、水着の着用が必要です。予約は前日の20時までで、asoviewから申し込みます。トンボの湯のページには「近日開催」として2月12日・13日の日程が載っており、予約の状況は予約サイトで確かめます。30名の小さな企画なので、行きたい日が決まっている場合は早めに予約画面を開いておくのが確実です。"
    },
    {
      "type": "h2",
      "text": "料金6,000円に入浴料・ウィスキング・ドリンク・レンタルが入る"
    },
    {
      "type": "p",
      "text": "料金は6,000円で、公式の案内では、入浴料、タオルセット、ウィスキング体験、ドリンク、トークショー参加費、サウナハットとポンチョのレンタルが含まれます。タオルとサウナハット、ポンチョが借りられるため、持ち物は水着が中心になります。含まれる範囲の最終的な表示は予約画面にあるため、申し込む前に確かめてください。"
    },
    {
      "type": "table",
      "caption": "トンボのサウナDAYの進行（星野リゾート公式イベントページ、2026年12月29日確認）",
      "head": [
        "時間",
        "内容",
        "メモ"
      ],
      "rows": [
        [
          "10:00〜12:30",
          "サウナ・入浴、スクラブのワークショップ、テントサウナでのグループウィスキング",
          "ウィスキングは10:30・11:15・11:45の3回から、予約時に選ぶ"
        ],
        [
          "12:30〜13:00",
          "「サウナ大好き芸人」マグ万平さんのトークショー",
          "トークショー参加費は料金に含まれる"
        ]
      ]
    },
    {
      "type": "p",
      "text": "当日の流れは、前半の10:00〜12:30がサウナ・入浴、スクラブのワークショップ、テントサウナでのグループウィスキングで、後半の12:30〜13:00がトークショーです。ウィスキングは3回に分かれているため、予約時に10:30・11:15・11:45のどれかを選びます。自由に入るサウナ・入浴の時間と、選んだ回のウィスキングの時間を組み合わせて、自分の休憩の取り方を決めておくと慌てません。水着の着用が必要で、対象は中学生以上です。中学生が参加する場合の申し込みのしかたは、公式の予約画面で確かめてください。"
    },
    {
      "type": "h2",
      "text": "サウナは85〜90℃で20分ごとにオートロウリュ、水風呂は約12℃"
    },
    {
      "type": "p",
      "text": "イベントページによると、サウナは85〜90℃で、20分ごとにオートロウリュが入ります。イベント限定で白樺のミストも用意され、水風呂は約12℃です。テントサウナでは、ウィスキングをグループで体験します。ドリンクはソムリエ監修の限定のサウナドリンクで、約20種類の素材を組み合わせて50通り以上から選べると案内されています。通常営業のトンボの湯の公式ページでは、約85〜90度のボナサウナと、通年約13度の水風呂が案内されています。"
    },
    {
      "type": "h2",
      "text": "通常営業のトンボの湯は10時〜22時、日帰り料金は季節で変わる"
    },
    {
      "type": "p",
      "text": "トンボの湯の公式ページでは、通常の営業時間は10:00〜22:00（最終入場21:15）です。日帰り料金は、公式ページの表記で、4月〜11月と年末年始（12月29日〜1月3日）が大人1,550円・子供（3歳〜小学生）1,050円、12月〜3月が大人1,350円・子供800円と書かれており、季節の区分が重なって見えるため、訪問日の料金は公式ページで確かめてください。"
    },
    {
      "type": "factbox",
      "title": "トンボのサウナDAYの要点（公式イベントページ）",
      "rows": [
        {
          "label": "日時",
          "value": "2027年2月12日（金）・13日（土）の各日10:00〜13:00"
        },
        {
          "label": "料金",
          "value": "6,000円（入浴料・タオルセット・ウィスキング体験・ドリンク・トークショー・サウナハットとポンチョのレンタル込み）"
        },
        {
          "label": "定員・対象",
          "value": "各日30名、中学生以上、水着着用"
        },
        {
          "label": "予約",
          "value": "前日の20時まで（asoview）"
        }
      ]
    }
  ],
  "action": "2月12日（金）か13日（土）のどちらに行くかを決めて、前日20時の締切より前にasoviewで予約する。ウィスキングの時間（10:30・11:15・11:45）は予約時に選ぶので、移動時間を逆算して決める。通常営業の日帰り料金は公式ページで訪問日の分を確かめる",
  "caution": "予約の空き状況と料金の最終条件は公式の予約ページで確かめてください。トンボの湯の日帰り料金は、公式ページの季節の区分が重なって見えるため、本文の金額は表記どおりに引用しています。ウォーカープラスなどに載っている2026年1月の同名の企画は別の回で、この記事は2027年2月の公式イベントページにもとづいています。",
  "sources": [
    {
      "label": "星野リゾート 公式イベントページ「トンボのサウナDAY」（2027年2月12日・13日開催）",
      "url": "https://www.hoshino-area.jp/event/saunaday"
    },
    {
      "label": "星野リゾート 星野温泉 トンボの湯 公式ページ（営業時間・日帰り料金・サウナ）",
      "url": "https://www.hoshino-area.jp/tombo-no-yu"
    }
  ],
  "sourcesCheckedAt": "2026-12-29",
  "heroAlt": "星野温泉 トンボの湯の2027年2月のサウナイベント「トンボのサウナDAY」を伝えるタイトルカード"
},
{
  "slug": "fuua-special-guest-aufguss-2027",
  "searchTitle": "オーシャンスパ Fuuaのゲストアウフグース｜2027年1月9日・23日、入館料のみで参加",
  "status": "published",
  "category": "event",
  "title": "ゲスト熱波師の熱波が入館料のみで！ 熱海Fuuaの展望サウナで2027年1月9日・23日に開催",
  "lead": "熱海のオーシャンスパ Fuuaは、アウフギーサー（熱波師）を招いた特別イベント「Special Guest Aufguss」を2027年1月9日（土）と23日（土）に開きます。参加は入館料に含まれて無料で、事前予約はなく、入館後に3階「アタミリビング」のインフォメーションで受け付けます。定員は3階ロウリュキャンプの回が各35名、展望サウナの回が12名です。",
  "publishedAt": "2026-12-29",
  "updatedAt": "2026-12-29",
  "prefecture": "静岡県",
  "facilityIds": [
    "manual-shizuoka-fuua"
  ],
  "points": [
    "開催は2027年1月9日（土）と1月23日（土）。9日の出演は「渋谷SAUNAS」所属のレイクつちや、23日は「スカイスパ YOKOHAMA」所属のオカミチオ",
    "参加は無料で、Fuuaの入館料に含まれる。事前予約はなく、入館後に3階「アタミリビング」のインフォメーションで受け付ける",
    "定員は3階ロウリュキャンプの回が各35名、15:00の展望サウナの回が12名。9日の展望サウナは女性入館者のみ、23日は男性入館者のみ",
    "展望サウナは2026年12月20日にリニューアルし、温度は従来の約45℃から約70〜90℃に。オートロウリュと循環ファンも新設された"
  ],
  "body": [
    {
      "type": "p",
      "text": "熱海でゲストの熱波を体験するなら、オーシャンスパ Fuuaの「Special Guest Aufguss」が2027年1月に2回あります。運営するATAMI BAY RESORT KORAKUENの公式ページによると、開催は1月9日（土）と23日（土）で、9日は「渋谷SAUNAS」所属のレイクつちや、23日は「スカイスパ YOKOHAMA」所属のオカミチオが出演します。参加は入館料に含まれ、追加料金はかかりません。時間割と受け付けの方法、展望サウナの回の注意点を、公式の案内にもとづいて整理します。"
    },
    {
      "type": "h2",
      "text": "9日は女性、23日は男性の展望サウナ回。ロウリュキャンプは男女どちらも"
    },
    {
      "type": "p",
      "text": "会場は2つあります。1つは3階の「ロウリュキャンプ」で、館内着を着たまま、グループやカップルでも体験できます。もう1つは両日の15:00の回で、リニューアルした「展望サウナ」を使います。1月9日は7階の女性浴場内の展望サウナで女性入館者のみ、1月23日は5階の男性浴場内の展望サウナで男性入館者のみです。ロウリュキャンプの回は、両日とも13:30と17:30に開かれ、23日はさらに19:30にもあります。"
    },
    {
      "type": "table",
      "caption": "Special Guest Aufgussの時間割（ATAMI BAY RESORT KORAKUEN公式ページ、2026年12月29日確認）",
      "head": [
        "開催日・出演",
        "13:30",
        "15:00",
        "17:30",
        "19:30"
      ],
      "rows": [
        [
          "1月9日（土）レイクつちや（渋谷SAUNAS所属）",
          "3階ロウリュキャンプ",
          "7階 女性浴場内の展望サウナ（女性入館者のみ）",
          "3階ロウリュキャンプ",
          "Special Guestの回はなし"
        ],
        [
          "1月23日（土）オカミチオ（スカイスパ YOKOHAMA所属）",
          "3階ロウリュキャンプ",
          "5階 男性浴場内の展望サウナ（男性入館者のみ）",
          "3階ロウリュキャンプ",
          "3階ロウリュキャンプ"
        ]
      ]
    },
    {
      "type": "p",
      "text": "出演者の肩書きは公式ページに、1月9日のレイクつちやが「渋谷SAUNAS」所属でアウフグースチーム「SYN」のリーダー、1月23日のオカミチオが「スカイスパ YOKOHAMA」所属と書かれています。入賞歴など、そのほかの紹介も公式ページに載っています。ゲストの熱波は、熱海のFuuaに居ながら、東京や横浜の施設で活動する熱波師の熱波を体験できる機会です。体調に不安のある人は、無理せず入る時間を短くして、水分補給をしてください。"
    },
    {
      "type": "h2",
      "text": "予約はなし。入館後に3階インフォメーションで受付、15:00の回はリストバンドが必要"
    },
    {
      "type": "p",
      "text": "事前予約は受け付けていません。入館後に、3階「アタミリビング」のインフォメーションで参加を申し込みます。定員はロウリュキャンプの回が各回最大35名、15:00の展望サウナの回が最大12名で、各回は定員に達し次第締め切られます。展望サウナの回に申し込むと参加用のリストバンドが渡され、入場時に着用が必要です。参加は1人1回までですが、空きがある回は2回目以降も申し込めます。各回は定員に達し次第締め切られるため、入館したらまずインフォメーションへ向かうのが確実です。"
    },
    {
      "type": "h2",
      "text": "スタッフのアウフグースは別枠で、Special Guest参加者も予約できる"
    },
    {
      "type": "p",
      "text": "Special Guest Aufgussとは別に、Fuuaスタッフによるアウフグースも開かれます。1月9日は15:30と19:30、1月23日は15:30です。公式ページによると、スタッフのアウフグースは回数の制限がなく、Special Guest Aufgussの参加者も予約できます。ゲストの回とスタッフの回を組み合わせて、1日に複数回の熱波を浴びる予定も立てられます。"
    },
    {
      "type": "h2",
      "text": "展望サウナは2026年12月20日にリニューアル、温度は約70〜90℃に"
    },
    {
      "type": "p",
      "text": "15:00の回で使う展望サウナは、2026年12月20日にリニューアルしました。運営会社が2026年12月3日に出したプレスリリースによると、展望サウナの温度は従来の約45℃から約70〜90℃になり、オートロウリュと循環ファンが新設され、専用のBGMも導入されています。施設は1月5日（火）と6日（水）が休館で、イベント日の1月9日・23日とは重なりません。出かける前に、公式サイトで営業時間と入館料を確かめてください。"
    },
    {
      "type": "factbox",
      "title": "Special Guest Aufgussの要点（公式ページ）",
      "rows": [
        {
          "label": "開催日",
          "value": "2027年1月9日（土）・1月23日（土）"
        },
        {
          "label": "料金",
          "value": "無料（オーシャンスパ Fuuaの入館料に含む）"
        },
        {
          "label": "受付",
          "value": "事前予約なし。入館後に3階「アタミリビング」のインフォメーションで受付、1人1回（空きがあれば2回目以降も可）"
        },
        {
          "label": "定員",
          "value": "ロウリュキャンプ各35名、展望サウナ12名"
        }
      ]
    }
  ],
  "action": "1月9日（土）と23日（土）のどちらかを決め、入館したらまず3階「アタミリビング」のインフォメーションで参加を申し込む。15:00の展望サウナの回は女性（9日）か男性（23日）のみで、12名と少ないため最優先で受付する。1月5日・6日は休館",
  "caution": "時間割・定員・出演者は変更になる場合があります。入館料は公式の料金ページで確かめてください。この記事の「Special Guest Aufguss」の内容は、ATAMI BAY RESORT KORAKUENの公式ページにもとづき、出演者の入賞歴など公式ページに載っている詳細はここでは省いています。",
  "sources": [
    {
      "label": "ATAMI BAY RESORT KORAKUEN 公式 Fuuaトピックス「Special Guest Aufguss」（2027年1月9日・23日）",
      "url": "https://www.atamibayresort.com/fuua-topix-aufguss-event202701-1/"
    },
    {
      "label": "オーシャンスパ Fuua プレスリリース「展望サウナを12月20日にリニューアル」（PR TIMES、2026年12月3日配信）",
      "url": "https://prtimes.com/main/html/rd/p/000000046.000080835.html"
    },
    {
      "label": "オーシャンスパ Fuua 公式施設ページ（休館日）",
      "url": "https://www.atamibayresort.com/fuua/"
    }
  ],
  "sourcesCheckedAt": "2026-12-29",
  "heroAlt": "熱海 オーシャンスパ Fuuaの2027年1月のSpecial Guest Aufguss開催を伝えるタイトルカード"
},
{
  "slug": "aichi-spa-newyear-hours-2027",
  "searchTitle": "愛知の温浴施設の年末年始の営業時間と料金2026-27｜安城コロナの湯は12月26日〜1月5日、大人1,300円",
  "status": "published",
  "category": "event",
  "title": "元日14時から大大ビンゴ大会！ 名古屋・愛知の年末年始サウナ、安城と半田のコロナの湯は毎朝7時スタート",
  "lead": "愛知のサウナ・温浴施設の公式告知を確かめたところ、安城コロナの湯は12月26日〜1月5日が朝7時〜翌1時の営業で土日祝料金（大人1,300円）、半田コロナの湯は12月27日〜1月3日が朝7時〜23時でシーズン料金（大人1,100円）です。竜泉寺の湯 名古屋守山本店は年末年始も休まず営業、ウェルビー全店は12月26日〜1月3日にサウナが土日祝料金になります。公式サイトの告知にもとづき、料金と営業時間を表にまとめました。",
  "publishedAt": "2026-12-29",
  "updatedAt": "2026-12-29",
  "prefecture": "愛知県",
  "facilityIds": [
    "manual-aichi-korona-anjo",
    "manual-aichi-corona-handa",
    "manual-aichi-ryusenji-moriyama",
    "manual-aichi-okazaki-rakunoyu",
    "manual-aichi-wellbe-sakae",
    "manual-aichi-wellbe-imaike"
  ],
  "points": [
    "安城コロナの湯は12月26日（土）〜1月5日（火）が土日祝料金で、入泉は一般1,300円・会員1,200円・小人500円。営業は毎日7:00〜翌1:00",
    "半田コロナの湯は12月27日（日）〜1月3日（日）がシーズン料金で、入泉は一般1,100円・会員1,000円・小人450円。営業は7:00〜23:00",
    "竜泉寺の湯 名古屋守山本店は12月26日〜1月4日が特別料金で、大人入館料1,050円・朝風呂950円・岩盤浴900円。年末年始も休まず営業すると案内",
    "おかざき楽の湯は12月26日〜1月5日がシーズン料金で、大人は一般1,200円・会員1,100円。元日14:00から1階休憩所で大大ビンゴ大会を開く",
    "ウェルビー全店は12月26日〜1月3日のサウナ料金が土日祝・特定日料金。栄店は2時間2,500円、今池店は2時間2,300円（ウェルビーの料金表の表記による）"
  ],
  "body": [
    {
      "type": "p",
      "text": "名古屋・愛知で年末年始にサウナへ行くなら、まず確かめたいのは「いつから料金が上がるか」と「何時から開くか」です。安城コロナの湯は2026年12月26日（土）から2027年1月5日（火）まで毎日朝7時から翌1時まで営業し、入泉料は土日祝料金の一般1,300円になります。半田コロナの湯は12月27日（日）から1月3日（日）まで朝7時〜23時の営業で、入泉料は一般1,100円です。2026年12月29日に各施設の公式サイトの告知を開いて確かめた内容を、料金・営業・注意に分けて整理します。"
    },
    {
      "type": "h2",
      "text": "コロナの湯は安城・半田とも朝7時から。閉店時間が違う"
    },
    {
      "type": "p",
      "text": "コロナワールドの公式サイトには、安城コロナの湯が12月16日付、半田コロナの湯が同じく12月16日付で年末年始の営業時間のお知らせを載せています（告知は画像で掲載）。安城は12月26日（土）〜1月5日（火）が土日祝料金で、入泉コースは一般1,300円・会員1,200円・小人500円、入泉とプレミアムラウンジをあわせた全館ご利用コースは一般2,300円・会員2,100円・小人1,000円です。営業は期間中ずっと開店7:00〜閉店翌1:00です。半田は12月27日（日）〜1月3日（日）がシーズン料金で、入泉料は大人が一般1,100円・会員1,000円、小人450円、岩盤浴は大人が一般500円・会員400円、小人400円です。営業は期間中ずっと開店7:00〜閉店23:00で、安城より2時間早く閉まります。両店とも期間中は定例イベントを休みます。"
    },
    {
      "type": "table",
      "caption": "愛知のサウナ・温浴施設6軒の年末年始（各施設の公式サイトの告知、2026年12月29日確認）",
      "head": [
        "施設名",
        "大晦日（12月31日）",
        "元日（1月1日）",
        "1月2日・3日",
        "料金や注意"
      ],
      "rows": [
        [
          "安城コロナの湯（安城市）",
          "7:00〜翌1:00",
          "7:00〜翌1:00",
          "7:00〜翌1:00",
          "12月26日〜1月5日は土日祝料金。入泉は一般1,300円・会員1,200円・小人500円。回数券と周遊クーポンは平日との差額200円"
        ],
        [
          "半田コロナの湯（半田市）",
          "7:00〜23:00",
          "7:00〜23:00",
          "7:00〜23:00",
          "12月27日〜1月3日はシーズン料金。入泉は一般1,100円・会員1,000円・小人450円。回数券は休日との差額100円"
        ],
        [
          "竜泉寺の湯 名古屋守山本店（名古屋市守山区）",
          "通常6:00〜翌2:30（最終受付1:45）",
          "通常6:00〜翌2:30（最終受付1:45）",
          "通常6:00〜翌2:30（最終受付1:45）",
          "12月26日〜1月4日は特別料金。大人入館料1,050円・朝風呂950円・岩盤浴900円・小学生500円・幼児無料。「年末年始も休まず営業」と案内"
        ],
        [
          "おかざき楽の湯（岡崎市）",
          "9:00〜21:00",
          "通常9:00〜23:00（最終受付22:30）。14:00から大大ビンゴ大会",
          "通常9:00〜23:00（最終受付22:30）",
          "12月26日〜1月5日はシーズン料金。大人は一般1,200円・会員1,100円、小学生400円、幼児200円"
        ],
        [
          "ウェルビー栄（名古屋市中区）",
          "告知に記載なし",
          "告知に記載なし",
          "告知に記載なし",
          "12月26日〜1月3日はサウナが土日祝・特定日料金。入館2時間2,500円、1時間追加ごと500円、最大4,500円、ナイト2時間3,000円"
        ],
        [
          "ウェルビー今池（名古屋市千種区）",
          "告知に記載なし",
          "告知に記載なし",
          "告知に記載なし",
          "12月26日〜1月3日はサウナが土日祝・特定日料金。1時間1,800円・2時間2,300円・3時間2,800円・フリー3,800円"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "竜泉寺の湯 名古屋守山本店は12月26日〜1月4日が特別料金"
    },
    {
      "type": "p",
      "text": "竜泉寺の湯 名古屋守山本店の公式サイトは、12月25日付のお知らせで「年末年始特定日料金」を告知しています。期間は2026年12月26日（土）〜2027年1月4日（月）で、朝風呂が950円、大人入館料が1,050円、岩盤浴が900円、小学生が500円、幼児は無料です。宿泊は、ベッドが4,200円、リクライナーが4,000円です。告知には「年末年始も休まず営業いたします」とあり、営業日は通常どおり確保されています。公式サイトの通常の営業時間は朝6:00〜深夜2:30（最終受付1:45）です。"
    },
    {
      "type": "h2",
      "text": "おかざき楽の湯は12月26日から1月5日まで。元日はビンゴ大会"
    },
    {
      "type": "p",
      "text": "おかざき楽の湯の公式サイトに載る12月26日付の告知では、年末年始のシーズン料金期間は2026年12月26日（土）〜2027年1月5日（火）です。入泉料は、大人（中学生以上）が会員1,100円・一般1,200円、小学生が400円、幼児（4歳〜小学生未満）が200円で、小学生の入浴には同性の中学生以上の同伴が必要です。告知は年末年始の混雑を予想しています。営業は年中無休で、通常は全日9:00〜23:00（最終受付22:30）、12月31日（大晦日）だけ21時までです。また2027年1月は、2007年1月のオープンから20年となるため「20周年祭」を開き、元日（1月1日・金）と1月31日（日）の14:00から1階休憩所で大大ビンゴ大会を行います。参加費はビンゴカード1枚500円で、入泉回数券1枚ならカード2枚と交換できます。"
    },
    {
      "type": "h2",
      "text": "ウェルビーは全店でサウナ料金が土日祝扱い。栄と今池の金額"
    },
    {
      "type": "p",
      "text": "ウェルビーは公式サイトの「【年末年始】特別料金のご案内」で、2026年12月26日（土）〜2027年1月3日（日）の期間中、全店舗のサウナ料金を土日祝・特定日料金にすると告知しています。栄店の女性専用エリアと「Forest House」も対象です。栄店は平日が入館2時間2,000円・最大4,000円・ナイト2時間2,500円のところ、期間中は（料金表の土日祝・特定日の列の表記によると）2時間2,500円・最大4,500円・ナイト2時間3,000円で、1時間追加ごとの500円は変わりません。今池店は平日が1時間1,500円・2時間2,000円・3時間2,500円・フリー3,500円のところ、期間中は（同じく料金表の土日祝・特定日の列の表記によると）1時間1,800円・2時間2,300円・3時間2,800円・フリー3,800円です。営業時間は告知に書かれていないため、大晦日・元日の入館できる時間は各店の案内で確かめてください。"
    },
    {
      "type": "factbox",
      "title": "愛知の年末年始の要点（公式サイトの告知から）",
      "rows": [
        {
          "label": "朝7時から入れる",
          "value": "安城コロナの湯（〜翌1:00）と半田コロナの湯（〜23:00）。期間中は毎日同じ時間"
        },
        {
          "label": "特別料金の期間",
          "value": "安城・おかざき楽の湯は12月26日〜1月5日、竜泉寺の湯 守山は12月26日〜1月4日、ウェルビー全店は12月26日〜1月3日、半田は12月27日〜1月3日"
        },
        {
          "label": "元日の催し",
          "value": "おかざき楽の湯が14:00から大大ビンゴ大会（カード1枚500円）"
        },
        {
          "label": "通常の営業時間",
          "value": "おかざき楽の湯は9:00〜23:00（最終受付22:30）で大晦日のみ21時まで。竜泉寺の湯 守山は6:00〜翌2:30（最終受付1:45）。ウェルビー栄・今池は年末年始の営業時間の記載なし"
        }
      ]
    }
  ],
  "action": "朝7時から入るなら安城か半田のコロナの湯で、閉店は安城が翌1時、半田が23時。年末年始は各施設の告知で特別料金・土日祝料金とされているため、回数券やクーポンは差額の有無を告知で確かめてから使う。おかざき楽の湯は大晦日だけ21時までなので夜に行くときは注意する。ウェルビーは営業時間の案内を見てから行く",
  "caution": "料金・営業時間は各施設の告知にもとづき、変更される場合があります。コロナの湯2店の告知は画像で、年の記載は2026年12月16日の更新日と曜日の並びから2026年末〜2027年始と判断しています。竜泉寺の湯 守山の営業時間は公式サイト共通の表示で、年末年始に変わらないかは公式で確認してください。ウェルビーの大晦日と元日の営業時間は告知に書かれていないため、この記事では載せていません。",
  "sources": [
    {
      "label": "コロナワールド 公式サイト「安城コロナの湯 年末年始営業時間のお知らせ」（2026年12月16日）",
      "url": "https://www.korona.co.jp/onsen/important/anj/29"
    },
    {
      "label": "コロナワールド 公式サイト「コロナの湯半田店 年末年始営業時間のお知らせ」（2026年12月16日）",
      "url": "https://www.korona.co.jp/onsen/important/han/27"
    },
    {
      "label": "竜泉寺の湯 名古屋守山本店 公式サイト「年末年始特定日料金のお知らせ」（2026年12月25日）",
      "url": "https://www.ryusenjinoyu.com/moriyama/information/%e3%80%90%e5%b9%b4%e6%9c%ab%e5%b9%b4%e5%a7%8b%e7%89%b9%e5%ae%9a%e6%97%a5%e6%96%99%e9%87%91%e3%81%ae%e3%81%8a%e7%9f%a5%e3%82%89%e3%81%9b%e3%80%91-2/"
    },
    {
      "label": "おかざき楽の湯 公式サイト トップページ（お知らせ欄のシーズン料金・20周年祭、営業案内・料金欄の営業時間。2026年12月29日確認）",
      "url": "https://rakunoyu.com/okazaki/"
    },
    {
      "label": "ウェルビー 公式サイト「【年末年始】特別料金のご案内」",
      "url": "https://www.wellbe.co.jp/archives/all/3092/"
    }
  ],
  "sourcesCheckedAt": "2026-12-29",
  "heroAlt": "名古屋・愛知のサウナ・温浴施設の2026年から2027年の年末年始の料金と営業時間を伝えるタイトルカード"
},
{
  "slug": "tokyo-spa-sauna-newyear-hours-2027",
  "searchTitle": "東京のサウナ・スーパー銭湯の年末年始営業時間2026-27｜元日も開く9施設",
  "status": "published",
  "category": "event",
  "title": "大晦日の夜、帰らなくていいサウナが5つもある！ 東京の年末年始は豊洲・町田が24時間、元日は9施設が営業",
  "lead": "東京のサウナ・スーパー銭湯13施設の公式告知を確かめたところ、大晦日の夜に日付をまたいで入れるのは東京豊洲 万葉倶楽部とサウナ東京（ともに24時間）、RAKU SPA Station 府中（翌朝8時まで。深夜1〜6時は浴槽清掃で入浴不可）、スパ ラクーア（翌朝9時まで）、万葉の湯 町田の5施設です。元日の朝は、24時間営業の施設が止まらず、府中の朝風呂が6時から、京王高尾山温泉が7時から入れます。2026年12月29日時点の公式告知を表にまとめました。",
  "publishedAt": "2026-12-29",
  "updatedAt": "2026-12-29",
  "prefecture": "東京都",
  "facilityIds": [
    "manual-tokyo-manyo-toyosu",
    "si-tokyo-1757",
    "si-tokyo-67270",
    "manual-tokyo-rakuspa-fuchu",
    "manual-tokyo-rakuspa-musashikoganei",
    "si-5454",
    "manual-tokyo-gokurakuyu-tama",
    "manual-tokyo-keio-takaosan",
    "manual-tokyo-ofuronosama-hanakoganei",
    "manual-tokyo-ofuronosama-tama",
    "si-2031",
    "manual-tokyo-manyo-machida",
    "st-tokyo-524"
  ],
  "points": [
    "大晦日（12月31日・木）に日付をまたいで入れるのは、東京豊洲 万葉倶楽部・サウナ東京・万葉の湯 町田（いずれも24時間）、RAKU SPA Station 府中（10:00〜翌8:00）、スパ ラクーア（11:00〜翌9:00）の5施設",
    "元日（1月1日・金）に営業が確かめられたのは9施設。京王高尾山温泉は7:00〜22:30、府中は朝風呂6:00〜8:00のあと10:00〜翌8:00（深夜1時〜6時は浴槽清掃で入浴不可、1時以降の滞在は追加2,300円）、豊洲・サウナ東京・町田は24時間営業",
    "おふろの王様は12月31日に早く閉まる。花小金井・多摩百草・志木・和光は入館受付22:00・閉館23:00、大井町は受付23:00・閉館24:00。特別料金は12月26日〜1月4日",
    "RAKU SPA 3店と極楽湯 多摩センターは12月19日〜1月3日がシーズン料金で、土日祝料金に武蔵小金井・神田は110円、府中・多摩センターは100円を足す。万葉倶楽部 豊洲は今年は特別期間を設けていない",
    "スパ ラクーアの1月1日〜3日の営業時間と料金区分は、2026年12月29日時点の公式ページでは未掲載。12月31日は料金区分D（大人4,700円）で、ナイト料金は対象外"
  ],
  "body": [
    {
      "type": "p",
      "text": "東京でサウナ・スーパー銭湯の年末年始を過ごすなら、最初に決めたいのは「大晦日の夜をどこで越すか」と「元日の朝にどこへ行くか」の2点です。東京豊洲 万葉倶楽部とサウナ東京は年末年始も24時間営業で、RAKU SPA Station 府中は12月31日の10時から翌朝8時まで、スパ ラクーアは11時から翌朝9時まで開いています。2026年12月29日に各施設の公式サイトの告知を開いて確かめた内容を、大晦日・元日・1月2日〜3日の営業と、特別料金・最終受付の注意に分けて整理します。銭湯組合に加盟する街の銭湯は、別の記事「東京の銭湯の年末年始営業」で扱っています。"
    },
    {
      "type": "h2",
      "text": "13施設の年末年始営業と料金の早見表"
    },
    {
      "type": "p",
      "text": "サウナ専門店とスーパー銭湯の年末年始は、「休まず営業」「営業時間の短縮」「特別料金」の3つが重なります。公式の告知に書かれた日と時間だけを載せ、書かれていない日は「公式で未確認」としました。1月2日と3日で内容が同じ施設は1つにまとめ、違うときは分けて書いています。"
    },
    {
      "type": "table",
      "caption": "東京のサウナ・スーパー銭湯13施設の年末年始営業（各施設の公式サイトの告知、2026年12月29日確認）",
      "head": [
        "施設名",
        "大晦日（12月31日）",
        "元日（1月1日）",
        "1月2日・3日",
        "特別料金など"
      ],
      "rows": [
        [
          "東京豊洲 万葉倶楽部（江東区）",
          "24時間営業",
          "24時間営業",
          "24時間営業",
          "「今年の年末年始は特別期間を設けていない」と告知。5階ビュッフェは12月28日〜1月3日、大人3,680円"
        ],
        [
          "スパ ラクーア（文京区）",
          "11:00〜翌9:00（最終入館 翌8:00）",
          "公式で未確認（12月31日分は翌朝9:00まで）",
          "公式で未確認",
          "12月31日は料金区分D（大人4,700円）。ナイト料金は12月31日対象外。23:30からカウントダウン"
        ],
        [
          "サウナ東京（港区赤坂）",
          "24時間営業（朝7:45〜9:00は浴室清掃で利用不可）",
          "休まず24時間営業",
          "休まず24時間営業",
          "12月28日〜31日は特定日料金。1月1日以降の料金は公式で未確認"
        ],
        [
          "RAKU SPA Station 府中（府中市）",
          "10:00〜翌8:00（朝風呂 6:00〜8:00）",
          "10:00〜翌8:00（朝風呂 6:00〜8:00）",
          "1月2日 10:00〜翌8:00／1月3日 10:00〜深夜1:00（朝風呂は両日6:00〜8:00）",
          "12月19日〜1月3日はシーズン料金（土日祝料金＋100円）。深夜1時以降の滞在は追加2,300円"
        ],
        [
          "RAKU SPA Station 武蔵小金井（小金井市）",
          "休まず営業（年末年始の時間は告知に記載なし）",
          "休まず営業。1月1日〜3日は毎日朝風呂",
          "休まず営業。毎日朝風呂",
          "12月19日〜1月3日は土日祝料金＋110円。回数券は追加料金なし"
        ],
        [
          "RAKU SPA 1010 神田（千代田区）",
          "休まず営業（時間は公式で未確認）",
          "休まず営業",
          "休まず営業",
          "12月19日〜1月3日は土日祝料金＋110円。12月26日〜31日のオーバーナイトは＋2,500円。銭湯コースは通常料金"
        ],
        [
          "極楽湯 多摩センター店（多摩市）",
          "休まず営業",
          "休まず営業（12月30日〜1月3日は毎日朝風呂）",
          "休まず営業（毎日朝風呂）",
          "12月19日〜1月3日は曜日に関わらず土日祝料金＋100円"
        ],
        [
          "京王高尾山温泉（八王子市）",
          "8:00〜22:00（最終入館 21:15）",
          "7:00〜22:30（最終入館 21:45）",
          "1月2日 8:00〜22:30（最終入館 21:45）／1月3日は公式で未確認",
          "12月29日〜1月3日は繁忙期料金。混雑時は入館制限の場合あり"
        ],
        [
          "おふろの王様 花小金井店（小平市）",
          "入館受付22:00・閉館23:00",
          "営業（時間は公式で未確認）。2階は温癒ラウンジ利用者専用",
          "営業（時間は公式で未確認）。2階は同じ",
          "12月26日〜1月4日は土日祝料金（一般1,320円・会員1,250円）"
        ],
        [
          "おふろの王様 多摩百草店（多摩市）",
          "入館受付22:00・閉店23:00",
          "公式で未確認",
          "公式で未確認",
          "12月26日〜1月4日は特別料金（一般1,130円・会員1,050円）"
        ],
        [
          "おふろの王様 大井町店（品川区）",
          "入館受付23:00・閉店24:00",
          "公式で未確認",
          "公式で未確認",
          "12月26日〜1月4日は大人2,050円。2027年1月12日からリニューアル休館"
        ],
        [
          "東京・湯河原温泉 万葉の湯 町田（町田市）",
          "24時間営業。21:00〜深夜1:00に年越しそば販売（数量限定）",
          "24時間営業",
          "24時間営業",
          "料金の変更は告知に記載なし。12月29日〜1月3日に特別優待券を配布"
        ],
        [
          "サウナ&カプセル サンフラワー（豊島区巣鴨）",
          "公式で未確認",
          "公式で未確認",
          "公式で未確認",
          "カプセルホテルのみ12月30日〜1月3日が年末年始特定日料金。サウナ料金は通常どおり"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "大晦日に年を越せる施設：豊洲・サウナ東京・町田は24時間、府中は翌8時まで"
    },
    {
      "type": "p",
      "text": "12月31日の夜に日付をまたいで入れることが公式告知で確かめられたのは5施設です。東京豊洲 万葉倶楽部は「年末年始も24時間営業いたします」と告知し、サウナ東京は「年末年始も休まず24時間営業」、万葉の湯 町田も公式トップで年中無休の24時間営業と案内しています。RAKU SPA Station 府中は12月30日〜1月2日の営業時間が10:00〜翌朝8:00で、12月31日も同じです。スパ ラクーアは12月31日が11:00〜翌9:00で、最終入館は翌朝8:00、浴室は翌朝8:30（露天風呂は7:30）までです。"
    },
    {
      "type": "p",
      "text": "年越しの催しも確かめられました。スパ ラクーアは12月31日の23時30分から、スパ館内5階の「THE BAR」でカウントダウンイベントを開きます（申込・予約不要、THE BARは深夜2時まで営業）。万葉の湯 町田は12月31日の21時から深夜1時まで、5階のお食事処で年越しそばを数量限定で販売します。サウナ東京は朝7:45〜9:00が浴室の清掃で、浴室とサウナを使えない時間（館内には滞在できる）があるため、元日の朝いちばんに入りたい人は9時以降に動くのが確実です。府中も深夜1時から早朝6時は浴槽清掃でお風呂とサウナを使えません。"
    },
    {
      "type": "h2",
      "text": "元日の朝から入れる施設：高尾山は7時、府中の朝風呂は6時"
    },
    {
      "type": "p",
      "text": "1月1日の朝に早く入れるのは、京王高尾山温泉（温浴施設は7:00開始、最終入館21:45、22:30まで）と、府中の朝風呂（6:00〜8:00）です。高尾山温泉の告知は、12月29日〜1月3日の日別の時間表で、1月1日だけ他の日より1時間早い7時開始としています。ただし告知には年の記載がなく、曜日（12月31日が木曜、1月1日が金曜）が2026年末〜2027年始と一致することから読んでいます。極楽湯 多摩センターは12月30日〜1月3日、RAKU SPA Station 武蔵小金井は1月1日〜3日、府中は12月30日〜1月3日の各日に朝風呂を実施します。24時間営業の豊洲・サウナ東京・万葉の湯 町田は、元日も止まらず初風呂に入れます。1月1日〜4日の朝6時から10時には、町田が5階お食事処で「お正月朝食ビュッフェ」を行います。"
    },
    {
      "type": "h2",
      "text": "大晦日に早く閉まる施設と、年始に休む施設の確かめ方"
    },
    {
      "type": "p",
      "text": "大晦日に早く閉まるのが、おふろの王様の各店です。公式の告知（2026年12月7日掲載）は、12月31日の営業時間が通常と異なるとし、花小金井・多摩百草・志木・和光は入館の受付が22:00、閉館が23:00、大井町は受付23:00・閉館24:00と表で示しています。花小金井の告知は、12月31日は食事処「王寿庵」が最終受付21:30・22:00まで、岩盤浴が最終受付21:00・22:00までと案内しています。高尾山温泉も12月31日は温浴施設の最終入館が21:15、22:00までで、翌日の元日より30分短くなります。"
    },
    {
      "type": "p",
      "text": "年始に休むと告知した施設は、今回の13施設では確かめられませんでした。ただし、1月に入ってからの休みは別に決まっています。おふろの王様 大井町店は、2027年1月12日からリニューアルのため休館（4月上旬まで）と告知しています。東京豊洲 万葉倶楽部は公式トップで1月13日を臨時休館日としています。年始の初風呂を予定する日が1月中旬に近い場合は、各施設のお知らせで休館日を確かめてから動いてください。"
    },
    {
      "type": "h2",
      "text": "特別料金の期間と、入館前に確かめたい注意"
    },
    {
      "type": "p",
      "text": "料金の上乗せ期間は施設ごとに違います。RAKU SPAの3店（府中・武蔵小金井・神田）は12月19日〜1月3日、極楽湯 多摩センターも同じ期間で、期間中は曜日に関わらず土日祝料金になります。上乗せは武蔵小金井・神田が110円、府中・多摩センターが100円です。回数券と招待券、株主優待券は追加料金なしで使え、各種優待券は上乗せの対象です。神田は12月26日〜31日のオーバーナイトが＋2,500円で、銭湯コースは通常料金のままです。おふろの王様は12月26日〜1月4日が特別料金で、大人の入館料は志木1,100円、和光1,300円、花小金井は一般1,320円・会員1,250円、多摩百草は一般1,130円・会員1,050円、大井町は2,050円です。花小金井は1月1日〜3日、2階を温癒ラウンジの利用者専用とし、ラウンジ利用料は入館料とは別に800円（中学生以上）です。"
    },
    {
      "type": "p",
      "text": "未成年や混雑にも注意が要ります。府中は23時以降、18歳未満のお客様のみでの利用を断っています。高尾山温泉は混雑状況により入館制限を行う場合があると告知しています。スパ ラクーアは12月31日にナイト料金（19時以降）が対象外になるため、夜に入る場合は通常の夜割より高くなる点に気をつけてください。サンフラワー（巣鴨）は12月30日〜1月3日のカプセルホテルのみ特定日料金（一般ルームは会員5,200円・一般5,900円）で、サウナの利用料金は通常どおりです。"
    },
    {
      "type": "factbox",
      "title": "東京のサウナ・スーパー銭湯の年末年始の要点（公式サイトの告知から）",
      "rows": [
        {
          "label": "大晦日に年を越せる",
          "value": "東京豊洲 万葉倶楽部・サウナ東京・万葉の湯 町田（24時間）、府中（翌8時）、スパ ラクーア（翌9時）"
        },
        {
          "label": "元日の朝に早い",
          "value": "高尾山温泉は7:00、府中の朝風呂は6:00〜8:00、24時間営業の3施設は元日も営業"
        },
        {
          "label": "大晦日に早く閉まる",
          "value": "おふろの王様は入館22:00・閉館23:00（大井町は23:00・24:00）、高尾山温泉は22:00閉館"
        },
        {
          "label": "料金が上がる期間",
          "value": "RAKU SPA 3店と極楽湯 多摩センターは12月19日〜1月3日、おふろの王様は12月26日〜1月4日、サウナ東京は12月28日〜31日"
        }
      ]
    }
  ],
  "action": "大晦日の夜に年を越すなら、豊洲・サウナ東京・町田（24時間）、府中（翌8時）、スパ ラクーア（翌9時）から選ぶ。おふろの王様は12月31日の入館が22時までなので夜遅くは避ける。元日の朝いちばんは高尾山温泉（7時）か府中の朝風呂（6時）。公式で未確認と書いた日は、行く前に各施設のお知らせを開いて確かめる",
  "caution": "営業時間・料金は各施設の告知にもとづき、変更される場合があります。おふろの王様・極楽湯・RAKU SPA・サウナ東京・万葉の湯 町田の告知は一部が画像またはPDFで、画像の文字を読み取って記載しました。府中の営業時間のPDFと高尾山温泉の時間表は告知本文に年の記載がなく、曜日（12月31日が木曜、1月1日が金曜）が2026年末〜2027年始と一致することから判断しています（府中は同店の別の告知で2026年12月19日〜2027年1月3日のシーズン料金を確認）。高尾山温泉の12月30日と1月3日の行は公式ページで読み取れなかったため載せていません。スパ ラクーアの2027年1月分のカレンダーは12月29日時点で未掲載でした。訪問前に各施設の公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "東京豊洲 万葉倶楽部 公式サイト「年末年始も休まず24時間営業いたします」（2026年12月10日）",
      "url": "https://tokyo-toyosu.manyo.co.jp/info2026-27/"
    },
    {
      "label": "東京ドーム スパ ラクーア 公式サイト「営業時間・料金」（2026年12月6日更新）",
      "url": "https://www.tokyo-dome.co.jp/spa/schedule-price"
    },
    {
      "label": "東京ドーム スパ ラクーア 公式サイト「年末年始はスパ ラクーアへ！カウントダウンイベント開催」",
      "url": "https://www.tokyo-dome.co.jp/spa/event/9550"
    },
    {
      "label": "サウナ東京 公式サイト「年末年始の営業について」（2026年12月5日）",
      "url": "https://sauna-tokyo.jp/blog/archives/news/%e3%80%90%e5%b9%b4%e6%9c%ab%e5%b9%b4%e5%a7%8b%e3%81%ae%e5%96%b6%e6%a5%ad%e3%81%ab%e3%81%a4%e3%81%84%e3%81%a6%e3%80%91"
    },
    {
      "label": "RAKU SPA Station 府中 公式サイト「年末年始 営業時間のお知らせ」（PDF）",
      "url": "https://rakuspa.com/cms/wp-content/uploads/2026/12/fbb854b5535a227ccfef85e0c221cae7.pdf"
    },
    {
      "label": "RAKU SPA Station 武蔵小金井 公式サイト「12/19〜1/3 シーズン料金のお知らせ」（2026年12月2日）",
      "url": "https://rakuspa.com/musashi/news/15567/"
    },
    {
      "label": "RAKU SPA 1010 神田 公式サイト「【12月19日〜1月3日】シーズン料金のお知らせ」（2026年12月7日）",
      "url": "https://rakuspa.com/kanda/news/15601/"
    },
    {
      "label": "極楽湯 公式サイト 多摩センター店（シーズン料金のお知らせ 2026/12/19〜2027/01/03）",
      "url": "https://www.gokurakuyu.ne.jp/tempo/tamacenter/"
    },
    {
      "label": "京王高尾山温泉 公式サイト（年末年始の営業時間表）",
      "url": "https://www.takaosan-onsen.jp/"
    },
    {
      "label": "おふろの王様 公式サイト「2026年末-2027年始期間の特別料金のご案内」（2026年12月7日）",
      "url": "https://www.ousama2603.com/news/700/"
    },
    {
      "label": "おふろの王様 花小金井店 公式サイト「年末年始 営業のお知らせ」（2026年12月27日）",
      "url": "https://www.ousama2603.com/news/727/"
    },
    {
      "label": "東京・湯河原温泉 万葉の湯 町田 公式サイト「年末年始イベント情報」（2026年12月28日）",
      "url": "https://manyo.co.jp/machida/event2026-2027/"
    },
    {
      "label": "サウナ&カプセル サンフラワー 公式サイト「年末年始特定日期間のご案内」（2026年12月24日）",
      "url": "https://www.sunflower-capsule.com/nenmatsunenshi2026/"
    }
  ],
  "sourcesCheckedAt": "2026-12-29",
  "heroAlt": "東京のサウナ・スーパー銭湯の2026年から2027年の年末年始の営業時間と元日に開く施設を伝えるタイトルカード"
},
{
  "slug": "saitama-spa-sauna-newyear-hours-2027",
  "searchTitle": "埼玉のサウナ・スーパー銭湯の年末年始営業時間2026-27｜元日も開く8施設",
  "status": "published",
  "category": "event",
  "title": "カウントダウンアウフグースで年越し！ 埼玉のサウナは元日8施設が営業、でも大晦日21時に閉まる店も",
  "lead": "埼玉のサウナ・スーパー銭湯11施設の公式告知を確かめたところ、大晦日（12月31日）の夜に日付をまたいで入れるのは、おふろcafé ハレニワの湯（翌朝9時まで）、極楽湯の上尾・和光（通常時間のとおりなら翌2時まで）、竜泉寺の湯 草加谷塚店（通常時間のとおりなら深夜2時まで）などです。極楽湯と竜泉寺の湯は告知に時間変更の記載がなく、通常の営業時間を当てはめています。元日（1月1日）も営業するのは8施設で、西武秩父駅前温泉 祭の湯は元日の朝6時から朝風呂、小江戸温泉KASHIBAは10時から22時までです。2026年12月29日時点の公式告知を表にまとめました。",
  "publishedAt": "2026-12-29",
  "updatedAt": "2026-12-29",
  "prefecture": "埼玉県",
  "facilityIds": [
    "st-saitama-4934",
    "si-1459",
    "si-saitama-79480",
    "si-saitama-1545",
    "si-1521",
    "st-saitama-4691",
    "si-saitama-1346",
    "st-saitama-1698",
    "si-1606",
    "si-1554",
    "si-saitama-12586"
  ],
  "points": [
    "元日（1月1日・金）に営業が確かめられたのは8施設。祭の湯は10:00〜21:00（朝風呂は6:00〜9:00）、小江戸温泉KASHIBAの湯処は10:00〜22:00（最終受付21:00）、ほかは休まず営業と告知",
    "大晦日（12月31日・木）の夜に日付をまたぐのは、ハレニワの湯（10:00〜翌9:00）、竜泉寺の湯 草加谷塚店（通常6:00〜深夜2:00）、朝霞サウナ 和（25:00閉店、カウントダウンアウフグース）など",
    "大晦日に早く閉まるのは、祭の湯（21:00閉館、最終受付20:30）、おふろの王様 志木・和光（入館受付22:00・閉館23:00）、KASHIBA（湯処22:00、最終受付21:00）",
    "極楽湯の上尾・和光・ロイヤル川口は12月26日（川口・和光は12月19日）〜1月3日が土日祝料金に加算。上尾・和光は＋100円、川口は大人＋80円・子ども＋100円で、毎日朝風呂は12月30日〜1月3日",
    "オーパークおごせは12月26日〜1月3日が特別料金（大人2,180円・小学生980円）、竜泉寺の湯 草加谷塚店は12月26日〜1月4日が特定料金（大人入館1,200円・朝風呂1,080円）"
  ],
  "body": [
    {
      "type": "p",
      "text": "埼玉でサウナ・スーパー銭湯の年末年始を過ごすなら、最初に確かめたいのは「大晦日の夜に何時まで入れるか」と「元日に開くか」の2点です。ハレニワの湯は年末年始も休まず23時間営業で、毎日10時から翌朝9時まで開いています。極楽湯の上尾店・和光店・ロイヤル川口店は「年末年始も休まず営業」と告知し、12月30日〜1月3日は毎日朝風呂を行います。一方、西武秩父駅前温泉 祭の湯は大晦日と元日が21時閉館、おふろの王様は大晦日の入館が22時までです。2026年12月29日に各施設の公式サイトの告知を開いて確かめた内容を、営業・料金・注意に分けて整理します。"
    },
    {
      "type": "h2",
      "text": "11施設の年末年始営業と料金の早見表"
    },
    {
      "type": "p",
      "text": "公式の告知に書かれた日と時間だけを載せ、書かれていない日は「公式で未確認」としました。極楽湯のように年末年始の専用時間を告知していない施設は、通常の営業時間を参考として記し、告知に変更の記載がないことを添えています。おふろcafé utataneの年末年始は、別の記事「おふろcafe utataneの年末年始イベント」にまとめています。"
    },
    {
      "type": "table",
      "caption": "埼玉のサウナ・スーパー銭湯11施設の年末年始営業（各施設の公式サイトの告知、2026年12月29日確認）",
      "head": [
        "施設名",
        "大晦日（12月31日）",
        "元日（1月1日）",
        "1月2日・3日",
        "特別料金など"
      ],
      "rows": [
        [
          "西武秩父駅前温泉 祭の湯（秩父市）",
          "10:00〜21:00（最終受付20:30）",
          "10:00〜21:00（最終受付20:30）。朝風呂6:00〜9:00（最終受付8:30）",
          "10:00〜22:00（最終受付21:30）。朝風呂6:00〜9:00",
          "温泉エリアは土休日料金（告知は期間の日付を明記せず）"
        ],
        [
          "オーパークおごせ（越生町）",
          "休まず営業（時間は公式で未確認）",
          "休まず営業",
          "休まず営業",
          "12月26日〜1月3日は特別料金。日帰り入館は大人2,180円・小学生980円・未就学480円"
        ],
        [
          "朝霞サウナ 和（朝霞市）",
          "25:00（翌1時）閉店。カウントダウンアウフグースを開催",
          "公式で未確認",
          "公式で未確認",
          "12月27日〜1月3日は土日祝日と同じ料金体系で、延長料金に上限なし"
        ],
        [
          "竜泉寺の湯 草加谷塚店（草加市）",
          "休まず営業（通常6:00〜深夜2:00、最終受付1:30）",
          "休まず営業",
          "休まず営業",
          "12月26日〜1月4日は特定料金。大人入館1,200円・朝風呂1,080円・岩盤浴1,150円・小学生400円"
        ],
        [
          "おふろの王様 志木店（志木市）",
          "入館受付22:00・閉店23:00",
          "公式で未確認",
          "公式で未確認",
          "12月26日〜1月4日は特別料金。大人入館1,100円"
        ],
        [
          "おふろの王様 和光店（和光市）",
          "入館受付22:00・閉店23:00",
          "公式で未確認",
          "公式で未確認",
          "12月26日〜1月4日は特別料金。大人入館1,300円"
        ],
        [
          "おふろcafé ハレニワの湯（熊谷市）",
          "10:00〜翌9:00。22:00〜24:00に年越しカウントダウンライブ（参加無料）",
          "10:00〜翌9:00。6:30から新春朝熱波",
          "10:00〜翌9:00。餅つき14:00（無料・数量限定）",
          "12月26日〜1月3日はフリータイムが特別料金。子育てカードでの入館は不可"
        ],
        [
          "極楽湯 上尾店（上尾市）",
          "休まず営業（通常は9:00〜26:00、最終受付25:20。告知に変更の記載なし）",
          "休まず営業。朝風呂あり",
          "休まず営業。朝風呂あり",
          "12月26日〜1月3日は曜日に関わらず土日祝料金＋100円。12月30日〜1月3日は毎日朝風呂"
        ],
        [
          "極楽湯 和光店（和光市）",
          "休まず営業（通常は平日9:00〜26:00・土日祝7:00〜26:00。告知に変更の記載なし）",
          "休まず営業。朝風呂あり",
          "休まず営業。朝風呂あり",
          "告知PDFは12月19日〜1月3日に土日祝料金＋100円（公式ページの表示は12月26日から）。12月30日〜1月3日は毎日朝風呂"
        ],
        [
          "極楽湯 ロイヤル川口（川口市）",
          "休まず営業（通常は平日9:00〜25:00・土日祝6:00〜25:00。告知に変更の記載なし）",
          "休まず営業。朝風呂あり",
          "休まず営業。朝風呂あり",
          "12月19日〜1月3日は土日祝料金に大人＋80円・こども＋100円。12月30日〜1月3日は毎日朝風呂"
        ],
        [
          "小江戸温泉 KASHIBA（川越市）",
          "湯処10:00〜22:00（最終受付21:00）／岩盤浴10:00〜21:00（最終受付20:30）",
          "湯処10:00〜22:00（最終受付21:00）／岩盤浴10:00〜21:00（最終受付20:30）",
          "公式で未確認",
          "12月26日〜1月3日は特別期間料金。大人1,400円（岩盤浴なし1,100円）"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "大晦日に年を越せる施設：ハレニワの湯は翌9時、極楽湯は翌1〜2時まで"
    },
    {
      "type": "p",
      "text": "12月31日の夜に日付をまたいで入れることが公式の告知から確かめられたのは、ハレニワの湯、竜泉寺の湯 草加谷塚店、朝霞サウナ 和、極楽湯の3店です。ハレニワの湯は「年末年始は休まず23時間営業」と告知し、営業時間は10:00〜翌9:00です。大晦日の22時から24時には、1階で年越しカウントダウンライブがあり、参加費は無料です（ライブや餅つきの詳細は別の記事「おふろcafé ハレニワの湯の年末年始イベント」に整理しています）。朝霞サウナ 和は、12月27日〜1月3日に土日祝日と同じ料金体系で営業し、期間中は延長料金に上限がありません。12月31日はカウントダウンアウフグースを開き、閉店は25時（翌1時）です。"
    },
    {
      "type": "p",
      "text": "竜泉寺の湯 草加谷塚店は告知で「年末年始も休まず営業いたします」とし、営業時間の変更は書いていません。店舗情報の通常表記は、入浴6:00〜深夜2:00（最終受付深夜1:30）です。極楽湯の上尾店・和光店・ロイヤル川口店も、告知は「年末年始も休まず営業いたします」とだけ案内しています。通常の営業時間は上尾・和光が26時（翌2時）まで、川口が25時（翌1時）までなので、大晦日も同じなら日付をまたいで入れますが、年末年始だけの時間変更がないかは来館前に各店で確かめてください。"
    },
    {
      "type": "h2",
      "text": "元日の朝から入れる施設：祭の湯は6時から朝風呂、極楽湯は12月30日〜1月3日に毎日朝風呂"
    },
    {
      "type": "p",
      "text": "1月1日に早い時間から入りたいなら、祭の湯の朝風呂（6:00〜9:00、最終受付8:30）が確かめられた中では最も早い選択肢です。祭の湯は元日の温泉エリアを10:00〜21:00（最終受付20:30）とし、朝風呂は1月1日〜3日の3日間に設けています。極楽湯の上尾・和光・川口は12月30日〜1月3日に毎日朝風呂を実施するとし、時間は告知に書かれていません（通常の営業開始は土日祝で上尾・和光7時、川口6時）。ハレニワの湯は1月1日6:30から男性サウナ室で新春朝熱波があり、整理券なしの先着順です。小江戸温泉KASHIBAの湯処は元日が10:00〜22:00で、朝の早い時間は開きません。"
    },
    {
      "type": "h2",
      "text": "大晦日と元日に早く閉まる施設、年始に休む施設の確かめ方"
    },
    {
      "type": "p",
      "text": "祭の湯は12月31日と1月1日の閉館が21時で、1月2日・3日の22時より1時間早くなります。おふろの王様は志木・和光とも12月31日が入館受付22:00・閉店23:00で、告知は通常と時間が異なると明記しています。小江戸温泉KASHIBAは、12月31日と1月1日の営業時間を、湯処10:00〜22:00（最終受付21:00）、岩盤浴10:00〜21:00（最終受付20:30）、飲食「江戸の台所・十三里」11:00〜21:00（最終受付20:15・ラストオーダー20:30）に短縮するとお知らせ欄に掲載しています（掲載日の表示は2026年12月31日）。通常は湯処が10:00〜24:00（入館最終受付23:00）なので、2時間短くなります。"
    },
    {
      "type": "p",
      "text": "年始に休むと告知した施設は、今回の11施設の公式告知では確かめられませんでした。ただし、休みの有無が日付ごとに書かれていない施設もあるため、おふろの王様と朝霞サウナ 和、オーパークおごせは1月1日の時間を公式で確かめてから出かけると安心です。オーパークおごせの告知は2027年1月13日（水）・14日（木）を館内メンテナンスの休館日としており、1月上旬の営業には影響しません。"
    },
    {
      "type": "h2",
      "text": "特別料金の期間と、行く前の注意"
    },
    {
      "type": "p",
      "text": "料金が上がる期間は、極楽湯の和光・川口が12月19日から、上尾が12月26日から、いずれも1月3日までです。上乗せは、土日祝料金に上尾・和光が100円、川口が大人80円・こども100円です。招待券・株主優待券は追加料金なしで使え、各種優待券は上乗せの対象になる店があります。おふろの王様は12月26日〜1月4日、竜泉寺の湯 草加谷塚店も12月26日〜1月4日、オーパークおごせとKASHIBAは12月26日〜1月3日です。KASHIBAは1月9日〜11日も特別期間料金とし、回数券と入浴券の利用料金は変わらないと告知しています。無料送迎バスは遅延や満席で乗れない場合があるとも案内しています。"
    },
    {
      "type": "p",
      "text": "最終受付と混雑にも注意が要ります。祭の湯・KASHIBAは閉館や閉店の30分〜1時間前が最終受付で、大晦日に早い閉館の日は夜の入館が限られます。ハレニワの湯の告知は、子育て関連の各種カードでの入館ができない期間があるとしています。告知の曜日表記に誤りがある施設もあり（ハレニワの湯は大晦日を日曜、元日を木曜と書く箇所があります）、日付と曜日が食い違う場合は、元日は金曜、大晦日は木曜として公式のお知らせ全体を読み比べてください。"
    },
    {
      "type": "factbox",
      "title": "埼玉の年末年始の要点（公式サイトの告知から）",
      "rows": [
        {
          "label": "大晦日に翌朝まで",
          "value": "ハレニワの湯は翌9時まで。極楽湯 上尾・和光は通常26時、竜泉寺の湯 草加谷塚店は通常深夜2時まで（告知に変更の記載なし）"
        },
        {
          "label": "元日の朝が早い",
          "value": "祭の湯の朝風呂は6:00〜9:00、ハレニワの湯は6:30から新春朝熱波、極楽湯3店は毎日朝風呂（12月30日〜1月3日）"
        },
        {
          "label": "大晦日に早く閉まる",
          "value": "祭の湯は21:00、おふろの王様 志木・和光は23:00、KASHIBAの湯処は22:00（12月31日・1月1日）"
        },
        {
          "label": "料金が上がる期間",
          "value": "極楽湯は12月19日または26日〜1月3日、おふろの王様と草加谷塚店は12月26日〜1月4日、オーパークとKASHIBAは12月26日〜1月3日"
        }
      ]
    }
  ],
  "action": "大晦日に長くいるなら、ハレニワの湯（翌9時）か、通常26時までの極楽湯 上尾・和光に。元日の朝は祭の湯の朝風呂（6時）かハレニワの湯の新春朝熱波（6:30）。祭の湯・おふろの王様・KASHIBAは大晦日の閉館が早いので夜の入館時刻に注意する。公式で未確認と書いた日は、行く前に各施設のお知らせで確かめる",
  "caution": "営業時間・料金は各施設の告知にもとづき、変更される場合があります。おふろの王様・極楽湯・オーパークおごせの告知は一部が画像またはPDFで、画像の文字を読み取って記載しました。極楽湯 和光店は、告知PDFが12月19日〜1月3日、店舗ページの表示が12月26日〜1月3日と食い違っています。極楽湯の営業時間は店舗情報の通常表記で、年末年始に変わらないかは公式で確認してください。小江戸温泉KASHIBAのお知らせは掲載日の表示が2026年12月31日（12月29日時点で公開済み）でした。祭の湯の告知は土休日料金の対象期間の日付を書いていません。訪問前に各施設の公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "西武秩父駅前温泉 祭の湯 公式サイト「年末年始営業のお知らせ」（2026年12月27日）",
      "url": "https://www.seibu-leisure.co.jp/matsuri/info/45192/index.html"
    },
    {
      "label": "オーパークおごせ 公式サイト「年末年始も休まず営業」特別料金のお知らせ（2026年11月28日）",
      "url": "https://opark.jp/8442/"
    },
    {
      "label": "朝霞サウナ 和 公式サイト「年末年始の営業について」（2026年12月18日）",
      "url": "https://asaka-sauna-nagomi.com/ctg-info/6360/"
    },
    {
      "label": "竜泉寺の湯 草加谷塚店 公式サイト「年末年始特定料金のお知らせ」（2026年12月15日）",
      "url": "http://ryusenjinoyu.com/souka/news/?id=1912"
    },
    {
      "label": "おふろの王様 公式サイト「2026年末-2027年始期間の特別料金のご案内」（2026年12月7日）",
      "url": "https://www.ousama2603.com/news/700/"
    },
    {
      "label": "おふろcafé ハレニワの湯 公式サイト「年末年始のイベント情報」（2026年12月12日）",
      "url": "https://ofurocafe-hareniwanoyu.com/9333/"
    },
    {
      "label": "おふろcafé ハレニワの湯 公式サイト「年末年始の特別料金」（2026年12月9日）",
      "url": "https://ofurocafe-hareniwanoyu.com/9073/"
    },
    {
      "label": "極楽湯 公式サイト 上尾店（シーズン料金のお知らせ 2026/12/26〜2027/01/03）",
      "url": "https://www.gokurakuyu.ne.jp/tempo/ageo/index.html"
    },
    {
      "label": "極楽湯 公式サイト 和光店（シーズン料金のお知らせ）",
      "url": "https://www.gokurakuyu.ne.jp/tempo/wako/"
    },
    {
      "label": "極楽湯 公式サイト ロイヤル川口店（シーズン料金のお知らせ 2026/12/19〜2027/01/03）",
      "url": "https://www.gokurakuyu.ne.jp/tempo/royalkawaguchi/"
    },
    {
      "label": "小江戸温泉 KASHIBA 公式サイト「【12/31・1/1】年末年始の営業時間について」",
      "url": "https://kashiba-onsen.jp/news/94"
    },
    {
      "label": "小江戸温泉 KASHIBA 公式サイト「年末年始期間中の混雑時期の特別期間料金について」（2026年12月26日）",
      "url": "https://kashiba-onsen.jp/news/96"
    }
  ],
  "sourcesCheckedAt": "2026-12-29",
  "heroAlt": "埼玉のサウナ・スーパー銭湯の2026年から2027年の年末年始の営業時間と元日に開く施設を伝えるタイトルカード"
},
{
  "slug": "chiba-spa-sauna-newyear-hours-2027",
  "searchTitle": "千葉のサウナ・スーパー銭湯の年末年始営業時間2026-27｜元日も開く6施設",
  "status": "published",
  "category": "event",
  "title": "23時45分、サウナ室で年越し熱波！ 千葉の年末年始は袖ケ浦が深夜1時まで延長、元日は6施設が営業",
  "lead": "千葉のサウナ・スーパー銭湯7施設の公式告知を確かめたところ、元日（1月1日）も営業するのは6施設です。楽天地天然温泉 法典の湯は12月26日〜1月3日が朝9時開店・深夜1時閉店で土日祝の休日料金、天然温泉 湯舞音 袖ケ浦店は大晦日を深夜1時まで延長し、極楽湯の柏店・千葉稲毛店は12月30日〜1月3日に毎日朝風呂を行います。2026年12月29日時点の公式告知を表にまとめました。",
  "publishedAt": "2026-12-29",
  "updatedAt": "2026-12-29",
  "prefecture": "千葉県",
  "facilityIds": [
    "si-chiba-1666",
    "st-chiba-4737",
    "st-chiba-4582",
    "si-1498",
    "si-4658",
    "st-chiba-4678",
    "si-chiba-1708"
  ],
  "points": [
    "元日（1月1日・金）に営業が確かめられたのは6施設。法典の湯は朝9時開店、湯舞音 袖ケ浦店は9:00〜24:00、極楽湯 柏・千葉稲毛は休まず営業、レインボー本八幡は24時間営業",
    "大晦日（12月31日・木）に日付をまたぐのは、法典の湯（深夜1時閉店）、湯舞音 袖ケ浦店（深夜1:00まで延長、最終受付は23:30のまま）、24時間営業のレインボー本八幡",
    "湯舞音 袖ケ浦店は12月26日〜1月4日が特別料金で、大人の入浴プラン1,450円・岩盤浴プラン2,200円・小人800円。12月31日は23:45から男女サウナ室で年越し熱波",
    "法典の湯は12月26日〜1月3日が休日料金（大人1,100円・小人450円）。南柏天然温泉 すみれは12月26日〜1月4日が特別料金で大人1,300円・小人650円・岩盤浴800円",
    "極楽湯 柏・千葉稲毛は12月26日〜1月3日、土日祝料金に柏は＋80円・稲毛は＋100円。湯～ねるは12月29日〜1月3日が土日祝料金"
  ],
  "body": [
    {
      "type": "p",
      "text": "千葉でサウナ・スーパー銭湯の年末年始を過ごすなら、まず確かめたいのは「元日に開くか」と「大晦日に日付をまたげるか」です。楽天地天然温泉 法典の湯は2026年12月26日（土）から2027年1月3日（日）まで朝9時に開店し、閉店は通常どおり深夜1時です。天然温泉 湯舞音 袖ケ浦店は年末年始も休まず営業し、12月31日だけ深夜1時まで延長します。2026年12月29日に各施設の公式サイトの告知を開いて確かめた内容を、営業・料金・注意に分けて整理します。公式で確かめられなかった日は「公式で未確認」と書いています。"
    },
    {
      "type": "h2",
      "text": "7施設の年末年始営業と料金の早見表"
    },
    {
      "type": "p",
      "text": "千葉では、告知の本文が画像だけの施設が多く、時間まで読み取れたのは法典の湯と湯舞音 袖ケ浦店の2施設でした。ほかは「休まず営業」「特別料金の期間と金額」までが公式で確かめられた範囲です。スパメッツァおおたか 竜泉寺の湯は、12月29日時点の公式サイトに2026-27年の年末年始の専用告知が見つからなかったため、表に載せていません（12月26日にリニューアルオープンした経緯は別の記事で整理しています）。"
    },
    {
      "type": "table",
      "caption": "千葉のサウナ・スーパー銭湯7施設の年末年始営業（各施設の公式サイトの告知、2026年12月29日確認）",
      "head": [
        "施設名",
        "大晦日（12月31日）",
        "元日（1月1日）",
        "1月2日・3日",
        "特別料金など"
      ],
      "rows": [
        [
          "楽天地天然温泉 法典の湯（市川市）",
          "朝9時開店〜深夜1時閉店",
          "朝9時開店〜深夜1時閉店",
          "朝9時開店〜深夜1時閉店",
          "12月26日〜1月3日は休日料金。大人1,100円・小人450円"
        ],
        [
          "天然温泉 湯舞音 袖ケ浦店（袖ケ浦市）",
          "9:00〜深夜1:00（最終受付23:30）。23:45から年越し熱波",
          "9:00〜24:00（最終受付23:30）",
          "9:00〜24:00（最終受付23:30）",
          "12月26日〜1月4日は特別料金。入浴プラン大人1,450円・岩盤浴プラン2,200円・小人800円"
        ],
        [
          "天然温泉 湯～ねる（習志野市）",
          "公式で未確認",
          "公式で未確認",
          "公式で未確認",
          "12月29日〜1月3日は土日祝日料金（告知バナーの表記）"
        ],
        [
          "極楽湯 柏店（柏市）",
          "休まず営業（時間は公式で未確認）",
          "休まず営業。朝風呂あり",
          "休まず営業。朝風呂あり",
          "12月26日〜1月3日は曜日に関わらず土日祝料金＋80円。12月30日〜1月3日は毎日朝風呂"
        ],
        [
          "極楽湯 千葉稲毛店（千葉市稲毛区）",
          "休まず営業（時間は公式で未確認）",
          "休まず営業。朝風呂あり",
          "休まず営業。朝風呂あり",
          "12月26日〜1月3日は曜日に関わらず土日祝料金＋100円。12月30日〜1月3日は毎日朝風呂"
        ],
        [
          "南柏天然温泉 すみれ（流山市）",
          "特別料金で営業（時間は公式で未確認）",
          "特別料金で営業（時間は公式で未確認）",
          "特別料金で営業（時間は公式で未確認）",
          "12月26日〜1月4日は大人（中学生以上）1,300円・小人650円・岩盤浴800円。回数券は追加料金なし"
        ],
        [
          "サウナ&カプセルホテル レインボー本八幡（市川市）",
          "24時間営業",
          "24時間営業（レストランは日ごとに時間が異なる）",
          "24時間営業（レストランは日ごとに時間が異なる）",
          "特別料金の告知は確認できず"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "大晦日に年を越せる施設：法典の湯は深夜1時、湯舞音は年越し熱波、レインボーは24時間"
    },
    {
      "type": "p",
      "text": "12月31日の夜に日付をまたいで入れることが公式の告知から確かめられたのは、法典の湯、湯舞音 袖ケ浦店、レインボー本八幡の3施設です。湯舞音 袖ケ浦店は2026年12月13日付の告知で「年末年始も休まず営業」とし、営業時間を通常どおり9:00〜24:00（最終受付23:30）としたうえで、12月31日（木）だけ深夜1時まで延長します。最終受付は通常どおり23:30のままです。年越し熱波は23:45から男女のサウナ室で行います。法典の湯は告知で、期間中も閉店時間は通常と変わらず深夜1時までと案内しています。レインボー本八幡は公式トップに「年末年始は休まず、通常通り24時間営業です」とあります（日付と年の表示はありません）。"
    },
    {
      "type": "p",
      "text": "大晦日に朝まで過ごす選択肢としては、おふろcafé かりんの湯が翌朝5時まで営業する予定で、カウントダウンアウフグースが23時30分から行われます（別の記事「おふろcafé かりんの湯の大晦日」に整理しています）。"
    },
    {
      "type": "h2",
      "text": "元日の朝から入れる施設：法典の湯は朝9時、極楽湯は朝風呂"
    },
    {
      "type": "p",
      "text": "1月1日に朝から入りたいなら、24時間営業のレインボー本八幡、朝風呂のある極楽湯 柏・千葉稲毛、朝9時に開く法典の湯と湯舞音 袖ケ浦店が候補です。極楽湯の2店は告知で「年末年始も休まず営業いたします」とし、12月30日〜1月3日は毎日朝風呂を実施します（朝風呂の時間は告知に書かれていません）。法典の湯は12月26日〜1月3日が朝9時開店で、通常の開店より早い設定です。元日は食事処「まんぷく庵」の提供が異なり、1月1日の10時〜14時はお食事の提供を休み、14時〜18時はソフトドリンクとアルコールのみの販売、18時から通常営業（ラストオーダー23:30）に戻ります。入浴施設そのものの営業時間は変わらず、食事をとる時間帯だけ注意が必要です。"
    },
    {
      "type": "h2",
      "text": "年始に休む施設と、公式で未確認の日の確かめ方"
    },
    {
      "type": "p",
      "text": "年始に休むと告知した施設は、今回の7施設の公式告知では確かめられませんでした。反対に、湯～ねるは12月18日掲載の「年末年始の営業と料金について」に、期間が12月29日〜1月3日で土日祝日料金になるとだけ書き、営業時間は画像のため確かめられていません。南柏天然温泉 すみれは12月24日掲載の「年末年始営業のご案内」で12月26日〜1月4日の特別料金を示し、年末年始につき昼から日暮れにかけて大変な混雑が予想されること、車以外の交通機関での来館をおすすめすることを案内しています。この2施設の大晦日・元日の営業時間は、来館前に各施設のお知らせで確かめてください。"
    },
    {
      "type": "h2",
      "text": "特別料金の期間と金額。行く前の注意"
    },
    {
      "type": "p",
      "text": "特別料金の期間は施設ごとに違います。湯舞音 袖ケ浦店と南柏すみれは12月26日〜1月4日、法典の湯と極楽湯の2店は12月26日〜1月3日、湯～ねるは12月29日〜1月3日です。金額が確かめられた施設を並べると、大人の入館は法典の湯1,100円（休日料金）、すみれ1,300円（特別料金）、湯舞音1,450円（入浴プラン。岩盤浴プランは2,200円）です。湯舞音の小人（3歳〜小学6年生）は入浴プラン800円、すみれの小人（4歳以上中学生未満）は650円です。極楽湯 柏・千葉稲毛は、土日祝料金への上乗せ額が告知されており、柏が80円、稲毛が100円（税込）で、現地で支払います。回数券・招待券・株主優待券は追加料金なしで使え、各種優待券は上乗せの対象です。ネットの事前決済とニフティクーポンも柏の告知ではシーズン料金の対象とされています。"
    },
    {
      "type": "p",
      "text": "法典の湯は、「年末年始の営業」告知で期間中の入館料を休日料金とするだけで、12月31日と1月1日の個別の時間は書いていません。告知ページに掲載日の表示はありませんが、本文に「2026年12月26日〜2027年1月3日」と年が書かれているため、2026-27年の告知として載せています。"
    },
    {
      "type": "factbox",
      "title": "千葉の年末年始の要点（公式サイトの告知から）",
      "rows": [
        {
          "label": "大晦日に日付をまたぐ",
          "value": "法典の湯（深夜1時閉店）、湯舞音 袖ケ浦店（深夜1時まで延長）、レインボー本八幡（24時間）"
        },
        {
          "label": "元日の朝が早い",
          "value": "レインボー本八幡は24時間、法典の湯は朝9時開店、極楽湯 柏・千葉稲毛は12月30日〜1月3日に毎日朝風呂"
        },
        {
          "label": "料金が上がる期間",
          "value": "湯舞音とすみれは12月26日〜1月4日、法典の湯と極楽湯は12月26日〜1月3日、湯～ねるは12月29日〜1月3日"
        },
        {
          "label": "元日の食事に注意",
          "value": "法典の湯の食事処は1月1日10:00〜14:00がお食事休み、14:00〜18:00はドリンクのみ"
        }
      ]
    }
  ],
  "action": "大晦日に日付をまたいで入るなら、法典の湯（深夜1時）、湯舞音 袖ケ浦店（深夜1時まで、23:45から年越し熱波）、レインボー本八幡（24時間）。元日の朝は極楽湯 柏・千葉稲毛の朝風呂か、朝9時開店の法典の湯。湯～ねる・すみれは営業時間を公式のお知らせで確かめてから行く。法典の湯の食事処は元日の昼に食事を休む",
  "caution": "営業時間・料金は各施設の告知にもとづき、変更される場合があります。極楽湯・南柏すみれ・湯～ねるの告知は画像またはPDFで、画像の文字を読み取って記載しました。湯～ねるの告知は本文に年の記載がなく、2026年12月18日の掲載日から2026-27年と判断しています。レインボー本八幡の公式トップは日付と年を表示していません。極楽湯の営業時間は告知に年末年始専用の時間がなく、この記事では載せていません。法典の湯の告知には掲載日の表示がありません。訪問前に各施設の公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "楽天地天然温泉 法典の湯 公式サイト「年末年始営業のお知らせ」",
      "url": "https://rakutenchi-oasis.com/hoten/information/detail/261210_1.html"
    },
    {
      "label": "楽天地天然温泉 法典の湯 公式サイト「【お食事処まんぷく庵】元日の営業について」",
      "url": "https://rakutenchi-oasis.com/hoten/information/detail/261228_2.html"
    },
    {
      "label": "天然温泉 湯舞音 袖ケ浦店 公式サイト「年末年始 特別料金のお知らせと営業のご案内」（2026年12月13日）",
      "url": "https://yubune-sodegaura.jp/information/article/556"
    },
    {
      "label": "天然温泉 湯～ねる 公式サイト「年末年始の営業と料金について」（2026年12月18日）",
      "url": "https://u-neru.com/news/%e5%b9%b4%e6%9c%ab%e5%b9%b4%e5%a7%8b%e3%81%ae%e5%96%b6%e6%a5%ad%e3%81%a8%e6%96%99%e9%87%91%e3%81%ab%e3%81%a4%e3%81%84%e3%81%a6/"
    },
    {
      "label": "極楽湯 公式サイト 柏店（シーズン料金のお知らせ 2026/12/26〜2027/01/03）",
      "url": "https://www.gokurakuyu.ne.jp/tempo/kashiwa/"
    },
    {
      "label": "極楽湯 公式サイト 千葉稲毛店（シーズン料金のお知らせ 2026/12/26〜2027/01/03）",
      "url": "https://www.gokurakuyu.ne.jp/tempo/chibainage/"
    },
    {
      "label": "南柏天然温泉 すみれ 公式サイト「年末年始営業のご案内」（2026年12月24日）",
      "url": "https://minamikashiwa-sumire.com/info/info-3030/"
    },
    {
      "label": "サウナ&カプセルホテル レインボー本八幡 公式サイト",
      "url": "https://hpdsp.jp/rainbow-motoyawata"
    }
  ],
  "sourcesCheckedAt": "2026-12-29",
  "heroAlt": "千葉のサウナ・スーパー銭湯の2026年から2027年の年末年始の営業時間と元日に開く施設を伝えるタイトルカード"
},
{
  "slug": "fukuoka-kyushu-spa-sauna-newyear-hours-2027",
  "searchTitle": "福岡・九州のサウナ・スーパー銭湯の年末年始営業時間2026-27｜元日も開く8施設",
  "status": "published",
  "category": "event",
  "title": "年越しの湯に翌朝3時まで！ 福岡・九州の年末年始サウナ、元日の朝6時から入れる朝風呂も",
  "lead": "福岡・九州で大晦日の夜に日付をまたいで入れると公式告知で確かめられたのは、ふくの湯 新宮店（翌3時まで）と久留米の游心の湯（翌1時=25時まで）で、ふくの湯 春日店も公式トップの通常表示では翌3時までです。元日の朝は游心の湯が7時、嘉島湯元水春が6時、ふくの湯の2店が9時に開き、まむしの湯だけは12月31日と1月1日が10〜15時の短縮営業です。福岡・熊本・佐賀の8施設について、2026年12月29日時点の公式告知を表にまとめました。",
  "publishedAt": "2026-12-29",
  "updatedAt": "2026-12-29",
  "prefecture": "福岡県",
  "facilityIds": [
    "si-fukuoka-5848",
    "si-4875",
    "st-fukuoka-3824",
    "st-fukuoka-797",
    "si-kumamoto-4061",
    "st-saga-3930",
    "st-saga-3931",
    "st-saga-3933"
  ],
  "points": [
    "大晦日（12月31日・木）に日付をまたぐと確かめられたのは、ふくの湯 新宮店（翌3時まで）と游心の湯（翌1時=25時まで、最終受付24時）。春日店は公式トップの通常表示が翌3時まで。嘉島湯元水春は公式トップの通常表示が深夜1時まで",
    "元日（1月1日・金）の朝は、游心の湯が7時、嘉島湯元水春が6時（12月31日〜1月3日は朝風呂）、ふくの湯の2店が9時から。まむしの湯は10〜15時の短縮営業",
    "ふくの湯 新宮店・春日店は12月26日〜1月3日が特別料金で、入浴は大人1,100円・子ども550円。游心の湯は12月30日〜1月3日が大人1,300円・小人600円",
    "嘉島湯元水春は12月26日〜1月3日が土日祝料金。白磁乃湯・卑弥呼乃湯（佐賀）は年末年始も通常営業で、元旦・1月2日に各日先着100名へ粗品"
  ],
  "body": [
    {
      "type": "p",
      "text": "福岡・九州でサウナ・スーパー銭湯の年末年始を過ごすなら、先に確かめたいのは「大晦日に日付をまたげるか」と「元日は何時から入れるか」です。久留米の游心の湯は12月31日から1月3日まで朝7時に開き、最終受付は24時（閉館は25時）です。糟屋郡のふくの湯 新宮店と春日市のふくの湯 春日店は、年末年始も9時から翌3時まで営業します。2026年12月29日に各施設の公式サイトの告知を開いて確かめた内容を、営業・料金・注意に分けて整理します。公式で確かめられなかった日は「公式で未確認」と書いています。"
    },
    {
      "type": "h2",
      "text": "8施設の年末年始営業と料金の早見表"
    },
    {
      "type": "p",
      "text": "福岡県の5施設のうち、游心の湯・まむしの湯は日ごとの時刻が告知に載っていました。ふくの湯の2店は通常の営業時間のまま特別料金で営業する案内で、嘉島湯元水春と佐賀の3施設は「年末年始も営業」という告知が中心です。告知に年末年始専用の時刻がない施設は、公式トップに載る通常の営業時間を「通常表示」として書き、年末年始の時刻とは区別しています。"
    },
    {
      "type": "table",
      "caption": "福岡・九州のサウナ・スーパー銭湯8施設の年末年始営業（各施設の公式サイトの告知、2026年12月29日確認）",
      "head": [
        "施設名",
        "大晦日（12月31日）",
        "元日（1月1日）",
        "1月2日・3日",
        "特別料金など"
      ],
      "rows": [
        [
          "ふくの湯 新宮店（福岡県新宮町）",
          "9:00〜翌3:00（大浴場は翌2:50まで、岩盤浴は翌2:00まで）",
          "9:00〜翌3:00",
          "9:00〜翌3:00",
          "12月26日〜1月3日は特別料金。入浴は大人1,100円・子ども550円、入浴＋岩盤浴は1,700円・1,200円"
        ],
        [
          "ふくの湯 春日店（春日市）",
          "特別料金で営業（通常表示は9:00〜翌3:00、最終受付翌2:30）",
          "特別料金で営業（通常表示は同じ）",
          "特別料金で営業（通常表示は同じ）",
          "12月26日〜1月3日は特別料金。入浴は大人1,100円・子ども550円、入浴＋岩盤浴は1,800円・1,300円、岩盤浴のみ800円"
        ],
        [
          "源泉掛け流し温泉 久留米 游心の湯（久留米市）",
          "7:00〜25:00（最終受付24時）",
          "7:00〜25:00（最終受付24時）",
          "どちらも7:00〜25:00（最終受付24時）",
          "12月26日〜1月3日は特別料金。12月30日〜1月3日は大人1,300円・小人600円・幼児300円。朝風呂は12月31日〜1月3日が1,200円"
        ],
        [
          "まむしの湯（糸島市）",
          "10時〜15時",
          "10時〜15時",
          "1月2日は通常営業。1月3日は公式で未確認",
          "料金の告知は確認できず。レストランは12月31日が11:30〜15:00（オーダーストップ14:30）、1月1日は休み"
        ],
        [
          "嘉島湯元水春（熊本県嘉島町）",
          "朝風呂6:00オープン（閉館は通常表示で深夜1:00）",
          "朝風呂6:00オープン",
          "どちらも朝風呂6:00オープン",
          "12月26日〜1月3日は土日祝料金"
        ],
        [
          "伊万里温泉 白磁乃湯（佐賀県伊万里市）",
          "通常営業（通常表示は10:00〜21:30）",
          "通常営業。先着100名に粗品",
          "通常営業。1月2日は先着100名に粗品",
          "特別料金の告知は確認できず"
        ],
        [
          "吉野ケ里温泉 卑弥呼乃湯（佐賀県上峰町）",
          "通常営業（通常表示は10:00〜21:30）",
          "通常営業。先着100名に粗品",
          "通常営業。1月2日は先着100名に粗品",
          "特別料金の告知は確認できず"
        ],
        [
          "大町温泉 ひじり乃湯（佐賀県大町町）",
          "公式トップの表示（12月23日から当面）は15:00〜21:00",
          "同じ表示。先着100名に粗品",
          "同じ表示。1月2日は先着100名に粗品",
          "1月1日〜3日は食事処の「満福シリーズ」と「日替定食」が休み"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "大晦日に年を越せる施設：ふくの湯は翌3時、游心の湯は翌1時まで"
    },
    {
      "type": "p",
      "text": "12月31日の夜に日付をまたいで入れることが告知から確かめられたのは、ふくの湯 新宮店、ふくの湯 春日店、游心の湯の3施設です。新宮店の告知は「年末年始も通常通り（9:00〜翌3:00）休まず営業」とし、12月26日（土）〜1月3日（日）の営業時間を大浴場が9:00〜翌2:50、岩盤浴が9:00〜翌2:00、お食事処が9:30〜翌2:00と示しています。春日店の公式トップでは営業時間が9:00〜翌3:00（最終受付は翌2:30、入浴は翌2:50まで）と表示されており、年末年始も12月26日〜1月3日の特別料金の対象日として営業します。游心の湯は12月26日〜1月4日の営業時間表で、12月31日も7:00〜25:00（最終受付は24時）です。嘉島湯元水春は年末年始専用の閉館時刻を告知していませんが、公式トップの営業時間は9時（日・祝は6時）〜深夜1時です。"
    },
    {
      "type": "h2",
      "text": "元日の朝から入れる施設：游心の湯は7時、嘉島湯元水春は6時"
    },
    {
      "type": "p",
      "text": "1月1日に早く入りたいなら、嘉島湯元水春が朝6時、游心の湯が朝7時の開館です。嘉島湯元水春は「12月31日（木）〜1月3日（日）は6:00オープンの朝風呂営業」と告知しており、通常は月〜土が9時開館のところ、この4日間は日曜・祝日と同じ6時から入れます。游心の湯は12月27日（日）と12月31日〜1月3日が7:00開館で、ほかの日は9:00です。ふくの湯の2店は年末年始も通常どおり9時に開きます。佐賀の白磁乃湯と卑弥呼乃湯は公式トップに「年末年始は通常通り営業いたします」とあり、通常表示は10:00〜21:30（土日祝は22:00まで、最終受付は30分前）です。元旦と1月2日は各日先着100名に粗品が渡されます。"
    },
    {
      "type": "h2",
      "text": "年始に短縮・休みがある施設：まむしの湯は元日10〜15時"
    },
    {
      "type": "p",
      "text": "年始に営業を短縮すると告知しているのは、糸島のまむしの湯です。2026年12月30日（水）は通常営業、12月31日（木）と1月1日（金）は入浴が10時〜15時、1月2日（土）は通常営業に戻ります。レストランは12月31日が11時半〜15時（オーダーストップ14:30）、1月1日は休みです。告知の表の下には、1月4日（月）・5日（火）は土日祝の営業時間（11:00〜21:00、L.O.20:30）になるとの記載があります。大町温泉 ひじり乃湯は公式トップで、12月22日（火）が14:00閉館、12月23日（水）から当面は15:00〜21:00（最終受付20:30）と案内しており、1月1日〜3日は食事処の「満福シリーズ」と「日替定食」を休みます。入浴施設そのものを年始に休むとした告知は、今回の8施設では確かめられませんでした。"
    },
    {
      "type": "h2",
      "text": "特別料金の期間と金額。行く前の注意"
    },
    {
      "type": "p",
      "text": "料金は12月26日（土）〜1月3日（日）が特別料金・土日祝料金になる施設が中心です。確かめられた金額を並べると、入浴の大人料金はふくの湯 新宮店・春日店が1,100円、游心の湯が12月26日〜29日は1,200円、12月30日〜1月3日は1,300円です。ふくの湯の2店は特別料金の期間中、お食事セットとふくの湯セットの販売がなく、入浴無料券の販売もありません（回数券は通常どおり使えます）。游心の湯は期間中、各種割引を使えません。入浴回数券・招待券・入浴券・お風呂の日無料入浴券は追加料金なしで使え、朝風呂は12月31日〜1月3日が1,200円です。嘉島湯元水春は12月26日〜1月3日が土日祝料金で、金額は告知本文に書かれていません。游心の湯は年末年始に駐車場と館内が非常に混雑するとして、公共交通機関か乗り合いでの来館をすすめています。"
    },
    {
      "type": "factbox",
      "title": "福岡・九州の年末年始の要点（公式サイトの告知から）",
      "rows": [
        {
          "label": "大晦日に日付をまたぐ",
          "value": "ふくの湯 新宮店・春日店（翌3時まで）、游心の湯（翌1時=25時まで、最終受付24時）"
        },
        {
          "label": "元日の朝が早い",
          "value": "嘉島湯元水春は6:00、游心の湯は7:00、ふくの湯の2店は9:00"
        },
        {
          "label": "年始に短縮",
          "value": "まむしの湯は12月31日・1月1日が10〜15時。レストランは1月1日が休み"
        },
        {
          "label": "料金が上がる期間",
          "value": "ふくの湯・游心の湯・嘉島湯元水春は12月26日〜1月3日"
        }
      ]
    }
  ],
  "action": "大晦日に年を越すなら、ふくの湯 新宮店・春日店（翌3時まで）か游心の湯（翌1時まで、最終受付24時）。元日の朝は嘉島湯元水春（6時）か游心の湯（7時）。まむしの湯は12月31日と1月1日が10〜15時なので、時間を決めてから行く。ふくの湯・游心の湯は12月26日〜1月3日が特別料金",
  "caution": "営業時間・料金は各施設の告知にもとづき、変更される場合があります。ふくの湯・游心の湯・まむしの湯の告知は画像で、画像の文字を読み取って記載しました。ふくの湯の告知画像には年の表示がなく、曜日（12月26日が土曜）から2026-27年と判断しています。ふくの湯 春日店、嘉島湯元水春、佐賀の3施設は年末年始専用の営業時間が告知になく、公式トップの通常表示を書き分けています。嘉島湯元水春の告知は2026年11月掲載の画像と本文で、年の記載は曜日から判断しました。大町温泉 ひじり乃湯の営業時間は公式トップの表示で、年末年始の専用告知ではありません。訪問前に各施設の公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "ふくの湯 公式サイト 新宮店「年末年始も休まず営業致します」「【年末年始】特別料金のご案内」",
      "url": "https://www.fukunoyu.com/shingu"
    },
    {
      "label": "ふくの湯 公式サイト 春日店「年末年始 特別料金のご案内」",
      "url": "https://www.fukunoyu.com/kasuga"
    },
    {
      "label": "源泉掛け流し温泉 久留米 游心の湯 公式サイト「年末年始のご案内」（2026年12月13日）",
      "url": "https://yushin-yu.com/information/4025"
    },
    {
      "label": "源泉掛け流し温泉 久留米 游心の湯 公式サイト「【2026年－2027年】年末年始のご利用料金について」（2026年12月26日）",
      "url": "https://yushin-yu.com/information/4041"
    },
    {
      "label": "まむしの湯 公式サイト「年末年始の営業について」",
      "url": "https://www.mamushi-spa.co.jp/news/news-20261107/"
    },
    {
      "label": "熊本の温泉 嘉島湯元水春 公式サイト「年末年始朝風呂営業のご案内」",
      "url": "https://suisyun.jp/kumamoto/article/%e5%b9%b4%e6%9c%ab%e5%b9%b4%e5%a7%8b%e6%9c%9d%e9%a2%a8%e5%91%82%e5%96%b6%e6%a5%ad%e3%81%ae%e3%81%94%e6%a1%88%e5%86%85-2/"
    },
    {
      "label": "祐徳温泉グループ 伊万里温泉 白磁乃湯 公式サイト",
      "url": "https://yutokuonsen.com/imari.html"
    },
    {
      "label": "祐徳温泉グループ 吉野ケ里温泉 卑弥呼乃湯 公式サイト",
      "url": "https://yutokuonsen.com/yoshinogari.html"
    },
    {
      "label": "祐徳温泉グループ 大町温泉 ひじり乃湯 公式サイト",
      "url": "https://yutokuonsen.com/omachi.html"
    }
  ],
  "sourcesCheckedAt": "2026-12-29",
  "heroAlt": "福岡・九州のサウナ・スーパー銭湯の2026年から2027年の年末年始の営業時間と元日に開く施設を伝えるタイトルカード"
},
{
  "slug": "sapporo-hokkaido-spa-sauna-newyear-hours-2027",
  "searchTitle": "札幌・北海道のサウナ・スーパー銭湯の年末年始営業時間2026-27｜元日も開く8施設",
  "status": "published",
  "category": "event",
  "title": "ほのか7店は年末年始も休みなし！ 札幌・北海道のサウナ、大晦日の夜を越せる店と元日も開く8施設",
  "lead": "札幌・北海道で、公式の通常表示で大晦日の夜に日付をまたいで入れるのは、ていね温泉ほのかが深夜2時まで、湯の郷 絢ほのか 札幌清田が深夜3時まで、岩見沢温泉ほのかが翌朝8時まで、女性専用のこみちの湯 ほのか（札幌狸小路）が朝8時までです。元日の朝は、ていね温泉ほのかと絢ほのかが6時、北広島・恵庭・苫小牧のほのかが9時から入れます（同じく通常表示）。ほのか7店と、ふとみ銘泉 万葉の湯の計8施設が年末年始も営業すると、2026年12月29日時点の公式告知で確かめました。",
  "publishedAt": "2026-12-29",
  "updatedAt": "2026-12-29",
  "prefecture": "北海道",
  "facilityIds": [
    "si-140",
    "st-hokkaido-1114",
    "si-6309",
    "st-hokkaido-169",
    "st-hokkaido-232",
    "si-79295",
    "manual-hokkaido-manyo-futomi"
  ],
  "points": [
    "ほのかグループの北海道7店（ていね・清田・狸小路のこみちの湯・北広島・恵庭・苫小牧・岩見沢）は年末年始も休まず営業。ふとみ銘泉 万葉の湯も通常どおり営業",
    "ていね温泉ほのかと絢ほのかは12月26日〜1月3日が入浴料金の大人1,650円（小学生400円）。北広島・恵庭・苫小牧は12月26日〜1月3日が大人1,300円（小学生350円）、岩見沢は大人1,150円（小学生350円）",
    "大晦日に日付をまたぐ施設は、絢ほのか（深夜3時）、ていね温泉ほのか（深夜2時）、岩見沢温泉ほのか（翌朝8時）、こみちの湯 ほのか（朝8時）。いずれも公式トップの通常表示",
    "ほのかの入浴パック・ホットヨガなどは12月28日（月）〜1月3日（日）が休止（店舗により期間が違う）。ふとみ万葉の湯は12月31日20時から年越しそば（先着50食）、1月3日12時にマグロ解体ショー"
  ],
  "body": [
    {
      "type": "p",
      "text": "札幌・北海道でサウナ・スーパー銭湯の年末年始を過ごすなら、まず確かめたいのは「大晦日に日付をまたげるか」と「元日は何時から入れるか」です。ほのかグループは2026年11月25日付のお知らせで「全店、年末年始期間中も休まず営業」と告知しており、北海道の7店が12月26日（土）〜1月3日（日）の料金を各店の営業案内で示しています。ふとみ銘泉 万葉の湯（当別町）も年末年始は通常どおり営業します。2026年12月29日に各施設の公式サイトの告知を開いて確かめた内容を、営業・料金・注意に分けて整理します。公式で確かめられなかった日は「公式で未確認」と書いています。"
    },
    {
      "type": "h2",
      "text": "8施設の年末年始営業と料金の早見表"
    },
    {
      "type": "p",
      "text": "ほのか各店の「年末年始の営業案内」は料金表の画像で、年末年始専用の営業時間は書かれていません。このため時刻の欄は、各店の公式ページ下部に載る通常の営業時間を「通常表示」として書き、年末年始の時刻とは区別しています。札幌の施設としては、ていね温泉ほのか（手稲区）、湯の郷 絢ほのか 札幌清田（清田区）、こみちの湯 ほのか（中央区狸小路）の3店を含み、そのほかは札幌近郊と道央の5施設（北広島・恵庭・苫小牧・岩見沢・当別）です。"
    },
    {
      "type": "table",
      "caption": "札幌・北海道のサウナ・スーパー銭湯8施設の年末年始営業（各施設の公式サイトの告知、2026年12月29日確認）",
      "head": [
        "施設名",
        "大晦日（12月31日）",
        "元日（1月1日）",
        "1月2日・3日",
        "特別料金など"
      ],
      "rows": [
        [
          "ていね温泉ほのか（札幌市手稲区）",
          "休まず営業。通常表示は風呂が6時〜深夜2時（露天は深夜1時まで）、岩盤浴が8時〜深夜1時",
          "休まず営業。通常表示は同じ",
          "休まず営業。通常表示は同じ",
          "12月26日〜1月3日は入浴料金が大人1,650円・小学生400円。早朝料金は大人900円・小学生300円。深夜料金は12月26日〜1月2日が2,100円"
        ],
        [
          "湯の郷 絢ほのか 札幌清田（札幌市清田区）",
          "休まず営業。通常表示は風呂が6時〜深夜3時、岩盤浴が7時〜深夜2時",
          "休まず営業。通常表示は同じ",
          "休まず営業。通常表示は同じ",
          "12月26日〜1月3日は入浴料金が大人1,650円・小学生400円。早朝料金は大人900円・小学生300円。シルバー料金は12月26日〜1月3日が対象外"
        ],
        [
          "こみちの湯 ほのか（札幌市中央区・女性専用）",
          "休まず営業。通常表示は風呂が朝10時〜翌朝8時、岩盤浴が朝8時〜朝5時",
          "休まず営業。通常表示は同じ",
          "休まず営業。通常表示は同じ",
          "料金は暦どおり（年末年始の特別料金なし）"
        ],
        [
          "湯処ほのか（北広島市）",
          "休まず営業。通常表示は平日が9時〜夜11時（最終受付22:30）、土日祝が9時〜深夜0時（最終受付23:30）",
          "休まず営業。通常表示は同じ",
          "休まず営業。通常表示は同じ",
          "12月26日〜1月3日は大人1,300円・小学生350円（12月25日・1月4日は1,150円・300円）"
        ],
        [
          "えにわ温泉ほのか（恵庭市）",
          "休まず営業。通常表示は9時〜深夜0時（最終受付23:30）",
          "休まず営業。通常表示は同じ",
          "休まず営業。通常表示は同じ",
          "12月26日〜1月3日は大人1,300円・小学生350円（12月25日・1月4日は1,150円・300円）"
        ],
        [
          "苫小牧温泉ほのか（苫小牧市）",
          "休まず営業。通常表示は9時〜深夜0時（最終受付23:30）",
          "休まず営業。通常表示は同じ",
          "休まず営業。通常表示は同じ",
          "12月26日〜1月3日は大人1,300円・小学生350円（1月4日は1,150円・300円）"
        ],
        [
          "岩見沢温泉ほのか（岩見沢市）",
          "休まず営業。通常表示は風呂が朝10時〜翌朝8時、岩盤浴が朝10時〜深夜1時",
          "休まず営業。通常表示は同じ",
          "休まず営業。通常表示は同じ",
          "12月26日〜1月3日は入浴料金が大人1,150円・小学生350円（12月25日・1月4日は1,000円・300円）。深夜料金は大人1,900円・子供1,500円（1月3日は1,500円・1,200円）"
        ],
        [
          "ふとみ銘泉 万葉の湯（当別町）",
          "通常どおり営業（通常は23時間営業と案内、年末年始の時刻は告知なし）。20時から年越しそば（先着50食）",
          "通常どおり営業（時刻は同じ）",
          "通常どおり営業（時刻は同じ）。1月3日12時にマグロ解体ショー",
          "特別料金の告知は確認できず。12月28日〜1月12日は食事処の一部メニューを休止"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "通常表示で大晦日に日付をまたぐ施設：絢ほのかは深夜3時、岩見沢は翌朝8時まで"
    },
    {
      "type": "p",
      "text": "12月31日の夜に日付をまたいで入れると考えられるのは、公式の通常表示で閉館が日付の変わったあとになる4店です。湯の郷 絢ほのか 札幌清田は風呂が深夜3時まで、ていね温泉ほのかは深夜2時まで（露天風呂は深夜1時まで）、岩見沢温泉ほのかは翌朝8時まで、こみちの湯 ほのかは朝8時までです。ほのかの告知は「年末年始期間中も休まず営業」で、大晦日の閉館時刻を変えるとは書かれていないため、この時刻は通常表示のままです。北広島のほのかは平日が夜11時、土日祝が深夜0時までと表示しており、12月31日（木）がどちらに当たるかは告知にありません。恵庭と苫小牧のほのかは、通常表示が深夜0時までです。"
    },
    {
      "type": "h2",
      "text": "元日の朝から入れる施設：ていね・絢ほのかは6時、北広島・恵庭・苫小牧は9時"
    },
    {
      "type": "p",
      "text": "1月1日（金）に早く入りたいなら、ていね温泉ほのかと湯の郷 絢ほのかが通常表示で朝6時から、北広島・恵庭・苫小牧のほのかが朝9時から、岩見沢温泉ほのかとこみちの湯 ほのかが朝10時から入れます。ほのかの2店（ていね・絢ほのか）は早朝料金が大人900円・小学生300円で、12月26日〜1月3日の入浴料金より安く設定されています。早朝料金の対象時間帯は、告知の画像に書かれていません。ふとみ銘泉 万葉の湯は年末年始も通常どおり営業するとだけ告知しており、公式トップは通常「23時間営業」と案内するのみで、元日の開館時刻は確かめられませんでした。ふとみ万葉の湯は12月28日（月）〜1月11日（月・祝）、11:00〜22:00（L.O.21:30）に、年末年始限定の特別メニューが各2,027円（税込）で提供されます。入館料は別料金です。"
    },
    {
      "type": "h2",
      "text": "年始に休む施設は確認できず。休止になるサービスに注意"
    },
    {
      "type": "p",
      "text": "今回の8施設に、年始に入浴施設そのものを休むという告知はありませんでした。注意したいのは、サービスの休止です。ていね温泉ほのかは入浴セット・パックとホットヨガを12月28日〜1月3日、絢ほのかは入浴セット・パックと宴会、ホットヨガを同じ期間休止します。北広島のほのかはホットヨガと入浴パックが12月28日〜1月3日、お食事セットが同じ期間の休止です。苫小牧のほのかはホットヨガと入浴パックが12月26日〜1月3日、お食事セットが12月26日〜1月4日の休止です。岩見沢のほのかは湯癒パックと遅割が12月28日〜1月3日、入浴セットが12月28日〜1月4日の休止となります。ふとみ万葉の湯は、食事処の一部メニューを12月28日〜1月12日、冬のロングステイプランを12月30日〜1月5日の期間休止します。"
    },
    {
      "type": "h2",
      "text": "特別料金の期間と金額。行く前の注意"
    },
    {
      "type": "p",
      "text": "入浴料金は店舗で違います。確かめられた大人の入浴料金は、ていね温泉ほのかと絢ほのかが1,650円、北広島・恵庭・苫小牧のほのかが1,300円、岩見沢のほのかが1,150円です。いずれも12月25日（金）や1月4日（月）の料金より高く、ていね温泉ほのかの深夜料金は12月26日〜1月2日が大人2,100円です。こみちの湯 ほのかは料金設定が暦どおりで、年末年始の特別料金は告知されていません。"
    },
    {
      "type": "factbox",
      "title": "札幌・北海道の年末年始の要点（公式サイトの告知から）",
      "rows": [
        {
          "label": "大晦日に日付をまたぐ（通常表示）",
          "value": "絢ほのか（深夜3時）、ていね温泉ほのか（深夜2時）、岩見沢温泉ほのか（翌朝8時）、こみちの湯 ほのか（朝8時）"
        },
        {
          "label": "元日の朝が早い（通常表示）",
          "value": "ていね温泉ほのかと絢ほのかは6時、北広島・恵庭・苫小牧のほのかは9時"
        },
        {
          "label": "料金が上がる期間",
          "value": "ほのか各店は12月26日〜1月3日（こみちの湯を除く）。入浴は1,150円〜1,650円"
        },
        {
          "label": "休止になるサービス",
          "value": "入浴セット・パック、ホットヨガなどが12月28日〜1月3日前後。ふとみ万葉の湯は食事処の一部メニュー"
        }
      ]
    }
  ],
  "action": "大晦日に日付をまたぐなら、絢ほのか（深夜3時まで）かていね温泉ほのか（深夜2時まで）が通常表示の閉館時刻。元日の朝はていね温泉ほのかか絢ほのか（朝6時から）。ふとみ万葉の湯は12月31日20時に年越しそば（先着50食）。入浴パックやホットヨガは12月28日〜1月3日に休止する店が多い",
  "caution": "営業時間・料金は各施設の告知にもとづき、変更される場合があります。ほのかの営業案内は料金表の画像で、画像の文字を読み取って記載しました。ほのか各店の時刻は、公式ページ下部の通常表示で、年末年始専用の時刻の告知はありません。ふとみ銘泉 万葉の湯は「通常通り営業」の告知のみで、公式トップは「23時間営業」と案内するだけで開館・閉館の時刻は確かめられていません。訪問前に各施設の公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "ほのかグループ 公式サイト「年末年始期間につきまして」（2026年11月25日）",
      "url": "https://yudokoro-honoka.jp/teine/"
    },
    {
      "label": "ていね温泉ほのか 公式サイト「年末年始の営業案内」",
      "url": "https://yudokoro-honoka.jp/teine/event/"
    },
    {
      "label": "湯の郷 絢ほのか 札幌清田 公式サイト「年末年始の営業案内」",
      "url": "https://yudokoro-honoka.jp/kiyota/event/"
    },
    {
      "label": "こみちの湯 ほのか 公式サイト「年末年始の営業案内」",
      "url": "https://yudokoro-honoka.jp/komichi/event/"
    },
    {
      "label": "湯処ほのか（北広島）公式サイト「年末年始の営業案内」",
      "url": "https://yudokoro-honoka.jp/kitahiro/event/"
    },
    {
      "label": "えにわ温泉ほのか 公式サイト「年末年始の営業案内」",
      "url": "https://yudokoro-honoka.jp/eniwa/event/"
    },
    {
      "label": "苫小牧温泉ほのか 公式サイト「年末年始の営業案内」",
      "url": "https://yudokoro-honoka.jp/tomakomai/event/"
    },
    {
      "label": "岩見沢温泉ほのか 公式サイト「年末年始の営業案内」",
      "url": "https://yudokoro-honoka.jp/iwamizawa/event/"
    },
    {
      "label": "ふとみ銘泉 万葉の湯 公式サイト「原価度外視！新春「贅沢三昧」＆年末年始の営業のご案内」",
      "url": "https://www.manyo.co.jp/futomi/"
    }
  ],
  "sourcesCheckedAt": "2026-12-29",
  "heroAlt": "札幌・北海道のサウナ・スーパー銭湯の2026年から2027年の年末年始の営業時間と元日に開く施設を伝えるタイトルカード"
},
{
  "slug": "ryusenji-newyear-prices-2027",
  "searchTitle": "竜泉寺の湯の年末年始料金｜12月26日〜1月4日、大人1,200円の店は4店",
  "status": "published",
  "category": "event",
  "title": "同じ竜泉寺の湯なのに250円も違う！ 年末年始の大人料金は4店が1,200円、守山1,050円、豊田浄水950円",
  "lead": "竜泉寺の湯の公式サイトで確かめると、湘南茅ヶ崎店・八王子みなみ野店・草加谷塚店・横濱スパヒルズの4店は、2026年12月26日（土）〜2027年1月4日（月）が特定料金で大人の入館料は1,200円です。名古屋守山本店は同じ期間の大人入館料が1,050円、豊田浄水店はご入浴950円（朝風呂850円）と店ごとに違い、スパメッツァおおたかとサウナメッツァ大井町は金額を告知に載せず「土日祝料金」で案内しています。店ごとの料金と、招待券が使えない店を表にまとめました（2026年12月30日確認）。",
  "publishedAt": "2026-12-30",
  "updatedAt": "2026-12-30",
  "prefecture": "神奈川県",
  "facilityIds": [
    "st-kanagawa-424",
    "si-kanagawa-2187",
    "si-1973",
    "si-saitama-1545",
    "manual-aichi-ryusenji-moriyama",
    "si-4656",
    "si-chiba-23546",
    "manual-tokyo-saunametsa-oimachi",
    "si-miyagi-640"
  ],
  "points": [
    "湘南茅ヶ崎店・八王子みなみ野店・草加谷塚店・横濱スパヒルズの4店は、12月26日〜1月4日の大人入館料が1,200円、朝風呂は1,080円。小学生は茅ヶ崎・八王子・草加が400円、横濱が500円",
    "名古屋守山本店は同じ期間の大人入館料1,050円・朝風呂950円・岩盤浴900円・小学生500円。豊田浄水店はご入浴950円・朝風呂850円・岩盤浴600円・小学生400円と、告知の金額は店ごとに違う",
    "岩盤浴は茅ヶ崎・八王子が1,100円、草加谷塚と横濱スパヒルズが1,150円。同じ「特定料金」でも店で50円の差がある",
    "横濱スパヒルズ・スパメッツァおおたか・スパメッツァ仙台は、期間中は各種招待券が使えないと告知している（おおたかはクーポンも対象外）。元日発売の福袋に入る招待券を期間中に使えるかは告知に書かれていない",
    "スパメッツァおおたか・サウナメッツァ大井町・スパメッツァ仙台は告知に金額がなく、おおたかと大井町は「土日祝料金」で案内。料金は店で確かめてから行く"
  ],
  "body": [
    {
      "type": "p",
      "text": "竜泉寺の湯に年末年始に行くなら、先に決めたいのは「どの店か」です。公式サイトの告知を店ごとに開くと、特定料金の期間は湘南茅ヶ崎店・八王子みなみ野店・草加谷塚店・スパメッツァおおたか・サウナメッツァ大井町が2026年12月26日（土）〜2027年1月4日（月）でそろっていますが、金額は同じではありません。大人の入館料は1,200円の店が4つ、名古屋守山本店は1,050円、豊田浄水店は950円です。2026年12月30日に各店の公式サイトを開いて確かめた内容を、料金・営業・招待券の扱いに分けて整理します。"
    },
    {
      "type": "h2",
      "text": "9店の年末年始の料金と営業を横並びにすると、1,200円・1,050円・950円に分かれる"
    },
    {
      "type": "table",
      "caption": "竜泉寺の湯9店の年末年始（各店の公式サイトの告知、2026年12月30日確認。金額は告知の表記どおりで、税込の記載はない）",
      "head": [
        "施設名",
        "大晦日（12月31日）",
        "元日（1月1日）",
        "1月2日・3日",
        "料金や注意"
      ],
      "rows": [
        [
          "湘南RESORT SPA 竜泉寺の湯 湘南茅ヶ崎店（茅ヶ崎市）",
          "休まず営業（時間は告知に記載なし）",
          "休まず営業。元旦6:00から福袋を先着販売",
          "休まず営業",
          "12月26日〜1月4日は特定料金。大人入館料1,200円・朝風呂1,080円・岩盤浴1,100円・小学生400円・幼児無料"
        ],
        [
          "竜泉寺の湯 八王子みなみ野店（八王子市）",
          "休まず営業。通常の入浴は朝6:00〜深夜3:00（最終受付2:30）",
          "休まず営業",
          "休まず営業",
          "12月26日〜1月4日は特定料金。大人入館料1,200円・朝風呂1,080円・岩盤浴1,100円・小学生400円・幼児無料"
        ],
        [
          "竜泉寺の湯 草加谷塚店（草加市）",
          "休まず営業。通常の入浴は朝6:00〜深夜2:00（最終受付1:30）",
          "休まず営業",
          "休まず営業",
          "12月26日〜1月4日は特定日料金。大人入館料1,200円・朝風呂1,080円・岩盤浴1,150円・小学生400円・幼児無料"
        ],
        [
          "横濱スパヒルズ 竜泉寺の湯（横浜市旭区）",
          "休まず営業。通常の入浴は朝6:00〜深夜1:00（最終受付0:30）",
          "休まず営業。元旦6:00から福袋を先着販売",
          "休まず営業",
          "12月26日〜1月4日は特定日料金。入浴1,200円・朝風呂1,080円・岩盤浴1,150円・小学生500円。期間中は各種招待券が使えず、ヨガレッスンも休み"
        ],
        [
          "竜泉寺の湯 名古屋守山本店（名古屋市守山区）",
          "通常6:00〜翌2:30（最終受付1:45）",
          "通常どおり",
          "通常どおり",
          "12月26日〜1月4日は特別料金。大人入館料1,050円・朝風呂950円・岩盤浴900円・小学生500円・幼児無料。年末年始も休まず営業"
        ],
        [
          "竜泉寺の湯 豊田浄水店（豊田市）",
          "通常の入浴は朝6:00〜深夜3:00（最終受付2:30）。無休",
          "通常どおり",
          "通常どおり",
          "12月26日〜1月4日は特別日料金。ご入浴950円・朝風呂850円・岩盤浴600円・小学生400円・幼児（4歳以上）100円"
        ],
        [
          "スパメッツァ おおたか 竜泉寺の湯（流山市）",
          "入浴は朝6:00〜深夜2:00（最終受付1:30）。年中無休",
          "同じ",
          "同じ",
          "12月26日〜1月4日は土日祝料金で案内。金額は告知になし。各種招待券・クーポン・シルバー割引は期間中対象外"
        ],
        [
          "サウナメッツァ大井町（品川区。16歳以上）",
          "朝6:00〜深夜2:00（最終入館1:00）。通常の営業時間で営業",
          "同じ",
          "同じ",
          "12月26日〜1月4日は土日祝日料金を適用。金額は告知になし（通常料金表の休日は男性70分2,680円・女性100分2,680円）"
        ],
        [
          "スパメッツァ 仙台 竜泉寺の湯（仙台市泉区）",
          "入浴は朝6:00〜深夜2:00（最終受付1:30）",
          "同じ",
          "同じ",
          "12月26日〜1月4日は特定料金。金額は告知になし。期間中は火曜・木曜のシルバーデーと各種招待券が対象外。年の表記は告知にないため投稿日（2026年12月）で判断"
        ]
      ]
    },
    {
      "type": "p",
      "text": "表のとおり、同じ「年末年始の特定料金」でも店で金額が違います。豊田浄水店は入浴が950円と最も低く、名古屋守山本店が1,050円、関東の4店が1,200円で、いちばん高い1,200円と豊田浄水店の950円では250円の差です。ただし豊田浄水店と仙台の告知は期間に年が書かれておらず、この記事では投稿日（豊田浄水店は2026年12月27日、仙台は12月12日）と、12月26日が土曜・1月4日が月曜という並びから2026-27年末年始の告知と判断しています。"
    },
    {
      "type": "h2",
      "text": "関東の4店は1,200円、岩盤浴だけ茅ヶ崎・八王子より50円高い店もある"
    },
    {
      "type": "p",
      "text": "湘南茅ヶ崎店と八王子みなみ野店の告知は、2026年12月26日（土）〜2027年1月4日（月）の特定料金として、大人入館料1,200円・朝風呂1,080円・岩盤浴1,100円・小学生400円・幼児無料を載せています（茅ヶ崎は12月19日、八王子は12月18日付）。草加谷塚店（12月15日付）は入館料・朝風呂・小学生・幼児が同じで、岩盤浴だけ1,150円です。横濱スパヒルズ（12月21日付）も入浴1,200円・朝風呂1,080円・岩盤浴1,150円で、小学生は500円と4店で唯一ちがいます。なお横濱スパヒルズの告知は期間を「令和8年12月26日(土)～令和8年1月4日(月)」と書いています。1月4日が月曜になるのは2027年のため他店と同じ期間と読めますが、表記の食い違いがあるため、行く前に店で確かめてください。4店とも「年末年始も休まず営業」と案内しています。"
    },
    {
      "type": "h2",
      "text": "招待券・クーポンは期間中に使えない店がある。元日の福袋の招待券は要確認"
    },
    {
      "type": "p",
      "text": "手持ちの招待券で行く場合は、特定料金の期間（12月26日〜1月4日）を外すのがいちばん確実です。横濱スパヒルズの告知は期間中の各種招待券の利用不可とヨガレッスンの休みを、スパメッツァおおたかは各種招待券・クーポン・シルバー割引が対象外になることを、スパメッツァ仙台は火曜・木曜のシルバーデーと各種招待券が対象外になることを書いています。一方、湘南茅ヶ崎店と横濱スパヒルズは2027年1月1日（金・祝）6:00から福袋を先着で売り、福袋には入浴招待券1枚と岩盤浴招待券2枚が入ります（福袋の中身は同じ日に公開した福袋の記事にまとめました）。この招待券を特定料金の期間中に使えるかは、福袋の告知にも料金の告知にも書かれていないため、使う日は店で確かめるのが確実です。"
    },
    {
      "type": "h2",
      "text": "守山と豊田浄水は愛知の2店。朝風呂・岩盤浴・子どもの料金まで違う"
    },
    {
      "type": "p",
      "text": "名古屋守山本店は2026年12月25日付の告知で、12月26日（土）〜1月4日（月）を特別料金とし、朝風呂950円・大人入館料1,050円・岩盤浴900円・小学生500円・幼児無料としています。豊田浄水店は12月27日付の「年末年始特定日料金のお知らせ」で、12月26日（土）〜1月4日（月）を特別日料金とし、朝風呂850円・ご入浴950円・岩盤浴600円・小学生400円・幼児（4歳以上）100円と案内しています。豊田浄水店は岩盤浴が600円で、守山より300円、関東の4店より500円以上安く、幼児が無料ではなく100円かかる点も違います。豊田浄水店の通常営業は入浴が朝6:00〜深夜3:00（最終受付2:30）で、店舗ページには無休と書かれています。"
    },
    {
      "type": "h2",
      "text": "スパメッツァと大井町は「土日祝料金」。金額は店の料金表で確かめる"
    },
    {
      "type": "p",
      "text": "スパメッツァおおたかの12月15日付の告知は、2026年12月26日（土）〜2027年1月4日（月）を土日祝料金で案内するとだけ書き、金額は載せていません。入浴は朝6:00〜深夜2:00（最終受付1:30）、岩盤浴は朝6:00〜深夜1:30（最終受付0:30）、休館日は年中無休です。サウナメッツァ大井町の12月19日付「2026-2027年 年末年始営業のご案内」も、同じ期間に土日祝日料金を適用し、営業は通常の朝6:00〜深夜2:00（最終入館1:00）と案内しています。同館は16歳以上が対象で、トップページの料金表の休日欄は男性70分2,680円・女性100分2,680円・延長30分500円です（この金額は通常の休日料金で、告知の金額ではありません）。スパメッツァ仙台も告知に金額がなく、通常の休日料金は入浴1,280円・朝割1,080円・岩盤浴1,000円・小学生400円です。いずれも、年末年始の実際の支払額は店で確かめてください。"
    },
    {
      "type": "factbox",
      "title": "竜泉寺の湯の年末年始料金の要点（各店の公式サイトの告知から）",
      "rows": [
        {
          "label": "期間",
          "value": "9店とも2026年12月26日（土）〜2027年1月4日（月）。年の記載がないのは豊田浄水店と仙台、令和8年と書かれているのは横濱スパヒルズの1月側"
        },
        {
          "label": "大人の入館料",
          "value": "茅ヶ崎・八王子・草加谷塚・横濱は1,200円、守山は1,050円、豊田浄水は950円（朝風呂は1,080円・950円・850円）"
        },
        {
          "label": "岩盤浴",
          "value": "茅ヶ崎・八王子1,100円、草加谷塚・横濱1,150円、守山900円、豊田浄水600円"
        },
        {
          "label": "招待券",
          "value": "横濱・おおたか・仙台は期間中は各種招待券が対象外。おおたかはクーポン・シルバー割引も対象外"
        },
        {
          "label": "金額が告知にない店",
          "value": "スパメッツァおおたか・サウナメッツァ大井町（土日祝料金）・スパメッツァ仙台（特定料金）"
        }
      ]
    }
  ],
  "action": "行く店を決めたら、同じ期間でも店ごとに大人入館料が950円〜1,200円と違うことを前提に、朝風呂の対象時間と岩盤浴の料金まで告知で確かめる。招待券で入るなら12月26日〜1月4日を外し、福袋の招待券は使える日を店に確認する。スパメッツァ・サウナメッツァは金額が告知にないので、料金表か店舗の案内で当日の料金を確かめてから向かう",
  "caution": "料金・営業は各店の告知にもとづき、変更される場合があります。告知はいずれも税込の表記がありません。豊田浄水店とスパメッツァ仙台の告知は期間に年がなく、横濱スパヒルズの告知は1月側が令和8年と書かれているため、曜日の並びと投稿日から2026-27年末年始と判断しています。通常の営業時間は各店の公式サイトの営業案内の表記で、年末年始に変わらないかは店で確かめてください。守山の金額と営業時間は2026年12月29日の愛知の年末年始の記事で確認したものです。",
  "sources": [
    {
      "label": "湘南RESORT SPA 竜泉寺の湯 湘南茅ヶ崎店 公式サイト「【年末年始特定料金のご案内】」（2026年12月19日）",
      "url": "https://ryusenjinoyu.com/chigasaki/news/"
    },
    {
      "label": "竜泉寺の湯 八王子みなみ野店 公式サイト「【年末年始特定料金のご案内】」（2026年12月18日）",
      "url": "https://hachioji.ryusenjinoyu.com/archive-information"
    },
    {
      "label": "竜泉寺の湯 草加谷塚店 公式サイト「年末年始特定日料金のご案内」（2026年12月15日）",
      "url": "https://ryusenjinoyu.com/souka/news/?id=1912"
    },
    {
      "label": "横濱スパヒルズ 竜泉寺の湯 公式サイト「年末年始特定日料金のご案内」（2026年12月21日）",
      "url": "https://tsurugamine.ryusenjinoyu.com/2026/12/21/%e5%b9%b4%e6%9c%ab%e5%b9%b4%e5%a7%8b%e7%89%b9%e5%ae%9a%e6%97%a5%e6%96%99%e9%87%91%e3%81%ae%e3%81%94%e6%a1%88%e5%86%85-2/"
    },
    {
      "label": "竜泉寺の湯 名古屋守山本店 公式サイト「年末年始特定日料金のお知らせ」（2026年12月25日）",
      "url": "https://www.ryusenjinoyu.com/moriyama/information/%e3%80%90%e5%b9%b4%e6%9c%ab%e5%b9%b4%e5%a7%8b%e7%89%b9%e5%ae%9a%e6%97%a5%e6%96%99%e9%87%91%e3%81%ae%e3%81%8a%e7%9f%a5%e3%82%89%e3%81%9b%e3%80%91-2/"
    },
    {
      "label": "竜泉寺の湯 豊田浄水店 公式サイト「年末年始特定日料金のお知らせ」（2026年12月27日）",
      "url": "https://ryusenjinoyu.com/josui/news/?id=1080"
    },
    {
      "label": "スパメッツァ おおたか 竜泉寺の湯 公式サイト「【年末年始 特定日期間のお知らせ】」（2026年12月15日）",
      "url": "https://www.ryusenjinoyu.com/spametsaotaka/"
    },
    {
      "label": "サウナメッツァ大井町 公式サイト「2026-2027年 年末年始営業のご案内」（2026年12月19日）",
      "url": "https://ryusenjinoyu.com/saunametsaoimachi/"
    },
    {
      "label": "スパメッツァ 仙台 竜泉寺の湯 公式サイト「年末年始特定料金のお知らせ」（2026年12月）",
      "url": "https://ryusenjinoyu.com/spametsasendai/"
    }
  ],
  "sourcesCheckedAt": "2026-12-30",
  "heroAlt": "竜泉寺の湯9店の2026年から2027年の年末年始の特定料金と営業を伝えるタイトルカード"
},
{
  "slug": "sauna-fukubukuro-hatsuuri-2027",
  "searchTitle": "サウナ福袋・初売り2027｜元日6時から竜泉寺の湯8,800円、かいほつの湯4,400円",
  "status": "published",
  "category": "event",
  "title": "約17,000円分が8,800円!? サウナ福袋2027は元日の朝6時から先着順、袖ケ浦は100個限定",
  "lead": "サウナ施設の公式告知で確かめた2027年の福袋は、横濱スパヒルズ竜泉寺の湯と湘南茅ヶ崎店が2027年1月1日（金・祝）朝6時から先着で税込8,800円（約17,000円相当）、かいほつの湯が1月1日から税込4,400円・6,600円・8,800円の3種類、湯舞音 袖ケ浦店が元日開店と同時に100個限定の税込13,000円です。さふぃスパ舞子は1月1日〜3日に各6,000円の2種類、おふろcafé かりんの湯は福袋ではなく三が日に1回1,000円のガラポンを開きます。サウナハットが入る福袋、入浴券が主役の福袋、買い方の条件を表にまとめました（2026年12月30日確認）。",
  "publishedAt": "2026-12-30",
  "updatedAt": "2026-12-30",
  "prefecture": "神奈川県",
  "facilityIds": [
    "si-kanagawa-2187",
    "st-kanagawa-424",
    "fukui-kaihatsu-onsen-sauna-resort-2026",
    "st-chiba-4737",
    "si-80473",
    "si-95454",
    "st-chiba-1781"
  ],
  "points": [
    "横濱スパヒルズ竜泉寺の湯と湘南茅ヶ崎店は2027年1月1日（金・祝）朝6:00から先着で、税込8,800円（8,000円）の福袋を販売。約17,000円相当で、サウナバッグ・サウナハット・サウナマット・入浴招待券1枚・岩盤浴招待券2枚などが入る",
    "かいほつの湯のサウナグッズ福袋2027は税込4,400円（7,500円相当）・6,600円（12,000円相当）・8,800円（18,000円相当）の3種類。どの袋にもサウナハット・サウナマット・入館＆サウナガーデン無料券が入る",
    "湯舞音 袖ケ浦店は1月1日の開店と同時に限定100個を税込13,000円で販売。予約は不可で、入浴券（7店舗共通）10枚と岩盤浴優待券3枚が入る。市原ちはら台店は11,000円（15,000円相当）",
    "さふぃスパ舞子の福袋は1月1日〜3日、各6,000円（税込）の「37（サウナ）福袋」と「ととのい福袋」の2種類。かりんの湯は1月1日〜3日、1回1,000円・各日100口限定のガラポンで、1等は金券10,000円分",
    "公式の相当額と販売価格の差は、竜泉寺の湯が8,200円（約48%）、かいほつの湯が3,100円（約41%）・5,400円（45%）・9,200円（約51%）、湯舞音 市原ちはら台店が4,000円（約27%）（相当額は各告知の記載から計算）"
  ],
  "body": [
    {
      "type": "p",
      "text": "サウナ施設の福袋と初売りを公式の告知で確かめると、元日の朝6時から売るのは横濱スパヒルズ竜泉寺の湯と湘南茅ヶ崎店で、税込8,800円（約17,000円相当）、かいほつの湯は1月1日から4,400円・6,600円・8,800円の3種類を数量限定で売ります。湯舞音 袖ケ浦店は元日の開店と同時に100個限定で13,000円、さふぃスパ舞子は1月1日〜3日に各6,000円です。2026年12月30日に各施設の公式サイトとプレスリリースを開いて確かめた内容を、販売日・価格・中身・買う条件に分けて整理します。"
    },
    {
      "type": "h2",
      "text": "2027年のサウナ福袋7施設を、販売日・価格・中身で横並びにする"
    },
    {
      "type": "table",
      "caption": "サウナ福袋・初売り2027（各施設の公式サイト・公式発表、2026年12月30日確認。価格は告知の表記どおり）",
      "head": [
        "施設名",
        "販売日・時間",
        "価格",
        "主な中身",
        "数量・買う条件"
      ],
      "rows": [
        [
          "横濱スパヒルズ 竜泉寺の湯（横浜市旭区）",
          "2027年1月1日（金・祝）6:00〜",
          "8,000円（税込8,800円）。約17,000円相当",
          "サウナバッグ・サウナハット・サウナマット・ミニ巾着・オリジナルグッズ・入浴招待券1枚・岩盤浴招待券2枚",
          "数量限定・売り切れ次第終了。先着順で、入館料が必要。当店を利用した人のみ対象（12月29日付の告知）"
        ],
        [
          "湘南RESORT SPA 竜泉寺の湯 湘南茅ヶ崎店（茅ヶ崎市）",
          "2027年1月1日（金）6:00〜",
          "8,000円（税込8,800円）。約17,000円相当",
          "横濱と同じ（サウナバッグ・サウナハット・サウナマット・ミニ巾着・オリジナルグッズ・入浴招待券1枚・岩盤浴招待券2枚）",
          "数量限定・先着順。入館料が必要で、当店を利用した人のみ対象（12月23日付の告知）"
        ],
        [
          "ONSEN&SAUNA RESORT かいほつの湯（福井県）",
          "2027年1月1日〜",
          "A 4,400円（7,500円相当）／B 6,600円（12,000円相当）／C 8,800円（18,000円相当）。すべて税込",
          "どの袋にもサウナハット・サウナマット・入館＆サウナガーデン無料券",
          "数量限定・売り切れ次第終了。購入者にはお年玉スクラッチのカードを進呈（12月23日付の告知）"
        ],
        [
          "天然温泉 湯舞音 袖ケ浦店（千葉県袖ケ浦市）",
          "2027年1月1日（金・祝）開店と同時",
          "13,000円（税込）",
          "7店舗共通入浴券10枚・岩盤浴優待券3枚・袖ケ浦店オリジナルTシャツ（ネイビー・L）・クリアポーチ・サコッシュ・トートバッグ・卓上カレンダー",
          "限定100個。予約不可。1人あたりの購入数の制限なし。Tシャツの色・サイズは原則選べない（12月22日付の告知）"
        ],
        [
          "天然温泉 湯舞音 市原ちはら台店（千葉県市原市）",
          "告知に日時の記載なし",
          "11,000円（15,000円相当の物販品。税込かは告知にない）",
          "7店舗共通招待券10枚・オリジナルMOKUタオル・サウナハット・折り畳みサウナマット・レストラン・物販割引券2枚",
          "数量・買う条件は告知に記載なし（12月19日付の告知）"
        ],
        [
          "さふぃスパ舞子（神戸市垂水区・メンズサウナ）",
          "2027年1月1日（金・祝）〜1月3日（日）",
          "各6,000円（税込）",
          "37（サウナ）福袋＝37Tシャツ（M）・MOKUタオル（M）・ハッシュドビーフ・キーホルダー・無料利用券。ととのい福袋＝靴下・MOKUタオル（L）・ハッシュドビーフ・キーホルダー・無料利用券",
          "数量限定（明海グループのプレスリリース、12月24日配信）"
        ],
        [
          "おふろcafé かりんの湯（千葉県）",
          "2027年1月1日（金）〜3日（日）の各日10:00〜",
          "ガラポン1回1,000円（税込）。入館料は別",
          "福袋ではなく抽選会。1等は金券10,000円分。2等以下の景品はプレスリリース（9等まで）と公式サイトのお知らせ（10等まで）で違うため、店で確かめる",
          "各日100口限定・なくなり次第終了（公式サイトのお知らせ）"
        ]
      ]
    },
    {
      "type": "p",
      "text": "表のうち、元日の朝6時から並ぶのが前提なのは竜泉寺の湯の2店だけです。かいほつの湯と湯舞音は時間の記載が違い、かいほつの湯は「1月1日から」としか書かれていません。野天風呂 湯の郷（千葉県野田市）は12月28日（月）朝9時の「年末福袋」を12月18日付のお知らせで告知しており、その題名には「完売しました」とあります。2027年の福袋ではないため表には入れていません。"
    },
    {
      "type": "h2",
      "text": "竜泉寺の湯は元日6時に先着、入館料もかかる。朝風呂なら合計の目安は9,880円"
    },
    {
      "type": "p",
      "text": "横濱スパヒルズ竜泉寺の湯の12月29日付の告知と、湘南茅ヶ崎店の12月23日付の告知は、福袋を「竜泉寺の湯福袋 8,000円【税込8,800円】」とし、約17,000円相当の商品が入ると書いています。販売は1月1日（金）の朝6:00から、数量限定・先着順で、売り切れ次第終了です。販売場所の表記は「入館料が必要となります」で、当店を利用した人だけが対象です。両店とも同じ時期の年末年始特定料金の期間（12月26日〜1月4日）で、大人入館料は茅ヶ崎が1,200円・朝風呂1,080円、横濱が入浴1,200円・朝風呂1,080円です。福袋8,800円に朝風呂料金1,080円を足すと9,880円、通常の入館料1,200円なら10,000円が当日の支払いの目安です（朝風呂の対象時間は店舗の案内で確かめてください）。福袋の中の入浴招待券1枚と岩盤浴招待券2枚は、横濱スパヒルズの告知では特定料金の期間中は各種招待券が使えないとされているため、使う日は店に確認するのが確実です。八王子みなみ野店のお知らせ一覧（12月30日確認）には福袋の項目が見当たりませんでした。"
    },
    {
      "type": "h2",
      "text": "かいほつの湯は3種類、袋の相当額と価格の差は41〜51%"
    },
    {
      "type": "p",
      "text": "かいほつの湯の12月23日付のお知らせは、サウナグッズ福袋2027をAが4,400円（7,500円相当）、Bが6,600円（12,000円相当）、Cが8,800円（18,000円相当）とし、どの袋にもサウナハット・サウナマット・入館＆サウナガーデン無料券が入ると案内しています。相当額との差額は、Aが3,100円（約41%）、Bが5,400円（45%）、Cが9,200円（約51%）で、高い袋ほど差が大きい並びです。購入した人にはお年玉スクラッチのカードが渡されます。スクラッチは1月1日〜3日に、かいほつダイニング・Cafe&Barでの飲食、売店での1,000円以上の買い物などでも受け取れ、空くじはなく、特賞はフリータイム招待券5枚セット（3本）です。数量限定で、売り切れ次第の終了です。"
    },
    {
      "type": "h2",
      "text": "湯舞音は入浴券10枚が軸、袖ケ浦は13,000円で入浴券を土日に使い切れば12,500円相当"
    },
    {
      "type": "p",
      "text": "湯舞音 袖ケ浦店の12月22日付の告知は、2027年新春福袋を13,000円（税込）、限定100個、元日の開店と同時の発売と案内しています。福袋は7店舗共通入浴券10枚・岩盤浴優待券3枚・オリジナルTシャツなどで、告知には「7店舗共通入浴券10枚をすべて土日にご利用いただくと、入浴券だけで12,500円相当」とあり、平日に使う分は相当額が下がります。この前提で見ると、差し引きの500円で岩盤浴優待券3枚とグッズ一式が付く計算です。予約は受けず、1人あたりの購入数の制限もありません。市原ちはら台店の12月19日付の告知は、15,000円相当の物販品を11,000円で売るとし、7店舗共通招待券10枚・オリジナルMOKUタオル・サウナハット・折り畳みサウナマットなどが入ります（相当額との差は4,000円、約27%）。市原の発売日時や数量は告知に書かれていないため、店に確かめる必要があります。"
    },
    {
      "type": "h2",
      "text": "さふぃスパ舞子とかりんの湯は三が日の企画。元日は料金も違う"
    },
    {
      "type": "p",
      "text": "さふぃスパ舞子の福袋は1月1日（金・祝）〜3日（日）に各6,000円（税込）で、37（サウナ）福袋とととのい福袋の2種類です（数量限定）。同じ施設は、元日に限って平日料金2,750円のまま時間無制限で入れる「お年玉企画」を案内しています（12月30日・31日は土日祝料金3,300円）。おふろcafé かりんの湯のガラポンは1月1日〜3日の各日10:00から、各日100口の限定で1回1,000円、入館料が別に必要です。さふぃスパ舞子の年末年始の営業は12月26日付の記事に、かりんの湯のガラポンの景品は12月21日付の記事にまとめています。"
    },
    {
      "type": "factbox",
      "title": "サウナ福袋2027の要点（公式の告知から）",
      "rows": [
        {
          "label": "元日の朝6時から",
          "value": "横濱スパヒルズ竜泉寺の湯・湘南茅ヶ崎店（8,800円。入館料が別に必要）"
        },
        {
          "label": "サウナハットが入る袋",
          "value": "竜泉寺の湯2店、かいほつの湯（3種すべて）、湯舞音 市原ちはら台店。袖ケ浦店は入浴券とTシャツ・ポーチ類が中心"
        },
        {
          "label": "いちばん安い袋",
          "value": "かいほつの湯A（4,400円・税込）。次に、さふぃスパ舞子の6,000円（税込）"
        },
        {
          "label": "買い方の注意",
          "value": "竜泉寺の湯は当店の利用者のみ・先着、袖ケ浦は予約不可・限定100個。数量限定の袋は売り切れ次第終了"
        }
      ]
    }
  ],
  "action": "元日の朝6時に動ける人は竜泉寺の湯の2店、日が決められない人は1月1日〜3日に売るさふぃスパ舞子や、売り切れ次第のかいほつの湯を選ぶ。入浴券が目的なら、袖ケ浦や市原の「入浴券10枚」を、1枚あたりの価格と通える店で比べる。福袋の招待券は特定料金の期間（12月26日〜1月4日）に使えないことがあるため、使う日を店に確かめてから買う",
  "caution": "福袋の中身・価格・数量は各施設の告知にもとづき、売り切れや変更がある場合があります。市原ちはら台店の価格は税込かの記載がなく、かいほつの湯と竜泉寺の湯の相当額との差の割合はこの記事の計算です。さふぃスパ舞子の情報は主催者配信のプレスリリースによります。スパメッツァおおたか・スパメッツァ仙台など他店の2027年福袋は、公式の告知を確かめられなかったため載せていません。",
  "sources": [
    {
      "label": "横濱スパヒルズ 竜泉寺の湯 公式サイト「2027年【竜泉寺の湯 福袋】販売のお知らせ」（2026年12月29日）",
      "url": "https://tsurugamine.ryusenjinoyu.com/2026/12/29/2027%E5%B9%B4%E3%80%90%E7%AB%9C%E6%B3%89%E5%AF%BA%E3%81%AE%E6%B9%AF-%E7%A6%8F%E8%A2%8B%E3%80%91%E8%B2%A9%E5%A3%B2%E3%81%AE%E3%81%8A%E7%9F%A5%E3%82%89%E3%81%9B/"
    },
    {
      "label": "湘南RESORT SPA 竜泉寺の湯 湘南茅ヶ崎店 公式サイト「2027年【竜泉寺の湯 福袋】販売のお知らせ」（2026年12月23日）",
      "url": "https://ryusenjinoyu.com/chigasaki/news/"
    },
    {
      "label": "ONSEN&SAUNA RESORT かいほつの湯 公式サイト「お正月イベントのご案内」（2026年12月23日）",
      "url": "https://kaihotsunoyu.jp/notice/post-1637/"
    },
    {
      "label": "天然温泉 湯舞音 袖ケ浦店 公式サイト「【限定100個】2027年 新春福袋、元日開店と同時に発売！」（2026年12月22日）",
      "url": "https://yubune-sodegaura.jp/information/article/559"
    },
    {
      "label": "天然温泉 湯舞音 市原ちはら台店 公式サイト「2027年福袋販売！」（2026年12月19日）",
      "url": "https://yubune-ichihara.jp/2027%e5%b9%b4%e7%a6%8f%e8%a2%8b%e8%b2%a9%e5%a3%b2%ef%bc%81/"
    },
    {
      "label": "明海グループ プレスリリース「【年末年始特別企画】2026-2027 年末年始イベントのご案内」（さふぃスパ舞子、2026年12月24日配信）",
      "url": "https://www.zaikei.co.jp/releases/3785191/"
    },
    {
      "label": "おふろcafé かりんの湯 公式サイト「新春ガラポン」のお知らせ",
      "url": "https://www.thefarm.jp/karinnoyu/news/3114/"
    },
    {
      "label": "野天風呂 湯の郷 公式サイト「年末福袋販売完売しました」（2026年12月18日）",
      "url": "https://yuno310.com/event/2980/"
    }
  ],
  "sourcesCheckedAt": "2026-12-30",
  "heroAlt": "サウナ福袋2027と初売りの販売日・価格・中身を7施設で比べたことを伝えるタイトルカード"
},
{
  "slug": "sauna-events-january-2027-schedule",
  "searchTitle": "サウナイベント2027年1月｜札幌1月3日、熱海Fuua9日・23日、熱波甲子園18日",
  "status": "published",
  "category": "event",
  "title": "お清め熱波に熱波甲子園！ 2027年1月のサウナイベントは見逃せない日が続出、熱海Fuuaは9日・23日",
  "lead": "2027年1月のサウナイベントを公式の告知で確かめると、1月1日〜3日はおふろcafé かりんの湯の新春ガラポン（1回1,000円）、1月3日はgoodsauna & spa SAPPOROの新春お清めアウフグース（16時から女性、19時から男性）、1月9日と23日は熱海Fuuaのゲスト熱波師（無料・入館料のみ）、1月14日は福島・会津坂下のakebono no shop and saunaのオープン、1月18日は横浜・おふろの国の熱波甲子園チャンピオンカーニバルです。日付・時間・料金を日付順の表にまとめました（2026年12月30日確認）。",
  "publishedAt": "2026-12-30",
  "updatedAt": "2026-12-30",
  "prefecture": "北海道",
  "facilityIds": [
    "si-105166",
    "st-chiba-1781",
    "manual-shizuoka-fuua",
    "manual-fukushima-akebono-no-sauna",
    "si-kanagawa-2146"
  ],
  "points": [
    "goodsauna & spa SAPPOROは1月2日（土）に出張ご祈祷（関係者のみ）、1月3日（日）に新春お清めアウフグースを16時（女性サウナ室）と19時（男性サウナ室）に開催。縁起サウナは1月2日・3日の営業時間内",
    "熱海Fuuaのゲスト熱波師は1月9日（土）がレイクつちや、1月23日（土）がオカミチオ。参加は無料で入館料のみ、事前予約なし。ロウリュキャンプの回は各35名、15:00の展望サウナの回は12名",
    "akebono no shop and saunaは2027年1月14日（木）13時にオープン。通常利用は60分で平日2,000円・土日祝2,500円（税込）で、予約は2026年12月20日から公式予約サイトで受け付けている",
    "熱波甲子園2026 チャンピオンカーニバルは2027年1月18日（月）に横浜・おふろの国で開催。出場は8組のトーナメントで、主催は日本サウナ熱波アウフグース協会（JSNA）",
    "おふろcafé かりんの湯の新春ガラポンは1月1日〜3日の各日10:00から、1回1,000円（税込）で各日100口限定。入館料は別に必要"
  ],
  "body": [
    {
      "type": "p",
      "text": "2027年1月のサウナイベントで、参加の条件がはっきりしているのは次の6件です。札幌のgoodsauna & spa SAPPOROは1月3日（日）16時から女性サウナ室、19時から男性サウナ室で新春お清めアウフグースを開きます。熱海のオーシャンスパ Fuuaは1月9日（土）と23日（土）にゲスト熱波師が登場し、参加は入館料のみで事前予約は不要です。横浜・おふろの国では1月18日（月）に熱波甲子園のチャンピオンカーニバルがあります。2026年12月30日に主催者・施設の公式発表を開いて確かめた日付・時間・料金を、日付順にそろえます。"
    },
    {
      "type": "h2",
      "text": "2027年1月のサウナイベント6件を日付順に並べる"
    },
    {
      "type": "table",
      "caption": "2027年1月のサウナイベント（各施設・主催者の公式発表、2026年12月30日確認）",
      "head": [
        "イベント",
        "日付・時間",
        "場所",
        "内容",
        "料金・条件"
      ],
      "rows": [
        [
          "おふろcafé かりんの湯 新春ガラポン",
          "1月1日（金）〜3日（日）の各日10:00から",
          "千葉県（おふろcafé かりんの湯）",
          "抽選会（プレスリリースは「ハズレなし」と記載）。1等は金券10,000円分。2等以下の景品はプレスリリース（9等まで）と公式サイトのお知らせ（10等まで）で違うため、店で確かめる",
          "1回1,000円（税込）。各日100口限定でなくなり次第終了。入館料は別"
        ],
        [
          "goodsauna & spa SAPPORO すすきの商売繁盛・新春健康祈願祭",
          "1月2日（土）9:30頃から出張ご祈祷（関係者のみ）。1月3日（日）に新春お清めアウフグース＝16時から女性サウナ室、19時から男性サウナ室。縁起サウナは1月2日・3日の営業時間内",
          "札幌市（複合施設COCONO SUSUKINO内）",
          "彌彦神社（伊夜日子神社）の神職によるご祈祷を受けたヴィヒタ・アロマ・日本酒を使ったアウフグース。初開催",
          "イベント個別の料金・申込方法は発表になし。通常料金は1時間まで1,780円、1〜3時間2,980円（会員2,480円）、3時間以上4,480円（会員3,980円）。土日祝は200円加算"
        ],
        [
          "熱海Fuua ゲスト熱波師（レイクつちや）",
          "1月9日（土）13:30・15:00・17:30",
          "静岡県熱海市（オーシャンスパ Fuua）",
          "3階ロウリュキャンプで13:30と17:30。15:00は7階女性浴場内の展望サウナで、女性入館者のみ",
          "無料（入館料に含む）。事前予約なし。3階アタミリビングのインフォメーションで受付。定員はロウリュキャンプ各35名、展望サウナ12名"
        ],
        [
          "akebono no shop and sauna オープン",
          "1月14日（木）13時",
          "福島県会津坂下町（曙酒造の敷地内）",
          "酒蔵の敷地内に開くサウナ。ストーンサウナと薪サウナの2室",
          "予約は2026年12月20日から公式予約サイトで受付。60分は平日2,000円・土日祝2,500円（税込）。貸切120分は1組最大6名で15,000円から"
        ],
        [
          "熱波甲子園2026 チャンピオンカーニバル",
          "1月18日（月）。開始時刻は発表になし",
          "横浜・おふろの国（神奈川県横浜市）",
          "出場8組のトーナメント。1回戦の組み合わせは当日抽選。決勝と3位決定戦あり",
          "観戦チケットは販売ページで案内。価格はこの記事の確認時点で確かめられていない。主催は日本サウナ熱波アウフグース協会（JSNA）"
        ],
        [
          "熱海Fuua ゲスト熱波師（オカミチオ）",
          "1月23日（土）13:30・15:00・17:30・19:30",
          "静岡県熱海市（オーシャンスパ Fuua）",
          "3階ロウリュキャンプで13:30・17:30・19:30。15:00は5階男性浴場内の展望サウナで、男性入館者のみ",
          "無料（入館料に含む）。事前予約なし。定員はロウリュキャンプ各35名、展望サウナ12名"
        ]
      ]
    },
    {
      "type": "p",
      "text": "表は日付順ですが、実際に予定を組むときは「何時に、誰が、いくらで入れるか」が決め手になります。条件が重なる質問を、告知の範囲で答えます。"
    },
    {
      "type": "h2",
      "text": "札幌の1月3日、女性は16時・男性は19時。通常料金の目安は3,180円"
    },
    {
      "type": "p",
      "text": "goodsaunaを運営するgooddaysホールディングスは、2026年12月28日のプレスリリースで、「すすきの商売繁盛・新春健康祈願祭」を2027年1月2日（土）・3日（日）に初開催すると発表しました。出張ご祈祷は1月2日9:30頃からで関係者のみの参加です。一般の利用者が参加できるのは、1月3日（日）の新春お清めアウフグース（16時から女性サウナ室、19時から男性サウナ室）と、1月2日・3日の営業時間内の縁起サウナです。イベント個別の料金は発表に載っていません。施設の通常料金は1〜3時間が2,980円（会員2,480円）で、土日祝は200円を加算するとあるため、1月3日（日）に非会員が1〜3時間のコースで入る場合の目安は3,180円です（会員料金への加算の扱いは書かれていません）。夜に参加する男性は19時の回に合わせて入館する形になり、深夜2時〜朝6時の滞在には1,000円が加算されます。"
    },
    {
      "type": "h2",
      "text": "熱海Fuuaの1月9日は女性のみの回あり、23日は男性のみ。予約はなく先着"
    },
    {
      "type": "p",
      "text": "オーシャンスパ Fuuaの公式告知によると、1月9日（土）はアウフギーサーのレイクつちやさんが13:30と17:30に3階ロウリュキャンプへ、15:00に7階女性浴場内の展望サウナへ登場します（展望サウナは女性入館者のみ）。1月23日（土）はオカミチオさんが13:30・17:30・19:30にロウリュキャンプへ、15:00に5階男性浴場内の展望サウナへ登場し（男性入館者のみ）、15:00の回は定員12名です。参加は無料でFuuaの入館料に含まれ、事前予約はなく、入館後に3階アタミリビングのインフォメーションで受け付けます。15:00の展望サウナ回に申し込むと参加用リストバンドを配り、参加は1人1回までで、空きがあれば2回目以降も受け付けます。各回の定員に達し次第締め切りです。展望サウナは2026年12月20日にリニューアルしたばかりで、リニューアルの内容は12月23日付の記事にまとめています。"
    },
    {
      "type": "h2",
      "text": "熱波甲子園は1月18日（月）の横浜。観戦チケットの価格は確かめられていない"
    },
    {
      "type": "p",
      "text": "日本サウナ熱波アウフグース協会（JSNA）の公式サイトは、「熱波甲子園2026 チャンピオンカーニバル」を2027年1月18日（月）に横浜・おふろの国で開くと案内しています。出場は、蔵前温泉さらさのゆ、グラサウナーあっきー、さがの温泉 天山の湯、Kuumaもとし、サウナ＆カプセル キュア国分町、SPA & SAUNA オスパー、北投の湯 いわき健康センター、林檎の湯屋おぶ〜の8組で、1回戦の組み合わせは当日の抽選です。審査委員長は望月義尚さん（株式会社アクトパス代表取締役）、審査員は吉田健さん、ヨモギーさん、みかんさんです。観戦チケットは販売ページへのリンクで案内されていますが、販売ページを開けなかったため価格・定員・開始時刻は確かめられていません。行く場合は、公式サイトのリンクから最新の案内を見てください。"
    },
    {
      "type": "h2",
      "text": "1月14日のオープンは、酒蔵のサウナ。予約は12月20日から"
    },
    {
      "type": "p",
      "text": "福島県会津坂下町の曙酒造は、akebono no shop and saunaを2027年1月14日（木）13時にオープンすると公式サイトで告知しています。予約受付は12月20日に始まっており、通常利用は60分が平日2,000円・土日祝2,500円、90分が2,500円・3,000円、120分が3,000円・3,500円（いずれも税込）です。1月14日は木曜日なので、60分なら2,000円の平日料金にあたります。男女共用のUNISEX DAY、MEN'S DAY、WOMEN'S DAY、貸切のPRIVATE SAUNA DAY、毎月5日のAIZU DAYがあり、すべて水着着用です。貸切サウナは120分で1組最大6名が15,000円から、7〜10名が20,000円からです。開業日の詳しい営業時間は、公式の予約サイトで確かめてください。"
    },
    {
      "type": "factbox",
      "title": "2027年1月のサウナイベントの要点（公式の告知から）",
      "rows": [
        {
          "label": "予約なしで参加",
          "value": "熱海Fuuaのゲスト熱波師（1月9日・23日、入館料のみ）、かりんの湯のガラポン（1月1日〜3日、1回1,000円）"
        },
        {
          "label": "男女で時間が違う",
          "value": "札幌の1月3日は女性16時・男性19時。Fuuaの15:00の展望サウナは1月9日が女性のみ、1月23日が男性のみ"
        },
        {
          "label": "予約が必要",
          "value": "akebono no shop and saunaは公式予約サイト（12月20日から）。熱波甲子園は観戦チケットの販売ページ"
        },
        {
          "label": "確かめられなかったこと",
          "value": "熱波甲子園の観戦チケット価格・定員・開始時刻。札幌のイベント個別の料金"
        }
      ]
    }
  ],
  "action": "三が日に動ける人は札幌の1月3日（女性16時・男性19時）とかりんの湯のガラポン、週末なら熱海Fuuaの1月9日か23日を選ぶ。1月18日（月）に横浜へ行くなら熱波甲子園の観戦チケットを公式サイトのリンクから確かめる。予約が必要なのはakebono no shop and saunaで、60分2,000円（平日）から、公式の予約サイトから入る",
  "caution": "日付・時間・料金は各施設・主催者の発表にもとづき、変更される場合があります。熱波甲子園の観戦チケットの価格・定員・開始時刻は確かめられていません。千葉・船橋の「バイブリーサウナ」は1月10日グランドオープンとの表示が公式Instagramにある一方、公式サイトに日付がなく「年内」とも書かれているため、この記事の表には載せていません。札幌の料金の目安は、通常料金に土日祝の200円を足した計算です。",
  "sources": [
    {
      "label": "gooddaysホールディングス プレスリリース「2027年の初詣は”サウナ”！ …goodsauna & spa SAPPOROで1月2日に初開催」（2026年12月28日）",
      "url": "https://prtimes.com/main/html/rd/p/000000146.000046420.html"
    },
    {
      "label": "オーシャンスパ Fuua 公式サイト「ゲスト熱波師イベント 2027年1月」",
      "url": "https://www.atamibayresort.com/fuua-topix-aufguss-event202701-1/"
    },
    {
      "label": "曙酒造 公式サイト「akebono no shop and sauna」のお知らせ（2027年1月14日オープン）",
      "url": "https://akebono-syuzou.com/archives/2145"
    },
    {
      "label": "日本サウナ熱波アウフグース協会（JSNA）公式サイト「熱波甲子園」",
      "url": "https://neppa.jp/koshien/"
    },
    {
      "label": "おふろcafé かりんの湯 公式サイト「新春ガラポン」のお知らせ",
      "url": "https://www.thefarm.jp/karinnoyu/news/3114/"
    }
  ],
  "sourcesCheckedAt": "2026-12-30",
  "heroAlt": "2027年1月のサウナイベント6件の日付・時間・料金を日付順に並べたことを伝えるタイトルカード"
},
{
  "slug": "shizuoka-gifu-mie-spa-sauna-newyear-hours-2027",
  "searchTitle": "静岡・岐阜・三重のサウナ・スーパー銭湯の年末年始営業時間2026-27｜元日も開く8施設",
  "status": "published",
  "category": "event",
  "title": "元日の朝5時に「元日風呂」！ 静岡・岐阜・三重の年末年始サウナ、8施設が元日営業・SOGIは元日休み",
  "lead": "静岡・岐阜・三重で、公式の告知を確かめた範囲で大晦日の夜に日付をまたいで入れるのは、大垣コロナの湯（岐阜・翌1時まで）、新岐阜サウナ（男性専用・翌10時まで）、サウナしきじと沼津・湯河原温泉 万葉の湯（ともに24時間）です。元日の朝は湯どころ みのり（岐南町）が5時の元日風呂、大垣コロナの湯が6時から入れます。9施設の年末年始の営業を2026年12月30日時点の公式告知で確かめ、元日も開く8施設と、元日を休むバーデンパークSOGIを表にまとめました。",
  "publishedAt": "2026-12-30",
  "updatedAt": "2026-12-30",
  "prefecture": "静岡県",
  "facilityIds": [
    "manual-gifu-ogaki-korona",
    "manual-gifu-new-gifu-sauna",
    "manual-shizuoka-sauna-shikiji",
    "manual-shizuoka-manyo-numazu",
    "manual-gifu-yudokoro-minori",
    "manual-mie-aquaignis",
    "manual-gifu-yunohana-island",
    "manual-gifu-mitsumine",
    "manual-gifu-badenpark-sogi"
  ],
  "points": [
    "元日も営業を確かめた8施設：みのりは朝5時（元日風呂）、大垣コロナの湯とアクアイグニス片岡温泉は6時（アクアイグニスは通常表示）、湯の華アイランドは11時、三峰は12時から。しきじ・万葉の湯・新岐阜サウナは年中無休・休まず営業の表示",
    "大晦日に日付をまたげるのは大垣コロナの湯（翌1時）、新岐阜サウナ（男性専用・翌10時）、しきじと万葉の湯（24時間）。三峰は21時、湯の華アイランドは20時、バーデンパークSOGIは18時で閉まる",
    "バーデンパークSOGIは2027年1月1日が休業、1月2日は13時〜22時。三峰は元日12時開館、湯の華アイランドは元日11時開館（1月2日は9時から通常）",
    "特別料金：みのりは12月26日〜1月4日が大人1,000円、新岐阜サウナは12月26日〜1月3日が入館料2,100円、しきじは12月26日〜1月5日が1,900円、アクアイグニス片岡温泉は12月28日〜1月1日が土日祝料金の1,400円"
  ],
  "body": [
    {
      "type": "p",
      "text": "静岡・岐阜・三重でサウナやスーパー銭湯の年末年始を過ごすなら、先に決めたいのは「大晦日に日付をまたげるか」と「元日は何時から入れるか」の2点です。2026年12月30日に、9施設それぞれの公式サイトの告知（お知らせ画像・PDFを含む）を開いて確かめました。年末年始専用の時刻が告知にない施設は、公式ページに載る通常の営業時間を「通常表示」として書き、特別な時刻とは区別しています。確かめられなかった日は「公式で未確認」と書きました。東京・横浜・大阪・愛知の同じ形式のまとめ（/news/tokyo-sento-newyear-hours-2027/、/news/yokohama-spa-newyear-hours-2027/、/news/osaka-spa-newyear-hours-2027/、/news/aichi-spa-newyear-hours-2027/）とあわせて、行き先選びに使えます。"
    },
    {
      "type": "h2",
      "text": "9施設の年末年始の営業と特別料金の早見表"
    },
    {
      "type": "p",
      "text": "表の時刻は、各施設の公式告知に書かれた入浴施設の営業時間です。「通常表示」は年末年始専用の告知がなく、公式ページの通常の時刻を載せたものです。料金は税込で、告知に金額があるものだけを書いています。"
    },
    {
      "type": "table",
      "caption": "静岡・岐阜・三重のサウナ・スーパー銭湯9施設の年末年始営業（各施設の公式サイトの告知、2026年12月30日確認）",
      "head": [
        "施設名",
        "大晦日（12月31日）",
        "元日（1月1日）",
        "1月2日・3日",
        "特別料金など"
      ],
      "rows": [
        [
          "湯どころ みのり（岐阜県岐南町）",
          "通常表示は6:00〜24:00（最終受付23:00）。食事処で大晦日限定の年越しそば",
          "朝5時（元日風呂）〜24時",
          "朝6時〜24時（1月2日以降）",
          "12月26日〜1月4日は大人1,000円・小人500円・朝風呂950円・入浴と岩盤のセット1,500円"
        ],
        [
          "天然温泉 三峰（岐阜県可児市）",
          "21時閉館（入浴の最終受付20時30分）",
          "12時開館",
          "通常営業（通常表示は10:00〜22:30、最終受付22:00）",
          "12月28日〜1月4日は休日料金（大人950円・小学生480円、平日は850円・430円）"
        ],
        [
          "湯の華アイランド（岐阜県可児市）",
          "20時閉店（受付は19時まで）。年越しそばを特別価格で提供",
          "朝11時から営業（初湯・お年玉プレゼント）。湯の華市場・食堂は元旦休業",
          "1月2日は朝9時から通常営業。1月3日・4日は新春ビンゴ大会",
          "年末年始の入泉割引優待券を配布。入浴料金の特別設定は告知で未確認"
        ],
        [
          "天然温泉 大垣コロナの湯（岐阜県大垣市）",
          "6:00〜25:00（翌1時）",
          "6:00〜25:00（翌1時）",
          "1月2日は6:00〜25:00、1月3日は6:00〜24:00",
          "特別料金の告知は営業時間の表に記載なし（公式で未確認）"
        ],
        [
          "新岐阜サウナ（岐阜市・男性専用）",
          "営業時間は11:00〜翌10:00（年中無休の表示。年末年始専用の時刻は告知なし）",
          "同じく11:00〜翌10:00の表示。元日の朝は10時まで",
          "同じ表示",
          "12月26日〜1月3日は入館料2,100円（金ステッカー2,000円）・こども1,000円。年末年始宿泊プランは12月25日〜1月2日"
        ],
        [
          "アクアイグニス片岡温泉（三重県菰野町）",
          "休まず営業。通常表示は6:00〜24:00",
          "休まず営業。通常表示は同じ",
          "1月2日以降は通常（平日800円・土日祝1,400円）",
          "12月28日〜1月1日は土日祝料金（大人1,400円・子供700円）"
        ],
        [
          "バーデンパークSOGI（岐阜県土岐市）",
          "10:00〜18:00（最終入館17:30）。プールは休止",
          "休業",
          "1月2日は13:00〜22:00（最終入館21:30、プールは休止）。1月3日から通常営業",
          "料金の特別設定は告知で未確認（通常は大人800円・子供400円）"
        ],
        [
          "サウナしきじ（静岡市駿河区）",
          "24時間・年中無休の表示。お食事処は9:00〜21:00（この日だけ短縮）",
          "24時間・年中無休の表示。お食事処は9:00〜22:00",
          "同じ表示",
          "12月26日〜1月5日は1日入場券・宿泊券が1,900円（女性入場券と男性タイムサービスは通常料金）"
        ],
        [
          "沼津・湯河原温泉 万葉の湯（静岡県沼津市）",
          "年末年始も24時間・休まず営業と案内。11:30から年越しそば",
          "休まず営業。15時からぜんざいの振る舞い",
          "1月1日〜3日の12時から甘酒の振る舞い",
          "12月31日〜1月3日は土日祝料金（既存の記事で詳しく整理）"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "大晦日に年を越せる施設：大垣コロナの湯は翌1時、しきじと万葉の湯は24時間"
    },
    {
      "type": "p",
      "text": "12月31日の夜に日付をまたいで入れると確かめられたのは、4施設です。大垣コロナの湯は12月25日〜1月2日の温泉が6:00〜25:00（翌1時）で、大晦日も元日も同じです。新岐阜サウナ（男性専用）は11:00〜翌10:00の年中無休、サウナしきじは24時間・年中無休と公式に表示しています。沼津・湯河原温泉 万葉の湯は年末年始も24時間で休まず営業すると案内しており、12月31日11:30から年越しそばも出ます（12月イベントと年末年始の記事に整理しました：/news/manyo-numazu-december-events-2026/）。逆に、大晦日に早く閉まる施設もあります。バーデンパークSOGIは18時、湯の華アイランドは20時（受付19時まで）、三峰は21時（最終受付20時30分）です。みのりとアクアイグニス片岡温泉は通常表示で24時までなので、日付はまたげません。年越しを湯船で迎えたい人は、上の4施設から選んでください。"
    },
    {
      "type": "h2",
      "text": "元日の朝から入れる施設：みのりは5時、大垣コロナの湯とアクアイグニスは6時"
    },
    {
      "type": "p",
      "text": "1月1日（金・祝）の朝に入れるのは、湯どころ みのりが朝5時の元日風呂（この日だけの設定で、通常は朝6時）、大垣コロナの湯が朝6時、アクアイグニス片岡温泉が通常表示で朝6時です。しきじと万葉の湯は24時間営業なので、元日の未明から入れます。新岐阜サウナは前日11時から翌朝10時までの営業で、元日の朝は10時までです。湯の華アイランドは元日だけ「初湯」として朝11時から、三峰は12時から営業します。朝一番で初日の出に合わせて入りたい場合は、みのり・大垣コロナの湯・しきじ・万葉の湯が選択肢になります。みのりは12月26日〜1月4日が特別料金で、朝風呂は950円と告知されています（対象の時間帯は告知に書かれていません）。"
    },
    {
      "type": "h2",
      "text": "年始に休む・遅く開く施設：SOGIは元日休業、三峰は12時、湯の華アイランドは11時"
    },
    {
      "type": "p",
      "text": "今回の9施設で、元日に入浴施設そのものが休みなのはバーデンパークSOGI（1月1日が休業、1月2日は13時開館）です。三峰は元日が12時開館で、1月2日以降は通常営業に戻ります。湯の華アイランドは元旦は初湯として11時開館で、湯の華市場と湯の華食堂は元旦が休業日です。1月2日は朝9時から通常営業と告知されています。なお、1月2日に営業時間が変わる施設は他にもあります。SOGIは13時〜22時で、1月3日から通常に戻ります。"
    },
    {
      "type": "h2",
      "text": "条件が重なる質問に答える：夜に年越し、元日の朝にまた入る場合"
    },
    {
      "type": "p",
      "text": "「大晦日の夜に年を越して、元日の朝にもう一度入りたい」なら、大垣コロナの湯（12月31日6:00〜翌1:00、元日は6:00から）が、日付をまたいだあとも同じ施設で入り直せます。24時間営業のしきじや万葉の湯なら、一晩中いても追加の入館が要りません（しきじは12月26日〜1月5日が1日入場券1,900円。万葉の湯は12月31日〜1月3日が土日祝料金）。「元日の朝5時から、岐阜で、大人1人で入る」なら、湯どころ みのり（朝5時〜24時、12月26日〜1月4日は大人1,000円、朝風呂は950円）です。「元日の朝イチは、静岡で入りたい」なら、24時間営業のしきじか万葉の湯になります。「元日に岐阜で、午前中に入れない予定の人」は、三峰（12時から）や湯の華アイランド（11時から）が候補です。"
    },
    {
      "type": "factbox",
      "title": "静岡・岐阜・三重の年末年始の要点（公式サイトの告知から、2026年12月30日確認）",
      "rows": [
        {
          "label": "大晦日に日付をまたぐ",
          "value": "大垣コロナの湯（翌1時）、新岐阜サウナ（翌10時）、しきじ・万葉の湯（24時間）"
        },
        {
          "label": "元日の朝が早い",
          "value": "みのり（5時）、大垣コロナの湯・アクアイグニス片岡温泉（6時）"
        },
        {
          "label": "元日に休む・遅く開く",
          "value": "バーデンパークSOGI（1月1日休業）、三峰（12時）、湯の華アイランド（11時）"
        },
        {
          "label": "特別料金の期間",
          "value": "みのり12月26日〜1月4日、新岐阜サウナ12月26日〜1月3日、しきじ12月26日〜1月5日、アクアイグニス12月28日〜1月1日"
        }
      ]
    },
    {
      "type": "h2",
      "text": "行く前の注意：最終受付と特別料金、混雑"
    },
    {
      "type": "p",
      "text": "年末年始は閉館時刻だけでなく、最終受付が早まる施設があります。三峰は大晦日の入浴の最終受付が20時30分、湯の華アイランドは受付が19時まで、バーデンパークSOGIは12月30日・31日とも最終入館17時30分で、プールの最終受付は30日が16時で、31日は休止です。しきじのお食事処は、12月31日だけ21時までに短縮されます。入浴料金は、みのり・三峰・アクアイグニス・しきじ・新岐阜サウナで特別料金や休日料金になるため、通常の平日料金のつもりで行くと差が出ます。公式の告知は予告なく変わる場合があります。出発前に、各施設の公式サイトで最新のお知らせを確かめてください。"
    }
  ],
  "action": "年越しを湯船で迎えるなら、大垣コロナの湯（翌1時まで）か、24時間営業のしきじ・万葉の湯、男性なら新岐阜サウナ（男性専用・11:00〜翌10:00）。元日の朝一番は、みのり（朝5時）か大垣コロナの湯（朝6時）。バーデンパークSOGIは元日休業、三峰は元日12時から",
  "caution": "営業時間・料金は各施設の公式告知にもとづき、変更される場合があります。大垣コロナの湯・みのり・三峰・SOGI・アクアイグニス・しきじは告知の画像やPDFの文字を読み取って記載しました。新岐阜サウナ・アクアイグニス片岡温泉・サウナしきじの時刻は、年末年始専用の告知ではなく公式ページの通常表示にもとづきます。訪問前に各施設の公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "天然温泉 三峰 公式サイト「年末年始のご案内」（2026年12月5日）",
      "url": "https://www.mitsumine-onsen.com/topics"
    },
    {
      "label": "湯の華アイランド 公式サイト「年末年始のご案内」",
      "url": "https://www.spa-yunohana.com/"
    },
    {
      "label": "湯どころ みのり 公式サイト「年末年始 入館料（特別料金）のご案内」（2026年12月13日）",
      "url": "https://yudocoro-minori.com/news/%e5%b9%b4%e6%9c%ab%e5%b9%b4%e5%a7%8b%e3%80%80%e5%85%a5%e9%a4%a8%e6%96%99%ef%bc%88%e7%89%b9%e5%88%a5%e6%96%99%e9%87%91%ef%bc%89%e3%81%ae%e3%81%94%e6%a1%88%e5%86%85/"
    },
    {
      "label": "天然温泉 大垣コロナの湯 公式サイト「年末年始 営業時間のお知らせ」（2026年12月18日）",
      "url": "https://www.korona.co.jp/onsen/storenews/ogk/825"
    },
    {
      "label": "新岐阜サウナ 公式サイト（年末年始料金・営業時間）",
      "url": "https://new-gifu-sauna.com/"
    },
    {
      "label": "アクアイグニス 公式サイト「【片岡温泉】年末年始のご入浴料金について」（2026年12月20日）",
      "url": "https://aquaignis.jp/article_select.php?id=683"
    },
    {
      "label": "バーデンパークSOGI 公式サイト「年末年始の営業時間のお知らせ」（2026年11月27日）",
      "url": "https://www.badenpark.net/topics/?p=402"
    },
    {
      "label": "サウナしきじ 公式サイト「年末年始 特別料金およびお食事処営業時間のお知らせ」（2026年12月21日）",
      "url": "https://www.saunashikiji.jp/%E5%B9%B4%E6%9C%AB%E5%B9%B4%E5%A7%8B-%E5%96%B6%E6%A5%AD%E6%99%82%E9%96%93%E3%81%AE%E3%81%8A%E7%9F%A5%E3%82%89%E3%81%9B/index.html"
    },
    {
      "label": "沼津・湯河原温泉 万葉の湯 公式サイト（年末年始特別期間のご案内）",
      "url": "https://www.manyo.co.jp/numazu/"
    }
  ],
  "sourcesCheckedAt": "2026-12-30",
  "heroAlt": "静岡・岐阜・三重のサウナ・スーパー銭湯の2026年から2027年の年末年始の営業時間と元日に開く施設を伝えるタイトルカード"
},
{
  "slug": "miyagi-kitakanto-spa-sauna-newyear-hours-2027",
  "searchTitle": "宮城・北関東のサウナ・スーパー銭湯の年末年始営業時間2026-27｜元日も開く8施設",
  "status": "published",
  "category": "event",
  "title": "23時50分、男だけの年越しアウフグース！ 宮城・北関東の年末年始サウナ、元日は朝6時から8施設が続々営業",
  "lead": "宮城・北関東（茨城・栃木・群馬）で、公式の告知を確かめた範囲で大晦日の夜に日付をまたいで入れると考えられるのは、仙台コロナの湯（宮城・翌2時まで）、スパメッツァ仙台（通常表示で翌2時まで）、湯楽の里 伊勢崎店（通常表示で翌1時まで）の3施設です。湯楽の里 日立店は、男性限定の年越しアウフグースが23時50分に始まります（大晦日の閉館時刻は告知で未確認）。元日の朝は、仙台コロナの湯が6時、日立店が前売り制の初日の出風呂で6時、アクアイグニス仙台の藤塚の湯が7時から入れます。9施設を2026年12月30日時点の公式告知で確かめました。東北の宮城以外（青森・岩手・秋田・山形・福島）は、今季の告知を確かめられた施設がありませんでした。",
  "publishedAt": "2026-12-30",
  "updatedAt": "2026-12-30",
  "prefecture": "宮城県",
  "facilityIds": [
    "st-miyagi-1410",
    "si-miyagi-23215",
    "si-miyagi-640",
    "st-tochigi-1517",
    "si-1266",
    "st-ibaraki-1654",
    "si-ibaraki-1141",
    "st-ibaraki-1651",
    "st-ibaraki-4554"
  ],
  "points": [
    "元日の営業を公式で確かめた8施設：仙台コロナの湯（6時）、日立店（前売り制の初日の出風呂で6時）、藤塚の湯（7時）、栃木・土浦・つくば・ひたちなかは8時から。伊勢崎店も休まず営業（通常9時から）",
    "大晦日に日付をまたげるのは、仙台コロナの湯（12月25日〜1月5日は毎日6:00〜26:00）、スパメッツァ仙台（通常表示で翌2時）、湯楽の里 伊勢崎店（通常表示で翌1時）。日立店は12月31日23時50分から男性限定の年越しアウフグース（17時・20時の回も男性限定）",
    "湯楽の里・喜楽里の店は12月26日〜1月5日が特定料金：栃木は大人1,120円、伊勢崎は1,080円、土浦は1,050円、つくば喜楽里別邸は1,600円。日立店は12月26日〜1月4日の年末年始キャンペーン",
    "アクアイグニス仙台の藤塚の湯は12月31日が9:00〜18:00、1月1日が7:00〜18:00（最終受付17:00）。スパメッツァ仙台は12月26日〜1月4日が特定料金で、各種招待券は使えない"
  ],
  "body": [
    {
      "type": "p",
      "text": "宮城と北関東でサウナ・スーパー銭湯の年末年始を過ごすなら、決めたいのは「大晦日に日付をまたげるか」「元日は何時から入れるか」「特定料金はいくらか」の3点です。2026年12月30日に、9施設それぞれの公式サイトの告知（お知らせ画像・PDFを含む）を開いて確かめました。年末年始専用の時刻が告知にない施設は、公式ページの通常の営業時間を「通常表示」として書き、特別な時刻と区別しています。確かめられなかった項目は「公式で未確認」と書きました。東京・横浜・大阪・愛知の同じ形式のまとめ（/news/tokyo-sento-newyear-hours-2027/、/news/yokohama-spa-newyear-hours-2027/、/news/osaka-spa-newyear-hours-2027/、/news/aichi-spa-newyear-hours-2027/）もあわせて見られます。"
    },
    {
      "type": "h2",
      "text": "9施設の年末年始の営業と特定料金の早見表"
    },
    {
      "type": "p",
      "text": "湯楽の里・喜楽里の6店は、運営会社が2026年12月25日に「年末年始の営業と特定期間についてのお知らせ」を出し、12月26日（土）〜1月5日（火）を特定料金の期間としています。各店の営業時間と料金は店ごとに違うため、店別の告知を確かめて表にしました。"
    },
    {
      "type": "table",
      "caption": "宮城・北関東のサウナ・スーパー銭湯9施設の年末年始営業（各施設の公式サイトの告知、2026年12月30日確認）",
      "head": [
        "施設名",
        "大晦日（12月31日）",
        "元日（1月1日）",
        "1月2日・3日",
        "特別料金など"
      ],
      "rows": [
        [
          "天然温泉 仙台コロナの湯（宮城県）",
          "6:00〜26:00（翌2時）",
          "6:00〜26:00（翌2時）",
          "1月2日・3日とも6:00〜26:00（1月5日まで毎日同じ）",
          "特別料金の記載は営業時間のお知らせに無し（公式で未確認）"
        ],
        [
          "アクアイグニス仙台 藤塚の湯（宮城県）",
          "9:00〜18:00（最終受付17:00）",
          "7:00〜18:00（最終受付17:00）。屋上は6時から初日の出の特別開放",
          "通常営業（土日は9:00〜22:00、最終受付21:00）。1月2日・3日は入浴回数券と福袋の新春販売",
          "料金の特別設定は告知で未確認"
        ],
        [
          "スパメッツァ仙台 竜泉寺の湯（宮城県）",
          "通常表示は6:00〜26:00（最終受付25:30）。年末年始専用の時刻は告知なし",
          "通常表示は同じ（元日の営業は告知に明記なし）",
          "通常表示は同じ",
          "12月26日〜1月4日は特定料金（金額は告知になし）。各種招待券・火曜木曜のシルバーデーは対象外"
        ],
        [
          "栃木温泉 湯楽の里（栃木県）",
          "休まず営業。8時30分から（通常どおり）",
          "休まず営業。朝8時から",
          "8時30分から営業（元日以外は通常どおり）",
          "12月26日〜1月5日は大人1,120円・こども550円。露天の天然温泉は入湯税50円が別（12歳以上）"
        ],
        [
          "湯楽の里 伊勢崎店（群馬県）",
          "朝8時から営業（他の日は9時から）。通常表示は9時〜深夜1時（最終受付24:30）",
          "休まず営業。9時から（通常どおり）",
          "9時から営業（通常どおり）",
          "12月26日〜1月5日は大人1,080円・こども500円"
        ],
        [
          "湯楽の里 土浦店（茨城県）",
          "休まず営業。9時から（通常どおり）",
          "休まず営業。朝8時から",
          "9時から営業（元日以外は通常どおり）",
          "12月26日〜1月5日は大人1,050円・こども450円"
        ],
        [
          "湯楽の里 日立店（茨城県）",
          "12月31日は年越し「狼龍祭」。男性限定のアウフグースが17時と20時、男性限定の年越しアウフグースが23時50分から。閉館時刻は告知で未確認（通常表示は深夜1時）",
          "初日の出風呂は朝6時開館。前売りチケット（限定200名）が無いと入館できない",
          "1月1日〜3日はシャボン玉風呂（女性限定・14時と18時）や獅子舞など",
          "12月26日〜1月4日が年末年始キャンペーン（メンバーポイント2倍など）。入浴料金は告知の画像に記載なし"
        ],
        [
          "ひたちなか温泉 喜楽里別邸（茨城県）",
          "休まず営業。8時〜23時（通常どおり）",
          "休まず営業。8時〜23時",
          "8時〜23時",
          "12月26日〜1月5日は食事のみの利用不可。入浴料金は告知の画像に記載なし"
        ],
        [
          "つくば温泉 喜楽里別邸（茨城県）",
          "9時から営業（通常表示は9時〜24時、最終受付23時）",
          "休まず営業。朝8時から",
          "9時から営業（通常どおり）",
          "12月26日〜1月5日は大人1,600円・小学生900円。同期間の岩盤浴は土休日料金600円"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "大晦日に年を越せる施設：仙台コロナの湯は翌2時、日立店は23時50分から年越しアウフグース"
    },
    {
      "type": "p",
      "text": "12月31日の夜に日付をまたいで入れると考えられるのは、3施設です。仙台コロナの湯は12月25日〜1月5日の毎日が6:00〜26:00（翌2時）で、大晦日も元日も同じです。スパメッツァ仙台と湯楽の里 伊勢崎店は、公式の通常表示で閉館がそれぞれ翌2時（最終受付25:30）、翌1時（最終受付24:30）です。ただし年末年始専用の時刻は告知にないため、通常表示であることを前提に行ってください。湯楽の里 日立店は、12月31日の年越し「狼龍祭」で、男性限定のアウフグース（17時・20時）と男性限定の年越しアウフグース（23時50分〜）を予定しています。大晦日の閉館時刻は告知にありません（公式ページの通常表示は深夜1時）。つくばは24時、ひたちなかは23時までで、日付をまたぐ前に閉まります。アクアイグニス仙台の藤塚の湯は12月31日が18時までで、年を越せません。"
    },
    {
      "type": "h2",
      "text": "元日の朝から入れる施設：仙台コロナの湯は6時、日立店は6時（前売り制）、藤塚の湯は7時"
    },
    {
      "type": "p",
      "text": "1月1日（金・祝）の朝は、仙台コロナの湯が6時、アクアイグニス仙台の藤塚の湯が7時から入れます。藤塚の湯は本館屋上が朝6時から特別に開放され、元日の日の出は午前6時53分と告知されています。湯楽の里 日立店の初日の出風呂は朝6時開館ですが、前売りチケットがないと入館できず、限定は200名です。栃木温泉 湯楽の里・土浦店・つくば温泉 喜楽里別邸は元日に限り朝8時から、ひたちなか温泉 喜楽里別邸は通常どおり朝8時からです。湯楽の里 伊勢崎店は、12月31日が朝8時、元日は通常の9時からです。"
    },
    {
      "type": "h2",
      "text": "年始に休む施設は確認できず。食事のみの利用や招待券に注意"
    },
    {
      "type": "p",
      "text": "今回の9施設に、年始に入浴施設そのものを休むという告知はありませんでした。注意したいのは、使えないものです。ひたちなか温泉 喜楽里別邸は12月26日〜1月5日が食事のみの利用不可、スパメッツァ仙台は同じ12月26日〜1月4日に各種招待券が使えず、火曜・木曜のシルバーデーも対象外です。招待券や回数券は店ごとに扱いが違い、湯楽の里の栃木・伊勢崎・土浦・つくばは回数券・招待券（一部を除く）が差額なしで使えますが、平日限定の招待券は平日料金との差額がかかります。スパメッツァ仙台の料金は、竜泉寺の湯9店をまとめた別の記事（/news/ryusenji-newyear-prices-2027/）にも整理しています。"
    },
    {
      "type": "h2",
      "text": "条件が重なる質問に答える：年越しと元日の朝、家族での料金"
    },
    {
      "type": "p",
      "text": "「大晦日の夜に年を越して、元日の朝にも入りたい」なら、仙台コロナの湯（12月31日6:00〜翌2時、1月1日6:00〜）が同じ施設で入り直せます。茨城の日立店は、男性限定の年越しアウフグース（23時50分〜）があり、元日は6時の初日の出風呂（前売りチケット制）です。チケットがなければ元日の朝は入れません。「大人1人と小学生1人で、12月26日〜1月5日に栃木の湯楽の里へ行く」場合は、大人1,120円・こども550円の合計1,670円です（入湯税は別）。伊勢崎店なら1,080円と500円で1,580円、土浦店なら1,050円と450円で1,500円、つくば喜楽里別邸は1,600円と小学生900円で2,500円です（岩盤浴は別料金）。"
    },
    {
      "type": "factbox",
      "title": "宮城・北関東の年末年始の要点（公式サイトの告知から、2026年12月30日確認）",
      "rows": [
        {
          "label": "大晦日に日付をまたぐ",
          "value": "仙台コロナの湯（翌2時）、スパメッツァ仙台・伊勢崎店は通常表示で翌2時・翌1時。日立店は男性限定の年越しアウフグースが23時50分から"
        },
        {
          "label": "元日の朝が早い",
          "value": "仙台コロナの湯（6時）、日立店（6時・前売り制）、藤塚の湯（7時）、栃木・土浦・つくば・ひたちなか（8時）"
        },
        {
          "label": "特定料金の期間",
          "value": "湯楽の里・喜楽里の店は12月26日〜1月5日。日立店のキャンペーンは12月26日〜1月4日。スパメッツァ仙台は12月26日〜1月4日"
        },
        {
          "label": "使えないもの",
          "value": "ひたちなかは食事のみの利用不可。スパメッツァ仙台は各種招待券とシルバーデー"
        }
      ]
    },
    {
      "type": "p",
      "text": "年末年始は混雑が見込まれ、湯楽の里・喜楽里は時間帯によって入館を制限する場合があると告知しています。入浴料の確認は、各店の最新のお知らせでお願いします。"
    }
  ],
  "action": "年越しを湯船で迎えるなら、仙台コロナの湯（翌2時まで）。男性なら日立店の年越しアウフグース（23時50分〜）もあります。元日の朝一番は、仙台コロナの湯か日立店の初日の出風呂（前売り制）。湯楽の里・喜楽里は12月26日〜1月5日が特定料金（栃木1,120円、伊勢崎1,080円、土浦1,050円、つくば1,600円）",
  "caution": "営業時間・料金は各施設の公式告知にもとづき、変更される場合があります。仙台コロナの湯・アクアイグニス仙台の時刻表、湯楽の里・喜楽里各店の料金のお知らせは、画像やPDFの文字を読み取って記載しました。スパメッツァ仙台・伊勢崎店・つくば店の時刻は公式ページの通常表示で、年末年始専用の時刻の告知ではありません。訪問前に各施設の公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "天然温泉 仙台コロナの湯 公式サイト「年末年始 営業時間のお知らせ」",
      "url": "https://www.korona.co.jp/onsen/storenews/sen/817"
    },
    {
      "label": "アクアイグニス仙台 公式サイト「年末年始営業情報」（2026年12月2日、12月26日更新）",
      "url": "https://aquaignis-sendai.jp/news/detail---id-631.html"
    },
    {
      "label": "アクアイグニス仙台 公式サイト「【新春フェア】初日の出はアクアイグニス仙台で」（2026年12月17日）",
      "url": "https://aquaignis-sendai.jp/news/detail---id-636.html"
    },
    {
      "label": "スパメッツァ仙台 竜泉寺の湯 公式サイト「年末年始特定料金のお知らせ」（2026年12月12日）",
      "url": "https://ryusenjinoyu.com/spametsasendai/2898"
    },
    {
      "label": "スパメッツァ仙台 竜泉寺の湯 公式サイト「料金/営業案内」",
      "url": "https://ryusenjinoyu.com/spametsasendai/price"
    },
    {
      "label": "湯楽の里・喜楽里 公式サイト「年末年始の営業と特定期間についてのお知らせ」（2026年12月25日）",
      "url": "https://www.yurakirari.com/blog/2026/12/25/7626/"
    },
    {
      "label": "栃木温泉 湯楽の里 公式サイト「年末年始料金のお知らせ」（2026年11月29日）",
      "url": "https://www.yurakirari.com/tochigi/2026/11/29/6407/"
    },
    {
      "label": "湯楽の里 伊勢崎店 公式サイト「年末年始特定期間のご案内」（2026年11月29日）",
      "url": "https://www.yurakirari.com/isesaki/2026/11/29/6607/"
    },
    {
      "label": "湯楽の里 土浦店 公式サイト「年末年始の営業および特定料金のお知らせ」（2026年11月30日）",
      "url": "https://www.yurakirari.com/tsuchiura/2026/11/30/10235/"
    },
    {
      "label": "湯楽の里 日立店 公式サイト「年末年始キャンペーン」（2026年12月10日）",
      "url": "https://www.yurakirari.com/hitachi/2026/12/10/12834/"
    },
    {
      "label": "ひたちなか温泉 喜楽里別邸 公式サイト「年末年始特定期間のご案内」（2026年11月28日）",
      "url": "https://www.yurakirari.com/hitachinaka/2026/11/28/9309/"
    },
    {
      "label": "つくば温泉 喜楽里別邸 公式サイト「年末年始の営業・特定料金のお知らせ」（2026年11月30日）",
      "url": "https://www.yurakirari.com/tsukuba/2026/11/30/9682/"
    }
  ],
  "sourcesCheckedAt": "2026-12-30",
  "heroAlt": "宮城・北関東のサウナ・スーパー銭湯の2026年から2027年の年末年始の営業時間と元日に開く施設を伝えるタイトルカード"
},
{
  "slug": "hiroshima-okayama-hokuriku-nagano-newyear-hours-2027",
  "searchTitle": "広島・岡山・北陸・長野のサウナ・銭湯の年末年始営業時間2026-27｜元日も開く8施設",
  "status": "published",
  "category": "event",
  "title": "年末年始に6日間も閉まる施設が1つだけ！ 広島・岡山・北陸・長野のサウナ、元日は朝6時の朝風呂も",
  "lead": "広島・岡山・北陸・長野で、公式の告知を確かめた範囲で大晦日の夜に日付をまたいで入れるのは、福山コロナの湯（広島・翌1時まで）と、24時間営業のスパ・アルプス（富山）・信州健康ランド（長野）です。元日の朝は福山コロナの湯が7時、川中島温泉テルメDOME（長野）が6時から（朝風呂650円）、金太郎温泉カルナの館（富山）が8時30分から入れます。11施設を2026年12月30日時点の公式告知で確かめ、元日を休む比咩の湯（石川）も表にまとめました。",
  "publishedAt": "2026-12-30",
  "updatedAt": "2026-12-30",
  "prefecture": "広島県",
  "facilityIds": [
    "st-hiroshima-3509",
    "st-hiroshima-3511",
    "st-hiroshima-3538",
    "st-okayama-4591",
    "st-toyama-290",
    "st-toyama-287",
    "st-toyama-292",
    "st-ishikawa-4480",
    "st-nagano-378",
    "st-nagano-2325",
    "si-nagano-4471"
  ],
  "points": [
    "元日の営業を公式で確かめた8施設：福山コロナの湯（7時）、川中島温泉テルメDOME（朝風呂6時）、カルナの館（8時30分）、ほのかの湯・湯めごこち（10時）、湯っ蔵んど（11時）、スパ・アルプスと信州健康ランド（24時間営業）",
    "大晦日に日付をまたげるのは福山コロナの湯（12月31日7:00〜25:00）と、24時間営業のスパ・アルプス・信州健康ランド。ほのかの湯は21時、川中島温泉は22時、湯めごこちは23時、湯っ蔵んどは18時で閉まる",
    "比咩の湯（石川県白山市）は2026年12月30日〜2027年1月4日が休業で、12月29日まで・1月5日から営業。年始に休む施設はこの1つだけ",
    "特定日料金：ほの湯は12月26日〜1月4日（宇品は大人1,250円、楽々園は1,300円）、湯っ蔵んどは12月28日〜1月6日に大人750円、スパ・アルプスは12月26日〜1月3日に200円加算、ほのかの湯は1月1日〜3日が1,000円"
  ],
  "body": [
    {
      "type": "p",
      "text": "広島・岡山・北陸（富山・石川）・長野でサウナ・スーパー銭湯の年末年始を過ごすなら、先に確かめたいのは「大晦日に日付をまたげるか」「元日は何時から入れるか」「休む施設はどこか」の3点です。2026年12月30日に、11施設それぞれの公式サイトの告知（お知らせ画像・PDFを含む）を開いて確かめました。年末年始専用の時刻が告知にない施設は、公式ページの通常の営業時間を「通常表示」として書き、特別な時刻と区別しています。確かめられなかった項目は「公式で未確認」と書きました。東京・横浜・大阪・愛知の同じ形式のまとめ（/news/tokyo-sento-newyear-hours-2027/、/news/yokohama-spa-newyear-hours-2027/、/news/osaka-spa-newyear-hours-2027/、/news/aichi-spa-newyear-hours-2027/）もあわせて見られます。"
    },
    {
      "type": "h2",
      "text": "11施設の年末年始の営業と特別料金の早見表"
    },
    {
      "type": "p",
      "text": "表の時刻は、各施設の公式告知に書かれた入浴施設の営業時間です。「通常表示」は年末年始専用の告知がなく、公式ページの通常の時刻を載せたものです。料金は税込で、告知に金額があるものだけを書いています。"
    },
    {
      "type": "table",
      "caption": "広島・岡山・北陸・長野のサウナ・スーパー銭湯11施設の年末年始営業（各施設の公式サイトの告知、2026年12月30日確認）",
      "head": [
        "施設名",
        "大晦日（12月31日）",
        "元日（1月1日）",
        "1月2日・3日",
        "特別料金など"
      ],
      "rows": [
        [
          "福山コロナの湯天然温泉（広島県福山市）",
          "7:00〜25:00（翌1時）",
          "7:00〜25:00（翌1時）",
          "1月2日は7:00〜25:00、1月3日は7:00〜24:00",
          "特別料金の記載は営業時間のお知らせに無し（公式で未確認）。1月4日・5日は9:00〜24:00"
        ],
        [
          "宇品天然温泉 ほの湯（広島市）",
          "通常表示は9:00〜23:00（最終受付22:00）。年末年始専用の時刻は告知なし",
          "通常表示は同じ（休業の告知は確認できず）",
          "通常表示は同じ",
          "12月26日〜1月4日は特定日料金（大人1,250円・小学生650円）。優待サービス等は利用不可の告知あり"
        ],
        [
          "塩屋天然温泉 ほの湯楽々園（広島市）",
          "通常表示は9:00〜23:00（最終受付22:00）。年末年始専用の時刻は告知なし",
          "通常表示は同じ（休業の告知は確認できず）",
          "通常表示は同じ",
          "12月26日〜1月4日は特定日料金（大人1,300円・小学生650円・チムジルバン汗蒸洞1,000円）。優待サービス等は利用不可の告知あり"
        ],
        [
          "後楽温泉 ほのかの湯（岡山市）",
          "10:00〜21:00（最終受付20:30）",
          "10:00〜24:00（最終受付23:30）",
          "1月2日・3日とも10:00〜24:00（最終受付23:30）",
          "12月31日と1月4日は平日料金850円、1月1日〜3日はお正月料金1,000円。1月1日〜3日は毎日先着300名に干支タオル"
        ],
        [
          "舟橋・立山天然温泉 湯めごこち（富山県舟橋村）",
          "10:00〜23:00",
          "10:00〜23:00",
          "9:00〜24:00（1月2日・3日とも）",
          "料金の特別設定は告知で未確認。お食事処は12月28日〜1月3日が11:00〜22:00"
        ],
        [
          "スパ・アルプス（富山市）",
          "24時間営業（告知画像のロゴに表示。年末年始専用の時刻は告知なし）",
          "24時間営業（同じ表示）",
          "同じ表示",
          "12月26日〜1月3日は入館料・3時間コース・飲食セット券が200円加算。カプセル2,500円・個室ブース1,500円。期間中はメンズデー・レディースデー・スタッフロウリュ休み"
        ],
        [
          "金太郎温泉 カルナの館（富山県魚津市）",
          "休まず営業。8:30〜23:30",
          "休まず営業。8:30〜23:30",
          "休まず営業。8:30〜23:30",
          "営業時間の変更はなしと告知。料金の特別設定は未確認"
        ],
        [
          "比咩の湯（石川県白山市）",
          "休業（12月29日まで営業）",
          "休業",
          "休業（1月5日から営業。1月4日まで休業）",
          "12月30日〜1月4日が休業日"
        ],
        [
          "信州健康ランド（長野県塩尻市）",
          "24時間営業の表示。館内の食事・施術は営業時間を変更",
          "24時間営業の表示。朝食（キャラ）は1月1日〜3日が6:00〜10:30",
          "同じ表示。あかすり・ボディケアは12月31日〜1月3日が10:00〜翌2:00",
          "入館料の特別設定は告知で未確認。女性岩盤浴は9:00〜24:00、売店は24時間営業"
        ],
        [
          "信州須坂 関谷温泉 湯っ蔵んど（長野県須坂市）",
          "10:00〜18:00（最終入館17:00）",
          "11:00〜22:00（最終入館21:00）",
          "1月2日〜6日は10:00〜22:00（最終入館21:00）",
          "12月28日〜1月6日は終日休日料金（大人750円・小人400円）"
        ],
        [
          "川中島温泉テルメDOME（長野市）",
          "温泉は10:00〜22:00（最終受付21:30）。22時完全閉館",
          "朝風呂6:00〜9:00（最終入館8:30、650円）。2027年は元旦より通常営業と告知",
          "1月2日・3日も朝風呂6:00〜9:00（650円）",
          "12月28日〜1月3日は土日祝日料金"
        ]
      ]
    },
    {
      "type": "h2",
      "text": "大晦日に年を越せる施設：福山コロナの湯は翌1時、アルプスと信州健康ランドは24時間"
    },
    {
      "type": "p",
      "text": "12月31日の夜に日付をまたいで入れると考えられるのは、3施設です。福山コロナの湯は12月26日〜1月2日の温泉が7:00〜25:00（翌1時）で、大晦日も元日も同じです。富山市のスパ・アルプスは告知画像のロゴに「24時間営業」と表示し、長野県塩尻市の信州健康ランドも公式トップで「24時間営業中」と案内しています。どちらも年末年始専用の時刻の告知がないため、通常の24時間営業のままです。反対に、大晦日は早く閉まる施設があります。湯っ蔵んどは18時、ほのかの湯は21時、川中島温泉は22時（完全閉館）、湯めごこちは23時です。カルナの館（23:30）とほの湯2館（通常表示で23:00）も日付をまたぎません。年越しを湯船で迎えたい人は、上の3施設から選んでください。"
    },
    {
      "type": "h2",
      "text": "元日の朝から入れる施設：24時間営業の2施設、川中島温泉の朝風呂は6時、福山コロナの湯は7時"
    },
    {
      "type": "p",
      "text": "1月1日（金・祝）の朝に入れるのは、福山コロナの湯が7時から、川中島温泉テルメDOMEが朝風呂の6:00〜9:00（最終入館8:30、650円）、金太郎温泉 カルナの館が8:30からです。ほのかの湯と湯めごこちは10時から、湯っ蔵んどは元日だけ11時からになります。スパ・アルプスと信州健康ランドは24時間営業なので、元日の未明から入れます。川中島温泉の朝風呂は1月1日〜3日の3日間で、同じ告知に「2027年は元旦より通常営業」とあり、朝風呂のあとは通常の時刻に戻ります。元日の朝イチの選択肢は、福山コロナの湯（広島・7時）、川中島温泉（長野・6時）、24時間営業の2施設（富山・長野）です。"
    },
    {
      "type": "h2",
      "text": "年始に休む施設：比咩の湯は12月30日〜1月4日が休業"
    },
    {
      "type": "p",
      "text": "今回の11施設で、入浴施設そのものが休むのは石川県白山市の比咩の湯です。公式の告知では、2026年12月30日（水）〜2027年1月4日（月）が休業で、年末は12月29日（火）まで、年始は1月5日（火）から営業します。ほかの10施設に、休業の告知はありませんでした。ただし、ほのかの湯は1月12日（火）が休館日と案内し、湯っ蔵んどは12月31日が18時までの短縮、湯めごこちは12月31日と元日が23時までなど、時刻が通常と違う施設は多くあります。"
    },
    {
      "type": "h2",
      "text": "条件が重なる質問に答える：元日の朝と、料金を抑えたい場合"
    },
    {
      "type": "p",
      "text": "「大晦日の夜に年を越して、そのまま元日の朝に入りたい」なら、福山コロナの湯（12月31日7:00〜翌1:00、元日は7:00から）か、24時間営業のスパ・アルプス・信州健康ランドです。「元日の朝6時台に、長野で入りたい」なら、川中島温泉の朝風呂（6:00〜9:00、650円）です。「年末年始でも入館料を抑えたい」なら、スパ・アルプスは通常料金に200円を加算するだけ（12月26日〜1月3日）、湯っ蔵んどは終日休日料金で大人750円です。広島市のほの湯は特定日料金で大人1,250円（宇品）、1,300円（楽々園）です。「富山で、12月31日の夜遅くまで」なら、23時までの湯めごこちか、23時30分までのカルナの館になります（日付はまたげません）。"
    },
    {
      "type": "factbox",
      "title": "広島・岡山・北陸・長野の年末年始の要点（公式サイトの告知から、2026年12月30日確認）",
      "rows": [
        {
          "label": "大晦日に日付をまたぐ",
          "value": "福山コロナの湯（翌1時）、スパ・アルプス・信州健康ランド（24時間営業）"
        },
        {
          "label": "元日の朝が早い",
          "value": "川中島温泉（朝風呂6時）、福山コロナの湯（7時）、カルナの館（8時30分）"
        },
        {
          "label": "年始に休む",
          "value": "比咩の湯（12月30日〜1月4日が休業）"
        },
        {
          "label": "特定日料金・休日料金の期間",
          "value": "ほの湯12月26日〜1月4日、スパ・アルプス12月26日〜1月3日、湯っ蔵んど12月28日〜1月6日、川中島温泉12月28日〜1月3日"
        }
      ]
    },
    {
      "type": "h2",
      "text": "行く前の注意：最終受付と優待サービス"
    },
    {
      "type": "p",
      "text": "大晦日は閉館が早まるだけでなく、最終受付も早まります。川中島温泉は温泉が21時30分、湯っ蔵んどは17時、ほのかの湯は20時30分が最終受付です。ほの湯（宇品・楽々園）は年末年始のご優待サービス等が使えないと告知しており、スパ・アルプスは期間中のメンズデー・レディースデー・スタッフロウリュを休みます。ほのかの湯は、毎日先着300名の干支タオルプレゼント（1月1日〜3日）があります。公式の告知は予告なく変わる場合があります。出発前に、各施設の公式サイトで最新のお知らせを確かめてください。"
    }
  ],
  "action": "年越しを湯船で迎えるなら、福山コロナの湯（翌1時まで）か24時間営業のスパ・アルプス・信州健康ランド。元日の朝は川中島温泉の朝風呂（6時）か福山コロナの湯（7時）。比咩の湯は12月30日〜1月4日が休業",
  "caution": "営業時間・料金は各施設の公式告知にもとづき、変更される場合があります。福山コロナの湯の時刻表、ほのかの湯・ほの湯・スパ・アルプス・川中島温泉の告知は、画像の文字を読み取って記載しました。ほの湯（宇品・楽々園）・スパ・アルプス・信州健康ランドの時刻は公式ページの通常表示や24時間営業の表示で、年末年始専用の時刻の告知ではありません。訪問前に各施設の公式サイトで最新情報を確認してください。",
  "sources": [
    {
      "label": "福山コロナの湯 公式サイト「年末年始 営業時間のお知らせ」",
      "url": "https://www.korona.co.jp/onsen/storenews/fuy/827"
    },
    {
      "label": "宇品天然温泉 ほの湯 公式サイト「特定日料金のお知らせ 12/26(土)～1/4(月)」（2026年12月28日）",
      "url": "https://www.honoyu.jp/ujina_news/%e7%89%b9%e5%ae%9a%e6%97%a5%e6%96%99%e9%87%91%e3%81%ae%e3%81%8a%e7%9f%a5%e3%82%89%e3%81%9b%e3%80%8012-6%e5%9c%9f%ef%bd%9e1-4%e6%9c%88/"
    },
    {
      "label": "塩屋天然温泉 ほの湯楽々園 公式サイト「特定日料金のお知らせ 12/26(土)～1/4(月)」（2026年12月28日）",
      "url": "https://www.honoyu.jp/rakurakuen_news/%e7%89%b9%e5%ae%9a%e6%97%a5%e6%96%99%e9%87%91%e3%81%ae%e3%81%8a%e7%9f%a5%e3%82%89%e3%81%9b%e3%80%8012-26%e5%9c%9f%ef%bd%9e1-4%e6%9c%88/"
    },
    {
      "label": "後楽温泉 ほのかの湯 公式サイト「年末年始の営業案内について」（2026年12月1日）",
      "url": "https://www.honokanoyu.jp/topics/detail/336"
    },
    {
      "label": "後楽温泉 ほのかの湯 公式サイト「年末年始 ほのかの湯予定表」（2026年12月20日）",
      "url": "https://www.honokanoyu.jp/topics/detail/333"
    },
    {
      "label": "舟橋・立山天然温泉 湯めごこち 公式サイト「年末年始営業時間のお知らせ」",
      "url": "https://www.yumegokochi.co.jp/"
    },
    {
      "label": "スパ・アルプス 公式サイト「年末年始期間特別料金のお知らせ」（2026年12月17日）",
      "url": "http://www.sauna-alps.com/news/217/"
    },
    {
      "label": "金太郎温泉 カルナの館 公式サイト「年末年始も休まず営業致します！」（2026年12月28日）",
      "url": "https://www.kintarouonsen.co.jp/news/1273?c=15"
    },
    {
      "label": "比咩の湯 公式サイト「【2026】年末年始の営業時間ご案内」",
      "url": "https://www.himenoyu.jp/"
    },
    {
      "label": "信州健康ランド 公式サイト「年末年始営業時間について」（2026年12月28日）",
      "url": "https://www.kur-hotel.co.jp/shinsyu/news/2027nenmatsunenshi"
    },
    {
      "label": "信州須坂 関谷温泉 湯っ蔵んど 公式サイト「2026年～2027年年末年始営業について」（2026年12月7日）",
      "url": "http://www.yukkuland.jp/topics/2026/12/20262027.php"
    },
    {
      "label": "川中島温泉テルメDOME 公式サイト「年末年始の営業案内」（2026年11月30日）",
      "url": "https://www.kawanakajimaonsen.com/information/%e5%b9%b4%e6%9c%ab%e5%b9%b4%e5%a7%8b%e3%81%ae%e5%96%b6%e6%a5%ad%e6%a1%88%e5%86%85/"
    }
  ],
  "sourcesCheckedAt": "2026-12-30",
  "heroAlt": "広島・岡山・北陸・長野のサウナ・スーパー銭湯の2026年から2027年の年末年始の営業時間と元日に開く施設を伝えるタイトルカード"
}
];
