// Charge du robot (simulateur) : remplissage complet, puis 3 jours de croisière.
// Mesure, pour chaque source « en cours » d'une compétition affichée, la plus longue attente entre deux mises à jour réussies.
// Usage : node test/lab/charge/charge-robot.mjs <places par passage> [sans-nouvelles]
import { NOW, SIM, installFetch, makeKV, calls } from "../../sim.mjs";
import { runRobot, _setMaxPerRun } from "../../../src/robot.js";
import { _setEspnBudget } from "../../../src/sources.js";
import { h2hStatsStatus } from "../../../src/h2hstats.js";
import { robotSources, LEAGUES } from "../../../src/config.js";
const per = +(process.argv[2] || 3);
if (process.argv[3] === "sans-nouvelles") { delete LEAGUES[79]; delete LEAGUES[141]; }
_setMaxPerRun(per);
const espnB = +(process.env.ESPN || 30); _setEspnBudget(espnB);
installFetch();
Date.now = () => SIM.now;
const env = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", ...makeKV() };
const srcs = robotSources(2026);
const idx = async () => JSON.parse((await env.PRONO_CACHE.get("robot:index")) || "{}");
let t = NOW, runs = 0;
for (; runs < 1500; runs++) {
  SIM.now = t; await runRobot(env, t); t += 600000;
  const I = await idx();
  if (srcs.every((s) => I[`${s.src}@${s.season}`]?.complete !== false && I[`${s.src}@${s.season}`]?.lastOk)) break;
}
const fillH = ((runs + 1) / 6).toFixed(1);
const main = srcs.filter((s) => s.main && s.kind === "live");
const last = {}, worst = {}, gaps = {};
const I0 = await idx(); for (const s of main) last[s.src] = I0[`${s.src}@${s.season}`]?.lastOk || t;
const hs0 = await h2hStatsStatus(env); let h2hJour = 0, lastUsed = 0;
const e0 = calls.espn, f0 = calls.fd, w0 = env.stats.writes;
let reportes = 0;
for (let i = 0; i < 432; i++) {
  SIM.now = t; await runRobot(env, t); t += 600000;
  const I = await idx();
  { const st = JSON.parse((await env.PRONO_CACHE.get("h2hs:all")) || "{}"); const u = st.used || 0; h2hJour += u >= lastUsed ? u - lastUsed : u; lastUsed = u; }
  reportes += (I._lastRun?.report || []).filter((r) => /reporté/.test(r)).length;
  for (const s of main) {
    const lo = I[`${s.src}@${s.season}`]?.lastOk || 0;
    if (lo > last[s.src]) { const g = lo - last[s.src]; worst[s.src] = Math.max(worst[s.src] || 0, g); (gaps[s.src] ||= []).push(g); last[s.src] = lo; }
  }
}
const h = (ms) => (ms / 3600000).toFixed(1);
const all = Object.values(gaps).flat();
const pire = Object.entries(worst).sort((a, b) => b[1] - a[1]);
console.log(JSON.stringify({ placesParPassage: per, sources: srcs.length, remplissageHeures: +fillH, croisiere3j: { pireAttenteH: +h(pire[0][1]), pireSource: pire[0][0], attenteMoyenneH: +h(all.reduce((a, b) => a + b, 0) / all.length), espnParJour: Math.round((calls.espn - e0) / 3), budgetEspnParPassage: espnB, faceAFaceAppelsParJour: Math.round(h2hJour / 3), faceAFaceChiffresAvantApres: [hs0.matchsAvecChiffres, (await h2hStatsStatus(env)).matchsAvecChiffres], faceAFaceEnAttenteFin: (await h2hStatsStatus(env)).enAttente, footballDataParJour: Math.round((calls.fd - f0) / 3), ecrituresKVParJour: Math.round((env.stats.writes - w0) / 3), reportsBudgetParJour: Math.round(reportes / 3) }, top5: pire.slice(0, 5).map(([k, v]) => `${k} ${h(v)} h`) }));
