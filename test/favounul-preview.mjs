// Aperçu « Favori ou nul » sur les duels serrés (badge des matchs, analyse, Verdict), monde simulé, téléphone / PC, FR / EN :
// node test/favounul-preview.mjs <dossier de sortie>
// Le monde simulé est daté du 10/11/2026, avant la mise en ligne : pour l'aperçu du Verdict, la date de départ
// de la règle est ouverte (buildVerdict(..., fonDepuis = 0)). Le reste est le vrai code du site et du moteur.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { NOW, SIM, installFetch, makeKV } from "./sim.mjs";
import worker from "../src/index.js";
import { runRobot } from "../src/robot.js";
import { buildVerdict } from "../src/build.js";
import { LEAGUES } from "../src/config.js";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");

installFetch(); Date.now = () => SIM.now;
const env = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", SOCCERDATA_KEY: "sd_test", ...makeKV() };
let T = NOW;
for (let i = 0; i < 800; i++) { SIM.now = T; await runRobot(env, T); T += 600000; } SIM.now = T;
const api = async (p) => (await worker.fetch(new Request("http://x" + p), env, { waitUntil() {} })).json();
const all = (await api("/upcoming")).matchs;
const serre = all.find((p) => Math.abs(p.poisson.proba1 - p.poisson.proba2) < 0.08 && !/Duel équilibré/.test(""));
if (!serre) { console.log("aucun duel serré dans le monde simulé"); process.exit(1); }
console.log("duel serré :", serre.leagueId, serre.teams.domicile.name, "–", serre.teams.exterieur.name, serre.poisson.proba1, serre.poisson.probaN, serre.poisson.proba2);

const PUB = new URL("../site/public/", import.meta.url).pathname;
const server = http.createServer(async (req, res) => {
  if (req.url.startsWith("/api/verdict")) {
    const u = new URL("http://x" + req.url.slice(4)), lid = u.searchParams.get("leagueId");
    const ids = lid === "all" ? Object.keys(LEAGUES).map(Number) : [Number(lid)];
    const v = await buildVerdict(env, ids, 2026, Date.now(), 30, 0);
    res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify(v));
  }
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
}).listen(8791);

const OUT = process.argv[2] || "/tmp";
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const errors = [], checks = [];
for (const [lang, w, h, tag] of [["fr", 390, 844, "telephone"], ["en", 390, 844, "telephone-en"], ["fr", 1440, 900, "pc"], ["en", 1440, 900, "pc-en"]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: lang === "fr" ? "fr-FR" : "en-GB", timezoneId: "Europe/Paris" });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(/flagcdn|espncdn|football-data|thesports/, (r) => r.abort());
  await page.addInitScript((l) => localStorage.setItem("lang", l), lang);
  await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = ".tabbar{display:none!important}"; document.head.appendChild(s); }));
  // 1. Carte du match dans sa compétition
  await page.goto(`http://localhost:8791/#/ligue/${serre.leagueId}`); await page.waitForSelector("article.duel", { timeout: 20000 });
  await page.waitForTimeout(800);
  const card = page.locator("article.duel", { has: page.locator(`a[href*="${encodeURIComponent(serre.matchId)}"]`) }).first();
  await card.scrollIntoViewIfNeeded();
  await card.screenshot({ path: `${OUT}/1-carte-${tag}.png` });
  const ct = (await card.innerText()).replace(/\s+/g, " ");
  checks.push([`${tag} carte`, lang === "fr" ? / ou nul \d+%/.test(ct) && /Duel serré/.test(ct) : / or draw \d+%/.test(ct) && /Close duel/.test(ct), ct.slice(0, 160)]);
  // 2. Analyse du match : panneau Résultat
  await page.goto(`http://localhost:8791/#/duel/${serre.leagueId}/${encodeURIComponent(serre.matchId)}`); await page.waitForSelector(".match-hero");
  await page.click('.tabs button[data-pane="m"]').catch(() => {}); await page.waitForTimeout(800);
  const panel = page.locator(".panel", { has: page.locator(".badges") }).first();
  await panel.screenshot({ path: `${OUT}/2-analyse-${tag}.png` });
  const pt = (await panel.innerText()).replace(/\s+/g, " ");
  checks.push([`${tag} analyse`, lang === "fr" ? / ou nul \d+%/.test(pt) : / or draw \d+%/.test(pt), pt.slice(0, 160)]);
  // 3. Verdict
  await page.goto(`http://localhost:8791/#/verdict`); await page.waitForSelector(".res", { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(800);
  const res = page.locator(".res", { hasText: lang === "fr" ? " ou nul" : " or draw" }).first();
  if (await res.count()) {
    await res.scrollIntoViewIfNeeded();
    const b = await res.boundingBox();
    await page.screenshot({ path: `${OUT}/3-verdict-${tag}.png`, clip: { x: 0, y: Math.max(0, b.y - 140), width: w, height: Math.min(560, b.height + 300) } });
    checks.push([`${tag} verdict`, true, (await res.innerText()).replace(/\s+/g, " ").slice(0, 160)]);
  } else checks.push([`${tag} verdict`, false, "aucune ligne « ou nul »"]);
  const body = await page.locator("body").innerText();
  if (lang === "en") checks.push([`${tag} pas de français`, !/ ou nul|Moteur :|Vu juste|Raté/.test(body), ""]);
  await page.close();
}
for (const [n, ok, info] of checks) console.log(`${ok ? "OK   " : "ÉCHEC"} ${n}  → ${info}`);
console.log(errors.length ? "ERREURS " + errors.join(" | ") : "aucune erreur dans la page");
await browser.close(); server.close(); process.exit(errors.length || checks.some((c) => !c[1]) ? 1 : 0);
