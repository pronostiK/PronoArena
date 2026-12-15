const [RAW, SRC] = process.argv.slice(2);
process.argv = [process.argv[0], "x", RAW, SRC];
const { run } = await import("./bt.mjs");
const CFG = { "esp.copa_del_rey": { "esp.1": 0.96, "esp.2": 0.6, unknown: 0.35 }, "ita.coppa_italia": { "ita.1": 0.94, "ita.2": 0.6, unknown: 0.25 }, "eng.fa": { "eng.1": 1, "eng.2": 0.6, "eng.3": 0.442, "eng.4": 0.325, unknown: 0.25 } };
let all = [];
for (const [cup, coefs] of Object.entries(CFG)) all.push(...run(cup, { coefs, avg: [1.4, 1.15] }).filter((x) => (x.kh || x.ka)));
const test = all.filter((x) => x.S >= 2025);
for (const [lab, rows] of [["toutes saisons", all], ["2025-27 (test)", test]]) {
  console.log(`\n${lab} — probabilité du favori annoncée vs victoire réelle du favori`);
  for (const [a, b] of [[0.4, 0.55], [0.55, 0.7], [0.7, 0.8], [0.8, 0.87], [0.87, 0.92], [0.92, 1.01]]) {
    const r = rows.filter((x) => Math.max(x.pr[0], x.pr[2]) >= a && Math.max(x.pr[0], x.pr[2]) < b);
    if (!r.length) continue;
    const pred = r.reduce((s, x) => s + Math.max(x.pr[0], x.pr[2]), 0) / r.length;
    const real = r.filter((x) => (x.pr[0] >= x.pr[2] ? x.k === 0 : x.k === 2)).length / r.length;
    console.log(`  ${(a * 100).toFixed(0)}-${(b * 100).toFixed(0)} % : ${String(r.length).padStart(3)} matchs  annoncé ${(pred * 100).toFixed(1)} %  réel ${(real * 100).toFixed(1)} %`);
  }
}
