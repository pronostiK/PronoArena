import fs from "node:fs";
export const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/ø/g, "o").replace(/ł/g, "l").replace(/[^a-z0-9 ]/g, " ").replace(/\b(fc|cf|sc|ac|as|afc|fk|sk|rc|ssc|us|ud|cd|sv|bv|vfb|vfl|tsg|rb|ca|sl|sporting clube de|club|de|the|1907|1909|1913|1893|calcio|balompie|bk|if|ik|sk)\b/g, " ").replace(/\s+/g, " ").trim();
const parseCsv = (txt) => { const L = txt.replace(/^﻿/, "").split(/\r?\n/).filter(Boolean); const h = L[0].split(","); return L.slice(1).map((l) => { const c = l.split(","); const o = {}; h.forEach((k, i) => (o[k] = c[i])); return o; }); };
const dmy = (s) => { const [d, m, y] = s.split("/"); return Date.parse(`${y.length === 2 ? "20" + y : y}-${m}-${d}T12:00:00Z`); };
const LG = { E0: "eng", SP1: "esp", I1: "ita", D1: "ger", F1: "fra", P1: "por", N1: "ned", B1: "bel", T1: "tur", SC0: "sco", G1: "gre" };
const SEAS = { 2324: 2023, 2425: 2024, 2526: 2025, 2627: 2026 };
export function domesticMatches() {
  const out = []; // {lg, season, home, away, hg, ag, ts}
  for (const [c, lg] of Object.entries(LG)) for (const [s, season] of Object.entries(SEAS)) {
    const f = `data/${c}_${s}.csv`; if (!fs.existsSync(f)) continue;
    for (const r of parseCsv(fs.readFileSync(f, "utf8"))) { if (!r.Date || r.FTHG === "" || r.FTHG === undefined || isNaN(+r.FTHG)) continue; out.push({ lg, season, home: r.HomeTeam, away: r.AwayTeam, hg: +r.FTHG, ag: +r.FTAG, ts: dmy(r.Date) }); }
  }
  // EURO=1 (seed Europa / Conference League, 11/12/2026) : Danemark, Suisse, Pologne, Roumanie, Suède en plus
  const extra = process.env.EURO ? [["DNK", "dnk"], ["SWZ", "swz"], ["POL", "pol"], ["ROU", "rou"], ["SWE", "swe"]] : [];
  for (const [c, lg] of [["AUT", "aut"], ["NOR", "nor"], ...extra]) {
    if (!fs.existsSync(`data/new_${c}.csv`)) continue;
    for (const r of parseCsv(fs.readFileSync(`data/new_${c}.csv`, "utf8"))) {
      const y = parseInt(String(r.Season)); if (!(y >= 2023) || r.HG === "" || isNaN(+r.HG)) continue;
      // saison européenne (aut) : "2024/2025" ; norvégienne (nor) : année civile
      out.push({ lg, season: !["nor", "swe"].includes(lg) ? +String(r.Season).slice(0, 4) : y, home: r.Home, away: r.Away, hg: +r.HG, ag: +r.AG, ts: dmy(r.Date) });
    }
  }
  return out;
}
// Matchs européens : C1 seule, ou (EURO=1) C1 + Europa League + Conference League, chacun marqué de sa compétition
const readCup = (f, comp) => (fs.existsSync(f) ? Object.values(JSON.parse(fs.readFileSync(f))).flat().map((m) => ({ ...m, comp })) : []);
export const clMatches = () => [...readCup("data/cl.json", "cl"), ...(process.env.EURO ? [...readCup("data/el.json", "el"), ...readCup("data/uecl.json", "uecl")] : [])].filter((m) => m.done && Number.isFinite(m.hg) && Number.isFinite(m.ag));
