// ドメイン移行（2026-12-22）：旧ホスト pages.dev へのアクセスを正規ドメイン saincho.jp へ全ページ301する。
// _redirects のホスト単位ルールが Pages で発効しないため、Functions ミドルウェアで実装する。
export async function onRequest(context) {
  const url = new URL(context.request.url);
  // 記録引き継ぎページだけは旧ドメインで開けるようにする（旧ドメイン側の
  // localStorage を読んで新ドメインへ渡すため。このページ自体が転送されると成立しない）。
  if (url.hostname === "saincho-sauna-stamp-rally.pages.dev" && !url.pathname.startsWith("/migrate-export")) {
    url.protocol = "https:";
    url.hostname = "saincho.jp";
    url.port = "";
    return Response.redirect(url.toString(), 301);
  }
  return context.next();
}
