/* 回数券・月会員が何回で得になるかの計算（/calc/）。入れた数字はこの画面の中だけで使い、送らない（2026-12-31） */
(() => {
  const root = document.getElementById("saunaCalc"); if (!root) return;
  const $ = (k) => root.querySelector(`[name="${k}"]`), out = root.querySelector("[data-out]");
  const num = (k) => { const x = Number(String($(k).value).normalize("NFKC").replace(/[,，円\s]/g, "")); return Number.isFinite(x) && x > 0 ? x : 0; };
  const yen = (x) => `${Math.round(x).toLocaleString("ja-JP")}円`;
  const draw = () => {
    const one = num("one"), book = num("book"), n = num("sheets"), month = num("month"), times = num("times");
    if (!one || !times) { out.innerHTML = "<p>1回の料金と、月に行く回数を入れてください。</p>"; return; }
    const plans = [["毎回払う", one * times, ""]];
    if (book && n) { const per = book / n; plans.push(["回数券", per * times, per < one ? `1回 ${yen(per)}。1回あたり${yen(one - per)}安い` : `1回 ${yen(per)}。毎回払うより高くなります`]); }
    if (month) plans.push(["月会員", month, `月${Math.floor(month / one) + 1}回から、毎回払うより安い`]);
    const max = Math.max(...plans.map((p) => p[1])), best = plans.reduce((a, b) => (b[1] < a[1] ? b : a)), save = plans[0][1] - best[1];
    const use = book && n ? Math.ceil(n / times) : 0;
    out.innerHTML = `<p class="calc-label">月${times}回なら、いちばん安いのは</p><p class="calc-main">${best[0]}</p><p>${save > 0 ? `毎回払うより、1か月で${yen(save)}、1年で${yen(save * 12)}安くなります。` : "回数が少ないので、毎回払うのがいちばん安く済みます。"}</p>`
      + `<div class="calc-bars">${plans.map(([l, v, t]) => `<div><span>${l}</span><b>${yen(v)}／月</b><i style="width:${Math.max(2, (v / max) * 100)}%"${l === best[0] ? ' class="best"' : ""}></i>${t ? `<small>${t}</small>` : ""}</div>`).join("")}</div>`
      + (use ? `<p class="calc-note">回数券は、このペースだと約${use}か月で使い切ります。有効期限と、土日や年末年始に使えるかを、買う前に確かめてください。</p>` : "");
  };
  root.addEventListener("input", draw); root.addEventListener("submit", (e) => e.preventDefault());
  root.querySelectorAll("[data-times]").forEach((b) => b.addEventListener("click", () => { $("times").value = b.dataset.times; draw(); }));
  draw();
})();
