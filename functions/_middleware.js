// ドメイン移行（2026-12-22）：旧ホスト pages.dev へのアクセスを正規ドメイン saincho.jp へ全ページ301する。
// _redirects のホスト単位ルールが Pages で発効しないため、Functions ミドルウェアで実装する。
export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.hostname === "saincho-sauna-stamp-rally.pages.dev") {
    url.protocol = "https:";
    url.hostname = "saincho.jp";
    url.port = "";
    return Response.redirect(url.toString(), 301);
  }
  return context.next();
}
