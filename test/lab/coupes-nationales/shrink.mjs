const [RAW, SRC] = process.argv.slice(2);
process.argv = [process.argv[0], "x", RAW, SRC];
const { run, mean } = await import("./bt.mjs");
const CFG = { "esp.copa_del_rey": { "esp.1": 0.96, "esp.2": 0.6, unknown: 0.35 }, "ita.coppa_italia": { "ita.1": 0.94, "ita.2": 0.6, unknown: 0.25 }, "eng.fa": { "eng.1": 1, "eng.2": 0.6, "eng.3": 0.442, "eng.4": 0.325, unknown: 0.25 } };
let all = []; for (const [cup, coefs] of Object.entries(CFG)) all.push(...run(cup, { coefs, avg: [1.4, 1.15] }).filter((x) => x.kh || x.ka));
const fit = all.filter((x) => x.S === 2024), test = all.filter((x) => x.S >= 2025);
const base = process.env.BASE ? JSON.parse(process.env.BASE) : [0, 1, 2].map((k) => fit.filter((x) => x.k === k).length / fit.length);
console.log("fréquences 2024 :", base.map((v) => (v * 100).toFixed(1)).join(" / "));
const br = (p, k) => p.reduce((s, v, i) => s + (v - (i === k ? 1 : 0)) ** 2, 0);
const sh = (x, s) => x.pr.map((v, i) => (1 - s) * v + s * base[i]);
for (const s of [0, 0.1, 0.15, 0.2, 0.25, 0.3]) {
  const cal = (rows) => { const r = rows.filter((x) => Math.max(...[0, 2].map((i) => sh(x, s)[i])) >= 0.7); const p = mean(r, (x) => Math.max(sh(x, s)[0], sh(x, s)[2])); const re = r.filter((x) => (x.pr[0] >= x.pr[2] ? x.k === 0 : x.k === 2)).length / (r.length || 1); return `${r.length}m ${(p * 100).toFixed(0)}→${(re * 100).toFixed(0)}`; };
  console.log(`s=${s}  réglage 2024 B=${mean(fit, (x) => br(sh(x, s), x.k)).toFixed(4)} | test 2025-27 B=${mean(test, (x) => br(sh(x, s), x.k)).toFixed(4)} | fav≥70% test ${cal(test)} | tout ${cal(all)}`);
}
