process.argv = [process.argv[0], "x", process.argv[2], process.argv[3]];
const { run, mean } = await import("/home/user/pronoarena/test/lab/coupes-nationales/bt.mjs");
const N = [0.375, 0.25, 0.375], s = 0.15;
const CFG = { "esp.copa_del_rey": { "esp.1": 0.96, "esp.2": 0.6, unknown: 0.35 }, "ita.coppa_italia": { "ita.1": 0.94, "ita.2": 0.6, unknown: 0.25 }, "eng.fa": { "eng.1": 1, "eng.2": 0.6, "eng.3": 0.442, "eng.4": 0.325, unknown: 0.25 } };
const fp = (x) => x.pr.map((v, i) => (1 - s) * v + s * N[i]);
const br = (p, k) => p.reduce((a, v, i) => a + (v - (i === k ? 1 : 0)) ** 2, 0);
for (const [cup, coefs] of Object.entries(CFG)) {
  const all = run(cup, { coefs, avg: [1.4, 1.15] });
  const one = all.filter((x) => x.kh !== x.ka); // un seul club connu
  for (const [lab, r] of [["un club inconnu", one], ["deux connus", all.filter((x) => x.kh && x.ka)]]) {
    const fav = r.map((x) => { const p = fp(x); const i = p.indexOf(Math.max(...p)); return [p[i], i === x.k]; });
    const bins = [[0.5, 0.7], [0.7, 0.8], [0.8, 1]].map(([a, b]) => { const z = fav.filter(([p]) => p >= a && p < b); return `${a * 100}-${b * 100}%: n=${z.length} annoncé ${z.length ? (mean(z, (q) => q[0]) * 100).toFixed(0) : "-"} réel ${z.length ? (z.filter((q) => q[1]).length / z.length * 100).toFixed(0) : "-"}`; });
    console.log(cup, lab, r.length, "Brier", mean(r, (x) => br(fp(x), x.k)).toFixed(3), "|", bins.join(" | "));
  }
}
