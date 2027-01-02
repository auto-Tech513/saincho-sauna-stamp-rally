import {
  MAX_NEARBY_GEO_ACCURACY_METERS,
  NEARBY_RADIUS_KM,
  findNearestFacilities,
  haversineDistanceKm,
  isUsableNearbyPosition,
} from "./nearby.js";
import { applyFacilityEvidence, getFacilityEvidence, getSameFacilityKey, getVerifiedFeatures, getMissingEvidenceFields, isFitnessFacility, splitPostalCodeFromAddress } from "./facility-evidence.js";
import { phraseHtml, longestPhraseRun } from "./phrase.js";
import { buildTourPlan } from "./tour-plan.js";
import { goalProgress, clampGoalStamps, clampGoalPrefs } from "./my-goal.js";
import { buildCalendarMonth, localDateKey, shiftMonth, summarizeMonth } from "./sauna-calendar.js";
import { parseRecentViews, pushRecentView } from "./recently-viewed.js";

const STORAGE_KEY = "saincho-state-v1";
const LEGACY_STORAGE_KEY = "yuincho-state-v1";
const SETTINGS_KEY = "saincho-settings-v1";
const LEGACY_SETTINGS_KEY = "yuincho-settings-v1";
const INSTALL_DISMISSED_KEY = "saincho-install-dismissed-v1";
const SHARED_FACILITIES_ENDPOINT = "./api/facilities";
const REVIEWS_ENDPOINT = "./api/reviews";
const CONTACT_ENDPOINT = "./api/contact";
const PROFILE_KEY = "saincho-profile-v1";
const VISIT_LOG_TIME_SLOTS = ["morning", "daytime", "night"];
const VISIT_LOG_TIME_SLOT_LABELS = { morning: "朝", daytime: "昼", night: "夜" };
const VISIT_LOG_COST_KEYS = ["admission", "food", "other"];
const VISIT_LOG_COST_LABELS = { admission: "入館料", food: "飲食", other: "その他" };
const RANKING_ENDPOINT = "./api/ranking";
const BACKUP_ENDPOINT = "./api/backup";
const COMMUNITY_ENDPOINT = "./api/community";
const PUSH_ENDPOINT = "./api/push";
const NOW_ENDPOINT = "./api/now";
const VAPID_PUBLIC_KEY = "BDrZSIx8EnTWyOrHtUZqj5Gp90y_fk_cn0mgSD8oQWm_dsNmxfmAjOiyIwl5kSvdLvyELSoogO64SIMQlrJ8naM";
const RANKING_REFRESH_MS = 10000;
const AMAZON_ASSOCIATE_TAG = "saunastampral-22";
const RAKUTEN_AFFILIATE_URL = "https://hb.afl.rakuten.co.jp/hgc/4145461f.ff7bbb59.41454620.00c2fd25/";
const RAKUTEN_AFFILIATE_UT = "eyJwYWdlIjoidXJsIiwidHlwZSI6InRleHQiLCJjb2wiOjF9";
const APP_BUILD_ID = "20261022-quality-round1";
const DATA_IMPORT_TIMEOUT_MS = 20000;
const DATA_MODULE_PATH = "./data.js";
const CONTENT_MODULE_PATH = "./content.js";
const NEWS_MODULE_PATH = "./news.js";
// トップのニュース帯は新しい5件の題名だけ使う。全記事の本文（圧縮後で約450KB）を最初に受け取らないよう、ビルドで帯専用の小さいファイルに差し替える
const NEWS_RAIL_MODULE_PATH = "./news.js#rail";
// 地名の読み（総務省 全国地方公共団体コードのカナ）。検索の索引を作るときに読み込み、ひらがな・カタカナの地名を漢字の地名にもつなぐ
const PLACE_READINGS_MODULE_PATH = "./search-readings.js";
const GA_MEASUREMENT_ID = "G-FHGXDGF0M7";
const MOBILE_MENU_QUERY = window.matchMedia("(max-width: 899px)");
const MENU_EDGE_WIDTH = 46;
const MENU_SWIPE_DISTANCE = 72;
const MENU_SWIPE_MAX_VERTICAL = 64;
const SEARCH_RENDER_DELAY_MS = 80;
const APP_URL = "https://saincho.jp/";
const JAPAN_MAP_URL = "./assets/japan-map-mobile.svg";
const CHECKIN_REQUIRED_MS = 60 * 60 * 1000;
const CHECKIN_RADIUS_METERS = 300;
const NEARBY_RESULT_RADIUS_KM = NEARBY_RADIUS_KM;
const NEARBY_NOTIFICATION_RADIUS_KM = NEARBY_RADIUS_KM;
const NEARBY_NOTIFICATION_COOLDOWN_MS = 12 * 60 * 60 * 1000;
const APP_SHARE_TEXT = "行ったサウナが、ただの記録じゃなく集めた証になる。サ印帳で全国のサウナ候補から押印、県マスター、称号、サ飯、口コミまで楽しめます。";
const ALLOWED_IMAGE_HOSTS = new Set([location.hostname, new URL(APP_URL).hostname]);
const AIRBNB_SAUNA_STAY_URL = "https://www.airbnb.jp/japan/stays/sauna";
const SAUNA_STAY_LINKS = [
  {
    title: "Airbnb サウナ付き宿の公式検索",
    label: "公式検索",
    prefecture: "全国",
    area: "Airbnb",
    url: AIRBNB_SAUNA_STAY_URL,
    note: "サウナ付き宿をAirbnb上で直接絞り込み、写真・料金・空室を確認できます。",
  },
  {
    title: "OLL GUESTHOUSE & SAUNA",
    label: "提供リンク",
    prefecture: "富山県",
    area: "富山市",
    url: "https://www.airbnb.jp/rooms/1288031974621802745?source_impression_id=p3_1783226684_P3znQkrzRJ-VlLlJ",
    note: "一棟貸しのサウナ付き宿として公開されている掲載ページです。料金・空室・設備はAirbnbで確認してください。",
  },
  {
    title: "囲炉裏とサウナの古民家貸切",
    label: "提供リンク",
    prefecture: "富山県",
    area: "魚津市",
    url: "https://www.airbnb.jp/rooms/1128015069214234827?source_impression_id=p3_1783226763_P3KMiuAQYMEtiUZR",
    note: "古民家貸切のサウナ付き宿として公開されている掲載ページです。料金・空室・設備はAirbnbで確認してください。",
  },
  {
    title: "整う家｜プライベートサウナ付き一棟貸し",
    label: "Airbnb掲載",
    prefecture: "茨城県",
    area: "龍ケ崎市",
    url: "https://www.airbnb.jp/rooms/763351679868128955",
    note: "貸切サウナを備えた一棟貸し。設備・料金・空室は掲載ページで確認してください。",
  },
  {
    title: "海を望むサウナハウス",
    label: "Airbnb掲載",
    prefecture: "茨城県",
    area: "大洗町",
    url: "https://www.airbnb.jp/rooms/1494699472118716899",
    note: "海辺での滞在とサウナを組み合わせられる一棟貸しです。",
  },
  {
    title: "Sauna & Stay Kitsunichiso",
    label: "Airbnb掲載",
    prefecture: "栃木県",
    area: "益子町",
    url: "https://www.airbnb.jp/rooms/1287442554843809685",
    note: "益子の滞在拠点として掲載されているサウナ付き宿です。",
  },
  {
    title: "Earthboat Nasu｜温泉・サウナ付き",
    label: "Airbnb掲載",
    prefecture: "栃木県",
    area: "那須町",
    url: "https://www.airbnb.jp/rooms/1598351303897168016",
    note: "貸切露天風呂とプライベートサウナを備えたアウトドア滞在先です。",
  },
  {
    title: "サウナ付き古民家一棟貸し宿",
    label: "4.83 / 53件",
    prefecture: "宮城県",
    area: "丸森町",
    url: "https://www.airbnb.jp/rooms/818299841716584135",
    note: "囲炉裏、薪ストーブ、サウナを備えた古民家宿。掲載評価は確認時点の表示です。",
  },
  {
    title: "woodbell sauna サウナコテージ秋保",
    label: "4.81 / 32件",
    prefecture: "宮城県",
    area: "仙台市",
    url: "https://www.airbnb.jp/rooms/1199564465085875363",
    note: "フィンランド式サウナとチラー付き水風呂を備えた一棟貸しです。",
  },
  {
    title: "Edge Sauna 9 Shirakawa",
    label: "5.0",
    prefecture: "福島県",
    area: "白河市",
    url: "https://www.airbnb.jp/rooms/1571457663588771628",
    note: "薪サウナ、伏流水の水風呂、里山外気浴を楽しめる古民家宿です。",
  },
  {
    title: "羊蹄山を望む SAUNA＆VILLA 焚火",
    label: "5.0",
    prefecture: "北海道",
    area: "真狩村",
    url: "https://www.airbnb.jp/rooms/1362686063189065697",
    note: "大型薪ストーブのフィンランド式サウナを備えた貸切ヴィラです。",
  },
  {
    title: "Ko Niseko Sauna",
    label: "ゲストチョイス 4.95",
    prefecture: "北海道",
    area: "ニセコ町",
    url: "https://www.airbnb.jp/rooms/1047509053369096396",
    note: "確認時点でゲストチョイス、39件のレビューが表示されたサウナ付き宿です。",
  },
  {
    title: "オーシャンビューのサウナヴィラ",
    label: "Airbnb掲載",
    prefecture: "北海道",
    area: "石狩市",
    url: "https://www.airbnb.jp/rooms/1466311946387082296",
    note: "海を望む滞在とプライベートサウナを組み合わせられるヴィラです。",
  },
  {
    title: "函館クラシックホテルズ｜サウナ付き古民家",
    label: "ゲストチョイス",
    prefecture: "北海道",
    area: "函館市",
    url: "https://www.airbnb.jp/rooms/1445983407970963978",
    note: "函館西部地区の古民家を改装したサウナ付き一棟貸しです。",
  },
  {
    title: "Sauna Villa Yoichi",
    label: "Airbnb掲載",
    prefecture: "北海道",
    area: "余市町",
    url: "https://www.airbnb.jp/rooms/874881942890005273",
    note: "余市でサウナ滞在を計画できる貸切ヴィラです。",
  },
  {
    title: "Villa Harunire Otaru",
    label: "Airbnb掲載",
    prefecture: "北海道",
    area: "小樽市",
    url: "https://www.airbnb.jp/rooms/1269252662212235130",
    note: "小樽で利用できるサウナ付きの貸切宿です。",
  },
  {
    title: "妙高高原 薪サウナ付きリトリート｜永遠",
    label: "4.89",
    prefecture: "新潟県",
    area: "妙高市",
    url: "https://www.airbnb.jp/rooms/1556923966755090576",
    note: "本格コンテナ薪サウナを備えた妙高高原の滞在先です。",
  },
  {
    title: "丘庭｜木曽の森のサウナ付き一棟貸し",
    label: "4.70 / 43件",
    prefecture: "長野県",
    area: "南木曽町",
    url: "https://www.airbnb.jp/rooms/1392486979508290682",
    note: "屋外デッキとエストニア式プライベートサウナを備えた1日1組の宿です。",
  },
  {
    title: "軽井沢パノラミックハウス｜サウナ付き",
    label: "ゲストチョイス 4.96",
    prefecture: "長野県",
    area: "御代田町",
    url: "https://www.airbnb.jp/rooms/1370285251598154050",
    note: "軽井沢と浅間山を望むサウナ付きヴィラ。確認時点で51件のレビュー表示があります。",
  },
  {
    title: "安曇野プライベートサウナヴィラ",
    label: "Airbnb掲載",
    prefecture: "長野県",
    area: "安曇野市",
    url: "https://www.airbnb.jp/rooms/1670297019991399559",
    note: "安曇野の自然と貸切サウナを楽しめるヴィラです。",
  },
  {
    title: "飛騨高山 テントサウナ付き貸切宿",
    label: "5.0",
    prefecture: "岐阜県",
    area: "高山市",
    url: "https://www.airbnb.jp/rooms/1476628804271272943",
    note: "自然の中でテントサウナ、焚き火、BBQを楽しめる一棟貸しです。",
  },
  {
    title: "古民家サウナ一棟貸し｜京丹波",
    label: "4.62 / 13件",
    prefecture: "京都府",
    area: "京丹波町",
    url: "https://www.airbnb.jp/rooms/1552626394634102635",
    note: "蔵を生かしたサウナ、水風呂、外部シャワーを備えた貸切宿です。",
  },
  {
    title: "久美浜 バレルサウナ付き貸切宿",
    label: "ゲストチョイス 4.98",
    prefecture: "京都府",
    area: "京丹後市",
    url: "https://www.airbnb.jp/rooms/1471362459426364108",
    note: "箱石浜近くのバレル型フィンランド式サウナ付き一棟貸しです。",
  },
  {
    title: "SEIMU SAUNA Tamade",
    label: "ゲストチョイス 5.0",
    prefecture: "大阪府",
    area: "大阪市",
    url: "https://www.airbnb.jp/rooms/1622145907799765019",
    note: "確認時点でゲストチョイス、13件のレビューが表示されたプライベートサウナ宿です。",
  },
  {
    title: "SAUNA & CURRY URI 東大阪",
    label: "Airbnb掲載",
    prefecture: "大阪府",
    area: "東大阪市",
    url: "https://www.airbnb.jp/rooms/1402033608137367707",
    note: "HARVIA製ストーブ、チラー水風呂、セルフロウリュを備えた一棟貸しです。",
  },
  {
    title: "野村の宿 かまどと壺湯の宿",
    label: "4.93 / 30件",
    prefecture: "大阪府",
    area: "大阪市西成区",
    url: "https://www.airbnb.jp/rooms/1052525694300605844",
    note: "壺湯とサウナを備えた最大7名の一棟貸しです。",
  },
  {
    title: "Hub.Hanazonocho｜プライベートサウナ宿",
    label: "Airbnb掲載",
    prefecture: "大阪府",
    area: "大阪市西成区",
    url: "https://www.airbnb.jp/rooms/1177298102056302429",
    note: "なんばへ電車で4分、最大8名で利用できるサウナ付き貸切宿です。",
  },
  {
    title: "中津・梅田 プライベートサウナ＆水風呂付き宿",
    label: "4.94",
    prefecture: "大阪府",
    area: "大阪市北区",
    url: "https://www.airbnb.jp/rooms/1548942927350646385",
    note: "最大7名でサウナと水風呂を貸切利用できる和モダンの宿です。",
  },
  {
    title: "なんば7分 プライベートサウナ付き一棟貸し",
    label: "5.0",
    prefecture: "大阪府",
    area: "大阪市",
    url: "https://www.airbnb.jp/rooms/1525725500893711125",
    note: "最大8名、天王寺・関西空港からアクセスしやすいサウナ付き宿です。",
  },
  {
    title: "USJ近くのサウナ付き貸切ハウス",
    label: "ゲストチョイス 5.0",
    prefecture: "大阪府",
    area: "大阪市此花区",
    url: "https://www.airbnb.jp/rooms/1446205544692386441",
    note: "確認時点でゲストチョイス、17件のレビューが表示された貸切宿です。",
  },
  {
    title: "HOUS_AGAL Beach Club&Villa 淡路",
    label: "4.71",
    prefecture: "兵庫県",
    area: "洲本市",
    url: "https://www.airbnb.jp/rooms/803899886083214123",
    note: "海沿いのプールと薪火サウナを備えた一棟貸切ヴィラです。",
  },
  {
    title: "LOOP-shiso｜サウナ付き貸別荘",
    label: "4.84 / 19件",
    prefecture: "兵庫県",
    area: "宍粟市",
    url: "https://www.airbnb.jp/rooms/964912437005256559",
    note: "BBQとサウナ付き大浴場を楽しめる最大12名の貸別荘です。",
  },
  {
    title: "ACOA Takashima｜琵琶湖サウナコテージ",
    label: "4.88 / 16件",
    prefecture: "滋賀県",
    area: "高島市",
    url: "https://www.airbnb.jp/rooms/1302638279946837333",
    note: "琵琶湖まで1分、約200㎡のサウナ付き一棟貸しです。",
  },
  {
    title: "SETO CLAS TSUDA 瀬戸内TABITO",
    label: "4.81 / 63件",
    prefecture: "香川県",
    area: "さぬき市",
    url: "https://www.airbnb.jp/rooms/1053169751388897626",
    note: "サウナ、焚き火、プールを備えた一棟貸し。確認時点で63件のレビュー表示があります。",
  },
];
const BUSINESS_PLANS = [
  {
    name: "県別・サ飯バナー",
    price: "税込29,800円 / 3ヶ月",
    target: "飲食店・地域密着施設",
    detail: "サ飯ページ、県別枠、検索下部に掲載。近くで探しているユーザーに自然に届く導線です。",
    badge: "8枠限定",
    paymentUrl: "",
  },
  {
    name: "トップ・検索上部バナー",
    price: "税込59,800円 / 3ヶ月",
    target: "サウナ施設・温浴施設",
    detail: "トップ画面や検索直後の視認位置に掲出。初回来訪者と再訪ユーザーの両方に届きます。",
    badge: "4枠限定",
    paymentUrl: "",
  },
  {
    name: "プレミアム個別ページ",
    price: "税込98,000円 / 3ヶ月",
    target: "サウナ施設・旅館・民泊",
    detail: "専用写真、おすすめポイント、予約ボタン、公式リンク、クーポン案内、口コミ導線を強化します。",
    badge: "更新可",
    paymentUrl: "",
  },
  {
    name: "サウナ合宿先掲載",
    price: "税込49,800円 / 3ヶ月",
    target: "サウナ付き宿・民泊",
    detail: "サウナ合宿ページへ掲載。宿泊前提のユーザーに料金・空室確認ページまで案内します。",
    badge: "宿向け",
    paymentUrl: "",
  },
  {
    name: "サ印特典・クーポン導線",
    price: "税込19,800円 / 3ヶ月",
    target: "リピートを作りたい店舗",
    detail: "押印後やお気に入り登録後に、再訪理由になる特典案内を表示します。割引内容は店舗側で設定します。",
    badge: "追加施策",
    paymentUrl: "",
  },
  {
    name: "スポンサー次の一湯",
    price: "税込39,800円 / 3ヶ月",
    target: "新規来店を増やしたい施設",
    detail: "検索条件に合うユーザーへ、次の候補カードとして自然に掲出。押印、行きたい、経路まで短くつなぎます。",
    badge: "発見枠",
    paymentUrl: "",
  },
  {
    name: "サ飯セット送客",
    price: "税込34,800円 / 3ヶ月",
    target: "飲食店・温浴施設の共同施策",
    detail: "施設詳細の周辺サ飯導線や県別サ飯ページで、サウナ後の来店理由を作ります。限定メニューや特典と相性が良い枠です。",
    badge: "地域回遊",
    paymentUrl: "",
  },
  {
    name: "月次ミニレポート",
    price: "税込12,800円 / 月",
    target: "掲載効果を見たい事業者",
    detail: "表示位置、クリック導線、問い合わせ内容、改善提案を月1回まとめます。広告更新判断に使える軽量レポートです。",
    badge: "改善支援",
    paymentUrl: "",
  },
  {
    name: "撮影・編集オプション",
    price: "別途見積",
    target: "写真素材がない事業者",
    detail: "カメラマン代、往復移動費、撮り直し、編集代は別途。既存写真の提出だけでも掲載できます。",
    badge: "任意",
    paymentUrl: "",
  },
];
const CONTACT_TYPES = [
  "広告掲載・タイアップ",
  "プレミアム個別ページ",
  "サウナ合宿先掲載",
  "サ飯店舗掲載",
  "サ印特典・クーポン",
  "取材・撮影相談",
  "内容修正・権利連絡",
  "その他",
];
const BUSINESS_VALUE_POINTS = [
  {
    label: "来店直前",
    title: "検索、押印、経路の直前に出せる",
    text: "サウナに行く気持ちが高い瞬間へ出せるので、単なる認知広告より行動に近い導線になります。",
  },
  {
    label: "再訪理由",
    title: "サ印特典でまた行く理由を作る",
    text: "押印後の小さな報酬や限定案内は、割引だけに頼らず再訪のきっかけを作れます。",
  },
  {
    label: "地域回遊",
    title: "サウナ、サ飯、宿泊をまとめる",
    text: "サ飯店舗やサウナ付き宿と組み合わせることで、単発来店ではなく半日から一泊の回遊に変えます。",
  },
  {
    label: "正直な希少性",
    title: "枠数と期間を絞って効果を見やすく",
    text: "無制限掲載ではなく3ヶ月更新にすることで、掲載枠の価値と改善サイクルを保ちます。",
  },
];
const PROMOTION_COPY_OPTIONS = [
  {
    label: "収集欲",
    text: "行ったサウナが、ただの記録じゃなく“集めた証”になる。サ印帳で押印、県マスター、称号、サ飯まで。次の一湯が少し楽しみになる。",
  },
  {
    label: "検索意図",
    text: "サウナ検索、サ活記録、サウナ版御朱印をひとつに。全国のサウナ候補から探して、行った施設をサ印として残せます。",
  },
  {
    label: "仲間共有",
    text: "どこのサウナ行った？を、サ印で見せられるように。お気に入り、口コミ、ランキングまであるサウナ巡り用Webアプリです。",
  },
];
const QUICK_NOTE_TEMPLATES = [
  {
    label: "初回",
    text: "初訪問。よかった点: / 水風呂: / 外気浴: / 次回試したいこと: ",
  },
  {
    label: "3セット",
    text: "1セット目: 軽め / 2セット目: 標準 / 3セット目: 仕上げ。体調: / ととのい度: ",
  },
  {
    label: "熱波",
    text: "熱波・ロウリュあり。香り: / 熱さ: / 休憩の気持ちよさ: / 次回の狙い: ",
  },
  {
    label: "遠征",
    text: "遠征サ活。移動: / サ飯: / 宿: / ここだけの魅力: / 誰にすすめたいか: ",
  },
];
const IS_LOCAL_HOST = ["127.0.0.1", "localhost", "::1"].includes(location.hostname);
const IS_STATIC_LOCAL_PREVIEW = IS_LOCAL_HOST && !["8787", "8788"].includes(location.port);
const SEARCH_SEPARATOR_PATTERN = /[\s\u3000・･＆&.．,\u3001、/／\\+＋=＝_*＊'’"“”`´\-‐‑‒–—―ーｰ－−﹘﹣─━〜～~〰（）()【】\[\]「」『』：:]/g;
const SEARCH_WORD_SEPARATOR_PATTERN = /[\s\u3000・･＆&.．,\u3001、/／\\+＋=＝_*＊'’"“”`´（）()【】\[\]「」『』：:]+/g;
const KANA_LOOSE_MAP = {
  ァ: "ア", ィ: "イ", ゥ: "ウ", ェ: "エ", ォ: "オ",
  ャ: "ヤ", ュ: "ユ", ョ: "ヨ", ッ: "ツ", ヮ: "ワ",
  ヵ: "カ", ヶ: "ケ", ヰ: "イ", ヱ: "エ", ヲ: "オ", ヴ: "ブ",
};
const SEARCH_READING_REPLACEMENTS = [
  ["湯", "ユ"],
  ["温泉", "オンセン"],
  ["銭湯", "セントウ"],
  ["風呂", "フロ"],
  ["水風呂", "ミズブロ"],
  ["健康", "ケンコウ"],
  ["宝", "タカラ"],
  ["栄", "サカエ"],
  ["楽", "ラク"],
  ["竜泉寺", "リュウセンジ"],
  ["水春", "スイシュン"],
  ["富士", "フジ"],
  ["森", "モリ"],
  ["空", "ソラ"],
  ["海", "ウミ"],
  ["花", "ハナ"],
  ["城", "シロ"],
  ["亀", "カメ"],
  ["荘", "ソウ"],
  ["館", "カン"],
  ["駅前", "エキマエ"],
  ["湯処", "ユドコロ"],
  ["湯どころ", "ユドコロ"],
  ["湯所", "ユドコロ"],
  ["湯元", "ユモト"],
  ["湯屋", "ユヤ"],
  ["湯楽", "ユラク"],
  ["湯庵", "ユアン"],
  ["湯音", "ユネ"],
  ["楽の湯", "ラクノユ"],
  ["宝乃湯", "タカラノユ"],
  ["満天", "マンテン"],
  ["万葉", "マンヨウ"],
  ["極楽湯", "ゴクラクユ"],
  ["喜多の湯", "キタノユ"],
  ["平和温泉", "ヘイワオンセン"],
  ["＆", "アンド"],
  ["&", "アンド"],
  ["×", "エックス"],
  ["✕", "エックス"],
  ["✖", "エックス"],
];
const ROMAJI_DIGRAPHS = {
  キャ: "kya", キュ: "kyu", キョ: "kyo", シャ: "sha", シュ: "shu", ショ: "sho",
  チャ: "cha", チュ: "chu", チョ: "cho", ニャ: "nya", ニュ: "nyu", ニョ: "nyo",
  ヒャ: "hya", ヒュ: "hyu", ヒョ: "hyo", ミャ: "mya", ミュ: "myu", ミョ: "myo",
  リャ: "rya", リュ: "ryu", リョ: "ryo", ギャ: "gya", ギュ: "gyu", ギョ: "gyo",
  ジャ: "ja", ジュ: "ju", ジョ: "jo", ビャ: "bya", ビュ: "byu", ビョ: "byo",
  ピャ: "pya", ピュ: "pyu", ピョ: "pyo", ファ: "fa", フィ: "fi", フェ: "fe", フォ: "fo",
  ウィ: "wi", ウェ: "we", ウォ: "wo", ヴァ: "va", ヴィ: "vi", ヴェ: "ve", ヴォ: "vo",
  ティ: "ti", ディ: "di", トゥ: "tu", ドゥ: "du", シェ: "she", ジェ: "je", チェ: "che",
};
const ROMAJI_CHARS = {
  ア: "a", イ: "i", ウ: "u", エ: "e", オ: "o", カ: "ka", キ: "ki", ク: "ku", ケ: "ke", コ: "ko",
  サ: "sa", シ: "shi", ス: "su", セ: "se", ソ: "so", タ: "ta", チ: "chi", ツ: "tsu", テ: "te", ト: "to",
  ナ: "na", ニ: "ni", ヌ: "nu", ネ: "ne", ノ: "no", ハ: "ha", ヒ: "hi", フ: "fu", ヘ: "he", ホ: "ho",
  マ: "ma", ミ: "mi", ム: "mu", メ: "me", モ: "mo", ヤ: "ya", ユ: "yu", ヨ: "yo",
  ラ: "ra", リ: "ri", ル: "ru", レ: "re", ロ: "ro", ワ: "wa", ン: "n",
  ガ: "ga", ギ: "gi", グ: "gu", ゲ: "ge", ゴ: "go", ザ: "za", ジ: "ji", ズ: "zu", ゼ: "ze", ゾ: "zo",
  ダ: "da", ヂ: "ji", ヅ: "zu", デ: "de", ド: "do", バ: "ba", ビ: "bi", ブ: "bu", ベ: "be", ボ: "bo",
  パ: "pa", ピ: "pi", プ: "pu", ペ: "pe", ポ: "po",
};
const VIEW_META = {
  Explore: {
    path: "/",
    title: "サ印帳 | 全国サウナスタンプラリー・サ活記録アプリ",
    description: "サ印帳は、サウナを検索して行った施設をサ印として記録できる無料のサウナスタンプラリー・サ活記録アプリです。サウナ版御朱印、全国のサウナ候補、施設詳細、サ飯、称号、ランキングに対応。",
  },
  Facility: {
    path: "/facility/",
    title: "施設詳細 | サ印帳",
    description: "サ印帳の施設詳細ページです。施設写真、住所、3行情報、経路、周辺サ飯検索、お気に入り、口コミ、近隣宿、Gear導線をまとめて確認できます。",
  },
  Passport: {
    path: "/passport/",
    title: "サ印帳のサ印コレクション | 県別マスターと称号",
    description: "サ印帳で押印したサウナを全県・県別に切り替えて確認。県別マスター認定、称号、達成度でサ活の継続を楽しめます。",
  },
  Stats: {
    path: "/ranking/",
    title: "サ印ランキング TOP10 | サ印帳",
    description: "サ印帳のサ印数ランキング、訪問県、称号、行きたい候補を確認。サウナ仲間と記録を共有できます。",
  },
  Conquest: {
    path: "/conquest/",
    title: "都道府県制覇 | サ印帳",
    description: "サ印帳で押印したサウナのある都道府県をタイルマップで塗りつぶし、県ごとの訪問数を確認できます。",
  },
  Map: {
    path: "/map/",
    title: "ピン地図 | サ印帳",
    description: "座標を確認できた全国のサウナ施設を地図のピンで表示。訪問済み・行きたい施設を色分けし、ピンから施設ページへ移動できます。",
  },
  Gear: {
    path: "/gear/",
    title: "サウナグッズ30選 | サ印帳 Gear",
    description: "サウナハット、サウナマット、水分補給、タオル、遠征グッズなど、初心者が失敗しにくいサウナGearをAmazon・楽天で比較できます。",
  },
  Stay: {
    path: "/stay/",
    title: "サウナ合宿先を探す | サ印帳",
    description: "サウナ付き宿をAirbnbなどの掲載ページで探すサ印帳の遠征ページです。施設詳細では近くの宿、遠征計画ではサウナ付き宿を分けて探せます。",
  },
  Contact: {
    path: "/contact/",
    title: "掲載・お問い合わせ | サ印帳",
    description: "サ印帳への広告掲載、プレミアム個別ページ、サウナ合宿先掲載、サ飯店舗掲載、内容修正や権利連絡はこちらからお問い合わせください。",
  },
  About: {
    path: "/about/",
    title: "運営・データ方針 | サ印帳",
    description: "サ印帳の施設データの確認基準、更新方法、広告・アフィリエイト方針、プライバシー、内容修正窓口を公開しています。",
  },
  Sameshi: {
    path: "/sameshi/",
    title: "県別サ飯ガイド | サ印帳",
    description: "サウナ後に食べたい人気サ飯を県別に短く確認。全国の追加人気枠、公式・参照リンク、写真付きカードから店舗やメニューへすぐ移動できます。",
  },
  Guide: {
    path: "/guide/",
    title: "サウナの入り方・水風呂・持ち物・マナー｜初心者向け入門ガイド | サ印帳",
    description: "初めてのサウナでも迷わない入り方、水風呂、休憩、水分補給、ロウリュ、サウナグッズ、マナーを記事とFAQで確認できます。",
  },
  News: {
    path: "/news/",
    title: "サウニュ〜（サウナニュース） | サ印帳",
    description: "サウナの新店、リニューアル、イベント、受賞、閉店のニュースを、施設や主催者の公式発表にもとづいて伝えるサ印帳のニュースページです。",
  },
  NewsArticle: {
    path: "/news/",
    title: "サウニュ〜（サウナニュース） | サ印帳",
    description: "サウナの新店、リニューアル、イベント、受賞、閉店のニュースを、施設や主催者の公式発表にもとづいて伝えるサ印帳のニュースページです。",
  },
  Community: {
    path: "/community/",
    title: "サウナ仲間・サ活募集 | サ印帳",
    description: "都道府県、日時、集合施設を決めて少人数のサ活仲間を募集。連絡先を公開せず、参加表明までサ印帳で管理できます。",
  },
  Add: {
    path: "/add/",
    title: "候補にないサウナを追加 | サ印帳",
    description: "サ印帳に候補がないサウナを自分で登録し、特徴、メモ、押印候補として管理できます。",
  },
  StampRally: {
    path: "/sauna-stamp-rally/",
    title: "サウナスタンプラリーをスマホで楽しむ | サ印帳",
    description: "サウナスタンプラリーの始め方、押印・行きたい・県別マスター・サ活ログの使い分けを、無料Webアプリのサ印帳で具体的に確認できます。",
  },
  Goshuin: {
    path: "/sauna-goshuin/",
    title: "サウナ御朱印のように訪問記録を集める | サ印帳",
    description: "サウナ御朱印のように訪問の証をスマホへ残す方法と、施設公式の御朱印や物理スタンプとの違いを確認できます。",
  },
};

let PREFECTURES = [];
let SEED_FACILITIES = [];
let DATASET_META = {};
let GEAR_PRODUCTS = [];
let GUIDE_FAQS = [];
let SAUNA_ARTICLES = [];
let SAUNA_REFERENCES = [];
let SAMESHI_SPOTS = [];
let PRODUCT_RECOMMENDATIONS = [];

const TITLE_MILESTONES = [
  { count: 0, title: "湯けむり準備中" },
  { count: 1, title: "はじめの一湯" },
  { count: 5, title: "新米サウナー" },
  { count: 20, title: "初級サウナー" },
  { count: 50, title: "中級サウナー" },
  { count: 100, title: "上級サウナー" },
  { count: 250, title: "玄人サウナー" },
  { count: 400, title: "プロサウナー" },
  { count: 600, title: "名人サウナー" },
  { count: 800, title: "達人サウナー" },
  { count: 1000, title: "永世サウナー" },
  { count: 2000, title: "神人サウナー" },
];

const SEARCH_SYNONYM_GROUPS = [
  ["saunachelin", "サウナシュラン", "さうなしゅらん", "サウナシェラン", "サウナチェリン"],
  ["sauna", "サウナ", "さうな"],
  ["monkey", "モンキー", "もんきー"],
  ["wellbe", "ウェルビー", "うぇるびー"],
  ["lab", "ラボ", "らぼ"],
  ["hotel", "ホテル", "ほてる"],
  ["capsule", "カプセル", "かぷせる"],
  ["garden", "ガーデン", "がーでん"],
  ["resort", "リゾート", "りぞーと"],
  ["center", "センター", "せんたー"],
  ["cafe", "カフェ", "かふぇ"],
  ["spa", "スパ", "すぱ"],
  ["ofuro", "おふろ", "オフロ"],
  ["onsen", "温泉", "おんせん", "オンセン"],
  ["loyly", "ロウリュ", "ロウリュウ", "ろうりゅ", "セルフロウリュ"],
  ["private", "プライベート", "個室", "貸切"],
  ["yutopia", "湯とぴあ", "湯トピア", "ユートピア", "ゆーとぴあ", "ゆうとぴあ"],
  ["yuraku", "湯楽", "ゆらく", "ユラク"],
  ["yuyu", "ゆーゆー", "ゆうゆう", "ユーユー"],
  ["honoka", "ほのか", "ホノカ"],
  ["dormy", "ドーミー", "どーみー"],
  ["inn", "イン", "いん"],
  ["express", "エクスプレス", "えくすぷれす"],
  ["cabin", "キャビン", "きゃびん"],
  ["new", "ニュー", "にゅー"],
  ["king", "キング", "きんぐ"],
  ["queen", "クイーン", "くいーん"],
  ["grand", "グランド", "ぐらんど"],
  ["villa", "ヴィラ", "ビラ", "びら"],
  ["wellness", "ウェルネス", "うぇるねす"],
  ["and", "アンド", "あんど", "&", "＆"],
];
const SEARCH_CONNECTOR_TERMS = ["and", "アンド", "あんど", "&", "＆"];

const STAMP_STYLES = {
  wood: { kanji: "薪", color: "#B93A2B", bg: "#F6F3EC" },
  water: { kanji: "冷", color: "#B93A2B", bg: "#F6F3EC" },
  urban: { kanji: "街", color: "#B93A2B", bg: "#F6F3EC" },
  onsen: { kanji: "湯", color: "#B93A2B", bg: "#F6F3EC" },
  award: { kanji: "熱", color: "#B93A2B", bg: "#F6F3EC" },
  private: { kanji: "宿", color: "#B93A2B", bg: "#F6F3EC" },
  custom: { kanji: "私", color: "#B93A2B", bg: "#F6F3EC" },
};

const FEATURE_GROUPS = [
  {
    label: "サウナ室",
    options: ["ドライサウナ", "遠赤外線サウナ", "スチーム(ミスト)サウナ", "塩サウナ", "薪サウナ", "テントサウナ", "バレルサウナ"],
  },
  {
    label: "温度体験",
    options: ["セルフロウリュ", "オートロウリュ", "アロマロウリュ", "熱波師あり", "ロウリュあり", "水風呂あり", "外気あり", "外気なし"],
  },
  {
    label: "利用条件",
    options: ["温泉付き", "個室", "貸切可", "水着必須", "タオルレンタルあり", "タオルレンタルなし", "サウナハット禁止"],
  },
  {
    label: "滞在",
    options: ["サ飯あり", "サ飯なし", "サウナドリンク飲み放題", "宿泊可", "男女共用"],
  },
];

const FEATURE_OPTIONS = FEATURE_GROUPS.flatMap((group) => group.options);
const FEATURE_NORMALIZE_MAP = new Map(FEATURE_OPTIONS.map((feature) => [normalizeText(feature), feature]));
const FEATURE_ALIASES = {
  "スチーム(ミスト)サウナ": ["スチームサウナ", "ミストサウナ", "蒸気サウナ"],
  "外気あり": ["外気浴あり", "外気浴", "外気"],
  "外気なし": ["外気浴なし"],
  "水風呂あり": ["水風呂", "天然水風呂", "滝つぼ水風呂", "冷水", "冷水浴"],
  "熱波師あり": ["熱波", "アウフグース"],
  "ロウリュあり": ["ロウリュ", "ロウリュウ"],
  "アロマロウリュ": ["アロマロウリュウ"],
  "セルフロウリュ": ["セルフロウリュウ"],
  "温泉付き": ["温泉", "天然温泉", "源泉"],
  "個室": ["個室サウナ", "完全個室", "プライベートサウナ"],
  "サ飯あり": ["サ飯", "食事", "レストラン", "食堂"],
};
Object.entries(FEATURE_ALIASES).forEach(([feature, aliases]) => {
  aliases.forEach((alias) => FEATURE_NORMALIZE_MAP.set(normalizeText(alias), feature));
});
const FEATURE_CONFLICTS = new Map([
  ["外気あり", "外気なし"],
  ["外気なし", "外気あり"],
  ["サ飯あり", "サ飯なし"],
  ["サ飯なし", "サ飯あり"],
  ["タオルレンタルあり", "タオルレンタルなし"],
  ["タオルレンタルなし", "タオルレンタルあり"],
]);

const TRAIT_FEATURES = {
  wood: ["薪サウナ"],
  water: ["水風呂あり"],
  onsen: ["温泉付き"],
  private: ["宿泊可", "貸切可", "個室"],
};

const NON_DISPLAY_TAGS = new Set([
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

const AROMAS = ["檜", "白樺", "薄荷", "ほうじ茶", "ヴィヒタ", "柚子", "松葉"];
const QUEST_COPY = [
  "未押印から発見",
  "県マスターを進める",
  "行きたいを育てる",
  "サ飯まで想像する",
  "次の遠征を温める",
];

const FACILITY_STATUS = {
  closed: { badge: "閉店", action: "閉店" },
  suspended: { badge: "臨時休業", action: "休業中" },
  planned: { badge: "開業予定", action: "開業待ち" },
  verify: { badge: "要確認", action: "押印対象外（営業確認中）" },
  restricted: { badge: "テナント専用", action: "一般利用不可" },
};

let state = loadState();
let settings = loadSettings();
let profile = loadProfile();
let selectedPrefecture = "全国";
let selectedGearCategory = "すべて";
let selectedArticleCategory = "すべて";
let selectedSameshiPrefecture = "東京都";
let selectedStayPrefecture = "全国";
let selectedCommunityPrefecture = "全国";
let activeFilter = "all";
let activeView = "Explore";
let activeFacilityId = "";
let activeNewsSlug = "";
let newsModule = null;
let newsRailModule = null;
let newsModulePromise = null;
let newsCategoryFilter = "all";
let newsVisibleCount = 10;
let searchTerm = "";
const SEARCH_SUGGESTION_LIMIT = 8;
let searchSuggestionIndex = -1;
let searchSuggestionFacilities = [];
const searchSuggestionNameKeyCache = new Map();
let searchNeedles = [];
let selectedFeatureFilters = new Set();
let sharedFacilities = [];
let sharedFacilitiesConfigured = false;
let leaderboardEntries = [];
let facilityReviews = {};
let facilityReviewLoadedIds = new Set();
let reviewsConfigured = null;
let communityEvents = [];
let communityConfigured = null;
let rankingConfigured = null;
let toastTimer = 0;
let celebrationTimer = 0;
let onboardingIndex = 0;
// 「都道府県制覇を開く」の達成は保存キーを持たないため、このセッション内で開いたかどうかだけを覚える
let conquestOpenedThisSession = false;
let tourPlanVisible = false;
const calendarToday = new Date();
let calendarCursor = { year: calendarToday.getFullYear(), month: calendarToday.getMonth() + 1 };
let calendarSelectedDate = "";
let rankingSyncTimer = 0;
let rankingPollTimer = 0;
let searchRenderTimer = 0;
let isSearchComposing = false;
let visibleLimit = 36;
const SP_FIRST_CARDS = 12;
const isPhoneList = () => window.matchMedia("(max-width: 767px)").matches && visibleLimit <= 36;
let lastExploreFacilities = [];
let questFacilityId = "";
let deferredInstallPrompt = null;
let menuSwipeStart = null;
let pendingPrefectureSlug = "";
let lastTrackedPagePath = "";
// 表示を切り替える直前の帳面のスクロール位置（切り替えると前の画面が隠れて scrollTop が縮むため、先に控える）
let scrollTopBeforeViewChange = 0;
// 日本語入力の確定の Enter を受けた時刻（その直後の送信を無視する）
let lastImeEnterAt = -Infinity;
// 404.html として配信されたとき（canonical が /404.html）の head を控える。
// その URL にいる間は、表示用にホーム（探す）を描いても robots・canonical・title などを書き換えない（noindex のまま）
const SERVED_404_HEAD = captureServed404Head();
// 配信されたHTMLの題名と説明文。着地したページでは、描画後もこれを正とする
// （描画側の短い定型文で上書きすると、検索エンジンに2種類の題名が見えてしまう）。
const SERVED_HEAD = SERVED_404_HEAD ? null : {
  path: location.pathname,
  title: document.title,
  metas: [...document.querySelectorAll('meta[name="description"], meta[property="og:title"], meta[property="og:description"], meta[name="twitter:title"], meta[name="twitter:description"]')]
    .map((node) => [node, node.getAttribute("content")]),
};
let memoDrafts = {};
let facilitiesCache = null;
let discoveryFacilitiesCache = null;
let discoveryFacilitiesSource = null;
let lastUpdateCheckAt = 0;
let updateCheckPending = null;
let pendingUpdateApp = null;
let dismissedUpdateApp = null;
let appModulesReady = false;
let pendingSearchIntent = null;
let facilitySearchCache = null;
let facilitySearchMemoSignature = "";
let facilitySearchBuild = null;
let facilityCacheVersion = 0;
let searchGeneration = 0;
let searchSynonymTokens = null;
// 地名の読みの索引（読みのキー → 漢字の地名）。読み込めなかったときは空のまま（読みなしの検索は従来どおり動く）
let placeReadingIndex = null;
let placeReadingsLoad = null;
let searchComposingSuggestionTimer = 0;
const searchTokenCache = new Map();
const activityDrafts = new Map();
const activitySaves = new Set();
let facilityDetailTab = "info";
const reviewRequests = new Set();
let rankingLoading = false;
let rankingSaving = false;
let rankingLastError = "";
let rankingWriteError = "";
let rankingUpdatedAt = "";
let searchWarmScheduled = false;
let facilityFeatureCache = new Map();
let japanMapMarkup = "";
let checkinTimer = 0;
let pendingVisitLogShare = null;
let pendingVisitLogShareObjectUrl = "";
let pendingSummaryShare = null;
let pendingSummaryShareObjectUrl = "";

const el = {
  main: document.querySelector(".main"),
  visitedCount: document.querySelector("#visitedCount"),
  nextMilestone: document.querySelector("#nextMilestone"),
  collectionScope: document.querySelector("#collectionScope"),
  rewardNudge: document.querySelector("#rewardNudge"),
  totalCandidateCount: document.querySelector("#totalCandidateCount"),
  coveredPrefCount: document.querySelector("#coveredPrefCount"),
  heroWishlistCount: document.querySelector("#heroWishlistCount"),
  progressRing: document.querySelector("#progressRing"),
  progressPercent: document.querySelector("#progressPercent"),
  searchInput: document.querySelector("#searchInput"),
  searchSuggestions: document.querySelector("#searchSuggestions"),
  searchClearButton: document.querySelector("#searchClearButton"),
  searchResultsStatus: document.querySelector("#searchResultsStatus"),
  facilitySortSelect: document.querySelector("#facilitySortSelect"),
  copyListButton: document.querySelector("#copyListButton"),
  compareBar: document.querySelector("#compareBar"),
  compareCount: document.querySelector("#compareCount"),
  compareOpenButton: document.querySelector("#compareOpenButton"),
  compareClearButton: document.querySelector("#compareClearButton"),
  compareDialog: document.querySelector("#compareDialog"),
  compareContent: document.querySelector("#compareContent"),
  searchForm: document.querySelector("#searchForm"),
  searchPrefectureSelect: document.querySelector("#searchPrefectureSelect"),
  featureFilterToggle: document.querySelector("#featureFilterToggle"),
  featureFilterPanel: document.querySelector("#featureFilterPanel"),
  featureFilterApply: document.querySelector("#featureFilterApply"),
  exploreExtras: document.querySelector("#exploreExtras"),
  prefStrip: document.querySelector("#prefStrip"),
  sourceRow: document.querySelector("#sourceRow"),
  featureFilterGrid: document.querySelector("#featureFilterGrid"),
  featureFilterCount: document.querySelector("#featureFilterCount"),
  featureFilterClose: document.querySelector("#featureFilterClose"),
  featureFilterReset: document.querySelector("#featureFilterReset"),
  featureFilterSelectedLabel: document.querySelector("#featureFilterSelectedLabel"),
  resultsCountNum: document.querySelector("#resultsCountNum"),
  addFeatureGrid: document.querySelector("#addFeatureGrid"),
  spotlight: document.querySelector("#spotlight"),
  facilityList: document.querySelector("#facilityList"),
  facilityDetail: document.querySelector("#facilityDetail"),
  passportPrefStrip: document.querySelector("#passportPrefStrip"),
  titleProgressPanel: document.querySelector("#titleProgressPanel"),
  backupHint: document.querySelector("#backupHint"),
  firstStepsCard: document.querySelector("#firstStepsCard"),
  stampGrid: document.querySelector("#stampGrid"),
  statsGrid: document.querySelector("#statsGrid"),
  prefBoard: document.querySelector("#prefBoard"),
  japanMap: document.querySelector("#japanMap"),
  conquestSummary: document.querySelector("#conquestSummary"),
  conquestMap: document.querySelector("#conquestMap"),
  conquestList: document.querySelector("#conquestList"),
  visitLogSummary: document.querySelector("#visitLogSummary"),
  diagnosisPanel: document.querySelector("#diagnosisPanel"),
  profileForm: document.querySelector("#profileForm"),
  profileNickname: document.querySelector("#profileNickname"),
  profileEmail: document.querySelector("#profileEmail"),
  profileShareStamps: document.querySelector("#profileShareStamps"),
  rankingFacilitiesDialog: document.querySelector("#rankingFacilitiesDialog"),
  rankingFacilitiesTitle: document.querySelector("#rankingFacilitiesTitle"),
  rankingFacilitiesMeta: document.querySelector("#rankingFacilitiesMeta"),
  rankingFacilitiesList: document.querySelector("#rankingFacilitiesList"),
  rankingFacilitiesClose: document.querySelector("#rankingFacilitiesClose"),
  profileStatus: document.querySelector("#profileStatus"),
  profileFeedback: document.querySelector("#profileFeedback"),
  leaderboardList: document.querySelector("#leaderboardList"),
  leaderboardSummary: document.querySelector("#leaderboardSummary"),
  leaderboardUpdatedAt: document.querySelector("#leaderboardUpdatedAt"),
  leaderboardSyncButton: document.querySelector("#leaderboardSyncButton"),
  favoritesList: document.querySelector("#favoritesList"),
  saunaCalendarPanel: document.querySelector("#saunaCalendarPanel"),
  saunaCalendarTitle: document.querySelector("#saunaCalendarTitle"),
  saunaCalendarBody: document.querySelector("#saunaCalendarBody"),
  saunaCalendarDayDetail: document.querySelector("#saunaCalendarDayDetail"),
  myGoalPanel: document.querySelector("#myGoalPanel"),
  myGoalBody: document.querySelector("#myGoalBody"),
  myGoalEdit: document.querySelector("#myGoalEdit"),
  myGoalStampsInput: document.querySelector("#myGoalStampsInput"),
  myGoalPrefsInput: document.querySelector("#myGoalPrefsInput"),
  recentViewsPanel: document.querySelector("#recentViewsPanel"),
  recentViewsList: document.querySelector("#recentViewsList"),
  wishlistList: document.querySelector("#wishlistList"),
  tourPlanPanel: document.querySelector("#tourPlanPanel"),
  tourPlanBody: document.querySelector("#tourPlanBody"),
  shopGrid: document.querySelector("#shopGrid"),
  questPanel: document.querySelector("#questPanel"),
  gearCategoryStrip: document.querySelector("#gearCategoryStrip"),
  gearGrid: document.querySelector("#gearGrid"),
  gearCount: document.querySelector("#gearCount"),
  stayGrid: document.querySelector("#stayGrid"),
  stayCount: document.querySelector("#stayCount"),
  stayPrefStrip: document.querySelector("#stayPrefStrip"),
  businessPlanGrid: document.querySelector("#businessPlanGrid"),
  businessValueGrid: document.querySelector("#businessValueGrid"),
  contactTypeGrid: document.querySelector("#contactTypeGrid"),
  contactForm: document.querySelector("#contactForm"),
  contactStatus: document.querySelector("#contactStatus"),
  aboutContent: document.querySelector("#aboutContent"),
  promotionCopyGrid: document.querySelector("#promotionCopyGrid"),
  sameshiPrefStrip: document.querySelector("#sameshiPrefStrip"),
  sameshiGrid: document.querySelector("#sameshiGrid"),
  sameshiCount: document.querySelector("#sameshiCount"),
  sameshiSource: document.querySelector("#sameshiSource"),
  communityCount: document.querySelector("#communityCount"),
  communityFilter: document.querySelector("#communityFilter"),
  communityList: document.querySelector("#communityList"),
  communityForm: document.querySelector("#communityForm"),
  communityPrefecture: document.querySelector("#communityPrefecture"),
  communityStatus: document.querySelector("#communityStatus"),
  communityRefreshButton: document.querySelector("#communityRefreshButton"),
  pushNotifyStatus: document.querySelector("#pushNotifyStatus"),
  pushNotifyButton: document.querySelector("#pushNotifyButton"),
  articleCategoryStrip: document.querySelector("#articleCategoryStrip"),
  guideStarter: document.querySelector("#guideStarter"),
  guideGearRail: document.querySelector("#guideGearRail"),
  articleList: document.querySelector("#articleList"),
  articleCount: document.querySelector("#articleCount"),
  guideReferences: document.querySelector("#guideReferences"),
  guideFaq: document.querySelector("#guideFaq"),
  prefSelect: document.querySelector("#prefSelect"),
  addForm: document.querySelector("#addForm"),
  toast: document.querySelector("#toast"),
  settingsButton: document.querySelector("#settingsButton"),
  settingsDialog: document.querySelector("#settingsDialog"),
  settingsScrim: document.querySelector("#settingsScrim"),
  closeSettingsButton: document.querySelector("#closeSettingsButton"),
  vibrationToggle: document.querySelector("#vibrationToggle"),
  homePrefectureSelect: document.querySelector("#homePrefectureSelect"),
  nearbyNotificationToggle: document.querySelector("#nearbyNotificationToggle"),
  settingsNearbyButton: document.querySelector("#settingsNearbyButton"),
  homePrefectureButton: document.querySelector("#homePrefectureButton"),
  homePrefectureLabel: document.querySelector("#homePrefectureLabel"),
  nearbySaunaButton: document.querySelector("#nearbySaunaButton"),
  nearbyResult: document.querySelector("#nearbyResult"),
  resetButton: document.querySelector("#resetButton"),
  exportButton: document.querySelector("#exportButton"),
  importInput: document.querySelector("#importInput"),
  visitLogCsvButton: document.querySelector("#visitLogCsvButton"),
  clearFilterButton: document.querySelector("#clearFilterButton"),
  installCard: document.querySelector("#installCard"),
  installHint: document.querySelector("#installHint"),
  installButton: document.querySelector("#installButton"),
  installDismissButton: document.querySelector("#installDismissButton"),
  installFromSettingsButton: document.querySelector("#installFromSettingsButton"),
  installHelpDialog: document.querySelector("#installHelpDialog"),
  closeInstallHelpButton: document.querySelector("#closeInstallHelpButton"),
  sharedAddHint: document.querySelector("#sharedAddHint"),
  achievementDialog: document.querySelector("#achievementDialog"),
  achievementEyebrow: document.querySelector("#achievementEyebrow"),
  achievementMedal: document.querySelector("#achievementMedal"),
  achievementTitle: document.querySelector("#achievementTitle"),
  achievementBody: document.querySelector("#achievementBody"),
  closeAchievementButton: document.querySelector("#closeAchievementButton"),
  achievementOkButton: document.querySelector("#achievementOkButton"),
  visitLogShareDialog: document.querySelector("#visitLogShareDialog"),
  visitLogShareImage: document.querySelector("#visitLogShareImage"),
  visitLogShareStatus: document.querySelector("#visitLogShareStatus"),
  closeVisitLogShareButton: document.querySelector("#closeVisitLogShareButton"),
  shareVisitLogImageButton: document.querySelector("#shareVisitLogImageButton"),
  downloadVisitLogImageButton: document.querySelector("#downloadVisitLogImageButton"),
  summaryShareDialog: document.querySelector("#summaryShareDialog"),
  summaryShareTitle: document.querySelector("#summaryShareTitle"),
  summaryShareImage: document.querySelector("#summaryShareImage"),
  summaryShareStatus: document.querySelector("#summaryShareStatus"),
  closeSummaryShareButton: document.querySelector("#closeSummaryShareButton"),
  shareSummaryImageButton: document.querySelector("#shareSummaryImageButton"),
  downloadSummaryImageButton: document.querySelector("#downloadSummaryImageButton"),
  settingsOnboardingButton: document.querySelector("#settingsOnboardingButton"),
  onboardingDialog: document.querySelector("#onboardingDialog"),
  onboardingStep: document.querySelector("#onboardingStep"),
  onboardingTitle: document.querySelector("#onboardingTitle"),
  onboardingBody: document.querySelector("#onboardingBody"),
  onboardingDots: document.querySelector("#onboardingDots"),
  onboardingCount: document.querySelector("#onboardingCount"),
  onboardingNextButton: document.querySelector("#onboardingNextButton"),
  onboardingSkipButton: document.querySelector("#onboardingSkipButton"),
  beginnerChecklist: document.querySelector("#beginnerChecklist"),
  beginnerChecklistProgress: document.querySelector("#beginnerChecklistProgress"),
  beginnerChecklistItems: document.querySelector("#beginnerChecklistItems"),
  celebration: document.querySelector("#celebration"),
  celebrationTitle: document.querySelector("#celebrationTitle"),
  celebrationBody: document.querySelector("#celebrationBody"),
};

init();

async function init() {
  activeView = getViewFromLocation();
  applyActiveView(activeView);
  if (!isArticleRoute() && !/^\/pref\//.test(location.pathname)) updateDocumentMetaForView(activeView);
  bindEvents();
  renderInstallPrompt();
  renderBootLoading();
  await waitForNextFrame();
  // 初回案内は候補データを使わないので、大きいデータを待たずに先に出す（2027-01-01。遅い回線で出るまでが長かった）
  maybeShowOnboarding();
  // 記事・一覧の本文は配信したHTMLで読めるので、広告枠と計測を先に動かし、
  // 全国の候補データ（大きい）は読み込みが落ち着いてから取りに行く。
  const readFirst = isArticleRoute();
  if (readFirst) {
    initAds();
    trackPageView();
    loadAnalyticsWhenIdle();
    await waitForReaderIdle();
  }

  try {
    await loadAppModules();
  } catch (error) {
    renderBootError(error);
    return;
  }

  applyPendingRouteState();
  renderPrefSelect();
  renderHomePrefectureControls();
  renderCommunityPrefectureSelect();
  renderFeatureControls();
  if (el.searchInput.value) setSearchTerm(el.searchInput.value);
  else hydrateSearchFromUrl();
  renderSearchClearButton();
  renderProfilePanel();
  saveProfile();
  renderShopPanel();
  renderAll();
  warmSearchIndex();
  restoreUpdateSearch();
  if (!readFirst) trackPageView();
  prepareSearchIndexOnIntent();
  registerServiceWorkerWhenIdle();
  if (!readFirst) loadAnalyticsWhenIdle();
  if (IS_STATIC_LOCAL_PREVIEW) {
    sharedFacilitiesConfigured = false;
    rankingConfigured = false;
    communityConfigured = false;
    renderSharedHint();
    renderLeaderboard();
  } else {
    loadSharedFacilities();
    loadRanking();
    loadCommunityEvents();
    startRankingPolling();
    window.setTimeout(reconcileOldRemovals, 5000);
    // 登録済みなのに記録が空の端末（データ消失・移行直後など）は、起動時に復元を試す。
    if (isProfileComplete() && !Object.keys(state.visited || {}).length) {
      tryRestoreBackup();
    }
    // 登録済みで記録がある端末は、起動のたびに自動バックアップを送る。
    // 旧ドメインのアプリを開くだけで記録がサーバーへ移り、新しいドメインで
    // 復元できる（手作業の引き継ぎをしなくても移行が進むようにする）。
    if (isProfileComplete() && hasAnyRecords(state)) {
      queueBackup();
    }
  }
  resumeActiveCheckin();
  checkNearbyOnLaunch();
  if (!readFirst) initAds();
  window.setTimeout(maybeShowHandoverNotice, 600);
  window.addEventListener("popstate", (event) => {
    if (isStaticContentPath() && !document.getElementById("ssrContent")) {
      location.reload();
      return;
    }
    document.querySelector("#routeNotFound")?.remove();
    activeView = getViewFromLocation();
    // トップへ戻ったときは、離れたときに見ていた県（または全国）の一覧へ戻す
    if (activeView === "Explore" && location.pathname === "/pref/") selectedPrefecture = "全国";
    else if (activeView === "Explore" && !/^\/pref\//.test(location.pathname) && event.state?.pref) selectedPrefecture = event.state.pref;
    applyActiveView(activeView);
    updateDocumentMetaForView(activeView);
    renderAll();
    trackPageView();
    // 検索結果から施設を開いて戻ったときは、離れたときの位置へ戻す（以前は先頭へ戻り、見ていた結果を探し直す必要があった）
    const savedTop = Number(event.state?.mainScrollTop);
    if (Number.isFinite(savedTop) && savedTop > 0) el.main.scrollTo({ top: savedTop, behavior: "instant" });
    else el.main.scrollTo({ top: 0, behavior: "smooth" });
  });
}

async function loadAppModules() {
  const version = encodeURIComponent(APP_BUILD_ID);
  const [dataModule, contentModule] = await Promise.all([
    importWithTimeout(getVersionedModuleSpecifier(DATA_MODULE_PATH, version), DATA_IMPORT_TIMEOUT_MS, "候補データ"),
    importWithTimeout(getVersionedModuleSpecifier(CONTENT_MODULE_PATH, version), DATA_IMPORT_TIMEOUT_MS, "コンテンツ"),
  ]);

  PREFECTURES = Array.isArray(dataModule.PREFECTURES) ? dataModule.PREFECTURES : [];
  SEED_FACILITIES = Array.isArray(dataModule.SEED_FACILITIES) ? dataModule.SEED_FACILITIES : [];
  DATASET_META = dataModule.DATASET_META && typeof dataModule.DATASET_META === "object" ? dataModule.DATASET_META : {};
  GEAR_PRODUCTS = Array.isArray(contentModule.GEAR_PRODUCTS) ? contentModule.GEAR_PRODUCTS : [];
  GUIDE_FAQS = Array.isArray(contentModule.GUIDE_FAQS) ? contentModule.GUIDE_FAQS : [];
  SAUNA_ARTICLES = Array.isArray(contentModule.SAUNA_ARTICLES) ? contentModule.SAUNA_ARTICLES : [];
  SAUNA_REFERENCES = Array.isArray(contentModule.SAUNA_REFERENCES) ? contentModule.SAUNA_REFERENCES : [];
  SAMESHI_SPOTS = Array.isArray(contentModule.SAMESHI_SPOTS) ? contentModule.SAMESHI_SPOTS : [];
  PRODUCT_RECOMMENDATIONS = GEAR_PRODUCTS.slice(0, 4);

  if (!PREFECTURES.length || !SEED_FACILITIES.length) {
    throw new Error("候補データが空です");
  }
  invalidateFacilityCaches();
  appModulesReady = true;
}

function getVersionedModuleSpecifier(path, version) {
  return /\.[0-9a-f]{8}\.js$/.test(path) ? path : `${path}?v=${version}`;
}

function applyPendingRouteState() {
  if (!pendingPrefectureSlug) return;
  const pref = PREFECTURES.find((item) => item.slug === pendingPrefectureSlug || item.saunaTimeSlug === pendingPrefectureSlug);
  if (pref) selectedPrefecture = pref.name;
  pendingPrefectureSlug = "";
}

function importWithTimeout(specifier, timeoutMs, label) {
  let timeoutId = 0;
  const timeout = new Promise((_, reject) => {
    timeoutId = window.setTimeout(() => reject(new Error(`${label}の読み込みが時間切れです`)), timeoutMs);
  });
  return Promise.race([import(specifier), timeout]).finally(() => window.clearTimeout(timeoutId));
}

// ページの読み込みが終わって少し落ち着くか、読者が画面を押したら進む。
function waitForReaderIdle() {
  return new Promise((resolve) => {
    const done = () => { window.removeEventListener("pointerdown", done, true); window.removeEventListener("keydown", done, true); resolve(); };
    window.addEventListener("pointerdown", done, true);
    window.addEventListener("keydown", done, true);
    const settle = () => window.setTimeout(() => runWhenIdle(done, 1500), 1200);
    if (document.readyState === "complete") settle();
    else window.addEventListener("load", settle, { once: true });
  });
}

function waitForNextFrame() {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
}

function runWhenIdle(callback, timeout = 1600) {
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(callback, { timeout });
    return;
  }
  window.setTimeout(callback, Math.min(timeout, 800));
}

function track(name, params = {}) {
  try {
    if (typeof window.gtag === "function") window.gtag("event", name, params);
  } catch {
    // Analytics must never interrupt the app flow.
  }
}

// 検索の索引は、画面の動きを止めないように空き時間だけで少しずつ作っておく（2026-12-30）。
// 検索欄に触れた・入力したときは待ち時間を無くして一気に仕上げる（searchBuildUrgent）。
let searchBuildUrgent = false;
let releaseSearchIdle = null;
function hurrySearchIndex() {
  searchBuildUrgent = true;
  releaseSearchIdle?.();
}

function warmSearchIndex() {
  if (facilitySearchCache || searchWarmScheduled) return;
  searchWarmScheduled = true;
  const start = () => runWhenIdle(() => ensureFacilitySearchRecords({ background: true }).finally(() => {
    searchWarmScheduled = false;
  }), 2500);
  // 記事や施設のページでは、検索を使わない人が多いので、画面に触れてから準備を始める
  if (isArticleRoute() || activeView === "Facility") {
    ["pointerdown", "keydown"].forEach((name) => window.addEventListener(name, start, { once: true, passive: true }));
    return;
  }
  // トップでも、開いた直後は画面の動きを優先し、触れたとき（または12秒後）に準備する。検索欄に触れたら、すぐ仕上げる
  let begun = false;
  const begin = () => {
    if (begun) return;
    begun = true;
    ["pointerdown", "keydown", "scroll"].forEach((name) => window.removeEventListener(name, begin, true));
    start();
  };
  ["pointerdown", "keydown", "scroll"].forEach((name) => window.addEventListener(name, begin, { capture: true, passive: true }));
  window.setTimeout(begin, 12000);
}

function prepareSearchIndexOnIntent() {
  if (!el.searchInput) return;
  const scheduleWarmup = () => { hurrySearchIndex(); warmSearchIndex(); };
  el.searchInput.addEventListener("focus", scheduleWarmup, { once: true });
  el.searchInput.addEventListener("pointerdown", scheduleWarmup, { once: true });
}

function registerServiceWorkerWhenIdle() {
  runWhenIdle(registerServiceWorker, 2600);
  runWhenIdle(() => checkAppUpdate(), 3200);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkAppUpdate({ force: true });
  });
  window.setInterval(() => {
    if (document.visibilityState === "visible") checkAppUpdate();
  }, 15 * 60 * 1000);
}

function loadAnalyticsWhenIdle() {
  let loaded = false;
  const load = () => {
    if (loaded) return;
    loaded = true;
    const measurementId = window.__SAINCHO_GA_ID;
    if (!measurementId || document.querySelector("script[data-saincho-analytics]")) return;
    const script = document.createElement("script");
    script.async = true;
    script.dataset.sainchoAnalytics = "true";
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
    document.head.append(script);
  };
  ["pointerdown", "keydown", "touchstart"].forEach((eventName) => {
    window.addEventListener(eventName, load, { once: true, passive: true });
  });
  window.setTimeout(load, 8000);
}

function renderBootLoading() {
  if (el.facilityList) {
    el.facilityList.innerHTML = `
      <div class="empty-state app-loading-state" role="status" aria-live="polite">
        <span class="loading-spinner" aria-hidden="true"></span>
        <p>全国のサウナ候補を読み込んでいます。</p>
      </div>
    `;
  }
}

function renderBootError(error) {
  console.error(error);
  document.body.classList.remove("is-home-booting");
  if (el.collectionScope) el.collectionScope.textContent = "候補データの更新待ち";
  if (el.facilityList) {
    el.facilityList.innerHTML = `
      <div class="empty-state app-loading-state app-error-state" role="alert">
        <strong>候補データの読み込みが止まっています</strong>
        <p>古いService Workerや通信キャッシュを掴んでいる可能性があります。下のボタンで更新をやり直してください。</p>
        <button class="primary-button" type="button" data-action="reload-app">更新して再読み込み</button>
      </div>
    `;
  }
  showToast("候補データの読み込みをやり直してください");
}

function bindEvents() {
  document.addEventListener("click", handleNewsClick);
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => setView(button.dataset.view));
  });

  document.addEventListener("click", (event) => {
    const openViewButton = event.target instanceof Element ? event.target.closest("[data-open-view]") : null;
    if (!openViewButton || el.main.contains(openViewButton)) return;
    event.preventDefault();
    if (el.settingsDialog.open) closeSettingsDialog();
    if (openViewButton.dataset.resetExplore === "true") resetExploreState();
    setView(openViewButton.dataset.openView);
  });

  document.querySelectorAll("[data-menu-view]").forEach((button) => {
    button.addEventListener("click", () => {
      closeSettingsDialog();
      setView(button.dataset.menuView);
      if (button.dataset.menuTarget) {
        requestAnimationFrame(() => {
          const target = document.getElementById(button.dataset.menuTarget);
          if (target) {
            target.closest("details")?.setAttribute("open", "");
            target.scrollIntoView({ block: "start", behavior: "instant" });
            if (button.dataset.menuTarget === "profileForm") el.profileNickname.focus({ preventScroll: true });
          }
        });
      }
    });
  });

  document.addEventListener("click", (event) => {
    const appActionButton = event.target instanceof Element ? event.target.closest("[data-app-action]") : null;
    if (!appActionButton) return;
    if (el.settingsDialog.open && appActionButton.closest(".settings-dialog")) closeSettingsDialog();
    if (appActionButton.dataset.appAction === "share-app") shareApp();
    if (appActionButton.dataset.appAction === "copy-app-url") copyAppUrl();
    if (appActionButton.dataset.appAction === "share-line") shareToLine();
    if (appActionButton.dataset.appAction === "copy-promo") copyPromotionText(appActionButton.dataset.copyIndex);
    if (appActionButton.dataset.appAction === "dismiss-update") {
      dismissedUpdateApp = pendingUpdateApp;
      const notice = document.querySelector("#appUpdateNotice");
      if (notice) notice.hidden = true;
    }
    if (appActionButton.dataset.appAction === "reload-app") document.querySelector("#appUpdateDialog")?.showModal();
    if (appActionButton.dataset.appAction === "cancel-reload-app") document.querySelector("#appUpdateDialog")?.close();
    if (appActionButton.dataset.appAction === "confirm-reload-app") {
      appActionButton.disabled = true;
      appActionButton.textContent = "読み込み中…";
      reloadAppFresh();
    }
  });

  document.addEventListener("click", (event) => {
    const affiliateLink = event.target instanceof Element ? event.target.closest("[data-affiliate-vendor]") : null;
    if (!affiliateLink) return;
    track("affiliate_click", {
      vendor: affiliateLink.dataset.affiliateVendor || "unknown",
      item_title: affiliateLink.dataset.affiliateItem || "",
      surface: affiliateLink.dataset.affiliateSurface || activeView.toLowerCase(),
    });
  });

  document.addEventListener("click", (event) => {
    const photoLink = event.target instanceof Element ? event.target.closest("[data-photo-link]") : null;
    if (!photoLink) return;
    track("photo_link_click", {
      facility_id: photoLink.dataset.id || "",
      prefecture: photoLink.dataset.prefecture || "",
      surface: "app_detail",
    });
  });

  document.querySelectorAll("[data-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.filter;
      visibleLimit = 36;
      document.querySelectorAll("[data-filter]").forEach((item) => item.classList.toggle("segment-active", item === button));
      renderExplore();
      el.main.scrollTo({ top: 0, behavior: "instant" });
    });
  });

  el.searchForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    // 変換を確定した Enter で送信されたものは送信として扱わない（確定した文字での候補・結果の更新は compositionend 側で行う）
    if (isImeEnterJustNow()) return;
    clearSearchRenderTimer();
    hideSearchSuggestions();
    const value = el.searchInput.value;
    const submit = el.searchForm.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      const applied = await applySearchValue(value);
      if (applied && activeView === "Explore") {
        el.searchInput.blur();
        // 送信したあとは候補を閉じる（applySearchValue の最後で、まだフォーカスのある検索欄に候補が開き直し、結果の上に残っていた）
        hideSearchSuggestions();
        releaseSearchInputAnchorSpace();
        // 帳面の先頭（scrollTop 0）へ戻すと、SP では検索欄が画面の下端に来て結果が1件も見えなかった（390×664 で検索欄の上端 553px）
        // → 検索欄を画面の上に置き、その下に件数と結果が続くようにする
        el.searchForm.scrollIntoView({ block: "start", behavior: "instant" });
        el.searchResultsStatus.focus({ preventScroll: true });
      }
    } finally { submit.disabled = false; }
  });

  // 都道府県セレクトは第2段階で廃止（県の選択はタイル地図・県ページのパンくずで行う）
  el.facilitySortSelect?.addEventListener("change", () => {
    facilitySortMode = el.facilitySortSelect.value;
    visibleLimit = 36;
    renderExplore();
  });
  el.copyListButton?.addEventListener("click", async () => {
    const list = lastExploreFacilities.filter((facility) => activeFilter === "favorite" ? state.favorites[facility.id] : state.wishlist[facility.id]);
    if (!list.length) return;
    const text = list.map((facility) => `${facility.name}（${facility.prefecture || ""}）`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${list.length}件の施設名をコピーしました`);
    } catch {
      showToast("コピーできませんでした");
    }
  });
  el.compareOpenButton?.addEventListener("click", openCompareDialog);
  el.compareClearButton?.addEventListener("click", () => {
    compareSelection.clear();
    document.querySelectorAll('[data-action="compare-toggle"]').forEach((button) => {
      button.setAttribute("aria-pressed", "false");
      button.textContent = "比べる（最大3件）";
    });
    updateCompareBar();
  });
  el.featureFilterToggle.addEventListener("click", () => {
    el.featureFilterPanel.hidden = !el.featureFilterPanel.hidden;
    el.featureFilterToggle.setAttribute("aria-expanded", String(!el.featureFilterPanel.hidden));
    renderFeatureFilterGrid();
  });
  el.featureFilterApply.addEventListener("click", () => {
    el.featureFilterPanel.hidden = true;
    el.featureFilterToggle.setAttribute("aria-expanded", "false");
    el.main.scrollTo({ top: 0, behavior: "instant" });
    el.searchResultsStatus.focus({ preventScroll: true });
  });
  el.featureFilterClose?.addEventListener("click", () => {
    el.featureFilterPanel.hidden = true;
    el.featureFilterToggle.setAttribute("aria-expanded", "false");
    el.featureFilterToggle.focus({ preventScroll: true });
  });
  el.featureFilterReset?.addEventListener("click", () => {
    selectedFeatureFilters.clear();
    visibleLimit = 36;
    renderExplore();
    renderFeatureFilterGrid();
  });

  el.searchInput.addEventListener("input", (event) => {
    renderSearchClearButton();
    if (event.isComposing || isSearchComposing) {
      // 変換中（未確定のひらがな）も候補欄だけは出す。結果の一覧は確定してから描き直す（入力中に一覧を描き直さない）
      scheduleComposingSearchSuggestions();
      return;
    }
    scheduleSearchRender(event.target.value);
  });

  el.searchInput.addEventListener("compositionstart", () => {
    isSearchComposing = true;
    searchGeneration += 1;
    clearSearchRenderTimer();
  });

  el.searchInput.addEventListener("compositionend", (event) => {
    isSearchComposing = false;
    window.clearTimeout(searchComposingSuggestionTimer);
    scheduleSearchRender(event.target.value, { immediate: true });
  });

  el.searchInput.addEventListener("keydown", (event) => {
    // 日本語の変換中の矢印（変換候補の移動）と、変換を確定する Enter（Safari は compositionend のあとに keyCode 229 で送る）では候補を動かさない・開かない
    if (isImeKeyEvent(event) || isSearchComposing) {
      if (event.key === "Enter") lastImeEnterAt = performance.now();
      return;
    }
    if (event.key === "Escape") {
      // Esc は候補を閉じるだけにする。PC の Chrome では type="search" の既定の動作で入力値まで消え、
      // 「サウナ」→ Esc →「ラ」で「ラ」だけの検索（最初の候補が「ラ・フランス温泉館」）になっていた。消すときは検索欄の × を使う
      event.preventDefault();
      hideSearchSuggestions();
      return;
    }
    if (!searchSuggestionFacilities.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const next = (searchSuggestionIndex + delta + searchSuggestionFacilities.length) % searchSuggestionFacilities.length;
      setSearchSuggestionIndex(next);
    } else if (event.key === "Enter" && searchSuggestionIndex >= 0) {
      event.preventDefault();
      openSearchSuggestion(searchSuggestionFacilities[searchSuggestionIndex]);
    }
  });

  // SP: キーボードが開くと検索欄の下に出る候補が画面外・下部ナビの裏に隠れて選べないため、検索欄を表示領域の上端へ寄せる
  el.searchInput.addEventListener("focus", () => {
    if (!window.matchMedia("(max-width: 640px)").matches) return;
    window.setTimeout(() => {
      const box = el.searchInput.closest(".search-form") || el.searchInput;
      box.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 250);
  });

  el.searchInput.addEventListener("focus", () => {
    if (!el.searchInput.value.trim()) return;
    if (searchTerm === normalizeText(el.searchInput.value) && getFacilitySearchRecords().length) {
      renderSearchSuggestions();
    } else {
      scheduleSearchRender(el.searchInput.value);
    }
  });

  if (el.searchSuggestions) {
    // Open on click, never on pointerdown: a scroll gesture that starts on a
    // row must scroll the panel/page instead of navigating away.
    el.searchSuggestions.addEventListener("click", (event) => {
      const row = event.target.closest("[data-suggestion-index]");
      if (row) {
        openSearchSuggestion(searchSuggestionFacilities[Number(row.dataset.suggestionIndex)]);
        return;
      }
      const areaRow = event.target.closest("[data-suggestion-area]");
      if (areaRow) {
        submitSearchFromSuggestion(areaRow.dataset.suggestionArea);
        return;
      }
      if (event.target.closest("[data-suggestion-all]")) {
        submitSearchFromSuggestion(el.searchInput.value);
      }
    });
  }
  document.addEventListener("pointerdown", handleSearchSuggestionOutsidePointer);
  // キーボードの表示・非表示（visualViewport の大きさ・位置の変化）と帳面のスクロールに合わせて、開いている候補欄の高さを合わせ直す
  window.visualViewport?.addEventListener("resize", refitVisibleSuggestionPanels);
  window.visualViewport?.addEventListener("scroll", refitVisibleSuggestionPanels);
  el.main?.addEventListener("scroll", refitVisibleSuggestionPanels, { passive: true });

  el.searchClearButton.addEventListener("click", () => {
    if (!el.searchInput.value) return;
    el.searchInput.value = "";
    renderSearchClearButton();
    clearSearchRenderTimer();
    hideSearchSuggestions();
    applySearchValue("");
    el.searchInput.focus();
  });

  el.prefStrip.addEventListener("click", (event) => {
    const button = event.target.closest("[data-prefecture]");
    if (!button) return;
    selectedPrefecture = button.dataset.prefecture;
    visibleLimit = 36;
    renderAll();
  });

  el.featureFilterGrid.addEventListener("click", (event) => {
    if (event.target.closest("[data-feature-reset]")) {
      selectedFeatureFilters.clear();
      visibleLimit = 36;
      renderExplore();
      return;
    }
    const button = event.target.closest("[data-feature-filter]");
    if (!button || button.disabled) return;
    const feature = normalizeFeature(button.dataset.featureFilter);
    if (!feature) return;
    if (selectedFeatureFilters.has(feature)) {
      selectedFeatureFilters.delete(feature);
    } else {
      const conflict = FEATURE_CONFLICTS.get(feature);
      if (conflict) selectedFeatureFilters.delete(conflict);
      selectedFeatureFilters.add(feature);
    }
    visibleLimit = 36;
    renderExplore();
  });

  el.addFeatureGrid.addEventListener("change", (event) => {
    const input = event.target.closest('input[name="features"]');
    if (!input?.checked) return;
    const feature = normalizeFeature(input.value);
    const conflict = FEATURE_CONFLICTS.get(feature);
    if (!conflict) return;
    const conflictInput = el.addFeatureGrid.querySelector(`input[name="features"][value="${cssEscape(conflict)}"]`);
    if (conflictInput) conflictInput.checked = false;
  });

  el.main.addEventListener("input", (event) => {
    const notebook = event.target.closest?.("[data-activity-form]");
    if (notebook) rememberActivityDraft(notebook);
    const input = event.target instanceof Element ? event.target.closest("[data-note-input]") : null;
    if (!(input instanceof HTMLTextAreaElement)) return;
    memoDrafts[input.dataset.noteInput] = input.value;
  });
  el.main.addEventListener("change", (event) => {
    const notebook = event.target.closest?.("[data-activity-form]");
    if (notebook) {
      rememberActivityDraft(notebook);
      syncActivityOptions(notebook);
    }
  });

  el.main.addEventListener("submit", (event) => {
    const form = event.target.closest?.("[data-activity-form]");
    if (!form) return;
    event.preventDefault();
    const facility = getFacilityById(form.dataset.activityForm);
    if (facility) saveActivityNote(facility, form.querySelector(".activity-save"));
  });

  el.main.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const plainClick = !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && event.button === 0;
    const prefLink = target?.closest("a[data-pref-link]");
    if (prefLink && plainClick) {
      event.preventDefault();
      selectedPrefecture = prefLink.dataset.prefLink;
      setView("Explore");
      return;
    }
    const titleLink = target?.closest(".facility-title-link, a.facility-near-row");
    if (titleLink && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && event.button === 0) {
      const facility = getFacilityById(titleLink.closest("[data-detail-card]")?.dataset.detailCard);
      if (facility) { event.preventDefault(); openFacilityDetail(facility); return; }
    }
    if (!target) return;
    const openViewButton = target.closest("[data-open-view]");
    if (openViewButton) {
      event.preventDefault();
      setView(openViewButton.dataset.openView);
      return;
    }

    const gearCategoryButton = target.closest("[data-gear-category]");
    if (gearCategoryButton) {
      selectedGearCategory = gearCategoryButton.dataset.gearCategory;
      renderGearPage();
      return;
    }

    const articleCategoryButton = target.closest("[data-article-category]");
    if (articleCategoryButton) {
      selectedArticleCategory = articleCategoryButton.dataset.articleCategory;
      renderGuidePage();
      return;
    }

    const sameshiPrefectureButton = target.closest("[data-sameshi-prefecture]");
    if (sameshiPrefectureButton) {
      selectedSameshiPrefecture = sameshiPrefectureButton.dataset.sameshiPrefecture;
      renderSameshiPage();
      return;
    }

    const stayPrefectureButton = target.closest("[data-stay-prefecture]");
    if (stayPrefectureButton) {
      selectedStayPrefecture = stayPrefectureButton.dataset.stayPrefecture;
      renderStayPage();
      return;
    }

    const nearbyFacilityButton = target.closest("[data-nearby-facility]");
    if (nearbyFacilityButton) {
      const facility = getFacilityById(nearbyFacilityButton.dataset.nearbyFacility);
      if (facility) openFacilityDetail(facility);
      return;
    }

    const moreButton = target.closest("[data-show-more]");
    if (moreButton) {
      visibleLimit += isPhoneList() ? SP_FIRST_CARDS : 36;
      renderExplore();
      return;
    }
    if (target.closest("[data-show-more-passport]")) {
      visibleLimit += 36;
      renderPassport();
      return;
    }

    const button = target.closest("[data-action]");
    if (!button) return;
    if (button.dataset.action === "reload-app") {
      reloadAppFresh();
      return;
    }
    if (button.dataset.action === "prefill-add") {
      prefillAddFormFromSearch();
      return;
    }
    if (button.dataset.action === "clear-search-filters") {
      selectedPrefecture = "全国";
      selectedFeatureFilters.clear();
      activeFilter = "all";
      visibleLimit = 36;
      renderFeatureFilterGrid();
      renderAll();
      el.main.scrollTo({ top: 0, behavior: "instant" });
      el.searchResultsStatus.focus({ preventScroll: true });
      return;
    }
    if (button.dataset.action === "stat-passport") {
      setView("Passport");
      return;
    }
    if (button.dataset.action === "scroll-panel") {
      const target = button.dataset.target ? document.getElementById(button.dataset.target) : null;
      if (target) {
        target.closest("details")?.setAttribute("open", "");
        target.scrollIntoView({ block: "start", behavior: "smooth" });
      }
      return;
    }
    if (button.dataset.action === "dismiss-backup-hint") {
      dismissBackupHint();
      return;
    }
    if (button.dataset.action === "toggle-visit-log-costs") {
      settings.hideVisitLogCosts = !visitLogCostsHidden();
      saveSettings();
      renderVisitLogSummary();
      renderDiagnosis();
      return;
    }
    if (button.dataset.action === "share-conquest-card") {
      openConquestShareCard();
      return;
    }
    if (button.dataset.action === "share-year-card") {
      openYearShareCard();
      return;
    }
    if (button.dataset.action === "share-month-card") {
      openMonthShareCard(button.dataset.month || "");
      return;
    }
    if (button.dataset.action === "copy-ai-summary") {
      copyAiConsultSummary();
      return;
    }
    if (button.dataset.action === "first-steps-passport") {
      dismissFirstSteps();
      track("first_steps_click", { choice: "passport" });
      setView("Passport");
      return;
    }
    if (button.dataset.action === "first-steps-search") {
      dismissFirstSteps();
      track("first_steps_click", { choice: "search" });
      updateFirstStepsCard();
      el.main.scrollTo({ top: 0, behavior: "smooth" });
      el.searchInput.focus({ preventScroll: true });
      return;
    }
    if (button.dataset.action === "beginner-step") {
      const step = button.dataset.step || "";
      const view = button.dataset.viewTarget || "";
      track("beginner_checklist_click", { step });
      if (view && VIEW_META[view]) setView(view);
      if (step === "stamp" || step === "wishlist") {
        el.facilityList?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }
    if (button.dataset.action === "open-filter-wishlist") {
      openExploreWithFilter("wishlist");
      return;
    }
    if (button.dataset.action === "calendar-prev" || button.dataset.action === "calendar-next") {
      calendarCursor = shiftMonth(calendarCursor.year, calendarCursor.month, button.dataset.action === "calendar-prev" ? -1 : 1);
      renderSaunaCalendar();
      return;
    }
    if (button.dataset.action === "calendar-day") {
      calendarSelectedDate = button.dataset.date || "";
      renderSaunaCalendar();
      return;
    }
    if (button.dataset.action === "edit-my-goal") {
      if (el.myGoalEdit) {
        const opening = el.myGoalEdit.hidden;
        el.myGoalEdit.hidden = !opening;
        if (opening) {
          if (el.myGoalStampsInput) el.myGoalStampsInput.value = settings.myGoalStamps ? String(settings.myGoalStamps) : "";
          if (el.myGoalPrefsInput) el.myGoalPrefsInput.value = settings.myGoalPrefs ? String(settings.myGoalPrefs) : "";
        }
      }
      return;
    }
    if (button.dataset.action === "save-my-goal") {
      settings.myGoalStamps = clampGoalStamps(el.myGoalStampsInput?.value);
      settings.myGoalPrefs = clampGoalPrefs(el.myGoalPrefsInput?.value);
      saveSettings();
      if (el.myGoalEdit) el.myGoalEdit.hidden = true;
      renderMyGoal();
      showToast("マイ目標を保存しました");
      track("my_goal_save");
      return;
    }
    if (button.dataset.action === "clear-my-goal") {
      settings.myGoalStamps = 0;
      settings.myGoalPrefs = 0;
      saveSettings();
      if (el.myGoalStampsInput) el.myGoalStampsInput.value = "";
      if (el.myGoalPrefsInput) el.myGoalPrefsInput.value = "";
      if (el.myGoalEdit) el.myGoalEdit.hidden = true;
      renderMyGoal();
      showToast("マイ目標を消しました");
      return;
    }
    if (button.dataset.action === "build-tour-plan") {
      tourPlanVisible = !tourPlanVisible;
      renderTourPlan();
      if (tourPlanVisible) {
        track("tour_plan_build", { count: getWishlistFacilities().length });
        el.tourPlanPanel?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }
    if (button.dataset.action === "copy-tour-plan") {
      copyTourPlanText();
      return;
    }
    if (button.dataset.action === "open-filter-favorite") {
      openExploreWithFilter("favorite");
      return;
    }
    if (button.dataset.action === "draw-quest") {
      drawQuestFacility();
      return;
    }
    if (button.dataset.action === "quest-focus") {
      const facility = getFacilities().find((item) => item.id === button.dataset.id);
      if (facility) focusQuestFacility(facility);
      return;
    }
    if (button.dataset.action === "quest-wishlist") {
      const facility = getFacilities().find((item) => item.id === button.dataset.id);
      if (facility) addQuestWishlist(facility);
      return;
    }
    if (button.dataset.action === "quest-sameshi") {
      const facility = getFacilities().find((item) => item.id === button.dataset.id);
      openSameshiForFacility(facility);
      return;
    }
    if (button.dataset.action === "contact-plan") {
      focusContactPlan(button.dataset.planName);
      return;
    }
    if (button.dataset.action === "community-filter") {
      selectedCommunityPrefecture = button.dataset.prefecture || "全国";
      renderCommunityPage();
      return;
    }
    if (button.dataset.action === "community-join") {
      joinCommunityEvent(button.dataset.eventId);
      return;
    }
    if (button.dataset.action === "community-leave") {
      leaveCommunityEvent(button.dataset.eventId);
      return;
    }
    if (button.dataset.action === "community-delete") {
      deleteCommunityEvent(button.dataset.eventId);
      return;
    }
    if (button.dataset.action === "crumb-prefecture") {
      selectedPrefecture = button.dataset.prefecture || "全国";
      setView("Explore");
      return;
    }

    const facility = getFacilityById(button.dataset.id);
    if (!facility) return;

    if (button.dataset.action === "detail-tab") showFacilityDetailTab(facility, button.dataset.tab, { focus: true });
    if (button.dataset.action === "open-activity") showFacilityDetailTab(facility, "note", { focus: true });
    if (button.dataset.action === "save-activity") saveActivityNote(facility, button);
    if (button.dataset.action === "new-activity") {
      const draft = activityDrafts.get(facility.id);
      if (draft?.dirty && (draft.text.trim() || draft.recordVisit) && !window.confirm("保存していない入力を破棄して、新しい記録を始めますか？")) return;
      activityDrafts.set(facility.id, createActivityDraft(facility, { fresh: true }));
      renderFacilityDetail();
    }
    if (button.dataset.action === "edit-activity") {
      const log = (state.visitLogs[facility.id] || []).find(item => item.id === button.dataset.logId);
      if (log) {
        activityDrafts.set(facility.id, {
          ...createActivityDraft(facility, { fresh: true }), ...log, text: log.note, logId: log.id, recordVisit: true,
          timeSlot: log.timeSlot || "",
          costAdmission: log.costs?.admission ?? "", costFood: log.costs?.food ?? "", costOther: log.costs?.other ?? "",
        });
        facilityDetailTab = "note";
        renderFacilityDetail();
        el.main.scrollTo({ top: 0, behavior: "instant" });
      }
    }
    if (button.dataset.action === "stamp") keepListPlace(facility.id, () => stampFacility(facility), button);
    if (button.dataset.action === "unstamp") keepListPlace(facility.id, () => unstampFacility(facility), button);
    if (button.dataset.action === "wishlist") keepListPlace(facility.id, () => toggleWishlist(facility), button);
    if (button.dataset.action === "favorite") keepListPlace(facility.id, () => toggleFavorite(facility), button);
    if (button.dataset.action === "compare-toggle") toggleCompareFacility(facility);
    if (button.dataset.action === "open-detail") openFacilityDetail(facility);
    if (button.dataset.action === "save-note") saveFacilityMemo(facility, button);
    if (button.dataset.action === "delete-note") deleteFacilityMemo(facility);
    if (button.dataset.action === "share-note") shareFacilityMemo(facility);
    if (button.dataset.action === "share-facility") shareFacility(facility);
    if (button.dataset.action === "share-facility-native") shareFacilityNative(facility);
    if (button.dataset.action === "jump-reviews") focusFacilityReviews(facility);
    if (button.dataset.action === "start-checkin") startFacilityCheckin(facility);
    if (button.dataset.action === "cancel-checkin") cancelFacilityCheckin(facility);
    if (button.dataset.action === "report-facility") requestFacilityCorrection(facility);
    if (button.dataset.action === "retry-reviews") loadFacilityReviews(facility.id, { force: true });
    if (button.dataset.action === "delete-review") deleteFacilityReview(facility, button.dataset.reviewId);
    if (button.dataset.action === "now-crowd" || button.dataset.action === "now-water") sendNowReport(facility, button);
    if (button.dataset.action === "stamp-review") stampFacilityReview(facility, button.dataset.reviewId, button);
    if (button.dataset.action === "delete-visit-log") deleteVisitLog(facility, button.dataset.logId);
    if (button.dataset.action === "share-visit-log") openVisitLogShare(facility, button.dataset.logId);
  });

  el.main.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const card = target?.closest("[data-detail-card]");
    if (!card || isInteractiveCardTarget(target)) return;
    const facility = getFacilityById(card.dataset.detailCard);
    if (facility) openFacilityDetail(facility);
  });

  el.main.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const target = event.target instanceof Element ? event.target : null;
    const card = target?.closest("[data-detail-card]");
    if (!card || target !== card) return;
    event.preventDefault();
    const facility = getFacilityById(card.dataset.detailCard);
    if (facility) openFacilityDetail(facility);
  });

  el.prefBoard.addEventListener("click", (event) => {
    const button = event.target.closest("[data-prefecture]");
    if (!button) return;
    selectedPrefecture = button.dataset.prefecture;
    setView("Explore");
  });

  el.conquestList?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-conquest-prefecture]");
    if (!button) return;
    selectedPrefecture = button.dataset.conquestPrefecture;
    setView("Explore");
  });

  el.japanMap?.addEventListener("click", (event) => {
    const prefectureNode = event.target instanceof Element ? event.target.closest(".prefecture[data-code]") : null;
    if (!prefectureNode) return;
    const pref = PREFECTURES[Number(prefectureNode.dataset.code) - 1];
    if (!pref) return;
    selectedPrefecture = pref.name;
    setView("Explore");
  });

  el.japanMap?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const prefectureNode = event.target instanceof Element ? event.target.closest(".prefecture[data-code]") : null;
    if (!prefectureNode) return;
    event.preventDefault();
    prefectureNode.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });

  el.passportPrefStrip.addEventListener("click", (event) => {
    const button = event.target.closest("[data-passport-prefecture]");
    if (!button) return;
    selectedPrefecture = button.dataset.passportPrefecture;
    visibleLimit = 36;
    renderAll();
  });

  el.profileForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const nickname = el.profileNickname.value.trim();
    const email = el.profileEmail.value.trim();
    if (!nickname || !email || !el.profileEmail.validity.valid) {
      showToast("ニックネームとメールアドレスを確認してください");
      return;
    }
    profile = {
      id: profile.id || createClientId(),
      nickname: nickname.slice(0, 16),
      email: email.slice(0, 80),
      registeredAt: profile.registeredAt || new Date().toISOString(),
      authToken: profile.authToken || createClientId() + createClientId(),
      shareStamps: el.profileShareStamps ? el.profileShareStamps.checked === true : profile.shareStamps === true,
    };
    saveProfile();
    // 同じアドレス・ニックネームのバックアップがあれば、先に合算で復元してから
    // ランキングへ送る（端末変更・ドメイン変更で登録し直したときの復活経路）。
    await tryRestoreBackup();
    syncRanking({ announce: true });
    queueBackup();
  });

  // 開示トグルは単独でも即時反映する（オフにしたときにサーバー上の一覧を残さないため）。
  el.profileShareStamps?.addEventListener("change", () => {
    profile.shareStamps = el.profileShareStamps.checked === true;
    saveProfile();
    if (isProfileComplete()) {
      queueRankingSync();
      showToast(profile.shareStamps ? "押印した施設を公開にしました" : "押印した施設を非公開にしました");
    }
  });

  el.leaderboardSyncButton.addEventListener("click", () => loadRanking());

  el.leaderboardList?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-ranking-facilities]");
    if (button) openRankingFacilities(button.dataset.rankingFacilities);
  });

  el.rankingFacilitiesClose?.addEventListener("click", () => {
    if (typeof el.rankingFacilitiesDialog?.close === "function") el.rankingFacilitiesDialog.close();
  });

  el.rankingFacilitiesList?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-ranking-facility-open]");
    if (!button) return;
    const facility = getFacilityById(button.dataset.rankingFacilityOpen);
    if (!facility) return;
    if (typeof el.rankingFacilitiesDialog?.close === "function") el.rankingFacilitiesDialog.close();
    openFacilityDetail(facility);
  });

  el.addForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(el.addForm);
    const memoText = String(form.get("note")).trim();
    const selectedFeatures = normalizeFeatures(form.getAll("features"));
    const custom = {
      id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name: String(form.get("name")).trim(),
      prefecture: String(form.get("prefecture")),
      city: String(form.get("city")).trim(),
      address: String(form.get("address")).trim(),
      trait: inferTraitFromFeatures(selectedFeatures),
      tags: ["マイサウナ", ...selectedFeatures],
      features: selectedFeatures,
      note: memoText,
      source: "自分で追加",
      sourceUrl: "",
      custom: true,
    };

    if (!custom.name) return;
    const duplicate = findDuplicateFacility(custom);
    if (duplicate) {
      selectedPrefecture = duplicate.prefecture;
      setSearchTerm(duplicate.name);
      el.searchInput.value = duplicate.name;
      setView("Explore");
      showToast(`${duplicate.name} はすでに候補にあります`);
      return;
    }

    let addedFacility = custom;
    let shared = false;
    try {
      const result = await publishSharedFacility(custom);
      if (result?.facility) {
        addedFacility = result.facility;
        shared = true;
        mergeSharedFacility(result.facility);
      } else {
        state.customFacilities.push(custom);
      }
    } catch {
      state.customFacilities.push(custom);
    }

    if (memoText) {
      state.facilityMemos[addedFacility.id] = {
        text: memoText,
        updatedAt: new Date().toISOString(),
      };
    }
    invalidateFacilityCaches();
    selectedPrefecture = addedFacility.prefecture;
    setSearchTerm(addedFacility.name);
    el.searchInput.value = addedFacility.name;
    saveState();
    el.addForm.reset();
    setView("Explore");
    showToast(shared ? `${addedFacility.name} をみんなの候補に追加しました` : `${addedFacility.name} を自分の候補に追加しました`);
  });

  el.contactForm?.addEventListener("submit", submitContactForm);
  el.communityForm?.addEventListener("submit", submitCommunityEvent);
  el.communityRefreshButton?.addEventListener("click", () => loadCommunityEvents({ announce: true }));
  el.pushNotifyButton?.addEventListener("click", handlePushNotifyAction);

  el.settingsButton.addEventListener("click", openSettingsDialog);
  el.closeSettingsButton.addEventListener("click", closeSettingsDialog);
  el.settingsScrim?.addEventListener("click", closeSettingsDialog);
  el.settingsDialog.addEventListener("click", event => {
    if (event.target !== el.settingsDialog) return;
    const bounds = el.settingsDialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeSettingsDialog();
  });
  el.settingsDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeSettingsDialog();
  });
  el.vibrationToggle.checked = settings.vibration;
  el.vibrationToggle.addEventListener("change", () => {
    settings.vibration = el.vibrationToggle.checked;
    saveSettings();
  });
  el.homePrefectureSelect?.addEventListener("change", () => {
    state.homePrefecture = el.homePrefectureSelect.value;
    saveState();
    renderHomePrefectureControls();
    showToast(state.homePrefecture ? `${state.homePrefecture}をマイ県に登録しました` : "マイ県を解除しました");
  });
  el.nearbyNotificationToggle?.addEventListener("change", async () => {
    if (el.nearbyNotificationToggle.checked) {
      const enabled = await enableNearbyNotifications();
      state.nearbyNotifications = enabled;
      el.nearbyNotificationToggle.checked = enabled;
    } else {
      state.nearbyNotifications = false;
    }
    saveState();
  });
  el.homePrefectureButton?.addEventListener("click", openHomePrefecture);
  el.nearbySaunaButton?.addEventListener("click", () => findNearbySaunas({ announce: true }));
  el.settingsNearbyButton?.addEventListener("click", () => {
    closeSettingsDialog();
    setView("Explore");
    findNearbySaunas({ announce: true });
  });
  el.settingsOnboardingButton?.addEventListener("click", () => {
    closeSettingsDialog();
    openOnboarding();
  });
  el.onboardingNextButton?.addEventListener("click", () => {
    if (onboardingIndex >= ONBOARDING_SLIDES.length - 1) {
      closeOnboarding();
      return;
    }
    onboardingIndex += 1;
    renderOnboardingSlide();
  });
  el.onboardingSkipButton?.addEventListener("click", closeOnboarding);
  el.onboardingDialog?.addEventListener("cancel", () => {
    // Escで閉じたときも「表示済み」にする（閉じるボタンと同じ扱い）
    markOnboardingSeen();
  });

  el.resetButton.addEventListener("click", resetLocalRecords);

  el.exportButton.addEventListener("click", exportState);
  el.importInput.addEventListener("change", importState);
  el.visitLogCsvButton.addEventListener("click", exportVisitLogsCsv);
  el.clearFilterButton.addEventListener("click", () => {
    selectedPrefecture = "全国";
    renderAll();
  });

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    localStorage.removeItem(INSTALL_DISMISSED_KEY);
    renderInstallPrompt();
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    localStorage.setItem(INSTALL_DISMISSED_KEY, "installed");
    renderInstallPrompt();
    track("pwa_install");
    showToast("ホーム画面に追加しました");
  });
  window.addEventListener("resize", renderInstallPrompt);
  el.installButton.addEventListener("click", handleInstallClick);
  el.installDismissButton.addEventListener("click", () => {
    localStorage.setItem(INSTALL_DISMISSED_KEY, "dismissed");
    renderInstallPrompt();
  });
  el.installFromSettingsButton.addEventListener("click", () => {
    localStorage.removeItem(INSTALL_DISMISSED_KEY);
    if (isStandaloneMode()) {
      showToast("すでにホーム画面表示です");
      return;
    }
    handleInstallClick();
    renderInstallPrompt();
  });
  el.closeInstallHelpButton.addEventListener("click", () => el.installHelpDialog.close());
  el.closeAchievementButton.addEventListener("click", () => el.achievementDialog.close());
  el.achievementOkButton.addEventListener("click", () => el.achievementDialog.close());
  el.closeVisitLogShareButton?.addEventListener("click", closeVisitLogShareDialog);
  el.shareVisitLogImageButton?.addEventListener("click", shareVisitLogImage);
  el.downloadVisitLogImageButton?.addEventListener("click", downloadVisitLogShareImage);
  el.closeSummaryShareButton?.addEventListener("click", closeSummaryShareDialog);
  el.shareSummaryImageButton?.addEventListener("click", shareSummaryImage);
  el.downloadSummaryImageButton?.addEventListener("click", downloadSummaryShareImage);
  el.summaryShareDialog?.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeSummaryShareDialog();
  });
  el.visitLogShareDialog?.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeVisitLogShareDialog();
  });
  el.visitLogShareDialog?.addEventListener("close", clearVisitLogSharePreview);
  bindSwipeMenu();
  bindMenuSearch();
  bindVenueSuggestions();
}

function openSettingsDialog() {
  if (el.settingsDialog.open) return;
  if (typeof el.settingsDialog.showModal === "function") el.settingsDialog.showModal();
  else el.settingsDialog.setAttribute("open", "");
  el.settingsScrim.hidden = typeof el.settingsDialog.showModal === "function";
  document.body.classList.add("settings-open");
  updateMenuHere();
  window.requestAnimationFrame(() => el.closeSettingsButton.focus({ preventScroll: true }));
}

function closeSettingsDialog() {
  hideMenuSuggestions();
  if (el.settingsDialog.open) {
    if (typeof el.settingsDialog.close === "function") el.settingsDialog.close();
    else el.settingsDialog.removeAttribute("open");
  }
  el.settingsScrim.hidden = true;
  document.body.classList.remove("settings-open");
  el.settingsButton.focus({ preventScroll: true });
}

function bindSwipeMenu() {
  document.addEventListener("touchstart", (event) => {
    if (!MOBILE_MENU_QUERY.matches || event.touches.length !== 1) {
      menuSwipeStart = null;
      return;
    }
    const touch = event.touches[0];
    const target = event.target instanceof Element ? event.target : document.body;
    if (!el.settingsDialog.open) {
      if (!isMenuOpenSwipeStart(touch, target)) {
        menuSwipeStart = null;
        return;
      }
      menuSwipeStart = { mode: "open", x: touch.clientX, y: touch.clientY };
      return;
    }
    if (target.closest("input, textarea, select, button, a")) {
      menuSwipeStart = null;
      return;
    }
    menuSwipeStart = { mode: "close", x: touch.clientX, y: touch.clientY };
  }, { passive: true });

  document.addEventListener("touchend", (event) => {
    if (!menuSwipeStart || !event.changedTouches.length) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - menuSwipeStart.x;
    const dy = Math.abs(touch.clientY - menuSwipeStart.y);
    const mode = menuSwipeStart.mode;
    menuSwipeStart = null;
    if (dy > MENU_SWIPE_MAX_VERTICAL) return;
    if (mode === "open" && dx <= -MENU_SWIPE_DISTANCE) openSettingsDialog();
    if (mode === "close" && dx >= MENU_SWIPE_DISTANCE) closeSettingsDialog();
  }, { passive: true });
}

function isMenuOpenSwipeStart(touch, target) {
  if (touch.clientX < window.innerWidth - MENU_EDGE_WIDTH) return false;
  if (isBottomNavTouch(touch.clientY)) return false;
  return !target.closest("input, textarea, select, button, a, .bottom-nav, .category-strip, .pref-strip, .passport-scope-strip, .source-row, .gear-category-strip");
}

function openExploreWithFilter(filter) {
  clearSearchRenderTimer();
  searchTerm = "";
  searchNeedles = [];
  selectedPrefecture = "全国";
  selectedFeatureFilters.clear();
  activeFilter = filter;
  visibleLimit = 36;
  if (el.searchInput) el.searchInput.value = "";
  if (el.searchPrefectureSelect) el.searchPrefectureSelect.value = "全国";
  renderSearchClearButton();
  renderFeatureFilterGrid();
  document.querySelectorAll("[data-filter]").forEach((button) => {
    const active = button.dataset.filter === filter;
    button.classList.toggle("segment-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  setView("Explore");
  renderExplore();
  el.main.scrollTo({ top: 0, behavior: "instant" });
}

function resetExploreState() {
  clearSearchRenderTimer();
  searchTerm = "";
  searchNeedles = [];
  selectedPrefecture = "全国";
  selectedFeatureFilters.clear();
  activeFilter = "all";
  visibleLimit = 36;
  if (el.searchInput) el.searchInput.value = "";
  renderSearchClearButton();
  document.querySelectorAll("[data-filter]").forEach((button) => {
    button.classList.toggle("segment-active", button.dataset.filter === "all");
  });
}

function isBottomNavTouch(clientY) {
  const nav = document.querySelector(".bottom-nav");
  if (!nav) return false;
  const rect = nav.getBoundingClientRect();
  return clientY >= rect.top - 12 && clientY <= rect.bottom + 12;
}

function setView(view) {
  if (!VIEW_META[view]) view = "Explore";
  if (view !== "Explore") clearSearchRenderTimer();
  if (view === "Passport") visibleLimit = 36;
  if (view === "Sameshi" && selectedPrefecture !== "全国") selectedSameshiPrefecture = selectedPrefecture;
  if (view !== "Facility") activeFacilityId = "";
  if (view !== "Explore") stopNewsRailAutoScroll();
  if (view !== "NewsArticle") activeNewsSlug = "";
  activeView = view;
  document.querySelector("#routeNotFound")?.remove();
  applyActiveView(view);
  pushViewUrl(view);
  renderAll();
  el.main.scrollTo({ top: 0, behavior: "smooth" });
}

function openFacilityDetail(facility) {
  clearSearchRenderTimer();
  facilityDetailTab = "info";
  activeFacilityId = facility.id;
  activeView = "Facility";
  applyActiveView(activeView);
  pushViewUrl(activeView);
  renderAll();
  el.main.scrollTo({ top: 0, behavior: "smooth" });
}

function applyActiveView(view) {
  if (view === "Conquest") conquestOpenedThisSession = true;
  scrollTopBeforeViewChange = Math.round(el.main?.scrollTop || 0);
  hideSearchSuggestions();
  document.body.dataset.activeView = view.toLowerCase();
  Object.keys(VIEW_META).forEach((key) => {
    document.body.classList.toggle(`view-${key.toLowerCase()}`, key === view);
  });
  document.querySelectorAll(".view").forEach((section) => {
    section.classList.toggle("view-active", section.id === `view${view}`);
  });
  document.querySelectorAll("[data-view]").forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle("nav-active", active);
    button.toggleAttribute("aria-current", active);
  });
}

async function ensureNewsModule() {
  if (newsModule) return newsModule;
  if (!newsModulePromise) {
    newsModulePromise = importWithTimeout(getVersionedModuleSpecifier(NEWS_MODULE_PATH, encodeURIComponent(APP_BUILD_ID)), DATA_IMPORT_TIMEOUT_MS, "ニュース")
      .then((module) => {
        newsModule = module;
        return module;
      })
      .catch((error) => {
        newsModulePromise = null;
        throw error;
      });
  }
  return newsModulePromise;
}

async function ensureNewsRailModule() {
  if (newsModule) return newsModule;
  if (!newsRailModule) {
    if (NEWS_RAIL_MODULE_PATH.endsWith("#rail")) return ensureNewsModule();
    newsRailModule = await importWithTimeout(getVersionedModuleSpecifier(NEWS_RAIL_MODULE_PATH, encodeURIComponent(APP_BUILD_ID)), DATA_IMPORT_TIMEOUT_MS, "ニュース");
  }
  return newsRailModule;
}

function getPublishedNewsList(module = newsModule) {
  if (!module) return [];
  return module.getPublishedNews(module.SAUNA_NEWS || []);
}

function openNewsArticle(slug) {
  clearSearchRenderTimer();
  activeNewsSlug = slug;
  activeFacilityId = "";
  activeView = "NewsArticle";
  applyActiveView(activeView);
  pushViewUrl(activeView);
  renderAll();
  el.main.scrollTo({ top: 0, behavior: "smooth" });
}

function newsCategoryChip(article) {
  return `<span class="news-chip news-chip-${escapeAttr(article.category)}">${escapeHtml((newsModule || newsRailModule)?.NEWS_CATEGORIES?.[article.category] || "ニュース")}</span>`;
}

function newsCardHtml(article, options = {}) {
  const hero = `/assets/news/${article.slug}-hero.webp`;
  if (options.featured) {
    return `
    <article class="news-card news-card-featured">
      <a class="news-card-main" href="/news/${escapeAttr(article.slug)}/" data-news-open="${escapeAttr(article.slug)}">
        <img class="news-card-hero" src="${hero}" alt="${escapeAttr(article.heroAlt)}" width="1280" height="720" />
        <span class="news-card-body">
          <span class="news-card-meta">${newsCategoryChip(article)}<time datetime="${article.publishedAt}">${formatDate(article.publishedAt)}</time></span>
          <span class="news-card-title">${escapeHtml(article.title)}</span>
          <span class="news-card-lead">${escapeHtml(article.lead)}</span>
        </span>
      </a>
    </article>`;
  }
  return `
  <article class="news-card">
    <a class="news-card-main" href="/news/${escapeAttr(article.slug)}/" data-news-open="${escapeAttr(article.slug)}">
      <img class="news-card-thumb" src="/assets/news/${article.slug}-thumb.webp" alt="" width="640" height="400" loading="lazy" />
      <span class="news-card-body">
        <span class="news-card-meta">${newsCategoryChip(article)}<time datetime="${article.publishedAt}">${formatDate(article.publishedAt)}</time></span>
        <span class="news-card-title">${escapeHtml(article.title)}</span>
      </span>
    </a>
  </article>`;
}

const newsTrackedKeys = new Set();
const facilityViewTrackedKeys = new Set();
function trackNewsOnce(key, name, params) {
  if (newsTrackedKeys.has(key)) return;
  newsTrackedKeys.add(key);
  track(name, params);
}

// 帯のカードの上半分の絵柄（2026-11-19 オーナー指示「色だけのカードは殺風景」）：記事の都道府県（記事データの prefecture）を
// ロゴの「サ」と同じ朱の角印にして置く。4文字の県名は2文字ずつ2列の角印にする。都道府県が無い記事は角印を出さない（湯気の模様だけ）。
// 飾りなので読み上げからは外す（カードの読み上げ名は今のまま）
function newsRailSealHtml(article) {
  const name = typeof article.prefecture === "string" ? article.prefecture.trim() : "";
  if (!name) return "";
  const chars = [...name];
  const text = chars.length === 4 ? `${escapeHtml(chars.slice(0, 2).join(""))}<br>${escapeHtml(chars.slice(2).join(""))}` : escapeHtml(name);
  return `<span class="news-rail-card-seal">${text}</span>`;
}

function newsRailCardHtml(article, index) {
  return `
      <a class="news-rail-card" href="/news/${escapeAttr(article.slug)}/" data-news-open="${escapeAttr(article.slug)}" data-news-surface="rail">
        <span class="news-rail-card-art" aria-hidden="true">${newsRailSealHtml(article)}</span>
        <span class="news-rail-card-body">
          <span class="news-rail-card-meta">${newsCategoryChip(article)}<time datetime="${article.publishedAt}">${formatDate(article.publishedAt)}</time></span>
          <span class="news-rail-card-title" data-num="${String(index + 1).padStart(2, "0")}">${escapeHtml(article.title)}</span>
        </span>
      </a>`;
}

// 帯の自動送り（2026-11-19 オーナー指示で再開）。流し続けると先頭のカードの左端がいつも切れていた（独立監査2 中-5）ため、
// 一定間隔で1枚ずつ送り、カードの切れ目（styles.css の scroll-snap と同じ位置）で止める。最後まで来たら先頭へなめらかに戻す
// （同じ記事が2回出る複製カードは作らない）。触れている間・マウスを乗せている間・キーボードで中にいる間・帯が画面外のとき・
// タブが裏のとき・動きを減らす設定のときは送らない。動いている間もタイマー1本だけで、毎フレームの処理は持たない
const NEWS_RAIL_INTERVAL_MS = 4500;
const NEWS_RAIL_RESUME_MS = 4000;
let newsRailScrollState = null;
function stopNewsRailAutoScroll() {
  const state = newsRailScrollState;
  if (!state) return;
  newsRailScrollState = null;
  clearTimeout(state.timer);
  if (state.observer) state.observer.disconnect();
  state.cleanup.forEach((off) => off());
}

function newsRailSnapPositions(track) {
  // 各カードの左端を、帯の scroll-padding の内側にそろえたときの scrollLeft（scroll-snap-align: start と同じ位置）。
  // 帯の右端まで送り切った位置（scrollWidth - clientWidth）はカードの切れ目にそろわず左のカードが切れるため、送り先にしない
  // （右端に近いカードは、その手前の位置で全体が見えている）
  const trackRect = track.getBoundingClientRect();
  const padStart = parseFloat(getComputedStyle(track).scrollPaddingLeft) || 0;
  const max = Math.max(0, track.scrollWidth - track.clientWidth);
  const positions = [];
  for (const card of track.children) {
    const left = Math.max(0, Math.round(card.getBoundingClientRect().left - trackRect.left - track.clientLeft + track.scrollLeft - padStart));
    if (left <= max + 1 && !positions.includes(left)) positions.push(Math.min(left, max));
  }
  return { positions: positions.sort((a, b) => a - b), max };
}

function startNewsRailAutoScroll(track) {
  stopNewsRailAutoScroll();
  if (!track || typeof window === "undefined") return;
  const reduceQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const state = { track, timer: 0, visible: false, hovering: false, touching: false, focused: false, holdUntil: 0, observer: null, cleanup: [] };
  newsRailScrollState = state;
  const listen = (target, type, handler, options) => {
    target.addEventListener(type, handler, options);
    state.cleanup.push(() => target.removeEventListener(type, handler, options));
  };
  const canRun = () =>
    newsRailScrollState === state &&
    track.isConnected &&
    state.visible &&
    !state.hovering &&
    !state.touching &&
    !state.focused &&
    !document.hidden &&
    !(reduceQuery && reduceQuery.matches);
  const schedule = () => {
    clearTimeout(state.timer);
    state.timer = 0;
    if (!canRun()) return;
    const wait = Math.max(NEWS_RAIL_INTERVAL_MS, state.holdUntil - Date.now());
    state.timer = setTimeout(advance, wait);
  };
  const advance = () => {
    state.timer = 0;
    if (newsRailScrollState !== state) return;
    if (!track.isConnected) {
      stopNewsRailAutoScroll();
      return;
    }
    if (!canRun()) return;
    const { positions, max } = newsRailSnapPositions(track);
    if (max > 0) {
      const current = track.scrollLeft;
      const next = current >= max - 1 ? 0 : positions.find((left) => left > current + 1) ?? 0;
      track.scrollTo({ left: next, behavior: "smooth" });
    }
    schedule();
  };
  const hold = () => {
    state.holdUntil = Date.now() + NEWS_RAIL_RESUME_MS;
    schedule();
  };
  listen(track, "touchstart", () => {
    state.touching = true;
    schedule();
  }, { passive: true });
  const touchEnd = (event) => {
    if (event.touches && event.touches.length) return;
    state.touching = false;
    hold();
  };
  listen(track, "touchend", touchEnd, { passive: true });
  listen(track, "touchcancel", touchEnd, { passive: true });
  // マウスだけを見る（iPhone はタップで mouseenter を出したまま mouseleave を出さないことがある）
  listen(track, "pointerenter", (event) => {
    if (event.pointerType !== "mouse") return;
    state.hovering = true;
    schedule();
  });
  listen(track, "pointerleave", (event) => {
    if (event.pointerType !== "mouse") return;
    state.hovering = false;
    hold();
  });
  // キーボードで帯の中に入ったときだけ止める（タップやクリックで付くフォーカスでは止めない）
  listen(track, "focusin", (event) => {
    let keyboard = false;
    try {
      keyboard = event.target.matches(":focus-visible");
    } catch {
      keyboard = false;
    }
    if (!keyboard) return;
    state.focused = true;
    schedule();
  });
  listen(track, "focusout", (event) => {
    if (!state.focused || (event.relatedTarget && track.contains(event.relatedTarget))) return;
    state.focused = false;
    hold();
  });
  listen(document, "visibilitychange", schedule);
  if (reduceQuery) {
    if (reduceQuery.addEventListener) listen(reduceQuery, "change", schedule);
    else if (reduceQuery.addListener) {
      reduceQuery.addListener(schedule);
      state.cleanup.push(() => reduceQuery.removeListener(schedule));
    }
  }
  if ("IntersectionObserver" in window) {
    state.observer = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      state.visible = Boolean(entry && entry.isIntersecting && entry.intersectionRatio >= 0.5);
      schedule();
    }, { threshold: [0, 0.5, 1] });
    state.observer.observe(track);
  } else {
    state.visible = true;
    schedule();
  }
}

async function renderNewsRail() {
  const rail = document.getElementById("newsRail");
  if (!rail) return;
  const searching = Boolean(searchTerm.trim()) || selectedPrefecture !== "全国";
  if (searching) {
    stopNewsRailAutoScroll();
    rail.hidden = true;
    return;
  }
  let railModule;
  try {
    railModule = await ensureNewsRailModule();
  } catch {
    stopNewsRailAutoScroll();
    rail.hidden = true;
    return;
  }
  if (activeView !== "Explore") return;
  const articles = getPublishedNewsList(railModule).slice(0, 5);
  if (!articles.length) {
    stopNewsRailAutoScroll();
    rail.hidden = true;
    return;
  }
  const railKey = articles.map((article) => article.slug).join(",");
  const existingTrack = rail.querySelector(".news-rail-track");
  if (existingTrack && rail.dataset.railKey === railKey) {
    // 同じ記事並びなら DOM を作り直さない。裏側の再描画で作り直すと、タップ中の
    // カードが差し替わってタップが失われ、帯のスクロール位置も先頭に戻ってしまう
    rail.hidden = false;
    if (!newsRailScrollState) startNewsRailAutoScroll(existingTrack);
    return;
  }
  const cardsHtml = `
      ${articles.map((article, index) => newsRailCardHtml(article, index)).join("")}
      <a class="news-rail-card news-rail-more" href="/news/" data-open-view="News">
        <span class="news-rail-more-text">すべて見る</span>
        <span class="news-rail-more-arrow" aria-hidden="true">→</span>
      </a>`;
  rail.dataset.railKey = railKey;
  rail.innerHTML = `
    <div class="news-rail-head">
      <h2 class="news-rail-title">サウニュ〜</h2>
      <span class="news-rail-sub">サウナニュース</span>
    </div>
    <div class="news-rail-track">${cardsHtml}</div>`;
  // 帯は流し続けず、一定間隔で1枚ずつ送ってカードの切れ目で止める（startNewsRailAutoScroll）。
  // ループ用の複製カードは作らない（複製が並ぶと同じ記事が2回出る）。最後まで来たら先頭へなめらかに戻す
  rail.hidden = false;
  startNewsRailAutoScroll(rail.querySelector(".news-rail-track"));
  trackNewsOnce("rail", "news_list_view", { surface: "home_rail" });
}

// 一覧は10件ずつの表示なので、月ごとの見出しに全記事へのリンクを畳んで置く
function newsArchiveHtml(articles) {
  const months = new Map();
  for (const article of articles) {
    const key = article.publishedAt.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(article);
  }
  return `
    <section class="link-index" aria-label="月別のニュース">
      <h2 class="facility-h3"><span class="facility-h3-title">月別のニュース</span><span class="facility-h3-label" aria-hidden="true">ARCHIVE</span></h2>
      ${[...months].map(([key, list]) => `<details class="facility-disclosure"><summary>${Number(key.slice(0, 4))}年${Number(key.slice(5))}月（${list.length}件）</summary>
        <ul class="link-index-list">${list.map((article) => `<li><a href="/news/${escapeAttr(article.slug)}/" data-news-open="${escapeAttr(article.slug)}">${escapeHtml(article.title)}</a></li>`).join("")}</ul></details>`).join("")}
    </section>`;
}

async function renderNewsList() {
  const root = document.getElementById("newsListRoot");
  if (!root) return;
  try {
    await ensureNewsModule();
  } catch {
    root.innerHTML = `<div class="empty-state"><h2>ニュースを読み込めませんでした</h2><p>通信状態を確認して、もう一度開いてください。</p></div>`;
    return;
  }
  if (activeView !== "News") return;
  const all = getPublishedNewsList();
  const categories = ["all", ...Object.keys(newsModule.NEWS_CATEGORIES || {}).filter((key) => all.some((article) => article.category === key))];
  const filtered = newsCategoryFilter === "all" ? all : all.filter((article) => article.category === newsCategoryFilter);
  const shown = filtered.slice(0, newsVisibleCount);
  root.innerHTML = `
    <div class="news-category-strip" role="group" aria-label="カテゴリで絞り込む">
      ${categories.map((key) => `<button type="button" class="news-category-button${newsCategoryFilter === key ? " is-active" : ""}" data-news-category="${escapeAttr(key)}">${key === "all" ? "すべて" : escapeHtml(newsModule.NEWS_CATEGORIES[key])}</button>`).join("")}
    </div>
    <p class="news-count">${filtered.length}件のニュース</p>
    <div class="news-list">
      ${shown.map((article, index) => newsCardHtml(article, { featured: newsCategoryFilter === "all" && index === 0 })).join("") || `<div class="empty-state"><h2>このカテゴリのニュースはまだありません</h2></div>`}
    </div>
    ${filtered.length > shown.length ? `<button type="button" class="ghost-button full-button" data-news-more>さらに${Math.min(10, filtered.length - shown.length)}件表示</button>` : ""}
    ${newsCategoryFilter === "all" ? newsArchiveHtml(all) : ""}`;
  trackNewsOnce(`list:${newsCategoryFilter}`, "news_list_view", { surface: "list", category: newsCategoryFilter });
}

function newsShareHtml(article) {
  const url = `https://saincho.jp/news/${article.slug}/`;
  const encUrl = encodeURIComponent(url);
  const encTitle = encodeURIComponent(article.title);
  return `
    <div class="news-share">
      <span class="news-share-label">この記事をシェア</span>
      <div class="news-share-buttons">
        <button type="button" class="news-share-button" data-news-share="native" data-news-slug="${escapeAttr(article.slug)}" data-news-copy="${escapeAttr(url)}">共有する</button>
        <a class="news-share-button news-share-x" href="https://twitter.com/intent/tweet?text=${encTitle}&url=${encUrl}" target="_blank" rel="noopener" data-news-share="x" data-news-slug="${escapeAttr(article.slug)}">Xでポスト</a>
        <a class="news-share-button news-share-line" href="https://social-plugins.line.me/lineit/share?url=${encUrl}" target="_blank" rel="noopener" data-news-share="line" data-news-slug="${escapeAttr(article.slug)}">LINEで送る</a>
        <a class="news-share-button news-share-fb" href="https://www.facebook.com/sharer/sharer.php?u=${encUrl}" target="_blank" rel="noopener" data-news-share="facebook" data-news-slug="${escapeAttr(article.slug)}">Facebook</a>
        <button type="button" class="news-share-button" data-news-share="copy" data-news-slug="${escapeAttr(article.slug)}" data-news-copy="${escapeAttr(url)}">リンクをコピー</button>
      </div>
    </div>`;
}

function newsNavCardHtml(entry, kindLabel) {
  return `
      <a class="news-nav-card" href="/news/${escapeAttr(entry.slug)}/" data-news-open="${escapeAttr(entry.slug)}">
        <img class="news-nav-thumb" src="/assets/news/${entry.slug}-thumb.webp" alt="" width="640" height="400" loading="lazy" />
        <span class="news-nav-body">
          ${kindLabel ? `<span class="news-nav-kind">${kindLabel}</span>` : ""}
          <span class="news-nav-title">${escapeHtml(entry.title)}</span>
          <span class="news-nav-meta">${newsCategoryChip(entry)}<time datetime="${entry.publishedAt}">${formatDate(entry.publishedAt)}</time></span>
        </span>
      </a>`;
}

async function renderNewsArticle() {
  const root = document.getElementById("newsArticleRoot");
  if (!root) return;
  try {
    await ensureNewsModule();
  } catch {
    root.innerHTML = `<div class="empty-state"><h2>記事を読み込めませんでした</h2><p>通信状態を確認して、もう一度開いてください。</p><button class="secondary-button" data-open-view="News">サウニュ〜一覧へ</button></div>`;
    return;
  }
  if (activeView !== "NewsArticle") return;
  const articles = getPublishedNewsList();
  const article = articles.find((entry) => entry.slug === activeNewsSlug);
  if (!article) {
    root.innerHTML = `<div class="empty-state"><h2>記事が見つかりません</h2><p>公開が終わったか、URLが変わった可能性があります。</p><button class="secondary-button" data-open-view="News">サウニュ〜一覧へ</button></div>`;
    return;
  }
  updateDocumentMetaForView("NewsArticle");
  trackNewsOnce(`article:${article.slug}`, "news_article_view", { slug: article.slug, category: article.category });
  const facilities = (article.facilityIds || []).map((id) => getFacilities().find((facility) => facility.id === id)).filter(Boolean);
  const stampableCount = facilities.filter((facility) => !facility.status).length;
  const facilitiesNote = !facilities.length
    ? ""
    : stampableCount === facilities.length
      ? "訪れた施設は、施設ページを開いて「押印する」を押すと、この端末に記録できます。記録した施設は、都道府県別のサ印帳で確認できます。"
      : stampableCount === 0 && facilities.every((facility) => facility.status === "planned")
        ? "この記事の施設は開業予定です。開業後に営業状況を確認してから訪問・記録できます。"
        : stampableCount === 0
          ? "この記事の施設は、閉店・休業などのため今は押印できません。利用状況は各施設ページでご確認ください。"
          : "訪問済みの押印対象の施設は、施設ページの「押印する」でこの端末に記録できます。開業予定・閉店などの施設は、詳細ページで利用状況をご確認ください。";
  const h2Texts = (article.body || []).filter((block) => block.type === "h2").map((block) => block.text);
  const index = articles.findIndex((entry) => entry.slug === article.slug);
  const prev = index >= 0 && index < articles.length - 1 ? articles[index + 1] : null;
  const next = index > 0 ? articles[index - 1] : null;
  const siblings = articles.filter((entry) => entry.category === article.category && entry.slug !== article.slug).slice(0, 3);
  const ended = article.eventEndDate && article.eventEndDate < new Date().toISOString().slice(0, 10);
  root.innerHTML = `
    <button type="button" class="back-button" data-open-view="News">← サウニュ〜一覧</button>
    <p class="news-article-meta">${newsCategoryChip(article)}<time datetime="${article.publishedAt}">${formatDate(article.publishedAt)}公開</time>${article.updatedAt !== article.publishedAt ? `<span>最終更新 <time datetime="${article.updatedAt}">${formatDate(article.updatedAt)}</time></span>` : ""}</p>
    <h1 class="news-article-title">${escapeHtml(article.title)}</h1>
    ${newsModule.renderFollowUp(article)}
    <img class="news-article-hero" src="/assets/news/${article.slug}-hero.webp" alt="${escapeAttr(article.heroAlt)}" width="1280" height="720" />
    <p class="news-article-lead">${escapeHtml(article.lead)}</p>
    ${ended ? `<p class="news-ended-note">この記事で紹介したイベント・期間は終了しました。</p>` : ""}
    <section class="news-points" aria-label="この記事の要点">
      <h2>要点</h2>
      ${newsModule.renderSmartList(article.points)}
    </section>
    ${facilities.length ? `<p class="news-facility-chips">${facilities.map((facility) => `<a href="/facility/${encodeURIComponent(facility.id)}/" data-news-facility="${escapeAttr(facility.id)}">${escapeHtml(facility.name)}</a>`).join("")}</p>` : ""}
    ${article.statusNote ? `<p class="news-status-note">${escapeHtml(article.statusNote)}</p>` : ""}
    ${h2Texts.length >= 3 ? `<details class="news-toc"><summary>この記事の目次</summary><ol>${h2Texts.map((text, i) => `<li><a href="/news/${encodeURIComponent(article.slug)}/#news-h2-${i + 1}" data-toc-anchor="news-h2-${i + 1}">${escapeHtml(text)}</a></li>`).join("")}</ol></details>` : ""}
    <div class="news-article-body">${newsModule.renderNewsBlocks(article.body, { h2IdPrefix: "news-h2-" })}</div>
    ${facilities.length ? `<section class="news-facilities"><h2>この記事に関連する施設</h2><p class="news-facilities-note">${escapeHtml(facilitiesNote)}</p>${facilities.map((facility) => renderFacilityCard(facility)).join("")}</section>` : ""}
    ${newsModule.renderSaunaTerms(article.title, JSON.stringify([article.lead, article.points, article.body]))}
    <p class="news-action"><strong>次の一歩:</strong> ${escapeHtml(article.action)}</p>
    ${article.caution ? `<p class="news-caution"><strong>注意:</strong> ${escapeHtml(article.caution)}</p>` : ""}
    <section class="news-sources">
      <h2>出典・参考資料</h2>
      <ul>${(article.sources || []).map((source) => `<li><a href="${escapeAttr(source.url)}" rel="noopener">${escapeHtml(source.label)}</a></li>`).join("")}</ul>
      <p><small>この記事の内容の根拠とした資料です。${formatDate(article.sourcesCheckedAt)}に各出典を確認しています。</small></p>
    </section>
    ${Array.isArray(article.revisions) && article.revisions.length ? `<section class="news-revisions"><h2>更新履歴</h2><ul>${article.revisions.map((revision) => `<li>${formatDate(revision.date)}：${escapeHtml(revision.text)}</li>`).join("")}</ul></section>` : ""}
    ${newsShareHtml(article)}
    <nav class="news-article-nav" aria-label="前後の記事">
      ${next ? newsNavCardHtml(next, "新しい記事") : ""}
      ${prev ? newsNavCardHtml(prev, "前の記事") : ""}
      ${siblings.length ? `<h2 class="news-nav-heading">同じ「${escapeHtml(newsModule.NEWS_CATEGORIES[article.category] || "ニュース")}」の記事</h2>${siblings.map((entry) => newsNavCardHtml(entry, "")).join("")}` : ""}
    </nav>
    <div class="news-article-actions">
      <button type="button" class="news-action-button news-action-button-primary" data-open-view="Passport">サ印帳を見る</button>
      <button type="button" class="news-action-button news-action-button-ghost" data-open-view="Explore">サウナを探す</button>
    </div>`;
  root.querySelectorAll("[data-news-facility]").forEach((link) => {
    link.addEventListener("click", () => track("news_to_facility", { slug: article.slug, facility_id: link.dataset.newsFacility }));
  });
}

function handleNewsClick(event) {
  const shareButton = event.target instanceof Element ? event.target.closest("[data-news-share]") : null;
  if (shareButton) {
    const method = shareButton.dataset.newsShare;
    // スマホの共有画面（LINE・メール・メモなど、入っているアプリを選べる）。使えない環境ではリンクのコピー
    if (method === "native" && navigator.share) {
      event.preventDefault();
      navigator.share({ title: document.title.replace(/ \| サ印帳$/, ""), url: shareButton.dataset.newsCopy || location.href })
        .then(() => track("share", { method: "webshare_page", slug: shareButton.dataset.newsSlug || "" }))
        .catch(() => {});
      return;
    }
    track("news_share", { method, slug: shareButton.dataset.newsSlug || activeNewsSlug || "" });
    if (method === "copy" || method === "native") {
      event.preventDefault();
      const url = shareButton.dataset.newsCopy || location.href;
      const done = () => showToast("リンクをコピーしました");
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(() => showToast(url));
      } else {
        showToast(url);
      }
    }
    return;
  }
  const openButton = event.target instanceof Element ? event.target.closest("[data-news-open]") : null;
  if (openButton) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    track("news_article_click", { slug: openButton.dataset.newsOpen, surface: openButton.dataset.newsSurface || (activeView === "News" ? "list" : activeView === "NewsArticle" ? "article_nav" : "other") });
    openNewsArticle(openButton.dataset.newsOpen);
    return;
  }
  const categoryButton = event.target instanceof Element ? event.target.closest("[data-news-category]") : null;
  if (categoryButton) {
    newsCategoryFilter = categoryButton.dataset.newsCategory;
    newsVisibleCount = 10;
    track("news_category_select", { category: newsCategoryFilter });
    renderNewsList();
    return;
  }
  const moreButton = event.target instanceof Element ? event.target.closest("[data-news-more]") : null;
  if (moreButton) {
    newsVisibleCount += 10;
    track("news_load_more", { category: newsCategoryFilter, visible: newsVisibleCount });
    renderNewsList();
  }
}

function renderAll() {
  renderRenewalChrome();
  document.body.classList.toggle("is-article", isArticleRoute());
  document.body.classList.remove("is-booting", "is-home-booting");
  if (isArticleRoute()) return;
  removeSsrContent();
  syncMainHeading();
  renderSummary();
  if (activeView === "Explore") {
    renderQuestPanel();
    renderExplore();
    return;
  }
  if (activeView === "Facility") {
    renderFacilityDetail();
    return;
  }
  if (activeView === "Passport") {
    renderPassport();
    return;
  }
  if (activeView === "Stats") {
    renderStats();
    renderVisitLogSummary();
    renderDiagnosis();
    renderShopPanel();
    return;
  }
  if (activeView === "Conquest") {
    renderConquest();
    return;
  }
  if (activeView === "Map") {
    renderPinMap();
    return;
  }
  if (activeView === "Gear") {
    renderGearPage();
    return;
  }
  if (activeView === "Stay") {
    renderStayPage();
    return;
  }
  if (activeView === "Contact") {
    renderContactPage();
    return;
  }
  if (activeView === "About") {
    renderAboutPage();
    return;
  }
  if (activeView === "Sameshi") {
    renderSameshiPage();
    return;
  }
  if (activeView === "Guide") {
    renderGuidePage();
    return;
  }
  if (activeView === "News") {
    renderNewsList();
    return;
  }
  if (activeView === "NewsArticle") {
    renderNewsArticle();
    return;
  }
  if (activeView === "Community") {
    renderCommunityPage();
    return;
  }
  if (activeView === "StampRally") { fillPageKeep("rallyKeep", "/sauna-stamp-rally/"); return; }
  if (activeView === "Goshuin") { fillPageKeep("goshuinKeep", "/sauna-goshuin/"); return; }
}

// 開いている画面の大見出しだけを h1 にする。静的HTMLの h1（#ssrContent）は起動時に
// 消えるため、何もしないと描画後のページに h1 が残らない（検索エンジンと読み上げ用。
// 見た目は h1 / h2 で同じ）。施設・都道府県・記事は、それぞれの描画側が h1 を持つ。
function syncMainHeading() {
  const swap = (node, tag) => {
    const next = document.createElement(tag);
    [...node.attributes].forEach((attribute) => next.setAttribute(attribute.name, attribute.value));
    next.append(...node.childNodes);
    node.replaceWith(next);
    return next;
  };
  const own = activeView === "Facility" || activeView === "NewsArticle"
    || (activeView === "Explore" && (selectedPrefecture !== "全国" || isPrefIndexRoute()));
  const target = own ? null : document.querySelector(`#view${activeView}`)
    ?.querySelector(".section-title h1, .section-title h2, .intent-page > h1, .intent-page > h2, .book-cover-title");
  document.querySelectorAll("h1[data-main-heading]").forEach((node) => {
    if (node === target) return;
    node.removeAttribute("data-main-heading");
    swap(node, "h2");
  });
  if (target && target.tagName === "H2") swap(target, "h1").setAttribute("data-main-heading", "");
}

// 施設ページの「図で見る」（2026-12-31）。配信したHTMLに入っている図を、そのまま画面へ移す。
// 別の施設へ移ったときは、その施設のページから図だけを読む
const facilityInsight = new Map();
// 配信したHTMLの「よくある質問・市区町村別の一覧・近くのサウナ」も、起動時に消さずに画面へ残す（2027-01-02）。
// 以前は消していたため、検索エンジンが見る画面から、そのページだけの内容が抜け落ちていた
const pageKeep = new Map();
function fillPageKeep(slotId, path) {
  const slot = document.getElementById(slotId);
  if (!slot) return;
  if (!path) { slot.hidden = true; return; }
  if (slot.dataset.path !== path || !slot.innerHTML) {
    slot.dataset.path = path;
    slot.innerHTML = pageKeep.get(path) || "";
    slot.querySelectorAll(".keep-fold").forEach((node) => node.removeAttribute("open"));
    foldPageKeep(slot);
  }
  slot.hidden = !slot.innerHTML;
}
// 見出しごとに畳む（よくある質問と「条件から探す」は開いたまま）。文章とリンクは減らさない
function foldPageKeep(slot) {
  for (const heading of [...slot.querySelectorAll(":scope > h2")]) {
    if (/よくある質問|条件から探す|開催中|企画（期間つき）/.test(heading.textContent)) continue;
    const box = document.createElement("details");
    box.className = "keep-fold";
    const summary = document.createElement("summary");
    heading.before(box);
    let node = heading.nextElementSibling;
    summary.append(heading);
    box.append(summary);
    while (node && node.tagName !== "H2" && node.tagName !== "DETAILS") {
      const next = node.nextElementSibling;
      box.append(node);
      node = next;
    }
  }
}
function keepFacilityInsight() {
  const kept = document.querySelector("#ssrContent #ssrKeep");
  if (kept) pageKeep.set(location.pathname, kept.innerHTML);
  const match = location.pathname.match(/^\/facility\/([^/]+)\/$/);
  const block = document.querySelector("#ssrContent .fi");
  if (match && document.getElementById("ssrContent")) facilityInsight.set(decodeURIComponent(match[1]), block ? block.outerHTML : "");
  const pref = location.pathname.match(/^\/pref\/[^/]+\/$/);
  if (pref && document.getElementById("ssrContent")) facilityInsight.set(`pref:${pref[0]}`, block ? block.outerHTML : "");
}
async function fillFacilityInsight(id, path = `/facility/${encodeURIComponent(id)}/`) {
  const slot = () => document.querySelector(`[data-insight="${CSS.escape(id)}"]`);
  if (!slot()) return;
  if (!facilityInsight.has(id)) {
    try {
      const response = await fetch(path);
      if (!response.ok) return;
      const page = new DOMParser().parseFromString(await response.text(), "text/html");
      facilityInsight.set(id, page.querySelector("#ssrContent .fi")?.outerHTML || "");
      pageKeep.set(path, page.querySelector("#ssrKeep")?.innerHTML || "");
      const keepId = path.startsWith("/pref/") ? "prefKeep" : "facilityKeep";
      if (document.getElementById(keepId)?.dataset.path === path) { document.getElementById(keepId).dataset.path = ""; fillPageKeep(keepId, path); }
    } catch { return; }
  }
  if (slot()) slot().innerHTML = facilityInsight.get(id);
}

function removeSsrContent() {
  keepFacilityInsight();
  document.getElementById("ssrContent")?.remove();
}

function renderSummary() {
  const facilities = getFacilities();
  const visitedTotal = Object.keys(state.visited).length;
  const wishlistTotal = Object.keys(state.wishlist).length;
  const rawPercent = facilities.length ? (visitedTotal / facilities.length) * 100 : 0;
  const percent = rawPercent > 0 && rawPercent < 1 ? rawPercent.toFixed(1) : Math.round(rawPercent).toString();
  const nextTitle = getNextTitle(visitedTotal);
  const coveredPrefTotal = Object.keys(countFacilitiesByPrefecture()).length;

  el.visitedCount.textContent = visitedTotal;
  el.progressPercent.textContent = `${percent}%`;
  el.progressRing.style.setProperty("--progress", `${rawPercent}%`);
  el.nextMilestone.textContent = nextTitle ? `あと${nextTitle.count - visitedTotal}湯で${nextTitle.title}` : "最高称号に到達済み";
  el.collectionScope.textContent = `${getCatalogFacilitiesLabel()}候補 / ${PREFECTURES.length}都道府県`;
  el.coveredPrefCount.textContent = coveredPrefTotal;
  el.heroWishlistCount.textContent = wishlistTotal;
  renderRewardNudge(visitedTotal, wishlistTotal);
}

function renderRewardNudge(visitedTotal, wishlistTotal) {
  if (!el.rewardNudge) return;
  const nextTitle = getNextTitle(visitedTotal);
  const titleGoal = nextTitle
    ? { label: "次の称号", value: `あと${nextTitle.count - visitedTotal}湯`, hint: nextTitle.title }
    : { label: "称号", value: "到達済み", hint: "最高称号" };
  const prefGoal = getNearestPrefectureGoal();
  const wishlistGoal = wishlistTotal > 0
    ? { label: "行きたい", value: `${wishlistTotal}件`, hint: "未来の一湯" }
    : { label: "行きたい", value: "あと1件", hint: "候補を残す" };
  const goals = [titleGoal, prefGoal, wishlistGoal];
  el.rewardNudge.innerHTML = goals.map((goal) => `
    <div class="reward-pill">
      <span>${escapeHtml(goal.label)}</span>
      <strong>${escapeHtml(goal.value)}</strong>
      <em>${escapeHtml(goal.hint)}</em>
    </div>
  `).join("");
}

function renderQuestPanel() {
  if (!el.questPanel) return;
  const facility = getQuestFacility();
  const goal = getQuestGoal();
  const copy = QUEST_COPY[hashString(`${selectedPrefecture}:${searchTerm}:${Object.keys(state.visited).length}`) % QUEST_COPY.length];
  if (!facility) {
    el.questPanel.innerHTML = `
      <article class="quest-card quest-card-empty">
        <div class="quest-copy">
          <span>NEXT QUEST</span>
          <strong>候補を追加して次の一湯を作る</strong>
          <em>${escapeHtml(goal.hint)}</em>
        </div>
        <div class="quest-actions">
          <button class="primary-button" type="button" data-open-view="Add">追加</button>
          <button class="ghost-button" type="button" data-open-view="Passport">サ印</button>
          <button class="secondary-button" type="button" data-open-view="Sameshi">サ飯</button>
        </div>
      </article>
    `;
    return;
  }

  const wished = Boolean(state.wishlist[facility.id]);
  const tag = getDisplayTags(facility)[0] || getFacilitySourceLabel(facility) || "未押印";
  el.questPanel.innerHTML = `
    <article class="quest-card">
      <div class="quest-copy">
        <span>SAIN SLOT</span>
        <strong>${escapeHtml(goal.value)}</strong>
        <em>${escapeHtml(goal.hint)}</em>
      </div>
      <div class="quest-target">
        <span>${escapeHtml(copy)} / ${escapeHtml(tag)}</span>
        <strong>${escapeHtml(facility.name)}</strong>
        <em>${escapeHtml(getFacilityMeta(facility))}</em>
      </div>
      <div class="quest-actions">
        <button class="secondary-button" type="button" data-action="draw-quest">候補を引く</button>
        <button class="primary-button" type="button" data-action="quest-focus" data-id="${escapeAttr(facility.id)}">見る</button>
        <button class="ghost-button ${wished ? "is-active" : ""}" type="button" data-action="quest-wishlist" data-id="${escapeAttr(facility.id)}">${wished ? "行きたい済み" : "行きたい"}</button>
        <button class="sameshi-link-button" type="button" data-action="quest-sameshi" data-id="${escapeAttr(facility.id)}">サ飯</button>
      </div>
    </article>
  `;
}

const COMPARE_MAX = 3;
const compareSelection = new Set();

const COMPARE_FACT_GROUPS = [
  ["料金", ["料金"]],
  ["営業時間", ["営業時間", "施設営業時間"]],
  ["定休日", ["定休日", "休館日", "定休日/休館日", "休館日・定休日"]],
  ["設備・温度", ["設備・温度", "設備", "サウナ設備", "サウナストーブ", "サウナルーム"]],
  ["水風呂", ["水風呂", "水風呂温度", "水風呂の温度", "水風呂収容人数"]],
  ["利用条件", ["利用条件"]],
];

function getCompareFact(facility, labels) {
  const facts = getFacilityEvidence(facility)?.facts || [];
  const values = facts.filter((row) => labels.includes(row.label)).map((row) => row.value);
  return values.length ? values.join(" / ") : "未確認";
}

function getCompareAwardText(facility) {
  const years = new Set();
  for (const tag of facility.tags || []) {
    const match = /^SAUNACHELIN (\d{4})$/.exec(tag);
    if (match) years.add(match[1]);
  }
  const regular = [...years].sort();
  const special = (facility.specialAwardYears || []).map(String).sort();
  const parts = [];
  if (regular.length) parts.push(`サウナシュラン ${regular.join("・")}`);
  if (special.length) parts.push(`特別賞 ${special.join("・")}`);
  return parts.length ? parts.join(" / ") : "—";
}

function toggleCompareFacility(facility) {
  if (compareSelection.has(facility.id)) {
    compareSelection.delete(facility.id);
  } else if (compareSelection.size >= COMPARE_MAX) {
    showToast(`比べられるのは${COMPARE_MAX}件までです`);
    return;
  } else {
    compareSelection.add(facility.id);
  }
  document.querySelectorAll(`[data-action="compare-toggle"][data-id="${CSS.escape(facility.id)}"]`).forEach((button) => {
    const active = compareSelection.has(facility.id);
    button.setAttribute("aria-pressed", String(active));
    button.textContent = active ? "比較から外す" : "比べる（最大3件）";
  });
  updateCompareBar();
}

function updateCompareBar() {
  if (!el.compareBar) return;
  el.compareBar.hidden = compareSelection.size === 0;
  if (el.compareCount) el.compareCount.textContent = `比較中 ${compareSelection.size}件`;
  if (el.compareOpenButton) el.compareOpenButton.disabled = compareSelection.size < 2;
}

function openCompareDialog() {
  const facilities = [...compareSelection].map((id) => getFacilityById(id)).filter(Boolean);
  if (facilities.length < 2 || !el.compareContent || !el.compareDialog) return;
  const cell = (value) => `<td>${escapeHtml(value || "未確認")}</td>`;
  const factRows = COMPARE_FACT_GROUPS.map(([label, labels]) => ({
    label,
    values: facilities.map((f) => getCompareFact(f, labels)),
  }));
  const featureValues = facilities.map((f) => getFacilityFeatures(f).join("、") || "未確認");
  const awardValues = facilities.map((f) => getCompareAwardText(f));
  const populatedFactRows = factRows.filter((row) => row.values.some((value) => value !== "未確認"));
  const emptyFactLabels = factRows.filter((row) => row.values.every((value) => value === "未確認")).map((row) => row.label);
  if (featureValues.every((value) => value === "未確認")) emptyFactLabels.push("確認済みの特徴");
  const rows = [
    ["地域", (f) => [f.prefecture, f.city].filter(Boolean).join(" ") || "未確認"],
    ["状態", (f) => {
      const status = getFacilityStatus(f);
      if (state.visited[f.id]) return "押印済み";
      return status ? status.badge : "未押印（押印対象）";
    }],
    ["自分の登録", (f) => {
      const marks = [];
      if (state.wishlist[f.id]) marks.push("行きたい");
      if (state.favorites[f.id]) marks.push("お気に入り");
      return marks.length ? marks.join("・") : "—";
    }],
    ...populatedFactRows.map((row) => [row.label, (f) => row.values[facilities.indexOf(f)]]),
    ...(featureValues.some((value) => value !== "未確認") ? [["確認済みの特徴", (f) => featureValues[facilities.indexOf(f)]]] : []),
    ...(awardValues.some((value) => value !== "—") ? [["受賞", (f) => awardValues[facilities.indexOf(f)]]] : []),
    ["住所", (f) => getFacilityAddress(f) || "未確認"],
  ];
  const noVerifiedFacts = populatedFactRows.length === 0 && featureValues.every((value) => value === "未確認");
  el.compareContent.innerHTML = `
    ${noVerifiedFacts ? `<p class="compare-alert">選んだ施設は、公式照合済みの項目がまだありません。料金・営業時間などは公式サイトでご確認ください。照合済みの施設同士では、それらの項目がそのまま並んで比べられます。</p>` : ""}
    <div class="compare-table-wrap">
      <table class="compare-table">
        <thead><tr><th scope="col">項目</th>${facilities.map((f) => `<th scope="col">${escapeHtml(f.name)}</th>`).join("")}</tr></thead>
        <tbody>
          ${rows.map(([label, get]) => `<tr><th scope="row">${escapeHtml(label)}</th>${facilities.map((f) => cell(get(f))).join("")}</tr>`).join("")}
          ${emptyFactLabels.length ? `<tr><th scope="row">未照合の項目</th><td colspan="${facilities.length}">${escapeHtml(emptyFactLabels.join("・"))}は、いずれの施設も公式照合が未了です。</td></tr>` : ""}
          <tr><th scope="row">公式サイト</th>${facilities.map((f) => f.officialUrl ? `<td><a href="${escapeAttr(f.officialUrl)}" target="_blank" rel="noopener">公式サイト↗</a></td>` : "<td>未確認</td>").join("")}</tr>
          <tr><th scope="row">経路</th>${facilities.map((f) => `<td><a href="${escapeAttr(getFacilityDirectionsUrl(f))}" target="_blank" rel="noreferrer">Googleマップで経路↗</a></td>`).join("")}</tr>
          <tr><th scope="row">施設ページ</th>${facilities.map((f) => `<td><a href="${escapeAttr(getFacilityDetailPath(f))}">詳細を見る</a></td>`).join("")}</tr>
        </tbody>
      </table>
    </div>`;
  el.compareDialog.showModal();
  track("compare_open", { count: facilities.length });
}

function renderExplore() {
  updateFirstStepsCard();
  renderBeginnerChecklist();
  renderYearCardEntry();
  renderNewsRail();
  if (!nowRailRequested) { nowRailRequested = true; runWhenIdle(loadNowRail, 3000); }
  document.body.classList.toggle("has-search-query", Boolean(searchTerm.trim()));
  if (searchTerm.trim()) el.exploreExtras.open = false;
  renderFilterButtons();
  renderPrefStrip();
  renderSourceRow();
  renderFeatureFilterGrid();
  if ((searchNeedles.length || selectedFeatureFilters.size) && !facilitySearchCache) {
    el.facilityList.setAttribute("aria-busy", "true");
    el.facilityList.inert = true;
    if (el.searchResultsStatus) el.searchResultsStatus.textContent = "検索を準備しています…";
    el.facilityList.innerHTML = `<div class="empty-state"><p>検索を準備しています…</p></div>`;
    ensureFacilitySearchRecords().then(() => {
      if (activeView === "Explore" && !isSearchComposing) applySearchValue(el.searchInput.value,
        pendingSearchIntent?.value === el.searchInput.value ? pendingSearchIntent.startedAt : performance.now());
    }).catch((error) => {
      console.error("Search preparation failed", error);
      el.facilityList.setAttribute("aria-busy", "false");
      el.facilityList.inert = false;
      el.searchResultsStatus.textContent = "検索の準備に失敗しました。もう一度検索してください。";
    });
    return;
  }
  el.facilityList.setAttribute("aria-busy", "false");
  el.facilityList.inert = false;
  const facilities = getFilteredFacilities();
  lastExploreFacilities = facilities;
  if (el.copyListButton) el.copyListButton.hidden = !((activeFilter === "favorite" || activeFilter === "wishlist") && facilities.length > 0);
  const statusAwardYear = searchTerm ? getSaunachelinAwardYear(searchTerm) : null;
  const specialAwardCount = statusAwardYear
    ? facilities.filter((facility) => (facility.specialAwardYears || []).includes(statusAwardYear)).length
    : 0;
  if (el.searchResultsStatus) el.searchResultsStatus.textContent = statusAwardYear !== null
    ? `サウナシュラン${statusAwardYear ? `${statusAwardYear} ` : ""}(TTNE主催) 受賞施設 · ${facilities.length.toLocaleString("ja-JP")}件${specialAwardCount ? `（受賞${facilities.length - specialAwardCount}施設＋特別賞${specialAwardCount}施設）` : ""}`
    : `${selectedPrefecture} · ${facilities.length.toLocaleString("ja-JP")}件`;
  if (el.resultsCountNum) el.resultsCountNum.textContent = facilities.length.toLocaleString("ja-JP");
  if (!searchTerm.trim()) renderSpotlight(facilities);

  if (!facilities.length) {
    const hasFilters = selectedPrefecture !== "全国" || selectedFeatureFilters.size > 0 || activeFilter !== "all";
    const resetButton = hasFilters
      ? `<button class="search-submit-button" type="button" data-action="clear-search-filters">絞り込みを解除</button>`
      : "";
    const addButton = searchTerm
      ? `<button class="ghost-button empty-add-button" type="button" data-action="prefill-add">このサウナを候補に追加</button>`
      : "";
    el.facilityList.innerHTML = `
      <div class="empty-state">
        <p>${statusAwardYear !== null ? `サウナシュラン${statusAwardYear ? `${statusAwardYear} ` : ""}の受賞施設は、まだ掲載がありません。` : activeFilter === "wishlist" && Object.keys(state.wishlist).length === 0 ? "まだ「行きたい」はありません。施設カードの「行きたい」を押すと、ここに残ります。" : activeFilter === "favorite" && Object.keys(state.favorites).length === 0 ? "まだお気に入りはありません。施設カードの星を押すと、ここに残ります。" : hasFilters ? "条件に一致する候補は0件です。絞り込みを解除するか、検索文字を変えてください。" : searchTerm ? "該当する候補が見つかりません。別の表記でも検索できます。候補にないサウナは自分で登録できます。" : "表示できる候補がありません。時間をおいて再読み込みしてください。"}</p>
        <p>ジム・フィットネス併設施設は通常の検索対象外です。</p>
        ${resetButton}
        ${addButton}
      </div>
    `;
    return;
  }

  const visibleFacilities = facilities.slice(0, visibleLimit);
  const moreCount = Math.max(0, facilities.length - visibleFacilities.length);
  const folded = isPhoneList() && visibleFacilities.length > SP_FIRST_CARDS;
  const restCount = folded ? facilities.length - SP_FIRST_CARDS : moreCount;
  const moreButton = restCount
    ? `<button class="load-more-button" type="button" data-show-more="true">さらに${Math.min(36, restCount)}件表示</button>`
    : "";
  // 県のページは、はじめの6件のあとに「図で見る」をはさむ（絞り込み・検索をしていないときだけ）
  const prefPath = selectedPrefecture !== "全国" && !searchTerm.trim() && activeFilter === "all" && !selectedFeatureFilters.size ? getPrefecturePath(selectedPrefecture) : "";
  const cards = visibleFacilities.map((facility, index) => {
    const html = renderFacilityCard(facility);
    return folded && index >= SP_FIRST_CARDS ? html.replace('class="facility-card"', 'class="facility-card sp-fold"') : html;
  });
  if (prefPath && cards.length > 6) cards.splice(6, 0, `<div class="fi-slot" data-insight="${escapeAttr(`pref:${prefPath}`)}">${facilityInsight.get(`pref:${prefPath}`) || ""}</div>`);
  setFacilityListHtml(cards.join("") + moreButton);
  fillPageKeep("prefKeep", prefPath);
  document.querySelector(".seo-answer-panel")?.toggleAttribute("hidden", Boolean(prefPath)); // 全県に同じ文が並ばないように、県のページでは出さない
  if (prefPath && !facilityInsight.has(`pref:${prefPath}`)) fillFacilityInsight(`pref:${prefPath}`, prefPath);
}

function renderFilterButtons() {
  document.querySelectorAll("[data-filter]").forEach((button) => {
    const active = button.dataset.filter === activeFilter;
    button.classList.toggle("segment-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function scheduleSearchRender(value, options = {}) {
  clearSearchRenderTimer();
  delete el.searchResultsStatus.dataset.searchElapsedMs;
  delete el.searchResultsStatus.dataset.searchRenderMs;
  const startedAt = performance.now();
  pendingSearchIntent = { value, startedAt };
  const delay = options.immediate ? 0 : SEARCH_RENDER_DELAY_MS;
  searchRenderTimer = window.setTimeout(() => applySearchValue(value, startedAt), delay);
}

function clearSearchRenderTimer() {
  searchGeneration += 1;
  if (!searchRenderTimer) return;
  window.clearTimeout(searchRenderTimer);
  searchRenderTimer = 0;
}

async function applySearchValue(value, startedAt = performance.now()) {
  const generation = ++searchGeneration;
  searchRenderTimer = 0;
  if (!appModulesReady) {
    pendingSearchIntent = { value, startedAt };
    setSearchTerm(value);
    el.searchResultsStatus.textContent = "候補データを読み込んでいます…";
    return false;
  }
  if (value.trim()) {
    if (!facilitySearchCache) {
      const anchor = captureSearchInputAnchor();
      el.facilityList.setAttribute("aria-busy", "true");
      el.facilityList.inert = true;
      el.searchResultsStatus.textContent = "検索を準備しています…";
      el.facilityList.innerHTML = `<div class="empty-state"><p>検索を準備しています…</p></div>`;
      restoreSearchInputAnchor(anchor);
      // 候補欄も同じ待ち時間の間は空白にせず、準備中であることを示す
      if (document.activeElement === el.searchInput && !isSearchComposing) showSearchPreparingState();
    }
    try {
      await ensureFacilitySearchRecords();
    } catch (error) {
      console.error("Search preparation failed", error);
      if (generation === searchGeneration) {
        el.facilityList.setAttribute("aria-busy", "false");
        el.facilityList.inert = false;
        el.searchResultsStatus.textContent = "検索の準備に失敗しました。もう一度検索してください。";
      }
      return false;
    }
  }
  if (generation !== searchGeneration || activeView !== "Explore" || isSearchComposing || el.searchInput.value !== value) return false;
  const renderStartedAt = performance.now();
  const anchor = captureSearchInputAnchor();
  if (anchor === null) releaseSearchInputAnchorSpace();
  setSearchTerm(value);
  visibleLimit = 36;
  moveToSearchPrefecture(value);
  if (!value.trim()) {
    renderSummary();
    renderQuestPanel();
  }
  renderExplore();
  // 入力中（検索欄にフォーカスがある間）は、結果の描き直しで検索欄が動かないようにする。
  // 以前は1文字ごとに帳面を先頭（scrollTop 0）へ戻していたため、2文字目から検索欄がキーボードの下へ移り、
  // iPhone の Safari が入力欄を見せようとして画面ごとずれていた（オーナー報告 11-19「入力すると画面がズレる」）
  restoreSearchInputAnchor(anchor);
  // Local diagnostics only: no query text or timing is transmitted to a server.
  el.searchResultsStatus.dataset.searchElapsedMs = (performance.now() - startedAt).toFixed(1);
  el.searchResultsStatus.dataset.searchRenderMs = (performance.now() - renderStartedAt).toFixed(1);
  if (pendingSearchIntent?.value === value) pendingSearchIntent = null;
  renderSearchSuggestions();
  return true;
}

// 日本語入力の変換中（isComposing）か、変換の確定・操作のキー（keyCode 229）か
function isImeKeyEvent(event) {
  return Boolean(event.isComposing || event.keyCode === 229);
}

function isImeEnterJustNow() {
  return performance.now() - lastImeEnterAt < 120;
}

// 検索欄にフォーカスがあるときだけ、描き直しの前の検索欄の画面上の位置を控える
function captureSearchInputAnchor() {
  if (!el.searchInput || document.activeElement !== el.searchInput || !el.main || typeof el.searchInput.getBoundingClientRect !== "function") return null;
  return el.searchInput.getBoundingClientRect().top;
}

// 描き直しで検索欄の上下の高さが変わっても、検索欄を同じ画面位置に保つ。
// 結果が減って帳面が短くなり、同じ位置までスクロールできないときは、一覧の下に一時的な余白を足す（フォーカスが外れたら外す）
function restoreSearchInputAnchor(anchorTop) {
  if (anchorTop === null || anchorTop === undefined || document.activeElement !== el.searchInput) return;
  let delta = el.searchInput.getBoundingClientRect().top - anchorTop;
  if (Math.abs(delta) < 1) return;
  el.main.scrollTop += delta;
  delta = el.searchInput.getBoundingClientRect().top - anchorTop;
  if (delta >= 1 && el.facilityList) {
    el.facilityList.style.minHeight = `${Math.ceil(el.facilityList.getBoundingClientRect().height + delta)}px`;
    el.main.scrollTop += delta;
  }
}

function releaseSearchInputAnchorSpace() {
  if (el.facilityList?.style?.minHeight) el.facilityList.style.minHeight = "";
}

function getSearchSuggestionNameKeys(facility) {
  let keys = searchSuggestionNameKeyCache.get(facility.id);
  if (!keys) {
    keys = uniqueStrings([
      normalizeSearchToken(facility.name),
      normalizeSearchToken(romanizeSearchText(facility.name)),
      normalizeCompact(toHiragana(facility.name)),
    ]).filter(Boolean);
    if (searchSuggestionNameKeyCache.size >= 12000) searchSuggestionNameKeyCache.clear();
    searchSuggestionNameKeyCache.set(facility.id, keys);
  }
  return keys;
}

function showSearchPreparingState() {
  const panel = el.searchSuggestions;
  if (!panel) return;
  panel.innerHTML = `<div class="search-suggestions-head">検索を準備しています…</div>`;
  panel.hidden = false;
  if (typeof el.searchInput.setAttribute === "function") el.searchInput.setAttribute("aria-expanded", "true");
  revealSearchSuggestionsPanel(panel);
}

// SP でキーボードが開くと .main の見える高さが縮み、フォーム直下に出る候補
// パネルが .main の下端で切れて下部タブバーの裏に隠れる（実機報告 2026-11-16）。
// パネルが開いたタイミングで検索フォームを .main の先頭へ寄せ、フォーム下に
// パネルの表示域を確保する。PC では余白が十分なため何もしない。
function revealSearchSuggestionsPanel(panel) {
  try {
    if (!panel || panel.dataset.revealed === "1") return;
    if (typeof window === "undefined" || !window.matchMedia || !window.matchMedia("(max-width: 1023px)").matches) return;
    panel.dataset.revealed = "1";
    const form = el.searchInput?.closest?.(".search-form");
    if (form && typeof form.scrollIntoView === "function") form.scrollIntoView({ block: "start", behavior: "auto" });
  } catch { /* 表示の補助なので、失敗しても候補表示は続ける */ }
}

// 検索候補（2026-11-17）：サ印帳内のすべての検索欄（探す画面・メニュー）で同じ候補表示にそろえる。
// 施設に一致しない語（「Gear」「入門」など）でも候補欄を閉じずに、ページ・都道府県の候補と0件の案内を出す。
const SITE_PAGE_SUGGESTIONS = [
  { view: "Explore", label: "サウナを探す", desc: "全国の施設を探す", keys: ["サウナを探す", "探す", "ホーム", "home"] },
  { view: "Passport", label: "サ印（押印帳）", desc: "押した印を全県・県別にめくる", keys: ["サ印", "押印帳", "押印", "スタンプ", "passport"] },
  { view: "Stats", label: "サ活の記録", desc: "押印数・県マスター・称号", keys: ["記録", "サ活の記録", "称号", "マスター"] },
  { view: "Stats", target: "leaderboardPanel", label: "ランキング TOP10", desc: "サ印数の上位と自分の順位", keys: ["ランキング", "ranking", "順位"] },
  { view: "Stats", target: "wishlistPanel", label: "行きたい", desc: "次に行きたい施設の控え", keys: ["行きたい"] },
  { view: "Stats", target: "favoritesPanel", label: "お気に入り", desc: "気に入った施設の一覧", keys: ["お気に入り"] },
  { view: "Stats", target: "visitLogSummary", label: "サ活ログ", desc: "セット数・時間・体感の自分用ログ", keys: ["サ活ログ", "ログ"] },
  { view: "Stats", target: "backupTitle", label: "記録のバックアップ・復元", desc: "押印の記録を書き出す・読み込む", keys: ["バックアップ", "復元", "backup"] },
  { view: "News", label: "サウニュ〜", desc: "新店・リニューアル・イベントのニュース", keys: ["サウニュ〜", "サウニュー", "ニュース", "news", "新店"] },
  { view: "Sameshi", label: "サ飯", desc: "サウナ後に食べたい県別のサ飯", keys: ["サ飯", "さめし", "sameshi", "グルメ"] },
  { view: "Gear", label: "Gear", desc: "サウナハット・マットなどのグッズ", keys: ["Gear", "ギア", "グッズ", "サウナハット", "サウナマット"] },
  { view: "Stay", label: "サウナ合宿先", desc: "サウナ付きの宿を探す", keys: ["合宿", "サウナ合宿", "宿", "stay"] },
  { view: "Guide", label: "サウナ入門", desc: "入り方・水風呂・持ち物・マナー", keys: ["入門", "サウナ入門", "入り方", "初心者", "マナー", "guide"] },
  { view: "Community", label: "サウナ仲間", desc: "少人数のサ活募集", keys: ["仲間", "サウナ仲間", "募集", "community"] },
  { view: "Add", label: "施設を追加", desc: "掲載のない施設を自分の帳面に加える", keys: ["追加", "施設を追加", "add"] },
  { view: "StampRally", label: "スタンプラリーの始め方", desc: "探す・押印・振り返りの手順", keys: ["スタンプラリー", "始め方", "使い方"] },
  { view: "Goshuin", label: "サウナ御朱印とサ印の違い", desc: "公式の御朱印・記念印とは別の記録", keys: ["御朱印", "ごしゅいん"] },
  { view: "About", label: "運営・データ方針", desc: "データの確認基準と広告方針", keys: ["運営", "データ方針", "プライバシー", "about"] },
  { view: "Contact", label: "掲載・お問い合わせ", desc: "広告掲載・内容修正・権利の連絡", keys: ["お問い合わせ", "問い合わせ", "掲載", "contact"] },
];
const SUGGESTION_PAGE_LIMIT = 3;
const SUGGESTION_PREF_LIMIT = 3;

function suggestionKey(value) {
  return normalizeCompact(toHiragana(normalizeText(value)));
}

function findPageSuggestions(value) {
  const query = suggestionKey(value);
  if (!query) return [];
  const pages = [];
  for (const page of SITE_PAGE_SUGGESTIONS) {
    const hit = page.keys.some((key) => {
      const k = suggestionKey(key);
      if (!k) return false;
      if (k === query) return true;
      if (query.length >= 2 && k.startsWith(query)) return true;
      return k.length >= 2 && query.includes(k);
    });
    if (hit) pages.push({ type: "page", ...page });
    if (pages.length >= SUGGESTION_PAGE_LIMIT) break;
  }
  return pages;
}

function findPrefectureSuggestions(value) {
  const query = suggestionKey(value);
  if (!query) return [];
  const prefs = [];
  for (const pref of PREFECTURES) {
    const full = suggestionKey(pref.name);
    const short = suggestionKey(shortPrefName(pref.name));
    if (full.startsWith(query) || short.startsWith(query) || (short.length >= 2 && query === short) || prefectureMatchesReading(pref.name, value)) prefs.push({ type: "pref", name: pref.name });
    if (prefs.length >= SUGGESTION_PREF_LIMIT) break;
  }
  return prefs;
}

// scoped=true は探す画面の検索欄（選択中の県・絞り込みに合わせる）、false はメニューの検索欄（全国から探す）
function findFacilitySuggestions(value, { scoped }) {
  // 日本語の変換中は、結果の一覧（searchNeedles）より先に候補だけを入力中の文字で出すため、検索語が違うときは作り直す
  const needles = scoped && normalizeText(value) === searchTerm ? searchNeedles : createSearchNeedles(value);
  if (!needles.length) return { facilities: [], total: 0 };
  const awardYear = getSaunachelinAwardYear(normalizeText(value));
  const flatNeedles = uniqueStrings(needles.flat()).filter(Boolean);
  const matches = [];
  for (const { facility, features, haystack } of getFacilitySearchRecords()) {
    if (scoped) {
      if (selectedPrefecture !== "全国" && facility.prefecture !== selectedPrefecture) continue;
      if (![...selectedFeatureFilters].every((feature) => features.includes(feature))) continue;
      const matchesFilter =
        activeFilter === "all" ||
        (activeFilter === "unvisited" && !state.visited[facility.id]) ||
        (activeFilter === "wishlist" && state.wishlist[facility.id]) ||
        (activeFilter === "favorite" && state.favorites[facility.id]);
      if (!matchesFilter) continue;
    }
    const matchesSearch = awardYear !== null ? isSaunachelinAwardFacility(facility, awardYear) : matchesSearchBlob(haystack, needles);
    if (!matchesSearch) continue;
    const nameKeys = getSearchSuggestionNameKeys(facility);
    let tier = 2;
    for (const needle of flatNeedles) {
      if (nameKeys.some((key) => key.startsWith(needle))) { tier = 0; break; }
      if (tier > 1 && nameKeys.some((key) => key.includes(needle))) tier = 1;
    }
    matches.push({ facility, tier });
  }
  matches.sort((a, b) => a.tier - b.tier);
  // design-extra SE-19：市区町村の候補（件数つき）。入力が2文字以上で、市町村名か
  // 都道府県名に入力を含む施設だけを数える（PR-A の候補パネルの集計規則そのまま）
  const queryText = (value || "").trim();
  let areas = [];
  if (queryText.length >= 2) {
    const areaCounts = new Map();
    for (const { facility } of matches) {
      if (!facility.city) continue;
      if (!facility.city.includes(queryText) && !facility.prefecture.includes(queryText)) continue;
      const key = `${facility.prefecture} ${facility.city}`;
      const entry = areaCounts.get(key) || { prefecture: facility.prefecture, city: facility.city, count: 0 };
      entry.count += 1;
      areaCounts.set(key, entry);
    }
    areas = [...areaCounts.values()].sort((a, b) => b.count - a.count).slice(0, 3);
  }
  return { facilities: matches.slice(0, SEARCH_SUGGESTION_LIMIT).map(({ facility }) => ({ type: "facility", facility })), total: matches.length, areas };
}

function buildSuggestionItems(value, { scoped }) {
  const pages = findPageSuggestions(value);
  const prefs = scoped && selectedPrefecture !== "全国" ? [] : findPrefectureSuggestions(value);
  const { facilities, total, areas } = findFacilitySuggestions(value, { scoped });
  return { items: [...pages, ...prefs, ...facilities], pages, prefs, facilities, total, areas };
}

// design-extra SE-19：候補の施設名で、入力に一致した部分を <mark> で示す。
// 読み検索などで名前の文字列と一致しないときは、印を付けずそのまま表示する
function highlightSuggestionName(name, value) {
  const queryText = (value || "").trim();
  if (!queryText) return escapeHtml(name);
  const at = name.indexOf(queryText);
  if (at < 0) return escapeHtml(name);
  return `${escapeHtml(name.slice(0, at))}<mark>${escapeHtml(name.slice(at, at + queryText.length))}</mark>${escapeHtml(name.slice(at + queryText.length))}`;
}

function renderSuggestionPanel(panel, input, value, idPrefix, model) {
  let index = 0;
  const row = (item, name, meta, kind) => {
    const html = `<button type="button" class="search-suggestion search-suggestion-${kind}" role="option" id="${idPrefix}${index}" data-suggestion-index="${index}" aria-selected="false"><span class="search-suggestion-name">${escapeHtml(name)}</span><span class="search-suggestion-meta">${escapeHtml(meta)}</span></button>`;
    index += 1;
    return html;
  };
  const parts = [];
  if (model.pages.length) {
    parts.push(`<div class="search-suggestions-head">ページ</div>`);
    model.pages.forEach((page) => parts.push(row(page, page.label, page.desc, "page")));
  }
  if (model.prefs.length) {
    parts.push(`<div class="search-suggestions-head">都道府県</div>`);
    model.prefs.forEach((pref) => parts.push(row(pref, `${pref.name}のサウナ`, "県の施設一覧を開く", "pref")));
  }
  if (model.facilities.length) {
    parts.push(`<div class="search-suggestions-head">施設 ${model.total.toLocaleString("ja-JP")}件</div>`);
    model.facilities.forEach(({ facility }) => {
      const status = getFacilityStatus(facility);
      const meta = [facility.prefecture, facility.city, status ? status.label : ""].filter(Boolean).join(" ");
      if (!model.submitAll) {
        parts.push(row(facility, facility.name, meta, "facility"));
        return;
      }
      // design-extra SE-19 の施設行：印影（押印済み・行きたい）＋名前の一致部分の印。
      // 変換中の候補とメニュー検索では submitAll が付かないため、従来の行のまま
      const seal = state.visited[facility.id]
        ? '<span class="st0 d" aria-hidden="true">印</span>'
        : state.wishlist[facility.id]
          ? '<span class="st0 w" aria-hidden="true">行</span>'
          : '<span class="st0" aria-hidden="true"></span>';
      parts.push(`<button type="button" class="search-suggestion search-suggestion-facility se-sug" role="option" id="${idPrefix}${index}" data-suggestion-index="${index}" aria-selected="false">${seal}<span class="search-suggestion-main"><b class="search-suggestion-name">${highlightSuggestionName(facility.name, value)}</b><small class="search-suggestion-meta">${escapeHtml(meta)}</small></span></button>`);
      index += 1;
    });
    if (model.submitAll) {
      if (model.areas && model.areas.length) {
        parts.push(`<h5 class="search-suggestions-subhead">都道府県・市</h5>${model.areas.map((area) => `<button type="button" class="search-suggestion search-suggestion-area se-sug" data-suggestion-area="${escapeAttr(area.city)}"><span class="st0 p" aria-hidden="true">県</span><span class="search-suggestion-main"><b>${escapeHtml(area.prefecture)} ${escapeHtml(area.city)}</b><small>${area.count}施設</small></span></button>`).join("")}`);
      }
      parts.push(`<button type="button" class="search-suggestions-all" data-suggestion-all>「${escapeHtml(value.trim())}」で探す（${model.total.toLocaleString("ja-JP")}件）<span aria-hidden="true">›</span></button>`);
    }
  }
  if (!model.items.length) {
    parts.push(`<div class="search-suggestions-empty"><strong>「${escapeHtml(value.trim().slice(0, 24))}」に一致する候補はありません</strong><span>施設名の一部や市区町村名でも探せます。</span></div>`);
  }
  panel.innerHTML = parts.join("");
  panel.hidden = false;
  if (typeof input.setAttribute === "function") input.setAttribute("aria-expanded", "true");
  if (typeof input.removeAttribute === "function") input.removeAttribute("aria-activedescendant");
  fitSuggestionPanel(panel);
}

// 候補欄の高さを、いま見えている範囲（キーボードを除いた visualViewport と下ナビの上端）に収める。
// CSS の max-height（46dvh・380px）だけでは、iPhone でキーボードが出ても dvh が縮まず、候補の下半分がキーボードや下ナビの裏に隠れていた
function fitSuggestionPanel(panel) {
  if (!panel || panel.hidden || typeof panel.getBoundingClientRect !== "function") return;
  const vv = window.visualViewport;
  let bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
  const nav = document.querySelector(".bottom-nav");
  if (nav && !panel.closest("dialog")) {
    const navRect = nav.getBoundingClientRect();
    if (navRect.height > 0 && getComputedStyle(nav).display !== "none" && navRect.top < bottom) bottom = navRect.top;
  }
  const available = Math.floor(bottom - panel.getBoundingClientRect().top - 8);
  panel.style.maxHeight = `${Math.max(132, Math.min(380, available))}px`;
}

function refitVisibleSuggestionPanels() {
  document.querySelectorAll(".search-suggestions:not([hidden])").forEach(fitSuggestionPanel);
}

function renderSearchSuggestions() {
  const panel = el.searchSuggestions;
  if (!panel) return;
  if (!searchTerm || activeView !== "Explore" || document.activeElement !== el.searchInput || isSearchComposing) {
    hideSearchSuggestions();
    return;
  }
  if (!searchNeedles.length) {
    hideSearchSuggestions();
    return;
  }
  if (!facilitySearchCache) {
    // 索引の構築中は候補欄を消さず、準備中であることを示す。構築完了後は
    // applySearchValue 側でも再描画されるが、入力が続く場合に備えてここでも張り直す
    showSearchPreparingState();
    ensureFacilitySearchRecords()
      .then(() => { if (document.activeElement === el.searchInput) renderSearchSuggestions(); })
      .catch(() => {});
    return;
  }
  const model = buildSuggestionItems(el.searchInput.value, { scoped: true });
  // design-extra SE-19 の候補（市区町村・全件検索）は、確定後の通常候補だけに出す。
  // 変換中の候補とメニュー検索の候補は従来どおり（submitAll を付けない）
  model.submitAll = true;
  searchSuggestionFacilities = model.items;
  searchSuggestionIndex = -1;
  renderSuggestionPanel(panel, el.searchInput, el.searchInput.value, "searchSuggestion", model);
  revealSearchSuggestionsPanel(panel);
  fitSuggestionPanel(panel);
}

// 日本語の変換中（未確定のひらがな）の候補：候補欄だけを入力中の文字で描く。
// 結果の一覧・県の切り替え・帳面のスクロールは変えない（確定後の compositionend で従来どおり描き直す）
function scheduleComposingSearchSuggestions() {
  window.clearTimeout(searchComposingSuggestionTimer);
  searchComposingSuggestionTimer = window.setTimeout(renderComposingSearchSuggestions, SEARCH_RENDER_DELAY_MS);
}

function renderComposingSearchSuggestions() {
  const panel = el.searchSuggestions;
  if (!panel || !isSearchComposing || activeView !== "Explore" || document.activeElement !== el.searchInput) return;
  const value = el.searchInput.value;
  if (!normalizeText(value)) {
    hideSearchSuggestions();
    return;
  }
  if (!appModulesReady) return;
  if (!facilitySearchCache) {
    ensureFacilitySearchRecords().then(() => renderComposingSearchSuggestions()).catch(() => {});
    return;
  }
  const model = buildSuggestionItems(value, { scoped: true });
  searchSuggestionFacilities = model.items;
  searchSuggestionIndex = -1;
  renderSuggestionPanel(panel, el.searchInput, value, "searchSuggestion", model);
  revealSearchSuggestionsPanel(panel);
  fitSuggestionPanel(panel);
}

function hideSearchSuggestions() {
  const panel = el.searchSuggestions;
  searchSuggestionIndex = -1;
  searchSuggestionFacilities = [];
  if (!panel) return;
  if (panel.dataset) delete panel.dataset.revealed;
  panel.hidden = true;
  panel.innerHTML = "";
  if (el.searchInput && typeof el.searchInput.setAttribute === "function") el.searchInput.setAttribute("aria-expanded", "false");
}

function setSuggestionActiveRow(panel, input, idPrefix, index) {
  panel.querySelectorAll(".search-suggestion").forEach((row) => {
    const active = Number(row.dataset.suggestionIndex) === index;
    row.classList.toggle("search-suggestion-active", active);
    row.setAttribute("aria-selected", String(active));
    if (active) row.scrollIntoView({ block: "nearest" });
  });
  if (index >= 0) input.setAttribute("aria-activedescendant", `${idPrefix}${index}`);
  else input.removeAttribute("aria-activedescendant");
}

function setSearchSuggestionIndex(index) {
  const panel = el.searchSuggestions;
  if (!panel || !searchSuggestionFacilities.length) return;
  searchSuggestionIndex = index;
  setSuggestionActiveRow(panel, el.searchInput, "searchSuggestion", index);
}

function openSuggestionItem(item) {
  if (!item) return;
  if (item.type === "facility") {
    track("search_suggestion_click");
    openFacilityDetail(item.facility);
    return;
  }
  if (item.type === "pref") {
    el.searchInput.value = "";
    setSearchTerm("");
    renderSearchClearButton();
    selectedPrefecture = item.name;
    visibleLimit = 36;
    setView("Explore");
    return;
  }
  if (item.type === "page") {
    setView(item.view);
    if (item.target) scrollToMenuTarget(item.target);
  }
}

function scrollToMenuTarget(targetId) {
  requestAnimationFrame(() => {
    const target = document.getElementById(targetId);
    if (!target) return;
    target.closest("details")?.setAttribute("open", "");
    target.scrollIntoView({ block: "start", behavior: "instant" });
    if (targetId === "profileForm") el.profileNickname.focus({ preventScroll: true });
  });
}

function openSearchSuggestion(item) {
  if (!item) return;
  hideSearchSuggestions();
  openSuggestionItem(item);
}

// design-extra SE-19：候補パネルの「都道府県・市」行と「この言葉で探す」行から、
// その言葉で通常の検索を実行する（候補の選択ではなく検索の確定）。
async function submitSearchFromSuggestion(value) {
  const text = (value || "").trim();
  if (!text) return;
  el.searchInput.value = text;
  renderSearchClearButton();
  clearSearchRenderTimer();
  hideSearchSuggestions();
  track("search_suggestion_click");
  const applied = await applySearchValue(text);
  if (applied && activeView === "Explore") {
    el.searchInput.blur();
    el.main.scrollTo({ top: 0, behavior: "instant" });
    el.searchResultsStatus.focus({ preventScroll: true });
  }
}

function handleSearchSuggestionOutsidePointer(event) {
  const panel = el.searchSuggestions;
  if (panel && !panel.hidden && !panel.contains(event.target) && event.target !== el.searchInput) hideSearchSuggestions();
  const menuPanel = document.querySelector("#menuSearchSuggestions");
  const menuInput = document.querySelector("#menuSearchInput");
  if (menuPanel && !menuPanel.hidden && !menuPanel.contains(event.target) && event.target !== menuInput) hideMenuSuggestions();
}

// メニューの検索欄（全国から施設・都道府県・ページを探す）
let menuSuggestionItems = [];
let menuSuggestionIndex = -1;
let menuSuggestionTimer = 0;
let menuSearchComposing = false;

function hideMenuSuggestions() {
  const panel = document.querySelector("#menuSearchSuggestions");
  const input = document.querySelector("#menuSearchInput");
  menuSuggestionItems = [];
  menuSuggestionIndex = -1;
  if (!panel) return;
  panel.hidden = true;
  panel.innerHTML = "";
  input?.setAttribute("aria-expanded", "false");
}

function renderMenuSuggestions() {
  const panel = document.querySelector("#menuSearchSuggestions");
  const input = document.querySelector("#menuSearchInput");
  if (!panel || !input) return;
  const value = input.value;
  // 変換中（未確定のひらがな）も候補を出す（メニューの検索欄は候補欄だけなので、入力中に描き直しても一覧は動かない）
  if (!normalizeText(value) || document.activeElement !== input) {
    hideMenuSuggestions();
    return;
  }
  if (!appModulesReady || !facilitySearchCache) {
    panel.innerHTML = `<div class="search-suggestions-head">検索を準備しています…</div>`;
    panel.hidden = false;
    input.setAttribute("aria-expanded", "true");
    if (appModulesReady) {
      ensureFacilitySearchRecords()
        .then(() => { if (document.activeElement === input) renderMenuSuggestions(); })
        .catch(() => {});
    }
    return;
  }
  const model = buildSuggestionItems(value, { scoped: false });
  menuSuggestionItems = model.items;
  menuSuggestionIndex = -1;
  renderSuggestionPanel(panel, input, value, "menuSearchSuggestion", model);
}

function openMenuSuggestion(item) {
  if (!item) return;
  hideMenuSuggestions();
  closeSettingsDialog();
  openSuggestionItem(item);
}

function submitMenuSearch(value) {
  const query = String(value || "").trim();
  if (!query) return;
  hideMenuSuggestions();
  closeSettingsDialog();
  el.searchInput.value = query.slice(0, 80);
  renderSearchClearButton();
  setView("Explore");
  applySearchValue(el.searchInput.value).then((applied) => {
    if (!applied) return;
    // 探す画面の検索欄からの送信と同じく、検索欄を画面の上に置いて件数と結果を見せる（先頭のままだと SP で結果が画面外だった）
    el.searchForm.scrollIntoView({ block: "start", behavior: "instant" });
    el.searchResultsStatus.focus({ preventScroll: true });
  });
}

function bindMenuSearch() {
  const form = document.querySelector("#menuSearchForm");
  const input = document.querySelector("#menuSearchInput");
  const panel = document.querySelector("#menuSearchSuggestions");
  if (!form || !input || !panel) return;
  const schedule = () => {
    window.clearTimeout(menuSuggestionTimer);
    menuSuggestionTimer = window.setTimeout(renderMenuSuggestions, SEARCH_RENDER_DELAY_MS);
  };
  input.addEventListener("input", () => schedule());
  input.addEventListener("compositionstart", () => { menuSearchComposing = true; });
  input.addEventListener("compositionend", () => { menuSearchComposing = false; schedule(); });
  input.addEventListener("focus", () => { if (input.value.trim()) schedule(); });
  input.addEventListener("keydown", (event) => {
    if (isImeKeyEvent(event) || menuSearchComposing) {
      if (event.key === "Enter") lastImeEnterAt = performance.now();
      return;
    }
    if (event.key === "Escape") {
      // 1回目の Esc は候補を閉じ、2回目はメニューを閉じる。入力値は消さない
      // （PC の Chrome では2回目の Esc で type="search" の入力値が消えるだけで、メニューは閉じなかった）
      event.preventDefault();
      event.stopPropagation();
      if (!panel.hidden) hideMenuSuggestions();
      else closeSettingsDialog();
      return;
    }
    if (!menuSuggestionItems.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      menuSuggestionIndex = (menuSuggestionIndex + delta + menuSuggestionItems.length) % menuSuggestionItems.length;
      setSuggestionActiveRow(panel, input, "menuSearchSuggestion", menuSuggestionIndex);
    } else if (event.key === "Enter" && menuSuggestionIndex >= 0) {
      event.preventDefault();
      openMenuSuggestion(menuSuggestionItems[menuSuggestionIndex]);
    }
  });
  panel.addEventListener("click", (event) => {
    const row = event.target.closest("[data-suggestion-index]");
    if (!row) return;
    openMenuSuggestion(menuSuggestionItems[Number(row.dataset.suggestionIndex)]);
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (isImeEnterJustNow()) return;
    submitMenuSearch(input.value);
  });
}

// サウナ仲間の「集合施設」欄（施設名を入力する欄）にも、探す画面・メニューと同じ形の施設候補を出す。
// 候補を選ぶと施設名が入るだけで、募集データの形式は変えない（自由入力もそのまま可能）
let venueSuggestionItems = [];
let venueSuggestionIndex = -1;
let venueSuggestionTimer = 0;

function hideVenueSuggestions() {
  const panel = document.querySelector("#venueSuggestions");
  const input = document.querySelector("#communityVenueInput");
  venueSuggestionItems = [];
  venueSuggestionIndex = -1;
  if (!panel) return;
  panel.hidden = true;
  panel.innerHTML = "";
  input?.setAttribute("aria-expanded", "false");
}

function renderVenueSuggestions() {
  const panel = document.querySelector("#venueSuggestions");
  const input = document.querySelector("#communityVenueInput");
  if (!panel || !input) return;
  const value = input.value;
  if (!normalizeText(value) || document.activeElement !== input) {
    hideVenueSuggestions();
    return;
  }
  if (!appModulesReady || !facilitySearchCache) {
    panel.innerHTML = `<div class="search-suggestions-head">検索を準備しています…</div>`;
    panel.hidden = false;
    input.setAttribute("aria-expanded", "true");
    if (appModulesReady) {
      ensureFacilitySearchRecords()
        .then(() => { if (document.activeElement === input) renderVenueSuggestions(); })
        .catch(() => {});
    }
    return;
  }
  const prefecture = el.communityPrefecture?.value || "";
  const needles = createSearchNeedles(value);
  const flatNeedles = uniqueStrings(needles.flat()).filter(Boolean);
  const matches = [];
  if (needles.length) {
    for (const { facility, haystack } of getFacilitySearchRecords()) {
      if (prefecture && facility.prefecture !== prefecture) continue;
      if (!matchesSearchBlob(haystack, needles)) continue;
      const nameKeys = getSearchSuggestionNameKeys(facility);
      let tier = 2;
      for (const needle of flatNeedles) {
        if (nameKeys.some((key) => key.startsWith(needle))) { tier = 0; break; }
        if (tier > 1 && nameKeys.some((key) => key.includes(needle))) tier = 1;
      }
      matches.push({ facility, tier });
    }
  }
  matches.sort((a, b) => a.tier - b.tier);
  venueSuggestionItems = matches.slice(0, 6).map(({ facility }) => facility);
  venueSuggestionIndex = -1;
  if (!venueSuggestionItems.length) {
    panel.innerHTML = `<div class="search-suggestions-empty"><strong>「${escapeHtml(value.trim().slice(0, 24))}」に一致する施設はありません</strong><span>${prefecture ? `${escapeHtml(prefecture)}の施設から探しています。` : ""}施設名はそのまま入力して募集できます。</span></div>`;
  } else {
    panel.innerHTML = `<div class="search-suggestions-head">${prefecture ? `${escapeHtml(prefecture)}の施設` : "施設"} ${matches.length.toLocaleString("ja-JP")}件</div>` + venueSuggestionItems.map((facility, index) => `<button type="button" class="search-suggestion search-suggestion-facility" role="option" id="venueSuggestion${index}" data-suggestion-index="${index}" aria-selected="false"><span class="search-suggestion-name">${escapeHtml(facility.name)}</span><span class="search-suggestion-meta">${escapeHtml([facility.prefecture, facility.city].filter(Boolean).join(" "))}</span></button>`).join("");
  }
  panel.hidden = false;
  input.setAttribute("aria-expanded", "true");
  fitSuggestionPanel(panel);
}

function chooseVenueSuggestion(facility) {
  const input = document.querySelector("#communityVenueInput");
  if (!facility || !input) return;
  input.value = facility.name.slice(0, 64);
  hideVenueSuggestions();
}

function bindVenueSuggestions() {
  const input = document.querySelector("#communityVenueInput");
  const panel = document.querySelector("#venueSuggestions");
  if (!input || !panel) return;
  let composing = false;
  const schedule = () => {
    window.clearTimeout(venueSuggestionTimer);
    venueSuggestionTimer = window.setTimeout(renderVenueSuggestions, SEARCH_RENDER_DELAY_MS);
  };
  input.addEventListener("input", (event) => { if (!event.isComposing && !composing) schedule(); });
  input.addEventListener("compositionstart", () => { composing = true; });
  input.addEventListener("compositionend", () => { composing = false; schedule(); });
  input.addEventListener("focus", () => { if (input.value.trim()) schedule(); });
  input.addEventListener("keydown", (event) => {
    if (isImeKeyEvent(event) || composing) return;
    if (event.key === "Escape") { hideVenueSuggestions(); return; }
    if (!venueSuggestionItems.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      venueSuggestionIndex = (venueSuggestionIndex + delta + venueSuggestionItems.length) % venueSuggestionItems.length;
      setSuggestionActiveRow(panel, input, "venueSuggestion", venueSuggestionIndex);
    } else if (event.key === "Enter" && venueSuggestionIndex >= 0) {
      event.preventDefault();
      chooseVenueSuggestion(venueSuggestionItems[venueSuggestionIndex]);
    }
  });
  panel.addEventListener("click", (event) => {
    const row = event.target.closest("[data-suggestion-index]");
    if (row) chooseVenueSuggestion(venueSuggestionItems[Number(row.dataset.suggestionIndex)]);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!panel.hidden && !panel.contains(event.target) && event.target !== input) hideVenueSuggestions();
  });
  el.communityPrefecture?.addEventListener("change", () => { if (document.activeElement === input) renderVenueSuggestions(); });
}

// メニューの現在地：開いているビューに対応する項目へ印を付ける
const MENU_HERE_NAMES = {
  Explore: "サウナを探す（ホーム）",
  Facility: "施設詳細",
  Passport: "サ印（押印帳）",
  Stats: "サ活の記録",
  Conquest: "都道府県制覇",
  Map: "ピン地図",
  Gear: "Gear",
  Stay: "サウナ合宿先",
  Contact: "掲載・お問い合わせ",
  About: "運営・データ方針",
  Sameshi: "サ飯",
  Guide: "サウナ入門",
  News: "サウニュ〜",
  NewsArticle: "サウニュ〜の記事",
  Community: "サウナ仲間",
  Add: "施設を追加",
  StampRally: "スタンプラリーの始め方",
  Goshuin: "サウナ御朱印とサ印の違い",
};

function updateMenuHere() {
  const key = activeView === "NewsArticle" ? "News" : activeView;
  document.querySelectorAll("#settingsDialog [data-menu-key]").forEach((item) => {
    const current = item.dataset.menuKey === key;
    item.classList.toggle("is-current", current);
    if (current) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  const nameEl = document.querySelector("#menuHereName");
  if (!nameEl) return;
  let name = MENU_HERE_NAMES[activeView] || MENU_HERE_NAMES.Explore;
  if (activeView === "Explore" && selectedPrefecture && selectedPrefecture !== "全国") name = `${selectedPrefecture}のサウナ`;
  if (activeView === "Facility") {
    const facility = activeFacilityId ? getFacilityById(activeFacilityId) : null;
    if (facility) name = `施設詳細：${facility.name}`;
  }
  nameEl.textContent = name;
}

function renderPrefStrip() {
  const countsByPref = countVisitedByPrefecture();
  const candidatesByPref = countFacilitiesByPrefecture();
  const allVisited = Object.keys(state.visited).length;
  const allCandidates = getFacilities().length;
  const chips = [
    `<button class="pref-chip ${selectedPrefecture === "全国" ? "pref-chip-active" : ""}" type="button" data-prefecture="全国">全国 ${allVisited}/${allCandidates}</button>`,
    ...PREFECTURES.map((pref) => {
      const active = selectedPrefecture === pref.name;
      const visitedCount = countsByPref[pref.name] || 0;
      const candidateCount = candidatesByPref[pref.name] || 0;
      return `<button class="pref-chip ${active ? "pref-chip-active" : ""}" type="button" data-prefecture="${escapeAttr(pref.name)}">${escapeHtml(shortPrefName(pref.name))} ${visitedCount}/${candidateCount}</button>`;
    }),
  ];
  el.prefStrip.innerHTML = chips.join("");
}

function renderSourceRow() {
  const pref = PREFECTURES.find((item) => item.name === selectedPrefecture);
  const ikitaiUrl = pref ? `https://sauna-ikitai.com/${pref.slug}` : "https://sauna-ikitai.com/";
  const saunaTimeUrl = pref ? `https://saunatime.jp/${pref.saunaTimeSlug || pref.slug}/` : "https://saunatime.jp/";
  const links = [
    ["サウナイキタイ", ikitaiUrl],
    ["SaunaTime", saunaTimeUrl],
    ["サウナマップ", "https://sauna-map.com/"],
    ["スーパー銭湯全国検索", "https://www.supersento.com/"],
    ["Instabase", "https://www.instabase.jp/sauna"],
    ["SAUNACHELIN", "https://www.saunachelin.com/"],
    ["Airbnbサウナ宿", VIEW_META.Stay.path, "Stay"],
    ["掲載・お問い合わせ", VIEW_META.Contact.path, "Contact"],
  ];
  el.sourceRow.innerHTML = links.map(([label, url, view]) => (
    view
      ? `<a href="${escapeAttr(url)}" data-open-view="${escapeAttr(view)}">${escapeHtml(label)}</a>`
      : `<a href="${escapeAttr(url)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>`
  )).join("");
}

function renderSpotlight(filteredFacilities = getFilteredFacilities()) {
  const pool = filteredFacilities.filter((facility) => !state.visited[facility.id] && !getFacilityStatus(facility));
  const facility = pool[0];
  if (!facility) {
    el.spotlight.innerHTML = "";
    return;
  }
  const wished = Boolean(state.wishlist[facility.id]);
  const favorite = Boolean(state.favorites[facility.id]);
  el.spotlight.innerHTML = `
    <article class="spotlight-card" data-detail-card="${escapeAttr(facility.id)}">
      <div class="spotlight-copy">
        <span class="spotlight-label">次の一湯</span>
        <div class="spotlight-title-row">
          <h3><a class="facility-title-link" href="${escapeAttr(getFacilityDetailPath(facility))}">${escapeHtml(facility.name)}</a></h3>
          ${renderFavoriteButton(facility, favorite, true)}
        </div>
        <p>${escapeHtml(getFacilityMeta(facility))}</p>
        ${getFacilityAddress(facility) ? `<p class="spotlight-address">${escapeHtml(getFacilityAddress(facility))}</p>` : ""}
      </div>
      ${renderStamp(facility, false)}
      <div class="spotlight-actions">
        <button class="primary-button" type="button" data-action="stamp" data-id="${escapeAttr(facility.id)}">押印</button>
        ${wished || canAddWishlist(facility) ? `<button class="secondary-button ${wished ? "is-active" : ""}" type="button" data-action="wishlist" data-id="${escapeAttr(facility.id)}">${wished ? "行きたい済み" : "行きたい"}</button>` : ""}
        ${renderMapRouteLink(facility)}
        ${renderFacilityShareButtons(facility)}
      </div>
      ${renderFacilityGearNudge(facility)}
    </article>
  `;
}

function renderFacilityGearNudge(facility) {
  const picks = getFacilityGearProducts(facility).slice(0, 2);
  return `
    <div class="spotlight-gear">
      <div class="spotlight-gear-head">
        <span>GEAR CHECK</span>
        <strong>次の一湯に持っていく</strong>
        <button class="mini-button" type="button" data-open-view="Gear">一覧</button>
      </div>
      <div class="spotlight-gear-links">
        ${picks.map(renderCompactGearLink).join("")}
      </div>
    </div>
  `;
}

function renderFacilityCard(facility) {
  const visited = state.visited[facility.id];
  const wished = Boolean(state.wishlist[facility.id]);
  const favorite = Boolean(state.favorites[facility.id]);
  const status = getFacilityStatus(facility);
  const meta = getFacilityAreaLabel(facility) || facility.prefecture;
  const displayTags = getDisplayTags(facility).slice(0, 3);
  const tags = displayTags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("");
  const sourceBadge = renderFacilitySourceBadge(facility);
  const headBadge = visited
    ? `<span class="visited-badge">押印済</span>`
    : status
      ? `<span class="status-badge">${escapeHtml(status.badge)}</span>`
      : "";
  const wishlistButton = wished || canAddWishlist(facility)
    ? `<button class="secondary-button ${wished ? "is-active" : ""}" type="button" data-action="wishlist" data-id="${escapeAttr(facility.id)}" aria-pressed="${wished}">${wished ? "行きたい済み" : "行きたい"}</button>`
    : "";
  const actions = visited
    ? `
      <button class="primary-button complete-button" type="button" disabled>押印済み</button>
      <button class="undo-button" type="button" data-action="unstamp" data-id="${escapeAttr(facility.id)}">取り消す</button>
    `
    : `
      <button class="stamp-outline-button" type="button" data-action="stamp" data-id="${escapeAttr(facility.id)}" ${status ? "disabled" : ""}>${status ? escapeHtml(status.action) : "押印する"}</button>
      ${wishlistButton}
      ${renderMapRouteLink(facility, { compact: true })}
    `;

  return `
    <article class="facility-card" data-detail-card="${escapeAttr(facility.id)}">
      ${renderStamp(facility, Boolean(visited))}
      <div class="card-body">
        <div class="card-head">
          <h3 class="facility-name"${nameRunStyle(facility.name)}><a class="facility-title-link" href="${escapeAttr(getFacilityDetailPath(facility))}">${escapeHtml(facility.name)}</a></h3>
          <div class="card-head-actions">
            ${renderFavoriteButton(facility, favorite, true)}
          </div>
        </div>
        <p class="facility-meta">${escapeHtml(meta)}</p>
        ${renderSaunachelinAwardBadge(facility)}
        ${renderFacilityAddress(facility)}
        ${renderFacilityCardFacts(facility)}
        ${visited ? `<div class="facility-utility-actions">
          <button class="facility-detail-button" type="button" data-action="open-activity" data-id="${escapeAttr(facility.id)}">サ活を書く</button>
          ${renderMapRouteLink(facility, { compact: true })}
        </div>` : ""}
        <div class="card-actions ${visited ? "card-actions-visited" : ""}">${actions}</div>
        <div class="card-evidence">${headBadge}${sourceBadge}${tags}</div>
        <details class="card-more-actions">
          <summary>その他の操作</summary>
          <div class="card-more-body">
            ${visited ? "" : `<button class="facility-detail-button" type="button" data-action="open-activity" data-id="${escapeAttr(facility.id)}">サ活を書く</button>`}
            <button class="facility-detail-button" type="button" data-action="compare-toggle" data-id="${escapeAttr(facility.id)}" aria-pressed="${compareSelection.has(facility.id)}">${compareSelection.has(facility.id) ? "比較から外す" : "比べる（最大3件）"}</button>
            <button class="facility-review-button" type="button" data-action="jump-reviews" data-id="${escapeAttr(facility.id)}">口コミ</button>
            ${renderFacilityShareButtons(facility, { includeReview: false })}
          </div>
        </details>
      </div>
    </article>
  `.trim();
}

function renderFavoriteButton(facility, active, compact = false) {
  return `
    <button class="favorite-button ${active ? "is-active" : ""} ${compact ? "favorite-button-compact" : ""}" type="button" data-action="favorite" data-id="${escapeAttr(facility.id)}" aria-pressed="${active}" aria-label="${active ? "お気に入りから外す" : "お気に入りに追加"}">
      <span aria-hidden="true">${active ? "★" : "☆"}</span>
    </button>
  `;
}

function renderFacilityShareButtons(facility, { includeReview = true } = {}) {
  return `
    <button class="facility-native-share-button" type="button" data-action="share-facility-native" data-id="${escapeAttr(facility.id)}">共有する</button>
    ${includeReview ? `<div class="facility-social-pair">` : ""}
      <button class="facility-share-button" type="button" data-action="share-facility" data-id="${escapeAttr(facility.id)}">Xでおすすめ</button>
      ${includeReview ? `<button class="facility-review-button" type="button" data-action="jump-reviews" data-id="${escapeAttr(facility.id)}">口コミ</button></div>` : ""}
  `;
}

function renderFacilityAddress(facility) {
  const address = getFacilityAddress(facility);
  if (!address) return "";
  return `
    <p class="facility-address">
      <span class="map-route-icon" aria-hidden="true"></span>
      <span>${escapeHtml(address)}</span>
    </p>
  `;
}

function renderMapRouteLink(facility, { compact = false } = {}) {
  const hasLocation = Boolean(getFacilityAddress(facility) || getFacilityCoordinate(facility));
  const label = hasLocation ? "経路" : compact ? "地図" : "地図で探す";
  const accessibleLabel = hasLocation ? `${facility.name}への経路を開く` : `${facility.name}を地図で探す`;
  return `
    <a class="map-route-button" href="${escapeAttr(getFacilityDirectionsUrl(facility))}" target="_blank" rel="noreferrer" aria-label="Google Mapsで${escapeAttr(accessibleLabel)}">
      <span class="map-route-icon" aria-hidden="true"></span>
      <span>${label}</span>
    </a>
  `;
}

// design-extra SE-29：施設詳細の経路・公式サイトの行（情報タブのときだけ表示）
function renderFacilityRouteBlock(facility) {
  const hasLocation = Boolean(getFacilityAddress(facility) || getFacilityCoordinate(facility));
  const officialUrl = String(facility.officialUrl || "").trim();
  return `
    <div class="facility-route-block se-route" ${facilityDetailTab !== "info" ? "hidden" : ""}>
      <a class="r1" href="${escapeAttr(getFacilityDirectionsUrl(facility))}" target="_blank" rel="noreferrer" aria-label="Google Mapsで${escapeAttr(facility.name)}への経路を開く"><span class="ic" aria-hidden="true">経</span><span><b>${hasLocation ? "経路" : "地図で探す"}</b><small>地図アプリで開く</small></span><span class="go" aria-hidden="true">›</span></a>
      ${officialUrl ? `<a class="wide" href="${escapeAttr(officialUrl)}" target="_blank" rel="noreferrer"><span class="ic" aria-hidden="true">公</span><span><b>公式サイト</b><small>営業時間を確認</small></span><span class="go" aria-hidden="true">›</span></a>` : ""}
    </div>`;
}

// design-extra SE-26：情報タブ内の地図（情報表の直後）
function renderFacilityMapSection(facility) {
  const address = getFacilityAddress(facility);
  const query = [facility.name, address || getFacilityAreaLabel(facility)].filter(Boolean).join(" ");
  if (!query) return "";
  return `
    <section class="facility-map" aria-label="地図">
      <h3 class="facility-h3">地図<span class="facility-h3-label" aria-hidden="true">MAP</span><a class="facility-h3-more" href="${escapeAttr(getFacilityDirectionsUrl(facility))}" target="_blank" rel="noreferrer">経路 ›</a></h3>
      <div class="facility-map-box"><iframe title="${escapeAttr(facility.name)}の地図" src="https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=15&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></div>
    </section>`;
}

function renderFacilityDetail() {
  if (!el.facilityDetail) return;
  const facility = getFacilityById(activeFacilityId);
  if (!facility) {
    updateDocumentMetaForView("Facility");
    syncFacilityStructuredData(null);
    el.facilityDetail.innerHTML = '<div class="empty-state"><h2>施設が見つかりません</h2><button class="secondary-button" data-open-view="Explore">検索へ戻る</button></div>';
    return;
  }
  updateDocumentMetaForView("Facility", facility);
  syncFacilityStructuredData(facility);
  if (!facilityViewTrackedKeys.has(facility.id)) {
    facilityViewTrackedKeys.add(facility.id);
    track("facility_view", { facility_id: facility.id, prefecture: facility.prefecture || "" });
  }
  recordRecentView(facility.id);
  const id = escapeAttr(facility.id);
  const visited = Boolean(state.visited[facility.id]);
  const status = getFacilityStatus(facility);
  const wished = Boolean(state.wishlist[facility.id]);
  const favorite = Boolean(state.favorites[facility.id]);
  const evidence = getFacilityEvidence(facility);
  const facts = evidence?.facts || [];
  const missingFields = getMissingEvidenceFields(facility);
  const address = getFacilityAddress(facility);
  const legacyFeatures = uniqueStrings([...(facility.features || []), ...(facility.tags || [])])
    .filter(value => normalizeFeature(value));
  const photo = getFacilityPhoto(facility);
  const noteCount = (state.visitLogs[facility.id] || []).length + (state.facilityMemos[facility.id] ? 1 : 0);
  const reviewCount = getFacilityReviews(facility.id).length;
  el.facilityDetail.innerHTML = `
    <article class="facility-detail facility-workspace">
      <nav class="facility-crumbs" aria-label="パンくず">
        <button type="button" data-open-view="Explore">サ印帳</button><span aria-hidden="true">›</span>${facility.prefecture ? `<a href="${escapeAttr(getPrefecturePath(facility.prefecture))}" data-pref-link="${escapeAttr(facility.prefecture)}">${escapeHtml(facility.prefecture)}のサウナ</a><span aria-hidden="true">›</span>` : ""}<span aria-current="page">${escapeHtml(facility.name)}</span>
      </nav>
      <header class="facility-dh">
        <p class="facility-dh-eyebrow">SAUNA DETAIL</p>
        <h1${nameRunStyle(facility.name)}>${escapeHtml(facility.name)}</h1>
        <p class="facility-dh-loc">${escapeHtml(getFacilityAreaLabel(facility))}</p>
        ${evidence && facts.length && /^\d{4}-\d{2}-\d{2}/.test(getEvidenceDate(evidence)) ? `<p class="facility-checked-seal">最終確認 ${escapeHtml(getEvidenceDate(evidence))}</p>` : ""}
        <div class="facility-dh-seal">${visited ? renderStamp(facility, true) : `<div class="facility-dh-seal-empty"><span>まだ押していない</span></div>`}</div>
      </header>
      <div class="facility-primary-actions facility-acts" ${facilityDetailTab !== "info" ? "hidden" : ""}>
        <button class="facility-act-stamp" type="button" data-action="stamp" data-id="${id}" ${visited || status ? "disabled" : ""}>${visited ? "押印済み" : status ? escapeHtml(status.action) : "押印する"}</button>
        ${wished || canAddWishlist(facility) ? `<button class="facility-act-sub" type="button" data-action="wishlist" data-id="${id}" aria-pressed="${wished}">${wished ? "行きたい済み" : "行きたい"}</button>` : ""}
        <button class="facility-act-sub ${favorite ? "is-active" : ""}" type="button" data-action="favorite" data-id="${id}" aria-pressed="${favorite}"><span aria-hidden="true">${favorite ? "★" : "☆"}</span>お気に入り</button>
      </div>
      ${renderFacilityRouteBlock(facility)}
      ${!visited && !status ? `<p class="facility-stamp-note">訪れたことがある施設は「押印する」で、この端末に記録できます。記録は都道府県別のサ印帳で確認できます。</p>` : ""}
      <nav class="facility-tabs se-dtabs" aria-label="施設詳細の表示">
        ${[["info","施設の情報",null],["note","サ活ノート",noteCount],["reviews","口コミ",reviewCount]].map(([tab,label,count]) => `<button type="button" data-action="detail-tab" data-tab="${tab}" data-id="${id}" aria-controls="facility-pane-${tab}" aria-current="${facilityDetailTab === tab ? "page" : "false"}">${label}${count !== null ? `<span class="facility-tab-num num">${count}</span>` : ""}</button>`).join("")}
      </nav>
      <section id="facility-pane-info" class="facility-pane" aria-label="施設情報" ${facilityDetailTab !== "info" ? "hidden" : ""}>
        ${status ? `<p class="facility-notice">${escapeHtml(status.badge)} — 訪問前に公式で営業状況を確認してください。</p>` : ""}
        ${status ? "" : `<div class="now-slot" id="nowSlot-${id}">${renderNowBox(facility)}</div>`}
        ${isFitnessFacility(facility) ? '<p class="facility-notice">ジム・フィットネス併設施設。通常のサウナ検索・近隣候補には表示していません。利用条件は運営元へご確認ください。</p>' : ""}
        <dl class="facility-facts">
          ${facts.map(row => `<div><dt>${escapeHtml(row.label)}</dt><dd><span>${escapeHtml(row.value)} <a href="${escapeAttr(row.sourceUrl)}" target="_blank" rel="noreferrer" aria-label="${escapeAttr(row.label)}の公式出典">出典</a></span>${row.checkedAt ? `<span class="fact-badge">照合済 ${escapeHtml(formatMonthDay(row.checkedAt))}</span>` : ""}</dd></div>`).join("")}
          ${renderSaunachelinAwardRow(facility)}
          <div><dt>住所</dt><dd><span>${escapeHtml(address || `${getFacilityAreaLabel(facility)}（番地未確認）`)}</span>${address ? (facility.addressCheckedAt && facility.addressCheckedAt !== "未確認" ? `<span class="fact-badge">照合済 ${escapeHtml(formatMonthDay(facility.addressCheckedAt))}</span>` : "") : `<span class="fact-badge is-unverified">未確認</span>`}</dd></div>
          ${missingFields.length > 1
            // 2026-11-18 監査 SP-M3/PC-M5：未確認の項目を1行ずつ並べると「公式照合で未確認［未確認］」の繰り返しになるため、項目名をまとめて1行で示す
            ? `<div class="facts-missing-row"><dt>未確認の項目</dt><dd><span class="fact-missing-note">${missingFields.map(escapeHtml).join("・")}（公式照合で未確認）</span><span class="fact-badge is-unverified">未確認</span></dd></div>`
            : missingFields.map(field => `<div><dt>${escapeHtml(field)}</dt><dd><span class="fact-missing-note">公式照合で未確認</span><span class="fact-badge is-unverified">未確認</span></dd></div>`).join("")}
          ${!evidence && facility.access ? `<div><dt>掲載アクセス</dt><dd>${escapeHtml(facility.access)}</dd></div>` : ""}
        </dl>
        <div data-insight="${id}">${facilityInsight.get(facility.id) || ""}</div>
        ${renderFacilityMapSection(facility)}
        <p class="facility-provenance">${evidence ? `${evidence.method === "official-labeled-fields" ? "公式ページで項目を確認した日" : "掲載した公式情報を照合した日"}: ${escapeHtml(getEvidenceDate(evidence))}。${facts.some(row => row.label === "施設営業時間") ? "施設営業時間と浴場・サウナの利用時間は異なる場合があります。" : ""}${facts.some(row => /℃|[0-9０-９]度/.test(row.value)) ? "温度は掲載値であり実測ではありません。" : ""}臨時変更は公式へ。` : "料金・設備は参照元でご確認ください。確認できた項目から順次掲載します。"}</p>
        <p class="facility-warn"><span class="facility-warn-text">営業時間・料金・休館日は、訪問前に公式ページで再確認してください。各項目の右の札は「公式照合の状態と確認日」です。</span><button type="button" data-action="report-facility" data-id="${id}">情報修正を知らせる</button></p>
        ${missingFields.length || facility.sourceCheckedAt ? `<details class="facility-disclosure"><summary>掲載範囲について</summary><p>未掲載の項目は「設備なし」を意味しません。${facility.sourceCheckedAt ? `参照ページの取得確認日: ${escapeHtml(facility.sourceCheckedAt)}（営業・設備の確認日ではありません）。` : ""}</p></details>` : ""}
        <div class="facility-inline-actions">${renderFacilitySourceBadge(facility)}${renderFacilityPhotoLink(facility)}</div>
        ${renderFacilityNearbySection(facility)}
        ${renderFacilitySameshiSection(facility)}
        ${!evidence && (legacyFeatures.length || facility.note) ? `<details class="facility-disclosure"><summary>旧掲載の紹介・設備（未再照合）</summary>${facility.note ? `<p>${escapeHtml(facility.note)}</p>` : ""}<p>${escapeHtml(legacyFeatures.join(" / "))}</p><p>公式の裏付けを再確認できていないため、確定情報や設備検索には使用していません。</p></details>` : ""}
        <details class="facility-disclosure"><summary>サ印コレクションを見る</summary><img class="collection-preview" src="${escapeAttr(photo.url)}" alt="${escapeAttr(facility.name)}のサ印コレクション" loading="lazy" decoding="async" /></details>
      </section>
      <section id="facility-pane-note" class="facility-pane" aria-label="サ活ノート" ${facilityDetailTab !== "note" ? "hidden" : ""}>${facility.status === "planned" ? `<p class="facility-notice">この施設は開業予定です。先行体験などで訪問した記録を書けます。一般営業の開始前です。</p>` : ""}${renderActivityNotebook(facility)}</section>
      <section id="facility-pane-reviews" class="facility-pane review-panel" data-review-facility="${id}" aria-label="口コミ" ${facilityDetailTab !== "reviews" ? "hidden" : ""}>
        <div class="panel-head"><h3>口コミ</h3><span>${getFacilityReviews(facility.id).length}件</span></div>
        <button class="secondary-button" type="button" data-action="open-activity" data-id="${id}">サ活ノートから投稿</button>
        <div class="review-list" id="reviewList-${id}">${renderReviewList(facility)}</div>
      </section>
      <div class="lodging-search-card"><strong>周辺の宿</strong><div>${renderLodgingLinks(facility)}</div></div>
      <details class="facility-disclosure facility-more"><summary>保存・共有・周辺情報</summary>
        <div class="facility-secondary-actions">
          <button type="button" data-action="share-facility-native" data-id="${id}">共有する</button>
          <button type="button" data-action="share-facility" data-id="${id}">Xでおすすめ</button>
          <a href="${escapeAttr(getNearbySameshiUrl(facility))}" target="_blank" rel="noreferrer" aria-label="${escapeAttr(facility.name)}周辺の飲食店をGoogle Mapsで探す">周辺サ飯</a>
          <button type="button" data-open-view="Gear">持ち物・Gear</button>
        </div>
        <p class="facility-provenance">周辺サ飯は${address ? "掲載住所" : "施設名・エリア（住所未確認）"}を基準にGoogle Mapsで飲食店を検索します。距離・営業時間は検索先で確認してください。</p>
        ${!visited ? renderCheckinPanel(facility) : `<button class="tiny-undo-button" type="button" data-action="unstamp" data-id="${id}">押印を取り消す</button>`}
      </details>
      ${getAreaPage(facility) ? `<a class="facility-back-pref" href="${escapeAttr(getAreaPage(facility).path)}">${escapeHtml(getAreaPage(facility).city)}のサウナを料金で見比べる →</a>` : ""}
      ${facility.prefecture ? `<a class="facility-back-pref" href="${escapeAttr(getPrefecturePath(facility.prefecture))}" data-pref-link="${escapeAttr(facility.prefecture)}">← ${escapeHtml(facility.prefecture)}のサウナ一覧へ</a>` : ""}
    </article>`;
  loadFacilityReviews(facility.id);
  if (!status) loadNowReports(facility);
  fillPageKeep("facilityKeep", `/facility/${encodeURIComponent(facility.id)}/`);
  if (!facilityInsight.has(facility.id)) fillFacilityInsight(facility.id);
}

function showFacilityDetailTab(facility, tab, { focus = false } = {}) {
  if (!["info", "note", "reviews"].includes(tab)) return;
  if (activeView !== "Facility" || activeFacilityId !== facility.id) openFacilityDetail(facility);
  facilityDetailTab = tab;
  el.facilityDetail.querySelector(".facility-primary-actions").hidden = tab !== "info";
  const routeBlock = el.facilityDetail.querySelector(".facility-route-block");
  if (routeBlock) routeBlock.hidden = tab !== "info";
  el.facilityDetail.querySelectorAll(".facility-pane").forEach(pane => { pane.hidden = pane.id !== `facility-pane-${tab}`; });
  el.facilityDetail.querySelectorAll('[data-action="detail-tab"]').forEach(button => button.setAttribute("aria-current", button.dataset.tab === tab ? "page" : "false"));
  el.main.scrollTo({ top: 0, behavior: "instant" });
  if (focus) el.facilityDetail.querySelector(`[data-tab="${tab}"]`)?.focus({ preventScroll: true });
}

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
function getFacilityCityKey(facility) {
  const head = String(facility?.city || "").split(/\s/)[0];
  if (!head) return "";
  const ward = head.match(/^(.+?区)/);
  if (ward) return ward[1];
  return municipalityOf(head) || head;
}

function renderFacilityNearbySection(facility) {
  const cityKey = getFacilityCityKey(facility);
  if (!cityKey) return "";
  const peers = getFacilities()
    .filter((peer) => peer.id !== facility.id && peer.prefecture === facility.prefecture && getFacilityCityKey(peer) === cityKey)
    .slice(0, 5);
  if (!peers.length) return "";
  return `<section class="facility-nearby" aria-label="同じ市区町村のほかのサウナ">
    <h3 class="facility-h3"><span class="facility-h3-title">${escapeHtml(cityKey)}のほかのサウナ</span><span class="facility-h3-label" aria-hidden="true">NEARBY</span></h3>
    <div class="facility-near-list">${peers.map((peer) => {
      const peerVisited = Boolean(state.visited[peer.id]);
      const peerWished = Boolean(state.wishlist[peer.id]);
      const mark = peerVisited ? "済" : peerWished ? "行" : "印";
      const markClass = peerVisited ? "is-done" : peerWished ? "is-wish" : "";
      const sub = peerVisited ? "押印済み" : peerWished ? "行きたい" : (peer.city || peer.prefecture || "");
      return `<a class="facility-near-row" href="${escapeAttr(getFacilityDetailPath(peer))}" data-detail-card="${escapeAttr(peer.id)}"><span class="facility-near-mark ${markClass}" aria-hidden="true">${mark}</span><span class="facility-near-main"><strong${nameRunStyle(peer.name)}>${escapeHtml(peer.name)}</strong><small>${escapeHtml(sub)}</small></span><span class="facility-near-arrow" aria-hidden="true">→</span></a>`;
    }).join("")}</div>
  </section>`;
}

function renderFacilitySameshiSection(facility) {
  const cityKey = getFacilityCityKey(facility);
  if (!cityKey || !SAMESHI_SPOTS.length) return "";
  const matched = SAMESHI_SPOTS
    .filter((spot) => spot.prefecture === facility.prefecture && spot.area && (cityKey === spot.area || cityKey.startsWith(spot.area) || spot.area.startsWith(cityKey)))
    .slice(0, 6);
  if (!matched.length) return "";
  const prefSpotCount = SAMESHI_SPOTS.filter((spot) => spot.prefecture === facility.prefecture).length;
  return `<section class="facility-sameshi" aria-label="サ飯候補">
    <h3 class="facility-h3"><span class="facility-h3-title">サ飯候補</span><span class="facility-h3-label" aria-hidden="true">SA-MESHI · ${escapeHtml(facility.prefecture)} ${prefSpotCount}件</span><button type="button" class="facility-h3-link" data-open-view="Sameshi">一覧 →</button></h3>
    <div class="facility-shelf">${matched.map((spot) => `<a class="facility-shelf-item" href="${escapeAttr(spot.url)}" target="_blank" rel="noreferrer"><strong${nameRunStyle(spot.spot)}>${escapeHtml(spot.spot)}</strong><small>運営確認済み</small></a>`).join("")}</div>
  </section>`;
}

// 施設名・店名の「折り返せない最長の塊」の字数を CSS 変数で渡す（styles.css がその塊を1行に収める大きさまで文字を下げる）。
// 2026-11-17 レイアウト監査：「グリーンスポーツホテル」「サウナリゾートオリエンタル神戸」等が枠を押し広げる・語の途中で折れるのを防ぐ
// --name-len は1行に収めたい長さ（空白の無い16字までの名前は全体、それ以外は末尾の漢字2字の地名を切り離さずに数えた最長の塊）。
// 下限の大きさまでで1行に入るならそちらを優先し、入らないときだけ文節・地名の前で折る（styles.css の (3)）
function nameRunStyle(name) {
  if (typeof longestPhraseRun !== "function") return "";
  const run = longestPhraseRun(name);
  // 空白の無い16字までの名前は名前全体の長さ（下限の大きさまでで1行に入るなら1行にする）
  const whole = longestPhraseRun(name, { whole: true });
  const len = /\s/.test(String(name)) || whole > 16 ? longestPhraseRun(name, { joinTail: true }) : whole;
  return run > 0 ? ` style="--name-run:${run};--name-len:${len}"` : "";
}

function formatMonthDay(dateText) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateText || ""));
  return match ? `${Number(match[2])}/${Number(match[3])}` : "";
}

function getEvidenceDate(evidence) {
  return [...new Set((evidence?.facts || []).map(row => row.checkedAt).filter(Boolean))].sort().at(-1) || "取得日不明";
}

function renderFacilityCardFacts(facility) {
  const evidence = getFacilityEvidence(facility);
  const rows = evidence?.facts.filter(row => ["営業状況", "料金", "営業時間", "施設営業時間", "設備", "設備・温度", "サウナ設備", "サウナルーム", "サウナストーブ", "サウナ収容人数", "水風呂", "水風呂収容人数", "利用条件", "休館日"].includes(row.label)).slice(0, 4) || [];
  return `<dl class="card-facts">${rows.map(row => `<div><dt>${escapeHtml(row.label)}</dt><dd>${escapeHtml(row.value)}</dd></div>`).join("")}</dl>${evidence ? `<p class="card-verification">公式${evidence.method === "official-labeled-fields" ? "掲載値の確認日" : "照合日"} ${escapeHtml(getEvidenceDate(evidence))} · 利用条件・出典は詳細へ</p>` : ""}`;
}
function renderCheckinPanel(facility) {
  const coordinate = getFacilityCoordinate(facility);
  const active = state.activeCheckin?.facilityId === facility.id ? state.activeCheckin : null;
  const visited = Boolean(state.visited[facility.id]);
  if (getFacilityStatus(facility)) return `<p class="facility-provenance">${escapeHtml(getFacilityStatus(facility).badge)}のため滞在チェックインは利用できません。</p>`;
  if (visited) {
    return `
      <section class="detail-panel checkin-panel checkin-complete" aria-label="滞在チェックイン">
        <div><p class="eyebrow">CHECK IN</p><h3>この施設は押印済みです</h3><p>訪問記録としてサ印帳に保存されています。</p></div>
      </section>
    `;
  }
  if (!coordinate) {
    return `
      <section class="detail-panel checkin-panel checkin-unavailable" aria-label="滞在チェックイン">
        <div><p class="eyebrow">CHECK IN</p><h3>滞在チェックインは準備中</h3><p>座標確認済みの施設だけで利用できます。位置情報は端末内の距離判定にのみ使います。</p></div>
      </section>
    `;
  }
  if (active) {
    const elapsed = Math.max(0, Date.now() - Date.parse(active.startedAt));
    const percent = Math.min(100, Math.round((elapsed / CHECKIN_REQUIRED_MS) * 100));
    const remainingMinutes = Math.max(0, Math.ceil((CHECKIN_REQUIRED_MS - elapsed) / 60000));
    return `
      <section class="detail-panel checkin-panel is-active" aria-label="滞在チェックイン">
        <div>
          <p class="eyebrow">CHECK IN</p>
          <h3>滞在を確認中</h3>
          <p>施設付近で60分経過後、位置をもう一度確認して自動押印します。位置情報は送信しません。</p>
        </div>
        <div class="checkin-meter" aria-label="滞在確認 ${percent}%">
          <div><span class="checkin-progress-fill" style="width:${percent}%"></span></div>
          <strong class="checkin-remaining">あと${remainingMinutes}分</strong>
        </div>
        <button class="undo-button" type="button" data-action="cancel-checkin" data-id="${escapeAttr(facility.id)}">チェックインを中止</button>
      </section>
    `;
  }
  return `
    <section class="detail-panel checkin-panel" aria-label="滞在チェックイン">
      <div>
        <p class="eyebrow">CHECK IN</p>
        <h3>滞在60分で自動押印</h3>
        <p>ボタンを押した時だけ位置情報を確認します。300m以内で開始し、60分後の再確認に成功すると押印します。</p>
      </div>
      <button class="checkin-button" type="button" data-action="start-checkin" data-id="${escapeAttr(facility.id)}">滞在チェックインを開始</button>
    </section>
  `;
}

async function startFacilityCheckin(facility) {
  if (state.visited[facility.id] || getFacilityStatus(facility) || !getFacilityCoordinate(facility)) return;
  if (state.activeCheckin && state.activeCheckin.facilityId !== facility.id) {
    showToast("別の施設でチェックイン中です。先に中止してください");
    return;
  }
  try {
    const position = await getCurrentPosition({ highAccuracy: true, maximumAge: 0 });
    const distanceMeters = getDistanceFromFacilityMeters(position, facility);
    const allowance = CHECKIN_RADIUS_METERS + Math.min(100, Math.max(0, Number(position.coords.accuracy) || 0));
    if (distanceMeters > allowance) {
      showToast(`施設から約${Math.round(distanceMeters)}m離れています。300m以内で開始してください`);
      return;
    }
    state.activeCheckin = {
      facilityId: facility.id,
      startedAt: new Date().toISOString(),
      lastVerifiedAt: new Date().toISOString(),
      distanceMeters: Math.round(distanceMeters),
    };
    saveState();
    startCheckinTimer();
    renderAll();
    track("checkin_start", { facility_id: facility.id, prefecture: facility.prefecture || "" });
    showToast("滞在チェックインを開始しました");
  } catch (error) {
    showToast(getGeolocationErrorMessage(error));
  }
}

function cancelFacilityCheckin(facility) {
  if (state.activeCheckin?.facilityId !== facility.id) return;
  state.activeCheckin = null;
  saveState();
  stopCheckinTimer();
  renderAll();
  showToast("滞在チェックインを中止しました");
}

function resumeActiveCheckin() {
  const checkin = state.activeCheckin;
  if (!checkin) return;
  const facility = getFacilityById(checkin.facilityId);
  if (!facility || state.visited[checkin.facilityId]) {
    state.activeCheckin = null;
    saveState();
    return;
  }
  startCheckinTimer();
}

function startCheckinTimer() {
  stopCheckinTimer();
  checkinTimer = window.setInterval(updateCheckinProgress, 15000);
  updateCheckinProgress();
}

function stopCheckinTimer() {
  if (!checkinTimer) return;
  window.clearInterval(checkinTimer);
  checkinTimer = 0;
}

function updateCheckinProgress() {
  const checkin = state.activeCheckin;
  if (!checkin) {
    stopCheckinTimer();
    return;
  }
  const elapsed = Math.max(0, Date.now() - Date.parse(checkin.startedAt));
  const percent = Math.min(100, Math.round((elapsed / CHECKIN_REQUIRED_MS) * 100));
  const remainingMinutes = Math.max(0, Math.ceil((CHECKIN_REQUIRED_MS - elapsed) / 60000));
  document.querySelector(".checkin-progress-fill")?.style.setProperty("width", `${percent}%`);
  const remaining = document.querySelector(".checkin-remaining");
  if (remaining) remaining.textContent = remainingMinutes ? `あと${remainingMinutes}分` : "位置を再確認中";
  if (elapsed >= CHECKIN_REQUIRED_MS) completeFacilityCheckin();
}

async function completeFacilityCheckin() {
  const checkin = state.activeCheckin;
  if (!checkin || checkin.completing) return;
  checkin.completing = true;
  const facility = getFacilityById(checkin.facilityId);
  if (!facility || getFacilityStatus(facility)) {
    state.activeCheckin = null;
    saveState();
    stopCheckinTimer();
    renderAll();
    return;
  }
  try {
    const position = await getCurrentPosition({ highAccuracy: true, maximumAge: 0 });
    const distanceMeters = getDistanceFromFacilityMeters(position, facility);
    const allowance = CHECKIN_RADIUS_METERS + Math.min(100, Math.max(0, Number(position.coords.accuracy) || 0));
    if (distanceMeters > allowance) {
      state.activeCheckin = null;
      saveState();
      stopCheckinTimer();
      renderAll();
      showToast("施設付近を確認できなかったため自動押印しませんでした");
      return;
    }
    state.activeCheckin = null;
    saveState();
    stopCheckinTimer();
    stampFacility(facility);
    track("checkin_complete", { facility_id: facility.id, prefecture: facility.prefecture || "" });
  } catch (error) {
    checkin.completing = false;
    showToast(`${getGeolocationErrorMessage(error)}。チェックインは継続します`);
  }
}

function getDistanceFromFacilityMeters(position, facility) {
  return haversineDistanceKm(
    position.coords.latitude,
    position.coords.longitude,
    Number(facility.lat),
    Number(facility.lng),
  ) * 1000;
}

function getFacilityById(id) {
  return getFacilities({ includeFitness: true }).find((facility) => facility.id === id || (facility.legacyIds || []).includes(id));
}

// 市区ごとの一覧ページがある地域（{県名: [市区名]}）。ビルド時に scripts/build-seo.mjs が埋める
const AREA_PAGE_CITIES = {};
function getAreaPage(facility) {
  const city = getPrefListCityKey(facility).replace(/^(.+?市).+区$/, "$1").replace(/^.+?郡(?=.+[町村]$)/, "");
  const slug = PREFECTURES.find((item) => item.name === facility.prefecture)?.slug;
  return slug && (AREA_PAGE_CITIES[facility.prefecture] || []).includes(city) ? { city, path: `/area/${slug}/${encodeURIComponent(city)}/` } : null;
}

function getPrefecturePath(name) {
  const slug = PREFECTURES.find((item) => item.name === name)?.slug;
  return slug ? `/pref/${slug}/` : "/pref/";
}

function getFacilityDetailPath(facility) {
  return `/facility/${encodeURIComponent(facility.id)}/`;
}

function getFacilityDetailUrl(facility) {
  return new URL(getFacilityDetailPath(facility), APP_URL).href;
}

function getFacilityPhoto(facility) {
  const image = getDisplayImageUrl(facility);
  if (image) {
    return {
      url: image,
      label: "施設写真",
      isFallback: false,
    };
  }
  return {
    url: buildFacilityPlaceholderSvg(facility),
    label: "",
    isFallback: true,
  };
}

function getDisplayImageUrl(value) {
  const raw = typeof value === "object" && value ? String(value.image || "").trim() : String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw, location.origin);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (!ALLOWED_IMAGE_HOSTS.has(url.hostname)) return "";
    return url.href;
  } catch {
    return "";
  }
}

function buildFacilityPlaceholderSvg(facility = {}) {
  const style = STAMP_STYLES[facility.trait] || STAMP_STYLES.custom;
  const name = String(facility.name || "サ印帳").trim();
  const displayName = [...name].length > 18 ? `${[...name].slice(0, 17).join("")}…` : name;
  const nameSize = [...displayName].length > 14 ? 34 : [...displayName].length > 10 ? 40 : 48;
  const meta = [facility.prefecture, facility.city].filter(Boolean).join(" / ") || "SAUNA STAMP";
  const displayMeta = [...meta].length > 24 ? `${[...meta].slice(0, 23).join("")}…` : meta;
  const serial = [...name].reduce((total, char) => (total * 31 + char.codePointAt(0)) % 10000, 173).toString().padStart(4, "0");
  const paper = "#FFF9ED";
  const ink = "#162321";
  const softInk = "#52615D";
  const line = "#DDD3C1";
  const seal = style.color || "#D6422B";
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
      <defs>
        <pattern id="grain" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="2" cy="3" r="1" fill="#B9AD98" opacity=".22"/><circle cx="13" cy="12" r="1" fill="#B9AD98" opacity=".16"/></pattern>
        <linearGradient id="wash" x1="0" x2="1"><stop stop-color="#FFF9ED"/><stop offset="1" stop-color="#F2E8D6"/></linearGradient>
      </defs>
      <rect width="960" height="540" rx="38" fill="url(#wash)"/>
      <rect width="960" height="540" rx="38" fill="url(#grain)"/>
      <path d="M78 72h804v396H78z" fill="none" stroke="${line}" stroke-width="3"/>
      <path d="M392 72v396" stroke="${line}" stroke-width="3"/>
      <circle cx="235" cy="270" r="132" fill="#FFFDF7" stroke="${seal}" stroke-width="18"/>
      <circle cx="235" cy="270" r="101" fill="none" stroke="${seal}" stroke-width="5" stroke-dasharray="15 13" opacity=".72"/>
      <path d="M160 312c31-28 58-28 88 0 31-28 58-28 88 0" fill="none" stroke="#0B7771" stroke-width="15" stroke-linecap="round"/>
      <path d="M180 254c-18-24-14-47 7-69M235 254c-18-24-14-51 8-76M290 254c-18-24-14-47 7-69" fill="none" stroke="${seal}" stroke-width="15" stroke-linecap="round"/>
      <path d="M169 347c34 18 98 18 132 0" fill="none" stroke="${seal}" stroke-width="12" stroke-linecap="round"/>
      <rect x="112" y="95" width="98" height="36" rx="18" fill="${ink}"/>
      <text x="161" y="120" text-anchor="middle" font-family="system-ui, sans-serif" font-size="17" font-weight="800" fill="${paper}" letter-spacing="2">NO.${serial}</text>
      <text x="447" y="152" font-family="system-ui, sans-serif" font-size="18" font-weight="800" fill="${seal}" letter-spacing="4">NEXT SAUNA</text>
      <text x="447" y="254" font-family="system-ui, sans-serif" font-size="${nameSize}" font-weight="760" fill="${ink}">${escapeSvgText(displayName)}</text>
      <text x="449" y="307" font-family="system-ui, sans-serif" font-size="23" font-weight="650" fill="${softInk}">${escapeSvgText(displayMeta)}</text>
      <rect x="447" y="352" width="116" height="48" rx="24" fill="${seal}"/>
      <text x="505" y="385" text-anchor="middle" font-family="system-ui, sans-serif" font-size="22" font-weight="800" fill="#FFF9ED">${escapeSvgText(style.kanji)}の一湯</text>
      <text x="447" y="444" font-family="system-ui, sans-serif" font-size="17" font-weight="700" fill="${softInk}" letter-spacing="3">SAINCHO COLLECTION</text>
    </svg>
  `;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function escapeSvgText(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function getFacilityDetailLines(facility) {
  const features = getDisplayTags(facility);
  const address = getFacilityAddress(facility);
  const source = getFacilitySourceLabel(facility);
  const area = getFacilityAreaLabel(facility) || "全国候補";
  return [
    { label: "エリア", value: area },
    { label: "住所", value: address || (facility.city ? `${facility.city}周辺` : "参照元で確認") },
    { label: "特徴", value: features.slice(0, 3).join(" / ") || source || "サ印対象" },
  ];
}

const BACKUP_HINT_KEY = "saincho-backup-hint-dismissed-v1";
const BACKUP_EXPORT_KEY = "saincho-backup-last-export-v1";
const BACKUP_HINT_REMIND_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
const BACKUP_HINT_NEW_STAMPS = 20;

function shouldShowBackupHint(visitedCount, dismissed) {
  return visitedCount >= 1 && !dismissed;
}

function getBackupExportRecord() {
  try {
    const parsed = JSON.parse(localStorage.getItem(BACKUP_EXPORT_KEY) || "null");
    return parsed && typeof parsed.stamps === "number" ? parsed : null;
  } catch {
    return null;
  }
}

function getBackupHintDismissedAt() {
  try {
    const value = Number(localStorage.getItem(BACKUP_HINT_KEY));
    return Number.isFinite(value) && value > 1 ? value : 0;
  } catch {
    return 0;
  }
}

function isBackupHintDismissed(visitedCount = Object.keys(state.visited || {}).length) {
  const exported = getBackupExportRecord();
  if (exported && visitedCount - exported.stamps < BACKUP_HINT_NEW_STAMPS) return true;
  const dismissedAt = getBackupHintDismissedAt();
  return dismissedAt > 0 && Date.now() - dismissedAt < BACKUP_HINT_REMIND_AFTER_MS;
}

function updateBackupHint() {
  if (!el.backupHint) return;
  const visitedCount = Object.keys(state.visited || {}).length;
  el.backupHint.hidden = !shouldShowBackupHint(visitedCount, isBackupHintDismissed(visitedCount));
}

function dismissBackupHint() {
  try {
    localStorage.setItem(BACKUP_HINT_KEY, String(Date.now()));
  } catch {
    // 保存できない環境では今回の表示だけ閉じる
  }
  if (el.backupHint) el.backupHint.hidden = true;
}

// ===== 第7段階：初回ウォークスルー／はじめのチェックリスト／セレブレーション =====
const ONBOARDING_SLIDES = [
  {
    step: "WELCOME",
    title: "ようこそ、サ印帳へ",
    body: "行ったサウナに「サ印」を押して集めていく、無料・登録不要の記録帳です。記録はこの端末の中だけに保存され、外部に送信されることはありません。",
  },
  {
    step: "SEARCH",
    title: "サウナを探す",
    body: "ホームの検索や都道府県・特徴の絞り込みで、全国のサウナ候補から探せます。気になる施設は「行きたい」「お気に入り」に入れておけます。",
  },
  {
    step: "STAMP",
    title: "押印して、記録する",
    body: "訪れた施設のページで「押印する」を押すと、サ印が貯まります。サ活ログではセット数・時間・体感も残せます。",
  },
  {
    step: "CONQUEST",
    title: "都道府県制覇を楽しむ",
    body: "押したサ印は都道府県ごとにタイルマップへ塗られていきます。1つの県の対象施設をすべて巡ると、その県のマスター認定です。",
  },
];

function hasUserRecords() {
  return Object.keys(state.visited).length > 0
    || Object.keys(state.visitLogs).length > 0
    || Object.keys(state.wishlist).length > 0
    || Object.keys(state.favorites).length > 0
    || Object.keys(state.facilityMemos).length > 0
    || Object.keys(state.facilityReviews).length > 0
    || state.customFacilities.length > 0;
}

function markOnboardingSeen() {
  if (settings.onboardingSeen) return;
  settings.onboardingSeen = true;
  saveSettings();
}

// 初回だけ自動表示する。記録が既にある利用者は「初回ではない」ので出さず、表示済みに寄せて以後も出ないようにする。
function maybeShowOnboarding() {
  if (settings.onboardingSeen) return;
  if (isArticleRoute()) return;
  // 検索から施設・都道府県ページへ直接来た人の本文を隠さない（初回案内はトップページだけで出す。2026-12-28）
  if (location.pathname !== "/") return;
  if (hasUserRecords()) {
    markOnboardingSeen();
    return;
  }
  openOnboarding();
}

function openOnboarding() {
  if (!el.onboardingDialog) return;
  onboardingIndex = 0;
  renderOnboardingSlide();
  if (typeof el.onboardingDialog.showModal === "function") {
    if (!el.onboardingDialog.open) el.onboardingDialog.showModal();
  } else {
    el.onboardingDialog.setAttribute("open", "");
  }
}

function markHandoverNoticeSeen() {
  if (settings.handoverNoticeSeen) return;
  settings.handoverNoticeSeen = true;
  saveSettings();
}

// 記録の引き継ぎ（自動バックアップと復元）を知らせるポップアップ。ドメイン・
// 端末が変わっても記録がそのまま引き継げることを、利用者が迷わないうちに
// 一度だけはっきり伝える（2026-12-22 オーナー指示）。旧ドメインでは移転の
// 案内として、新ドメインでは引き継ぎの仕組みの説明として文面を変える。
function maybeShowHandoverNotice() {
  if (settings.handoverNoticeSeen) return;
  if (IS_STATIC_LOCAL_PREVIEW) return;
  if (isArticleRoute()) return;
  // 引き継ぐ記録がない初めての人が、検索から施設やニュースを開いた回は、読みたい内容を
  // 隠さない。見たことにはせず、トップを開いた回か、記録ができた後の起動で知らせる。
  const deepLanding = location.pathname !== "/" || activeView !== "Explore" || selectedPrefecture !== "全国";
  if (deepLanding && !location.hostname.endsWith(".pages.dev") && !isProfileComplete() && !hasAnyRecords(state)) return;
  const dialog = document.querySelector("#handoverDialog");
  if (!dialog) return;
  // 初回案内や更新ダイアログと重なる回は見たことにせず、次回起動に回す。
  if (el.onboardingDialog?.open || document.querySelector("#appUpdateDialog")?.open) return;
  const title = dialog.querySelector("#handoverTitle");
  const body = dialog.querySelector("#handoverBody");
  const primary = dialog.querySelector("[data-handover-primary]");
  const closeButton = dialog.querySelector("[data-handover-close]");
  if (!title || !body || !primary || !closeButton) return;
  if (location.hostname.endsWith(".pages.dev")) {
    title.textContent = "サ印帳は移転しました。記録は引き継げます";
    body.innerHTML = `<p>サ印帳は新しいドメイン（saincho.jp）へ移転しました。記録は消えていません。</p><p>ランキング登録済みの方は、このアプリを開いた時点で、記録が自動でサーバーへ移っています。新しいドメインで同じメールアドレスで登録すると、そのまま復元されます。</p><p>未登録の方は、このまま「サ印」画面の案内から引き継いでください。</p>`;
    primary.textContent = "saincho.jp を開く";
    primary.dataset.handoverAction = "open-new-domain";
    closeButton.textContent = "このアプリで続ける";
  } else if (isProfileComplete()) {
    body.innerHTML = `<p>あなたの記録（サ印・お気に入り・メモ）は、登録メールアドレスに紐づけて自動でバックアップされています。</p><p>スマホを変えたときも、ドメインが変わったときも、同じメールアドレスで登録すれば、記録はそのまま復元されます。</p>`;
    primary.textContent = "分かった";
    primary.dataset.handoverAction = "close";
    closeButton.hidden = true;
  } else {
    primary.dataset.handoverAction = "open-register";
    primary.setAttribute("data-open-view", "Stats");
  }
  dialog.addEventListener("close", markHandoverNoticeSeen);
  primary.addEventListener("click", () => {
    markHandoverNoticeSeen();
    if (primary.dataset.handoverAction === "open-new-domain") {
      location.href = "https://saincho.jp/";
    }
    if (dialog.open) dialog.close();
  });
  closeButton.addEventListener("click", () => {
    markHandoverNoticeSeen();
    if (dialog.open) dialog.close();
  });
  if (typeof dialog.showModal === "function") {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute("open", "");
  }
}

function renderOnboardingSlide() {
  const slide = ONBOARDING_SLIDES[onboardingIndex];
  if (!slide) return;
  if (el.onboardingStep) el.onboardingStep.textContent = slide.step;
  if (el.onboardingTitle) el.onboardingTitle.textContent = slide.title;
  if (el.onboardingBody) el.onboardingBody.textContent = slide.body;
  if (el.onboardingCount) el.onboardingCount.textContent = `${onboardingIndex + 1} / ${ONBOARDING_SLIDES.length}`;
  if (el.onboardingDots) {
    el.onboardingDots.innerHTML = ONBOARDING_SLIDES.map((_, index) => (
      `<span class="onboarding-dot${index === onboardingIndex ? " onboarding-dot-active" : ""}"></span>`
    )).join("");
  }
  if (el.onboardingNextButton) {
    el.onboardingNextButton.textContent = onboardingIndex >= ONBOARDING_SLIDES.length - 1 ? "はじめる" : "次へ";
  }
}

function closeOnboarding() {
  markOnboardingSeen();
  if (!el.onboardingDialog) return;
  if (typeof el.onboardingDialog.close === "function") el.onboardingDialog.close();
  else el.onboardingDialog.removeAttribute("open");
}

function getBeginnerChecklistItems() {
  const totalLogs = Object.values(state.visitLogs).reduce((count, logs) => count + (Array.isArray(logs) ? logs.length : 0), 0);
  return [
    { key: "stamp", label: "最初のサ印を押す", done: Object.keys(state.visited).length > 0, view: "Explore" },
    { key: "log", label: "サ活ログを付ける", done: totalLogs > 0, view: "Passport" },
    { key: "wishlist", label: "行きたいリストに1件入れる", done: Object.keys(state.wishlist).length > 0, view: "Explore" },
    { key: "conquest", label: "都道府県制覇を開く", done: conquestOpenedThisSession, view: "Conquest" },
  ];
}

function renderBeginnerChecklist() {
  if (!el.beginnerChecklist || !el.beginnerChecklistItems) return;
  const items = getBeginnerChecklistItems();
  const remaining = items.filter((item) => !item.done);
  if (!remaining.length) {
    el.beginnerChecklist.hidden = true;
    return;
  }
  el.beginnerChecklist.hidden = false;
  if (el.beginnerChecklistProgress) {
    el.beginnerChecklistProgress.textContent = `${items.length - remaining.length}/${items.length} 達成`;
  }
  el.beginnerChecklistItems.innerHTML = remaining.map((item) => `
    <button type="button" class="beginner-checklist-item" data-action="beginner-step" data-step="${escapeAttr(item.key)}" data-view-target="${escapeAttr(item.view)}">
      <span class="beginner-checklist-box" aria-hidden="true"></span>
      <span class="beginner-checklist-label">${escapeHtml(item.label)}</span>
      <span class="beginner-checklist-go" aria-hidden="true">→</span>
    </button>`).join("");
}

// 最初の押印と県マスターのときだけ出す、操作を妨げない短時間の祝福表示（自動で消える）
function showCelebration({ title, body }) {
  if (!el.celebration) return;
  if (el.celebrationTitle) el.celebrationTitle.textContent = title || "";
  if (el.celebrationBody) el.celebrationBody.textContent = body || "";
  el.celebration.hidden = false;
  el.celebration.classList.remove("is-visible");
  void el.celebration.offsetWidth;
  el.celebration.classList.add("is-visible");
  clearTimeout(celebrationTimer);
  celebrationTimer = window.setTimeout(() => {
    el.celebration.classList.remove("is-visible");
    el.celebration.hidden = true;
  }, 1900);
}

const FIRST_STEPS_KEY = "saincho-first-steps-dismissed-v1";
let firstStepsViewTracked = false;

function shouldShowFirstSteps(visitedCount, dismissed) {
  return visitedCount === 1 && !dismissed;
}

function isFirstStepsDismissed() {
  try {
    return localStorage.getItem(FIRST_STEPS_KEY) === "1";
  } catch {
    return false;
  }
}

function dismissFirstSteps() {
  try {
    localStorage.setItem(FIRST_STEPS_KEY, "1");
  } catch {
    // 保存できない環境では今回の表示だけ閉じる
  }
  if (el.firstStepsCard) el.firstStepsCard.hidden = true;
}

function updateFirstStepsCard() {
  if (!el.firstStepsCard) return;
  const show = shouldShowFirstSteps(Object.keys(state.visited).length, isFirstStepsDismissed());
  el.firstStepsCard.hidden = !show;
  if (show && !firstStepsViewTracked) {
    firstStepsViewTracked = true;
    track("first_steps_view", {});
  }
}

function getStampTileDateLabel(facility, visited) {
  const status = getFacilityStatus(facility);
  if (visited) return formatDate(visited.at) + (status ? `（${status.badge}）` : "");
  return status ? `${status.badge}・押印対象外` : "未押印";
}

function canAddWishlist(facility) {
  return !["closed", "restricted"].includes(facility.status);
}

function renderPassport() {
  updateBackupHint();
  renderPassportPrefStrip();
  renderTitleProgress();
  const facilities = getFacilities({ includeFitness: true }).filter(facility => !isFitnessFacility(facility) || hasFacilityUserSignal(facility))
    .filter((facility) => selectedPrefecture === "全国" || facility.prefecture === selectedPrefecture);
  const sorted = [...facilities].sort((a, b) => {
    const aTime = state.visited[a.id]?.at || "";
    const bTime = state.visited[b.id]?.at || "";
    return bTime.localeCompare(aTime);
  });

  if (!sorted.length) {
    el.stampGrid.innerHTML = `<div class="empty-state"><p>候補を追加すると、ここにサ印帳が育ちます。</p></div>`;
    return;
  }

  el.stampGrid.innerHTML = sorted.slice(0, visibleLimit).map((facility) => {
    const visited = state.visited[facility.id];
    const memo = getFacilityMemo(facility.id);
    const status = getFacilityStatus(facility);
    const date = getStampTileDateLabel(facility, visited);
    return `
      <article class="stamp-tile" data-detail-card="${escapeAttr(facility.id)}">
        ${renderStamp(facility, Boolean(visited))}
        <p class="stamp-title"${nameRunStyle(facility.name)}><a class="facility-title-link" href="${escapeAttr(getFacilityDetailPath(facility))}">${escapeHtml(facility.name)}</a></p>
        <span class="stamp-date${!visited && status ? " stamp-date-excluded" : ""}">${escapeHtml(date)}</span>
        ${memo ? `<p class="stamp-note">${escapeHtml(memo.text)}</p>` : ""}
        <button class="tiny-share-button${visited ? "" : " is-quiet"}" type="button" data-action="share-facility" data-id="${escapeAttr(facility.id)}">施設を共有</button>
        ${memo ? `<button class="tiny-share-button" type="button" data-action="share-note" data-id="${escapeAttr(facility.id)}">Xで共有</button>` : ""}
        ${visited ? `<button class="tiny-undo-button" type="button" data-action="unstamp" data-id="${escapeAttr(facility.id)}">取り消す</button>` : ""}
      </article>
    `;
  }).join("") + (sorted.length > visibleLimit
    ? `<button class="load-more-button" type="button" data-show-more-passport>さらに${Math.min(36, sorted.length - visibleLimit)}件表示</button>`
    : "");
}

function renderPassportPrefStrip() {
  const countsByPref = countVisitedByPrefecture();
  const candidatesByPref = countEligibleFacilitiesByPrefecture();
  const allVisited = Object.keys(state.visited).length;
  const allEligible = countEligibleFacilities().length;
  const chips = [
    `<button class="pref-chip ${selectedPrefecture === "全国" ? "pref-chip-active" : ""}" type="button" data-passport-prefecture="全国">全国 ${allVisited}/${allEligible}</button>`,
    ...PREFECTURES.map((pref) => {
      const active = selectedPrefecture === pref.name;
      const visitedCount = countsByPref[pref.name] || 0;
      const candidateCount = candidatesByPref[pref.name] || 0;
      const mastered = candidateCount > 0 && visitedCount >= candidateCount;
      return `<button class="pref-chip ${active ? "pref-chip-active" : ""} ${mastered ? "pref-chip-mastered" : ""}" type="button" data-passport-prefecture="${escapeAttr(pref.name)}">${escapeHtml(shortPrefName(pref.name))} ${visitedCount}/${candidateCount}</button>`;
    }),
  ];
  el.passportPrefStrip.innerHTML = chips.join("");
}

function renderTitleProgress() {
  const visitedTotal = Object.keys(state.visited).length;
  const current = getCurrentTitle(visitedTotal);
  const next = getNextTitle(visitedTotal);
  const remaining = next ? next.count - visitedTotal : 0;
  const titlePercent = next
    ? Math.min(100, Math.round(((visitedTotal - current.count) / Math.max(1, next.count - current.count)) * 100))
    : 100;
  const prefProgress = selectedPrefecture === "全国" ? null : getPrefectureMasterProgress(selectedPrefecture);
  const prefCopy = prefProgress
    ? `${selectedPrefecture}: ${prefProgress.visited}/${prefProgress.eligible}湯（${prefProgress.percent}%）${prefProgress.mastered ? " / マスター認定済み" : prefProgress.halfMastered ? ` / 準マスター認定済み / あと${prefProgress.remaining}湯` : ` / あと${prefProgress.remaining}湯`}`
    : `${getMasteredPrefectures().length}/${PREFECTURES.length}県をマスター`;

  el.titleProgressPanel.innerHTML = `
    <article class="title-card">
      <img src="./assets/achievement-mascot.webp" width="180" height="120" alt="" />
      <div class="title-card-body">
        <span class="title-kicker">現在の称号</span>
        <strong>${escapeHtml(current.title)}</strong>
        <p>${next ? `あと${remaining}湯で${escapeHtml(next.title)}` : "最高称号に到達済み"}</p>
        <div class="title-progress" aria-label="次の称号までの進捗">
          <span style="width:${titlePercent}%"></span>
        </div>
        <em>${escapeHtml(prefCopy)}</em>
      </div>
    </article>
  `;
}


function getLocalDateInputValue(date = new Date()) {
  const localTime = date.getTime() - date.getTimezoneOffset() * 60000;
  return new Date(localTime).toISOString().slice(0, 10);
}

function createActivityDraft(facility, { fresh = false } = {}) {
  return {
    text: fresh ? "" : (memoDrafts[facility.id] ?? state.facilityMemos[facility.id]?.text ?? ""),
    date: getLocalDateInputValue(), sets: "3", saunaMinutes: "8", waterMinutes: "1", restMinutes: "8", feeling: "4",
    timeSlot: "", costAdmission: "", costFood: "", costOther: "",
    recordVisit: false, publish: false, rating: "5", nickname: profile.nickname || "", logId: "", createdAt: "",
  };
}

function renderActivityNotebook(facility) {
  const id = escapeAttr(facility.id);
  const draft = activityDrafts.get(facility.id) || createActivityDraft(facility);
  activityDrafts.set(facility.id, draft);
  const logs = state.visitLogs[facility.id] || [];
  const memo = state.facilityMemos[facility.id];
  return `
    <div class="notebook-head"><h3>サ活ノート</h3><button type="button" data-action="new-activity" data-id="${id}">新しい記録</button></div>
    <form class="activity-form" data-activity-form="${id}">
      <label class="activity-text"><span>感想・自分用メモ</span><textarea name="text" maxlength="280" rows="3" placeholder="水風呂、混雑、再訪したい理由">${escapeHtml(draft.text)}</textarea></label>
      <p class="notebook-privacy">${memo ? `前回のメモ保存: ${escapeHtml(formatDate(memo.updatedAt))}。` : ""}通常はこの端末だけに保存します。</p>
      <label class="notebook-toggle"><input type="checkbox" name="recordVisit" ${draft.recordVisit ? "checked" : ""} /><span>セット数・時間も記録する</span></label>
      <fieldset class="activity-measurements" ${!draft.recordVisit ? "hidden disabled" : ""}>
        <legend>今回のサ活</legend>
        <label class="activity-date"><span>訪問日</span><input type="date" name="date" value="${escapeAttr(draft.date)}" required /></label>
        ${[["sets","セット数",1,8,1],["saunaMinutes","サウナ（分）",1,40,1],["waterMinutes","水風呂（分）",0,10,0.5],["restMinutes","休憩（分）",0,40,1],["feeling","体感（1〜5）",1,5,1]].map(([name,label,min,max,step]) => `<label><span>${label}</span><input type="number" inputmode="${step === 0.5 ? "decimal" : "numeric"}" name="${name}" min="${min}" max="${max}" step="${step}" required value="${escapeAttr(String(draft[name]))}" /></label>`).join("")}
        <label><span>時間帯（任意）</span><select name="timeSlot">${[["","選択しない"],["morning","朝"],["daytime","昼"],["night","夜"]].map(([value,label]) => `<option value="${value}" ${draft.timeSlot === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
        ${[["costAdmission","入館料（円・任意）"],["costFood","飲食（円・任意）"],["costOther","その他（円・任意）"]].map(([name,label]) => `<label><span>${label}</span><input type="number" inputmode="numeric" name="${name}" min="0" max="999999" step="1" value="${escapeAttr(String(draft[name] ?? ""))}" placeholder="空欄なら記録しない" /></label>`).join("")}
        <p class="activity-optional-note">時間帯と金額は任意です。空欄のまま保存でき、記録した金額は「記録」画面の集計でだけ使います（公開しません）。</p>
      </fieldset>
      <label class="notebook-toggle"><input type="checkbox" name="publish" ${draft.publish ? "checked" : ""} /><span>この感想を口コミとして公開する</span></label>
      <fieldset class="activity-public" ${!draft.publish ? "hidden disabled" : ""}>
        <legend>公開する内容</legend>
        <p>上の感想が全員に公開されます。個人の連絡先は書かないでください。セット数・時間は公開しません。</p>
        <label><span>公開名（任意）</span><input name="nickname" maxlength="16" autocomplete="nickname" value="${escapeAttr(draft.nickname)}" placeholder="匿名サウナー" /></label>
        <label><span>評価</span><select name="rating">${[[5,"とても良い"],[4,"良い"],[3,"普通"],[2,"合わなかった"],[1,"良くなかった"]].map(([value,label]) => `<option value="${value}" ${Number(draft.rating) === value ? "selected" : ""}>${value} ${label}</option>`).join("")}</select></label>
      </fieldset>
      <p class="activity-save-status" role="status"></p>
      <button class="facility-detail-button activity-save" type="button" data-action="save-activity" data-id="${id}" ${activitySaves.has(facility.id) ? "disabled" : ""}>${draft.publish ? "保存して口コミを公開" : "端末に保存"}</button>
    </form>
    ${memo ? `<details class="facility-disclosure"><summary>保存済みメモの管理</summary><p>${escapeHtml(memo.text)}</p><button class="tiny-undo-button" type="button" data-action="delete-note" data-id="${id}">メモを削除</button></details>` : ""}
    <details class="facility-disclosure activity-history"><summary>保存済みのサ活（${logs.length}件）</summary>
      <div class="visit-log-list">${logs.length ? logs.map(log => `<article><strong>${escapeHtml(log.date)} · ${log.sets}セット · 体感${log.feeling}/5</strong><p>サウナ${log.saunaMinutes}分 / 水風呂${log.waterMinutes}分 / 休憩${log.restMinutes}分</p>${renderVisitLogDetailLine(log)}${log.note ? `<p class="visit-log-note">${escapeHtml(log.note)}</p>` : ""}<div class="visit-log-actions"><button type="button" data-action="edit-activity" data-id="${id}" data-log-id="${escapeAttr(log.id)}">編集</button><button class="visit-log-share-button" type="button" data-action="share-visit-log" data-id="${id}" data-log-id="${escapeAttr(log.id)}">画像で共有</button><button class="tiny-undo-button" type="button" data-action="delete-visit-log" data-id="${id}" data-log-id="${escapeAttr(log.id)}">削除</button></div></article>`).join("") : "<p>保存済みの訪問記録はありません。</p>"}</div>
    </details>`;
}

// 金額は全て任意：入力された項目だけを内訳として返す。全て空なら null（未記録）にする
function buildVisitLogCostsFromDraft(draft) {
  const costs = {};
  for (const [field, key] of [["costAdmission", "admission"], ["costFood", "food"], ["costOther", "other"]]) {
    const raw = String(draft[field] ?? "").trim();
    if (raw === "") continue;
    const amount = Number(raw);
    if (Number.isFinite(amount) && amount >= 0) costs[key] = amount;
  }
  return Object.keys(costs).length ? costs : null;
}

function rememberActivityDraft(form) {
  const previous = activityDrafts.get(form.dataset.activityForm) || {};
  const value = name => form.elements.namedItem(name)?.value || "";
  const draft = { ...previous, dirty: true };
  for (const name of ["text", "date", "sets", "saunaMinutes", "waterMinutes", "restMinutes", "feeling", "timeSlot", "costAdmission", "costFood", "costOther", "nickname", "rating"]) draft[name] = value(name);
  draft.recordVisit = Boolean(form.elements.namedItem("recordVisit")?.checked);
  draft.publish = Boolean(form.elements.namedItem("publish")?.checked);
  activityDrafts.set(form.dataset.activityForm, draft);
  return draft;
}

function syncActivityOptions(form) {
  for (const [name, selector] of [["recordVisit", ".activity-measurements"], ["publish", ".activity-public"]]) {
    const enabled = form.elements.namedItem(name).checked;
    const fields = form.querySelector(selector);
    fields.hidden = !enabled;
    fields.disabled = !enabled;
  }
  form.querySelector(".activity-save").textContent = form.elements.namedItem("publish").checked ? "保存して口コミを公開" : "端末に保存";
}

async function saveActivityNote(facility, button) {
  if (button.disabled || activitySaves.has(facility.id)) return;
  const form = button.closest("[data-activity-form]");
  if (!form.reportValidity()) return;
  const draft = rememberActivityDraft(form);
  const text = draft.text.trim().slice(0, 280);
  const status = form.querySelector(".activity-save-status");
  if (!text && (!draft.recordVisit || draft.publish)) {
    status.textContent = "感想を入力してください。時間だけ残す場合は口コミ公開を外してください。";
    return;
  }
  const previousMemo = state.facilityMemos[facility.id];
  const previousLogs = state.visitLogs[facility.id];
  const now = new Date().toISOString();
  if (text) state.facilityMemos[facility.id] = { text, updatedAt: now };
  if (draft.recordVisit) {
    draft.logId ||= createClientId();
    draft.createdAt ||= now;
    const log = normalizeVisitLog({
      ...draft, id: draft.logId, note: text, createdAt: draft.createdAt,
      costs: buildVisitLogCostsFromDraft(draft), timeSlot: draft.timeSlot || "",
    });
    state.visitLogs[facility.id] = [log, ...(previousLogs || []).filter(item => item.id !== log.id)].slice(0, 24);
  }
  try { saveState(); } catch {
    if (previousMemo) state.facilityMemos[facility.id] = previousMemo; else delete state.facilityMemos[facility.id];
    if (previousLogs) state.visitLogs[facility.id] = previousLogs; else delete state.visitLogs[facility.id];
    status.textContent = "端末への保存に失敗しました。空き容量やブラウザの保存設定を確認してください。入力は保持しています。";
    return;
  }
  delete memoDrafts[facility.id];
  draft.dirty = false;
  invalidateFacilityCaches();
  if (!draft.publish) {
    renderFacilityDetail();
    el.facilityDetail.querySelector(".activity-save-status").textContent = "端末に保存しました。口コミは公開していません。";
    el.facilityDetail.querySelector(".activity-save")?.focus?.({ preventScroll: true });
    return;
  }
  if (IS_STATIC_LOCAL_PREVIEW) {
    status.textContent = "端末に保存しました。このプレビューでは口コミを公開できません。";
    return;
  }
  button.disabled = true;
  activitySaves.add(facility.id);
  status.textContent = "端末に保存済み。口コミを送信しています…";
  try {
    const response = await fetch(REVIEWS_ENDPOINT, {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${profile.authToken}` },
      body: JSON.stringify({ facilityId: facility.id, clientId: profile.id, nickname: draft.nickname.trim() || "匿名サウナー", rating: Number(draft.rating), text }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(response.status === 429 ? "投稿回数の制限です。時間を置いて再試行してください。" : "口コミを公開できませんでした。通信を確認して再試行してください。");
    const payload = await response.json();
    const submittedText = text.normalize("NFKC").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 280);
    if (payload.configured === false || !Array.isArray(payload.reviews) || !payload.reviews.some(review => review.id && review.owned === true && review.facilityId === facility.id && review.text === submittedText)) throw new Error("口コミの公開を確認できませんでした。");
    facilityReviews[facility.id] = normalizeReviews(payload.reviews);
    reviewsConfigured = true;
    const latestDraft = activityDrafts.get(facility.id);
    if (latestDraft === draft) draft.publish = false;
    activitySaves.delete(facility.id);
    if (activeView === "Facility" && activeFacilityId === facility.id) {
      renderFacilityDetail();
      el.facilityDetail.querySelector(".activity-save-status").textContent = latestDraft === draft ? "端末に保存し、口コミを公開しました。口コミタブで確認できます。" : "送信した感想を公開しました。送信後に編集した内容は、まだ保存・公開していません。";
    } else {
      showToast(`${facility.name}の口コミを公開しました`);
    }
  } catch (error) {
    const message = `端末への保存は完了。${error.name === "TimeoutError" ? "公開の確認が時間切れです。" : error.message} 入力は保持しています。`;
    if (activeView === "Facility" && activeFacilityId === facility.id) {
      el.facilityDetail.querySelector(".activity-save-status").textContent = message;
    } else {
      showToast(`${facility.name}: ${message}`);
    }
  } finally {
    activitySaves.delete(facility.id);
    button.disabled = false;
    if (activeView === "Facility" && activeFacilityId === facility.id) {
      const currentButton = el.facilityDetail.querySelector(".activity-save");
      if (currentButton) currentButton.disabled = false;
    }
  }
}


function deleteVisitLog(facility, logId) {
  const logs = state.visitLogs[facility.id] || [];
  state.visitLogs[facility.id] = logs.filter((log) => log.id !== logId);
  if (!state.visitLogs[facility.id].length) delete state.visitLogs[facility.id];
  if (activityDrafts.get(facility.id)?.logId === logId) activityDrafts.delete(facility.id);
  saveState();
  renderFacilityDetail();
  showToast("サ活ログを削除しました");
}

function formatYen(amount) {
  return `¥${Math.round(Number(amount) || 0).toLocaleString("ja-JP")}`;
}

function visitLogCostsHidden() {
  return settings.hideVisitLogCosts === true;
}

// 履歴1件分の「時間帯・金額」表示。記録のない項目・非表示設定の金額は何も出さない（旧データの表示は従来どおり）
function renderVisitLogDetailLine(log) {
  const parts = [];
  if (log.timeSlot && VISIT_LOG_TIME_SLOT_LABELS[log.timeSlot]) {
    parts.push(`<span class="visit-log-slot visit-log-slot-${escapeAttr(log.timeSlot)}">${VISIT_LOG_TIME_SLOT_LABELS[log.timeSlot]}</span>`);
  }
  const total = visitLogCostTotal(log);
  if (total !== null && !visitLogCostsHidden()) {
    const breakdown = VISIT_LOG_COST_KEYS
      .filter((key) => log.costs[key] !== undefined)
      .map((key) => `${VISIT_LOG_COST_LABELS[key]} ${formatYen(log.costs[key])}`)
      .join(" / ");
    parts.push(`<span class="visit-log-cost">合計 ${formatYen(total)}${breakdown ? `（${breakdown}）` : ""}</span>`);
  }
  return parts.length ? `<p class="visit-log-detail-line">${parts.join("")}</p>` : "";
}

// 集計：金額の平均は「金額を記録したログ」だけを分母にする（未記録を0円として混ぜない）
function summarizeVisitLogs(logs) {
  const summary = {
    count: logs.length,
    sets: 0,
    saunaMinutes: 0,
    costTotal: 0,
    costCount: 0,
    slots: { morning: 0, daytime: 0, night: 0 },
  };
  for (const log of logs) {
    summary.sets += Number(log.sets) || 0;
    summary.saunaMinutes += Number(log.saunaMinutes) || 0;
    const total = visitLogCostTotal(log);
    if (total !== null) {
      summary.costTotal += total;
      summary.costCount += 1;
    }
    if (VISIT_LOG_TIME_SLOTS.includes(log.timeSlot)) summary.slots[log.timeSlot] += 1;
  }
  summary.costAverage = summary.costCount ? summary.costTotal / summary.costCount : null;
  return summary;
}

function renderVisitLogPeriodRows(summary, { showCount = true } = {}) {
  const hidden = visitLogCostsHidden();
  const slotText = VISIT_LOG_TIME_SLOTS
    .map((slot) => `${VISIT_LOG_TIME_SLOT_LABELS[slot]} ${summary.slots[slot]}回`)
    .join(" · ");
  const costText = hidden
    ? "金額は非表示中"
    : summary.costCount
      ? `合計 ${formatYen(summary.costTotal)} · 1回あたり平均 ${formatYen(summary.costAverage)}（金額を記録した${summary.costCount}回分）`
      : "金額の記録なし";
  return `
    ${showCount ? `<div><strong>${summary.count}回</strong><span>サ活の回数</span></div>` : ""}
    <div><strong>${summary.sets}セット</strong><span>セット数 合計</span></div>
    <div><strong>${summary.saunaMinutes}分</strong><span>サウナ時間 合計</span></div>
    <div><strong>${escapeHtml(costText)}</strong><span>使った金額</span></div>
    <div><strong>${escapeHtml(slotText)}</strong><span>時間帯の回数</span></div>`;
}

function renderVisitLogSummary() {
  if (!el.visitLogSummary) return;
  const entries = Object.entries(state.visitLogs)
    .flatMap(([facilityId, logs]) => logs.map((log) => ({ facilityId, ...log })))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt)));
  if (!entries.length) {
    el.visitLogSummary.innerHTML = `<div><p class="eyebrow">PRIVATE LOG</p><h3>サ活ログ</h3><p>施設詳細からセット数と体感を残すと、ここで振り返れます。</p></div>`;
    return;
  }
  const averageSets = (entries.reduce((sum, log) => sum + log.sets, 0) / entries.length).toFixed(1);
  const averageFeeling = (entries.reduce((sum, log) => sum + log.feeling, 0) / entries.length).toFixed(1);
  const allSummary = summarizeVisitLogs(entries);
  const monthKeys = [...new Set(entries.map((log) => log.date.slice(0, 7)))].sort().reverse();
  const shownMonths = monthKeys.slice(0, 6);
  const firstDate = entries[entries.length - 1].date;
  const lastDate = entries[0].date;
  el.visitLogSummary.innerHTML = `
    <div class="panel-head"><div><p class="eyebrow">PRIVATE LOG</p><h3>サ活ログ</h3></div><span>${entries.length}回</span><button type="button" class="visit-log-cost-toggle" data-action="toggle-visit-log-costs" aria-pressed="${visitLogCostsHidden()}">${visitLogCostsHidden() ? "金額を表示" : "金額を隠す"}</button></div>
    <div class="visit-log-metrics"><div><strong>${averageSets}</strong><span>平均セット</span></div><div><strong>${averageFeeling}</strong><span>平均体感 / 5</span></div></div>
    <div class="visit-log-period">
      <h4>これまでのまとめ</h4>
      <p class="visit-log-period-range">${escapeHtml(firstDate)} 〜 ${escapeHtml(lastDate)} の記録</p>
      <div class="visit-log-period-grid">${renderVisitLogPeriodRows(allSummary)}</div>
    </div>
    <div class="visit-log-monthly">
      <h4>月ごとのまとめ</h4>
      ${shownMonths.map((key) => {
        const [year, month] = key.split("-");
        const monthSummary = summarizeVisitLogs(entries.filter((log) => log.date.startsWith(key)));
        return `<article class="visit-log-month"><h5>${escapeHtml(year)}年${Number(month)}月</h5><div class="visit-log-period-grid">${renderVisitLogPeriodRows(monthSummary)}</div><button class="visit-log-share-button" type="button" data-action="share-month-card" data-month="${escapeAttr(key)}">この月のまとめを画像で共有</button></article>`;
      }).join("")}
      ${monthKeys.length > shownMonths.length ? `<p class="visit-log-monthly-note">直近${shownMonths.length}か月分を表示しています（記録のある月は全${monthKeys.length}か月）。</p>` : ""}
    </div>
    <div class="visit-log-recent">${entries.slice(0, 5).map((log) => {
      const facility = getFacilityById(log.facilityId);
      return `<article class="visit-log-recent-item">
        <button type="button" data-nearby-facility="${escapeAttr(log.facilityId)}"><strong>${escapeHtml(facility?.name || "施設記録")}</strong><span>${escapeHtml(log.date)} / ${log.sets}セット / 体感${log.feeling}</span></button>
        ${facility ? `<button class="visit-log-share-button" type="button" data-action="share-visit-log" data-id="${escapeAttr(facility.id)}" data-log-id="${escapeAttr(log.id)}">画像で共有</button>` : ""}
      </article>`;
    }).join("")}</div>
  `;
}

async function openVisitLogShare(facility, logId) {
  const log = (state.visitLogs[facility.id] || []).find((item) => item.id === logId);
  if (!log || !el.visitLogShareDialog || !el.visitLogShareImage) {
    showToast("共有するサ活ログを確認できませんでした");
    return;
  }
  clearVisitLogSharePreview();
  el.visitLogShareImage.removeAttribute("src");
  el.visitLogShareImage.alt = `${facility.name}のサ活ログ共有画像`;
  el.visitLogShareStatus.textContent = "共有画像を作成しています";
  el.shareVisitLogImageButton.disabled = true;
  el.downloadVisitLogImageButton.disabled = true;
  if (typeof el.visitLogShareDialog.showModal === "function") el.visitLogShareDialog.showModal();
  else el.visitLogShareDialog.setAttribute("open", "");
  try {
    const blob = await createVisitLogShareImage(facility, log);
    const fileName = buildVisitLogShareFileName(facility, log);
    pendingVisitLogShareObjectUrl = URL.createObjectURL(blob);
    pendingVisitLogShare = { facility, log, blob, fileName };
    el.visitLogShareImage.src = pendingVisitLogShareObjectUrl;
    el.visitLogShareStatus.textContent = "この画像だけが共有されます。端末内の他の記録は含みません。";
    el.shareVisitLogImageButton.disabled = false;
    el.downloadVisitLogImageButton.disabled = false;
    track("visit_log_share_preview", { facility_id: facility.id, prefecture: facility.prefecture || "" });
  } catch (error) {
    console.error(error);
    el.visitLogShareStatus.textContent = "画像を作成できませんでした。再度お試しください。";
    showToast("サ活ログ画像を作成できませんでした");
  }
}

async function shareVisitLogImage() {
  if (!pendingVisitLogShare) return;
  const { facility, log, blob, fileName } = pendingVisitLogShare;
  const file = new File([blob], fileName, { type: "image/png" });
  const shareData = {
    title: `${facility.name}のサ活ログ | サ印帳`,
    text: `${formatVisitLogDate(log.date)}、${facility.name}で${log.sets}セット。体感${log.feeling}/5。`,
    url: getFacilityDetailUrl(facility),
    files: [file],
  };
  if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
    try {
      await navigator.share(shareData);
      track("share", { method: "webshare_visit_log_image", facility_id: facility.id, prefecture: facility.prefecture || "" });
      return;
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
  }
  if (navigator.clipboard && window.ClipboardItem) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      track("share", { method: "clipboard_visit_log_image", facility_id: facility.id, prefecture: facility.prefecture || "" });
      showToast("サ活ログ画像をコピーしました");
      return;
    } catch {
      // Image clipboard support varies by browser; saving is the reliable fallback.
    }
  }
  downloadVisitLogShareImage();
}

function downloadVisitLogShareImage() {
  if (!pendingVisitLogShare || !pendingVisitLogShareObjectUrl) return;
  const link = document.createElement("a");
  link.href = pendingVisitLogShareObjectUrl;
  link.download = pendingVisitLogShare.fileName;
  document.body.append(link);
  link.click();
  link.remove();
  track("share", { method: "download_visit_log_image", facility_id: pendingVisitLogShare.facility.id, prefecture: pendingVisitLogShare.facility.prefecture || "" });
  showToast("サ活ログ画像を保存しました");
}

function closeVisitLogShareDialog() {
  if (el.visitLogShareDialog?.open) el.visitLogShareDialog.close();
  else el.visitLogShareDialog?.removeAttribute("open");
  clearVisitLogSharePreview();
}

function clearVisitLogSharePreview() {
  if (pendingVisitLogShareObjectUrl) URL.revokeObjectURL(pendingVisitLogShareObjectUrl);
  pendingVisitLogShareObjectUrl = "";
  pendingVisitLogShare = null;
}

// まとめカード（都道府県制覇・月ごと）の共有基盤。サ活ログ共有と同じ流れ（プレビュー→共有/コピー/保存）で、
// カードに入れるのは集計値だけにし、施設名・メモなどの個別記録は含めない。
async function openSummaryShare({ heading, fileName, shareTitle, shareText, trackKind, createImage }) {
  if (!el.summaryShareDialog || !el.summaryShareImage) {
    showToast("共有画像を作成できませんでした");
    return;
  }
  clearSummarySharePreview();
  el.summaryShareTitle.textContent = heading;
  el.summaryShareImage.removeAttribute("src");
  el.summaryShareImage.alt = `${heading}の共有画像`;
  el.summaryShareStatus.textContent = "共有画像を作成しています";
  el.shareSummaryImageButton.disabled = true;
  el.downloadSummaryImageButton.disabled = true;
  if (typeof el.summaryShareDialog.showModal === "function") el.summaryShareDialog.showModal();
  else el.summaryShareDialog.setAttribute("open", "");
  try {
    const blob = await createImage();
    pendingSummaryShareObjectUrl = URL.createObjectURL(blob);
    pendingSummaryShare = { blob, fileName, shareTitle, shareText, trackKind };
    el.summaryShareImage.src = pendingSummaryShareObjectUrl;
    el.summaryShareStatus.textContent = "この画像だけが共有されます。端末内の他の記録は含みません。";
    el.shareSummaryImageButton.disabled = false;
    el.downloadSummaryImageButton.disabled = false;
    track("summary_share_preview", { kind: trackKind });
  } catch (error) {
    console.error(error);
    el.summaryShareStatus.textContent = "画像を作成できませんでした。再度お試しください。";
    showToast("共有画像を作成できませんでした");
  }
}

async function shareSummaryImage() {
  if (!pendingSummaryShare) return;
  const { blob, fileName, shareTitle, trackKind } = pendingSummaryShare;
  const shareText = `${pendingSummaryShare.shareText}\n#サ印帳 https://saincho.jp/`;
  const file = new File([blob], fileName, { type: "image/png" });
  const shareData = { title: shareTitle, text: shareText, files: [file] };
  if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
    try {
      await navigator.share(shareData);
      track("share", { method: `webshare_${trackKind}_card` });
      return;
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
  }
  if (navigator.clipboard && window.ClipboardItem) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      track("share", { method: `clipboard_${trackKind}_card` });
      showToast("カード画像をコピーしました");
      return;
    } catch {
      // Image clipboard support varies by browser; saving is the reliable fallback.
    }
  }
  downloadSummaryShareImage();
}

function downloadSummaryShareImage() {
  if (!pendingSummaryShare || !pendingSummaryShareObjectUrl) return;
  const link = document.createElement("a");
  link.href = pendingSummaryShareObjectUrl;
  link.download = pendingSummaryShare.fileName;
  document.body.append(link);
  link.click();
  link.remove();
  track("share", { method: `download_${pendingSummaryShare.trackKind}_card` });
  showToast("カード画像を保存しました");
}

function closeSummaryShareDialog() {
  if (el.summaryShareDialog?.open) el.summaryShareDialog.close();
  else el.summaryShareDialog?.removeAttribute("open");
  clearSummarySharePreview();
}

function clearSummarySharePreview() {
  if (pendingSummaryShareObjectUrl) URL.revokeObjectURL(pendingSummaryShareObjectUrl);
  pendingSummaryShareObjectUrl = "";
  pendingSummaryShare = null;
}

function getConquestData() {
  const visitedTotal = Object.keys(state.visited).length;
  const countsByPref = countVisitedByPrefecture();
  const wishlistPrefs = new Set();
  for (const id of Object.keys(state.wishlist || {})) {
    const facility = getFacilityById(id);
    if (facility?.prefecture) wishlistPrefs.add(facility.prefecture);
  }
  const visitedPrefCount = PREFECTURES.filter((pref) => (countsByPref[pref.name] || 0) > 0).length;
  return { visitedTotal, countsByPref, wishlistPrefs, visitedPrefCount };
}

function openConquestShareCard() {
  const data = getConquestData();
  openSummaryShare({
    heading: "都道府県制覇カードを画像で共有",
    fileName: `saincho-conquest-${getLocalDateInputValue()}.png`,
    shareTitle: "都道府県制覇 | サ印帳",
    shareText: `都道府県制覇 ${data.visitedPrefCount}/47。記録したサウナは${data.visitedTotal}件。`,
    trackKind: "conquest",
    createImage: () => createConquestShareImage(data),
  });
}

function openMonthShareCard(monthKey) {
  const entries = getVisitLogEntries().filter((log) => log.date.startsWith(monthKey));
  if (!entries.length) {
    showToast("共有する月の記録を確認できませんでした");
    return;
  }
  const [year, month] = monthKey.split("-");
  const summary = summarizeVisitLogs(entries);
  openSummaryShare({
    heading: `${Number(year)}年${Number(month)}月のまとめを画像で共有`,
    fileName: `saincho-log-${monthKey}.png`,
    shareTitle: `${Number(year)}年${Number(month)}月のサ活まとめ | サ印帳`,
    shareText: `${Number(year)}年${Number(month)}月は${summary.count}回、${summary.sets}セット。`,
    trackKind: "month",
    createImage: () => createMonthShareImage(monthKey, entries, summary),
  });
}

function getVisitLogEntries() {
  return Object.entries(state.visitLogs)
    .flatMap(([facilityId, logs]) => logs.map((log) => ({ facilityId, ...log })))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt)));
}

// 共有カード共通のヘッダー（サ活ログの共有画像と同じ構成）。画像が読めない環境では色面で代替する。
async function drawSummaryCardBase(context, tagline) {
  const headerImage = await loadCanvasImage(new URL("/assets/saincho-header-ritual.webp", location.origin).href).catch(() => null);
  const appIcon = await loadCanvasImage(new URL("/icons/saincho-icon-1024.png", location.origin).href).catch(() => null);
  context.fillStyle = "#F2EBDD";
  context.fillRect(0, 0, 1080, 1350);
  if (headerImage) drawCanvasImageCover(context, headerImage, 0, 0, 1080, 300);
  else {
    context.fillStyle = "#122421";
    context.fillRect(0, 0, 1080, 300);
  }
  context.fillStyle = "rgba(7, 17, 15, 0.62)";
  context.fillRect(0, 0, 1080, 300);
  if (appIcon) {
    drawCanvasRoundedRect(context, 56, 54, 124, 124, 24, "#FFF9EE");
    context.drawImage(appIcon, 64, 62, 108, 108);
  }
  context.fillStyle = "#FFFFFF";
  context.font = '800 30px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("SAUNA STAMP RALLY", 210, 94);
  context.font = '900 62px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("サ印帳", 208, 166);
  context.fillStyle = "#F5D661";
  context.font = '800 26px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText(tagline, 208, 214);
  drawCanvasRoundedRect(context, 46, 258, 988, 990, 30, "#FFFDF8");
}

function drawSummaryCardFooter(context) {
  context.fillStyle = "#52615D";
  context.font = '700 22px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("自分に合う入り方を、次の一湯へ。", 92, 1292);
  context.fillStyle = "#007F77";
  context.font = '800 22px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("saincho.jp", 92, 1324);
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("canvas-encode-failed")), "image/png", 0.92));
}

function drawCanvasTile(context, x, y, size, radius, fillStyle, strokeStyle) {
  const r = Math.min(radius, size / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + size, y, x + size, y + size, r);
  context.arcTo(x + size, y + size, x, y + size, r);
  context.arcTo(x, y + size, x, y, r);
  context.arcTo(x, y, x + size, y, r);
  context.closePath();
  context.fillStyle = fillStyle;
  context.fill();
  if (strokeStyle) {
    context.strokeStyle = strokeStyle;
    context.lineWidth = 2;
    context.stroke();
  }
}

// 47都道府県のタイル。制覇カードと年間まとめカードで共用する
function drawPrefectureTiles(context, data, originY) {
  // タイルマップは制覇ビュー（renderConquest）と同じ配置・同じ3状態で描く
  const grid = new Map(CONQUEST_TILE_LAYOUT.map(([name, x, y]) => [`${x},${y}`, name]));
  const tile = 48;
  const gap = 5;
  const originX = Math.round((1080 - (13 * tile + 12 * gap)) / 2);
  for (let y = 0; y <= 10; y++) {
    for (let x = 0; x < 13; x++) {
      const name = grid.get(`${x},${y}`);
      if (!name) continue;
      const fullName = tilePrefectureName(name);
      const count = data.countsByPref[fullName] || 0;
      const stamped = count > 0;
      const wishlist = !stamped && data.wishlistPrefs.has(fullName);
      const px = originX + x * (tile + gap);
      const py = originY + y * (tile + gap);
      drawCanvasTile(context, px, py, tile, 8, stamped ? "#D9402E" : wishlist ? "#DFF2EF" : "#EFE9DA", stamped ? null : wishlist ? "#007F77" : "#D9D2C2");
      context.fillStyle = stamped ? "#FFFFFF" : wishlist ? "#0B5A52" : "#8A8378";
      context.textAlign = "center";
      if (stamped) {
        context.font = '900 20px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
        context.fillText(name[0], px + tile / 2, py + 23);
        context.font = '800 13px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
        context.fillText(String(count), px + tile / 2, py + 42);
      } else {
        context.font = '900 21px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
        context.fillText(name[0], px + tile / 2, py + 31);
      }
      context.textAlign = "left";
    }
  }
}

// 年間まとめ：その年に押したサ印とサ活ログを1枚にする（2027-01-01）。押印の日付で数える
function getYearData(year) {
  const countsByPref = {};
  const facilityIds = [];
  for (const [id, visit] of Object.entries(state.visited)) {
    const at = visit?.at ? new Date(visit.at) : null;
    if (!at || at.getFullYear() !== year) continue;
    facilityIds.push(id);
    const pref = getFacilityById(id)?.prefecture;
    if (pref) countsByPref[pref] = (countsByPref[pref] || 0) + 1;
  }
  const logs = getVisitLogEntries().filter((log) => log.date.startsWith(`${year}-`));
  const top = Object.entries(countsByPref).sort((a, b) => b[1] - a[1])[0];
  return { year, stamps: facilityIds.length, prefs: Object.keys(countsByPref).length, countsByPref, wishlistPrefs: new Set(), logs, sets: logs.reduce((sum, log) => sum + (Number(log.sets) || 0), 0), top };
}

// 1月は前の年、それ以外はその年をまとめる
function yearCardTarget(now = new Date()) {
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}

function renderYearCardEntry() {
  const year = yearCardTarget();
  const data = getYearData(year);
  const ready = data.stamps > 0 || data.logs.length > 0;
  const home = document.getElementById("yearCardHome");
  if (home) {
    home.hidden = !(ready && new Date().getMonth() === 0);
    if (!home.hidden) home.innerHTML = `<button type="button" data-action="share-year-card"><b>${year}年は${data.stamps ? `${data.stamps}湯` : `${data.logs.length}回`}。</b><span>1年のサ活を1枚の画像に</span></button>`;
  }
  const panel = document.getElementById("yearCardPanel");
  if (panel) panel.innerHTML = `<div class="panel-head"><div><p class="eyebrow">YEAR</p><h3>${year}年のまとめ</h3></div></div>${ready ? `<p>押したサ印 ${data.stamps}件、${data.prefs}都道府県。サ活ログ ${data.logs.length}回。</p><button class="primary-button" type="button" data-action="share-year-card">1年を画像で共有</button>` : `<p>${year}年の記録はまだありません。サ印を1つ押すと、まとめ画像を作れます。</p>`}`;
}

function openYearShareCard() {
  const data = getYearData(yearCardTarget());
  if (!data.stamps && !data.logs.length) { showToast("まとめる記録がまだありません"); return; }
  openSummaryShare({
    heading: `${data.year}年のまとめを画像で共有`,
    fileName: `saincho-year-${data.year}.png`,
    shareTitle: `${data.year}年のサ活まとめ | サ印帳`,
    shareText: data.stamps ? `${data.year}年は${data.stamps}湯、${data.prefs}都道府県のサウナにサ印を押しました。` : `${data.year}年のサ活は${data.logs.length}回でした。`,
    trackKind: "year",
    createImage: () => createYearShareImage(data),
  });
}

async function createYearShareImage(data) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas-unavailable");
  const font = (weight, size) => { context.font = `${weight} ${size}px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif`; };
  await drawSummaryCardBase(context, "一年のサ活を、一枚に。");
  context.fillStyle = "#12201E";
  font(900, 46);
  context.fillText(`${data.year}年、入ったサウナ`, 92, 352);
  // いちばん大きく見せるのは湯数
  const main = data.stamps ? String(data.stamps) : String(data.logs.length);
  context.fillStyle = "#D9402E";
  font(900, 190);
  context.fillText(main, 84, 536);
  const width = context.measureText(main).width;
  font(900, 72);
  context.fillText(data.stamps ? "湯" : "回", 84 + width + 14, 536);
  const side = [
    data.prefs ? ["行った都道府県", `${data.prefs} / 47`] : null,
    data.top && data.top[1] > 1 ? ["いちばん通った県", `${data.top[0]} ${data.top[1]}湯`] : null,
    data.sets ? ["サウナのセット数", `${data.sets}セット`] : null,
  ].filter(Boolean).slice(0, 2);
  side.forEach(([label, value], index) => {
    const y = 396 + index * 90;
    drawCanvasRoundedRect(context, 600, y, 388, 78, 16, index ? "#F2E5C9" : "#DFF2EF");
    context.fillStyle = "#52615D";
    font(800, 20);
    context.fillText(label, 622, y + 29);
    context.fillStyle = "#12201E";
    font(900, 32);
    context.fillText(value, 622, y + 65);
  });
  drawPrefectureTiles(context, data, 606);
  context.fillStyle = "#52615D";
  font(700, 20);
  context.fillText("数字は、その年に押したサ印の数", 92, 1222);
  drawSummaryCardFooter(context);
  return canvasToPngBlob(canvas);
}

async function createConquestShareImage(data) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas-unavailable");
  await drawSummaryCardBase(context, "行った県を、塗っていく。");

  context.fillStyle = "#D9402E";
  context.font = '900 24px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("CONQUEST MAP", 92, 322);
  context.fillStyle = "#12201E";
  context.font = '900 52px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("都道府県制覇", 92, 392);

  const stats = [
    { label: "塗った都道府県", value: `${data.visitedPrefCount} / 47`, fill: "#E64A37", text: "#FFFFFF", sub: "#FFE9E4" },
    { label: "記録したサウナ", value: `${data.visitedTotal} 件`, fill: "#F2E5C9", text: "#12201E", sub: "#52615D" },
  ];
  stats.forEach((stat, index) => {
    const x = 92 + index * 448;
    drawCanvasRoundedRect(context, x, 430, 428, 120, 20, stat.fill);
    context.fillStyle = stat.sub;
    context.font = '800 23px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    context.fillText(stat.label, x + 24, 472);
    context.fillStyle = stat.text;
    context.font = '900 46px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    context.fillText(stat.value, x + 24, 528);
  });

  drawPrefectureTiles(context, data, 600);

  const legend = [
    { fill: "#D9402E", stroke: null, label: "訪問済み" },
    { fill: "#DFF2EF", stroke: "#007F77", label: "行きたい施設がある県" },
    { fill: "#EFE9DA", stroke: "#D9D2C2", label: "未訪問" },
  ];
  let legendX = 92;
  context.font = '700 20px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  for (const item of legend) {
    drawCanvasTile(context, legendX, 1204, 18, 4, item.fill, item.stroke);
    context.fillStyle = "#52615D";
    context.fillText(item.label, legendX + 26, 1220);
    legendX += 26 + context.measureText(item.label).width + 34;
  }

  drawSummaryCardFooter(context);
  return canvasToPngBlob(canvas);
}

async function createMonthShareImage(monthKey, entries, summary) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas-unavailable");
  await drawSummaryCardBase(context, "ひと月のサ活を、一枚に。");
  const [year, month] = monthKey.split("-");

  context.fillStyle = "#D9402E";
  context.font = '900 24px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("MONTHLY LOG", 92, 322);
  context.fillStyle = "#12201E";
  context.font = '900 52px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText(`${Number(year)}年${Number(month)}月のまとめ`, 92, 392);

  const metrics = [
    { label: "サ活の回数", value: `${summary.count}回`, fill: "#E64A37", text: "#FFFFFF", sub: "#FFE9E4" },
    { label: "セット数 合計", value: `${summary.sets}`, fill: "#DFF2EF", text: "#12201E", sub: "#52615D" },
    { label: "サウナ時間 合計", value: `${summary.saunaMinutes}分`, fill: "#F2E5C9", text: "#12201E", sub: "#52615D" },
  ];
  metrics.forEach((metric, index) => {
    const x = 92 + index * 300;
    drawCanvasRoundedRect(context, x, 430, 276, 150, 20, metric.fill);
    context.fillStyle = metric.sub;
    context.font = '800 23px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    context.fillText(metric.label, x + 24, 473);
    context.fillStyle = metric.text;
    context.font = '900 44px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    context.fillText(metric.value, x + 24, 538);
  });

  const slotTotal = VISIT_LOG_TIME_SLOTS.reduce((sum, slot) => sum + summary.slots[slot], 0);
  drawCanvasRoundedRect(context, 92, 640, 896, 150, 20, "#EDF4F1");
  context.fillStyle = "#52615D";
  context.font = '800 23px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("時間帯の回数", 116, 683);
  context.fillStyle = "#12201E";
  context.font = '900 42px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText(slotTotal
    ? VISIT_LOG_TIME_SLOTS.map((slot) => `${VISIT_LOG_TIME_SLOT_LABELS[slot]} ${summary.slots[slot]}回`).join(" · ")
    : "時間帯の記録なし", 116, 748);

  // 金額は「記録がある月」かつ「金額を表示中」のときだけ載せる。非表示中・未記録の月は金額に一切触れない
  const showCosts = !visitLogCostsHidden() && summary.costCount > 0;
  if (showCosts) {
    drawCanvasRoundedRect(context, 92, 850, 896, 150, 20, "#F2E5C9");
    context.fillStyle = "#52615D";
    context.font = '800 23px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    context.fillText("使った金額", 116, 893);
    context.fillStyle = "#12201E";
    context.font = '900 38px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    context.fillText(`合計 ${formatYen(summary.costTotal)} · 1回あたり平均 ${formatYen(summary.costAverage)}`, 116, 958);
  } else {
    const distinct = new Set(entries.map((log) => log.facilityId)).size;
    const averageSets = (entries.reduce((sum, log) => sum + log.sets, 0) / entries.length).toFixed(1);
    drawCanvasRoundedRect(context, 92, 850, 896, 150, 20, "#EDF4F1");
    context.fillStyle = "#52615D";
    context.font = '800 23px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    context.fillText("記録した施設", 116, 893);
    context.fillStyle = "#12201E";
    context.font = '900 42px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    context.fillText(`${distinct}施設 · 平均 ${averageSets} セット`, 116, 958);
  }

  const perFacility = new Map();
  for (const log of entries) perFacility.set(log.facilityId, (perFacility.get(log.facilityId) || 0) + 1);
  const topEntry = [...perFacility.entries()].sort((a, b) => b[1] - a[1])[0];
  const topFacility = topEntry ? getFacilityById(topEntry[0]) : null;
  if (topFacility) {
    context.fillStyle = "#52615D";
    context.font = '800 22px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    context.fillText("今月の最多訪問", 92, 1085);
    context.fillStyle = "#12201E";
    context.font = '900 32px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    drawCanvasWrappedText(context, `${topFacility.name}（${topEntry[1]}回）`, 92, 1132, 896, 44, 1);
  }

  drawSummaryCardFooter(context);
  return canvasToPngBlob(canvas);
}

// 巡り方診断：記録（押印とサ活ログ）から傾向を最大3文で示す。読み取り専用で、保存処理には触れない。
// 割合ベースの文は母数を確保できた軸だけが出る。金額の軸は金額表示がオフのとき出さない。
function shareWariText(share) {
  if (share >= 0.995) return "すべて";
  return `約${Math.max(1, Math.round(share * 10))}割`;
}

function buildDiagnosis() {
  const entries = getVisitLogEntries();
  const stamps = Object.keys(state.visited).length;
  const basis = Math.max(stamps, entries.length);
  if (!basis) return { basis, remaining: 0, sentences: [] };
  if (basis < 5) return { basis, remaining: 5 - basis, sentences: [] };

  const today = getLocalDateInputValue();
  const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

  // 軸1：よく行く地域（都道府県）。分母は都道府県が特定できた押印数
  let axis1 = null;
  const prefCounts = countVisitedByPrefecture();
  const prefEntries = Object.entries(prefCounts).filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1]);
  const stampedPrefsTotal = prefEntries.reduce((sum, [, count]) => sum + count, 0);
  if (stampedPrefsTotal >= 5 && prefEntries.length) {
    const [topName, topCount] = prefEntries[0];
    const topShare = topCount / stampedPrefsTotal;
    const prefKinds = prefEntries.length;
    if (topShare >= 0.6) {
      axis1 = `${topName}での記録が全体の${shareWariText(topShare)}を占めています。地元エリアを中心に巡る傾向が見られます。`;
    } else if (prefKinds >= 8 && topShare < 0.4) {
      axis1 = `これまで${prefKinds}都道府県に足跡があります。地域を絞らず、広い範囲を巡る傾向が見られます。`;
    } else if (topShare >= 0.4 && prefKinds >= 2 && prefKinds <= 5) {
      const others = prefEntries.slice(1, 3).map(([name]) => name).join("や");
      axis1 = `${topName}を拠点に、${others}にも足を伸ばしています。拠点を持ちながら周辺を開拓していく巡り方のようです。`;
    } else if (prefKinds >= 3 && prefKinds <= 7 && topShare < 0.4) {
      axis1 = `記録は${prefKinds}都道府県に広がっています。一か所に偏らず、少しずつ範囲を広げているようです。`;
    }
  }

  // 軸2：市区町村の広がり。市区町村が特定できる押印が7割以上あるときだけ使う
  let axis2 = null;
  const cityCounts = new Map();
  const citiesByPref = new Map();
  let cityKnown = 0;
  for (const id of Object.keys(state.visited)) {
    const facility = getFacilityById(id);
    if (!facility?.city) continue;
    cityKnown += 1;
    cityCounts.set(facility.city, (cityCounts.get(facility.city) || 0) + 1);
    if (facility.prefecture) {
      if (!citiesByPref.has(facility.prefecture)) citiesByPref.set(facility.prefecture, new Set());
      citiesByPref.get(facility.prefecture).add(facility.city);
    }
  }
  if (stamps > 0 && cityKnown >= 5 && cityKnown / stamps >= 0.7) {
    const topCity = [...cityCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    const topPrefCities = prefEntries.length ? (citiesByPref.get(prefEntries[0][0])?.size || 0) : 0;
    if (topCity && topCity[1] / cityKnown >= 0.5) {
      axis2 = `記録の中心は${topCity[0]}です。同じエリアの施設をじっくり巡る傾向が見られます。`;
    } else if (topPrefCities >= 5) {
      axis2 = `${prefEntries[0][0]}の中でも${topPrefCities}つの市区町村に足跡が広がっています。県内を面で開拓していく巡り方のようです。`;
    } else if (cityCounts.size >= 15) {
      axis2 = `市区町村では${cityCounts.size}か所を踏破しています。点ではなく面で広がっていく記録です。`;
    }
  }

  // 軸3：時間帯。分母は時間帯が選ばれた記録のみ。記録率が半分未満なら軸ごと出さない
  let axis3 = null;
  const slotEntries = entries.filter((log) => VISIT_LOG_TIME_SLOTS.includes(log.timeSlot));
  if (entries.length >= 5 && slotEntries.length >= 3 && slotEntries.length / entries.length >= 0.5) {
    const slotCounts = { morning: 0, daytime: 0, night: 0 };
    for (const log of slotEntries) slotCounts[log.timeSlot] += 1;
    const [topSlot, topSlotCount] = Object.entries(slotCounts).sort((a, b) => b[1] - a[1])[0];
    const topSlotShare = topSlotCount / slotEntries.length;
    if (topSlotShare >= 0.4) {
      if (topSlot === "morning") axis3 = `時間帯を記録した${slotEntries.length}件では、朝が${shareWariText(topSlotShare)}と多めです。朝から動くスタイルの傾向が見られます。`;
      else if (topSlot === "daytime") axis3 = `時間帯を記録した${slotEntries.length}件では、昼が${shareWariText(topSlotShare)}と中心です。日中のすきま時間に組み込む巡り方の傾向が見られます。`;
      else axis3 = `時間帯を記録した${slotEntries.length}件では、夜が${shareWariText(topSlotShare)}と多めです。一日の締めくくりに寄せるスタイルの傾向が見られます。`;
    } else {
      axis3 = "朝・昼・夜に記録が分散しています。時間帯を固定せず、そのときの予定に合わせて巡っているようです。";
    }
  }

  // 軸4：頻度・継続（4-4の始めたては受け皿として最後に回す）
  let axis4 = null;
  let axis4Fallback = null;
  if (entries.length) {
    const dates = [...new Set(entries.map((log) => log.date))].sort();
    const firstDate = dates[0];
    const lastDate = dates[dates.length - 1];
    const spanDays = daysBetween(firstDate, lastDate);
    const recent30 = entries.filter((log) => {
      const age = daysBetween(log.date, today);
      return age >= 0 && age <= 30;
    }).length;
    let restarted = false;
    for (let i = 1; i < dates.length; i++) {
      const gap = daysBetween(dates[i - 1], dates[i]);
      const age = daysBetween(dates[i], today);
      if (gap >= 60 && age >= 0 && age <= 30) restarted = true;
    }
    if (recent30 >= 8) {
      axis4 = `直近1か月で${recent30}件の記録があります。ペースの上がっている時期のようです。`;
    } else if (restarted) {
      axis4 = "少し間隔が空いたあと、最近また記録が増えてきました。再開のタイミングのようです。";
    } else if (spanDays >= 90) {
      const months = spanDays / 30.44;
      const average = entries.length / months;
      if (average >= 2 && average <= 7) {
        axis4 = `記録は${Math.round(months)}か月にわたり、月${Math.round(average)}件ほどのペースが続いています。無理のない周期で続ける巡り方の傾向が見られます。`;
      }
    }
    if (!axis4 && (entries.length < 5 || spanDays < 31)) {
      axis4Fallback = "記録は始まったばかりです。これから巡り方が形になっていく段階です。";
    }
  }

  // 軸5：金額。金額表示がオフのとき、記録率が半分未満のとき、母数が3件未満のときは出さない
  let axis5 = null;
  if (!visitLogCostsHidden() && entries.length >= 5) {
    const costEntries = entries.filter((log) => visitLogCostTotal(log) !== null);
    if (costEntries.length >= 3 && costEntries.length / entries.length >= 0.5) {
      const sums = { admission: 0, food: 0, other: 0 };
      for (const log of costEntries) {
        for (const key of VISIT_LOG_COST_KEYS) sums[key] += Number(log.costs[key]) || 0;
      }
      const total = sums.admission + sums.food + sums.other;
      if (total > 0) {
        const average = total / costEntries.length;
        if (sums.admission / total >= 0.8) {
          axis5 = `金額を記録した${costEntries.length}件では、1回あたり平均${formatYen(average)}ほどで、中心は入館料です。シンプルに通う傾向が見られます。`;
        } else if ((sums.food + sums.other) / total >= 0.25) {
          axis5 = "入館料に加えて、飲食などの支出も記録されています。施設での滞在全体を楽しむ巡り方の傾向が見られます。";
        } else {
          axis5 = `金額を記録した${costEntries.length}件では、1回あたり平均${formatYen(average)}ほどです。極端に寄らない金額感の記録が続いています。`;
        }
      }
    }
  }

  // 軸6：セット数とサウナ時間（6-4の標準型は受け皿として最後に回す）
  let axis6 = null;
  let axis6Fallback = null;
  if (entries.length >= 5) {
    const averageSets = entries.reduce((sum, log) => sum + (Number(log.sets) || 0), 0) / entries.length;
    const averageMinutes = entries.reduce((sum, log) => sum + (Number(log.saunaMinutes) || 0), 0) / entries.length;
    if (averageSets >= 3.5) {
      axis6 = `1回あたりの平均セット数は${averageSets.toFixed(1)}セットと多めです。1回の訪問でしっかり入る傾向が見られます。`;
    } else if (averageSets <= 2.5 && averageMinutes <= 7) {
      axis6 = `1回あたりの平均セット数は${averageSets.toFixed(1)}セットで、サウナ時間も短めです。短時間で切り上げる軽快な巡り方の傾向が見られます。`;
    } else if (averageMinutes >= 12) {
      axis6 = `サウナ時間は1セット平均${Math.round(averageMinutes)}分と長めです。時間をかけて過ごす滞在型の傾向が見られます。`;
    } else {
      axis6Fallback = "セット数・サウナ時間とも平均的な範囲で記録が続いています。安定した入り方の傾向が見られます。";
    }
  }

  // 軸7：リピートと新規開拓（サ活ログの施設別件数から）
  let axis7 = null;
  if (entries.length >= 5) {
    const perFacility = new Map();
    for (const log of entries) perFacility.set(log.facilityId, (perFacility.get(log.facilityId) || 0) + 1);
    const distinct = perFacility.size;
    const repeatShare = (entries.length - distinct) / entries.length;
    if (repeatShare >= 0.5) {
      const [topId, topCount] = [...perFacility.entries()].sort((a, b) => b[1] - a[1])[0];
      const facility = getFacilityById(topId);
      if (facility) axis7 = `同じ施設への再訪が多めです。最多は${facility.name}で${topCount}回。気に入った施設を軸にする巡り方の傾向が見られます。`;
    } else if (distinct / entries.length >= 0.7) {
      axis7 = "初めての施設の割合が高めです。まだ行っていない施設を次々に開拓する巡り方の傾向が見られます。";
    } else {
      axis7 = "再訪と新しい施設の開拓が半々ほどです。軸を持ちながら範囲も広げる巡り方のようです。";
    }
  }

  // 軸8：曜日（受け皿は置かない）
  let axis8 = null;
  if (entries.length >= 5) {
    let weekend = 0;
    for (const log of entries) {
      const [y, m, d] = log.date.split("-").map(Number);
      const day = new Date(y, m - 1, d).getDay();
      if (day === 0 || day === 6) weekend += 1;
    }
    const weekendShare = weekend / entries.length;
    if (weekendShare >= 0.5) {
      axis8 = `記録は土日が${shareWariText(weekendShare)}と多めです。週末にまとめて巡る傾向が見られます。`;
    } else if (1 - weekendShare >= 0.7) {
      axis8 = "平日の記録が中心です。日常の流れの中に組み込んだ巡り方の傾向が見られます。";
    }
  }

  // 組み合わせ：地域 → 時間帯または頻度 → セット数または金額 → 市区町村・リピート・曜日の順に最大3文
  const ordered = [
    axis1,
    axis3 || axis4,
    axis6 || axis5,
    axis2,
    axis7,
    axis8,
    axis3 ? axis4 : null,
    axis6 ? axis5 : null,
    axis4Fallback,
    axis6Fallback,
  ].filter(Boolean);
  return { basis, remaining: 0, sentences: ordered.slice(0, 3) };
}

function renderDiagnosis() {
  if (!el.diagnosisPanel) return;
  const { basis, remaining, sentences } = buildDiagnosis();
  if (!basis) {
    el.diagnosisPanel.innerHTML = "";
    el.diagnosisPanel.hidden = true;
    return;
  }
  el.diagnosisPanel.hidden = false;
  const head = `<div class="panel-head"><div><p class="eyebrow">DIAGNOSIS</p><h3>巡り方診断</h3></div></div>`;
  if (!sentences.length) {
    el.diagnosisPanel.innerHTML = `${head}<p class="diagnosis-lead">${remaining
      ? `あと${remaining}件の記録で、あなたの巡り方の傾向が見られるようになります（現在の記録は${basis}件）。施設への押印やサ活ログを残してみてください。`
      : `現在の記録は${basis}件です。もう少し記録がたまると、巡り方の傾向がはっきりしてきます。`}</p>`;
    return;
  }
  const costNote = visitLogCostsHidden()
    ? `<p class="diagnosis-note">金額は非表示中のため、金額の傾向は診断に含めていません。</p>`
    : "";
  el.diagnosisPanel.innerHTML = `
    ${head}
    <p class="diagnosis-note">あなたの記録の傾向から読み取った目安です。記録が増えると内容も変わります。</p>
    <ul class="diagnosis-list">${sentences.map((sentence) => `<li>${escapeHtml(sentence)}</li>`).join("")}</ul>
    ${costNote}`;
}

async function createVisitLogShareImage(facility, log) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas-unavailable");
  const headerImage = await loadCanvasImage(new URL("/assets/saincho-header-ritual.webp", location.origin).href).catch(() => null);
  const appIcon = await loadCanvasImage(new URL("/icons/saincho-icon-1024.png", location.origin).href).catch(() => null);

  context.fillStyle = "#F2EBDD";
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (headerImage) drawCanvasImageCover(context, headerImage, 0, 0, 1080, 300);
  else {
    context.fillStyle = "#122421";
    context.fillRect(0, 0, 1080, 300);
  }
  context.fillStyle = "rgba(7, 17, 15, 0.62)";
  context.fillRect(0, 0, 1080, 300);

  if (appIcon) {
    drawCanvasRoundedRect(context, 56, 54, 124, 124, 24, "#FFF9EE");
    context.drawImage(appIcon, 64, 62, 108, 108);
  }
  context.fillStyle = "#FFFFFF";
  context.font = '800 30px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("SAUNA STAMP RALLY", 210, 94);
  context.font = '900 62px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("サ印帳", 208, 166);
  context.fillStyle = "#F5D661";
  context.font = '800 26px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("サ活の余韻を、一枚に。", 208, 214);

  drawCanvasRoundedRect(context, 46, 258, 988, 1018, 30, "#FFFDF8");
  context.fillStyle = "#D9402E";
  context.font = '900 24px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("SAUNA LOG", 92, 322);
  context.fillStyle = "#12201E";
  context.font = '900 52px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  const facilityBottom = drawCanvasWrappedText(context, facility.name, 92, 392, 620, 66, 2);
  context.fillStyle = "#5C6965";
  context.font = '750 28px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  const area = [facility.prefecture, facility.city].filter(Boolean).join(" / ");
  context.fillText(area || "サウナ記録", 92, facilityBottom + 46);
  context.fillText(formatVisitLogDate(log.date), 92, facilityBottom + 90);

  const sealX = 818;
  const sealY = facilityBottom + 62;
  context.strokeStyle = "#D9402E";
  context.lineWidth = 12;
  context.beginPath();
  context.arc(sealX, sealY, 84, 0, Math.PI * 2);
  context.stroke();
  context.setLineDash([12, 10]);
  context.lineWidth = 4;
  context.beginPath();
  context.arc(sealX, sealY, 65, 0, Math.PI * 2);
  context.stroke();
  context.setLineDash([]);
  context.fillStyle = "#D9402E";
  context.font = '900 48px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.textAlign = "center";
  context.fillText(String(log.sets), sealX, sealY + 8);
  context.font = '800 19px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("SETS", sealX, sealY + 39);
  context.textAlign = "left";

  const metricsY = Math.max(620, facilityBottom + 190);
  const metrics = [
    ["サウナ", `${log.saunaMinutes}分`],
    ["水風呂", `${log.waterMinutes}分`],
    ["休憩", `${log.restMinutes}分`],
  ];
  metrics.forEach(([label, value], index) => {
    const x = 92 + index * 300;
    drawCanvasRoundedRect(context, x, metricsY, 276, 150, 20, index === 0 ? "#E64A37" : index === 1 ? "#DFF2EF" : "#F2E5C9");
    context.fillStyle = index === 0 ? "#FFFFFF" : "#52615D";
    context.font = '800 23px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    context.fillText(label, x + 24, metricsY + 43);
    context.fillStyle = index === 0 ? "#FFFFFF" : "#12201E";
    context.font = '900 46px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    context.fillText(value, x + 24, metricsY + 108);
  });

  const feelingY = metricsY + 206;
  context.fillStyle = "#52615D";
  context.font = '800 24px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("今日の体感", 92, feelingY);
  context.fillStyle = "#D6A719";
  context.font = '900 50px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText(`${"★".repeat(log.feeling)}${"☆".repeat(5 - log.feeling)}`, 92, feelingY + 62);

  const noteY = feelingY + 118;
  drawCanvasRoundedRect(context, 92, noteY, 876, 190, 22, "#EDF4F1");
  context.fillStyle = "#007F77";
  context.font = '900 22px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("TODAY'S NOTE", 120, noteY + 42);
  context.fillStyle = "#12201E";
  context.font = '750 30px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  drawCanvasWrappedText(context, log.note || "今日のコンディションを記録しました。", 120, noteY + 92, 816, 44, 2);

  context.fillStyle = "#52615D";
  context.font = '700 22px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("自分に合う入り方を、次の一湯へ。", 92, 1220);
  context.fillStyle = "#007F77";
  context.font = '800 22px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  context.fillText("saincho.jp", 92, 1252);

  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("canvas-encode-failed")), "image/png", 0.92));
}

function drawCanvasRoundedRect(context, x, y, width, height, radius, fillStyle) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
  context.fillStyle = fillStyle;
  context.fill();
}

function drawCanvasWrappedText(context, text, x, y, maxWidth, lineHeight, maxLines) {
  const units = String(text || "").match(/[A-Za-z0-9][A-Za-z0-9＆&.\-]*|./gu) || [];
  const lines = [];
  let line = "";
  const lineStartProhibited = /^[、。，．・：；？！!?)）］｝」』】〉》〕〙〗〟’”]$/u;
  units.forEach((unit) => {
    const candidate = line + unit;
    if (line && context.measureText(candidate).width > maxWidth) {
      if (lineStartProhibited.test(unit)) {
        lines.push(candidate);
        line = "";
      } else {
        lines.push(line.trimEnd());
        line = unit.trimStart();
      }
    } else {
      line = candidate;
    }
  });
  if (line) lines.push(line.trimEnd());
  const visible = lines.slice(0, maxLines);
  if (lines.length > maxLines && visible.length) {
    let last = visible[visible.length - 1];
    while (last && context.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    visible[visible.length - 1] = `${last}…`;
  }
  visible.forEach((value, index) => context.fillText(value, x, y + index * lineHeight));
  return y + Math.max(0, visible.length - 1) * lineHeight;
}

function drawCanvasImageCover(context, image, x, y, width, height) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  const sourceX = (image.naturalWidth - sourceWidth) / 2;
  const sourceY = (image.naturalHeight - sourceHeight) / 2;
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
}

function loadCanvasImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

function buildVisitLogShareFileName(facility, log) {
  const safeName = facility.name.normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "sauna";
  return `saincho-${log.date}-${safeName}.png`;
}

function formatVisitLogDate(value) {
  const [year, month, day] = String(value || "").split("-");
  return year && month && day ? `${year}年${Number(month)}月${Number(day)}日` : value;
}


function renderReviewList(facility) {
  const reviews = getFacilityReviews(facility.id);
  const waiting = !IS_STATIC_LOCAL_PREVIEW && !facilityReviewLoadedIds.has(facility.id) && reviewsConfigured !== false;
  return `${reviews.map(review => renderReviewCard(facility, review)).join("")}${reviewsConfigured === false
    ? `<p class="review-empty" role="status">口コミを取得できませんでした。入力内容は保持しています。</p><button class="secondary-button" type="button" data-action="retry-reviews" data-id="${escapeAttr(facility.id)}">口コミを再取得</button>`
    : waiting ? `<p class="review-empty" role="status">口コミを読み込んでいます。</p>`
    : reviews.length ? "" : `<p class="review-empty">まだ口コミはありません。最初の感想を残しませんか。</p>`}`;
}

function focusFacilityReviews(facility) {
  showFacilityDetailTab(facility, "reviews", { focus: true });
}

function renderReviewCard(facility, review) {
  const owned = review.owned || (review.clientId && review.clientId === profile.id);
  return `
    <article class="review-card">
      <div>
        <strong>${"★".repeat(Math.max(1, Math.min(5, Number(review.rating) || 5)))}</strong>
        <span>${escapeHtml(review.nickname || "匿名サウナー")} / ${escapeHtml(formatDate(review.createdAt) || "投稿日不明")}</span>
      </div>
      <p>${escapeHtml(review.text)}</p>
      ${String(review.id).startsWith("local-") ? `<small>この端末のみの記録・未公開</small>` : `<div class="review-stamp-row"><button class="sorena-stamp-button${review.stamped ? " is-stamped" : ""}" type="button" data-action="stamp-review" data-id="${escapeAttr(facility.id)}" data-review-id="${escapeAttr(review.id)}" aria-pressed="${review.stamped ? "true" : "false"}">それな${review.stamps ? ` <span>${review.stamps}</span>` : ""}</button><small>共感したら「それな」のハンコを押せます</small></div>`}
      ${owned ? `<button class="tiny-undo-button" type="button" data-action="delete-review" data-id="${escapeAttr(facility.id)}" data-review-id="${escapeAttr(review.id)}">削除</button>` : ""}
    </article>
  `;
}

const RECENT_VIEWS_KEY = "saincho-recent-views-v1";

function loadRecentViews() {
  try { return parseRecentViews(localStorage.getItem(RECENT_VIEWS_KEY)); } catch { return []; }
}

function recordRecentView(facilityId) {
  try {
    const next = pushRecentView(loadRecentViews(), facilityId, new Date().toISOString());
    localStorage.setItem(RECENT_VIEWS_KEY, JSON.stringify(next));
  } catch { /* 保存できない環境では履歴なしで続行 */ }
}

function renderRecentViews() {
  if (!el.recentViewsPanel || !el.recentViewsList) return;
  const byId = new Map(getFacilities({ includeFitness: true }).map((facility) => [facility.id, facility]));
  const entries = loadRecentViews().map((entry) => ({ entry, facility: byId.get(entry.id) })).filter(({ facility }) => facility).slice(0, 10);
  el.recentViewsPanel.hidden = !entries.length;
  if (!entries.length) return;
  el.recentViewsList.innerHTML = entries.map(({ entry, facility }) => `
    <article class="favorite-row">
      <div>
        <strong><a class="facility-title-link" href="${escapeAttr(getFacilityDetailPath(facility))}">${escapeHtml(facility.name)}</a></strong>
        <span>${escapeHtml(getFacilityAreaLabel(facility))} ・ ${escapeHtml(formatMonthDay(localDateKey(entry.at)))}</span>
      </div>
    </article>`).join("");
}

function renderStats() {
  renderYearCardEntry();
  renderMyGoal();
  renderRecentViews();
  renderSaunaCalendar();
  const visitedTotal = Object.keys(state.visited).length;
  const prefectureTotal = Object.keys(countVisitedByPrefecture()).length;
  const wishlistTotal = Object.keys(state.wishlist).length;
  const masteredTotal = getMasteredPrefectures().length;
  const currentTitle = getCurrentTitle(visitedTotal).title;

  el.statsGrid.innerHTML = [
    ["押印", `${visitedTotal}`, "stat-passport", ""],
    ["訪問県", `${prefectureTotal}`, "scroll-panel", "japanProgressPanel"],
    ["行きたい", `${wishlistTotal}`, "scroll-panel", "wishlistPanel"],
    ["称号", currentTitle, "stat-passport", ""],
  ].map(([label, value, action, target]) => `
    <button class="stat-box ${label === "称号" ? "stat-box-title" : ""}" type="button" data-action="${action}"${target ? ` data-target="${target}"` : ""} aria-label="${label}の詳細へ">
      <span>${label}</span>
      <strong>${value}</strong>
    </button>
  `).join("");

  const countsByPref = countVisitedByPrefecture();
  const candidatesByPref = countEligibleFacilitiesByPrefecture();
  el.prefBoard.innerHTML = PREFECTURES.map((pref) => {
    const count = countsByPref[pref.name] || 0;
    const candidateCount = candidatesByPref[pref.name] || 0;
    const badge = candidateCount > 0 && count >= candidateCount
      ? "マスター"
      : candidateCount > 0 && count * 2 >= candidateCount
        ? `準マスター / あと${Math.max(0, candidateCount - count)}`
        : `あと${Math.max(0, candidateCount - count)}`;
    return `
      <button class="pref-progress" type="button" data-prefecture="${escapeAttr(pref.name)}">
        <strong>${escapeHtml(shortPrefName(pref.name))}</strong>
        <span>${[`${count}/${candidateCount}湯`, ...badge.split(" / ")].map((part, index, parts) => `<span class="pp-chunk">${escapeHtml(part)}${index < parts.length - 1 ? " /" : ""}</span>`).join(" ")}</span>
      </button>
    `;
  }).join("");
  el.prefBoard.insertAdjacentHTML("afterbegin", `
    <button class="pref-progress pref-progress-master" type="button" data-prefecture="全国">
      <strong>県マスター</strong>
      <span>${masteredTotal}/${PREFECTURES.length}県</span>
    </button>
  `);
  renderJapanMap();
  renderLeaderboard();
  renderFavoritesPanel();
  renderWishlistPanel();
  renderPromotionCopyGrid();
}

async function renderJapanMap() {
  if (!el.japanMap) return;
  if (!japanMapMarkup) {
    el.japanMap.innerHTML = `<div class="map-loading"><span class="loading-spinner" aria-hidden="true"></span><strong>日本地図を読み込み中</strong></div>`;
    try {
      const response = await fetch(JAPAN_MAP_URL);
      if (!response.ok) throw new Error("map-load-failed");
      japanMapMarkup = await response.text();
    } catch {
      el.japanMap.innerHTML = `<div class="community-empty"><strong>地図を読み込めませんでした</strong><span>下の県一覧は引き続き利用できます。</span></div>`;
      return;
    }
  }
  if (activeView !== "Stats") return;
  el.japanMap.innerHTML = japanMapMarkup;
  const countsByPref = countVisitedByPrefecture();
  const candidatesByPref = countEligibleFacilitiesByPrefecture();
  el.japanMap.querySelectorAll(".prefecture[data-code]").forEach((node) => {
    const pref = PREFECTURES[Number(node.dataset.code) - 1];
    if (!pref) return;
    const visited = countsByPref[pref.name] || 0;
    const total = candidatesByPref[pref.name] || 0;
    const ratio = total ? visited / total : 0;
    const level = ratio >= 1 ? 3 : ratio >= 0.5 ? 2 : ratio > 0 ? 1 : 0;
    node.classList.add(`map-progress-${level}`);
    node.setAttribute("role", "button");
    node.setAttribute("tabindex", "0");
    node.setAttribute("aria-label", `${pref.name} ${visited}/${total}湯${level === 3 ? " マスター" : level === 2 ? " 準マスター" : ""}`);
    const title = node.querySelector("title") || document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = `${pref.name} ${visited}/${total}湯`;
    if (!title.parentNode) node.prepend(title);
  });
}

// 都道府県制覇ビュー（第1段階）：押印のある都道府県をタイルマップで塗り、県ごとの訪問数を並べる。
// state.visited は読み取り専用で使い、保存データの形式には一切触らない。
// 升の配置はホームの制覇マップ（renderTileMap）と同一にして、利用者が覚えた並びを変えない。
const CONQUEST_TILE_LAYOUT = [["北海道",12,0],["青森",12,1],["秋田",11,2],["岩手",12,2],["山形",11,3],["宮城",12,3],["石川",8,4],["富山",9,4],["新潟",10,4],["福島",11,4],["島根",3,5],["鳥取",4,5],["兵庫",5,5],["京都",6,5],["福井",7,5],["岐阜",8,5],["長野",9,5],["群馬",10,5],["栃木",11,5],["茨城",12,5],["山口",2,6],["広島",3,6],["岡山",4,6],["大阪",5,6],["奈良",6,6],["滋賀",7,6],["愛知",8,6],["山梨",9,6],["埼玉",10,6],["東京",11,6],["千葉",12,6],["佐賀",1,7],["福岡",2,7],["愛媛",3,7],["香川",4,7],["和歌山",5,7],["三重",6,7],["静岡",8,7],["神奈川",10,7],["長崎",0,8],["熊本",1,8],["大分",2,8],["高知",3,8],["徳島",4,8],["鹿児島",1,9],["宮崎",2,9],["沖縄",0,10]];

function renderConquest() {
  if (!el.conquestSummary || !el.conquestMap || !el.conquestList) return;
  const visitedTotal = Object.keys(state.visited).length;
  const countsByPref = countVisitedByPrefecture();
  const candidatesByPref = countEligibleFacilitiesByPrefecture();
  const wishlistPrefs = new Set();
  for (const id of Object.keys(state.wishlist || {})) {
    const facility = getFacilityById(id);
    if (facility?.prefecture) wishlistPrefs.add(facility.prefecture);
  }
  const visitedPrefCount = PREFECTURES.filter((pref) => (countsByPref[pref.name] || 0) > 0).length;

  el.conquestSummary.innerHTML = `
    <div class="conquest-stat">
      <span>塗った都道府県</span>
      <strong>${visitedPrefCount}<small> / 47</small></strong>
    </div>
    <div class="conquest-stat">
      <span>記録したサウナ</span>
      <strong>${visitedTotal}<small> 件</small></strong>
    </div>`;

  const grid = new Map(CONQUEST_TILE_LAYOUT.map(([name, x, y]) => [`${x},${y}`, name]));
  let html = "";
  for (let y = 0; y <= 10; y++) {
    for (let x = 0; x < 13; x++) {
      const name = grid.get(`${x},${y}`);
      if (!name) { html += `<span class="conquest-tile conquest-tile-empty" aria-hidden="true"></span>`; continue; }
      // 升は短い県名（「東京」）、集計は施設の正式名（「東京都」）で数えているため、正式名に直して照合する（renderTileMap と同じ扱い）
      const fullName = tilePrefectureName(name);
      const count = countsByPref[fullName] || 0;
      const cls = count > 0 ? "conquest-tile-stamped" : wishlistPrefs.has(fullName) ? "conquest-tile-wishlist" : "conquest-tile-unvisited";
      const label = count > 0 ? `訪問済み ${count}件` : cls === "conquest-tile-wishlist" ? "行きたい施設がある" : "未訪問";
      html += `<span class="conquest-tile ${cls}" title="${escapeAttr(fullName)}：${label}"><span class="conquest-tile-name-full">${escapeHtml(name)}</span><span class="conquest-tile-name-short" aria-hidden="true">${escapeHtml(name[0])}</span>${count > 0 ? `<span class="conquest-tile-count">${count}</span>` : ""}</span>`;
    }
  }
  el.conquestMap.innerHTML = html;
  el.conquestMap.setAttribute("aria-label", `制覇マップ：47都道府県のうち${visitedPrefCount}都道府県で押印済み、記録したサウナは${visitedTotal}件`);

  el.conquestList.innerHTML = PREFECTURES.map((pref) => {
    const count = countsByPref[pref.name] || 0;
    const total = candidatesByPref[pref.name] || 0;
    return `
      <button class="conquest-row${count > 0 ? " conquest-row-visited" : ""}" type="button" data-conquest-prefecture="${escapeAttr(pref.name)}">
        <strong>${escapeHtml(pref.name)}</strong>
        <span>${count > 0 ? `訪問済み ${count}件` : "未訪問"}<span class="conquest-row-total">（対象 ${total}件）</span></span>
      </button>`;
  }).join("");
}

// ピン地図（/map/）: 座標のある施設を Leaflet + OpenStreetMap で表示する。
// Leaflet は地図ビューを初めて開いたときだけ CDN から読み込む（初期表示を重くしない）。
const LEAFLET_CSS_URL = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS_URL = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js";
let leafletLoadPromise = null;
let pinMap = null;
let pinMapLayer = null;
let pinMapSignature = "";

function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletLoadPromise) return leafletLoadPromise;
  leafletLoadPromise = new Promise((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = LEAFLET_CSS_URL;
    css.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
    css.crossOrigin = "";
    document.head.appendChild(css);
    const script = document.createElement("script");
    script.src = LEAFLET_JS_URL;
    script.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
    script.crossOrigin = "";
    script.onload = () => (window.L ? resolve(window.L) : reject(new Error("leaflet-missing")));
    script.onerror = () => {
      leafletLoadPromise = null;
      reject(new Error("leaflet-load-failed"));
    };
    document.head.appendChild(script);
  });
  return leafletLoadPromise;
}

function getPinMapFacilities() {
  return getFacilities().filter((facility) => {
    const lat = Number(facility.lat);
    const lng = Number(facility.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 20 && lat <= 46 && lng >= 122 && lng <= 154;
  });
}

async function renderPinMap() {
  const canvas = document.querySelector("#pinMapCanvas");
  const status = document.querySelector("#pinMapStatus");
  const count = document.querySelector("#pinMapCount");
  const fallback = document.querySelector("#pinMapFallback");
  if (!canvas) return;
  const facilities = getPinMapFacilities();
  if (count) count.textContent = `${facilities.length.toLocaleString("ja-JP")}件`;
  let L;
  try {
    L = await loadLeaflet();
  } catch {
    if (status) status.textContent = "地図を読み込めませんでした。";
    if (fallback) fallback.hidden = false;
    return;
  }
  if (activeView !== "Map") return;
  if (fallback) fallback.hidden = true;
  const styles = getComputedStyle(document.documentElement);
  const visitedColor = styles.getPropertyValue("--accent").trim() || "#b73528";
  const wishlistColor = styles.getPropertyValue("--gold").trim() || "#f0c84b";
  const plainColor = styles.getPropertyValue("--primary").trim() || "#006d64";
  const colorFor = (facility) => (state.visited[facility.id] ? visitedColor : state.wishlist[facility.id] ? wishlistColor : plainColor);
  if (!pinMap) {
    pinMap = L.map(canvas, { renderer: L.canvas(), scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; <a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\" rel=\"noreferrer\">OpenStreetMap</a> contributors",
      maxZoom: 18,
    }).addTo(pinMap);
    pinMapLayer = L.layerGroup().addTo(pinMap);
    pinMap.on("popupopen", (event) => {
      const button = event.popup.getElement()?.querySelector("[data-pin-facility]");
      if (!button) return;
      button.addEventListener("click", () => {
        const facility = getFacilityById(button.dataset.pinFacility);
        if (facility) openFacilityDetail(facility);
      });
    });
    if (facilities.length) {
      pinMap.fitBounds(L.latLngBounds(facilities.map((facility) => [Number(facility.lat), Number(facility.lng)])), { padding: [12, 12] });
    } else {
      pinMap.setView([37.5, 138.0], 5);
    }
  }
  requestAnimationFrame(() => pinMap?.invalidateSize());
  // 訪問・行きたいの状態が変わったときだけピンを作り直す（renderAll のたびに全件再構築しない）
  const signature = `${facilities.length}:${Object.keys(state.visited).length}:${Object.keys(state.wishlist).length}`;
  if (signature === pinMapSignature) {
    if (status) status.hidden = true;
    return;
  }
  pinMapSignature = signature;
  pinMapLayer.clearLayers();
  for (const facility of facilities) {
    const approx = facility.geoLevel === "oaza";
    const color = colorFor(facility);
    const marker = L.circleMarker([Number(facility.lat), Number(facility.lng)], {
      radius: approx ? 5 : 4,
      color,
      weight: approx ? 1 : 1.5,
      opacity: approx ? 0.55 : 0.9,
      fillColor: color,
      fillOpacity: approx ? 0.25 : 0.75,
    });
    marker.bindPopup(`
      <div class="pin-popup">
        <strong>${escapeHtml(facility.name)}</strong>
        <span>${escapeHtml(getFacilityAreaLabel(facility) || facility.prefecture || "")}</span>
        ${state.visited[facility.id] ? "<em>訪問済み</em>" : state.wishlist[facility.id] ? "<em>行きたい</em>" : ""}
        ${approx ? "<em>おおよその位置</em>" : ""}
        <button class="secondary-button pin-popup-button" type="button" data-pin-facility="${escapeAttr(facility.id)}">施設ページを見る</button>
      </div>`);
    marker.addTo(pinMapLayer);
  }
  if (status) status.hidden = true;
}

function renderPromotionCopyGrid() {
  if (!el.promotionCopyGrid) return;
  el.promotionCopyGrid.innerHTML = PROMOTION_COPY_OPTIONS.map((item, index) => `
    <button class="promotion-copy-card" type="button" data-app-action="copy-promo" data-copy-index="${index}">
      <span>${escapeHtml(item.label)}</span>
      <strong>${escapeHtml(item.text)}</strong>
    </button>
  `).join("");
}

function renderProfilePanel() {
  el.profileNickname.value = profile.nickname || "";
  el.profileEmail.value = profile.email || "";
  if (el.profileShareStamps) el.profileShareStamps.checked = profile.shareStamps === true;
  el.profileStatus.textContent = isProfileComplete() ? "端末に保存済み" : "未登録";
}

function renderLeaderboard() {
  const visitedTotal = Object.keys(state.visited).length;
  const ownEntry = leaderboardEntries.find(entry => entry.id === profile.id);
  const publicStamps = ownEntry?.stamps ?? 0;
  const entries = mergeRankingEntries(leaderboardEntries, null);
  const sorted = [...entries]
    .sort((a, b) => b.stamps - a.stamps || a.nickname.localeCompare(b.nickname, "ja"))
    .slice(0, 10);
  const ownRank = ownEntry ? sorted.findIndex((entry) => entry.id === profile.id) + 1 : 0;
  const topTenEdge = sorted.length >= 10 ? sorted[9] : null;
  const gapToTopTen = topTenEdge && !ownRank ? Math.max(1, topTenEdge.stamps - visitedTotal + 1) : 0;

  if (!isProfileComplete()) {
    el.leaderboardSummary.textContent = "登録すると上位10名ランキングに同期されます。メールは表示されません。";
  } else if (rankingConfigured) {
    el.leaderboardSummary.textContent = ownRank > 1
      ? `あなたは${ownRank}位。${publicStamps}湯の記録を公開中です。`
      : ownRank === 1
        ? `あなたは1位。${publicStamps}湯の記録を公開中です。`
        : gapToTopTen
          ? `上位10名まであと${gapToTopTen}湯。${visitedTotal}湯で追走中です。`
          : "公開ランキングの上位10名にあなたの記録はありません。";
  } else {
    el.leaderboardSummary.textContent = rankingLastError || "ランキングを確認しています。登録内容は端末内に保存されます。";
  }

  if (!sorted.length) {
    el.leaderboardList.innerHTML = `<div class="leaderboard-empty">最初の参加者を待っています。</div>`;
  } else {
    el.leaderboardList.innerHTML = sorted.map((entry, index) => `
      <article class="leaderboard-row ${entry.id === profile.id ? "is-you" : ""} ${index < 3 ? `is-top-${index + 1}` : ""}">
        <strong>${index + 1}</strong>
        <div>
          <span>${escapeHtml(entry.nickname)}</span>
          <em>${escapeHtml(entry.title)}</em>
          ${entry.shareStamps ? `<button class="leaderboard-facilities-button" type="button" data-ranking-facilities="${escapeAttr(entry.id)}">押印した施設を見る</button>` : ""}
        </div>
        <b>${entry.stamps}湯</b>
      </article>
    `).join("");
  }
  el.leaderboardUpdatedAt.textContent = rankingConfigured
    ? `表示中は30秒ごとに確認${rankingUpdatedAt ? ` / 取得 ${formatDateTime(rankingUpdatedAt)}` : ""}`
    : "通信状態を確認して「更新」から再試行できます。";
  if (el.profileFeedback) {
    el.profileFeedback.textContent = rankingSaving ? "ランキングに送信しています…" : rankingLastError || (isProfileComplete() ? "登録内容はこの端末に保存されています。別端末への引き継ぎには対応していません。" : "ニックネームとメールで参加できます。");
    // 公開範囲の説明は直上の #profileVisibility に1回だけ出す（同じ内容が2回続いていた。2026-11-19 独立監査2 中-6）
    el.profileFeedback.classList.toggle("is-error", Boolean(rankingLastError));
  }
  el.profileForm.querySelector('[type="submit"]').disabled = rankingSaving;
  el.profileStatus.textContent = rankingSaving ? "送信中" : isProfileComplete() ? (rankingLastError ? "再送信が必要" : "端末に保存済み") : "未登録";
}

function renderShopPanel() {
  el.shopGrid.innerHTML = PRODUCT_RECOMMENDATIONS.map((item) => renderGearCard(item, "compact")).join("");
}

function renderGearPage() {
  const categories = ["すべて", ...uniqueStrings(GEAR_PRODUCTS.map((item) => item.category))];
  if (!categories.includes(selectedGearCategory)) selectedGearCategory = "すべて";
  const products = selectedGearCategory === "すべて"
    ? GEAR_PRODUCTS
    : GEAR_PRODUCTS.filter((item) => item.category === selectedGearCategory);

  el.gearCount.textContent = `${products.length}/${GEAR_PRODUCTS.length}件`;
  el.gearCategoryStrip.innerHTML = categories.map((category) => `
    <button class="pref-chip ${selectedGearCategory === category ? "pref-chip-active" : ""}" type="button" data-gear-category="${escapeAttr(category)}">
      ${escapeHtml(category)}
    </button>
  `).join("");
  el.gearGrid.innerHTML = products.map((item) => renderGearCard(item, "full")).join("");
}

function renderStayPage() {
  if (!el.stayGrid) return;
  const prefectures = ["全国", ...uniqueStrings(SAUNA_STAY_LINKS.map((item) => item.prefecture).filter((name) => name && name !== "全国"))];
  if (!prefectures.includes(selectedStayPrefecture)) selectedStayPrefecture = "全国";
  const stays = selectedStayPrefecture === "全国"
    ? SAUNA_STAY_LINKS
    : SAUNA_STAY_LINKS.filter((item) => item.prefecture === selectedStayPrefecture);
  el.stayCount.textContent = `${stays.length}/${SAUNA_STAY_LINKS.length}件`;
  el.stayPrefStrip.innerHTML = prefectures.map((prefecture) => `
    <button class="pref-chip ${selectedStayPrefecture === prefecture ? "pref-chip-active" : ""}" type="button" data-stay-prefecture="${escapeAttr(prefecture)}">
      ${escapeHtml(prefecture)}
    </button>
  `).join("");
  el.stayGrid.innerHTML = stays.map((item) => `
    <article class="stay-card">
      <span>${escapeHtml(item.label)} / ${escapeHtml(item.prefecture || "全国")}</span>
      <h3>${escapeHtml(item.title)}</h3>
      <strong>${escapeHtml([item.prefecture, item.area].filter(Boolean).join(" / "))}</strong>
      <p>${escapeHtml(item.note)}</p>
      <a href="${escapeAttr(item.url)}" target="_blank" rel="noreferrer">掲載ページを見る</a>
    </article>
  `).join("");
}

function renderContactPage() {
  if (!el.businessPlanGrid || !el.contactTypeGrid) return;
  el.businessPlanGrid.innerHTML = BUSINESS_PLANS.map((plan) => `
    <article class="business-plan-card">
      <span>${escapeHtml(plan.badge)}</span>
      <h3>${escapeHtml(plan.name)}</h3>
      <strong>${escapeHtml(plan.price)}</strong>
      <p>${escapeHtml(plan.detail)}</p>
      <em>${escapeHtml(plan.target)}</em>
      ${plan.paymentUrl
        ? `<a class="business-payment-button" href="${escapeAttr(plan.paymentUrl)}" target="_blank" rel="nofollow sponsored noreferrer">カードで申し込む</a>`
        : `<button class="business-payment-button business-payment-button-inquiry" type="button" data-action="contact-plan" data-plan-name="${escapeAttr(plan.name)}">問い合わせる</button>`}
    </article>
  `).join("");
  if (el.businessValueGrid) {
    el.businessValueGrid.innerHTML = BUSINESS_VALUE_POINTS.map((item) => `
      <article class="business-value-card">
        <span>${escapeHtml(item.label)}</span>
        <strong>${escapeHtml(item.title)}</strong>
        <p>${escapeHtml(item.text)}</p>
      </article>
    `).join("");
  }
  el.contactTypeGrid.innerHTML = CONTACT_TYPES.map((type, index) => `
    <label class="contact-choice">
      <input type="radio" name="type" value="${escapeAttr(type)}" ${index === 0 ? "checked" : ""} />
      <span>${escapeHtml(type)}</span>
    </label>
  `).join("");
}

function renderAboutPage() {
  if (!el.aboutContent) return;
  const facilities = getFacilities();
  const stampEligible = countEligibleFacilities().length;
  const withAddress = facilities.filter((facility) => getFacilityAddress(facility)).length;
  const withArea = facilities.filter((facility) => facility.city || getFacilityAddress(facility)).length;
  const withOfficial = facilities.filter((facility) => facility.officialUrl).length;
  const directSources = facilities.filter((facility) => facility.sourceUrl && !/[?&](keyword|q)=/i.test(facility.sourceUrl)).length;
  const reviewedAt = formatDate(DATASET_META.catalogReviewedAt) || "未設定";
  const methodologyAt = formatDate(DATASET_META.methodologyVersion) || "未設定";
  const percent = (value) => facilities.length ? `${Math.round((value / facilities.length) * 100)}%` : "0%";

  el.aboutContent.innerHTML = `
    <div class="section-title">
      <div>
        <p class="eyebrow">TRUST & METHODOLOGY</p>
        <h1 data-main-heading>運営・データ方針</h1>
      </div>
      <span class="count-badge">透明性</span>
    </div>
    <section class="about-hero">
      <span>件数より、判断できる情報へ</span>
      <h3>確認できた事実と未確認を分けて表示します</h3>
      <p>サ印帳は施設名、都道府県、参照URLを基礎にし、住所、公式URL、設備タグは公開確認できた項目だけを掲載します。未確認項目を推測で埋めません。</p>
    </section>
    <section class="about-metrics" aria-label="掲載データの品質指標">
      <article><span>表示候補</span><strong>${facilities.length.toLocaleString("ja-JP")}</strong><em>重複統合後・通常検索の対象</em></article>
      <article><span>番地住所あり</span><strong>${percent(withAddress)}</strong><em>${withAddress.toLocaleString("ja-JP")}件</em></article>
      <article><span>市区町村以上</span><strong>${percent(withArea)}</strong><em>${withArea.toLocaleString("ja-JP")}件</em></article>
      <article><span>直接参照URL</span><strong>${percent(directSources)}</strong><em>${directSources.toLocaleString("ja-JP")}件</em></article>
    </section>
    <p class="about-metrics-note">サ印の押印と県マスターの対象は ${stampEligible.toLocaleString("ja-JP")} 件です。閉店・臨時休業・開業予定・要確認・一般利用できない施設は対象外のため、表示候補の件数とは一致しません。</p>
    <div class="about-grid">
      <section class="about-card">
        <p class="eyebrow">EDITORIAL</p>
        <h3>掲載と検証の基準</h3>
        <ol>
          <li>同一県の名称・別名・旧称を正規化し、重複候補を統合します。</li>
          <li>住所と特徴は参照ページまたは公式情報で公開確認できた場合のみ表示します。</li>
          <li>閉店・臨時休業・開業予定・要確認・一般利用できない施設は押印と県マスターの対象外にし、訪問済み施設と混同させません。</li>
          <li>営業時間、料金、休館日は変動するため、訪問前の公式確認を案内します。</li>
        </ol>
        <p>施設の座標（ピン地図）は『位置参照情報』（国土交通省、令和7年版）を編集・加工して利用しています。大字・町丁目レベルの代表点は「おおよその位置」として区別して表示します。</p>
        <p>カタログ確認日: ${escapeHtml(reviewedAt)} / 方針更新日: ${escapeHtml(methodologyAt)}</p>
        <p>カタログ確認日は、台帳全体を棚卸しした基準日です。その後も施設ごとに確認・更新を続けており、各施設の最新の確認日は施設ページとカードに表示しています。</p>
      </section>
      <section class="about-card">
        <p class="eyebrow">CORRECTIONS</p>
        <h3>誤りを直す最短経路</h3>
        <p>施設詳細の「情報修正を知らせる」から、施設ID、現在値、正しい内容、確認できる公式URLを送れます。ユーザー追加候補は共有ストレージ接続時に他の利用者へ反映されます。</p>
        <button class="secondary-button" type="button" data-open-view="Contact">掲載・修正窓口を開く</button>
        <a class="secondary-button" href="https://saincho-official.hatenablog.com/" rel="me noreferrer">公式ブログで更新情報を見る</a>
      </section>
      <section class="about-card">
        <p class="eyebrow">PRIVACY</p>
        <h3>記録と個人情報</h3>
        <p>押印、行きたい、お気に入り、メモは原則として端末内に保存します。ランキングのメールアドレスはサーバー側でハッシュ化し、画面には表示しません。押印した施設の一覧は、本人が公開設定をオンにした場合に限りサーバーへ送信され、他の参加者に表示されます。オフにするとサーバー上の一覧は消去されます。お問い合わせ内容は返信対応のため保存される場合があります。</p>
        <p>利用状況の把握と改善のため、Google Analytics（Google LLC）を利用しています。Google Analytics は Cookie を使用してアクセス情報を収集しますが、IP アドレスの匿名化を行っており、個人を特定する情報は収集しません。ブラウザの設定で Cookie を無効にするか、Google アナリティクス オプトアウト アドオンで計測を停止できます。取得した情報を、法令に基づく場合を除いて第三者へ提供することはありません。</p>
        <a class="secondary-button" href="/privacy/">プライバシーポリシーを読む</a>
      </section>
      <section class="about-card">
        <p class="eyebrow">MONETIZATION</p>
        <h3>広告・アフィリエイト</h3>
        <p>GearのAmazon・楽天リンクを経由した購入で運営が紹介料を受け取る場合があります。表示順や説明は報酬額ではなく用途別に整理し、価格、在庫、レビューはリンク先の最新情報を優先します。Amazonのアソシエイトとして、サ印帳は適格販売により収入を得ています。広告掲載は広告であることが分かる表示にします。</p>
        <p>本サイトでは、Google AdSense を含む第三者配信の広告サービスを利用する場合があります。Google を含む第三者配信事業者は、Cookie を使用して、利用者が本サイトや他のウェブサイトへ過去にアクセスした際の情報に基づいて広告を配信することがあります。パーソナライズ広告は Google 広告設定で無効にできます。</p>
      </section>
      <section class="about-card about-card-wide">
        <p class="eyebrow">AUTOMATION</p>
        <h3>自動化できること、できないこと</h3>
        <p>GitHubへの変更はCloudflare Pagesへ自動デプロイされ、ビルド時にID、都道府県件数、重複、URL形式、記事数、サ飯数を検査します。外部施設の閉店、移転、料金変更を推測で自動上書きはしません。監査で異常を検出し、根拠を確認してから更新します。</p>
        <div class="about-inline-stats"><span>公式URLあり ${withOfficial.toLocaleString("ja-JP")}件</span><span>サ飯 ${SAMESHI_SPOTS.length.toLocaleString("ja-JP")}件</span><span>入門記事 ${SAUNA_ARTICLES.length}本</span><span>Gear ${GEAR_PRODUCTS.length}件</span></div>
      </section>
    </div>
  `;
}

function focusContactPlan(planName = "") {
  setView("Contact");
  window.setTimeout(() => {
    const message = el.contactForm?.elements?.message;
    const organization = el.contactForm?.elements?.organization;
    if (message && !message.value.trim()) {
      message.value = `${planName}について相談したいです。\n施設名・エリア:\n掲載したい内容:\n希望開始時期:`;
    }
    organization?.focus();
    track("contact_plan_intent", { plan_name: planName });
  }, 120);
}

function requestFacilityCorrection(facility) {
  setView("Contact");
  window.setTimeout(() => {
    const typeInput = [...(el.contactForm?.elements?.type || [])]
      .find((input) => input.value === "内容修正・権利連絡");
    if (typeInput) typeInput.checked = true;
    const organization = el.contactForm?.elements?.organization;
    const website = el.contactForm?.elements?.website;
    const prefecture = el.contactForm?.elements?.prefecture;
    const message = el.contactForm?.elements?.message;
    if (organization) organization.value = facility.name;
    if (website && !website.value) website.value = facility.officialUrl || facility.sourceUrl || "";
    if (prefecture) prefecture.value = getFacilityAreaLabel(facility);
    if (message && !message.value.trim()) {
      message.value = [
        `施設ID: ${facility.id}`,
        `施設名: ${facility.name}`,
        `現在の掲載住所: ${getFacilityAddress(facility) || "未掲載"}`,
        "修正したい項目:",
        "正しい内容:",
        "確認できる公式URL:",
      ].join("\n");
    }
    message?.focus();
    track("facility_correction_intent", { facility_id: facility.id, prefecture: facility.prefecture || "" });
  }, 120);
}

function renderFavoritesPanel() {
  if (!el.favoritesList) return;
  const favorites = getFavoriteFacilities();
  if (!favorites.length) {
    el.favoritesList.innerHTML = `
      <div class="favorites-empty">
        <strong>まだお気に入りはありません</strong>
        <span>施設カードの星を押すと、後でここから戻れます。</span>
      </div>
    `;
    return;
  }
  el.favoritesList.innerHTML = favorites.slice(0, 12).map((facility) => `
    <article class="favorite-row" data-detail-card="${escapeAttr(facility.id)}">
      <div>
        <strong><a class="facility-title-link" href="${escapeAttr(getFacilityDetailPath(facility))}">${escapeHtml(facility.name)}</a></strong>
        <span>${escapeHtml(getFacilityMeta(facility))}</span>
      </div>
      <button class="favorite-button is-active" type="button" data-action="favorite" data-id="${escapeAttr(facility.id)}" aria-label="お気に入りから外す" aria-pressed="true"><span aria-hidden="true">★</span></button>
    </article>
  `).join("");
}

function renderMyGoal() {
  if (!el.myGoalBody) return;
  const visitedTotal = Object.keys(state.visited).length;
  const prefectureTotal = Object.keys(countVisitedByPrefecture()).length;
  const stamps = goalProgress(visitedTotal, settings.myGoalStamps);
  const prefs = goalProgress(prefectureTotal, settings.myGoalPrefs);
  if (!stamps.set && !prefs.set) {
    el.myGoalBody.innerHTML = `<p class="wishlist-empty">自分の目標を決めると、ここに進み具合が出ます。たとえば「今年中に30湯」「まず10県」など、好きな数字でどうぞ。</p>`;
    return;
  }
  const row = (label, unit, progress) => progress.set ? `
    <div class="my-goal-row">
      <div class="my-goal-row-head"><strong>${label}</strong><span>${progress.current} / ${progress.target}${unit}（${progress.percent}%）</span></div>
      <div class="my-goal-progress" role="img" aria-label="${label}の進捗 ${progress.percent}%"><span style="width:${progress.percent}%"></span></div>
      <p>${progress.achieved ? "達成しました。おつかれさまです。次の目標もどうぞ。" : `あと${progress.remaining}${unit}で達成です。`}</p>
    </div>` : "";
  el.myGoalBody.innerHTML = row("湯数", "湯", stamps) + row("県数", "県", prefs);
}

function getCalendarActivity() {
  const activity = new Map();
  const push = (key, item) => {
    if (!key) return;
    if (!activity.has(key)) activity.set(key, []);
    activity.get(key).push(item);
  };
  const byId = new Map(getFacilities({ includeFitness: true }).map((facility) => [facility.id, facility]));
  for (const [id, entry] of Object.entries(state.visited)) {
    const facility = byId.get(id);
    if (!facility) continue;
    const at = typeof entry === "string" ? entry : entry?.at;
    push(localDateKey(at || ""), { facility, kind: "stamp" });
  }
  for (const [id, logs] of Object.entries(state.visitLogs)) {
    const facility = byId.get(id);
    if (!facility) continue;
    for (const log of logs) push(log.date, { facility, kind: "log" });
  }
  return activity;
}

function renderSaunaCalendar() {
  if (!el.saunaCalendarBody) return;
  const activity = getCalendarActivity();
  const counts = new Map([...activity].map(([key, items]) => [key, items.length]));
  const cal = buildCalendarMonth(calendarCursor.year, calendarCursor.month, counts);
  if (el.saunaCalendarTitle) el.saunaCalendarTitle.textContent = `${cal.year}年${cal.month}月`;
  const monthSummary = summarizeMonth(activity, cal.year, cal.month);
  const todayKey = localDateKey(new Date().toISOString());
  el.saunaCalendarBody.innerHTML = `
    <table class="sauna-calendar">
      <thead><tr>${["日", "月", "火", "水", "木", "金", "土"].map((d) => `<th scope="col">${d}</th>`).join("")}</tr></thead>
      <tbody>
      ${cal.weeks.map((week) => `<tr>${week.map((cell) => cell ? `<td><button type="button" class="sauna-calendar-day${cell.dateKey === todayKey ? " is-today" : ""}${cell.dateKey === calendarSelectedDate ? " is-selected" : ""}" data-action="calendar-day" data-date="${cell.dateKey}" aria-label="${cell.day}日${cell.count ? `、記録${cell.count}件` : ""}"><span>${cell.day}</span>${cell.count ? `<em>${cell.count}</em>` : ""}</button></td>` : "<td></td>").join("")}</tr>`).join("")}
      </tbody>
    </table>
    <p class="tour-plan-note">${cal.month}月の記録は${monthSummary.total}件 ・ ${monthSummary.facilityCount}施設 ・ ${monthSummary.prefectureCount}県です。</p>`;
  renderSaunaCalendarDayDetail(activity);
}

function renderSaunaCalendarDayDetail(activity) {
  if (!el.saunaCalendarDayDetail) return;
  if (!calendarSelectedDate) {
    el.saunaCalendarDayDetail.innerHTML = "";
    return;
  }
  const items = (activity || getCalendarActivity()).get(calendarSelectedDate) || [];
  if (!items.length) {
    el.saunaCalendarDayDetail.innerHTML = `<p class="tour-plan-note">${escapeHtml(calendarSelectedDate)} の記録はありません。</p>`;
    return;
  }
  el.saunaCalendarDayDetail.innerHTML = `<h4>${escapeHtml(calendarSelectedDate)} の記録</h4>` + items.map(({ facility, kind }) => `
    <article class="favorite-row">
      <div>
        <strong><a class="facility-title-link" href="${escapeAttr(getFacilityDetailPath(facility))}">${escapeHtml(facility.name)}</a></strong>
        <span>${kind === "stamp" ? "押印" : "サ活ログ"}</span>
      </div>
    </article>`).join("");
}

function renderWishlistPanel() {
  if (!el.wishlistList) return;
  const wishlist = getWishlistFacilities();
  if (!wishlist.length) {
    el.wishlistList.innerHTML = `
      <div class="favorites-empty">
        <strong>まだ「行きたい」はありません</strong>
        <span>施設カードの「行きたい」を押すと、ここに残ります。</span>
      </div>
    `;
    renderTourPlan();
    return;
  }
  el.wishlistList.innerHTML = wishlist.slice(0, 12).map((facility) => `
    <article class="favorite-row wishlist-row" data-detail-card="${escapeAttr(facility.id)}">
      <div>
        <strong><a class="facility-title-link" href="${escapeAttr(getFacilityDetailPath(facility))}">${escapeHtml(facility.name)}</a></strong>
        <span>${escapeHtml(getFacilityMeta(facility))}</span>
      </div>
      <button class="secondary-button wishlist-panel-stamp" type="button" data-action="stamp" data-id="${escapeAttr(facility.id)}">押印する</button>
      <button class="ghost-button wishlist-panel-remove is-active" type="button" data-action="wishlist" data-id="${escapeAttr(facility.id)}" aria-pressed="true">行きたい済み</button>
    </article>
  `).join("");
  renderTourPlan();
}

function getCurrentTourPlan() {
  return buildTourPlan(getWishlistFacilities(), PREFECTURES.map((pref) => pref.name));
}

function buildTourGroupRouteUrl(group) {
  const located = group.stops
    .map((stop) => getFacilityCoordinate(stop.facility))
    .filter(Boolean);
  if (located.length < 2) return "";
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  url.searchParams.set("destination", located[located.length - 1]);
  if (located.length > 2) url.searchParams.set("waypoints", located.slice(0, -1).join("|"));
  return url.href;
}

function renderTourPlan() {
  if (!el.tourPlanPanel || !el.tourPlanBody) return;
  const wishlist = getWishlistFacilities();
  el.tourPlanPanel.hidden = !tourPlanVisible || !wishlist.length;
  if (el.tourPlanPanel.hidden) return;
  const plan = getCurrentTourPlan();
  const summary = plan.locatedStops > 1
    ? `全${plan.totalStops}件・${plan.groups.length}県、移動距離の目安は合計約${Math.round(plan.totalDistanceKm)}km（直線距離）`
    : `全${plan.totalStops}件・${plan.groups.length}県（座標のある施設が少ないため、距離順は一部のみ）`;
  el.tourPlanBody.innerHTML = `
    <p class="tour-plan-summary">${escapeHtml(summary)}</p>
    ${plan.groups.map((group) => `
      <div class="tour-plan-group">
        <h4>${escapeHtml(group.prefecture)}（${group.stops.length}件）${buildTourGroupRouteUrl(group) ? ` <a class="tour-plan-route-link" href="${escapeAttr(buildTourGroupRouteUrl(group))}" target="_blank" rel="noreferrer">この県の巡回経路を地図で開く</a>` : ""}</h4>
        ${group.stops.map((stop, index) => {
          const status = FACILITY_STATUS[stop.facility.status];
          return `
          <article class="favorite-row tour-plan-row">
            <div>
              <strong><span class="tour-plan-num">${index + 1}</span><a class="facility-title-link" href="${escapeAttr(getFacilityDetailPath(stop.facility))}">${escapeHtml(stop.facility.name)}</a>${status ? ` <span class="status-badge">${escapeHtml(status.badge)}</span>` : ""}</strong>
              <span>${escapeHtml(getFacilityMeta(stop.facility))}${Number.isFinite(stop.legKm) ? ` ・ 前の施設から約${stop.legKm < 10 ? stop.legKm.toFixed(1) : Math.round(stop.legKm)}km` : ""}</span>
            </div>
            ${renderMapRouteLink(stop.facility, { compact: true })}
          </article>
        `;
        }).join("")}
      </div>
    `).join("")}
    <p class="tour-plan-note">県の中では、座標のある施設同士が近くなる順に並べています。距離は直線距離の目安です。</p>
  `;
}

function buildTourPlanText() {
  const plan = getCurrentTourPlan();
  const lines = ["【サ印帳】行きたい巡回プラン"];
  for (const group of plan.groups) {
    lines.push(`■ ${group.prefecture}（${group.stops.length}件）`);
    group.stops.forEach((stop, index) => {
      lines.push(`${index + 1}. ${stop.facility.name}`);
    });
  }
  lines.push("https://saincho.jp");
  return lines.join("\n");
}

async function copyTourPlanText() {
  try {
    await navigator.clipboard.writeText(buildTourPlanText());
    showToast("巡回プランをコピーしました");
    track("tour_plan_copy", { count: getWishlistFacilities().length });
  } catch {
    showToast("コピーできませんでした");
  }
}

function renderSameshiPage() {
  if (!el.sameshiGrid) return;
  const prefecturesWithMeals = new Set(SAMESHI_SPOTS.map((item) => item.prefecture));
  if (!prefecturesWithMeals.has(selectedSameshiPrefecture)) {
    selectedSameshiPrefecture = selectedPrefecture !== "全国" && prefecturesWithMeals.has(selectedPrefecture)
      ? selectedPrefecture
      : "東京都";
  }
  const spots = SAMESHI_SPOTS.filter((item) => item.prefecture === selectedSameshiPrefecture);
  el.sameshiCount.textContent = `${selectedSameshiPrefecture} ${spots.length}件 / 全国${SAMESHI_SPOTS.length}件`;
  el.sameshiPrefStrip.innerHTML = PREFECTURES.map((pref) => {
    const active = selectedSameshiPrefecture === pref.name;
    const count = SAMESHI_SPOTS.filter((item) => item.prefecture === pref.name).length;
    return `
      <button class="pref-chip ${active ? "pref-chip-active" : ""}" type="button" data-sameshi-prefecture="${escapeAttr(pref.name)}">
        ${escapeHtml(shortPrefName(pref.name))} ${count}
      </button>
    `;
  }).join("");
  el.sameshiGrid.innerHTML = spots.map(renderSameshiCard).join("");
  el.sameshiSource.textContent = "リンクは公式ページまたは確認用の参照ページです。未確認の公式URLは推測で追加していません。";
}

function renderSameshiCard(item) {
  const linkKind = item.linkLabel === "公式" ? "source-badge-official" : "";
  const displayImage = getDisplayImageUrl(item.image);
  const imageStyle = displayImage
    ? ` style="background-image: url('${escapeAttr(displayImage)}')"`
    : "";
  return `
    <article class="sameshi-card">
      <div class="meal-photo meal-photo-${escapeAttr(item.photo || "teishoku")}"${imageStyle} aria-hidden="true">
        <span>${escapeHtml(item.category || "サ飯")}</span>
      </div>
      <div class="sameshi-body">
        <div class="card-head">
          <h3 class="facility-name"${nameRunStyle(item.spot)}>${escapeHtml(item.spot)}</h3>
          <a class="source-badge ${linkKind}" href="${escapeAttr(item.url)}" target="_blank" rel="noreferrer">${escapeHtml(item.linkLabel || "参照")}</a>
        </div>
        <p class="facility-meta">${escapeHtml([item.prefecture, item.area].filter(Boolean).join(" / "))}</p>
        <strong>${escapeHtml(item.menu)}</strong>
        <p>${escapeHtml(item.note)}</p>
      </div>
    </article>
  `;
}

function pushSupported() {
  try {
    return typeof navigator !== "undefined" && "serviceWorker" in navigator
      && typeof window !== "undefined" && "PushManager" in window && "Notification" in window;
  } catch {
    return false;
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replaceAll("-", "+").replaceAll("_", "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

async function renderPushNotifyPanel() {
  const status = el.pushNotifyStatus;
  const button = el.pushNotifyButton;
  if (!status || !button) return;
  if (!pushSupported()) {
    status.textContent = "この端末・ブラウザではプッシュ通知に対応していません。iPhoneでは、ホーム画面に追加したサ印帳アプリから開くと利用できます。";
    button.hidden = true;
    return;
  }
  if (Notification.permission === "denied") {
    status.textContent = "通知がブロックされています。ブラウザの設定でサ印帳の通知を許可すると、新しい募集を受け取れます。";
    button.hidden = true;
    return;
  }
  let subscription = null;
  try {
    const registration = await navigator.serviceWorker.ready;
    subscription = await registration.pushManager.getSubscription();
  } catch {
    subscription = null;
  }
  if (subscription) {
    status.textContent = "通知はオンです。サウナ仲間に新しい募集が投稿されると、この端末へ通知します。";
    button.hidden = false;
    button.textContent = "通知を止める";
    button.className = "secondary-button";
    button.dataset.pushAction = "unsubscribe";
  } else {
    status.textContent = "サウナ仲間に新しい募集が投稿されたら、この端末へ通知します。届くのは新しい募集のお知らせだけです。";
    button.hidden = false;
    button.textContent = "通知を受け取る";
    button.className = "primary-button";
    button.dataset.pushAction = "subscribe";
  }
}

async function handlePushNotifyAction() {
  const button = el.pushNotifyButton;
  if (!button || button.disabled) return;
  const action = button.dataset.pushAction || "subscribe";
  button.disabled = true;
  try {
    const registration = await navigator.serviceWorker.ready;
    if (action === "unsubscribe") {
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await fetch(PUSH_ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "unsubscribe", endpoint: subscription.endpoint }),
        }).catch(() => {});
        await subscription.unsubscribe();
      }
      showToast("通知を止めました");
    } else {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        showToast("通知が許可されませんでした");
        return;
      }
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
      const response = await fetch(PUSH_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "subscribe", subscription: subscription.toJSON() }),
      });
      if (!response.ok) {
        await subscription.unsubscribe().catch(() => {});
        throw new Error("push-register-failed");
      }
      showToast("通知をオンにしました。新しい募集が届きます");
    }
  } catch {
    showToast("通知の設定に失敗しました。時間をおいてお試しください");
  } finally {
    button.disabled = false;
    renderPushNotifyPanel();
  }
}

function renderCommunityPage() {
  if (!el.communityList) return;
  renderPushNotifyPanel();
  const localEvents = state.localCommunityEvents || [];
  const events = normalizeCommunityEvents([...communityEvents, ...localEvents]);
  const filtered = selectedCommunityPrefecture === "全国"
    ? events
    : events.filter((item) => item.prefecture === selectedCommunityPrefecture);
  el.communityCount.textContent = `${filtered.length}件`;
  const activePrefectures = uniqueStrings(events.map((item) => item.prefecture));
  const filterPrefs = ["全国", ...activePrefectures];
  el.communityFilter.innerHTML = filterPrefs.map((prefecture) => `
    <button class="feature-chip ${selectedCommunityPrefecture === prefecture ? "is-active" : ""}" type="button" data-action="community-filter" data-prefecture="${escapeAttr(prefecture)}">${escapeHtml(prefecture === "全国" ? "全国" : shortPrefName(prefecture))}</button>
  `).join("");
  if (!filtered.length) {
    el.communityList.innerHTML = `
      <div class="community-empty">
        <strong>${selectedCommunityPrefecture === "全国" ? "最初のサ活募集を作れます" : `${escapeHtml(selectedCommunityPrefecture)}の募集はまだありません`}</strong>
        <span>日時と集合施設を決め、無理のない少人数募集から始めましょう。</span>
      </div>
    `;
    return;
  }
  el.communityList.innerHTML = filtered.map(renderCommunityCard).join("");
}

function renderCommunityCard(item) {
  const isHost = Boolean(profile.id) && item.hostId === profile.id;
  const joined = !isHost && (Boolean(state.joinedCommunityEvents[item.id]) || item.attendees.includes(profile.id));
  const date = new Intl.DateTimeFormat("ja-JP", { month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(item.date));
  const actionButton = isHost
    ? `<button class="secondary-button" type="button" data-action="community-delete" data-event-id="${escapeAttr(item.id)}">募集を削除</button>`
    : joined
      ? `<button class="secondary-button" type="button" data-action="community-leave" data-event-id="${escapeAttr(item.id)}">参加を取り消す</button>`
      : `<button class="primary-button" type="button" data-action="community-join" data-event-id="${escapeAttr(item.id)}">参加する</button>`;
  return `
    <article class="community-card">
      <div class="community-date"><strong>${escapeHtml(date)}</strong><span>${escapeHtml(item.prefecture)}</span></div>
      <div class="community-copy">
        <span class="community-host">${escapeHtml(item.nickname || "匿名サウナー")}さん主催</span>
        <h3>${escapeHtml(item.title)}</h3>
        <p><strong>${escapeHtml(item.venue)}</strong>${item.note ? `<span>${escapeHtml(item.note)}</span>` : ""}</p>
      </div>
      <div class="community-participation">
        <span>${item.attendeeCount + 1}人参加予定</span>
        ${actionButton}
      </div>
    </article>
  `;
}

async function loadCommunityEvents(options = {}) {
  if (IS_STATIC_LOCAL_PREVIEW || communityConfigured === false) {
    renderCommunityPage();
    return;
  }
  try {
    const response = await fetch(COMMUNITY_ENDPOINT, { headers: { accept: "application/json" } });
    if (!response.ok) throw new Error("community-load-failed");
    const payload = await response.json();
    communityConfigured = payload.configured !== false;
    communityEvents = normalizeCommunityEvents(payload.events || []);
    if (activeView === "Community") renderCommunityPage();
    if (options.announce) showToast("サ活募集を更新しました");
  } catch {
    communityConfigured = false;
    if (activeView === "Community") renderCommunityPage();
    if (options.announce) showToast("共有募集を読み込めませんでした。端末内の募集を表示します");
  }
}

async function submitCommunityEvent(event) {
  event.preventDefault();
  const form = new FormData(el.communityForm);
  const payload = {
    action: "create",
    title: String(form.get("title") || "").trim(),
    prefecture: String(form.get("prefecture") || "").trim(),
    date: String(form.get("date") || "").trim(),
    venue: String(form.get("venue") || "").trim(),
    note: String(form.get("note") || "").trim(),
    clientId: profile.id || createClientId(),
    nickname: profile.nickname || "匿名サウナー",
  };
  const normalized = normalizeCommunityEvent({ ...payload, id: `local-event-${Date.now().toString(36)}`, createdAt: new Date().toISOString(), attendees: [] });
  if (!normalized || Date.parse(normalized.date) <= Date.now()) {
    setCommunityStatus("未来の日時と必須項目を確認してください。", true);
    return;
  }
  setCommunityStatus("公開しています。", false);
  if (!IS_STATIC_LOCAL_PREVIEW && communityConfigured !== false) {
    try {
      const response = await fetch(COMMUNITY_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error("community-save-failed");
      const result = await response.json();
      communityConfigured = result.configured !== false;
      communityEvents = normalizeCommunityEvents(result.events || []);
      el.communityForm.reset();
      renderCommunityPrefectureSelect();
      renderCommunityPage();
      setCommunityStatus("サ活募集を公開しました。", false);
      track("community_create", { prefecture: payload.prefecture });
      return;
    } catch {
      communityConfigured = false;
    }
  }
  state.localCommunityEvents = normalizeCommunityEvents([normalized, ...(state.localCommunityEvents || [])]).slice(0, 30);
  saveState();
  el.communityForm.reset();
  renderCommunityPrefectureSelect();
  renderCommunityPage();
  setCommunityStatus("この端末に募集を保存しました。共有ストレージ接続後に全ユーザーへ公開できます。", false);
}

async function joinCommunityEvent(eventId) {
  const item = normalizeCommunityEvents([...communityEvents, ...(state.localCommunityEvents || [])]).find((event) => event.id === eventId);
  if (!item || state.joinedCommunityEvents[eventId]) return;
  if (!IS_STATIC_LOCAL_PREVIEW && communityConfigured !== false && !eventId.startsWith("local-event-")) {
    try {
      const response = await fetch(COMMUNITY_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ action: "join", eventId, clientId: profile.id || createClientId(), nickname: profile.nickname || "匿名サウナー" }),
      });
      if (!response.ok) throw new Error("community-join-failed");
      const result = await response.json();
      communityEvents = normalizeCommunityEvents(result.events || []);
    } catch {
      communityConfigured = false;
    }
  } else if (eventId.startsWith("local-event-")) {
    state.localCommunityEvents = (state.localCommunityEvents || []).map((event) => event.id === eventId
      ? { ...event, attendees: uniqueStrings([...(event.attendees || []), profile.id || createClientId()]) }
      : event);
  }
  state.joinedCommunityEvents[eventId] = { at: new Date().toISOString() };
  saveState();
  renderCommunityPage();
  showToast(`${item.title}に参加予定として登録しました`);
  track("community_join", { event_id: eventId, prefecture: item.prefecture });
}

async function leaveCommunityEvent(eventId) {
  const item = normalizeCommunityEvents([...communityEvents, ...(state.localCommunityEvents || [])]).find((event) => event.id === eventId);
  if (!item) return;
  if (!IS_STATIC_LOCAL_PREVIEW && communityConfigured !== false && !eventId.startsWith("local-event-")) {
    try {
      const response = await fetch(COMMUNITY_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ action: "leave", eventId, clientId: profile.id || createClientId() }),
      });
      if (!response.ok) throw new Error("community-leave-failed");
      const result = await response.json();
      communityEvents = normalizeCommunityEvents(result.events || []);
    } catch {
      communityConfigured = false;
    }
  } else if (eventId.startsWith("local-event-")) {
    state.localCommunityEvents = (state.localCommunityEvents || []).map((event) => event.id === eventId
      ? { ...event, attendees: (event.attendees || []).filter((id) => id !== profile.id) }
      : event);
  }
  delete state.joinedCommunityEvents[eventId];
  saveState();
  renderCommunityPage();
  showToast("参加を取り消しました");
  track("community_leave", { event_id: eventId, prefecture: item.prefecture });
}

async function deleteCommunityEvent(eventId) {
  const item = normalizeCommunityEvents([...communityEvents, ...(state.localCommunityEvents || [])]).find((event) => event.id === eventId);
  if (!item) return;
  if (!window.confirm(`「${item.title}」の募集を削除しますか？\n参加予定の人にも表示されなくなります。`)) return;
  if (!IS_STATIC_LOCAL_PREVIEW && communityConfigured !== false && !eventId.startsWith("local-event-")) {
    try {
      const response = await fetch(COMMUNITY_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ action: "delete", eventId, clientId: profile.id || createClientId() }),
      });
      if (response.status === 403) {
        showToast("削除できるのは主催者本人だけです");
        return;
      }
      if (!response.ok) throw new Error("community-delete-failed");
      const result = await response.json();
      communityEvents = normalizeCommunityEvents(result.events || []);
    } catch {
      showToast("削除できませんでした。通信状態を確認してください");
      return;
    }
  } else {
    state.localCommunityEvents = (state.localCommunityEvents || []).filter((event) => event.id !== eventId);
  }
  delete state.joinedCommunityEvents[eventId];
  saveState();
  renderCommunityPage();
  showToast("募集を削除しました");
  track("community_delete", { event_id: eventId, prefecture: item.prefecture });
}

function normalizeCommunityEvents(values) {
  if (!Array.isArray(values)) return [];
  const seen = new Set();
  return values.map(normalizeCommunityEvent).filter((item) => {
    if (!item || seen.has(item.id) || Date.parse(item.date) < Date.now() - 6 * 60 * 60 * 1000) return false;
    seen.add(item.id);
    return true;
  }).sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, 80);
}

function normalizeCommunityEvent(value) {
  if (!value || typeof value !== "object") return null;
  const id = String(value.id || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 100);
  const title = String(value.title || "").normalize("NFKC").replace(/[<>]/g, "").trim().slice(0, 48);
  const prefecture = String(value.prefecture || "").trim().slice(0, 12);
  const date = String(value.date || "").trim();
  const venue = String(value.venue || "").normalize("NFKC").replace(/[<>]/g, "").trim().slice(0, 64);
  if (!id || !title || !prefecture || !venue || !Number.isFinite(Date.parse(date))) return null;
  return {
    id,
    title,
    prefecture,
    date: new Date(date).toISOString(),
    venue,
    note: String(value.note || "").normalize("NFKC").replace(/[<>]/g, "").trim().slice(0, 180),
    hostId: String(value.hostId || value.clientId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80),
    nickname: String(value.nickname || "匿名サウナー").normalize("NFKC").replace(/[<>]/g, "").trim().slice(0, 16) || "匿名サウナー",
    attendees: uniqueStrings(Array.isArray(value.attendees) ? value.attendees.map((id) => String(id).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80)) : []).slice(0, 30),
    attendeeCount: Math.max(0, Math.min(30, Math.floor(Number(value.attendeeCount) || (Array.isArray(value.attendees) ? value.attendees.length : 0)))),
    createdAt: typeof value.createdAt === "string" ? value.createdAt : "",
  };
}

function setCommunityStatus(message, isError) {
  if (!el.communityStatus) return;
  el.communityStatus.textContent = message;
  el.communityStatus.classList.toggle("is-error", Boolean(isError));
}

// 記事ページの URL。scripts/build-seo.mjs の ARTICLE_ROUTES・slugify と同じ規則
function getArticlePath(article) {
  const slug = String(article.title).normalize("NFC").toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return `/guide/${encodeURIComponent(`${SAUNA_ARTICLES.indexOf(article) + 1}-${slug}`)}/`;
}

const GUIDE_STARTER_KEYS = ["洗う、温める、拭く", "出るサイン", "共通マナー"];

function renderGuideStarter() {
  if (!el.guideStarter) return;
  if (selectedArticleCategory !== "すべて") {
    el.guideStarter.innerHTML = "";
    return;
  }
  const starters = GUIDE_STARTER_KEYS
    .map((key) => SAUNA_ARTICLES.findIndex((article) => article.title.includes(key)))
    .filter((index) => index >= 0);
  if (!starters.length) {
    el.guideStarter.innerHTML = "";
    return;
  }
  el.guideStarter.innerHTML = `
    <section class="guide-starter" aria-label="初めての人向けの記事">
      <h3>初めての人はこの3本から</h3>
      <ol>
        ${starters.map((index, order) => `<li><a class="guide-starter-item" href="${escapeAttr(getArticlePath(SAUNA_ARTICLES[index]))}"><span class="guide-starter-num">${order + 1}</span><span class="guide-starter-title">${escapeHtml(SAUNA_ARTICLES[index].title)}</span><span class="guide-starter-cat">${escapeHtml(SAUNA_ARTICLES[index].category)}</span></a></li>`).join("")}
      </ol>
    </section>`;
}

function renderGuidePage() {
  const categories = ["すべて", ...uniqueStrings(SAUNA_ARTICLES.map((item) => item.category))];
  if (!categories.includes(selectedArticleCategory)) selectedArticleCategory = "すべて";
  const articles = selectedArticleCategory === "すべて"
    ? SAUNA_ARTICLES
    : SAUNA_ARTICLES.filter((item) => item.category === selectedArticleCategory);

  el.articleCount.textContent = `${articles.length}/${SAUNA_ARTICLES.length}記事`;
  renderGuideStarter();
  el.articleCategoryStrip.innerHTML = categories.map((category) => `
    <button class="pref-chip ${selectedArticleCategory === category ? "pref-chip-active" : ""}" type="button" data-article-category="${escapeAttr(category)}">
      ${escapeHtml(category)}
    </button>
  `).join("");
  renderGuideGearRail(articles);
  el.articleList.innerHTML = articles.map(renderArticleCard).join("");
  el.guideReferences.innerHTML = SAUNA_REFERENCES.map((item) => `
    <a href="${escapeAttr(item.url)}" target="_blank" rel="noreferrer">${escapeHtml(item.label)}</a>
  `).join("");
  renderGuideFaq();
}

function renderGuideFaq() {
  if (!el.guideFaq) return;
  el.guideFaq.innerHTML = GUIDE_FAQS.map((item, index) => `
    <article class="faq-card">
      <details ${index < 2 ? "open" : ""}>
        <summary>${escapeHtml(item.question)}</summary>
        <p>${escapeHtml(item.answer)}</p>
      </details>
    </article>
  `).join("");
}

function renderGuideGearRail(articles) {
  const products = getGuideGearProducts(articles).slice(0, 4);
  el.guideGearRail.innerHTML = `
    <div class="guide-gear-head">
      <div>
        <span>READ TO GEAR</span>
        <strong>読んだら、<wbr />次のサウナを快適にする</strong>
      </div>
      <button class="mini-button" type="button" data-open-view="Gear">Gear 30件</button>
    </div>
    ${products.length ? `
    <details class="guide-gear-more">
      <summary>記事に合うGearを見る（${products.length}件）</summary>
      <div class="guide-gear-grid">
        ${products.map((item) => renderGuideGearCard(item)).join("")}
      </div>
    </details>` : ""}
  `;
}

function renderGearCard(item, mode) {
  const links = getGearLinks(item);
  const visual = getGearVisualType(item);
  return `
    <article class="shop-card ${mode === "full" ? "gear-card-full" : ""}">
      <div class="gear-card-visual gear-card-visual-${visual}" role="img" aria-label="${escapeAttr(item.title)}の使用イメージ">
        <span>${escapeHtml(item.category)}</span>
      </div>
      <div class="gear-card-copy">
        <p class="affiliate-disclosure">PR・広告リンク。購入により運営に報酬が入る場合があります。</p>
        <h4>${escapeHtml(item.title)}</h4>
        <p>${escapeHtml(item.reason)}</p>
        <em>${escapeHtml(item.proof)}</em>
      </div>
      <div class="shop-card-actions">
        <a href="${escapeAttr(links.amazon)}" target="_blank" rel="nofollow sponsored noreferrer" data-affiliate-vendor="amazon" data-affiliate-item="${escapeAttr(item.title)}" data-affiliate-surface="${escapeAttr(mode)}">Amazon</a>
        <a href="${escapeAttr(links.rakuten)}" target="_blank" rel="nofollow sponsored noreferrer" data-affiliate-vendor="rakuten" data-affiliate-item="${escapeAttr(item.title)}" data-affiliate-surface="${escapeAttr(mode)}">楽天 高評価順</a>
      </div>
    </article>
  `;
}

function getGearVisualType(item) {
  const text = `${item.category || ""} ${item.title || ""}`;
  if (/水分|ドリンク|オロポ|ボトル/.test(text)) return "hydration";
  if (/ハット|タオル|ポンチョ/.test(text)) return "textile";
  if (/マット|足元|サンダル/.test(text)) return "mat";
  if (/バッグ|ポーチ|遠征/.test(text)) return "bag";
  if (/ケア|スキン|ヘア|アロマ/.test(text)) return "care";
  if (/計測|時計|タイマー|温度/.test(text)) return "timer";
  return "kit";
}

function renderArticleCard(article, index) {
  const products = getArticleGearProducts(article).slice(0, 2);
  return `
    <article class="article-card">
      <details ${index === 0 ? "open" : ""}>
        <summary>
          <span>${escapeHtml(article.category)}</span>
          <strong>${escapeHtml(article.title)}</strong>
        </summary>
        <div class="article-body">
          <p>${escapeHtml(article.lead)}</p>
          <ul>
            ${article.points.map((point) => `<li>${escapeHtml(point)}</li>`).join("")}
          </ul>
          <div class="article-action">
            <b>実践</b>
            <span>${escapeHtml(article.action)}</span>
          </div>
          <div class="article-caution">
            <b>注意</b>
            <span>${escapeHtml(article.caution)}</span>
          </div>
          <a class="article-page-link" href="${escapeAttr(getArticlePath(article))}">くわしい解説と出典を記事ページで読む →</a>
          <div class="article-gear">
            <div class="article-gear-head">
              <b>関連Gear</b>
              <button class="mini-button" type="button" data-open-view="Gear">一覧へ</button>
            </div>
            ${products.map((item) => renderArticleGearItem(item)).join("")}
          </div>
        </div>
      </details>
    </article>
  `;
}

function renderGuideGearCard(item) {
  const links = getGearLinks(item);
  return `
    <article>
      <p class="affiliate-disclosure">PR・広告リンク</p>
      <span>${escapeHtml(item.category)}</span>
      <strong>${escapeHtml(item.title)}</strong>
      <div>
        <a href="${escapeAttr(links.amazon)}" target="_blank" rel="nofollow sponsored noreferrer" data-affiliate-vendor="amazon" data-affiliate-item="${escapeAttr(item.title)}" data-affiliate-surface="guide">Amazon</a>
        <a href="${escapeAttr(links.rakuten)}" target="_blank" rel="nofollow sponsored noreferrer" data-affiliate-vendor="rakuten" data-affiliate-item="${escapeAttr(item.title)}" data-affiliate-surface="guide">楽天</a>
      </div>
    </article>
  `;
}

function renderArticleGearItem(item) {
  const links = getGearLinks(item);
  return `
    <div class="article-gear-item">
      <p class="affiliate-disclosure">PR・広告リンク</p>
      <span>${escapeHtml(item.title)}</span>
      <div>
        <a href="${escapeAttr(links.amazon)}" target="_blank" rel="nofollow sponsored noreferrer" data-affiliate-vendor="amazon" data-affiliate-item="${escapeAttr(item.title)}" data-affiliate-surface="article">Amazon</a>
        <a href="${escapeAttr(links.rakuten)}" target="_blank" rel="nofollow sponsored noreferrer" data-affiliate-vendor="rakuten" data-affiliate-item="${escapeAttr(item.title)}" data-affiliate-surface="article">楽天</a>
      </div>
    </div>
  `;
}

function renderCompactGearLink(item) {
  const links = getGearLinks(item);
  return `
    <article>
      <p class="affiliate-disclosure">PR・広告リンク</p>
      <span>${escapeHtml(item.category)}</span>
      <strong>${escapeHtml(item.title)}</strong>
      <div>
        <a href="${escapeAttr(links.amazon)}" target="_blank" rel="nofollow sponsored noreferrer" data-affiliate-vendor="amazon" data-affiliate-item="${escapeAttr(item.title)}" data-affiliate-surface="compact">Amazon</a>
        <a href="${escapeAttr(links.rakuten)}" target="_blank" rel="nofollow sponsored noreferrer" data-affiliate-vendor="rakuten" data-affiliate-item="${escapeAttr(item.title)}" data-affiliate-surface="compact">楽天</a>
      </div>
    </article>
  `;
}

function getFacilityGearProducts(facility) {
  const features = getFacilityFeatures(facility);
  const categories = new Set(["水分補給", "サウナハット", "マット"]);
  if (features.some((feature) => ["テントサウナ", "薪サウナ", "バレルサウナ"].includes(feature))) {
    categories.add("ウェア");
    categories.add("足元");
    categories.add("バッグ");
  }
  if (features.some((feature) => ["水着必須", "男女共用"].includes(feature))) categories.add("ウェア");
  if (features.some((feature) => ["セルフロウリュ", "アロマロウリュ", "熱波師あり"].includes(feature))) categories.add("香り");
  if (features.some((feature) => ["個室", "貸切可"].includes(feature))) categories.add("香り");
  if (features.includes("宿泊可")) categories.add("遠征");
  return uniqueProducts([...categories].flatMap(productsByCategory));
}

function getGuideGearProducts(articles) {
  if (selectedArticleCategory === "すべて") return PRODUCT_RECOMMENDATIONS;
  const categories = uniqueStrings(articles.map((article) => article.category));
  const picked = categories.flatMap((category) => getProductsForArticleCategory(category));
  return uniqueProducts(picked.length ? picked : PRODUCT_RECOMMENDATIONS);
}

function getArticleGearProducts(article) {
  const byCategory = getProductsForArticleCategory(article.category);
  if (byCategory.length) return byCategory;
  const text = normalizeText([article.title, article.lead, article.action].join(" "));
  if (/水分|水風呂|汗|夏|遠征|移動/.test(text)) return productsByCategory("水分補給");
  if (/ハット|髪|頭|熱/.test(text)) return productsByCategory("サウナハット");
  if (/マット|座面|衛生/.test(text)) return productsByCategory("マット");
  if (/タオル|拭く|洗う/.test(text)) return productsByCategory("タオル");
  return PRODUCT_RECOMMENDATIONS;
}

function getProductsForArticleCategory(category) {
  const map = {
    基本: ["サウナハット", "マット", "タオル", "水分補給"],
    安全: ["水分補給", "視界", "計測"],
    水風呂: ["水分補給", "タオル"],
    休憩: ["サウナハット", "タオル", "水分補給"],
    水分: ["水分補給", "ボトル"],
    マナー: ["タオル", "マット", "バッグ"],
    ロウリュ: ["香り", "サウナハット", "水分補給"],
    道具: ["サウナハット", "マット", "タオル", "バッグ", "視界"],
    施設選び: ["バッグ", "タオル", "水分補給", "視界"],
    種類: ["サウナハット", "マット", "水分補給"],
    体調: ["水分補給", "計測"],
    季節: ["水分補給", "ウェア"],
    女性: ["ケア", "タオル", "バッグ"],
    記録: ["計測", "遠征"],
    用語: ["水分補給", "サウナハット"],
    混雑: ["耳栓", "バッグ"],
    ソロ: ["バッグ", "リラックス"],
    遠征: ["遠征", "バッグ", "水分補給"],
    サ飯: ["水分補給"],
    買い物: ["サウナハット", "マット", "タオル", "水分補給"],
    チェック: ["水分補給", "タオル", "マット"],
    上達: ["計測", "水分補給"],
  };
  const productCategories = map[category] || [];
  const firstPicks = productCategories.map((item) => productsByCategory(item)[0]).filter(Boolean);
  return uniqueProducts([...firstPicks, ...productCategories.flatMap(productsByCategory)]);
}

function productsByCategory(category) {
  if (category === "耳栓") {
    return GEAR_PRODUCTS.filter((item) => /耳栓/.test(item.title));
  }
  return GEAR_PRODUCTS.filter((item) => item.category === category);
}

function uniqueProducts(products) {
  const seen = new Set();
  return products.filter((item) => {
    if (!item || seen.has(item.title)) return false;
    seen.add(item.title);
    return true;
  });
}

function renderPrefSelect() {
  el.prefSelect.innerHTML = PREFECTURES.map((pref) => `<option value="${escapeAttr(pref.name)}">${escapeHtml(pref.name)}</option>`).join("");
}

function renderHomePrefectureControls() {
  const options = [
    `<option value="">未登録</option>`,
    ...PREFECTURES.map((pref) => `<option value="${escapeAttr(pref.name)}">${escapeHtml(pref.name)}</option>`),
  ].join("");
  if (el.homePrefectureSelect) {
    el.homePrefectureSelect.innerHTML = options;
    el.homePrefectureSelect.value = PREFECTURES.some((pref) => pref.name === state.homePrefecture) ? state.homePrefecture : "";
  }
  if (el.homePrefectureLabel) el.homePrefectureLabel.textContent = state.homePrefecture || "マイ県を登録";
  if (el.nearbyNotificationToggle) el.nearbyNotificationToggle.checked = state.nearbyNotifications === true;
}

function renderCommunityPrefectureSelect() {
  if (!el.communityPrefecture) return;
  el.communityPrefecture.innerHTML = PREFECTURES.map((pref) => `<option value="${escapeAttr(pref.name)}">${escapeHtml(pref.name)}</option>`).join("");
  el.communityPrefecture.value = state.homePrefecture || "東京都";
}

function openHomePrefecture() {
  if (!state.homePrefecture) {
    openSettingsDialog();
    window.setTimeout(() => el.homePrefectureSelect?.focus(), 50);
    return;
  }
  selectedPrefecture = state.homePrefecture;
  visibleLimit = 36;
  renderAll();
  el.prefStrip?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  showToast(`${state.homePrefecture}の候補を表示しました`);
}

async function findNearbySaunas(options = {}) {
  if (!navigator.geolocation) {
    showToast("この端末では位置情報を利用できません");
    return [];
  }
  if (el.nearbyResult) el.nearbyResult.innerHTML = `<span class="loading-spinner" aria-hidden="true"></span><strong>現在地を確認しています</strong>`;
  try {
    const position = await getCurrentPosition({ highAccuracy: true, maximumAge: 30000 });
    if (!isUsableNearbyPosition(position)) {
      throw new Error(`position-accuracy:${Math.round(Number(position?.coords?.accuracy) || 0)}`);
    }
    const candidates = getNearestFacilities(position.coords.latitude, position.coords.longitude, 5);
    renderNearbyResults(candidates);
    if (options.notify) await notifyNearestFacility(candidates[0]);
    if (options.announce) {
      showToast(candidates.length ? `${candidates.length}件の近隣候補を表示しました` : "2km以内に住所・座標確認済み候補がありません");
    }
    track("nearby_search", { result_count: candidates.length });
    return candidates;
  } catch (error) {
    if (error?.code === "consent-cancelled") {
      if (el.nearbyResult) el.nearbyResult.innerHTML = `<strong>位置情報は使用していません</strong><span>施設名・都道府県から検索できます。</span>`;
      if (options.announce) showToast(getGeolocationErrorMessage(error));
      return [];
    }
    const accuracyError = String(error?.message || "").startsWith("position-accuracy:");
    if (el.nearbyResult) el.nearbyResult.innerHTML = accuracyError
      ? `<strong>現在地の精度が不足しています</strong><span>屋外や窓の近くで、位置情報を再取得してください。</span>`
      : `<strong>位置情報を確認できませんでした</strong><span>端末の設定で位置情報を許可してください。</span>`;
    if (options.announce) showToast(getGeolocationErrorMessage(error));
    return [];
  }
}

function renderNearbyResults(candidates) {
  if (!el.nearbyResult) return;
  if (!candidates.length) {
    el.nearbyResult.innerHTML = `<strong>2km以内に候補なし</strong><span>住所・座標を確認できたサウナだけを表示します。</span>`;
    return;
  }
  el.nearbyResult.innerHTML = candidates.slice(0, 3).map(({ facility, distanceKm }) => `
    <button type="button" data-nearby-facility="${escapeAttr(facility.id)}">
      <span>${distanceKm < 1 ? `${Math.round(distanceKm * 1000)}m` : `${distanceKm.toFixed(1)}km`}</span>
      <strong>${escapeHtml(facility.name)}</strong>
      <em>${escapeHtml(facility.prefecture || "")}</em>
    </button>
  `).join("");
}

function getNearestFacilities(latitude, longitude, limit = 5) {
  return findNearestFacilities(getFacilities().filter(facility => !getFacilityStatus(facility)), latitude, longitude, {
    limit,
    radiusKm: NEARBY_RESULT_RADIUS_KM,
    requireAddress: true,
    excludeSources: ["Airbnb"],
  });
}

async function requestLocationConsent() {
  if (state.locationConsentVersion === 1) return true;
  if (el.settingsDialog.open) closeSettingsDialog();
  const allowed = await confirmRecordAction("現在地を使ってサウナを探す", "2km以内の候補検索と滞在チェックインの距離判定に位置情報を使います。位置情報は端末内で処理し、サ印帳のサーバーには送信しません。近隣通知を有効にすると起動時にも確認します。次にブラウザの許可画面が表示される場合があります。許可しなくても県・施設名で検索できます。", "説明を確認して続ける");
  if (!allowed) return false;
  state.locationConsentVersion = 1;
  try { saveState(); } catch { /* Consent still applies for this open session. */ }
  return true;
}

async function getCurrentPosition(options = {}) {
  if (!navigator.geolocation) throw new Error("この端末では位置情報を利用できません");
  if (!await requestLocationConsent()) throw Object.assign(new Error("位置情報の利用をキャンセルしました"), { code: "consent-cancelled" });
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, {
    enableHighAccuracy: options.highAccuracy === true,
    timeout: 12000,
    maximumAge: options.maximumAge ?? 120000,
  }));
}

function getGeolocationErrorMessage(error) {
  if (error?.code === "consent-cancelled") return "位置情報を使わずに施設名・県で検索できます";
  if (String(error?.message || "").startsWith("position-accuracy:")) {
    return `位置精度が${MAX_NEARBY_GEO_ACCURACY_METERS}mを超えています。場所を変えて再取得してください`;
  }
  if (error?.code === 1) return "位置情報が許可されていません";
  if (error?.code === 2) return "現在地を取得できませんでした";
  if (error?.code === 3) return "位置情報の取得が時間切れです";
  return "位置情報を確認できませんでした";
}

async function enableNearbyNotifications() {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) {
    showToast("このブラウザは近隣通知に対応していません");
    return false;
  }
  if (!await requestLocationConsent()) return false;
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") {
    showToast("通知が許可されていません");
    return false;
  }
  showToast("アプリを開いた時に近隣候補を通知します");
  await findNearbySaunas({ notify: true });
  return true;
}

async function checkNearbyOnLaunch() {
  if (!state.nearbyNotifications || state.locationConsentVersion !== 1 || !("Notification" in window) || Notification.permission !== "granted") return;
  runWhenIdle(() => findNearbySaunas({ notify: true }), 4000);
}

async function notifyNearestFacility(item) {
  if (!item || item.distanceKm > NEARBY_NOTIFICATION_RADIUS_KM || Notification.permission !== "granted") return;
  const lastAt = Date.parse(state.nearbyNotificationLog[item.facility.id] || "") || 0;
  if (Date.now() - lastAt < NEARBY_NOTIFICATION_COOLDOWN_MS) return;
  const registration = await navigator.serviceWorker.ready.catch(() => null);
  if (!registration) return;
  await registration.showNotification("近くにサ印候補があります", {
    body: `${item.facility.name}まで約${item.distanceKm < 1 ? `${Math.round(item.distanceKm * 1000)}m` : `${item.distanceKm.toFixed(1)}km`}`,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: `nearby-${item.facility.id}`,
    data: { url: getFacilityDetailPath(item.facility) },
  });
  state.nearbyNotificationLog[item.facility.id] = new Date().toISOString();
  saveState();
}

function renderFeatureControls() {
  renderFeatureFilterGrid();
  el.addFeatureGrid.innerHTML = FEATURE_GROUPS.map((group) => `
    <div class="feature-group" aria-label="${escapeAttr(group.label)}">
      ${group.options.map((feature) => `
        <label class="feature-option">
          <input type="checkbox" name="features" value="${escapeAttr(feature)}" />
          <span>${escapeHtml(feature)}</span>
        </label>
      `).join("")}
    </div>
  `).join("");
}

function renderFeatureFilterGrid() {
  syncFeaturePills();
  const selectedCount = selectedFeatureFilters.size;
  el.featureFilterCount.textContent = selectedCount ? `${selectedCount}件選択中` : "指定なし";
  if (el.featureFilterSelectedLabel) el.featureFilterSelectedLabel.textContent = selectedCount ? `${selectedCount}件選択中` : "";
  if (el.featureFilterReset) el.featureFilterReset.hidden = selectedCount === 0;
  if (el.featureFilterPanel.hidden) return;
  if (!facilitySearchCache) {
    el.featureFilterGrid.innerHTML = '<p role="status">確認済みの特徴を集計しています…</p>';
    ensureFacilitySearchRecords().then(() => renderFeatureFilterGrid()).catch(() => {
      el.featureFilterGrid.innerHTML = '<p role="status">集計できませんでした。検索画面を開き直してください。</p>';
    });
    return;
  }
  const counts = getFeatureAvailabilityCounts();
  const buttons = FEATURE_OPTIONS.map((feature) => {
    const active = selectedFeatureFilters.has(feature);
    const count = counts.get(feature) || 0;
    return { feature, available: count > 0 || active, html: `<button class="feature-chip ${active ? "is-active" : ""}" type="button" data-feature-filter="${escapeAttr(feature)}" aria-pressed="${active}" ${!count && !active ? 'disabled title="現在の条件に一致する確認情報はありません"' : ""}><span class="feature-chip-label">${escapeHtml(feature)}</span><em class="feature-chip-count num">${count}</em></button>` };
  });
  // design-extra SE-17：特徴は群ごとに見出しを付けて並べる。解除はパネル下部の
  // #featureFilterReset へ移したため、グリッド内には置かない
  const byFeature = new Map(buttons.map((item) => [item.feature, item]));
  const groupsHtml = FEATURE_GROUPS.map((group) => {
    const items = group.options.map((feature) => byFeature.get(feature)).filter((item) => item && item.available);
    if (!items.length) return "";
    return `<div class="se-fp-gp"><h5>${escapeHtml(group.label)}</h5><div class="se-fp-pills">${items.map((item) => item.html).join("")}</div></div>`;
  }).join("");
  const unavailable = buttons.filter((item) => !item.available);
  el.featureFilterGrid.innerHTML = groupsHtml
    + (unavailable.length ? `<details class="feature-unavailable"><summary>一致する確認情報がない特徴</summary><div class="se-fp-pills">${unavailable.map((item) => item.html).join("")}</div></details>` : "");
  if (el.featureFilterApply) el.featureFilterApply.textContent = `${getFilteredFacilities().length.toLocaleString("ja-JP")}件を表示`;
}

function getFeatureAvailabilityCounts() {
  const counts = new Map(FEATURE_OPTIONS.map(feature => [feature, 0]));
  const base = getFilteredFacilities({ ignoreFeatures: true });
  for (const facility of base) {
    const features = getFacilityFeatures(facility);
    for (const feature of features) {
      const others = [...selectedFeatureFilters].filter(selected => selected !== feature && selected !== FEATURE_CONFLICTS.get(feature));
      if (others.every(selected => features.includes(selected))) counts.set(feature, (counts.get(feature) || 0) + 1);
    }
  }
  return counts;
}

function renderSearchClearButton() {
  el.searchClearButton.hidden = !el.searchInput.value;
}

function hydrateSearchFromUrl() {
  if (!location.protocol.startsWith("http")) return;
  const query = new URLSearchParams(location.search).get("q");
  if (!query) return;
  el.searchInput.value = query.slice(0, 80);
  setSearchTerm(el.searchInput.value);
  moveToSearchPrefecture(el.searchInput.value);
}

function renderStamp(facility, unlocked) {
  const style = STAMP_STYLES[facility.trait] || STAMP_STYLES.custom;
  const className = (unlocked ? "stamp-art" : "stamp-art locked") + (unlocked && facility.id === justStampedId ? " stamp-art--pressed" : "");
  const inlineStyle = `--stamp-color:${style.color};--stamp-bg:${style.bg};`;
  return `
    <div class="${className}" style="${inlineStyle}" aria-label="${escapeAttr(facility.name)}のスタンプ">
      <span class="stamp-kanji">${escapeHtml(style.kanji)}</span>
    </div>
  `;
}

let justStampedId = null;

// 押印などで画面を描き直しても、いま見ていた施設を同じ位置に保つ（2027-01-01）。
// 一覧が消える絞り込み（「未訪問」など）では、次の施設を同じ位置に置く。
function keepListPlace(facilityId, change, source = null) {
  const main = el.main;
  if (typeof main?.querySelectorAll !== "function" || typeof CSS === "undefined" || !CSS.escape) return change();
  const selector = `[data-id="${CSS.escape(facilityId)}"]`;
  const box = (node) => node.closest(".facility-card, .spotlight-card, .wishlist-panel-item, li, article") || node;
  const shown = () => [...main.querySelectorAll(selector)].map(box).filter((node) => node.getClientRects().length);
  const onScreen = (node) => { const rect = node.getBoundingClientRect(); return rect.bottom > 0 && rect.top < window.innerHeight; };
  const before = shown();
  const card = (source?.isConnected && main.contains(source) ? box(source) : null) || before.find(onScreen);
  if (!card || !onScreen(card)) return change();
  const order = before.indexOf(card);
  const top = card.getBoundingClientRect().top;
  const nextId = card.nextElementSibling?.querySelector?.("[data-id]")?.dataset.id;
  // ブラウザ自身の位置合わせ（Chrome など）と二重に動かないよう、この間だけ止める
  main.style.overflowAnchor = "none";
  const result = change();
  const settle = () => {
    let target = card.isConnected && card.getClientRects().length ? card : shown()[Math.max(0, order)] || shown()[0];
    if (!target && nextId) { const next = main.querySelector(`[data-id="${CSS.escape(nextId)}"]`); target = next && box(next); }
    if (!target) return;
    const delta = target.getBoundingClientRect().top - top;
    if (Math.abs(delta) >= 1) main.scrollTo({ top: main.scrollTop + delta, behavior: "instant" });
  };
  settle();
  // 遅れて高さが決まるカードの分を、次の描画でもう一度合わせる（指やホイールで動かし始めていたら触らない）
  let moved = false;
  const stop = () => { moved = true; };
  for (const type of ["touchmove", "wheel"]) main.addEventListener(type, stop, { once: true, passive: true });
  window.requestAnimationFrame(() => {
    if (!moved) settle();
    window.requestAnimationFrame(() => {
      if (!moved) settle();
      main.style.overflowAnchor = "";
      for (const type of ["touchmove", "wheel"]) main.removeEventListener(type, stop);
    });
  });
  return result;
}

// 一覧の描き直しで、中身が同じカードは作り直さずそのまま使う。
// 全部作り直すと、カードの高さの控えが消えて画面の長さが一瞬で数千px変わり、スクロールの位置がずれていた（2027-01-01）
function setFacilityListHtml(html) {
  const list = el.facilityList;
  if (!list.children?.length || typeof document.createElement !== "function") { list.innerHTML = html; return; }
  const template = document.createElement("template");
  template.innerHTML = html;
  const fresh = template.content ? [...template.content.children] : [];
  const keyOf = (node) => node.dataset?.insight ? `insight:${node.dataset.insight}` : node.querySelector?.("[data-id]")?.dataset.id || node.dataset?.id || node.className;
  const current = new Map([...list.children].map((node) => [keyOf(node), node]));
  const shared = fresh.filter((node) => current.has(keyOf(node))).length;
  if (!fresh.length || shared < Math.min(fresh.length, current.size) / 2) { list.innerHTML = html; return; }
  let cursor = list.firstElementChild;
  for (const node of fresh) {
    const key = keyOf(node);
    const old = current.get(key);
    current.delete(key);
    if (old && cursor === old) cursor = old.nextElementSibling;
    const keep = old && (old.outerHTML === node.outerHTML || (old.dataset.insight && !node.childElementCount));
    if (keep) { if (old.nextElementSibling !== cursor) list.insertBefore(old, cursor); continue; }
    if (old && old.nextElementSibling === cursor) old.replaceWith(node);
    else { old?.remove(); list.insertBefore(node, cursor); }
  }
  for (const node of current.values()) node.remove();
  while (cursor) { const next = cursor.nextElementSibling; if (!fresh.includes(cursor) && cursor.isConnected) cursor.remove(); cursor = next; }
}

function stampFacility(facility) {
  const status = getFacilityStatus(facility);
  if (state.visited[facility.id] || status) {
    if (status) showToast(`${facility.name} は${status.badge}のため押印できません`);
    return;
  }
  const beforeVisitedTotal = Object.keys(state.visited).length;
  const beforeTitle = getCurrentTitle(beforeVisitedTotal);
  const wasPrefMastered = isPrefectureMastered(facility.prefecture);
  const aroma = AROMAS[Math.floor(Math.random() * AROMAS.length)];
  state.visited[facility.id] = {
    at: new Date().toISOString(),
    aroma,
  };
  delete state.removedStamps[facility.id];
  delete state.wishlist[facility.id];
  saveState();
  track("stamp_add", { facility_id: facility.id, prefecture: facility.prefecture || "", facility_name: facility.name, ...(activeView === "NewsArticle" ? { via: "news" } : {}) });
  queueRankingSync();
  justStampedId = facility.id;
  if (settings.vibration && "vibrate" in navigator && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate([20, 30, 20]);
  renderAll();
  justStampedId = null;
  const afterVisitedTotal = beforeVisitedTotal + 1;
  const afterTitle = getCurrentTitle(afterVisitedTotal);
  const prefMastered = !wasPrefMastered && isPrefectureMastered(facility.prefecture);
  showToastWithAction(`${facility.name} を押印。今日の余韻は${aroma}`, "取り消す", () => keepListPlace(facility.id, () => unstampFacility(facility)));
  if (prefMastered) {
    // 県マスターのときだけ短い祝福を先に出し、既存の認定ダイアログはその後に続ける
    showCelebration({
      title: `${facility.prefecture}マスター達成！`,
      body: `${facility.prefecture}の対象施設をすべて巡りました。`,
    });
    window.setTimeout(() => showAchievement({
      eyebrow: "PREFECTURE MASTER",
      title: `${facility.prefecture}のマスターサウナー認定`,
      body: "開業予定・要確認を除くサ印をすべて集めました。",
    }), 2000);
  } else if (afterTitle.count > beforeTitle.count) {
    // 最初の押印のときだけ短い祝福を先に出す（称号ダイアログはその後に続ける）。それ以外の称号獲得では出さない
    const isFirstStamp = beforeVisitedTotal === 0;
    if (isFirstStamp) {
      showCelebration({
        title: "はじめてのサ印！",
        body: "サ印帳の最初の一湯です。ここから全国を巡っていきましょう。",
      });
    }
    window.setTimeout(() => showAchievement({
      eyebrow: "NEW TITLE",
      title: `${afterTitle.title} 認定`,
      body: `${afterVisitedTotal}湯のサ印を集めました。次の一湯がまた近づいています。`,
    }), isFirstStamp ? 2000 : 220);
  }
}

let lastRemovedStamp = null;

function unstampFacility(facility) {
  if (!state.visited[facility.id]) return;
  lastRemovedStamp = { facility, entry: state.visited[facility.id] };
  delete state.visited[facility.id];
  state.removedStamps[facility.id] = new Date().toISOString();
  saveState();
  track("stamp_remove", { facility_id: facility.id, prefecture: facility.prefecture || "", facility_name: facility.name });
  queueRankingSync();
  renderAll();
  showToastWithAction(`${facility.name} の押印を取り消しました。サ活ログとメモは残ります`, "元に戻す", () => keepListPlace(facility.id, undoLastUnstamp));
}

function undoLastUnstamp() {
  if (!lastRemovedStamp) return;
  const { facility, entry } = lastRemovedStamp;
  lastRemovedStamp = null;
  state.visited[facility.id] = entry;
  delete state.removedStamps[facility.id];
  saveState();
  queueRankingSync();
  renderAll();
  showToast(`${facility.name} の押印を戻しました`);
}

function toggleWishlist(facility) {
  if (state.wishlist[facility.id]) {
    delete state.wishlist[facility.id];
    showToast(`${facility.name} を行きたいから外しました`);
    track("wishlist_remove", { facility_id: facility.id, prefecture: facility.prefecture || "" });
  } else {
    state.wishlist[facility.id] = { at: new Date().toISOString() };
    showToast(`${facility.name} を行きたいに追加しました（記録タブで見られます）`);
    track("wishlist_add", { facility_id: facility.id, prefecture: facility.prefecture || "", ...(activeView === "NewsArticle" ? { via: "news" } : {}) });
  }
  saveState();
  renderAll();
}

function toggleFavorite(facility) {
  if (state.favorites[facility.id]) {
    delete state.favorites[facility.id];
    showToast(`${facility.name} をお気に入りから外しました`);
    track("favorite_remove", { facility_id: facility.id, prefecture: facility.prefecture || "" });
  } else {
    state.favorites[facility.id] = { at: new Date().toISOString() };
    showToast(`${facility.name} をお気に入りに追加しました（記録タブで見られます）`);
    track("favorite_add", { facility_id: facility.id, prefecture: facility.prefecture || "" });
  }
  saveState();
  renderAll();
}

function focusQuestFacility(facility) {
  selectedPrefecture = facility.prefecture;
  activeFilter = "all";
  visibleLimit = 36;
  el.searchInput.value = facility.name;
  renderSearchClearButton();
  setSearchTerm(facility.name);
  setView("Explore");
  showToast(`${facility.name} を表示しました`);
}

function addQuestWishlist(facility) {
  if (state.wishlist[facility.id]) {
    showToast(`${facility.name} はすでに行きたい候補です`);
    return;
  }
  state.wishlist[facility.id] = { at: new Date().toISOString(), quest: true };
  saveState();
  renderAll();
  showToast(`${facility.name} を行きたいに入れました`);
}

function drawQuestFacility() {
  const pool = getQuestPool();
  if (!pool.length) {
    questFacilityId = "";
    renderQuestPanel();
    showToast("今の条件で未押印候補がありません");
    return;
  }
  const currentIndex = pool.findIndex((facility) => facility.id === questFacilityId);
  const nextIndex = pool.length === 1 ? 0 : (Math.floor(Math.random() * (pool.length - 1)) + currentIndex + 1) % pool.length;
  questFacilityId = pool[nextIndex].id;
  renderQuestPanel();
  showToast(`${pool[nextIndex].name} が出ました`);
}

function openSameshiForFacility(facility) {
  selectedSameshiPrefecture = facility?.prefecture || (selectedPrefecture !== "全国" ? selectedPrefecture : selectedSameshiPrefecture);
  setView("Sameshi");
}

function isInteractiveCardTarget(target) {
  return Boolean(target?.closest("button, a, input, textarea, select, label, summary, details, [data-no-card-open]"));
}

function saveFacilityMemo(facility, button) {
  const panel = button.closest(".memo-panel");
  const input = [...(panel?.querySelectorAll("[data-note-input]") || [])]
    .find((item) => item.dataset.noteInput === facility.id);
  const text = input?.value.trim() || "";
  if (!text) {
    deleteFacilityMemo(facility);
    return;
  }
  state.facilityMemos[facility.id] = {
    text,
    updatedAt: new Date().toISOString(),
  };
  delete memoDrafts[facility.id];
  invalidateFacilityCaches();
  saveState();
  renderAll();
  showToast(`${facility.name} のメモを保存しました`);
}

function deleteFacilityMemo(facility) {
  delete memoDrafts[facility.id];
  activityDrafts.delete(facility.id);
  if (!state.facilityMemos[facility.id]) {
    renderAll();
    return;
  }
  delete state.facilityMemos[facility.id];
  invalidateFacilityCaches();
  saveState();
  renderAll();
  showToast(`${facility.name} のメモを取り消しました`);
}

// 今日のようす：行った人が1タップで残す混み具合。選択式だけなので、書き込みの確認はいらない（2027-01-01）
const NOW_CROWD = ["空いてる", "ふつう", "混んでる", "待ちあり"];
const NOW_WATER = ["キンキン", "ちょうど", "ぬるめ"];
const nowReports = new Map();
const nowMine = new Map();
let nowRailRequested = false;

function nowAgo(time) {
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60000));
  return minutes < 2 ? "たった今" : minutes < 60 ? `${minutes}分前` : `${Math.floor(minutes / 60)}時間前`;
}

function renderNowBox(facility) {
  const id = escapeAttr(facility.id);
  const data = nowReports.get(facility.id);
  const mine = nowMine.get(facility.id);
  const latest = data?.today?.[0];
  const trend = (data?.trend || []).slice().sort((a, b) => b.n - a.n).slice(0, 4);
  return `<section class="now-box" aria-label="今日のようす">
    <h3 class="facility-h3">今日のようす</h3>
    ${latest ? `<p class="now-latest"><b class="now-chip is-c${latest.c}">${NOW_CROWD[latest.c]}</b>${latest.w === null || latest.w === undefined ? "" : `<span>水風呂 ${NOW_WATER[latest.w]}</span>`}<small>${nowAgo(latest.t)}の報告${data.today.length > 1 ? `・24時間で${data.today.length}件` : ""}</small></p>`
      : `<p class="now-empty">いま行っている人は、混み具合を1タップで教えてください。</p>`}
    <div class="now-buttons" role="group" aria-label="いまの混み具合を報告">${NOW_CROWD.map((label, i) => `<button type="button" data-action="now-crowd" data-level="${i}" data-id="${id}" aria-pressed="${mine?.c === i}">${label}</button>`).join("")}</div>
    ${mine ? `<div class="now-buttons now-water" role="group" aria-label="水風呂の冷たさを報告"><span>水風呂は？</span>${NOW_WATER.map((label, i) => `<button type="button" data-action="now-water" data-level="${i}" data-id="${id}" aria-pressed="${mine.w === i}">${label}</button>`).join("")}</div>` : ""}
    ${trend.length ? `<ul class="now-trend">${trend.map((x) => `<li><span>${escapeHtml(x.slot)}</span><i aria-hidden="true"><u style="width:${Math.round(((x.level + 0.4) / 3.4) * 100)}%"></u></i><b>${NOW_CROWD[Math.round(x.level)]}</b><small>${x.n}件</small></li>`).join("")}</ul>` : ""}
    <p class="now-note">行った人の報告です。サ印や口コミは付きません。</p>
  </section>`;
}

function refreshNowBox(facility) {
  const slot = document.getElementById(`nowSlot-${facility.id}`);
  if (slot) slot.innerHTML = renderNowBox(facility);
}

async function loadNowReports(facility) {
  if (IS_STATIC_LOCAL_PREVIEW) return;
  try {
    const url = new URL(NOW_ENDPOINT, document.baseURI || location.href);
    url.searchParams.set("facilityId", facility.id);
    const response = await fetch(url.href, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    const payload = await response.json();
    if (!response.ok || !payload.configured) return;
    nowReports.set(facility.id, payload);
    refreshNowBox(facility);
  } catch {
    // 取得できないときは、報告ボタンだけを出したままにする
  }
}

async function sendNowReport(facility, button) {
  const level = Number(button.dataset.level);
  const before = nowMine.get(facility.id);
  const mine = button.dataset.action === "now-crowd" ? { c: level, w: before?.w ?? null } : { c: before?.c, w: level };
  if (!Number.isInteger(mine.c)) return;
  nowMine.set(facility.id, mine);
  refreshNowBox(facility);
  try {
    const response = await fetch(new URL(NOW_ENDPOINT, document.baseURI || location.href).href, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${profile.authToken}` },
      body: JSON.stringify({ facilityId: facility.id, crowd: mine.c, ...(mine.w === null ? {} : { water: mine.w }) }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(String(response.status));
    nowReports.set(facility.id, await response.json());
    refreshNowBox(facility);
    showToast(button.dataset.action === "now-crowd" ? "ありがとうございます。今日のようすに載せました" : "水風呂の冷たさも載せました");
    track("now_report", { facility_id: facility.id, prefecture: facility.prefecture || "", kind: button.dataset.action, level });
  } catch (error) {
    if (before) nowMine.set(facility.id, before); else nowMine.delete(facility.id);
    refreshNowBox(facility);
    showToast(String(error?.message) === "429" ? "続けて押しすぎました。10分ほど待ってからお願いします" : "送れませんでした。電波のよい所でもう一度お願いします");
  }
}

// ホーム：24時間以内に届いたようすがあるときだけ出す（無いときは何も出さない）
async function loadNowRail() {
  const rail = document.getElementById("nowRail");
  if (!rail || IS_STATIC_LOCAL_PREVIEW) return;
  try {
    const url = new URL(NOW_ENDPOINT, document.baseURI || location.href);
    url.searchParams.set("recent", "1");
    const response = await fetch(url.href, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    const payload = await response.json();
    const items = (payload.recent || []).map((r) => ({ ...r, facility: getFacilityById(r.id) })).filter((r) => r.facility && NOW_CROWD[r.c]).slice(0, 8);
    if (!items.length) return;
    rail.innerHTML = `<h2>いま届いた、今日のようす</h2><div class="now-rail-list">${items.map((r) => `<a href="${escapeAttr(getFacilityDetailPath(r.facility))}" data-detail-card="${escapeAttr(r.facility.id)}"><b class="now-chip is-c${r.c}">${NOW_CROWD[r.c]}</b><strong>${escapeHtml(r.facility.name)}</strong><small>${escapeHtml(r.facility.prefecture || "")}・${nowAgo(r.t)}</small></a>`).join("")}</div>`;
    rail.hidden = false;
  } catch {
    // 取得できないときは出さない
  }
}

async function loadFacilityReviews(facilityId, { force = false } = {}) {
  if (/Googlebot|bingbot/i.test(globalThis.navigator?.userAgent || "")) return; // 検索エンジンの巡回を、ページそのものへ回す（robots.txt でも /api/ を外している）
  if (!facilityId || IS_STATIC_LOCAL_PREVIEW || reviewRequests.has(facilityId) || (!force && facilityReviewLoadedIds.has(facilityId))) return;
  reviewRequests.add(facilityId);
  try {
    const ids = getReviewFacilityIds(facilityId);
    const responses = await Promise.allSettled(ids.map(async (id) => {
      const url = new URL(REVIEWS_ENDPOINT, document.baseURI || location.href);
      url.searchParams.set("facilityId", id);
      const response = await fetch(url.href, { headers: { accept: "application/json", authorization: `Bearer ${profile.authToken}` }, signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error("reviews-load-failed");
      const payload = await response.json();
      if (payload.configured === false || !Array.isArray(payload.reviews)) throw new Error("reviews-storage-not-configured");
      return normalizeReviews(payload.reviews);
    }));
    responses.forEach((response, index) => {
      if (response.status === "fulfilled") facilityReviews[ids[index]] = response.value;
    });
    reviewsConfigured = responses.every(response => response.status === "fulfilled");
    if (reviewsConfigured) facilityReviewLoadedIds.add(facilityId);
    else facilityReviewLoadedIds.delete(facilityId);
  } catch {
    reviewsConfigured = false;
  } finally {
    reviewRequests.delete(facilityId);
    const facility = getFacilityById(facilityId);
    const list = document.getElementById(`reviewList-${facilityId}`);
    if (facility && list) {
      list.innerHTML = renderReviewList(facility);
      const count = list.closest(".review-panel")?.querySelector(".panel-head > span");
      if (count) count.textContent = `${getFacilityReviews(facilityId).length}件`;
    }
  }
}


async function deleteFacilityReview(facility, reviewId) {
  if (!reviewId) return;
  const ids = getReviewFacilityIds(facility.id);
  const storedId = ids.find(id => [...(facilityReviews[id] || []), ...(state.facilityReviews[id] || [])].some(review => review.id === reviewId));
  if (!storedId) { showToast("口コミを確認できません。再取得してください"); return; }
  if (!IS_STATIC_LOCAL_PREVIEW && !String(reviewId).startsWith("local-")) {
    try {
      const url = new URL(REVIEWS_ENDPOINT, document.baseURI || location.href);
      url.searchParams.set("facilityId", storedId);
      url.searchParams.set("reviewId", reviewId);
      url.searchParams.set("clientId", profile.id || "");
      const response = await fetch(url.href, { method: "DELETE", headers: { accept: "application/json", authorization: `Bearer ${profile.authToken}` }, signal: AbortSignal.timeout(12000) });
      if (response.ok) {
        const payload = await response.json();
        if (payload.configured === false || !Array.isArray(payload.reviews) || payload.reviews.some(review => review.id === reviewId)) {
          showToast("口コミの削除を確認できませんでした。再取得してください");
          return;
        }
        facilityReviews[storedId] = normalizeReviews(payload.reviews || []);
        renderAll();
        showToast("口コミを削除しました");
        return;
      }
      showToast(response.status === 403 ? "この端末では削除できない口コミです。修正窓口へご連絡ください" : "削除できませんでした。再試行してください");
      return;
    } catch {
      reviewsConfigured = false;
      showToast("削除できませんでした。通信を確認して再試行してください");
      return;
    }
  }
  const next = (state.facilityReviews[storedId] || []).filter((review) => review.id !== reviewId);
  state.facilityReviews[storedId] = next;
  saveState();
  renderAll();
  showToast("口コミを削除しました");
}

async function stampFacilityReview(facility, reviewId, button) {
  if (!reviewId || IS_STATIC_LOCAL_PREVIEW) { if (IS_STATIC_LOCAL_PREVIEW) showToast("プレビューでは「それな」を押せません"); return; }
  const ids = getReviewFacilityIds(facility.id);
  const storedId = ids.find(id => (facilityReviews[id] || []).some(review => review.id === reviewId));
  if (!storedId) { showToast("口コミを確認できません。再取得してください"); return; }
  if (button) { button.classList.remove("stamp-press-anim"); void button.offsetWidth; button.classList.add("stamp-press-anim"); }
  try {
    const response = await fetch(REVIEWS_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${profile.authToken}` },
      body: JSON.stringify({ action: "stamp", facilityId: storedId, reviewId, clientId: profile.id || "" }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error("stamp-failed");
    const payload = await response.json();
    if (!Array.isArray(payload.reviews)) throw new Error("stamp-failed");
    facilityReviews[storedId] = normalizeReviews(payload.reviews);
    const updated = (facilityReviews[storedId] || []).find((review) => review.id === reviewId);
    const list = document.getElementById(`reviewList-${facility.id}`);
    if (list) list.innerHTML = renderReviewList(facility);
    showToast(updated?.stamped ? "「それな」を押しました" : "「それな」を取り消しました");
  } catch {
    showToast("「それな」を押せませんでした。通信を確認して再試行してください");
  }
}

function getFacilityReviews(facilityId) {
  return normalizeReviews(getReviewFacilityIds(facilityId).flatMap(id => [...(facilityReviews[id] || []), ...(state.facilityReviews[id] || [])]));
}

function getReviewFacilityIds(facilityId) {
  const evidence = getFacilityEvidence(getFacilityById(facilityId) || { id: facilityId });
  return uniqueStrings([facilityId, ...(evidence?.ids || [])]);
}

async function submitContactForm(event) {
  event.preventDefault();
  const form = new FormData(el.contactForm);
  const payload = {
    type: String(form.get("type") || "").trim(),
    organization: String(form.get("organization") || "").trim(),
    name: String(form.get("name") || "").trim(),
    email: String(form.get("email") || "").trim(),
    website: String(form.get("website") || "").trim(),
    prefecture: String(form.get("prefecture") || "").trim(),
    message: String(form.get("message") || "").trim(),
    page: location.href,
  };
  if (!payload.type || !payload.email || !payload.message || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
    setContactStatus("種別、返信先メール、内容を確認してください。", true);
    return;
  }

  const submitButton = el.contactForm.querySelector('button[type="submit"]');
  if (submitButton) submitButton.disabled = true;
  setContactStatus("送信しています。", false);

  if (!IS_STATIC_LOCAL_PREVIEW) {
    try {
      const response = await fetch(CONTACT_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error("contact-save-failed");
      const result = await response.json();
      if (result.configured !== false) {
        el.contactForm.reset();
        renderContactPage();
        setContactStatus("送信しました。返信が必要な内容は確認後に連絡します。", false);
        track("contact_submit", { type: payload.type, configured: true });
        showToast("お問い合わせを送信しました");
        return;
      }
    } catch {
      // Fall back to a prefilled mail client below.
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  }

  if (submitButton) submitButton.disabled = false;
  openContactMail(payload);
  track("contact_submit", { type: payload.type, configured: false });
  setContactStatus("保存先が未接続のため、問い合わせ本文をコピーできる形で表示しました。", false);
}

function setContactStatus(message, isError) {
  if (!el.contactStatus) return;
  el.contactStatus.textContent = message;
  el.contactStatus.classList.toggle("is-error", Boolean(isError));
}

function openContactMail(payload) {
  const body = [
    `お問い合わせ種別: ${payload.type}`,
    `事業者名・施設名: ${payload.organization || "未入力"}`,
    `担当者名: ${payload.name || "未入力"}`,
    `返信先: ${payload.email}`,
    `Web/予約ページ: ${payload.website || "未入力"}`,
    `都道府県・エリア: ${payload.prefecture || "未入力"}`,
    "",
    payload.message,
    "",
    `送信ページ: ${payload.page}`,
  ].join("\n");
  navigator.clipboard?.writeText(body).catch(() => null);
  window.prompt("お問い合わせ本文をコピーして、運営者の連絡先へ送ってください", body);
}

function shareFacilityMemo(facility) {
  const memo = getFacilityMemo(facility.id);
  if (!memo) {
    showToast("共有するメモがありません");
    return;
  }
  const text = [
    `サ印帳: ${facility.name}`,
    [facility.prefecture, facility.city].filter(Boolean).join(" / "),
    memo.text,
    "#サ印帳 #サウナ",
  ].filter(Boolean).join("\n");
  const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
  track("share", { method: "x_note", facility_id: facility.id, prefecture: facility.prefecture || "" });
  window.open(url, "_blank", "noopener,noreferrer");
}

function shareFacility(facility) {
  const detail = [facility.prefecture, facility.city].filter(Boolean).join(" / ");
  const address = getFacilityAddress(facility);
  const tags = getFacilityFeatures(facility).slice(0, 4);
  const text = [
    `サ印帳でおすすめ: ${facility.name}`,
    detail,
    address ? `住所: ${address}` : "",
    tags.length ? `特徴: ${tags.join("・")}` : "",
    "#サ印帳 #サウナ",
  ].filter(Boolean).join("\n");
  const params = new URLSearchParams({ text });
  params.set("url", getFacilityDetailUrl(facility));
  track("share", { method: "x_facility", facility_id: facility.id, prefecture: facility.prefecture || "" });
  window.open(`https://twitter.com/intent/tweet?${params.toString()}`, "_blank", "noopener,noreferrer");
}

async function shareFacilityNative(facility) {
  const detail = [facility.prefecture, facility.city].filter(Boolean).join(" / ");
  const shareData = {
    title: `${facility.name} | サ印帳`,
    text: [`次のサウナ候補: ${facility.name}`, detail].filter(Boolean).join("\n"),
    url: getFacilityDetailUrl(facility),
  };
  if (navigator.share) {
    try {
      await navigator.share(shareData);
      track("share", { method: "webshare_facility", facility_id: facility.id, prefecture: facility.prefecture || "" });
      return;
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${shareData.text}\n${shareData.url}`);
    track("share", { method: "copy_facility", facility_id: facility.id, prefecture: facility.prefecture || "" });
    showToast("施設URLをコピーしました。LINEなどに貼り付けられます");
  } catch {
    window.prompt("施設URLをコピーしてください", shareData.url);
  }
}

async function shareApp() {
  const shareData = {
    title: "サ印帳 | サウナスタンプラリー",
    text: APP_SHARE_TEXT,
    url: getCurrentShareUrl(),
  };
  if (navigator.share) {
    try {
      await navigator.share(shareData);
      track("share", { method: "webshare", view: activeView });
      return;
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
  }
  const params = new URLSearchParams({ text: shareData.text, url: shareData.url });
  track("share", { method: "x_app", view: activeView });
  window.open(`https://twitter.com/intent/tweet?${params.toString()}`, "_blank", "noopener,noreferrer");
}

async function copyAppUrl() {
  const url = getCurrentShareUrl();
  try {
    await navigator.clipboard.writeText(url);
    track("share", { method: "copy", view: activeView });
    showToast("URLをコピーしました");
  } catch {
    window.prompt("URLをコピーしてください", url);
  }
}

async function copyPromotionText(indexValue) {
  const index = Number(indexValue);
  const item = PROMOTION_COPY_OPTIONS[index];
  if (!item) return;
  try {
    await navigator.clipboard.writeText(item.text);
    showToast(`${item.label}向け告知文をコピーしました`);
  } catch {
    window.prompt("告知文をコピーしてください", item.text);
  }
}

function shareToLine() {
  const url = new URL("https://social-plugins.line.me/lineit/share");
  url.searchParams.set("url", getCurrentShareUrl());
  track("share", { method: "line", view: activeView });
  window.open(url.href, "_blank", "noopener,noreferrer");
}

function getCurrentShareUrl() {
  if (location.protocol.startsWith("http")) return location.href;
  return APP_URL;
}

async function loadSharedFacilities() {
  try {
    const response = await fetch(SHARED_FACILITIES_ENDPOINT, { headers: { accept: "application/json" } });
    if (!response.ok) return;
    const payload = await response.json();
    sharedFacilitiesConfigured = payload.configured !== false;
    sharedFacilities = normalizeSharedFacilities(payload.facilities || []);
    invalidateFacilityCaches();
    renderAll();
  } catch {
    sharedFacilitiesConfigured = false;
  } finally {
    renderSharedHint();
  }
}

async function publishSharedFacility(facility) {
  const response = await fetch(SHARED_FACILITIES_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      name: facility.name,
      prefecture: facility.prefecture,
      city: facility.city,
      address: facility.address || "",
      features: facility.features || [],
    }),
  });
  if (!response.ok) throw new Error("shared-save-failed");
  const payload = await response.json();
  return { facility: normalizeSharedFacility(payload.facility), duplicate: Boolean(payload.duplicate) };
}

function mergeSharedFacility(facility) {
  if (!facility) return;
  const key = facilityDuplicateKey(facility);
  sharedFacilities = [
    ...sharedFacilities.filter((item) => facilityDuplicateKey(item) !== key),
    facility,
  ].sort((a, b) => a.prefecture.localeCompare(b.prefecture, "ja") || a.name.localeCompare(b.name, "ja"));
  invalidateFacilityCaches();
}

function normalizeSharedFacilities(values) {
  if (!Array.isArray(values)) return [];
  const normalized = values.map(normalizeSharedFacility).filter(Boolean);
  return dedupeFacilities(normalized);
}

function normalizeSharedFacility(value) {
  if (!value || typeof value !== "object") return null;
  const name = String(value.name || "").trim().slice(0, 64);
  const prefecture = String(value.prefecture || "").trim();
  if (!name || !PREFECTURES.some((pref) => pref.name === prefecture)) return null;
  const features = normalizeFeatures(value.features || value.tags || []);
  return {
    id: typeof value.id === "string" ? value.id : `shared-${Date.now().toString(36)}`,
    name,
    prefecture,
    city: String(value.city || "").trim().slice(0, 40),
    address: String(value.address || "").trim().slice(0, 96),
    trait: value.trait || inferTraitFromFeatures(features),
    tags: ["みんなの追加", ...features],
    features,
    source: "みんなの追加",
    sourceUrl: "",
    shared: true,
  };
}

function renderSharedHint() {
  if (!el.sharedAddHint) return;
  el.sharedAddHint.textContent = sharedFacilitiesConfigured
    ? "追加した施設は、公開候補として他のユーザーにも表示されます。"
    : "共有ストレージ未接続時は、この端末の候補として保存します。";
}

async function reloadAppFresh() {
  try {
    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.update().catch(() => null)));
    }
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.startsWith("saincho-")).map((key) => caches.delete(key)));
    }
  } catch {
    // Reload still helps when cache APIs are unavailable or blocked.
  } finally {
    location.replace(`${location.pathname}${location.search ? `${location.search}&` : "?"}refresh=${Date.now()}${location.hash}`);
  }
}

const SAUNACHELIN_QUERY_PATTERN = /^(?:(?:サウナシュラン|サウナシェラン|サウナチェリン|saunachelin|saunashuran)(?:(20\d{2})年?)?|シュラン)$/;
const SAUNACHELIN_HALL_OF_FAME_IDS = new Set(["manual-aichi-wellbe-sakae", "st-kumamoto-82", "st-kanagawa-4", "official-saga-mifuneyama-rakan", "st-nagano-4544", "sc2025-ochiairo", "si-hokkaido-4521", "si-tokyo-67270"]);

// 受賞クエリなら対象年（年指定なしは 0）を、受賞クエリでなければ null を返す
function getSaunachelinAwardYear(value) {
  for (const token of [normalizeSearchToken(value), normalizeKanaLoose(value)]) {
    const match = SAUNACHELIN_QUERY_PATTERN.exec(token);
    if (match) return match[1] ? Number(match[1]) : 0;
  }
  return null;
}

function getSaunachelinAwardYears(facility) {
  return (facility.tags || [])
    .map((tag) => /^saunachelin\s+(20\d{2})$/i.exec(String(tag).trim()))
    .filter(Boolean)
    .map((match) => Number(match[1]))
    .sort((a, b) => a - b);
}

function isSaunachelinAwardFacility(facility, year) {
  const years = getSaunachelinAwardYears(facility);
  return year ? years.includes(year) : years.length > 0;
}

function splitSaunachelinAwardYears(facility, years) {
  const specials = new Set(facility.specialAwardYears || []);
  return {
    regular: years.filter((year) => !specials.has(year)),
    special: years.filter((year) => specials.has(year)),
  };
}

function renderSaunachelinAwardRow(facility) {
  const years = getSaunachelinAwardYears(facility);
  if (!years.length) return "";
  const ids = [facility.id, ...(facility.legacyIds || [])];
  const hallOfFame = ids.some((id) => SAUNACHELIN_HALL_OF_FAME_IDS.has(id));
  const { regular, special } = splitSaunachelinAwardYears(facility, years);
  const parts = [];
  if (regular.length) parts.push(`${regular.join("・")}年 受賞`);
  if (special.length) parts.push(`${special.join("・")}年 特別賞`);
  return `<div><dt>サウナシュラン</dt><dd>${parts.join("／")}（TTNE主催）${hallOfFame ? "／殿堂入り" : ""} <a href="https://www.saunachelin.com/" target="_blank" rel="noreferrer">公式サイト</a></dd></div>`;
}

function renderSaunachelinAwardBadge(facility) {
  const years = getSaunachelinAwardYears(facility);
  if (!years.length) return "";
  const ids = [facility.id, ...(facility.legacyIds || [])];
  const hallOfFame = ids.some((id) => SAUNACHELIN_HALL_OF_FAME_IDS.has(id));
  const { regular, special } = splitSaunachelinAwardYears(facility, years);
  const parts = [];
  if (regular.length) parts.push(`${regular.join("・")} 受賞`);
  if (special.length) parts.push(`${special.join("・")} 特別賞`);
  return `<span class="award-badge">SAUNACHELIN ${parts.join("／")}${hallOfFame ? "／殿堂入り" : ""}</span>`;
}

let facilitySortMode = "standard";

function facilityInfoRank(facility) {
  return (getFacilityEvidence(facility) ? 2 : 0) + (facility.address ? 1 : 0);
}

function applyFacilitySort(list) {
  if (facilitySortMode === "name") return [...list].sort((a, b) => a.name.localeCompare(b.name, "ja"));
  if (facilitySortMode === "verified") return [...list].sort((a, b) => facilityInfoRank(b) - facilityInfoRank(a));
  return list;
}

function getFilteredFacilities({ ignoreFeatures = false } = {}) {
  const awardYear = searchTerm ? getSaunachelinAwardYear(searchTerm) : null;
  const needsSearchIndex = searchNeedles.length > 0 || selectedFeatureFilters.size > 0;
  if (!needsSearchIndex) {
    return applyFacilitySort(getFacilities().filter((facility) => {
      const selected = selectedPrefecture === "全国" || facility.prefecture === selectedPrefecture;
      const matchesFilter =
        activeFilter === "all" ||
        (activeFilter === "unvisited" && !state.visited[facility.id]) ||
        (activeFilter === "wishlist" && state.wishlist[facility.id]) ||
        (activeFilter === "favorite" && state.favorites[facility.id]);
      return selected && matchesFilter;
    }));
  }

  return applyFacilitySort(getFacilitySearchRecords().filter(({ facility, features, haystack }) => {
    const selected = selectedPrefecture === "全国" || facility.prefecture === selectedPrefecture;
    const matchesSearch = awardYear !== null
      ? isSaunachelinAwardFacility(facility, awardYear)
      : (!searchNeedles.length || matchesSearchBlob(haystack, searchNeedles));
    const matchesFeatures = ignoreFeatures || [...selectedFeatureFilters].every((feature) => features.includes(feature));
    const matchesFilter =
      activeFilter === "all" ||
      (activeFilter === "unvisited" && !state.visited[facility.id]) ||
      (activeFilter === "wishlist" && state.wishlist[facility.id]) ||
      (activeFilter === "favorite" && state.favorites[facility.id]);
    return selected && matchesSearch && matchesFeatures && matchesFilter;
  }).map(({ facility }) => facility));
}

function getFacilities({ includeFitness = false } = {}) {
  if (!facilitiesCache) {
    const custom = state.customFacilities.map((facility) => ({
      ...facility,
      features: normalizeFeatures(facility.features || facility.tags || []),
      trait: facility.trait || inferTraitFromFeatures(facility.features || facility.tags || []),
      tags: facility.tags?.length ? facility.tags : ["マイサウナ"],
    }));
    facilitiesCache = dedupeFacilities([...SEED_FACILITIES, ...sharedFacilities, ...custom].map(applyFacilityEvidence)).map(applyFacilityEvidence);
  }
  if (includeFitness) return facilitiesCache;
  if (discoveryFacilitiesSource !== facilitiesCache) {
    discoveryFacilitiesSource = facilitiesCache;
    discoveryFacilitiesCache = facilitiesCache.filter(facility => !isFitnessFacility(facility));
  }
  return discoveryFacilitiesCache;
}

function getFavoriteFacilities() {
  return getFacilities({ includeFitness: true })
    .filter((facility) => state.favorites[facility.id])
    .sort((a, b) => {
      const aTime = state.favorites[a.id]?.at || "";
      const bTime = state.favorites[b.id]?.at || "";
      return bTime.localeCompare(aTime) || a.name.localeCompare(b.name, "ja");
    });
}

function getWishlistFacilities() {
  return getFacilities({ includeFitness: true })
    .filter((facility) => state.wishlist[facility.id])
    .sort((a, b) => {
      const aTime = state.wishlist[a.id]?.at || "";
      const bTime = state.wishlist[b.id]?.at || "";
      return bTime.localeCompare(aTime) || a.name.localeCompare(b.name, "ja");
    });
}

function getFacilitySearchRecords() {
  return facilitySearchCache || [];
}

function ensureFacilitySearchRecords({ background = false } = {}) {
  if (!background) hurrySearchIndex();
  const memoSignature = getFacilityMemoSearchSignature();
  if (facilitySearchCache && facilitySearchMemoSignature === memoSignature) return Promise.resolve(facilitySearchCache);
  if (facilitySearchBuild) return facilitySearchBuild;
  const version = facilityCacheVersion;
  const facilities = getFacilities();
  facilitySearchBuild = (async () => {
    // 地名の読みは索引づくりと並行して読み込み、索引が使えるようになる前にそろえる
    const readingsReady = loadPlaceReadings();
    const records = [];
    const buildStart = performance.now();
    let sliceStart = performance.now();
    let yieldWaitMs = 0;
    let idleBudget = 6; // 空き時間のときに一度に使う時間（ミリ秒）。ブラウザが知らせる空きに合わせ、長くても24
    for (const facility of facilities) {
      records.push(createFacilitySearchRecord(facility));
      if (performance.now() - sliceStart >= (searchBuildUrgent ? 16 : idleBudget)) {
        const waitStart = performance.now();
        if (searchBuildUrgent) await yieldSearchWork();
        else idleBudget = await waitForSearchIdle();
        yieldWaitMs += performance.now() - waitStart;
        if (version !== facilityCacheVersion) return null;
        sliceStart = performance.now();
      }
    }
    if (el.searchResultsStatus) {
      el.searchResultsStatus.dataset.searchIndexWorkMs = (performance.now() - buildStart - yieldWaitMs).toFixed(1);
      el.searchResultsStatus.dataset.searchIndexYieldMs = yieldWaitMs.toFixed(1);
    }
    await readingsReady;
    if (version !== facilityCacheVersion) return null;
    facilitySearchMemoSignature = memoSignature;
    facilitySearchCache = records;
    return records;
  })().finally(() => { facilitySearchBuild = null; });
  return facilitySearchBuild.then(records => records || ensureFacilitySearchRecords());
}

function waitForSearchIdle() {
  return new Promise((resolve) => {
    const done = (deadline) => {
      releaseSearchIdle = null;
      resolve(Math.max(4, Math.min(24, deadline?.timeRemaining?.() ?? 8)));
    };
    releaseSearchIdle = done;
    if ("requestIdleCallback" in window) window.requestIdleCallback(done);
    else window.setTimeout(done, 24);
  });
}

function yieldSearchWork() {
  if (typeof window.scheduler?.yield === "function") return window.scheduler.yield();
  if (typeof MessageChannel === "function") return new Promise(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      channel.port2.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
  return new Promise(resolve => window.setTimeout(resolve, 0));
}

function createFacilitySearchRecord(facility) {
    const memo = getFacilityMemo(facility.id);
    const features = getFacilityFeatures(facility);
    const haystack = buildSearchBlob([
      facility.name,
      ...(getFacilityEvidence(facility)?.searchAliases || []),
      facility.prefecture,
      facility.city,
      getFacilityAddress(facility),
      getFacilityMapSearchText(facility),
      facility.source,
      facility.note,
      facility.access,
      facility.facilityType,
      memo?.text,
      ...(getFacilityEvidence(facility)?.facts || []).map(row => `${row.label} ${row.value}`),
      ...features,
      ...features.flatMap((feature) => FEATURE_ALIASES[feature] || []),
      ...(facility.tags || []).filter(tag => !normalizeFeature(tag)),
    ]);
    return {
      facility,
      features,
      haystack,
      nameBlob: buildSearchBlob([facility.name]),
    };
}

function getFacilityMemoSearchSignature() {
  return Object.entries(state.facilityMemos)
    .map(([id, memo]) => `${id}:${memo?.updatedAt || ""}:${memo?.text || ""}`)
    .sort()
    .join("|");
}

function invalidateFacilityCaches() {
  facilityCacheVersion += 1;
  facilitiesCache = null;
  discoveryFacilitiesCache = null;
  discoveryFacilitiesSource = null;
  facilitySearchCache = null;
  facilitySearchMemoSignature = "";
  facilityFeatureCache = new Map();
}

function getFacilityMeta(facility) {
  return [facility.prefecture, facility.city, getFacilitySourceLabel(facility)].filter(Boolean).join(" / ");
}

function getFacilityAddress(facility) {
  return String(facility.address || "").trim();
}

function getFacilityDataQuality(facility) {
  const date = facility.addressCheckedAt || facility.sourceCheckedAt;
  if (date) return {
    level: facility.addressCheckedAt ? "address" : "source",
    label: facility.addressCheckedAt ? "住所を参照元で照合済み" : "参照ページ確認済み",
    description: `${date}に参照ページを確認しました。営業状況・料金は訪問前に施設公式で確認してください。`,
  };
  const hasAddress = Boolean(getFacilityAddress(facility));
  const hasOfficial = Boolean(String(facility.officialUrl || "").trim());
  const hasArea = Boolean(String(facility.city || "").trim());
  if (hasAddress && hasOfficial) {
    return {
      level: "official-address",
      label: "住所・公式リンク掲載あり",
      description: "住所と公式ページを掲載しています。営業時間、料金、休館日は訪問前に公式ページで再確認してください。",
    };
  }
  if (hasAddress) {
    return {
      level: "address",
      label: "住所掲載あり",
      description: "参照ページで確認できた住所を掲載しています。最新の営業状況は参照元または施設公式情報で確認してください。",
    };
  }
  if (hasArea) {
    return {
      level: "area",
      label: "市区町村まで掲載",
      description: "番地住所は未確認です。地図検索と参照ページを併用し、正確な場所を確認してから向かってください。",
    };
  }
  return {
    level: "name-only",
    label: "施設名・都道府県のみ",
    description: "詳細情報の補完を待っている候補です。参照ページで最新情報を確認し、誤りは修正窓口から知らせてください。",
  };
}

function getFacilityAreaLabel(facility) {
  return [facility.prefecture, facility.city].filter(Boolean).join(" / ");
}

function getFacilityCoordinate(facility) {
  const lat = Number(facility.lat);
  const lng = Number(facility.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 20 || lat > 46 || lng < 122 || lng > 154) return "";
  return `${lat},${lng}`;
}

function getFacilityMapSearchText(facility) {
  const address = getFacilityAddress(facility);
  if (address) return [facility.name, address].filter(Boolean).join(" ");
  const coordinate = getFacilityCoordinate(facility);
  if (coordinate) return coordinate;
  return [
    facility.name,
    facility.prefecture,
    facility.city,
  ].filter(Boolean).join(" ");
}

function getFacilityDirectionsUrl(facility) {
  const destination = getFacilityCoordinate(facility) || getFacilityMapSearchText(facility);
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  url.searchParams.set("destination", destination || facility.name);
  return url.href;
}

function getNearbySameshiUrl(facility) {
  const anchor = getFacilityAddress(facility)
    || [facility.name, getFacilityAreaLabel(facility)].filter(Boolean).join(" ");
  const query = `飲食店 ${anchor} 周辺`;
  const url = new URL("https://www.google.com/maps/search/");
  url.searchParams.set("api", "1");
  url.searchParams.set("query", query || `${facility.name} 飲食店`);
  return url.href;
}

function getFacilityPhotoUrl(facility) {
  const query = [facility.name, getFacilityAddress(facility) || facility.city, facility.prefecture]
    .filter(Boolean)
    .join(" ");
  if (!query) return "";
  const url = new URL("https://www.google.com/maps/search/");
  url.searchParams.set("api", "1");
  url.searchParams.set("query", query);
  return url.href;
}

function renderFacilityPhotoLink(facility) {
  const url = getFacilityPhotoUrl(facility);
  if (!url) return "";
  return `<a class="source-badge source-badge-photo" href="${escapeAttr(url)}" target="_blank" rel="noreferrer" data-photo-link data-id="${escapeAttr(facility.id)}" data-prefecture="${escapeAttr(facility.prefecture || "")}">写真を見る（Googleマップ）↗</a>`;
}

function renderLodgingLinks(facility) {
  const links = getLodgingLinks(facility).map((item) => item.affiliate
    ? `<a href="${escapeAttr(item.url)}" target="_blank" rel="nofollow sponsored noreferrer" data-affiliate-vendor="rakuten-travel" data-affiliate-item="${escapeAttr(item.label)}" data-affiliate-surface="facility-lodging">${escapeHtml(item.label)}</a>`
    : `<a href="${escapeAttr(item.url)}" target="_blank" rel="noreferrer">${escapeHtml(item.label)}</a>`).join("");
  return `${links}<p class="affiliate-disclosure">楽天トラベルはPR・広告リンク。予約により運営に報酬が入る場合があります。</p>`;
}

function getLodgingLinks(facility) {
  const query = getLodgingSearchQuery(facility);
  return [
    { label: "楽天トラベル", url: buildRakutenTravelAffiliateUrl(query), affiliate: true },
    { label: "一休", url: `https://www.ikyu.com/search?kwd=${encodeURIComponent(query)}` },
    { label: "Agoda", url: buildSearchUrl(`site:agoda.com ${query} Agoda`) },
  ];
}

function buildRakutenTravelAffiliateUrl(query) {
  const target = new URL("https://kw.travel.rakuten.co.jp/keyword/Search.do");
  target.searchParams.set("charset", "utf-8");
  target.searchParams.set("f_max", "30");
  target.searchParams.set("f_query", query);
  const url = new URL(RAKUTEN_AFFILIATE_URL);
  url.searchParams.set("pc", target.href);
  url.searchParams.set("link_type", "text");
  url.searchParams.set("ut", RAKUTEN_AFFILIATE_UT);
  return url.href;
}

function getLodgingSearchQuery(facility) {
  return [
    facility.name,
    getFacilityAreaLabel(facility),
    "近くの宿 ホテル",
  ].filter(Boolean).join(" ");
}

function buildSearchUrl(query) {
  const url = new URL("https://www.google.com/search");
  url.searchParams.set("q", query);
  return url.href;
}

function getFacilitySourceLabel(facility) {
  const source = String(facility.source || "").trim();
  const url = String(facility.sourceUrl || "");
  if (/指定リスト|地域照合|営業要確認/.test(source)) {
    if (/sauna-ikitai\.com/.test(url)) return "サウナイキタイ";
    if (/saunatime\.jp/.test(url)) return "SaunaTime";
    if (/supersento\.com/.test(url)) return "スーパー銭湯全国検索";
    if (/sauna-map\.com/.test(url)) return "サウナマップ";
    if (/yoriyu\.com/.test(url)) return "より湯";
    return url ? "参照元" : "";
  }
  return source || (url ? "参照元" : "");
}

function renderFacilitySourceBadge(facility) {
  const sourceLabel = getFacilitySourceLabel(facility);
  const officialUrl = String(facility.officialUrl || "").trim();
  const sourceUrl = String(facility.sourceUrl || "").trim();
  const links = [];
  if (officialUrl) {
    links.push(`<a class="source-badge source-badge-official" href="${escapeAttr(officialUrl)}" target="_blank" rel="noreferrer">公式サイト↗</a>`);
  }
  if (sourceUrl && sourceUrl !== officialUrl && !(officialUrl && sourceLabel === "公式")) {
    links.push(`<a class="source-badge" href="${escapeAttr(sourceUrl)}" target="_blank" rel="noreferrer">${escapeHtml(sourceLabel)}</a>`);
  }
  if (!links.length) return `<span class="source-badge">${escapeHtml(sourceLabel)}</span>`;
  return `<span class="source-badge-group">${links.join("")}</span>`;
}

function getDisplayTags(facility) {
  return getFacilityFeatures(facility).slice(0, 8);
}

function getFacilityFeatures(facility) {
  const signature = [
    facility.id,
    facility.name,
    facility.city,
    getFacilityAddress(facility),
    facility.note,
    facility.trait,
    ...(facility.features || []),
    ...(facility.tags || []),
  ].join("|");
  const cached = facilityFeatureCache.get(facility.id);
  if (cached?.signature === signature) return cached.features;

  const explicit = normalizeFeatures([...(facility.features || []), ...(facility.tags || [])]);
  let features;
  if (!getFacilityEvidence(facility) && ((facility.tags || []).includes("ユーザー指定追加") || (facility.tags || []).includes("みんなの追加"))) {
    features = normalizeFeatures([...explicit, ...(facility.tags || [])]);
    facilityFeatureCache.set(facility.id, { signature, features });
    return features;
  }

  /* Legacy tags have no field-level evidence and must not imply verified equipment. */
  features = normalizeFeatures(getVerifiedFeatures(facility));
  facilityFeatureCache.set(facility.id, { signature, features });
  return features;
}


function normalizeFeatures(values) {
  if (!Array.isArray(values)) return [];
  const selected = [];
  values.forEach((value) => {
    const feature = normalizeFeature(value);
    if (!feature) return;
    const conflict = FEATURE_CONFLICTS.get(feature);
    if (conflict) {
      const conflictIndex = selected.indexOf(conflict);
      if (conflictIndex >= 0) selected.splice(conflictIndex, 1);
    }
    if (!selected.includes(feature)) selected.push(feature);
  });
  return FEATURE_OPTIONS.filter((feature) => selected.includes(feature));
}

function normalizeFeature(value) {
  return FEATURE_NORMALIZE_MAP.get(normalizeText(value)) || "";
}

function inferTraitFromFeatures(values) {
  const features = normalizeFeatures(values);
  if (features.some((feature) => ["薪サウナ", "テントサウナ", "バレルサウナ"].includes(feature))) return "wood";
  if (features.some((feature) => ["宿泊可", "貸切可", "個室"].includes(feature))) return "private";
  if (features.includes("温泉付き")) return "onsen";
  if (features.includes("水風呂あり")) return "water";
  if (features.some((feature) => ["ドライサウナ", "遠赤外線サウナ", "熱波師あり"].includes(feature))) return "urban";
  return "custom";
}

function uniqueStrings(values) {
  return [...new Set(values.filter(Boolean))];
}

function moveToSearchPrefecture(value) {
  const term = normalizeText(value);
  const needles = createSearchNeedles(value);
  if (!term) return false;
  if (getSaunachelinAwardYear(value) !== null) return setSelectedPrefecture("全国");
  // 1文字だけでは県を切り替えない（「し」を打った時点で一覧が宮城県に切り替わり、次の文字で全国に戻るなど、入力のたびに結果が跳ねていた）
  if (normalizeCompact(term).length < 2) return false;

  const prefMatch = PREFECTURES.find((pref) => {
    const full = buildSearchBlob([pref.name]);
    const short = buildSearchBlob([shortPrefName(pref.name)]);
    return matchesSearchBlob(full, needles) || matchesSearchBlob(short, needles);
  });
  if (prefMatch) return setSelectedPrefecture(prefMatch.name);

  if (term.length < 2) return false;
  const records = getFacilitySearchRecords();
  const matchingFacilities = records.filter(({ haystack }) => matchesSearchBlob(haystack, needles));
  const matchedPrefectures = [...new Set(matchingFacilities.map(({ facility }) => facility.prefecture))];
  if (matchedPrefectures.length === 1) return setSelectedPrefecture(matchedPrefectures[0]);
  return setSelectedPrefecture("全国");
}

function setSelectedPrefecture(prefecture) {
  if (!prefecture || selectedPrefecture === prefecture) return false;
  selectedPrefecture = prefecture;
  visibleLimit = 36;
  return true;
}

function prefillAddFormFromSearch() {
  const name = el.searchInput.value.trim();
  setView("Add");
  if (name) el.addForm.elements.name.value = name;
  if (selectedPrefecture !== "全国") el.addForm.elements.prefecture.value = selectedPrefecture;
  window.setTimeout(() => el.addForm.elements.name.focus(), 80);
}

function findDuplicateFacility(candidate) {
  const candidateName = normalizeFacilityName(candidate.name);
  return getFacilities().find((facility) => (
    facility.prefecture === candidate.prefecture &&
    normalizeFacilityName(facility.name) === candidateName
  ));
}

function countVisitedByPrefecture() {
  return getFacilities().reduce((acc, facility) => {
    if (!state.visited[facility.id]) return acc;
    acc[facility.prefecture] = (acc[facility.prefecture] || 0) + 1;
    return acc;
  }, {});
}

function countFacilitiesByPrefecture() {
  return getFacilities().reduce((acc, facility) => {
    acc[facility.prefecture] = (acc[facility.prefecture] || 0) + 1;
    return acc;
  }, {});
}

function countEligibleFacilities() {
  return getFacilities().filter((facility) => !getFacilityStatus(facility));
}

function countEligibleFacilitiesByPrefecture() {
  return countEligibleFacilities().reduce((acc, facility) => {
    acc[facility.prefecture] = (acc[facility.prefecture] || 0) + 1;
    return acc;
  }, {});
}

function getPrefectureMasterProgress(prefecture) {
  const eligible = countEligibleFacilities().filter((facility) => facility.prefecture === prefecture);
  const visited = eligible.filter((facility) => state.visited[facility.id]).length;
  const percent = eligible.length ? Math.round((visited / eligible.length) * 100) : 0;
  return {
    eligible: eligible.length,
    visited,
    remaining: Math.max(0, eligible.length - visited),
    percent,
    mastered: eligible.length > 0 && visited >= eligible.length,
    halfMastered: eligible.length > 0 && visited < eligible.length && percent >= 50,
  };
}

function getNearestPrefectureGoal() {
  const scopedPrefecture = selectedPrefecture !== "全国" ? selectedPrefecture : "";
  const progresses = PREFECTURES.map((pref) => ({
    prefecture: pref.name,
    ...getPrefectureMasterProgress(pref.name),
  })).filter((item) => item.eligible > 0 && !item.mastered);
  const current = scopedPrefecture
    ? progresses.find((item) => item.prefecture === scopedPrefecture)
    : null;
  const target = current || progresses
    .filter((item) => item.visited > 0)
    .sort((a, b) => a.remaining - b.remaining || b.visited - a.visited)[0] || progresses[0];
  if (!target) return { label: "県マスター", value: "完走", hint: "全県認定" };
  if (target.visited === 0 && !current) {
    return { label: "県マスター", value: "あと1湯", hint: "最初の県へ" };
  }
  return {
    label: shortPrefName(target.prefecture),
    value: `あと${target.remaining}湯`,
    hint: "県マスター",
  };
}

function getQuestFacility() {
  const facilities = getFacilities();
  const current = facilities.find((facility) => facility.id === questFacilityId && !state.visited[facility.id] && !getFacilityStatus(facility));
  if (current) return current;
  const pool = getQuestPool();
  if (!pool.length) return null;
  const seed = hashString(`${selectedPrefecture}:${searchTerm}:${Object.keys(state.visited).length}:${Object.keys(state.wishlist).length}`);
  return pool[seed % pool.length];
}

function getQuestPool() {
  const filtered = getFilteredFacilities().filter((facility) => !state.visited[facility.id] && !getFacilityStatus(facility));
  if (filtered.length) return filtered.slice(0, selectedPrefecture === "全国" ? 180 : filtered.length);
  const eligible = countEligibleFacilities().filter((facility) => !state.visited[facility.id]);
  const wishlist = eligible.filter((facility) => state.wishlist[facility.id]);
  if (wishlist.length) return wishlist;
  const nearPref = getNearestPrefectureGoal();
  const nearPrefName = PREFECTURES.find((pref) => shortPrefName(pref.name) === nearPref.label)?.name;
  const nearPrefFacilities = nearPrefName ? eligible.filter((facility) => facility.prefecture === nearPrefName) : [];
  if (nearPrefFacilities.length) return nearPrefFacilities;
  return eligible.slice(0, 240);
}

function getQuestGoal() {
  const visitedTotal = Object.keys(state.visited).length;
  const nextTitle = getNextTitle(visitedTotal);
  if (nextTitle && nextTitle.count - visitedTotal <= 3) {
    return { value: `あと${nextTitle.count - visitedTotal}湯`, hint: `${nextTitle.title}が近い` };
  }
  const prefGoal = getNearestPrefectureGoal();
  if (/あと\d+湯/.test(prefGoal.value)) {
    return { value: prefGoal.value, hint: `${prefGoal.hint}: ${prefGoal.label}` };
  }
  const wishlistTotal = Object.keys(state.wishlist).length;
  if (!wishlistTotal) return { value: "あと1候補", hint: "未来の一湯を残す" };
  return { value: `${wishlistTotal}件候補`, hint: "行きたいを押印へ進める" };
}

function hashString(value) {
  let hash = 0;
  for (const char of String(value)) {
    hash = ((hash << 5) - hash + char.charCodeAt(0)) | 0;
  }
  return Math.abs(hash);
}

function isPrefectureMastered(prefecture) {
  return getPrefectureMasterProgress(prefecture).mastered;
}

function getMasteredPrefectures() {
  return PREFECTURES.filter((pref) => isPrefectureMastered(pref.name));
}

function getCurrentTitle(count) {
  return TITLE_MILESTONES.reduce((current, milestone) => (
    count >= milestone.count ? milestone : current
  ), TITLE_MILESTONES[0]);
}

function getNextTitle(count) {
  return TITLE_MILESTONES.find((milestone) => milestone.count > count) || null;
}

function startRankingPolling() {
  clearInterval(rankingPollTimer);
  rankingPollTimer = window.setInterval(() => {
    if (!document.hidden && activeView === "Stats") loadRanking();
  }, Math.max(RANKING_REFRESH_MS, 30000));
}

async function loadRanking() {
  if (rankingLoading) return;
  rankingLoading = true;
  try {
    const response = await fetch(RANKING_ENDPOINT, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error("ranking-load-failed");
    const payload = await response.json();
    rankingConfigured = payload.configured !== false;
    leaderboardEntries = normalizeRankingEntries(payload.entries || []);
    rankingUpdatedAt = new Date().toISOString();
    rankingLastError = rankingWriteError || (payload.configured === false ? "現在ランキングを公開できません。時間を置いて再試行してください。" : "");
  } catch {
    rankingConfigured = false;
    rankingLastError = rankingWriteError || "最新ランキングを取得できませんでした。前回の表示を保持しています。「更新」で再試行できます。";
  } finally {
    rankingLoading = false;
    renderLeaderboard();
  }
}

function queueRankingSync() {
  if (!isProfileComplete()) return;
  clearTimeout(rankingSyncTimer);
  rankingSyncTimer = window.setTimeout(() => syncRanking({ announce: false }), 700);
  queueBackup();
}

// 記録の自動バックアップ（ランキング登録のメールアドレスに紐づけ）。
// 登録済みの端末では、記録が変わるたびにサーバーへ保存する。別の端末や
// 新しいドメインで同じアドレス・ニックネームで登録し直すと、登録時に
// バックアップが合算で復元される（端末側の記録が消える事故への備え）。
let backupTimer = 0;
let backupSaving = false;

function queueBackup() {
  if (!isProfileComplete()) return;
  clearTimeout(backupTimer);
  backupTimer = window.setTimeout(() => { saveBackup(); }, 4000);
}

function hasAnyRecords(value) {
  if (!value || typeof value !== "object") return false;
  // 取り消しの控えだけが残った端末からも送る（送らないと、取り消した押印がバックアップに残り、復元で戻る）
  for (const field of [...RESTORE_MAP_FIELDS, "removedStamps"]) {
    const map = value[field];
    if (map && typeof map === "object" && Object.keys(map).length) return true;
  }
  return Array.isArray(value.customFacilities) && value.customFacilities.length > 0;
}

async function saveBackup(recover = false) {
  if (backupSaving || !isProfileComplete()) return;
  // 記録が完全に空の端末からはバックアップを作らない（移行直後の空の状態で
  // 「復元しました（0件）」と案内してしまう事故の防止）。
  if (!hasAnyRecords(state)) return;
  backupSaving = true;
  try {
    const response = await fetch(BACKUP_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${profile.authToken}` },
      body: JSON.stringify({ email: profile.email, nickname: profile.nickname, state, ...(recover ? { recover: true } : {}) }),
      signal: AbortSignal.timeout(12000),
    });
    if (response.status === 403 && !recover) {
      // 別の端末・ドメインで作られたバックアップがある場合は、登録時の
      // メールアドレスを本人確認として所有権を移してから保存し直す。
      backupSaving = false;
      await saveBackup(true);
      return;
    }
  } catch {
    // バックアップの失敗は利用を止めない。次の変更時に再試行される。
  } finally {
    backupSaving = false;
  }
}

const RESTORE_MAP_FIELDS = ["visited", "wishlist", "favorites", "facilityMemos", "facilityReviews", "visitLogs", "nearbyNotificationLog"];

function mergeStateForRestore(serverState, localState) {
  const merged = { ...serverState };
  for (const [key, value] of Object.entries(localState || {})) {
    if (merged[key] === undefined || merged[key] === "" || merged[key] === null) merged[key] = value;
  }
  for (const field of RESTORE_MAP_FIELDS) {
    const serverMap = serverState?.[field];
    const localMap = localState?.[field];
    if (serverMap && typeof serverMap === "object" || localMap && typeof localMap === "object") {
      merged[field] = { ...(serverMap || {}), ...(localMap || {}) };
    }
  }
  merged.removedStamps = { ...(serverState?.removedStamps || {}) };
  for (const [id, at] of Object.entries(localState?.removedStamps || {})) if (at > (merged.removedStamps[id] || "")) merged.removedStamps[id] = at;
  const serverCustom = Array.isArray(serverState?.customFacilities) ? serverState.customFacilities : [];
  const localCustom = Array.isArray(localState?.customFacilities) ? localState.customFacilities : [];
  if (serverCustom.length || localCustom.length) {
    const seen = new Set();
    merged.customFacilities = [...serverCustom, ...localCustom].filter((item) => {
      const id = item && item.id;
      if (!id) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }
  return merged;
}

if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && isProfileComplete()) {
      clearTimeout(backupTimer);
      saveBackup();
    }
  });
}

async function tryRestoreBackup({ announce = true } = {}) {
  if (!isProfileComplete()) return false;
  try {
    const response = await fetch(BACKUP_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${profile.authToken}` },
      body: JSON.stringify({ action: "restore", email: profile.email, nickname: profile.nickname }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return false;
    const payload = await response.json();
    if (!payload.found || !payload.state || typeof payload.state !== "object") return false;
    const merged = mergeStateForRestore(payload.state, state);
    // バックアップが実際に記録を増やさない場合は、復元として扱わない
    // （空のバックアップで「復元しました（0件）」と案内しないため）。
    const countRecords = (value) => RESTORE_MAP_FIELDS.reduce((sum, field) => sum + (value?.[field] && typeof value[field] === "object" ? Object.keys(value[field]).length : 0), 0) + (Array.isArray(value?.customFacilities) ? value.customFacilities.length : 0);
    if (countRecords(merged) <= countRecords(state)) return false;
    state = normalizeState(merged);
    saveState();
    renderAll();
    const stamps = Object.keys(state.visited || {}).length;
    if (announce) showToast(`バックアップから記録を復元しました（サ印${stamps}件）`);
    queueBackup();
    return true;
  } catch {
    return false;
  }
}

async function syncRanking({ announce, recover } = { announce: false, recover: false }) {
  if (rankingSaving) return;
  if (!isProfileComplete()) {
    if (announce) showToast("ランキング参加登録をしてください");
    return;
  }
  rankingSaving = true;
  rankingWriteError = "";
  rankingLastError = "";
  renderLeaderboard();
  const stamps = Object.keys(state.visited).length;
  const title = getCurrentTitle(stamps).title;
  try {
    const response = await fetch(RANKING_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${profile.authToken}` },
      body: JSON.stringify({
        participantId: profile.id,
        nickname: profile.nickname,
        email: profile.email,
        stamps,
        title,
        // 施設IDは開示をオンにした場合だけ送る。オフのときは送らず、
        // サーバー側でも保持しない。
        shareStamps: profile.shareStamps === true,
        facilityIds: profile.shareStamps === true ? Object.keys(state.visited) : [],
        // 取り消した押印。一覧を公開しているときだけ施設IDを、それ以外は数だけ送る。
        removedIds: profile.shareStamps === true ? Object.keys(state.removedStamps) : [],
        removedCount: Object.keys(state.removedStamps).length,
        // 登録し直しのときだけ、登録時のメールアドレスによる所有権の復活を依頼する。
        recover: recover === true,
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok && response.status === 403 && announce && !recover) {
      // ドメイン変更・端末変更で登録トークンが変わっている場合は、登録時の
      // メールアドレスを再入力した本人として復活を1回だけ試す。
      rankingSaving = false;
      await syncRanking({ announce: true, recover: true });
      return;
    }
    if (!response.ok) throw new Error(response.status === 429 ? "送信が多いため少し時間を置いて再試行してください。" : response.status === 403 ? "参加情報を照合できませんでした。登録時のメールアドレスを確認してください。" : "ランキングへ送信できませんでした。入力は保存されています。再度「ランキングに参加」を押してください。");
    const payload = await response.json();
    rankingConfigured = true;
    leaderboardEntries = normalizeRankingEntries(payload.entries || []);
    rankingUpdatedAt = new Date().toISOString();
    rankingFacilitiesCache.delete(profile.id);
    track("ranking_join", { stamps, title, announce: Boolean(announce) });
    if (announce) showToast("ランキングを更新しました");
  } catch (error) {
    rankingConfigured = false;
    rankingLastError = error.name === "TimeoutError" ? "通信が時間切れになりました。登録内容は保存されています。再送信してください。" : error.message;
    rankingWriteError = rankingLastError;
    if (announce) showToast("ランキングへの送信に失敗しました。登録欄で再試行できます");
  } finally {
    rankingSaving = false;
    renderLeaderboard();
  }
}

function normalizeRankingEntries(values) {
  if (!Array.isArray(values)) return [];
  return values.map((entry) => ({
    id: typeof entry.id === "string" ? entry.id : "",
    nickname: typeof entry.nickname === "string" ? entry.nickname.slice(0, 16) : "匿名サウナー",
    stamps: Number.isFinite(Number(entry.stamps)) ? Math.max(0, Math.floor(Number(entry.stamps))) : 0,
    title: typeof entry.title === "string" ? entry.title.slice(0, 20) : getCurrentTitle(0).title,
    updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : "",
    shareStamps: entry.shareStamps === true,
  })).filter((entry) => entry.id && entry.nickname)
    .sort((a, b) => b.stamps - a.stamps || a.nickname.localeCompare(b.nickname, "ja"))
    .slice(0, 50);
}

// ランキング参加者の押印施設一覧。開示している参加者の分だけを、
// 開いたときに個別取得する（一覧表示の応答には含めない＝軽さの担保）。
// 取得結果はこの画面を開いている間だけ保持する。
const rankingFacilitiesCache = new Map();

async function openRankingFacilities(participantId) {
  const dialog = el.rankingFacilitiesDialog;
  if (!dialog || !el.rankingFacilitiesList) return;
  const entry = leaderboardEntries.find((item) => item.id === participantId);
  el.rankingFacilitiesTitle.textContent = entry ? `${entry.nickname}さんの押印した施設` : "押印した施設";
  el.rankingFacilitiesMeta.textContent = "読み込み中…";
  el.rankingFacilitiesList.innerHTML = "";
  el.rankingFacilitiesList.onclick = null;
  if (typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
  try {
    let participant = rankingFacilitiesCache.get(participantId);
    if (!participant) {
      const url = new URL(RANKING_ENDPOINT, document.baseURI || location.href);
      url.searchParams.set("participant", participantId);
      const response = await fetch(url.href, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error("ranking-facilities-failed");
      const payload = await response.json();
      participant = payload.participant || { shareStamps: false, facilityIds: [] };
      if (participant.shareStamps) rankingFacilitiesCache.set(participantId, participant);
    }
    if (!participant.shareStamps) {
      el.rankingFacilitiesMeta.textContent = "この参加者は施設を公開していません。";
      return;
    }
    const seen = new Set();
    const facilities = [];
    for (const id of participant.facilityIds || []) {
      const facility = getFacilityById(id);
      if (!facility || seen.has(facility.id)) continue;
      seen.add(facility.id);
      facilities.push(facility);
    }
    // 送られてきた順（押印した順）の新しい方から表示する
    facilities.reverse();
    const stamps = Number.isFinite(Number(participant.stamps)) ? Number(participant.stamps) : entry?.stamps;
    const total = Number(stamps ?? facilities.length);
    const own = participantId === profile.id;
    const missing = Math.max(0, total - facilities.length);
    const describe = (count, known) => count > known ? `サ印${count}湯。このうち施設の名前が分かるのは${known}施設です。` : `サ印${count}湯 / ${known}施設`;
    el.rankingFacilitiesMeta.textContent = describe(total, facilities.length);
    if (own) {
      renderOwnRankingFacilities(facilities, missing, (removedCount) => {
        el.rankingFacilitiesMeta.textContent = describe(Math.max(0, total - removedCount), facilities.length - removedCount);
      });
      return;
    }
    el.rankingFacilitiesList.innerHTML = facilities.length
      ? facilities.map((facility) => `
        <button class="ranking-facility-row" type="button" data-ranking-facility-open="${escapeAttr(facility.id)}">
          <span>${escapeHtml(facility.name)}</span>
          <small>${escapeHtml([facility.prefecture, facility.city].filter(Boolean).join(" "))}</small>
        </button>`).join("")
      : `<p class="ranking-facilities-empty">表示できる施設がありません。</p>`;
  } catch {
    el.rankingFacilitiesMeta.textContent = "読み込めませんでした。通信状態を確認して、開き直してください。";
  }
}

// 2026-12-31 より前の版で取り消した押印は、取り消した控えが無いためサーバーの公開一覧に残っている。
// 端末に記録があり、公開一覧とのちがいがちょうど1件のときだけ、取り消しとして1度だけ伝える
// （記録が消えた端末から、残っている一覧まで消してしまわないため）。
const REMOVAL_RECONCILE_KEY = "saincho-removal-reconciled-v1";
async function reconcileOldRemovals() {
  try {
    if (!isProfileComplete() || profile.shareStamps !== true || localStorage.getItem(REMOVAL_RECONCILE_KEY)) return;
    if (!Object.keys(state.visited).length) return;
    const url = new URL(RANKING_ENDPOINT, document.baseURI || location.href);
    url.searchParams.set("participant", profile.id);
    const response = await fetch(url.href, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(12000) });
    if (!response.ok) return;
    const { participant } = await response.json();
    if (!participant?.shareStamps) return;
    localStorage.setItem(REMOVAL_RECONCILE_KEY, "1");
    const missing = (participant.facilityIds || []).filter((id) => !state.visited[id] && !state.removedStamps[id]);
    if (missing.length !== 1) return;
    state.removedStamps[missing[0]] = new Date().toISOString();
    saveState();
    queueRankingSync();
  } catch {
    // 通信できないときは、次に開いたときにもう一度確かめる。
  }
}

// 自分の一覧だけは、行っていない施設をその場で外せるようにする。
function renderOwnRankingFacilities(facilities, missing, onChange) {
  const removed = new Set();
  const draw = () => {
    el.rankingFacilitiesList.innerHTML = `
      ${facilities.length ? `<p class="ranking-facilities-help">行っていない施設があれば「外す」を押してください。サ印の数からも引かれます。</p>` : ""}
      ${facilities.map((facility) => `
        <div class="ranking-facility-own ${removed.has(facility.id) ? "is-removed" : ""}">
          <button class="ranking-facility-row" type="button" data-ranking-facility-open="${escapeAttr(facility.id)}">
            <span>${escapeHtml(facility.name)}</span>
            <small>${removed.has(facility.id) ? "外しました" : escapeHtml([facility.prefecture, facility.city].filter(Boolean).join(" "))}</small>
          </button>
          <button class="ranking-facility-toggle" type="button" data-own-stamp="${escapeAttr(facility.id)}" aria-label="${escapeAttr(facility.name)}を${removed.has(facility.id) ? "元に戻す" : "外す"}">${removed.has(facility.id) ? "元に戻す" : "外す"}</button>
        </div>`).join("")}
      ${missing ? `<p class="ranking-facilities-help">残りの${missing}湯は、数だけが残っていて施設の名前が分かりません。2026年12月にサイトの住所が変わる前に押した分なら、前のサ印帳を使っていた端末で引き継ぐと戻ることがあります。<a href="/migrate-import/">記録を引き継ぐ</a></p>` : ""}
      ${facilities.length ? "" : `<p class="ranking-facilities-empty">施設の名前が分かる記録はまだありません。</p>`}`;
  };
  const entries = new Map(facilities.map((facility) => [facility.id, state.visited[facility.id]]));
  el.rankingFacilitiesList.onclick = (event) => {
    const button = event.target.closest("[data-own-stamp]");
    if (!button) return;
    const facility = facilities.find((item) => item.id === button.dataset.ownStamp);
    if (!facility) return;
    const ids = [facility.id, ...(facility.legacyIds || [])];
    if (removed.has(facility.id)) {
      removed.delete(facility.id);
      ids.forEach((id) => delete state.removedStamps[id]);
      state.visited[facility.id] = entries.get(facility.id) || { at: new Date().toISOString() };
    } else {
      removed.add(facility.id);
      const at = new Date().toISOString();
      state.removedStamps[facility.id] = at;
      ids.forEach((id) => {
        if (id !== facility.id && !state.visited[id]) return;
        delete state.visited[id];
        state.removedStamps[id] = at;
      });
      track("stamp_remove", { facility_id: facility.id, prefecture: facility.prefecture || "", facility_name: facility.name, via: "ranking" });
    }
    saveState();
    rankingFacilitiesCache.delete(profile.id);
    queueRankingSync();
    renderAll();
    onChange(removed.size);
    draw();
  };
  draw();
}

function mergeRankingEntries(entries, localEntry) {
  const merged = new Map();
  entries.forEach((entry) => merged.set(entry.id, entry));
  if (localEntry) merged.set(localEntry.id, localEntry);
  return [...merged.values()];
}

function exportState() {
  const payload = {
    exportedAt: new Date().toISOString(),
    app: "saincho",
    version: 1,
    state,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `saincho-${getLocalDateInputValue()}.json`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  try {
    localStorage.setItem(BACKUP_EXPORT_KEY, JSON.stringify({ at: payload.exportedAt, stamps: Object.keys(state.visited || {}).length }));
  } catch {
    // 記録できなくても書き出し自体は継続する
  }
  updateBackupHint();
  setBackupStatus("ダウンロードを開始しました。端末のダウンロード先でJSONファイルを確認してください。");
}

// 第6段階：サ活ログのCSV書き出し。利用者本人の記録を本人が表計算ソフトで開くためのもので、
// 列は施設名・日付・セット数・各種時間・時間帯・金額の内訳・体感・メモ（金額とメモを含む唯一の書き出し経路）。
function csvEscapeCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function buildVisitLogsCsv() {
  const header = ["施設名", "日付", "セット数", "サウナ時間（分）", "水風呂時間（分）", "休憩時間（分）", "時間帯", "入館料（円）", "飲食（円）", "その他（円）", "体感（5段階）", "メモ"];
  const rows = getVisitLogEntries()
    .slice()
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.createdAt).localeCompare(String(b.createdAt)))
    .map((log) => {
      const facility = getFacilityById(log.facilityId);
      const costs = log.costs || {};
      return [
        facility?.name || "施設記録",
        log.date,
        log.sets,
        log.saunaMinutes,
        log.waterMinutes,
        log.restMinutes,
        log.timeSlot ? VISIT_LOG_TIME_SLOT_LABELS[log.timeSlot] || "" : "",
        costs.admission ?? "",
        costs.food ?? "",
        costs.other ?? "",
        log.feeling,
        log.note || "",
      ].map(csvEscapeCell).join(",");
    });
  return ["\uFEFF" + header.map(csvEscapeCell).join(","), ...rows].join("\r\n") + "\r\n";
}

function exportVisitLogsCsv() {
  const entries = getVisitLogEntries();
  if (!entries.length) {
    setBackupStatus("サ活ログがまだありません。施設詳細からサ活ログを残すと、CSVで書き出せます。");
    showToast("サ活ログがまだありません");
    return;
  }
  const blob = new Blob([buildVisitLogsCsv()], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `saincho-visit-logs-${getLocalDateInputValue()}.csv`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  setBackupStatus(`サ活ログ${entries.length}件をCSVで書き出しました。CSVには金額とメモも含まれます。`);
  showToast("サ活ログをCSVで書き出しました");
}

// 第6段階：AI相談用の要約テキスト。外部のAIチャットへ利用者自身が貼るための平文で、
// 入れるのは施設名と集計値だけ。金額（内訳・合計・平均のいずれも）とメモ本文は常時含めない。
function buildAiConsultSummaryText() {
  const entries = getVisitLogEntries();
  const stamps = Object.keys(state.visited).length;
  const stampedPrefs = Object.entries(countVisitedByPrefecture())
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);
  const mastered = getMasteredPrefectures().length;
  const lines = [
    "【サ印帳の記録の要約】",
    "サウナの記録アプリ「サ印帳」に残した私のサ活記録の要約です。この内容をもとに、次に巡るとよさそうな施設のタイプや、巡り方の工夫について相談に乗ってください。",
    "",
    "■ 押印と都道府県制覇",
    `・押印した施設：${stamps}件`,
    `・訪問した都道府県：${stampedPrefs.length} / 47県（県マスター認定 ${mastered}県）`,
  ];
  if (stampedPrefs.length) {
    lines.push(`・よく行く都道府県：${stampedPrefs.slice(0, 5).map(([name, count]) => `${name} ${count}件`).join("、")}`);
  }
  lines.push("", "■ サ活ログ");
  if (!entries.length) {
    lines.push("・サ活ログはまだありません（押印のみ記録しています）。");
  } else {
    const dates = entries.map((log) => log.date).sort();
    lines.push(`・記録件数：${entries.length}件（${dates[0]} 〜 ${dates[dates.length - 1]}）`);
    const perFacility = new Map();
    for (const log of entries) perFacility.set(log.facilityId, (perFacility.get(log.facilityId) || 0) + 1);
    const topFacilities = [...perFacility.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([facilityId, count]) => {
        const facility = getFacilityById(facilityId);
        return facility ? `${facility.name} ${count}回` : null;
      })
      .filter(Boolean);
    if (topFacilities.length) lines.push(`・よく行く施設：${topFacilities.join("、")}`);
    const averageSets = entries.reduce((sum, log) => sum + (Number(log.sets) || 0), 0) / entries.length;
    const averageMinutes = entries.reduce((sum, log) => sum + (Number(log.saunaMinutes) || 0), 0) / entries.length;
    const averageFeeling = entries.reduce((sum, log) => sum + (Number(log.feeling) || 0), 0) / entries.length;
    lines.push(`・1回あたりの平均：${averageSets.toFixed(1)}セット、サウナ時間 ${averageMinutes.toFixed(1)}分、体感 ${averageFeeling.toFixed(1)} / 5`);
    const slotEntries = entries.filter((log) => VISIT_LOG_TIME_SLOTS.includes(log.timeSlot));
    if (slotEntries.length) {
      const slotCounts = { morning: 0, daytime: 0, night: 0 };
      for (const log of slotEntries) slotCounts[log.timeSlot] += 1;
      lines.push(`・時間帯（記録した${slotEntries.length}件）：${VISIT_LOG_TIME_SLOTS.map((slot) => `${VISIT_LOG_TIME_SLOT_LABELS[slot]} ${slotCounts[slot]}回`).join("、")}`);
    }
    let weekend = 0;
    for (const log of entries) {
      const [year, month, day] = log.date.split("-").map(Number);
      const weekday = new Date(year, month - 1, day).getDay();
      if (weekday === 0 || weekday === 6) weekend += 1;
    }
    lines.push(`・曜日：土日 ${weekend}件、平日 ${entries.length - weekend}件`);
    lines.push(`・サ活ログのある施設：${perFacility.size}施設（同じ施設への再訪 ${entries.length - perFacility.size}件）`);
  }
  lines.push("", "※この要約に金額とメモ本文は含めていません。");
  return lines.join("\n");
}

function setAiSummaryStatus(message) {
  const status = document.querySelector("#aiSummaryStatus");
  if (status) status.textContent = message;
}

async function copyAiConsultSummary() {
  try {
    await navigator.clipboard.writeText(buildAiConsultSummaryText());
    setAiSummaryStatus("まとめをコピーしました。お使いのAIチャットに貼って相談できます。");
    showToast("AI相談用のまとめをコピーしました");
    track("ai_consult_copy", {});
  } catch {
    setAiSummaryStatus("コピーできませんでした。ブラウザのクリップボードの許可を確認してください。");
    showToast("コピーできませんでした");
  }
}

// 読み込みエラーの気づきを強める小さな揺れ（prefers-reduced-motion では CSS 側で無効化）
function shakeBackupPanel() {
  const panel = document.querySelector("#backupPanel");
  if (!panel) return;
  panel.classList.remove("is-shaking");
  void panel.offsetWidth;
  panel.classList.add("is-shaking");
  panel.addEventListener("animationend", () => panel.classList.remove("is-shaking"), { once: true });
  // アニメーション無効時（prefers-reduced-motion）は animationend が来ないため、時間でも外す
  window.setTimeout(() => panel.classList.remove("is-shaking"), 450);
}

function setBackupStatus(message) {
  const status = document.querySelector("#backupStatus");
  if (status) status.textContent = message;
}

function confirmRecordAction(title, description, confirmText, dangerous = false) {
  const dialog = document.querySelector("#recordConfirmDialog");
  if (!dialog || dialog.open || typeof dialog.showModal !== "function") return Promise.resolve(false);
  document.querySelector("#recordConfirmTitle").textContent = title;
  document.querySelector("#recordConfirmDescription").textContent = description;
  const accept = document.querySelector("#recordConfirmAccept");
  accept.textContent = confirmText;
  accept.className = dangerous ? "danger-button" : "primary-button";
  dialog.returnValue = "cancel";
  return new Promise(resolve => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true });
    dialog.showModal();
  });
}

function commitRecordReplacement(nextState) {
  // Persist first: quota/security failures must not replace the live records.
  localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  state = nextState;
  activityDrafts.clear();
  invalidateFacilityCaches();
}

async function resetLocalRecords() {
  closeSettingsDialog();
  const confirmed = await confirmRecordAction("この端末の記録をリセットしますか？", "押印・行きたい・お気に入り・メモ・サ活ログ・口コミの端末内控え・自分で追加した施設を削除します。この操作は取り消せません。必要な記録は先にバックアップしてください。公開済みの口コミ・募集・ランキングと、ランキングの登録情報は削除されません。", "端末内の記録を削除", true);
  if (!confirmed) return;
  try {
    commitRecordReplacement(createState());
  } catch {
    showToast("保存領域を更新できないため、リセットしませんでした");
    return;
  }
  renderAll();
  showToast("この端末の記録をリセットしました。公開済みデータは残っています");
}

function parseRecordBackup(text) {
  const payload = JSON.parse(text, (key, value) => {
    if (["__proto__", "constructor", "prototype"].includes(key)) throw new Error("バックアップに使用できない項目があります");
    return value;
  });
  if (!isPlainObject(payload)) throw new Error("サ印帳のJSONバックアップを選んでください");
  const wrapped = Object.hasOwn(payload, "state");
  if (wrapped && (payload.app !== "saincho" || payload.version !== 1)) throw new Error("このアプリで対応しているサ印帳バックアップではありません");
  const value = wrapped ? payload.state : payload;
  if (!isPlainObject(value) || !["visited", "wishlist", "favorites"].every(key => isPlainObject(value[key])) || !Array.isArray(value.customFacilities)) throw new Error("記録の形式が不正です。現在の記録は変更していません");
  for (const key of ["facilityMemos", "facilityReviews", "visitLogs", "nearbyNotificationLog", "joinedCommunityEvents"]) {
    if (key in value && !isPlainObject(value[key])) throw new Error(`${key}の形式が不正です`);
  }
  for (const key of ["visited", "wishlist", "favorites"]) {
    if (Object.values(value[key]).some(entry => !isPlainObject(entry) || typeof entry.at !== "string" || !Number.isFinite(Date.parse(entry.at)))) throw new Error(`${key}の記録日時が不正です`);
  }
  if (value.customFacilities.some(entry => !isValidCustomFacility(entry))) throw new Error("追加施設の形式が不正です");
  const normalized = normalizeState(value);
  // A backup is not permission to start geolocation on another device.
  normalized.nearbyNotifications = false;
  normalized.locationConsentVersion = 0;
  normalized.activeCheckin = null;
  return normalized;
}

async function handleInstallClick() {
  if (isStandaloneMode()) {
    showToast("すでにホーム画面表示です");
    return;
  }
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    if (choice.outcome === "accepted") {
      localStorage.setItem(INSTALL_DISMISSED_KEY, "installed");
      renderInstallPrompt();
      return;
    }
    renderInstallPrompt();
    return;
  }
  showInstallHelp();
}

function renderInstallPrompt() {
  if (!el.installCard) return;
  const dismissed = localStorage.getItem(INSTALL_DISMISSED_KEY);
  const installable = Boolean(deferredInstallPrompt);
  const mobileLike = window.matchMedia("(max-width: 720px), (pointer: coarse)").matches;
  if (isStandaloneMode() || dismissed || (!installable && !mobileLike)) {
    el.installCard.hidden = true;
    return;
  }
  el.installHint.textContent = installable ? "次から1タップで開けます" : getInstallHint();
  el.installButton.textContent = installable ? "追加" : "手順";
  el.installCard.hidden = false;
}

function showInstallHelp() {
  if (el.settingsDialog.open) closeSettingsDialog();
  if (typeof el.installHelpDialog.showModal === "function") {
    el.installHelpDialog.showModal();
    return;
  }
  alert("iPhone/iPadはSafariで開き、共有ボタンから「ホーム画面に追加」→「追加」。AndroidはChrome右上メニューから「アプリをインストール」または「ホーム画面に追加」を選んでください。");
}

function getInstallHint() {
  if (isAppleTouchDevice()) return "Safariの共有→ホーム画面に追加";
  if (/Android/i.test(navigator.userAgent)) return "Chromeメニュー→インストール";
  return "iPhoneはSafariの共有 / AndroidはChromeメニュー";
}

function isStandaloneMode() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function isAppleTouchDevice() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isSafeHttpUrl(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

async function importState(event) {
  const [file] = event.target.files;
  if (!file) return;
  let committed = false;
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error("10MB以下のバックアップを選んでください");
    const nextState = parseRecordBackup(await file.text());
    const confirmed = await confirmRecordAction("バックアップで記録を置き換えますか？", `${file.name}の押印${Object.keys(nextState.visited).length}件・自作施設${nextState.customFacilities.length}件などを読み込みます。現在の端末内記録は置き換わり、元に戻せません。必要な記録を先に書き出してください。公開済みデータ・ランキング登録情報は変更しません。近隣通知と滞在チェックインは引き継ぎません。`, "記録を置き換える", true);
    if (!confirmed) { setBackupStatus("読み込みをキャンセルしました。現在の記録は変更していません。"); return; }
    commitRecordReplacement(nextState);
    committed = true;
    renderAll();
    setBackupStatus("バックアップを読み込みました。近隣通知は必要な場合に設定から有効にしてください。");
    showToast("記録を読み込みました");
  } catch (error) {
    setBackupStatus(committed ? "記録の保存は完了しましたが、画面を更新できませんでした。ページを開き直してください。" : `読み込みませんでした。現在の記録は保持しています。${error instanceof SyntaxError ? "JSONの形式を確認してください。" : error.message}`);
    if (!committed) shakeBackupPanel();
    showToast(committed ? "保存済みです。画面を開き直してください" : "読み込みに失敗しました。現在の記録は保持しています");
  } finally {
    event.target.value = "";
  }
}

function loadState() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    return normalizeState(JSON.parse(stored));
  } catch {
    return createState();
  }
}

function normalizeState(value) {
  const fallback = createState();
  if (!value || typeof value !== "object") return fallback;
  return applyRemovedStamps({
    visited: isPlainObject(value.visited) ? value.visited : fallback.visited,
    removedStamps: value.removedStamps,
    wishlist: isPlainObject(value.wishlist) ? value.wishlist : fallback.wishlist,
    favorites: isPlainObject(value.favorites) ? value.favorites : fallback.favorites,
    facilityMemos: isPlainObject(value.facilityMemos) ? normalizeFacilityMemos(value.facilityMemos) : fallback.facilityMemos,
    facilityReviews: isPlainObject(value.facilityReviews) ? normalizeLocalReviews(value.facilityReviews) : fallback.facilityReviews,
    visitLogs: isPlainObject(value.visitLogs) ? normalizeVisitLogs(value.visitLogs) : fallback.visitLogs,
    customFacilities: Array.isArray(value.customFacilities) ? value.customFacilities.filter(isValidCustomFacility) : [],
    homePrefecture: typeof value.homePrefecture === "string" ? value.homePrefecture.slice(0, 12) : "",
    nearbyNotifications: value.nearbyNotifications === true,
    locationConsentVersion: value.locationConsentVersion === 1 ? 1 : 0,
    nearbyNotificationLog: isPlainObject(value.nearbyNotificationLog) ? value.nearbyNotificationLog : {},
    activeCheckin: normalizeActiveCheckin(value.activeCheckin),
    localCommunityEvents: Array.isArray(value.localCommunityEvents) ? value.localCommunityEvents.map(normalizeCommunityEvent).filter(Boolean).slice(0, 30) : [],
    joinedCommunityEvents: isPlainObject(value.joinedCommunityEvents) ? value.joinedCommunityEvents : {},
  });
}

// 取り消した押印の控え（施設ID→取り消した時刻）。サーバーや別端末の記録と合算したときに、
// 取り消した押印が戻ってしまうのを防ぐ。取り消しより後に押し直した分は残す。
function applyRemovedStamps(value) {
  const removed = {};
  for (const [id, at] of Object.entries(isPlainObject(value.removedStamps) ? value.removedStamps : {})) {
    if (typeof at !== "string") continue;
    const stamp = value.visited[id];
    if (stamp && String(stamp.at || "") > at) continue;
    if (stamp) delete value.visited[id];
    removed[id] = at;
  }
  value.removedStamps = removed;
  return value;
}

function createState() {
  return {
    visited: {},
    removedStamps: {},
    wishlist: {},
    favorites: {},
    facilityMemos: {},
    facilityReviews: {},
    visitLogs: {},
    customFacilities: [],
    homePrefecture: "",
    nearbyNotifications: false,
    locationConsentVersion: 0,
    nearbyNotificationLog: {},
    activeCheckin: null,
    localCommunityEvents: [],
    joinedCommunityEvents: {},
  };
}

function normalizeActiveCheckin(value) {
  if (!value || typeof value !== "object") return null;
  const facilityId = typeof value.facilityId === "string" ? value.facilityId.slice(0, 120) : "";
  const startedAt = typeof value.startedAt === "string" ? value.startedAt : "";
  if (!facilityId || !startedAt || !Number.isFinite(Date.parse(startedAt))) return null;
  return {
    facilityId,
    startedAt,
    lastVerifiedAt: typeof value.lastVerifiedAt === "string" ? value.lastVerifiedAt : startedAt,
    distanceMeters: Math.max(0, Math.round(Number(value.distanceMeters) || 0)),
  };
}

function normalizeFacilityMemos(value) {
  return Object.fromEntries(Object.entries(value).filter(([, memo]) => (
    memo &&
    typeof memo === "object" &&
    typeof memo.text === "string" &&
    memo.text.trim()
  )).map(([id, memo]) => [id, {
    text: memo.text.trim().slice(0, 280),
    updatedAt: typeof memo.updatedAt === "string" ? memo.updatedAt : new Date().toISOString(),
  }]));
}

function normalizeLocalReviews(value) {
  return Object.fromEntries(Object.entries(value).map(([facilityId, reviews]) => {
    if (!Array.isArray(reviews)) return [facilityId, []];
    return [facilityId, normalizeReviews(reviews)];
  }).filter(([, reviews]) => reviews.length));
}

function normalizeVisitLogs(value) {
  return Object.fromEntries(Object.entries(value).map(([facilityId, logs]) => {
    if (!Array.isArray(logs)) return [facilityId, []];
    return [facilityId, logs.map(normalizeVisitLog).filter(Boolean).slice(0, 24)];
  }).filter(([, logs]) => logs.length));
}

// 金額の内訳は任意記録：数値として有効な項目だけを残し、1つも無ければキー自体を持たない（未記録と0円を区別する）
function normalizeVisitLogCosts(value) {
  if (!isPlainObject(value)) return null;
  const costs = {};
  for (const key of VISIT_LOG_COST_KEYS) {
    const amount = Number(value[key]);
    if (Number.isFinite(amount) && amount >= 0) costs[key] = Math.min(999999, Math.round(amount));
  }
  return Object.keys(costs).length ? costs : null;
}

function visitLogCostTotal(log) {
  if (!log?.costs) return null;
  return VISIT_LOG_COST_KEYS.reduce((sum, key) => sum + (Number(log.costs[key]) || 0), 0);
}

function normalizeVisitLog(value) {
  if (!value || typeof value !== "object") return null;
  const date = typeof value.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.date) ? value.date : "";
  if (!date) return null;
  const costs = normalizeVisitLogCosts(value.costs);
  return {
    id: typeof value.id === "string" && value.id ? value.id.slice(0, 80) : createClientId(),
    date,
    sets: Math.max(1, Math.min(8, Math.round(Number(value.sets) || 1))),
    saunaMinutes: Math.max(1, Math.min(40, Number(value.saunaMinutes) || 1)),
    waterMinutes: Math.max(0, Math.min(10, Number(value.waterMinutes) || 0)),
    restMinutes: Math.max(0, Math.min(40, Number(value.restMinutes) || 0)),
    feeling: Math.max(1, Math.min(5, Math.round(Number(value.feeling) || 3))),
    ...(costs ? { costs } : {}),
    ...(VISIT_LOG_TIME_SLOTS.includes(value.timeSlot) ? { timeSlot: value.timeSlot } : {}),
    note: typeof value.note === "string" ? value.note.trim().slice(0, 280) : "",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : new Date().toISOString(),
  };
}

function normalizeReviews(values) {
  if (!Array.isArray(values)) return [];
  const seen = new Set();
  return values.map((review) => {
    if (!review || typeof review !== "object") return null;
    const id = typeof review.id === "string" && review.id ? review.id.slice(0, 80) : "";
    const text = typeof review.text === "string" ? review.text.trim().slice(0, 280) : "";
    if (!id || !text || seen.has(id)) return null;
    seen.add(id);
    return {
      id,
      facilityId: typeof review.facilityId === "string" ? review.facilityId.slice(0, 120) : "",
      clientId: typeof review.clientId === "string" ? review.clientId.slice(0, 80) : "",
      owned: review.owned === true,
      stamps: Math.max(0, Math.floor(Number(review.stamps) || 0)),
      stamped: review.stamped === true,
      nickname: typeof review.nickname === "string" && review.nickname.trim() ? review.nickname.trim().slice(0, 16) : "匿名サウナー",
      rating: Math.max(1, Math.min(5, Math.floor(Number(review.rating) || 5))),
      text,
      createdAt: typeof review.createdAt === "string" ? review.createdAt : new Date().toISOString(),
    };
  }).filter(Boolean)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 30);
}

function isValidCustomFacility(value) {
  return value && typeof value === "object" && typeof value.id === "string" && typeof value.name === "string" && typeof value.prefecture === "string";
}

function isPlainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value);
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadProfile() {
  try {
    const value = JSON.parse(localStorage.getItem(PROFILE_KEY));
    if (!value || typeof value !== "object") return createProfile();
    return {
      id: typeof value.id === "string" && value.id ? value.id : createClientId(),
      nickname: typeof value.nickname === "string" ? value.nickname.trim().slice(0, 16) : "",
      email: typeof value.email === "string" ? value.email.trim().slice(0, 80) : "",
      registeredAt: typeof value.registeredAt === "string" ? value.registeredAt : "",
      authToken: typeof value.authToken === "string" && value.authToken.length >= 32 ? value.authToken : createClientId() + createClientId(),
      // 押印施設の開示は明示的なオプトイン。保存値が真のときだけ真になる。
      shareStamps: value.shareStamps === true,
    };
  } catch {
    return createProfile();
  }
}

function createProfile() {
  return {
    id: createClientId(),
    nickname: "",
    email: "",
    registeredAt: "",
    authToken: createClientId() + createClientId(),
    shareStamps: false,
  };
}

function saveProfile() {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); }
  catch { showToast("端末の保存容量を確認してください。登録内容を保存できませんでした"); }
}

function isProfileComplete() {
  return Boolean(profile.id && profile.nickname && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email));
}

function createClientId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function loadSettings() {
  try {
    const stored = localStorage.getItem(SETTINGS_KEY) || localStorage.getItem(LEGACY_SETTINGS_KEY);
    const value = JSON.parse(stored);
    return { vibration: value?.vibration !== false, hideVisitLogCosts: value?.hideVisitLogCosts === true, onboardingSeen: value?.onboardingSeen === true, handoverNoticeSeen: value?.handoverNoticeSeen === true, myGoalStamps: clampGoalStamps(value?.myGoalStamps), myGoalPrefs: clampGoalPrefs(value?.myGoalPrefs) };
  } catch {
    return { vibration: true, hideVisitLogCosts: false, onboardingSeen: false, handoverNoticeSeen: false, myGoalStamps: 0, myGoalPrefs: 0 };
  }
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

// PC：本文（.main）だけがスクロールする作り（左右の柱は動かない）のため、左右の柱の上のホイールと、開いた直後
// （フォーカスが body のまま）の End・Space などのキー操作が効かず、フッターに届く経路が本文の上だけだった（2026-11-19 独立監査2 中-1）。
// 文書全体のスクロールに作り替えると .main.scrollTo を前提にした各所（画面切替で先頭へ戻す・トップへボタン等）が壊れるため、
// 柱の上のホイールは柱の中に動かせる箱が無ければ .main へ回し、body にフォーカスがあるときのキー操作も .main に効かせる。
// フッターは .main の末尾にある（PR #20）ので、どちらの経路でもフッターまで届く。
if (el.main?.addEventListener && typeof window !== "undefined" && typeof document.addEventListener === "function") {
  const main = el.main;
  const pageScrolls = () => {
    const root = document.scrollingElement;
    return Boolean(root) && root.scrollHeight > root.clientHeight + 1;
  };
  const mainScrolls = () => main.scrollHeight > main.clientHeight + 1 && main.isConnected && main.offsetParent !== null;
  const innerCanScroll = (node, dy) => {
    for (let n = node; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      if (n.scrollHeight <= n.clientHeight + 1) continue;
      if (!/(auto|scroll)/.test(getComputedStyle(n).overflowY)) continue;
      if (dy > 0 ? n.scrollTop + n.clientHeight < n.scrollHeight - 1 : n.scrollTop > 0) return true;
    }
    return false;
  };
  document.addEventListener("wheel", (event) => {
    if (event.defaultPrevented || event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target || main.contains(target) || target.closest("dialog")) return;
    if (!mainScrolls() || pageScrolls() || innerCanScroll(target, event.deltaY)) return;
    const unit = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? main.clientHeight : 1;
    main.scrollTop += event.deltaY * unit;
    event.preventDefault();
  }, { passive: false });
  const SCROLL_KEYS = { End: "end", Home: "home", PageDown: "page", PageUp: "-page", " ": "space", ArrowDown: "line", ArrowUp: "-line" };
  document.addEventListener("keydown", (event) => {
    const kind = SCROLL_KEYS[event.key];
    if (!kind || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const active = document.activeElement;
    const onBody = !active || active === document.body || active === document.documentElement;
    // .main の中にフォーカスがあるときはブラウザ標準のスクロールに任せる。柱のボタン等にフォーカスがあるときは、
    // ボタンの操作に使わない End・Home・PageUp・PageDown だけを .main へ回す
    if (!onBody && (main.contains(active) || !/^(end|home|-?page)$/.test(kind) || active.closest("input, textarea, select, [contenteditable], dialog"))) return;
    if (!mainScrolls() || pageScrolls()) return;
    if (kind === "end" || kind === "home") main.scrollTo({ top: kind === "end" ? main.scrollHeight : 0, behavior: "auto" });
    else {
      const sign = kind.startsWith("-") || (kind === "space" && event.shiftKey) ? -1 : 1;
      main.scrollBy({ top: sign * (kind.endsWith("line") ? 40 : main.clientHeight * 0.9), behavior: "auto" });
    }
    event.preventDefault();
  });
}

// 「トップへ」ボタン: .main は内側スクロールコンテナなので、ブラウザ標準の
// 先頭へ戻る操作（ステータスバーのタップ等）が効かない。約1画面分スクロール
// したらボタンを出し、タップで先頭へ戻す。モーション抑制設定では即時移動。
const backToTopButton = document.querySelector("#backToTop");
if (backToTopButton?.addEventListener && el.main?.addEventListener) {
  let backToTopTicking = false;
  let backToTopShown = false;
  const updateBackToTop = () => {
    backToTopTicking = false;
    // 状態が変わるときだけ DOM を書き換える（スクロール中の負荷を避ける）
    const shouldShow = el.main.scrollTop >= 600;
    if (shouldShow !== backToTopShown) {
      backToTopShown = shouldShow;
      backToTopButton.hidden = !shouldShow;
    }
  };
  el.main.addEventListener(
    "scroll",
    () => {
      if (!backToTopTicking) {
        backToTopTicking = true;
        requestAnimationFrame(updateBackToTop);
      }
    },
    { passive: true },
  );
  backToTopButton.addEventListener("click", () => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.main.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  });
}

function showToast(message) {
  clearTimeout(toastTimer);
  el.toast.classList.remove("toast-interactive");
  el.toast.textContent = message;
  el.toast.classList.add("is-visible");
  toastTimer = window.setTimeout(() => {
    el.toast.classList.remove("is-visible");
  }, 2600);
}

function showToastWithAction(message, actionLabel, onAction) {
  clearTimeout(toastTimer);
  el.toast.classList.add("toast-interactive");
  el.toast.innerHTML = `<span>${escapeHtml(message)}</span><button class="toast-action" type="button">${escapeHtml(actionLabel)}</button>`;
  el.toast.querySelector(".toast-action")?.addEventListener("click", () => {
    clearTimeout(toastTimer);
    el.toast.classList.remove("is-visible", "toast-interactive");
    onAction();
  });
  el.toast.classList.add("is-visible");
  toastTimer = window.setTimeout(() => {
    el.toast.classList.remove("is-visible", "toast-interactive");
  }, 6000);
}

function showAchievement({ eyebrow, title, body }) {
  el.achievementEyebrow.textContent = eyebrow;
  el.achievementTitle.textContent = title;
  el.achievementBody.textContent = body;
  if (el.achievementMedal) el.achievementMedal.textContent = (title || "称").slice(0, 1);
  if (typeof el.achievementDialog.showModal === "function") {
    el.achievementDialog.showModal();
    return;
  }
  showToast(title);
}

function shortPrefName(name) {
  if (name === "北海道") return name;
  return name.replace(/[都道府県]$/, "");
}

function formatJaDate(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ""));
  if (!match) return "2026年11月4日";
  return `${Number(match[1])}年${Number(match[2])}月${Number(match[3])}日`;
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("ja-JP", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function getViewFromLocation() {
  const path = location.pathname.replace(/\/+$/, "/") || "/";
  const facilityMatch = path.match(/^\/facility\/([^/]+)\/$/);
  if (facilityMatch) {
    activeFacilityId = decodeURIComponent(facilityMatch[1]);
    return "Facility";
  }
  const prefMatch = path.match(/^\/pref\/([^/]+)\/$/);
  if (prefMatch) {
    const slug = decodeURIComponent(prefMatch[1]);
    const pref = PREFECTURES.find((item) => item.slug === slug || item.saunaTimeSlug === slug);
    if (pref) selectedPrefecture = pref.name;
    else pendingPrefectureSlug = slug;
    activeFacilityId = "";
    return "Explore";
  }
  if (/^\/guide\/[^/]+\/$/.test(path)) {
    activeFacilityId = "";
    return "Guide";
  }
  if (/^\/area\/[^/]+\/[^/]+\/$/.test(path)) {
    activeFacilityId = "";
    return "Explore";
  }
  if (path === "/privacy/") {
    activeFacilityId = "";
    return "About";
  }
  const newsMatch = path.match(/^\/news\/([^/]+)\/$/);
  if (newsMatch) {
    activeFacilityId = "";
    activeNewsSlug = decodeURIComponent(newsMatch[1]);
    return "NewsArticle";
  }
  activeFacilityId = "";
  activeNewsSlug = "";
  const found = Object.entries(VIEW_META).find(([, meta]) => meta.path === path);
  if (!found && path !== "/" && path !== "/pref/" && !isStaticContentPath()) showRouteNotFoundNotice();
  return found?.[0] || "Explore";
}

// 存在しない URL ではホーム（探す）を表示するが、何の案内もないと開きたかったページと取り違えるため、
// 404.html と同じ文言の案内を帳面の先頭に出す（別のページへ移ると消える）
function showRouteNotFoundNotice() {
  const view = document.querySelector("#viewExplore");
  if (!view || document.querySelector("#routeNotFound")) return;
  const notice = document.createElement("div");
  notice.className = "route-notfound";
  notice.id = "routeNotFound";
  notice.setAttribute("role", "status");
  notice.innerHTML = `<p class="route-notfound-eyebrow">NOT FOUND</p><strong>ページが見つかりません</strong><span>検索画面からサウナ候補を探してください。</span>`;
  view.prepend(notice);
}

// 配信したHTMLの本文をそのまま見せるページ（入門・ニュースの記事、市区ごとの一覧、プライバシーポリシー）
function isStaticContentPath() {
  return /^\/(?:guide|news)\/[^/]+\/$/.test(location.pathname) || /^\/area\/[^/]+\/[^/]+\/$/.test(location.pathname) || /^\/find(?:\/[^/]+){0,2}\/$/.test(location.pathname) || /^\/(?:new-saunas|nenmatsu-nenshi|calc|sento-ryokin|glossary)\/$/.test(location.pathname) || location.pathname === "/privacy/";
}

function isArticleRoute() {
  return isStaticContentPath() && Boolean(document.getElementById("ssrContent"));
}

function pushViewUrl(view) {
  if (!location.protocol.startsWith("http")) {
    updateDocumentMetaForView(view);
    return;
  }
  const path = view === "Facility" && activeFacilityId
    ? `/facility/${encodeURIComponent(activeFacilityId)}/`
    : view === "NewsArticle" && activeNewsSlug
      ? `/news/${encodeURIComponent(activeNewsSlug)}/`
      : view === "Explore" && selectedPrefecture !== "全国"
        ? getPrefecturePath(selectedPrefecture)
        : VIEW_META[view]?.path || "/";
  if (location.pathname !== path) {
    // 戻るで戻ったときに、離れたときの帳面のスクロール位置（検索結果のどこを見ていたか）へ戻せるよう、今の履歴に控える
    try { history.replaceState({ ...(history.state || {}), mainScrollTop: scrollTopBeforeViewChange, pref: renderedPrefecture }, ""); } catch { /* 控えられなくても移動は続ける */ }
    history.pushState({ view }, "", path);
  }
  updateDocumentMetaForView(view);
  trackPageView();
}

function trackPageView() {
  if (!location.protocol.startsWith("http")) return;
  const pagePath = `${location.pathname}${location.search}`;
  if (lastTrackedPagePath === pagePath) return;
  lastTrackedPagePath = pagePath;
  if (typeof window.gtag !== "function") return;
  window.gtag("config", GA_MEASUREMENT_ID, {
    page_path: pagePath,
    page_location: location.href,
    page_title: document.title,
  });
}

function getNewsMetaTags(article) {
  return {
    title: `${article.searchTitle || article.title} | サウニュ〜`,
    description: String(article.lead || "").slice(0, 180),
  };
}

function captureServed404Head() {
  try {
    const canonical = document.querySelector('link[rel="canonical"]');
    const href = typeof canonical?.getAttribute === "function" ? canonical.getAttribute("href") || "" : "";
    if (!/\/404\.html$/.test(href)) return null;
    const metas = [...document.querySelectorAll('meta[name="description"], meta[name="robots"], meta[name="googlebot"], meta[property^="og:"], meta[name^="twitter:"]')]
      .map((node) => [node, node.getAttribute("content")]);
    return { path: location.pathname, title: document.title, canonical: href, metas };
  } catch {
    return null;
  }
}

// 404 として配信された URL にいる間は true。控えておいた 404 の head に戻す（履歴で戻ってきたときも）
function restoreServed404Head() {
  if (!SERVED_404_HEAD || location.pathname !== SERVED_404_HEAD.path) return false;
  document.title = SERVED_404_HEAD.title;
  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical) canonical.setAttribute("href", SERVED_404_HEAD.canonical);
  SERVED_404_HEAD.metas.forEach(([node, content]) => {
    if (content === null) node.removeAttribute("content");
    else node.setAttribute("content", content);
  });
  return true;
}

function updateDocumentMetaForView(view, facility = null) {
  if (isArticleRoute()) return;
  if (restoreServed404Head()) return;
  const baseMeta = VIEW_META[view] || VIEW_META.Explore;
  if (view === "NewsArticle" && newsModule && activeNewsSlug) {
    const article = (newsModule.SAUNA_NEWS || []).find((entry) => entry.slug === activeNewsSlug);
    if (article) {
      const meta = getNewsMetaTags(article);
      const url = new URL(`/news/${encodeURIComponent(article.slug)}/`, APP_URL).href;
      document.title = meta.title;
      updateMeta("name", "description", meta.description);
      updateMeta("property", "og:title", meta.title);
      updateMeta("property", "og:description", meta.description);
      updateMeta("property", "og:url", url);
      updateMeta("property", "og:image", new URL(`/assets/news/${article.slug}-og.png`, APP_URL).href);
      updateMeta("name", "twitter:title", meta.title.replace(" | サウニュ〜", ""));
      updateMeta("name", "twitter:description", meta.description);
      updateMeta("name", "twitter:image", new URL(`/assets/news/${article.slug}-og.png`, APP_URL).href);
      const canonical = document.querySelector('link[rel="canonical"]');
      if (canonical) canonical.href = url;
      updateMeta("name", "robots", "index, follow, max-image-preview:large");
      updateMeta("name", "googlebot", "index, follow, max-image-preview:large");
      return;
    }
  }
  const pref = view === "Explore" && /^\/pref\//.test(location.pathname) ? PREFECTURES.find(item => item.name === selectedPrefecture) : null;
  const meta = facility ? getFacilityMetaTags(facility) : pref ? {title:`${pref.name}のサウナ一覧 | サ印帳`, description:`${pref.name}のサウナを市区町村別に一覧で紹介。住所・料金・営業時間を公式情報で確認できた施設は個別ページで詳しく見られます。訪問した施設はサ印として記録できます。`} : baseMeta;
  const url = facility ? getFacilityDetailUrl(facility) : pref ? new URL(`/pref/${pref.slug}/`, APP_URL).href : new URL(baseMeta.path, APP_URL).href;
  document.title = meta.title;
  updateMeta("name", "description", meta.description);
  updateMeta("property", "og:title", meta.title);
  updateMeta("property", "og:description", meta.description);
  updateMeta("property", "og:url", url);
  updateMeta("name", "twitter:title", meta.title.replace(" | サ印帳", ""));
  updateMeta("name", "twitter:description", meta.description);
  if (facility) {
    const evidence = getFacilityEvidence(facility);
    if (evidence?.facts?.length && evidence.ids?.[0]) {
      const ogUrl = new URL(`/assets/og/facility/${evidence.ids[0]}.jpg`, APP_URL).href;
      updateMeta("property", "og:image", ogUrl);
      updateMeta("name", "twitter:image", ogUrl);
    }
  }
  if (SERVED_HEAD?.title && location.pathname === SERVED_HEAD.path) {
    document.title = SERVED_HEAD.title;
    SERVED_HEAD.metas.forEach(([node, content]) => node.setAttribute("content", content || ""));
  }
  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical) canonical.href = url;
  const indexable = !facility || (!isFitnessFacility(facility) && Boolean(getFacilityAddress(facility) || facility.officialUrl || (facility.source === "Airbnb" && facility.city && facility.note)));
  updateMeta("name", "robots", indexable ? "index, follow, max-image-preview:large" : "noindex, follow");
  updateMeta("name", "googlebot", indexable ? "index, follow, max-image-preview:large" : "noindex, follow");
}

function getFacilityMetaTags(facility) {
  const area = getFacilityAreaLabel(facility);
  const address = getFacilityAddress(facility);
  const features = getDisplayTags(facility).slice(0, 3).join("、");
  const areaSuffix = area ? `（${area.replace(" / ", "・")}）` : "";
  const fullFacilityTitle = `${facility.name}${areaSuffix}の営業情報・サウナ設備 | サ印帳`;
  const title = fullFacilityTitle.length > 60 ? `${facility.name}${areaSuffix} | サ印帳` : fullFacilityTitle;
  const description = [
    `${facility.name}のサ印帳施設詳細。`,
    area ? `${area}。` : "",
    address ? `住所は${address}。` : "住所未確認の候補は参照元とGoogle Mapsで確認できます。",
    features ? `特徴: ${features}。` : "",
    "押印、メモ、経路検索、周辺サ飯、Gear導線をまとめて確認できます。",
  ].join("");
  return { title, description: description.slice(0, 180) };
}

function updateMeta(attribute, key, content) {
  const node = document.querySelector(`meta[${attribute}="${cssEscape(key)}"]`);
  if (node) node.setAttribute("content", content);
}

function syncFacilityStructuredData(facility) {
  const id = "facilityStructuredData";
  let node = document.querySelector(`#${id}`);
  if (!facility) {
    node?.remove();
    return;
  }
  if (!node) {
    node = document.createElement("script");
    node.type = "application/ld+json";
    node.id = id;
    document.head.appendChild(node);
  }
  const address = getFacilityAddress(facility);
  const coordinate = getFacilityCoordinate(facility);
  const image = getDisplayImageUrl(facility);
  const { streetAddress, postalCode } = splitPostalCodeFromAddress(address);
  const data = {
    "@context": "https://schema.org",
    "@type": facility.source === "Airbnb" ? "LodgingBusiness" : "LocalBusiness",
    "@id": `${getFacilityDetailUrl(facility)}#place`,
    // 画面の見出しでは前後の空白が表示されないので、名前も前後の空白を除く（scripts/build-seo.mjs と同じ）
    name: String(facility.name || "").trim(),
    url: getFacilityDetailUrl(facility),
    sameAs: [facility.officialUrl, facility.sourceUrl].filter(Boolean),
    image: image ? [image] : undefined,
    address: address ? {
      "@type": "PostalAddress",
      streetAddress: streetAddress || undefined,
      postalCode,
      addressCountry: "JP",
    } : undefined,
    areaServed: getFacilityAreaLabel(facility) || undefined,
    geo: coordinate ? {
      "@type": "GeoCoordinates",
      latitude: Number(facility.lat),
      longitude: Number(facility.lng),
    } : undefined,
    amenityFeature: getDisplayTags(facility).slice(0, 8).map((tag) => ({
      "@type": "LocationFeatureSpecification",
      name: tag,
      value: true,
    })),
    potentialAction: [
      {
        "@type": "ViewAction",
        name: "Google Mapsで経路を見る",
        target: getFacilityDirectionsUrl(facility),
      },
      {
        "@type": "SearchAction",
        name: "周辺のサ飯を探す",
        target: getNearbySameshiUrl(facility),
      },
    ],
  };
  node.textContent = JSON.stringify(removeUndefinedDeep(data));
}

function removeUndefinedDeep(value) {
  if (Array.isArray(value)) return value.map(removeUndefinedDeep).filter((item) => item !== undefined);
  if (!value || typeof value !== "object") return value;
  const entries = Object.entries(value)
    .map(([key, item]) => [key, removeUndefinedDeep(item)])
    .filter(([, item]) => item !== undefined && item !== "");
  return Object.fromEntries(entries);
}

function getGearLinks(item) {
  return {
    amazon: item.amazonUrl ? buildAmazonUrl(item.amazonUrl) : buildAmazonSearchUrl(item.amazonQuery || item.title),
    rakuten: item.rakutenUrl || buildRakutenAffiliateUrl(item.rakutenQuery || item.title),
  };
}

function buildAmazonUrl(value) {
  const url = new URL(value);
  if (AMAZON_ASSOCIATE_TAG) url.searchParams.set("tag", AMAZON_ASSOCIATE_TAG);
  return url.href;
}

function buildAmazonSearchUrl(query) {
  const url = new URL("https://www.amazon.co.jp/s");
  url.searchParams.set("k", query);
  url.searchParams.set("s", "review-rank");
  if (AMAZON_ASSOCIATE_TAG) url.searchParams.set("tag", AMAZON_ASSOCIATE_TAG);
  return url.href;
}

function buildRakutenAffiliateUrl(query) {
  const target = new URL(`https://search.rakuten.co.jp/search/mall/${encodeURIComponent(query)}/`);
  target.searchParams.set("s", "6");
  const url = new URL(RAKUTEN_AFFILIATE_URL);
  url.searchParams.set("pc", target.href);
  url.searchParams.set("link_type", "text");
  url.searchParams.set("ut", RAKUTEN_AFFILIATE_UT);
  return url.href;
}

function getFacilityMemo(id) {
  const memo = state.facilityMemos[id];
  if (!memo?.text) return null;
  return memo;
}

function getFacilityStatus(facility) {
  return FACILITY_STATUS[facility.status] || null;
}

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function setSearchTerm(value) {
  searchTerm = normalizeText(value);
  searchNeedles = createSearchNeedles(value);
}

function createSearchNeedles(value) {
  const base = normalizeText(value);
  if (!base) return [];
  const words = tokenizeSearchInput(base)
    .filter(Boolean)
    .filter((word) => !isSearchConnectorNeedle(normalizeSearchToken(word)));
  const tokens = words.length ? words : [base];
  return tokens
    .map(createSearchNeedleGroup)
    .filter((group) => group.length);
}

function tokenizeSearchInput(value) {
  return normalizeText(value)
    .replace(/\band\b/g, " ")
    .split(SEARCH_WORD_SEPARATOR_PATTERN)
    .map((word) => word.trim())
    .filter(Boolean);
}

function createSearchNeedleGroup(term) {
  return uniqueStrings([
    // 地名の読み（「しんじゅく」→新宿・新宿区）は先頭に置き、96件の上限で落ちないようにする
    ...findPlaceNamesByReading(term),
    ...createSearchPrimaryVariants(term),
    ...(shouldUseSynonymExpansion(term) ? expandSearchTerm(term) : []),
  ].map(normalizeSearchToken))
    .filter((needle) => needle.length >= 1)
    .filter((needle) => !isSearchConnectorNeedle(needle))
    .slice(0, 96);
}

function createSearchPrimaryVariants(term) {
  const termVariants = uniqueStrings([term, ...createSearchCompoundVariants(term), ...expandSearchTextVariants(term)]).slice(0, 32);
  return termVariants.flatMap((value) => [
    value,
    toHiragana(value),
    toKatakana(value),
    normalizeCompact(value),
    normalizeKanaLoose(value),
    normalizeKanaLongVowels(value),
    romanizeSearchText(value),
    kanaFromRomajiSearchText(value),
  ]);
}

function createSearchCompoundVariants(term) {
  const variants = new Set([normalizeSearchToken(term)]);
  for (const group of SEARCH_SYNONYM_GROUPS) {
    const aliases = uniqueStrings(group.map(normalizeSearchToken)).filter(alias => alias.length >= 3);
    const current = [...variants];
    for (const value of current) {
      for (const from of aliases) {
        if (!value.includes(from)) continue;
        for (const to of aliases) {
          variants.add(value.split(from).join(to));
          if (variants.size >= 32) return [...variants];
        }
      }
    }
  }
  return [...variants];
}

function shouldUseSynonymExpansion(term) {
  const compact = normalizeSearchToken(term);
  const ascii = /^[a-z0-9]+$/.test(normalizeCompact(term));
  const kana = /[ぁ-んァ-ン]/.test(term);
  return ascii || kana || compact.length <= 3;
}

function matchesSearchNeedles(parts, needles) {
  if (!needles.length) return true;
  const blob = buildSearchBlob(parts);
  return matchesSearchBlob(blob, needles);
}

function matchesSearchBlob(blob, needles) {
  return needles.every((group) => group.some((needle) => blob.includes(needle)));
}

function isSearchConnectorNeedle(needle) {
  return SEARCH_CONNECTOR_TERMS.some((term) => normalizeSearchToken(term) === needle);
}

function buildSearchBlob(parts) {
  const values = parts.filter(Boolean).map((part) => String(part));
  const tokens = new Set();
  values.forEach((value) => {
    addSearchBlobTokens(tokens, value);
    tokenizeSearchInput(value).slice(0, 16).forEach((word) => addSearchBlobTokens(tokens, word));
  });
  addMatchedSynonymTokens(tokens);
  return [...tokens].filter(Boolean).join(" ");
}

function addSearchBlobTokens(tokens, value) {
  const normalized = normalizeText(value);
  if (!normalized) return;
  const cached = searchTokenCache.get(normalized);
  if (cached) {
    cached.forEach(token => tokens.add(token));
    return;
  }
  const added = new Set();
  const variants = uniqueStrings([
    normalized,
    ...expandSearchTextVariants(normalized).slice(0, 12),
  ]);
  variants.forEach((variant) => {
    // Search tokens already fold kana, width and separators; avoid identical conversions.
    [
      variant,
      normalizeKanaLoose(variant),
      normalizeKanaLongVowels(variant),
      romanizeSearchText(variant),
    ].forEach((token) => {
      const normalizedToken = normalizeSearchToken(token);
      if (normalizedToken) added.add(normalizedToken);
    });
  });
  if (searchTokenCache.size >= 12000) searchTokenCache.clear();
  searchTokenCache.set(normalized, [...added]);
  added.forEach(token => tokens.add(token));
}

const synonymHitCache = new Map();
function addMatchedSynonymTokens(tokens) {
  const currentTokens = [...tokens];
  searchSynonymTokens ||= SEARCH_SYNONYM_GROUPS.map(group => ({ group, groupTokens: uniqueStrings(group.flatMap((term) => [
      normalizeSearchToken(term),
      normalizeKanaLoose(term),
      normalizeKanaLongVowels(term),
      romanizeSearchText(term),
    ])).filter(Boolean) }));
  // 同じ言葉が何度も出るので、言葉ごとに「どの言いかえの組に当たるか」を覚えておく
  const matchedGroups = new Set();
  currentTokens.forEach((token) => {
    let hits = synonymHitCache.get(token);
    if (!hits) {
      hits = [];
      searchSynonymTokens.forEach(({ groupTokens }, index) => {
        if (groupTokens.some((groupToken) => token === groupToken || (groupToken.length >= 4 && token.length >= 4 && (token.includes(groupToken) || groupToken.includes(token))))) hits.push(index);
      });
      if (token.length <= 24) synonymHitCache.set(token, hits);
    }
    hits.forEach((index) => matchedGroups.add(index));
  });
  searchSynonymTokens.forEach(({ group }, index) => {
    if (matchedGroups.has(index)) group.forEach((term) => addSearchBlobTokens(tokens, term));
  });
}

function expandSearchTerm(term) {
  const normalized = normalizeText(term);
  const termVariants = uniqueStrings([normalized, ...expandSearchTextVariants(normalized)]).slice(0, 32);
  const variants = termVariants.flatMap((value) => [
    value,
    toHiragana(value),
    toKatakana(value),
    normalizeCompact(value),
    normalizeKanaLoose(value),
    normalizeKanaLongVowels(value),
    romanizeSearchText(value),
    kanaFromRomajiSearchText(value),
  ]);
  const normalizedCandidates = uniqueStrings(termVariants.flatMap((value) => [
    normalizeCompact(value),
    normalizeSearchToken(value),
    normalizeKanaLoose(value),
    normalizeKanaLongVowels(value),
    romanizeSearchText(value),
  ]));
  SEARCH_SYNONYM_GROUPS.forEach((group) => {
    const normalizedGroup = uniqueStrings(group.flatMap((item) => [
      normalizeSearchToken(item),
      normalizeKanaLoose(item),
      normalizeKanaLongVowels(item),
      romanizeSearchText(item),
    ])).filter(Boolean);
    // A facility name containing "hotel" must not become a generic lodging query.
    if (normalizedGroup.some((item) => normalizedCandidates.includes(item))) {
      variants.push(...group);
    }
  });
  return variants;
}

function expandSearchTextVariants(source) {
  const normalized = normalizeText(source);
  if (!normalized) return [];
  const variants = [normalized];
  const seen = new Set(variants);
  for (const [from, to] of SEARCH_READING_REPLACEMENTS) {
    // Each rule applies only to variants that existed when the rule started.
    const count = variants.length;
    for (let index = 0; index < count; index += 1) {
      const value = variants[index];
      if (!value.includes(from)) continue;
      const variant = value.split(from).join(to);
      if (seen.has(variant)) continue;
      seen.add(variant);
      variants.push(variant);
      if (variants.length >= 80) return variants;
    }
  }
  return variants;
}

function normalizeSearchToken(value) {
  return normalizeCompact(toKatakana(value));
}

function normalizeCompact(value) {
  return normalizeText(value).replace(SEARCH_SEPARATOR_PATTERN, "");
}

function normalizeKanaLoose(value) {
  return normalizeCompact(toKatakana(value)).replace(/[ァィゥェォャュョッヮヵヶヰヱヲヴ]/g, (char) => KANA_LOOSE_MAP[char] || char);
}

function normalizeKanaLongVowels(value) {
  let folded = normalizeKanaLoose(value);
  let previous = "";
  while (folded !== previous) {
    previous = folded;
    folded = folded
      .replace(/ユウ/g, "ユ")
      .replace(/([キシチニヒミリギジヂビピ]ユ)ウ/g, "$1")
      .replace(/ユ{3,}/g, "ユユ")
      .replace(/([エケセテネヘメレゲゼデベペ])(イ|エ)/g, "$1")
      .replace(/([オコソトノホモヨロゴゾドボポ])(ウ|オ)/g, "$1");
  }
  return folded;
}

function romanizeSearchText(value) {
  const kana = normalizeKanaLongVowels(value);
  if (/[一-龯々]/.test(kana)) return "";
  let result = "";
  for (let index = 0; index < kana.length; index += 1) {
    const pair = kana.slice(index, index + 2);
    if (ROMAJI_DIGRAPHS[pair]) {
      result += ROMAJI_DIGRAPHS[pair];
      index += 1;
      continue;
    }
    const char = kana[index];
    if (ROMAJI_CHARS[char]) {
      result += ROMAJI_CHARS[char];
    } else if (/[a-z0-9]/i.test(char)) {
      result += char.toLowerCase();
    }
  }
  return result;
}

const KANA_FROM_ROMAJI = {
  a: "ア", i: "イ", u: "ウ", e: "エ", o: "オ",
  ka: "カ", ki: "キ", ku: "ク", ke: "ケ", ko: "コ",
  sa: "サ", shi: "シ", si: "シ", su: "ス", se: "セ", so: "ソ",
  ta: "タ", chi: "チ", ti: "チ", tsu: "ツ", tu: "ツ", te: "テ", to: "ト",
  na: "ナ", ni: "ニ", nu: "ヌ", ne: "ネ", no: "ノ",
  ha: "ハ", hi: "ヒ", fu: "フ", hu: "フ", he: "ヘ", ho: "ホ",
  ma: "マ", mi: "ミ", mu: "ム", me: "メ", mo: "モ",
  ya: "ヤ", yu: "ユ", yo: "ヨ",
  ra: "ラ", ri: "リ", ru: "ル", re: "レ", ro: "ロ",
  wa: "ワ", wi: "ウィ", we: "ウェ", wo: "ヲ",
  ga: "ガ", gi: "ギ", gu: "グ", ge: "ゲ", go: "ゴ",
  za: "ザ", ji: "ジ", zi: "ジ", zu: "ズ", ze: "ゼ", zo: "ゾ",
  da: "ダ", di: "ヂ", du: "ヅ", de: "デ", do: "ド",
  ba: "バ", bi: "ビ", bu: "ブ", be: "ベ", bo: "ボ",
  pa: "パ", pi: "ピ", pu: "プ", pe: "ペ", po: "ポ",
  va: "ヴァ", vi: "ヴィ", vu: "ヴ", ve: "ヴェ", vo: "ヴォ",
  fa: "ファ", fi: "フィ", fe: "フェ", fo: "フォ",
  kya: "キャ", kyu: "キュ", kyo: "キョ",
  sya: "シャ", syu: "シュ", syo: "ショ", sha: "シャ", shu: "シュ", sho: "ショ",
  cha: "チャ", chu: "チュ", cho: "チョ", cya: "チャ", cyu: "チュ", cyo: "チョ",
  tya: "チャ", tyu: "チュ", tyo: "チョ",
  nya: "ニャ", nyu: "ニュ", nyo: "ニョ",
  hya: "ヒャ", hyu: "ヒュ", hyo: "ヒョ",
  mya: "ミャ", myu: "ミュ", myo: "ミョ",
  rya: "リャ", ryu: "リュ", ryo: "リョ",
  gya: "ギャ", gyu: "ギュ", gyo: "ギョ",
  ja: "ジャ", ju: "ジュ", jo: "ジョ", jya: "ジャ", jyu: "ジュ", jyo: "ジョ",
  zya: "ジャ", zyu: "ジュ", zyo: "ジョ",
  bya: "ビャ", byu: "ビュ", byo: "ビョ",
  pya: "ピャ", pyu: "ピュ", pyo: "ピョ",
};

// Romaji queries cannot rely on romanized haystack tokens: names mixing kanji
// and kana produce no romaji token, so convert the query itself to kana and
// let the existing kana needles match. Unparseable input yields "" (no needle).
function kanaFromRomajiSearchText(value) {
  const text = normalizeText(value);
  if (text.length < 2 || !/^[a-z'-]+$/.test(text)) return "";
  let result = "";
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === "-") { result += "ー"; index += 1; continue; }
    if (char === "'") { index += 1; continue; }
    if (/[bcdfghjklmpqrstvwxyz]/.test(char) && text[index + 1] === char && char !== "n") {
      result += "ッ";
      index += 1;
      continue;
    }
    if (char === "n") {
      const next = text[index + 1];
      if (next === "n" && /[aiueoy]/.test(text[index + 2] || "")) { result += "ン"; index += 1; continue; }
      if (!next || !/[aiueoy]/.test(next)) { result += "ン"; index += 1; continue; }
    }
    const three = text.slice(index, index + 3);
    const two = text.slice(index, index + 2);
    if (KANA_FROM_ROMAJI[three]) { result += KANA_FROM_ROMAJI[three]; index += 3; continue; }
    if (KANA_FROM_ROMAJI[two]) { result += KANA_FROM_ROMAJI[two]; index += 2; continue; }
    if (KANA_FROM_ROMAJI[char]) { result += KANA_FROM_ROMAJI[char]; index += 1; continue; }
    return "";
  }
  return result;
}

function toKatakana(value) {
  return String(value).replace(/[\u3041-\u3096]/g, (char) => String.fromCharCode(char.charCodeAt(0) + 0x60));
}

function toHiragana(value) {
  return String(value).replace(/[\u30a1-\u30f6]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0x60));
}

// --- 地名の読み（ひらがな・カタカナ・ローマ字の地名を、漢字の地名にもつなぐ） ---
// 施設データには読みが無く、「しんじゅく」「ほっかいどう」が0件だった（PR #23 の要確認）。
// 読みは search-readings.js（総務省 全国地方公共団体コードのカナ）だけを使い、推測した読みは足さない。
const PLACE_NAME_SUFFIX_READINGS = [
  ["市", ["シ"]], ["区", ["ク"]], ["町", ["チヨウ", "マチ"]], ["村", ["ムラ", "ソン"]],
  ["都", ["ト"]], ["府", ["フ"]], ["県", ["ケン"]],
];
const PLACE_READING_PREFIX_MIN = 3;
const PLACE_READING_PREFIX_REST_MAX = 2;
const PLACE_READING_NAME_LIMIT = 12;
const PLACE_READING_KEY_PATTERN = /^[ァ-ヶ]{2,}$/;

function loadPlaceReadings() {
  if (placeReadingIndex) return Promise.resolve(placeReadingIndex);
  if (placeReadingsLoad) return placeReadingsLoad;
  const fallback = (error) => {
    if (error) console.warn("地名の読みを読み込めませんでした（読みなしで検索します）", error);
    placeReadingIndex = buildPlaceReadingIndex("");
    return placeReadingIndex;
  };
  try {
    placeReadingsLoad = importWithTimeout(getVersionedModuleSpecifier(PLACE_READINGS_MODULE_PATH, encodeURIComponent(APP_BUILD_ID)), DATA_IMPORT_TIMEOUT_MS, "地名の読み")
      .then((module) => { placeReadingIndex = buildPlaceReadingIndex(module.PLACE_READINGS); return placeReadingIndex; })
      .catch(fallback);
  } catch (error) {
    placeReadingsLoad = Promise.resolve(fallback(error));
  }
  return placeReadingsLoad;
}

// 読みの照合キー：カタカナ・区切りなし・小書き文字を大きい文字に（出典のカナには「シンジヨウソン」のように小書きを使わない読みがあるため）
function placeReadingKey(value) {
  return normalizeKanaLoose(value);
}

function buildPlaceReadingIndex(source) {
  const byKey = new Map();
  const prefKeys = new Map();
  const add = (key, name) => {
    if (!key || !name) return;
    const names = byKey.get(key) || new Set();
    names.add(name);
    byKey.set(key, names);
  };
  String(source || "").split("|").forEach((entry) => {
    const at = entry.indexOf(":");
    if (at < 1) return;
    const name = entry.slice(at + 1);
    const key = placeReadingKey(entry.slice(0, at));
    if (!name || !PLACE_READING_KEY_PATTERN.test(key)) return;
    add(key, name);
    const keys = [key];
    // 「新宿区（しんじゅくく）」は「新宿（しんじゅく）」でも引けるようにする。末尾の字と読みが出典どおりに対応するときだけ外す。
    // 1字だけ残る地名（北区→北、津市→津）は、ほかの地名にも広く当たるため外さない
    for (const [suffix, readings] of PLACE_NAME_SUFFIX_READINGS) {
      if (!name.endsWith(suffix) || name.length < 3) continue;
      const tail = readings.find((reading) => key.endsWith(reading) && key.length - reading.length >= 2);
      if (!tail) continue;
      const baseKey = key.slice(0, -tail.length);
      add(baseKey, name.slice(0, -suffix.length));
      keys.push(baseKey);
      break;
    }
    if (name === "北海道" || /[都府県]$/.test(name)) prefKeys.set(name, keys);
  });
  return { byKey, prefKeys, keys: [...byKey.keys()] };
}

// 検索語（1語）の読みに当たる地名（漢字）を返す。読みと完全に一致する地名と、
// 3文字以上の読みの先頭が一致し、残りが2文字以内の地名（「しんじゅ」→新宿）。漢字を含む語は対象外
function findPlaceNamesByReading(term) {
  const index = placeReadingIndex;
  if (!index?.keys.length) return [];
  const queryKeys = uniqueStrings([placeReadingKey(term), placeReadingKey(kanaFromRomajiSearchText(term))])
    .filter((key) => PLACE_READING_KEY_PATTERN.test(key));
  if (!queryKeys.length) return [];
  const names = new Set();
  for (const key of queryKeys) {
    index.byKey.get(key)?.forEach((name) => names.add(name));
  }
  for (const key of queryKeys) {
    if (key.length < PLACE_READING_PREFIX_MIN) continue;
    for (const candidate of index.keys) {
      if (names.size >= PLACE_READING_NAME_LIMIT) break;
      if (candidate.length > key.length && candidate.length - key.length <= PLACE_READING_PREFIX_REST_MAX && candidate.startsWith(key)) {
        index.byKey.get(candidate).forEach((name) => names.add(name));
      }
    }
  }
  return [...names].slice(0, PLACE_READING_NAME_LIMIT);
}

// 都道府県の候補：読みの先頭が2文字以上一致する県（「ほっ」→北海道、「おおさか」→大阪府）
function prefectureMatchesReading(prefName, value) {
  const keys = placeReadingIndex?.prefKeys.get(prefName);
  if (!keys) return false;
  const queries = [placeReadingKey(value), placeReadingKey(kanaFromRomajiSearchText(value))]
    .filter((query) => PLACE_READING_KEY_PATTERN.test(query));
  return queries.some((query) => keys.some((key) => key.startsWith(query)));
}

function normalizeFacilityName(value) {
  return normalizeText(value)
    .split(/[\/／|｜]/)[0]
    .replace(/（[^）]*）/g, "")
    .replace(/\([^)]*\)/g, "")
    .replace(SEARCH_SEPARATOR_PATTERN, "")
    .replace(/天然温泉かけ流し/g, "")
    .replace(/プレミア/g, "");
}

function dedupeFacilities(facilities) {
  const keyToIndex = new Map();
  const result = [];
  facilities.forEach((facility) => {
    const keys = facilityDuplicateKeys(facility);
    const existingIndex = keys.map((key) => keyToIndex.get(key)).find((index) => Number.isInteger(index));
    if (existingIndex === undefined) {
      const index = result.push({ ...facility }) - 1;
      keys.forEach((key) => keyToIndex.set(key, index));
      return;
    }
    // Keep separately saved records accessible until conflicts can be reconciled.
    const existingIds = new Set([result[existingIndex].id, ...(result[existingIndex].legacyIds || [])]);
    const sameRecord = [facility.id, ...(facility.legacyIds || [])].some((id) => existingIds.has(id));
    if (!sameRecord && hasFacilityUserSignal(result[existingIndex]) && hasFacilityUserSignal(facility) && !moveFacilityRecords(facility, result[existingIndex])) {
      const index = result.push({ ...facility }) - 1;
      keys.forEach((key) => { if (!keyToIndex.has(key)) keyToIndex.set(key, index); });
      return;
    }
    result[existingIndex] = mergeDuplicateFacility(result[existingIndex], facility);
    facilityDuplicateKeys(result[existingIndex]).forEach((key) => keyToIndex.set(key, existingIndex));
    keys.forEach((key) => keyToIndex.set(key, existingIndex));
  });
  return result;
}

// 重複していた施設の両方に押印・記録がある人の分を、残す方の施設へ移す（2027-01-02）。
// 以前はここで統合を止めていたため、その人にだけ同じ施設が2件出続けていた。
// 何も捨てない：押印は早い日付を残し、ノート・メモ・口コミは両方とも引き継ぐ。入りきらないときは移さず、これまでどおり2件のままにする。
const MERGE_BACKUP_KEY = "saincho-state-before-merge";
let recordsMoved = false;
function moveFacilityRecords(from, to) {
  const customIds = new Set(state.customFacilities.map((item) => item.id));
  const target = to.id;
  const sources = [from.id, ...(from.legacyIds || [])].filter((id) => id && id !== target);
  if (customIds.has(target) || sources.some((id) => customIds.has(id))) return false;
  const logs = [target, ...sources].flatMap((id) => state.visitLogs[id] || []);
  const memos = uniqueStrings([target, ...sources].map((id) => state.facilityMemos[id]?.text).filter(Boolean));
  const memoText = memos.filter((text, index) => !memos.some((other, at) => at !== index && other.includes(text))).join("\n");
  if (new Set(logs.map((log) => log.id)).size > 24 || memoText.length > 280) return false;
  if (!recordsMoved) {
    try { if (!localStorage.getItem(MERGE_BACKUP_KEY)) localStorage.setItem(MERGE_BACKUP_KEY, JSON.stringify(state)); } catch { return false; }
  }
  const now = new Date().toISOString();
  for (const id of sources) {
    const stamp = state.visited[id];
    if (stamp) {
      const current = state.visited[target];
      if (!current || String(stamp.at || "") < String(current.at || "")) state.visited[target] = stamp;
      delete state.visited[id];
      delete state.removedStamps[target];
      state.removedStamps[id] = now; // 別の端末の控えから、古い番号の押印が戻らないようにする
    }
    for (const field of ["wishlist", "favorites"]) {
      if (state[field][id]) { state[field][target] = state[field][target] || state[field][id]; delete state[field][id]; }
    }
    if (state.facilityReviews[id]) { const reviews = [...(state.facilityReviews[target] || []), ...state.facilityReviews[id]]; state.facilityReviews[target] = [...new Map(reviews.map((review) => [JSON.stringify(review), review])).values()]; delete state.facilityReviews[id]; }
    if (state.activeCheckin?.facilityId === id) state.activeCheckin.facilityId = target;
  }
  if (state.visited[target]) delete state.wishlist[target];
  if (logs.length) state.visitLogs[target] = [...new Map(logs.map((log) => [log.id, log])).values()].sort((a, b) => `${b.date} ${b.createdAt}`.localeCompare(`${a.date} ${a.createdAt}`));
  if (memoText) state.facilityMemos[target] = { text: memoText, updatedAt: now };
  for (const id of sources) { delete state.visitLogs[id]; delete state.facilityMemos[id]; }
  if (!recordsMoved) {
    recordsMoved = true;
    setTimeout(() => {
      recordsMoved = false;
      try { saveState(); } catch { return; }
      renderAll();
      queueRankingSync();
      showToast("重複していた施設の記録を、1つにまとめました");
    }, 0);
  }
  return true;
}

function facilityDuplicateKeys(facility) {
  const pref = facility.prefecture || "";
  const name = normalizeText(facility.name);
  const nameParts = name.split(/[\/／|｜]/).map((part) => part.trim()).filter(Boolean);
  const normalizedNames = uniqueStrings([
    normalizeFacilityName(name),
    ...nameParts.map(normalizeFacilityName),
  ]).filter((value) => value.length >= 4);
  const identity = getFacilityEvidence(facility);
  return [...normalizedNames.map((value) => `${pref}:${value}`), ...(identity?.ids.length > 1 ? [`official-identity:${identity.ids[0]}`] : []), ...(getSameFacilityKey(facility) ? [getSameFacilityKey(facility)] : [])];
}

function mergeDuplicateFacility(current, incoming) {
  const keepIncomingId = hasFacilityUserSignal(incoming) && !hasFacilityUserSignal(current);
  const primary = keepIncomingId ? incoming : current;
  const secondary = keepIncomingId ? current : incoming;
  const legacyIds = uniqueStrings([
    primary.id,
    secondary.id,
    ...(primary.legacyIds || []),
    ...(secondary.legacyIds || []),
  ]).filter((id) => id && id !== primary.id);
  return {
    ...secondary,
    ...primary,
    id: primary.id,
    name: preferFacilityName(primary.name, secondary.name),
    address: primary.address || secondary.address,
    addressSource: primary.addressSource || secondary.addressSource,
    city: primary.city || secondary.city,
    lat: primary.lat || secondary.lat,
    lng: primary.lng || secondary.lng,
    image: primary.image || secondary.image,
    rating: primary.rating || secondary.rating,
    reviewCount: primary.reviewCount || secondary.reviewCount,
    features: normalizeFeatures([...(secondary.features || []), ...(primary.features || [])]),
    tags: uniqueStrings([...(secondary.tags || []), ...(primary.tags || [])]),
    source: primary.source || secondary.source,
    sourceUrl: primary.sourceUrl || secondary.sourceUrl,
    legacyIds,
  };
}

function preferFacilityName(primaryName, secondaryName) {
  const primary = String(primaryName || "").trim();
  const secondary = String(secondaryName || "").trim();
  if (!primary) return secondary;
  if (!secondary) return primary;
  if (primary.includes("/") && !secondary.includes("/")) return secondary;
  return primary.length <= secondary.length + 8 ? primary : secondary;
}

function hasFacilityUserSignal(facility) {
  const ids = [facility.id, ...(facility.legacyIds || [])].filter(Boolean);
  return ids.some((id) => (
    state.visited[id] ||
    state.wishlist[id] ||
    state.favorites[id] ||
    state.facilityMemos[id] ||
    (state.visitLogs[id] || []).length ||
    (state.facilityReviews[id] || []).length
  ));
}

function cssEscape(value) {
  return window.CSS?.escape ? CSS.escape(value) : String(value).replaceAll('"', '\\"');
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    checkAppUpdate({ force: true });
  });
  navigator.serviceWorker.register(`./sw.js?v=${encodeURIComponent(APP_BUILD_ID)}`)
    .then((registration) => registration.update())
    .catch(() => {});
}

async function checkAppUpdate({ force = false } = {}) {
  const notice = document.querySelector("#appUpdateNotice");
  const script = document.querySelector('script[type="module"][src*="app."]');
  if (!notice || !script?.src || location.protocol === "file:") return;
  if (updateCheckPending) return updateCheckPending;
  if (!force && Date.now() - lastUpdateCheckAt < 300000) return;
  lastUpdateCheckAt = Date.now();
  updateCheckPending = (async () => {
    try {
      const response = await fetch(`/version.json?check=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!response.ok) return;
      const version = await response.json();
      if (!/^app\.[a-f0-9]+\.js$/.test(version.app || "")) return;
      if (version.styles && !/^styles\.[a-f0-9]+\.css$/.test(version.styles)) return;
      const styles = document.querySelector('link[rel="stylesheet"][href*="styles."]');
      const sameStyles = !version.styles || (styles?.href && new URL(styles.href).pathname.split("/").pop() === version.styles);
      const upToDate = new URL(script.src).pathname.split("/").pop() === version.app && Boolean(sameStyles);
      pendingUpdateApp = upToDate ? null : version.app;
      notice.hidden = upToDate || dismissedUpdateApp === version.app;
      if (!upToDate && dismissedUpdateApp !== version.app) maybeAutoApplyUpdate(version.app);
    } catch {
      // Offline or unavailable version metadata must not interrupt a draft.
    }
  })().finally(() => { updateCheckPending = null; });
  return updateCheckPending;
}

const UPDATE_GUARD_KEY = "saincho-update-guard-v1";
const UPDATE_SEARCH_KEY = "saincho-update-search-v1";
const UPDATE_VIEW_KEY = "saincho-update-view-v1";
let lastTypedAt = 0;
if (typeof document !== "undefined") document.addEventListener?.("input", () => { lastTypedAt = Date.now(); }, { capture: true, passive: true });

// Apply a detected update without waiting for the banner tap-through, but only
// when nothing the user is editing can be lost: any view, but no focused form
// field, nothing typed in the last 10 minutes (search on the home view excepted),
// no open dialog, no IME composition, and no dirty activity draft. When any guard
// fails, the banner stays up and the manual flow remains available.
function maybeAutoApplyUpdate(targetApp) {
  try {
    if (isSearchComposing) return;
    if (activeView !== "Explore") {
      const field = document.activeElement;
      if (field && /^(INPUT|TEXTAREA|SELECT)$/.test(field.tagName || "")) return;
      if (Date.now() - lastTypedAt < 10 * 60 * 1000) return;
    }
    if (document.querySelector("dialog[open]")) return;
    for (const draft of activityDrafts.values()) {
      if (draft?.dirty && (draft.text?.trim() || draft.recordVisit)) return;
    }
    const now = Date.now();
    let guard = null;
    try { guard = JSON.parse(sessionStorage.getItem(UPDATE_GUARD_KEY) || "null"); } catch { guard = null; }
    if (guard?.target === targetApp && now - Number(guard.at || 0) < 10 * 60 * 1000) return;
    sessionStorage.setItem(UPDATE_GUARD_KEY, JSON.stringify({ target: targetApp, at: now }));
    sessionStorage.setItem(UPDATE_SEARCH_KEY, el.searchInput?.value || "");
    if (VIEW_META[activeView] && !/^(Explore|Facility|.*Article)$/.test(activeView)) sessionStorage.setItem(UPDATE_VIEW_KEY, activeView);
    reloadAppFresh();
  } catch {
    // Storage or reload unavailable: the banner remains as the manual path.
  }
}

// After an automatic update reload, put the interrupted search back so the
// user lands on the results they were looking at, now on the new version.
function restoreUpdateSearch() {
  try {
    const view = sessionStorage.getItem(UPDATE_VIEW_KEY) || "";
    sessionStorage.removeItem(UPDATE_VIEW_KEY);
    if (view && VIEW_META[view] && activeView !== view) setView(view);
  } catch { /* 前の画面に戻せなくても、更新は終わっている */ }
  let term = "";
  try {
    term = sessionStorage.getItem(UPDATE_SEARCH_KEY) || "";
    sessionStorage.removeItem(UPDATE_SEARCH_KEY);
  } catch { term = ""; }
  if (!term || !el.searchInput || el.searchInput.value) return;
  el.searchInput.value = term;
  renderSearchClearButton();
  applySearchValue(term);
}

/* ===== リニューアル（御朱印帳デザイン）2026-11-15 =====
   左右レール・数字の帯・印のページ・タイル地図など、シェル側の表示を担う。
   記録データや既存フローには触れず、表示と導線だけを追加する。 */

function getCatalogFacilitiesLabel() {
  return document.querySelector(".book-count-num")?.textContent?.trim()
    || el.totalCandidateCount?.textContent?.trim()
    || "";
}

function renderRenewalChrome() {
  try {
    renderTileMap();
  renderRailNext();
  renderBookStamps();
  renderBookTitleBand();
    renderShelfCounts();
    updateTocCurrent();
    renderPrefBand();
  } catch (error) {
    console.warn("renewal chrome render skipped", error);
  }
}

// 県の一覧の下に、市区町村ごとの全施設を畳んで置く。一覧は36件ずつの表示なので、
// 地域から探す人と検索エンジンが、残りの施設へも1回でたどり着けるようにする
function getPrefListCityKey(facility) {
  const key = getFacilityCityKey(facility);
  const raw = String(facility.address || "").replace(/^〒\s*\d{3}[-−‐－ー]?\d{4}\s*/, "").replace(/\s+/g, "");
  const rest = raw.startsWith(facility.prefecture || "") ? raw.slice((facility.prefecture || "").length) : raw;
  const fromAddress = rest.match(/^(.+?市.+?区)/)?.[1] || municipalityOf(rest) || rest.match(/^(.+?区)/)?.[1] || "";
  if (!key) return fromAddress;
  return key.endsWith("市") && fromAddress.startsWith(key) && fromAddress.endsWith("区") ? fromAddress : key;
}

// 都道府県ページへのリンク一覧。/pref/ では開いた状態で先頭に、トップでは畳んで末尾に置く
function renderPrefectureIndex(section, expanded) {
  const key = expanded ? "全国（一覧）" : "全国";
  section.hidden = false;
  if (section.dataset.pref === key) return;
  const counts = new Map();
  for (const facility of getFacilities()) counts.set(facility.prefecture, (counts.get(facility.prefecture) || 0) + 1);
  const regions = new Map();
  for (const item of PREFECTURES) {
    if (!regions.has(item.region)) regions.set(item.region, []);
    regions.get(item.region).push(item);
  }
  section.dataset.pref = key;
  section.innerHTML = `
    ${expanded ? "" : `<h2 class="facility-h3"><span class="facility-h3-title">都道府県から探す</span><span class="facility-h3-label" aria-hidden="true">PREFECTURE</span></h2>`}
    ${[...regions].map(([region, list]) => `<details class="facility-disclosure"${expanded ? " open" : ""}><summary>${escapeHtml(region)}（${list.length}都道府県）</summary>
      <ul class="link-index-list link-index-grid">${list.map((item) => `<li><a href="/pref/${escapeAttr(item.slug)}/" data-pref-link="${escapeAttr(item.name)}">${escapeHtml(item.name)}のサウナ（${counts.get(item.name) || 0}件）</a></li>`).join("")}</ul></details>`).join("")}`;
}

function renderPrefCityIndex(pref, active) {
  const section = document.querySelector("#prefCityIndex");
  if (!section) return;
  if (!active && !searchTerm.trim() && PREFECTURES.length) { renderPrefectureIndex(section, isPrefIndexRoute()); return; }
  const show = active && !searchTerm.trim();
  section.hidden = !show;
  if (!show) { section.innerHTML = ""; section.dataset.pref = ""; return; }
  if (section.dataset.pref === pref) return;
  const groups = new Map();
  for (const facility of getFacilities()) {
    if (facility.prefecture !== pref) continue;
    const key = getPrefListCityKey(facility) || "その他";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(facility);
  }
  const rows = [...groups].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "ja"));
  section.dataset.pref = pref;
  const slug = PREFECTURES.find((item) => item.name === pref)?.slug;
  const areas = (AREA_PAGE_CITIES[pref] || []).map((city) => `<li><a href="/area/${escapeAttr(slug)}/${encodeURIComponent(city)}/">${escapeHtml(city)}のサウナ</a></li>`).join("");
  section.innerHTML = rows.length ? `
    <h2 class="facility-h3"><span class="facility-h3-title">市区町村から探す</span><span class="facility-h3-label" aria-hidden="true">CITY</span></h2>
    ${areas ? `<p>料金・営業時間を見比べられる地域</p><ul class="link-index-list link-index-grid">${areas}</ul>` : ""}
    ${rows.map(([city, list]) => `<details class="facility-disclosure"><summary>${escapeHtml(city)}（${list.length}件）</summary>
      <ul class="link-index-list">${list.map((facility) => `<li data-detail-card="${escapeAttr(facility.id)}"><a class="facility-title-link" href="${escapeAttr(getFacilityDetailPath(facility))}">${escapeHtml(facility.name)}</a></li>`).join("")}</ul></details>`).join("")}` : "";
}

function isPrefIndexRoute() {
  return activeView === "Explore" && selectedPrefecture === "全国" && location.pathname === "/pref/";
}

// いま帳面に出している県（「全国」を含む）。履歴に控えて、戻ったときに同じ一覧を出す
let renderedPrefecture = "全国";

function renderPrefBand() {
  const band = document.querySelector("#prefBand");
  const view = document.querySelector("#viewExplore");
  if (!band || !view) return;
  const pref = selectedPrefecture;
  const active = Boolean(pref && pref !== "全国");
  const prefIndex = isPrefIndexRoute();
  view.classList.toggle("is-pref-mode", active || prefIndex);
  view.classList.toggle("is-pref-index", prefIndex);
  if (activeView === "Explore") renderedPrefecture = pref || "全国";
  renderPrefCityIndex(pref, active);
  if (el.searchInput) el.searchInput.placeholder = active ? `${shortPrefName(pref)}の施設名・特徴` : "施設名・県・特徴で探す";
  if (prefIndex) {
    band.innerHTML = `
    <nav class="facility-crumbs" aria-label="パンくず">
      <button type="button" data-open-view="Explore">サ印帳</button><span aria-hidden="true">›</span><span aria-current="page">都道府県からサウナを探す</span>
    </nav>
    <div class="pref-dh">
      <p class="facility-dh-eyebrow">PREFECTURE</p>
      <h1>都道府県からサウナを探す</h1>
      <p class="facility-dh-loc">都道府県を開くと、市区町村ごとの施設一覧を見られます。</p>
    </div>`;
    band.hidden = false;
    return;
  }
  if (!active) {
    band.hidden = true;
    band.innerHTML = "";
    return;
  }
  const progress = getPrefectureMasterProgress(pref);
  const userIds = new Set([...state.customFacilities.map((f) => f.id), ...(sharedFacilities || []).map((f) => f.id)]);
  const catalog = getFacilities().filter((f) => f.prefecture === pref && !userIds.has(f.id));
  const verified = catalog.filter((f) => (getFacilityEvidence(f)?.facts || []).length > 0).length;
  const wished = catalog.filter((f) => state.wishlist[f.id]).length;
  const slug = (PREFECTURES.find((item) => item.name === pref)?.slug || "").toUpperCase();
  const statusLine = progress.mastered
    ? `${pref} 県マスター認定`
    : progress.halfMastered
      ? `${pref} 準マスター（半分以上を制覇）`
      : `${pref} 県マスターまで あと ${progress.remaining} 湯`;
  band.innerHTML = `
    <nav class="facility-crumbs" aria-label="パンくず">
      <button type="button" data-action="crumb-prefecture" data-prefecture="全国">サ印帳</button><span aria-hidden="true">›</span><span aria-current="page">${escapeHtml(pref)}のサウナ</span>
    </nav>
    <div class="pref-dh">
      <p class="facility-dh-eyebrow">PREFECTURE${slug ? ` · ${escapeHtml(slug)}` : ""}</p>
      <h1>${escapeHtml(pref)}のサウナ</h1>
      <p class="facility-dh-loc">掲載 ${catalog.length.toLocaleString("ja-JP")} 施設 ・ 公式照合済み ${verified.toLocaleString("ja-JP")} 施設</p>
    </div>
    <div class="pref-prog">
      <div class="pref-prog-ring" style="--pct:${progress.percent}" role="img" aria-label="押印の進捗 ${progress.percent}%"><span>${progress.percent}%</span></div>
      <div class="pref-prog-text"><strong>${escapeHtml(statusLine)}</strong><p>押印 ${progress.visited} ／ 行きたい ${wished}。押印済みの施設は朱の印で表示。</p></div>
    </div>`;
  band.hidden = false;
}

function updateTocCurrent() {
  const items = document.querySelectorAll(".rail-toc-item");
  if (!items.length) return;
  const indexByView = { Explore: 0, Passport: 1, Stats: 2, News: 5, NewsArticle: 5, Sameshi: 6, Gear: 6, Stay: 6, Guide: 7, Community: 8 };
  const target = indexByView[activeView] ?? -1;
  items.forEach((item, index) => item.classList.toggle("is-current", index === target));
}

// 制覇マップの升は「東京」「大阪」のような短い県名で持っているため、一覧の絞り込みに使う正式名（「東京都」）へ直す。
// 2026-11-18 監査で、升を押すと「東京 · 0件」になっていた（短い名前のまま絞り込んでいた）ことを確認して修正
function tilePrefectureName(short) {
  const name = String(short || "");
  return PREFECTURES.find((pref) => pref.name === name || pref.name.replace(/[都道府県]$/, "") === name)?.name || name;
}

function renderTileMap() {
  const layout = [["北海道",12,0],["青森",12,1],["秋田",11,2],["岩手",12,2],["山形",11,3],["宮城",12,3],["石川",8,4],["富山",9,4],["新潟",10,4],["福島",11,4],["島根",3,5],["鳥取",4,5],["兵庫",5,5],["京都",6,5],["福井",7,5],["岐阜",8,5],["長野",9,5],["群馬",10,5],["栃木",11,5],["茨城",12,5],["山口",2,6],["広島",3,6],["岡山",4,6],["大阪",5,6],["奈良",6,6],["滋賀",7,6],["愛知",8,6],["山梨",9,6],["埼玉",10,6],["東京",11,6],["千葉",12,6],["佐賀",1,7],["福岡",2,7],["愛媛",3,7],["香川",4,7],["和歌山",5,7],["三重",6,7],["静岡",8,7],["神奈川",10,7],["長崎",0,8],["熊本",1,8],["大分",2,8],["高知",3,8],["徳島",4,8],["鹿児島",1,9],["宮崎",2,9],["沖縄",0,10]];
  const visitedByPref = countVisitedByPrefecture();
  const wishlistPrefs = new Set();
  for (const id of Object.keys(state.wishlist || {})) {
    const facility = getFacilityById(id);
    if (facility?.prefecture) wishlistPrefs.add(facility.prefecture);
  }
  const grid = new Map(layout.map(([name, x, y]) => [`${x},${y}`, name]));
  let visitedPrefCount = 0;
  let html = "";
  for (let y = 0; y <= 10; y++) {
    for (let x = 0; x < 13; x++) {
      const name = grid.get(`${x},${y}`);
      if (!name) { html += `<span class="tile-cell tile-empty" aria-hidden="true"></span>`; continue; }
      // 升は短い県名（「東京」）、押印・行きたいの集計は施設の正式名（「東京都」）で数えている → 正式名に直して照合する（2026-11-19 独立監査2 高-1）
      const fullName = tilePrefectureName(name);
      const visited = (visitedByPref[fullName] || 0) > 0;
      if (visited) visitedPrefCount++;
      const cls = visited ? "tile-stamped" : wishlistPrefs.has(fullName) ? "tile-wishlist" : "tile-unvisited";
      const label = visited ? "押印済み" : cls === "tile-wishlist" ? "行きたい" : "未訪問";
      // 升（13px）は見るだけの部品。県の一覧へは下の選択欄から開く（押せる部品を 44px 以上にするため）
      html += `<span class="tile-cell ${cls}" data-tile-prefecture="${escapeAttr(name)}" title="${escapeAttr(fullName)}：${label}">${escapeHtml(name[0])}</span>`;
    }
  }
  for (const root of document.querySelectorAll("#tileMap, #tileMapSp")) {
    root.innerHTML = html;
    root.setAttribute("role", "img");
    root.setAttribute("aria-label", `制覇マップ：47都道府県のうち${visitedPrefCount}都道府県で押印済み`);
  }
  for (const tileSelect of document.querySelectorAll("#tileMapSpSelect, #tileMapSelect")) {
    if (tileSelect.options.length > 1) continue;
    tileSelect.insertAdjacentHTML("beforeend", layout.map(([name]) => `<option value="${escapeAttr(tilePrefectureName(name))}">${escapeHtml(tilePrefectureName(name))}</option>`).join(""));
  }
  for (const count of document.querySelectorAll("#tileMapCount, #tileMapCountSp")) count.textContent = `${visitedPrefCount} / 47`;
}

function renderRailNext() {
  const wishlistEl = document.querySelector("#nextWishlistCount");
  if (wishlistEl) wishlistEl.textContent = Object.keys(state.wishlist || {}).length;
  const nearbyEl = document.querySelector("#nextNearbyState");
  if (nearbyEl) nearbyEl.textContent = state.nearbyNotifications
    ? "有効：起動時に2km以内を確認します"
    : "行きたい施設の近くで知らせる";
}

function renderBookStamps() {
  const grid = document.querySelector("#bookStampsGrid");
  if (!grid) return;
  const visitedEntries = Object.entries(state.visited || {})
    .map(([id, record]) => ({ facility: getFacilityById(id), record }))
    .filter((entry) => entry.facility)
    .sort((a, b) => String(b.record?.at || "").localeCompare(String(a.record?.at || "")));
  const now = Date.now();
  const cells = [];
  const shown = visitedEntries.slice(0, 5);
  shown.forEach(({ facility, record }, index) => {
    const memo = getFacilityMemo(facility.id);
    const place = [facility.prefecture, facility.city].filter(Boolean).join("・");
    const fresh = record?.at && now - new Date(record.at).getTime() < 15000;
    // 印のページ（2026-11-18 監査 SP-H1/PC-M6）：施設名は印の外の1行（収まらなければ「…」）、印の中は種別の一字と「サ印」。
    // 日付の下の1行には営業状況（休業・テナント専用など）、無ければメモを1行で出す。全文は title と読み上げ名に残す
    const status = getFacilityStatus(facility);
    const date = record?.at ? formatDate(record.at) : "";
    const sub = status ? status.badge : (memo?.text || "");
    const kanji = (STAMP_STYLES[facility.trait] || STAMP_STYLES.custom).kanji;
    const fullLabel = [facility.name, place, getStampTileDateLabel(facility, record), memo?.text].filter(Boolean).join(" / ");
    cells.push(`
      <button type="button" class="book-stamp-page${fresh ? " is-fresh" : ""}" data-detail-card="${escapeAttr(facility.id)}" aria-label="${escapeAttr(fullLabel)}" title="${escapeAttr(fullLabel)}">
        <span class="book-stamp-place" aria-hidden="true">${escapeHtml(place)}</span>
        <span class="book-stamp-seal${index % 2 ? " is-square" : ""}" aria-hidden="true"><span class="book-stamp-seal-kanji">${escapeHtml(kanji)}</span><span class="book-stamp-seal-mark">サ印</span></span>
        <span class="book-stamp-name" aria-hidden="true">${escapeHtml(facility.name)}</span>
        <span class="book-stamp-date" aria-hidden="true">${escapeHtml(date)}</span>
        ${sub ? `<span class="book-stamp-sub${status ? " is-status" : ""}" aria-hidden="true">${escapeHtml(sub)}</span>` : ""}
      </button>`);
  });
  const emptyCount = Math.max(1, 6 - cells.length - (visitedEntries.length > 5 ? 0 : 0));
  for (let i = 0; i < (cells.length >= 6 ? 0 : emptyCount); i++) {
    if (cells.length >= 6) break;
    cells.push(`
      <button type="button" class="book-stamp-page is-empty" data-book-stamp-search>
        <span class="book-stamp-plus" aria-hidden="true">＋</span>
        <span class="book-stamp-empty-text">${i === 0 ? "次の一湯を<br />押しに行く" : "まだ<br />押していない"}</span>
      </button>`);
  }
  grid.innerHTML = cells.join("");
}

function renderBookTitleBand() {
  const band = document.querySelector("#bookTitleBand");
  if (!band) return;
  const visitedTotal = Object.keys(state.visited || {}).length;
  let titleText = "";
  let noteText = "";
  if (visitedTotal > 0) {
    let best = null;
    for (const pref of PREFECTURES) {
      const progress = getPrefectureMasterProgress(pref.name);
      if (progress.eligible > 0 && progress.visited > 0 && (!best || progress.percent > best.progress.percent)) {
        best = { name: pref.name, progress };
      }
    }
    if (best?.progress.mastered) {
      titleText = `${best.name} マスター`;
      noteText = `${best.name}の対象施設を全て制覇済み`;
    } else if (best?.progress.halfMastered) {
      titleText = `${best.name} 準マスター`;
      noteText = `あと${best.progress.remaining}湯で「${best.name} マスター」`;
    }
  }
  if (!titleText) {
    const current = getCurrentTitle(visitedTotal);
    const next = getNextTitle(visitedTotal);
    titleText = current.title;
    noteText = next ? `あと${next.count - visitedTotal}湯で「${next.title}」。押印は振動で知らせます` : "最高称号に到達済み";
  }
  band.hidden = false;
  band.innerHTML = `
    <span class="book-title-medal" aria-hidden="true">称号</span>
    <span class="book-title-copy"><strong>${escapeHtml(titleText)}</strong><span>${escapeHtml(noteText)}</span></span>`;
}

function renderShelfCounts() {
  const set = (selector, value) => {
    const node = document.querySelector(selector);
    if (node && Array.isArray(value) && value.length) node.textContent = value.length;
  };
  set("#shelfSameshiCount", SAMESHI_SPOTS);
  set("#shelfGearCount", GEAR_PRODUCTS);
  set("#shelfStayCount", SAUNA_STAY_LINKS);
  set("#shelfGuideCount", SAUNA_ARTICLES);
}

let lastSheetCandidates = [];

function renderStampSheetList(candidates) {
  const list = document.querySelector("#stampSheetList");
  if (!list) return;
  lastSheetCandidates = candidates;
  if (!candidates.length) {
    list.innerHTML = `<p class="stamp-sheet-empty">近くに押印できる施設が見つかりませんでした。施設名や県から探して押すこともできます。</p>`;
    return;
  }
  list.innerHTML = candidates.map(({ facility, distanceKm }) => {
    const stamped = Boolean(state.visited[facility.id]);
    return `
      <div class="stamp-sheet-row">
        <div class="stamp-sheet-info">
          <strong>${escapeHtml(facility.name)}</strong>
          <span>${escapeHtml(facility.prefecture || "")}${facility.city ? `・${escapeHtml(facility.city)}` : ""} / 約${distanceKm.toFixed(1)}km</span>
        </div>
        <button type="button" class="stamp-sheet-button${stamped ? " is-stamped" : ""}" data-sheet-stamp="${escapeAttr(facility.id)}">${stamped ? "押印を取り消す" : "押印する"}</button>
      </div>`;
  }).join("");
}

async function locateForStampSheet() {
  const list = document.querySelector("#stampSheetList");
  if (!list) return;
  if (!navigator.geolocation) {
    list.innerHTML = `<p class="stamp-sheet-empty">この端末では位置情報を利用できません。施設名や県から探してください。</p>`;
    return;
  }
  list.innerHTML = `<p class="stamp-sheet-empty">現在地を確認しています…</p>`;
  try {
    const position = await getCurrentPosition({ highAccuracy: true, maximumAge: 30000 });
    if (!isUsableNearbyPosition(position)) throw new Error("position-accuracy");
    const candidates = getNearestFacilities(position.coords.latitude, position.coords.longitude, 8)
      .filter(({ facility }) => !state.visited[facility.id]);
    renderStampSheetList(candidates);
  } catch (error) {
    list.innerHTML = `<p class="stamp-sheet-empty">${error?.code === "consent-cancelled" ? "位置情報は使用していません。施設名や県から探して押すこともできます。" : "位置情報を確認できませんでした。端末の設定で位置情報を許可してください。"}</p>`;
  }
}

function syncFeaturePills() {
  document.querySelectorAll("[data-feature-pill]").forEach((pill) => {
    const feature = normalizeFeature(pill.dataset.featurePill);
    const active = feature ? selectedFeatureFilters.has(feature) : false;
    pill.classList.toggle("is-active", active);
    pill.setAttribute("aria-pressed", String(active));
  });
}

function bindRenewalEvents() {
  // SP/タブレットではフッターリンク帯を帳面（スクロール領域）の末尾に置く
  try {
    const stageFoot = document.querySelector(".stage-foot");
    if (stageFoot && window.matchMedia("(max-width: 1023px)").matches) el.main?.appendChild(stageFoot);
  } catch (error) { console.warn("stage foot relocation skipped", error); }
  document.querySelector("#tabSearchButton")?.addEventListener?.("click", () => {
    setView("Explore");
    // iOS ではタップのハンドラ内での同期フォーカスでないとキーボードが開かないため、
    // フォーカスは rAF に回さずここで即座に行う（スクロールだけを次フレームで行う）
    el.searchInput?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      el.searchInput?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  });
  document.querySelector("#tabMenuButton")?.addEventListener?.("click", () => {
    document.querySelector("#settingsButton")?.click();
  });
  document.querySelector("#railMenuButton")?.addEventListener?.("click", () => {
    document.querySelector("#settingsButton")?.click();
  });
  document.querySelector("#tabStampButton")?.addEventListener?.("click", () => {
    const sheet = document.querySelector("#stampSheet");
    if (sheet && !sheet.open) sheet.showModal();
  });
  document.querySelector("#closeStampSheetButton")?.addEventListener?.("click", () => {
    document.querySelector("#stampSheet")?.close();
  });
  document.querySelector("#stampSheetLocate")?.addEventListener?.("click", locateForStampSheet);
  document.querySelector("#stampSheetList")?.addEventListener?.("click", (event) => {
    const button = event.target.closest("[data-sheet-stamp]");
    if (!button || button.disabled) return;
    const facility = getFacilityById(button.dataset.sheetStamp);
    if (!facility) return;
    if (state.visited[facility.id]) unstampFacility(facility);
    else stampFacility(facility);
    renderStampSheetList(lastSheetCandidates);
  });
  for (const tileSelect of document.querySelectorAll?.("#tileMapSpSelect, #tileMapSelect") || []) tileSelect.addEventListener?.("change", (event) => {
    const value = event.target.value;
    if (!value) return;
    selectedPrefecture = value;
    visibleLimit = 36;
    setView("Explore");
    renderAll();
    event.target.value = "";
  });
  // PC フッターの「ホーム画面に追加」も SP の帯と同じ動き
  document.querySelectorAll?.("[data-foot-install]").forEach((button) => button.addEventListener("click", () => {
    setView("Explore");
    requestAnimationFrame(() => document.querySelector("#installButton")?.click());
  }));
  document.querySelector("#stageFootInstall")?.addEventListener?.("click", () => {
    setView("Explore");
    requestAnimationFrame(() => document.querySelector("#installButton")?.click());
  });
  document.addEventListener?.("click", (event) => {
    const toc = event.target.closest("[data-toc-target]");
    if (toc) {
      const target = toc.dataset.tocTarget;
      requestAnimationFrame(() => {
        if (target === "search") document.querySelector("#searchForm")?.scrollIntoView({ block: "start", behavior: "smooth" });
        if (target === "plan") {
          const extras = document.querySelector("#exploreExtras");
          if (extras) { extras.setAttribute("open", ""); extras.scrollIntoView({ block: "start", behavior: "smooth" }); }
        }
        if (target === "leaderboardPanel") {
          const panel = document.querySelector("#leaderboardPanel");
          if (panel) { panel.closest("details")?.setAttribute("open", ""); panel.scrollIntoView({ block: "start", behavior: "smooth" }); }
        }
      });
    }
    if (event.target.closest("[data-book-stamp-search]")) {
      document.querySelector("#searchForm")?.scrollIntoView({ block: "start", behavior: "smooth" });
      el.searchInput?.focus({ preventScroll: true });
    }
  });
  document.querySelector("#featurePills")?.addEventListener?.("click", (event) => {
    const pill = event.target.closest("[data-feature-pill]");
    if (!pill) return;
    const feature = normalizeFeature(pill.dataset.featurePill);
    if (!feature) return;
    if (selectedFeatureFilters.has(feature)) {
      selectedFeatureFilters.delete(feature);
    } else {
      const conflict = FEATURE_CONFLICTS.get(feature);
      if (conflict) selectedFeatureFilters.delete(conflict);
      selectedFeatureFilters.add(feature);
    }
    visibleLimit = 36;
    renderExplore();
  });
}

bindRenewalEvents();

// サウニュ〜記事の目次：<base href="/"> のため "#news-h2-1" がトップ（/#news-h2-1）として解決されていた。
// href は記事の絶対パス＋# にし、押したときは帳面（.main）の中で該当見出しへスクロールする
document.addEventListener?.("click", (event) => {
  const link = event.target instanceof Element ? event.target.closest(".news-toc a") : null;
  if (!link) return;
  const id = link.dataset.tocAnchor || (link.getAttribute("href") || "").split("#")[1];
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  event.preventDefault();
  target.scrollIntoView({ block: "start", behavior: "smooth" });
  if (location.protocol.startsWith("http")) history.replaceState(history.state, "", `${location.pathname}#${id}`);
});

// 見出し・カード題名・ボタン文言の文節改行（2026-11-17）
// iPhone Safari は word-break: auto-phrase に対応しないため、「使｜い方」「覚え｜る」のように語の途中で折れる。
// 文字だけを持つ見出し系の要素に、BudouX（phrase.js）で求めた文節の切れ目の <wbr> を入れる（文言は変えない）。
// 描画後に差し替わる要素も拾うため、MutationObserver で追加・書き換えのたびに処理する。
const PHRASE_SELECTOR = "h1, h2, h3, h4, button, a, [class*='title'], .guide-entry-text, .book-title-copy strong, .book-title-copy span, .article-card summary strong, .facility-near-main strong, .facility-shelf-item strong, .facility-crumbs [aria-current], .feature-option span, .facility-stamp-note, .facility-provenance, .facility-warn-text, .facility-notice, .search-suggestion-name, .visit-log-recent-item strong, .facility-dh-loc, .fact-missing-note, .book-stamp-name, .book-stamp-place, .site-foot-note, .site-foot-brand p, .list-verify-note";
const PHRASE_JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/;

function applyPhraseBreak(node) {
  if (!(node instanceof HTMLElement) || node.childElementCount !== 0 || !node.matches(PHRASE_SELECTOR)) return;
  // 処理済みの文節ラッパー（.ph）自身とその内側は再処理しない。.ph は子孫セレクタ（.book-title-copy span 等）に
  // 一致しうるため、内側のテキストだけを持つ .ph を再処理すると innerHTML の差し替え→MutationObserver→再処理が
  // 無限に続き、画面が固まる（2026-12-07 県マスター表示「鳥取県 マスター」で実測・修正）。
  if (node.closest(".ph")) return;
  const text = node.textContent || "";
  if (text.length > 140 || !PHRASE_JAPANESE.test(text) || node.closest("[contenteditable], textarea, select, svg")) return;
  const html = phraseHtml(text, escapeHtml);
  if (html.startsWith("<span class=\"ph\">")) node.innerHTML = html;
}

function applyPhraseBreaks(scope) {
  if (!(scope instanceof HTMLElement)) return;
  applyPhraseBreak(scope);
  scope.querySelectorAll(PHRASE_SELECTOR).forEach(applyPhraseBreak);
}

// DOM の無い環境（node のテスト用 vm）では何もしない
if (typeof MutationObserver === "function" && typeof HTMLElement === "function" && document.body) {
  applyPhraseBreaks(document.body);
  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      applyPhraseBreak(mutation.target);
      mutation.addedNodes.forEach(applyPhraseBreaks);
    }
  }).observe(document.body, { childList: true, subtree: true });
}

/* ---------------------------------------------------------------
   広告（AdSense）2026-12-28
   - 画面下に固定される自動広告が出たら、その高さだけ下部ナビ・「トップへ」・トースト・本文の下余白を上へ逃がす。
     広告の要素には触らない（隠す・動かす・閉じることはしない）。
   - 本文の区切り（読み終わりの切れ目）にだけ手動枠を置く。ボタンやリンクの隣には置かず、必ず「広告」と表示する。
   - 自動操作のブラウザでは広告枠を作らない（無効なトラフィックの防止）。
   --------------------------------------------------------------- */
const AD_CLIENT = "ca-pub-4108900975353940";
const AD_SLOT_INLINE = "1438236565";

function measureAnchorAds() {
  let bottom = 0;
  let top = 0;
  document.querySelectorAll("ins.adsbygoogle:not(.ad-inline-slot)").forEach((ad) => {
    const style = getComputedStyle(ad);
    if (style.position !== "fixed" || style.display === "none" || style.visibility === "hidden") return;
    const rect = ad.getBoundingClientRect();
    if (rect.height < 1 || rect.width < 1 || rect.height >= window.innerHeight * 0.9) return;
    if (window.innerHeight - rect.bottom <= 2) bottom = Math.max(bottom, Math.ceil(rect.height));
    else if (rect.top <= 2) top = Math.max(top, Math.ceil(rect.bottom));
  });
  document.documentElement.style.setProperty("--ad-anchor-bottom", `${bottom}px`);
  document.documentElement.style.setProperty("--ad-anchor-top", `${top}px`);
}

function createInlineAd(placement) {
  const box = document.createElement("aside");
  box.className = "ad-inline";
  box.dataset.adPlacement = placement;
  box.setAttribute("aria-label", "広告");
  box.innerHTML = `<span class="ad-inline-label">広告</span><ins class="adsbygoogle ad-inline-slot" style="display:block" data-ad-client="${AD_CLIENT}" data-ad-slot="${AD_SLOT_INLINE}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
  const slot = box.querySelector("ins");
  const load = () => {
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch { box.remove(); }
  };
  new MutationObserver(() => {
    if (slot.getAttribute("data-ad-status") === "unfilled") box.classList.add("is-empty");
  }).observe(slot, { attributes: true, attributeFilter: ["data-ad-status"] });
  if (typeof IntersectionObserver === "undefined") window.setTimeout(load, 0);
  else {
    const near = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      near.disconnect();
      load();
    }, { root: el.main || null, rootMargin: "240px 0px" });
    near.observe(box);
  }
  return box;
}

function placeInlineAds() {
  const article = document.getElementById("ssrContent");
  if (isArticleRoute() && article) {
    if (article.querySelector(".ad-inline")) return;
    const heads = [...article.querySelectorAll(":scope > h2")];
    const endAt = heads.find((h) => /^(この記事に関連する施設|出典・参考資料|関連する記事)/.test(h.textContent.trim()));
    const body = heads.filter((h) => h.id && h.id.startsWith("news-h2-"));
    if (body.length >= 3) body[1].before(createInlineAd("article-mid"));
    if (endAt) endAt.before(createInlineAd("article-end"));
    // 市区ごとの一覧は、区切りの見出しの前だけに置く（一覧の途中には挟まない）
    if (/^\/(?:area|find|new-saunas|nenmatsu-nenshi|calc|sento-ryokin)\//.test(location.pathname)) {
      if (heads.length >= 4) heads[2].before(createInlineAd("article-mid"));
      heads.at(-1)?.before(createInlineAd("article-end"));
    }
    return;
  }
  if (activeView === "Facility") {
    const pane = document.getElementById("facility-pane-info");
    const actions = pane?.querySelector(".facility-inline-actions");
    if (!actions || pane.querySelector(".ad-inline")) return;
    actions.after(createInlineAd("facility-info"));
  }
}

function initAds() {
  if (navigator.webdriver === true || !document.querySelector('script[src*="pagead2.googlesyndication.com"]')) return;
  let frame = 0;
  const schedule = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => { frame = 0; measureAnchorAds(); placeInlineAds(); });
  };
  new MutationObserver(schedule).observe(document.body, { childList: true, attributes: true, attributeFilter: ["style", "class"] });
  if (el.facilityDetail) new MutationObserver(schedule).observe(el.facilityDetail, { childList: true });
  window.addEventListener("resize", schedule);
  window.setInterval(measureAnchorAds, 2000);
  schedule();
}

// 記事の終わりの「おまかせ3本」（2026-12-31）。押したときだけ題名の一覧を読む
let omakaseItems = null;
async function drawOmakase(button) {
  const panel = button.closest(".omakase");
  const cards = panel.querySelector(".omakase-cards");
  const load = () => { try { return JSON.parse(localStorage.getItem("omakase-seen") || "[]"); } catch { return []; } };
  const save = (list) => { try { localStorage.setItem("omakase-seen", JSON.stringify(list.slice(-240))); } catch { /* 保存できない環境では、毎回ぜんぶから選ぶ */ } };
  button.disabled = true;
  try {
    if (!omakaseItems) {
      const response = await fetch("/omakase.json");
      if (!response.ok) throw new Error(String(response.status));
      omakaseItems = await response.json();
    }
    const seen = new Set(load());
    const rest = omakaseItems.filter((item) => item[0] !== panel.dataset.omakasePath);
    let pool = rest.filter((item) => !seen.has(item[0]));
    if (pool.length < 3) { save([]); pool = rest; }
    const next = [];
    while (next.length < 3 && pool.length) next.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    save([...load(), ...next.map((item) => item[0])]);
    cards.innerHTML = next.map(([href, title, kind]) => `<a href="${escapeAttr(href)}"><small>${escapeHtml(kind)}</small><b>${escapeHtml(title)}</b></a>`).join("");
    button.textContent = "引き直す";
  } catch {
    cards.textContent = "読み込めませんでした。通信を確かめて、もう一度押してください。";
  }
  button.disabled = false;
}
document.addEventListener?.("click", (event) => {
  const button = event.target instanceof Element ? event.target.closest("[data-omakase]") : null;
  if (button) drawOmakase(button);
});
