const [RAW, SRC] = process.argv.slice(2);
process.argv = [process.argv[0], "x", RAW, SRC];
const { run, mean } = await import("./bt.mjs");
const T1 = { "esp.copa_del_rey": ["esp.1", 0.96, "esp.2"], "ita.coppa_italia": ["ita.1", 0.94, "ita.2"], "eng.fa": ["eng.1", 1.0, "eng.2", "eng.3", "eng.4"] };
const kn = (x) => x.kh || x.ka;
const calib = (rows) => { const r = rows.filter((x) => Math.max(x.pr[0], x.pr[2]) >= 0.7); const pred = mean(r, (x) => Math.max(x.pr[0], x.pr[2])); const real = r.filter((x) => (x.pr[0] >= x.pr[2] ? x.k === 0 : x.k === 2)).length / (r.length || 1); return `fav≥70% : ${r.length}m annoncé ${(pred * 100).toFixed(0)} réel ${(real * 100).toFixed(0)}`; };
const out = {};
for (const power of [1, 0.8, 0.65, 0.5]) {
  let allTest = [], line = [];
  for (const cup of Object.keys(T1)) {
    const [l1, c1, ...rest] = T1[cup];
    let best = null;
    for (const t2 of [0.5, 0.6, 0.7, 0.8]) for (const u of [0.2, 0.3, 0.4, 0.5, 0.6]) {
      const coefs = { [l1]: c1, unknown: u }; rest.forEach((l, i) => (coefs[l] = t2 ** (1 + i * 0.6)));
      const rows = run(cup, { coefs, avg: [1.4, 1.15], power }).filter(kn);
      const fit = mean(rows.filter((x) => x.S === 2024), (x) => x.brier);
      if (!best || fit < best.fit) best = { t2, u, fit, rows };
    }
    const t = best.rows.filter((x) => x.S >= 2025); allTest.push(...t);
    line.push(`${cup.split(".")[1].slice(0, 8)} t2=${best.t2} u=${best.u} B=${mean(t, (x) => x.brier).toFixed(4)}`);
  }
  console.log(`puissance ${power} | ${line.join(" | ")} | TOTAL ${allTest.length}m B=${mean(allTest, (x) => x.brier).toFixed(4)} | ${calib(allTest)}`);
}
