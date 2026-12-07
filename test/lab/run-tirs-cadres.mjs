// ============================================================
// TEST HORS LIGNE — piste « tirs cadrés » par-dessus M7C (7/12/2026). Demandé par Kay.
// Rien n'est publié ; le moteur en ligne reste figé (validation prospective M0/M7C en cours).
// Règles (mêmes que les pistes du 24/11) : historique seulement, AUCUN match du suivi (matchs à partir du 20/11/2026
// exclus des prédictions ET des données d'entraînement) ; variantes fixées AVANT le calcul ; nombre d'essais annoncé.
// REF = M7C hors ligne : promus + Elo 25 % + corners 30 % (corners complets du fichier, hors Portugal), fonctions de production.
// Tirs cadrés (HST/AST) : fichiers football-data.co.uk, reliés aux matchs de l'historique par championnat + date (± 1 jour)
// + noms d'équipes identiques (même source) + score identique. Couverture affichée par championnat et saison.
// Conversion : tirs cadrés × (buts / tirs cadrés du championnat sur les matchs passés), comme les corners.
// Variantes (5), part dans l'entrée des forces (buts / corners / tirs cadrés) :
//   T10 : 60 / 30 / 10    T20 : 50 / 30 / 20    T30 : 40 / 30 / 30    T40 : 30 / 30 / 40
//   REMPL : 70 / 0 / 30 (tirs cadrés à la place des corners, contrôle)
//   Portugal (pas de corners dans M7C) : buts / tirs = 90/10, 80/20, 70/30, 60/40 ; REMPL = 70/30.
// 5 variantes × 9 championnats = 45 comparaisons par championnat (risque de « bons » résultats par hasard).
// Usage : node test/lab/run-tirs-cadres.mjs <history.json> <dossier CSV football-data> [sortie.json]
// ============================================================
import fs from "node:fs";
import path from "node:path";
import { computeTeamRatings, computeElo, calculate_match_prediction } from "../../src/model.js";
import { LEAGUES, MODEL } from "../../src/config.js";
import { CORNERS_LEAGUES, CORNERS_SHARE, blendCorners } from "../../src/corners.js";
const [H, DIR, OUT] = process.argv.slice(2);
const CUTOFF = "2026-11-20";
const hist = JSON.parse(fs.readFileSync(H, "utf8")).filter((m) => (m.division || "L1") === "L1" && m.date < CUTOFF);
const LGS = ["FL1", "PL", "PD", "SA", "BL1", "PPL", "DED", "ELC", "FL2"];
const CODE = { FL1: "F1", PL: "E0", PD: "SP1", SA: "I1", BL1: "D1", PPL: "P1", DED: "N1", ELC: "E1", FL2: "F2" };
const FD = Object.fromEntries(Object.entries(LEAGUES).map(([id, l]) => [id, l.src.replace(/^fd:/, "")]));
const PROMUS = new Set(Object.values(LEAGUES).filter((l) => l.promus).map((l) => l.src.replace("fd:", "")));
const CORNERS = new Set(Object.keys(CORNERS_LEAGUES).map((id) => (id === "62" ? "FL2" : FD[id])));
const seasonOf = (d) => (+d.slice(5, 7) >= 7 ? +d.slice(0, 4) : +d.slice(0, 4) - 1);
const res = (m) => (m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2);
const brier = (p, k) => p.reduce((s, v, i) => s + (v - (i === k ? 1 : 0)) ** 2, 0);
const logl = (p, k) => -Math.log(Math.max(1e-15, p[k]));
const VARS = ["REF", "T10", "T20", "T30", "T40", "REMPL"];
const SHARE = { T10: 0.1, T20: 0.2, T30: 0.3, T40: 0.4 };

// ---------- Lecture des CSV et liaison ----------
const iso = (s) => { const p = String(s || "").trim().split("/"); if (p.length !== 3) return null; let [d, m, y] = p.map(Number); if (y < 100) y += 2000; return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; };
const shift = (d, k) => new Date(Date.parse(d + "T12:00:00Z") + k * 864e5).toISOString().slice(0, 10);
const sot = {}; // `${lg}|${date}|${home}|${away}` → [hst, ast, hg, ag]
for (const lg of LGS) for (const f of fs.readdirSync(DIR).filter((x) => x.startsWith(CODE[lg] + "_"))) {
  const lines = fs.readFileSync(path.join(DIR, f), "latin1").replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) { console.log(`  ${f} : fichier vide`); continue; }
  const head = lines.shift().split(","), ix = (k) => head.indexOf(k);
  const [iD, iH, iA, iHG, iAG, iS, iT] = ["Date", "HomeTeam", "AwayTeam", "FTHG", "FTAG", "HST", "AST"].map(ix);
  if ([iD, iH, iA, iHG, iAG, iS, iT].some((i) => i < 0)) { console.log(`  ${f} : colonnes manquantes`); continue; }
  for (const l of lines) {
    const c = l.split(","), d = iso(c[iD]); if (!d || c[iS] === "" || c[iT] === "" || c[iS] == null) continue;
    sot[`${lg}|${d}|${c[iH].trim()}|${c[iA].trim()}`] = [+c[iS], +c[iT], +c[iHG], +c[iAG]];
  }
}
const cov = {}; let badScore = 0;
for (const m of hist) {
  let x = null; for (const k of [0, -1, 1]) { x = sot[`${m.lg}|${shift(m.date, k)}|${m.home}|${m.away}`]; if (x) break; }
  if (x && (x[2] !== m.hg || x[3] !== m.ag)) { badScore++; x = null; }
  if (x && Number.isFinite(x[0]) && Number.isFinite(x[1])) { m.hst = x[0]; m.ast = x[1]; }
  const key = `${m.lg} ${seasonOf(m.date)}`; const c = (cov[key] ||= [0, 0]); c[1]++; if (m.hst != null) c[0]++;
}

// ---------- Calcul ----------
const ratioOf = (list, a, b) => { let g = 0, x = 0; for (const f of list) if (f[a] != null && f[b] != null) { g += f.hg0 + f.ag0; x += f[a] + f[b]; } return x ? g / x : 0; };
function mix(list, lg, wc, ws) {
  const rc = ratioOf(list, "hc", "ac"), rs = ratioOf(list, "hst", "ast");
  return list.map((f) => {
    const hasC = wc > 0 && f.hc != null && f.ac != null && rc, hasS = ws > 0 && f.hst != null && f.ast != null && rs;
    if (!hasC && !hasS) return f;
    const c = hasC ? wc : 0, s = hasS ? ws : 0, g = 1 - c - s;
    return { ...f, hg: g * f.hg0 + (c ? c * f.hc * rc : 0) + (s ? s * f.hst * rs : 0), ag: g * f.ag0 + (c ? c * f.ac * rc : 0) + (s ? s * f.ast * rs : 0) };
  });
}
const rows = [];
let journees = 0, ecartRef = 0;
for (const lg of LGS) {
  const L = hist.filter((m) => m.lg === lg).sort((a, b) => a.date.localeCompare(b.date));
  const fin = L.map((m, i) => ({ id: `${lg}-${i}`, homeId: m.home, awayId: m.away, hg: m.hg, ag: m.ag, hg0: m.hg, ag0: m.ag, ts: Date.parse(m.date + "T12:00:00Z"), season: seasonOf(m.date), date: m.date, hc: m.hc, ac: m.ac, hst: m.hst, ast: m.ast }));
  const wc = CORNERS.has(lg) ? CORNERS_SHARE : 0;
  for (const date of [...new Set(L.filter((m) => m.date >= "2024-08-01").map((m) => m.date))]) {
    const S = seasonOf(date);
    const past = fin.filter((f) => f.date < date && f.season >= S - 1);
    if (past.length < 20) continue;
    journees++;
    const prevT = new Set(); for (const f of past) if (f.season === S - 1) { prevT.add(f.homeId); prevT.add(f.awayId); }
    const curT = new Set(); for (const f of fin) if (f.season === S) { curT.add(f.homeId); curT.add(f.awayId); }
    const nc = new Set([...curT].filter((t) => !prevT.has(t)));
    const newcomers = PROMUS.has(lg) && prevT.size && nc.size && nc.size <= MODEL.promotedMaxTeams ? nc : null;
    const elo = computeElo(past);
    const mk = (c, s) => ({ ...computeTeamRatings(mix(past, lg, c, s), { newcomers }), elo });
    const M = { REF: mk(wc, 0), REMPL: mk(0, 0.3) };
    for (const [v, s] of Object.entries(SHARE)) M[v] = mk(wc, s);
    if (wc) { // contrôle : REF = mélange des corners de production
      const P = blendCorners(past, [{ m: Object.fromEntries(past.filter((f) => f.hc != null && f.ac != null).map((f) => [f.id, [f.hc, f.ac]])) }]).finished;
      const off = computeTeamRatings(P, { newcomers });
      for (const [t, r] of Object.entries(off.ratings)) ecartRef = Math.max(ecartRef, Math.abs(r.attHome - M.REF.ratings[t].attHome), Math.abs(r.defAway - M.REF.ratings[t].defAway));
    }
    for (const m of L.filter((x) => x.date === date && [x.avgH, x.avgD, x.avgA].every((o) => o > 1))) {
      const row = { lg, date, S, k: res(m), p: {} };
      for (const v of VARS) { const p = calculate_match_prediction({ teamDomId: m.home, teamExtId: m.away, date }, { model: M[v], leagueId: lg, season: S, eloMix: true }).poisson; const t = p.proba1 + p.probaN + p.proba2; row.p[v] = [p.proba1 / t, p.probaN / t, p.proba2 / t]; }
      rows.push(row);
    }
  }
}
function paired(l, c, fn) {
  const byD = new Map(); for (const r of l) { const x = byD.get(r.lg + r.date) || [0, 0]; x[0] += fn(r.p[c], r.k) - fn(r.p.REF, r.k); x[1]++; byD.set(r.lg + r.date, x); }
  const G = [...byD.values()]; if (!G.length) return [0, 0, 0];
  const mean = G.reduce((s, g) => s + g[0], 0) / G.reduce((s, g) => s + g[1], 0);
  let seed = 20261207; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); const sims = [];
  for (let t = 0; t < 3000; t++) { let s = 0, n = 0; for (let i = 0; i < G.length; i++) { const g = G[(rnd() * G.length) | 0]; s += g[0]; n += g[1]; } sims.push(s / n); }
  sims.sort((a, b) => a - b); return [mean, sims[75], sims[2924]];
}
const f = (x) => (x >= 0 ? "+" : "") + x.toFixed(4), ci = (a) => `${f(a[0])} [${f(a[1])} ; ${f(a[2])}]`;
const avg = (l, c, fn) => l.reduce((s, r) => s + fn(r.p[c], r.k), 0) / l.length;
console.log("Couverture des tirs cadrés (matchs reliés / matchs de l'historique) :");
for (const lg of LGS) console.log(`  ${lg.padEnd(4)} ` + [2023, 2024, 2025, 2026].map((S) => { const c = cov[`${lg} ${S}`]; return `${S}: ${c ? `${c[0]}/${c[1]} (${Math.round((100 * c[0]) / c[1])} %)` : "—"}`; }).join("  "));
console.log(`  lignes écartées car score différent : ${badScore}`);
console.log(`\n${rows.length} matchs avec cotes (avant le ${CUTOFF}), ${journees} journées ; écart max REF / corners de production = ${ecartRef.toExponential(1)}`);
const out = { total: {}, saisons: {}, ligues: {} };
const show = (t, l) => { console.log(`\n${t} (n=${l.length})  REF Brier ${avg(l, "REF", brier).toFixed(4)}  LL ${avg(l, "REF", logl).toFixed(4)}`); const o = {}; for (const v of VARS.slice(1)) { const b = paired(l, v, brier), g = paired(l, v, logl); o[v] = { brier: b, logloss: g }; console.log(`  ${v.padEnd(6)} Brier ${ci(b)}   LL ${ci(g)}`); } return o; };
out.total = show("TOTAL", rows);
for (const S of [2024, 2025, 2026]) out.saisons[S] = show(`Saison ${S}-${String(S + 1).slice(2)}`, rows.filter((r) => r.S === S));
console.log("\nPar championnat (Brier, écart à REF ; total puis 2024 / 2025 / 2026) :");
for (const lg of LGS) {
  const l = rows.filter((r) => r.lg === lg); console.log(`  ${lg.padEnd(4)} n=${l.length}`); out.ligues[lg] = {};
  for (const v of VARS.slice(1)) { const t = paired(l, v, brier)[0], s = [2024, 2025, 2026].map((S) => paired(l.filter((r) => r.S === S), v, brier)[0]); out.ligues[lg][v] = [t, ...s]; console.log(`     ${v.padEnd(6)} ${f(t)}   (${s.map(f).join(" / ")})`); }
}
if (OUT) fs.writeFileSync(OUT, JSON.stringify({ couverture: cov, ...out }, null, 1));
