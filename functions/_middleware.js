// ドメイン移行（2026-12-22）：旧ホスト pages.dev のコンテンツページは正規ドメイン
// saincho.jp へ301する。ただしアプリ本体（トップ・シェル資産・API）は旧ドメインでも
// そのまま動かす。記録（サ印・登録）は各利用者のブラウザ内にドメイン単位で保存
// されており、ホーム画面に追加したアプリは旧ドメインの保存領域を使うため、
// トップまで転送すると利用者の記録が見えなくなる。旧ドメインのアプリ内では
// 引き継ぎ案内（/migrate-export/ 経由）を表示し、利用者自身の操作で新ドメインへ
// 移せるようにする。canonical は全ページ saincho.jp を指すため、SEO の統合は
// コンテンツページの301と canonical で進める。
const OLD_HOST = "saincho-sauna-stamp-rally.pages.dev";
const SHELL_FILE = /^\/[^/]+\.(?:js|css|json|png|jpg|jpeg|svg|ico|webp|woff2?|webmanifest)$/;

function isAppShell(pathname) {
  return (
    pathname === "/" ||
    pathname === "/index.html" ||
    pathname.startsWith("/migrate-export") ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/icons/") ||
    pathname.startsWith("/assets/") ||
    SHELL_FILE.test(pathname)
  );
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.hostname === OLD_HOST && !isAppShell(url.pathname)) {
    url.protocol = "https:";
    url.hostname = "saincho.jp";
    url.port = "";
    return Response.redirect(url.toString(), 301);
  }
  return context.next();
}
