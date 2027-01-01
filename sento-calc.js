/* 銭湯の入浴料の計算（/sento-ryokin/）。料金は画面の表から読み、選んだ内容はこの画面の中だけで使う（2027-01-01） */
(() => {
  const root = document.getElementById("sentoCalc"); if (!root) return;
  const fees = JSON.parse(document.getElementById("sentoFees").textContent);
  const $ = (k) => root.querySelector(`[name="${k}"]`), out = root.querySelector("[data-out]");
  const yen = (x) => `${Math.round(x).toLocaleString("ja-JP")}円`;
  const draw = () => {
    const f = fees[$("pref").value]; if (!f) return;
    const n = ["adult", "child", "infant"].map((k) => Number($(k).value)), times = Number($("times").value);
    if (!n.some(Boolean)) { out.innerHTML = "<p>入る人の人数を選んでください。</p>"; return; }
    const one = n[0] * f[0] + n[1] * f[1] + n[2] * f[2], up = f[3] && n[0] ? (f[0] - f[3]) * n[0] : 0;
    out.innerHTML = `<p class="calc-label">${$("pref").selectedOptions[0].textContent}の銭湯は、1回</p><p class="calc-main">${yen(one)}</p><p>月${times}回なら${yen(one * times)}、1年で${yen(one * times * 12)}です。</p>`
      + (up > 0 ? `<p>大人の料金は${f[4]}に${f[0] - f[3]}円上がりました。このペースだと、上がる前より1年で${yen(up * times * 12)}増えます。</p>` : "")
      + `<p class="calc-note">上限の額で計算しています。サウナは別料金の銭湯が多いので、店の料金表も見てください。</p>`;
  };
  root.addEventListener("input", draw); root.addEventListener("change", draw); root.addEventListener("submit", (e) => e.preventDefault());
  document.querySelectorAll("[data-sento]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); $("pref").value = a.dataset.sento; draw(); root.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }); }));
  draw();
})();
