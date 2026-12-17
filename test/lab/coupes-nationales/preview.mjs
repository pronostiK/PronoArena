// Calcule avec le vrai moteur du site les matchs de coupe à venir (vraies données ESPN téléchargées)
import fs from "node:fs";
const [RAW, SRCDIR] = process.argv.slice(2);
const { buildLeague } = await import(`${SRCDIR}/build.js`);
const { srcKey } = await import(`${SRCDIR}/sources.js`);
const NOW = process.env.NOW ? Date.parse(process.env.NOW) : Date.UTC(2026, 11, 15, 12), S = 2026;
const store = {};
const env = { PRONO_CACHE: { get: async (k) => (k in store ? store[k] : null), put: async (k, v) => { store[k] = v; } } };
const load = (l) => { const rows = [...new Map(fs.readFileSync(`${RAW}/${l}.jsonl`, "utf8").trim().split("\n").map((x) => JSON.parse(x)).map((m) => [m.id, m])).values()].filter((m) => m.ts >= Date.UTC(S, 6, 1));
  const teams = {}, finished = [], upcoming = [];
  for (const m of rows) { teams[m.h[0]] = [m.h[1], null]; teams[m.a[0]] = [m.a[1], null];
    if (m.done && m.ts < NOW) finished.push([m.id, m.h[0], m.a[0], m.hg, m.ag, m.ts, ...(m.st === "STATUS_FINAL_AET" ? ["aet"] : [])]);
    else if (!m.done) upcoming.push([m.id, m.h[0], m.a[0], m.ts, "STATUS_SCHEDULED"]); }
  store[srcKey(`espn:${l}`, S)] = JSON.stringify({ teams, finished, upcoming, complete: true, updatedAt: NOW }); };
for (const l of (process.env.LOAD ? process.env.LOAD.split(",") : ["esp.copa_del_rey", "ita.coppa_italia", "eng.fa", "esp.1", "esp.2", "ita.1", "ita.2", "eng.1", "eng.2", "eng.3", "eng.4"])) load(l);
for (const [id, nom] of (process.env.CUP ? [[Number(process.env.CUP), "Coupe"]] : [[143, "Coupe du Roi"], [137, "Coupe d'Italie"], [45, "FA Cup"]])) {
  const r = await buildLeague(env, id, S, NOW, {});
  console.log(`\n${nom} : ${r?.predictions?.length ?? 0} match(s) publié(s)`);
  for (const p of r?.predictions || []) console.log(`  ${p.date.slice(0, 16)}  ${p.teams.domicile.name} – ${p.teams.exterieur.name}   1 ${(p.poisson.proba1 * 100).toFixed(0)} % · N ${(p.poisson.probaN * 100).toFixed(0)} % · 2 ${(p.poisson.proba2 * 100).toFixed(0)} %   (${p.sourceCalc || ""})`);
}
