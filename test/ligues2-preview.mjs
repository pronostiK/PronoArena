// Aperçu 2. Bundesliga (79) et LaLiga 2 (141) : page de la compétition et fiche d'un match, téléphone / PC, monde simulé.
// node test/ligues2-preview.mjs <dossier de sortie>
// Noms et logos des clubs fictifs (monde simulé) ; les logos des deux compétitions sont les vraies images ESPN.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { NOW, SIM, installFetch, makeKV } from "./sim.mjs";
import worker from "../src/index.js";
import { runRobot } from "../src/robot.js";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");

installFetch(); Date.now = () => SIM.now;
const env = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", ...makeKV() };
let T = NOW;
for (let i = 0; i < 520; i++) { SIM.now = T; await runRobot(env, T); T += 600000; } SIM.now = T;
const api = async (p) => (await worker.fetch(new Request("http://x" + p), env, { waitUntil() {} })).json();

const PUB = new URL("../site/public/", import.meta.url).pathname;
const server = http.createServer(async (req, res) => {
  if (req.url.startsWith("/api/")) {
    const r = await worker.fetch(new Request("http://x" + req.url.slice(4)), env, { waitUntil() {} });
    res.writeHead(r.status, { "content-type": "application/json" }); return res.end(await r.text());
  }
  let f = req.url.split("?")[0]; if (f === "/") f = "/index.html";
  const file = path.join(PUB, f);
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  let body = fs.readFileSync(file);
  if (f === "/index.html") body = String(body).replace(/<script src="app\.js\?v=\w+">/, (x) => '<script>window.PRONO_API="/api"</script>' + x);
  res.writeHead(200, { "content-type": { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json" }[path.extname(f)] || "application/octet-stream" });
  res.end(body);
}).listen(8792);

const OUT = process.argv[2] || "/tmp";
const browser = await chromium.launch();
const errors = [], checks = [];
const LG = await api("/leagues");
for (const id of [79, 141]) { const c = LG.competitions.find((x) => x.id === id); checks.push([`/leagues ${id}`, c?.matchsAVenir > 0, JSON.stringify(c)]); }
for (const [lang, w, h, tag] of [["fr", 390, 844, "telephone"], ["fr", 1440, 900, "pc"], ["en", 390, 844, "telephone-en"]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: lang === "fr" ? "fr-FR" : "en-GB", timezoneId: "Europe/Paris" });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(/flagcdn|football-data|thesports|teamlogos/, (r) => r.abort()); // logos des clubs fictifs : bloqués
  await page.addInitScript((l) => localStorage.setItem("lang", l), lang);
  for (const [id, nom] of [[79, "2-bundesliga"], [141, "laliga-2"]]) {
    await page.goto(`http://localhost:8792/#/ligue/${id}`); await page.waitForSelector("article.duel", { timeout: 20000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/${nom}-${tag}.png` });
    const t = (await page.locator("body").innerText()).replace(/\s+/g, " ");
    checks.push([`${tag} ${nom} page`, (id === 79 ? /2\. Bundesliga/i : /LaLiga 2/i).test(t) && (lang === "fr" ? /(Allemagne|Espagne)/i : /(Germany|Spain)/i).test(t), t.slice(0, 140)]);
    const logoOk = await page.evaluate((n) => { const i = [...document.images].find((x) => x.src.endsWith(`/${n}.png`)); return !!i && i.complete && i.naturalWidth > 0; }, id === 79 ? 97 : 107);
    checks.push([`${tag} ${nom} logo de la compétition affiché`, logoOk, ""]);
    if (w < 600) checks.push([`${tag} ${nom} « 2 » écrit sur la puce`, await page.locator(`.rail .chip[data-league="${id}"] .chip-tag`).isVisible(), ""]);
    else checks.push([`${tag} ${nom} PC : nom écrit, pas de pastille`, !(await page.locator(`.rail .chip[data-league="${id}"] .chip-tag`).isVisible()), ""]);
  }
  if (tag !== "telephone-en") {
    const p = (await api("/league-predictions?leagueId=141")).predictions[0];
    await page.goto(`http://localhost:8792/#/duel/141/${encodeURIComponent(p.matchId)}`); await page.waitForSelector(".match-hero", { timeout: 20000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/laliga-2-fiche-match-${tag}.png`, fullPage: tag === "telephone" ? false : false });
  }
  await page.close();
}
for (const [n, ok, info] of checks) console.log(`${ok ? "OK   " : "ÉCHEC"} ${n}  → ${String(info).slice(0, 200)}`);
console.log(errors.length ? "ERREURS " + errors.join(" | ") : "aucune erreur dans la page");
await browser.close(); server.close(); process.exit(errors.length || checks.some((c) => !c[1]) ? 1 : 0);
