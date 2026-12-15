// Aperçu des coupes nationales (Coupe du Roi 143, Coupe d'Italie 137, FA Cup 45) : page de la coupe et fiche d'un match,
// téléphone / PC, français / anglais, monde simulé. node test/coupes-preview.mjs <dossier de sortie>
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
}).listen(8793);

const OUT = process.argv[2] || "/tmp";
const browser = await chromium.launch();
const errors = [], checks = [];
const LG = await api("/leagues");
const CUPS = [[143, "coupe-du-roi", /Coupe du Roi/i, /Copa del Rey/i, /Espagne/i, /Spain/i, 80], [137, "coupe-italie", /Coupe d'Italie/i, /Coppa Italia/i, /Italie/i, /Italy/i, 2192], [45, "fa-cup", /FA Cup/i, /FA Cup/i, /Angleterre/i, /England/i, 40], [48, "league-cup", /League Cup/i, /League Cup/i, /Angleterre/i, /England/i, 41]];
for (const [id] of CUPS) { const c = LG.competitions.find((x) => x.id === id); checks.push([`/leagues ${id}`, c?.matchsAVenir > 0 && c.coupe, JSON.stringify(c)]); }
for (const [lang, w, h, tag] of [["fr", 390, 844, "telephone"], ["fr", 1440, 900, "pc"], ["en", 390, 844, "telephone-en"], ["en", 1440, 900, "pc-en"]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: lang === "fr" ? "fr-FR" : "en-GB", timezoneId: "Europe/Paris" });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(/flagcdn|football-data|thesports|teamlogos/, (r) => r.abort()); // logos des clubs fictifs : bloqués
  await page.addInitScript((l) => localStorage.setItem("lang", l), lang);
  for (const [id, nom, frName, enName, frPays, enPays, logoN] of CUPS) {
    await page.goto(`http://localhost:8793/#/ligue/${id}`); await page.waitForSelector("article.duel", { timeout: 20000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/${nom}-${tag}.png` });
    const t = (await page.locator("body").innerText()).replace(/\s+/g, " ");
    checks.push([`${tag} ${nom} : nom et pays`, (lang === "fr" ? frName : enName).test(t) && (lang === "fr" ? frPays : enPays).test(t), t.slice(0, 140)]);
    if (lang === "en") checks.push([`${tag} ${nom} : pas de nom français`, !/Coupe du Roi|Coupe d'Italie/i.test(t), ""]);
    const logoOk = await page.evaluate((n) => { const i = [...document.images].find((x) => x.src.endsWith(`/${n}.png`)); return !!i && i.complete && i.naturalWidth > 0; }, logoN);
    checks.push([`${tag} ${nom} : logo de la coupe affiché`, logoOk, ""]);
    const pct = await page.locator("article.duel").first().innerText();
    checks.push([`${tag} ${nom} : probabilités sur le premier duel`, /\d+\s*%/.test(pct), pct.replace(/\s+/g, " ").slice(0, 120)]);
  }
  { // fiche d'un match contre un petit club : mention « division inférieure » au lieu de « 0 match »
    const q = (await api("/league-predictions?leagueId=143")).predictions.find((x) => x.donnees?.nonSuivi);
    await page.goto(`http://localhost:8793/#/duel/143/${encodeURIComponent(q.matchId)}`); await page.waitForSelector(".match-hero", { timeout: 20000 }); await page.waitForTimeout(1500);
    let t = "";
    for (const tab of await page.locator(".tabs button, [role=tab]").all()) { await tab.click(); await page.waitForTimeout(400); t += " " + (await page.locator("body").innerText()); }
    t = t.replace(/\s+/g, " ");
    await page.locator(".tabs button, [role=tab]").nth(1).click().catch(() => {});
    await page.screenshot({ path: `${OUT}/petit-club-${tag}.png`, fullPage: true });
    checks.push([`${tag} petit club : mention claire, pas « 0 match »`, (lang === "fr" ? /: club de division inférieure, non suivi par le site/ : /: lower-division club, not covered by the site/).test(t) && !/\b0 (et|and) \d+ (matchs analysés|matches analysed)|\d+ (et|and) 0 (matchs analysés|matches analysed)/.test(t), t.match(/.{60}(division|Lower-division).{60}/i)?.[0] || ""]);
  }
  const p = (await api("/league-predictions?leagueId=45")).predictions[0];
  await page.goto(`http://localhost:8793/#/duel/45/${encodeURIComponent(p.matchId)}`); await page.waitForSelector(".match-hero", { timeout: 20000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/fa-cup-fiche-match-${tag}.png` });
  checks.push([`${tag} fiche d'un match de FA Cup`, (await page.locator(".match-hero").count()) === 1, ""]);
  await page.close();
}
for (const [n, ok, info] of checks) console.log(`${ok ? "OK   " : "ÉCHEC"} ${n}  → ${String(info).slice(0, 200)}`);
console.log(errors.length ? "ERREURS " + errors.join(" | ") : "aucune erreur dans la page");
await browser.close(); server.close(); process.exit(errors.length || checks.some((c) => !c[1]) ? 1 : 0);
