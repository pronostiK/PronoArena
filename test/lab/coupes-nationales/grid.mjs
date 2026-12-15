const [RAW, SRC] = process.argv.slice(2);
process.argv = [process.argv[0], "x", RAW, SRC];
const { run, mean } = await import("./bt.mjs");
const fmt = (rows) => [2024, 2025, 2026].map((s) => { const r = rows.filter((x) => x.S === s); return `${s}: ${r.length}m B=${mean(r, (x) => x.brier).toFixed(4)}`; }).join(" | ");
// référence naïve : fréquences 1/N/2 observées la saison précédente de la même coupe (2024 : fréquences de 2024 elles-mêmes, avantage au naïf)
const naive = (rows) => rows.map((x) => { const ref = rows.filter((y) => y.S === (x.S === 2024 ? 2024 : x.S - 1)); const f = [0, 1, 2].map((k) => ref.filter((y) => y.k === k).length / ref.length); return { ...x, brier: f.reduce((s, v, i) => s + (v - (i === x.k ? 1 : 0)) ** 2, 0) }; });
const T1 = { "esp.copa_del_rey": ["esp.1", 0.96, "esp.2"], "ita.coppa_italia": ["ita.1", 0.94, "ita.2"], "eng.fa": ["eng.1", 1.0, "eng.2", "eng.3", "eng.4"] };
for (const cup of Object.keys(T1)) {
  const [l1, c1, ...rest] = T1[cup];
  console.log(`\n===== ${cup}`);
  const base = run(cup, { coefs: { none: 1, unknown: 0.72 } });
  console.log("naïf (fréquences)          ", fmt(naive(base)));
  console.log("coupe seule                ", fmt(base));
  console.log("championnats, réglage actuel", fmt(run(cup, { coefs: { [l1]: c1, ...Object.fromEntries(rest.map((l) => [l, 0.72])), unknown: 0.72 } })));
  let best = null; const res = [];
  const g2 = [0.6, 0.7, 0.8, 0.85, 0.9], gu = [0.25, 0.35, 0.45, 0.55, 0.65];
  for (const t2 of g2) for (const u of gu) {
    const coefs = { [l1]: c1, unknown: u };
    rest.forEach((l, i) => (coefs[l] = t2 ** (1 + i * 0.6))); // 3e et 4e divisions : plus bas (Angleterre)
    const rows = run(cup, { coefs });
    const fit = mean(rows.filter((x) => x.S === 2024), (x) => x.brier);
    res.push({ t2, u, fit, rows });
    if (!best || fit < best.fit) best = { t2, u, fit, rows };
  }
  console.log(`meilleur réglé sur 2024 (t2=${best.t2}, inconnu=${best.u})`, fmt(best.rows));
  const top = res.sort((a, b) => a.fit - b.fit).slice(0, 4).map((r) => `t2=${r.t2},u=${r.u}`).join("  ");
  console.log("   voisins proches :", top);
  const known = best.rows.filter((x) => x.kh && x.ka), part = best.rows.filter((x) => x.kh !== x.ka), none = best.rows.filter((x) => !x.kh && !x.ka);
  console.log(`   2 équipes connues ${known.length}m B=${mean(known, (x) => x.brier).toFixed(4)} | 1 seule ${part.length}m B=${mean(part, (x) => x.brier).toFixed(4)} | aucune ${none.length}m B=${mean(none, (x) => x.brier).toFixed(4)}`);
}
