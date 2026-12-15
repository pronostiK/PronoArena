const [RAW, SRC] = process.argv.slice(2);
process.argv = [process.argv[0], "x", RAW, SRC];
const { run, mean } = await import("./bt.mjs");
const nv = (rows) => { const f = (S) => { const ref = rows.filter((y) => y.S === Math.max(2024, S - 1)); return [0, 1, 2].map((k) => ref.filter((y) => y.k === k).length / ref.length); }; return rows.map((x) => f(x.S).reduce((s, v, i) => s + (v - (i === x.k ? 1 : 0)) ** 2, 0)); };
const T1 = { "esp.copa_del_rey": ["esp.1", 0.96, "esp.2"], "ita.coppa_italia": ["ita.1", 0.94, "ita.2"], "eng.fa": ["eng.1", 1.0, "eng.2", "eng.3", "eng.4"] };
for (const cup of Object.keys(T1)) {
  const [l1, c1, ...rest] = T1[cup];
  let best = null;
  for (const prevSeason of [false, true]) for (const t2 of [0.6, 0.7, 0.8, 0.9]) for (const u of [0.25, 0.35, 0.45, 0.55, 0.65]) {
    const coefs = { [l1]: c1, unknown: u }; rest.forEach((l, i) => (coefs[l] = t2 ** (1 + i * 0.6)));
    const rows = run(cup, { coefs, prevSeason });
    const fit = mean(rows.filter((x) => x.S === 2024), (x) => x.brier);
    if (!best || fit < best.fit) best = { t2, u, prevSeason, fit, rows };
  }
  const R = best.rows, N = nv(R);
  const show = (lab, f) => { const idx = R.map((x, i) => i).filter((i) => f(R[i])); const t = idx.filter((i) => R[i].S >= 2025); console.log(`  ${lab.padEnd(34)} test 25-27 : ${String(t.length).padStart(3)}m moteur ${mean(t, (i) => R[i].brier).toFixed(4)} | naïf ${mean(t, (i) => N[i]).toFixed(4)}`); };
  console.log(`\n== ${cup}  réglage (sur 2024) : 2e div=${best.t2} inconnu=${best.u} saison précédente=${best.prevSeason}`);
  show("tous les matchs", () => true);
  show("les 2 équipes connues", (x) => x.kh && x.ka);
  show("au moins 1 connue", (x) => x.kh || x.ka);
  show("aucune connue", (x) => !x.kh && !x.ka);
}
