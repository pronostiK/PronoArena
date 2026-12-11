import fs from "node:fs";
import { computeTeamRatings, computeElo, calculate_match_prediction } from "../../../src/model.js";
import { MODEL } from "../../../src/config.js";
const D = process.env.FD_DATA || new URL("./data/", import.meta.url).pathname;
const parse = (f) => { if (!fs.existsSync(f)) return []; const L = fs.readFileSync(f, "utf8").replace(/^﻿/, "").trim().split(/\r?\n/); const h = L[0].split(","); return L.slice(1).map((l) => { const c = l.split(","), o = {}; h.forEach((k, i) => (o[k] = c[i])); return o; }).filter((o) => (o.FTHG ?? o.HG) !== "" && (o.FTHG ?? o.HG) !== undefined); };
const seasonOf = (d) => (+d.slice(5, 7) >= 7 ? +d.slice(0, 4) : +d.slice(0, 4) - 1);
const br = (p, k) => p.reduce((s, v, i) => s + (v - (i === k ? 1 : 0)) ** 2, 0);
export function run(code, opts = {}) {
  const all = [];
  const cal = code.startsWith("new_");
  if (cal) for (const o of parse(`${D}${code}.csv`).filter((o) => o.HG !== "" && +o.Season >= 2023)) { const [dd, mm, yy] = o.Date.split("/"); all.push({ date: `${yy}-${mm}-${dd}`, season: +o.Season, home: o.Home, away: o.Away, hg: +o.HG, ag: +o.AG, H: +o.AvgCH, Dd: +o.AvgCD, A: +o.AvgCA }); }
  else for (const s of ["2324", "2425", "2526", "2627"]) for (const o of parse(`${D}${code}_${s}.csv`)) { const [dd, mm, yy] = o.Date.split("/"); const date = `${yy.length === 2 ? "20" + yy : yy}-${mm}-${dd}`; all.push({ date, home: o.HomeTeam, away: o.AwayTeam, hg: +o.FTHG, ag: +o.FTAG, H: +o.AvgH || +o.B365H, Dd: +o.AvgD || +o.B365D, A: +o.AvgA || +o.B365A }); }
  const sOf = (m) => (cal ? m.season : seasonOf(m.date));
  all.sort((a, b) => a.date.localeCompare(b.date));
  const fin = all.map((m, i) => ({ id: i, homeId: m.home, awayId: m.away, hg: m.hg, ag: m.ag, ts: Date.parse(m.date + "T12:00:00Z"), season: sOf(m), date: m.date }));
  const rows = [];
  for (const date of [...new Set(all.filter((m) => (cal ? m.season >= 2024 : m.date >= "2024-08-01")).map((m) => m.date))]) {
    const S = cal ? all.find((m) => m.date === date).season : seasonOf(date);
    const past = fin.filter((f) => f.date < date && f.season >= S - 1);
    if (past.length < 20) continue;
    let newcomers = null;
    if (opts.promus) { const prev = new Set(), cur = new Set(); for (const f of past) (f.season === S - 1 ? prev : cur); for (const f of fin) if (f.season === S - 1) { prev.add(f.homeId); prev.add(f.awayId); } for (const f of fin) if (f.season === S) { cur.add(f.homeId); cur.add(f.awayId); } const nc = new Set([...cur].filter((t) => !prev.has(t))); if (opts.top) { const top = new Set(); for (const o of parse(`${D}${opts.top}_${String(S - 1).slice(2)}${String(S).slice(2)}.csv`)) { top.add(o.HomeTeam); } for (const t of [...nc]) if (top.has(t)) nc.delete(t); } if (nc.size && (opts.top || nc.size <= MODEL.promotedMaxTeams)) newcomers = nc; }
    const model = { ...computeTeamRatings(past, { newcomers }), elo: computeElo(past) };
    for (const m of all.filter((x) => x.date === date && x.H > 1 && x.Dd > 1 && x.A > 1)) {
      const p = calculate_match_prediction({ teamDomId: m.home, teamExtId: m.away, date }, { model, leagueId: code, season: S, eloMix: true }).poisson;
      const t = p.proba1 + p.probaN + p.proba2, P = [p.proba1 / t, p.probaN / t, p.proba2 / t];
      const tb = 1 / m.H + 1 / m.Dd + 1 / m.A, B = [1 / m.H / tb, 1 / m.Dd / tb, 1 / m.A / tb];
      const k = m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2;
      rows.push({ S, date, k, P, B, m });
    }
  }
  return rows;
}
export const summary = (rows, f = () => true) => { const r = rows.filter(f); const n = r.length; const a = (g) => r.reduce((s, x) => s + g(x), 0) / n; return { n, model: a((x) => br(x.P, x.k)), book: a((x) => br(x.B, x.k)), justeM: a((x) => (x.P.indexOf(Math.max(...x.P)) === x.k ? 1 : 0)), justeB: a((x) => (x.B.indexOf(Math.max(...x.B)) === x.k ? 1 : 0)) }; };
if (process.argv[1].endsWith("bt.mjs")) {
  for (const code of process.argv.slice(2)) { const rows = run(code); for (const S of [2024, 2025, 2026]) { const s = summary(rows, (x) => x.S === S); console.log(code, S, s.n, "Brier moteur", s.model.toFixed(4), "bookmakers", s.book.toFixed(4), "écart", (s.model - s.book).toFixed(4), "| justes", Math.round(s.justeM * 100) + "% /", Math.round(s.justeB * 100) + "%"); } }
}
