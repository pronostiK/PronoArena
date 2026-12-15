// Test sur matchs passés des coupes nationales (Coupe du Roi, Coupe d'Italie, FA Cup) avec le vrai moteur du site.
// Usage : node bt.mjs <dossier raw> <dossier src du site> [cup]
import fs from "node:fs";
const [RAW, SRC] = process.argv.slice(2);
const { computeTeamRatings, calculate_match_prediction } = await import(`${SRC}/model.js`);
const { MODEL } = await import(`${SRC}/config.js`);
const read = (l) => fs.existsSync(`${RAW}/${l}.jsonl`) ? fs.readFileSync(`${RAW}/${l}.jsonl`, "utf8").trim().split("\n").map((x) => JSON.parse(x)) : [];
const seasonOf = (ts) => { const d = new Date(ts); return d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; };
const uniq = (arr) => [...new Map(arr.map((m) => [m.id, m])).values()].sort((a, b) => a.ts - b.ts);
// Résultat à 90 minutes : après prolongation (AET) ou tirs au but, le match était nul à la 90e
const r90 = (m) => (/AET|PEN|SHOOTOUT|EXTRA/i.test(m.st || "") || m.hs != null ? 1 : m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2);
const CUPS = { "esp.copa_del_rey": ["esp.1", "esp.2"], "ita.coppa_italia": ["ita.1", "ita.2"], "eng.fa": ["eng.1", "eng.2", "eng.3", "eng.4"], "eng.league_cup": ["eng.1", "eng.2", "eng.3", "eng.4"] };
export const DATA = {};
for (const [c, lgs] of Object.entries(CUPS)) { DATA[c] = uniq(read(c)); for (const l of lgs) DATA[l] ??= uniq(read(l)).filter((m) => m.done && Number.isFinite(m.hg)); }
const toM = (m, i) => ({ id: i, homeId: String(m.h[0]), awayId: String(m.a[0]), hg: m.hg, ag: m.ag, ts: m.ts });
// coefs : { "esp.1": x, "esp.2": y, ..., unknown: z }, prior : cupDomesticPrior
export function run(cup, { coefs, prior = MODEL.cupDomesticPrior, power = 1, prevSeason = false, avg = null } = {}) {
  const lgs = CUPS[cup], rows = [];
  const cupM = DATA[cup].filter((m) => m.done && Number.isFinite(m.hg));
  const save = MODEL.cupDomesticPrior; MODEL.cupDomesticPrior = prior;
  const cache = new Map();
  for (const m of cupM) {
    const S = seasonOf(m.ts), day = Math.floor(m.ts / 864e5);
    // modèle « coupe seule » : matchs de la coupe de la saison déjà joués (score à 90 min inconnu après prolongation : on garde le score final comme le robot)
    const cur = cupM.filter((x) => seasonOf(x.ts) === S && x.ts < m.ts - 3600e3).map(toM);
    const model = { ...computeTeamRatings(cur), elo: {} }; if (avg) { model.avgHome = avg[0]; model.avgAway = avg[1]; }
    const ck = `${S}:${day}`;
    if (!cache.has(ck)) {
      const domestic = new Map(); domestic.unknownCoef = coefs.unknown ** power;
      for (const l of (coefs.none ? [] : lgs)) {
        const f = DATA[l].filter((d) => d.ts < m.ts - 3600e3 && (seasonOf(d.ts) === S || (prevSeason && seasonOf(d.ts) === S - 1))).map(toM);
        if (f.length < 20) continue;
        const rt = computeTeamRatings(f);
        for (const [id, rating] of Object.entries(rt.ratings)) if (!domestic.has(id)) domestic.set(id, { rating, coef: coefs[l] ** power, played: rating.played, league: l });
      }
      cache.set(ck, domestic);
    }
    const domestic = cache.get(ck);
    const p = calculate_match_prediction({ matchId: m.id, teamDomId: String(m.h[0]), teamExtId: String(m.a[0]), date: new Date(m.ts).toISOString() }, { model, leagueId: 0, season: S, domestic });
    const pr = [p.poisson.proba1, p.poisson.probaN, p.poisson.proba2], k = r90(m);
    rows.push({ lam: [p.lambdas?.lambdaDom, p.lambdas?.lambdaExt], g: [m.hg, m.ag], o25: p.poisson.over25 ?? p.poisson.plus25 ?? null, cup, S, ts: m.ts, h: m.h[1], a: m.a[1], kh: domestic.has(String(m.h[0])), ka: domestic.has(String(m.a[0])), pr, k, brier: pr.reduce((s, v, i) => s + (v - (i === k ? 1 : 0)) ** 2, 0), ll: -Math.log(Math.max(1e-6, pr[k])) });
  }
  MODEL.cupDomesticPrior = save;
  return rows;
}
export const mean = (a, f) => a.reduce((s, x) => s + f(x), 0) / (a.length || 1);
