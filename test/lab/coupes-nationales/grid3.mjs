const [RAW, SRC] = process.argv.slice(2);
process.argv = [process.argv[0], "x", RAW, SRC];
const { run, mean } = await import("./bt.mjs");
const nv = (rows) => { const f = (S) => { const ref = rows.filter((y) => y.S === Math.max(2024, S - 1)); return [0, 1, 2].map((k) => ref.filter((y) => y.k === k).length / ref.length); }; return rows.map((x) => f(x.S).reduce((s, v, i) => s + (v - (i === x.k ? 1 : 0)) ** 2, 0)); };
const T1 = { "esp.copa_del_rey": ["esp.1", 0.96, "esp.2"], "ita.coppa_italia": ["ita.1", 0.94, "ita.2"], "eng.fa": ["eng.1", 1.0, "eng.2", "eng.3", "eng.4"] };
const V = { "actuel (prior 6)": {}, "championnat seul": { prior: 1e6 }, "champ. seul + moy. 1,40/1,15": { prior: 1e6, avg: [1.40, 1.15] }, "prior 6 + moy. 1,40/1,15": { avg: [1.40, 1.15] }, "prior 20 + moy.": { prior: 20, avg: [1.40, 1.15] } };
for (const cup of Object.keys(T1)) {
  const [l1, c1, ...rest] = T1[cup];
  console.log(`\n== ${cup}`);
  for (const [lab, o] of Object.entries(V)) {
    let best = null;
    for (const t2 of [0.6, 0.7, 0.8, 0.9]) for (const u of [0.25, 0.35, 0.45, 0.55, 0.65]) {
      const coefs = { [l1]: c1, unknown: u }; rest.forEach((l, i) => (coefs[l] = t2 ** (1 + i * 0.6)));
      const rows = run(cup, { coefs, ...o });
      const fit = mean(rows.filter((x) => x.S === 2024 && (x.kh || x.ka)), (x) => x.brier);
      if (!best || fit < best.fit) best = { t2, u, fit, rows };
    }
    const R = best.rows, N = nv(R);
    const sub = (f) => { const t = R.map((x, i) => i).filter((i) => R[i].S >= 2025 && f(R[i])); return `${t.length}m ${mean(t, (i) => R[i].brier).toFixed(4)} (naïf ${mean(t, (i) => N[i]).toFixed(4)})`; };
    console.log(`  ${lab.padEnd(30)} t2=${best.t2} u=${best.u} | ≥1 connue ${sub((x) => x.kh || x.ka)} | 2 connues ${sub((x) => x.kh && x.ka)}`);
  }
}
