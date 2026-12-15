// 施設ごとの og:image を決定論レンダリングで生成する（デザイン改善 案3、2026-12-15）。
// 使い方: node scripts/generate-facility-og.mjs [--limit N] [--force]
// - 対象は公式照合 fact を持つ施設（FACILITY_EVIDENCE の各プロファイルの先頭ID）。
// - 出力は assets/og/facility/<id>.png（1200x630）。入力のハッシュが manifest と一致する分は再生成しない。
// - 生成AIは使わない。テンプレートは tools/facility-og-template.html。
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(rootDir, "assets", "og", "facility");
const manifestPath = path.join(outDir, "manifest.json");
const templatePath = path.join(rootDir, "tools", "facility-og-template.html");
// 一時HTMLはサンドボックスChromiumから見える作業ツリー内（tools/）に置く。/tmp はサンドボックス側で別tmpfsになり読めない。
const tmpHtmlPath = path.join(rootDir, "tools", ".facility-og-current.html");

const args = process.argv.slice(2);
const limit = args.includes("--limit") ? Number(args[args.indexOf("--limit") + 1]) : Infinity;
const force = args.includes("--force");

const { FACILITY_EVIDENCE } = await import(pathToFileURL(path.join(rootDir, "facility-evidence.js")).href);
const { SEED_FACILITIES } = await import(pathToFileURL(path.join(rootDir, "data.js")).href);
const seedById = new Map(SEED_FACILITIES.map((f) => [f.id, f]));

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function sizeClass(name) {
  const len = [...String(name)].length;
  if (len <= 10) return "size-l";
  if (len <= 16) return "size-m";
  if (len <= 24) return "size-s";
  return "size-xs";
}

const template = readFileSync(templatePath, "utf8");
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : {};

const targets = [];
for (const profile of FACILITY_EVIDENCE) {
  if (!profile.facts?.length) continue;
  const id = profile.ids?.[0];
  if (!id) continue;
  const seed = seedById.get(id);
  const name = profile.name || seed?.name || id;
  const area = [seed?.prefecture, seed?.city].filter(Boolean).join(" / ") || "SAUNA";
  const features = (profile.features || []).slice(0, 3);
  const equipment = profile.facts.find((f) => f.label === "設備" || f.label === "設備・温度");
  const lead = equipment?.value ? [...equipment.value].slice(0, 42).join("") : "公式情報を項目別に照合した施設ページ";
  const hash = createHash("sha256").update(JSON.stringify({ name, area, features, lead })).digest("hex").slice(0, 16);
  targets.push({ id, name, area, features, lead, hash });
}

const require = createRequire(import.meta.url);
let chromium = null;
for (const candidate of [path.join(rootDir, "node_modules", "playwright-core"), "/home/hatch/workspace/pwtest/node_modules/playwright-core"]) {
  try {
    chromium = require(candidate).chromium;
    break;
  } catch {}
}
if (!chromium) throw new Error("playwright-core not found in repo node_modules or ~/workspace/pwtest/node_modules");
const executablePath = process.env.HATCH_CHROMIUM || "/opt/hatch/bin/hatch-chromium-sandbox";

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });

let done = 0;
let skipped = 0;
const failures = [];
const startedAt = Date.now();
for (const target of targets) {
  if (done >= limit) break;
  const outPath = path.join(outDir, `${target.id}.jpg`);
  if (!force && manifest[target.id] === target.hash && existsSync(outPath)) {
    skipped += 1;
    continue;
  }
  const chips = target.features.map((f) => `<span>${escapeHtml(f)}</span>`).join("");
  const html = template
    .replace("__AREA__", escapeHtml(target.area))
    .replace("__SIZE_CLASS__", sizeClass(target.name))
    .replace("__NAME__", escapeHtml(target.name))
    .replace("__LEAD__", escapeHtml(target.lead))
    .replace("__CHIPS__", chips);
  writeFileSync(tmpHtmlPath, html);
  try {
    await page.goto(pathToFileURL(tmpHtmlPath).href, { waitUntil: "load", timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: outPath, type: "jpeg", quality: 84 });
  } catch (error) {
    console.error(`FAILED ${target.id}: ${error.message}`);
    failures.push(target.id);
    continue;
  }
  manifest[target.id] = target.hash;
  done += 1;
  if (done % 100 === 0) {
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
    console.log(`progress: generated=${done} skipped=${skipped} elapsed=${Math.round((Date.now() - startedAt) / 1000)}s`);
  }
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
await browser.close();
const imgCount = readdirSync(outDir).filter((n) => n.endsWith(".jpg")).length;
console.log(JSON.stringify({ targets: targets.length, generated: done, skipped, failures: failures.length, imageFiles: imgCount, elapsedSec: Math.round((Date.now() - startedAt) / 1000) }));
