const [RAW, SRC] = process.argv.slice(2);
process.argv = [process.argv[0], "x", RAW, SRC];
const { run, mean } = await import("./bt.mjs");
const N = [0.375, 0.25, 0.375], s = 0.15;
const CFG = { "fra.coupe_de_france": ["Coupe de France", { "fra.1": 0.88, "fra.2": 0.6, unknown: 0.45 }], "esp.copa_del_rey": ["Coupe du Roi", { "esp.1": 0.96, "esp.2": 0.6, unknown: 0.35 }], "ita.coppa_italia": ["Coupe d'Italie", { "ita.1": 0.94, "ita.2": 0.6, unknown: 0.25 }], "eng.fa": ["FA Cup", { "eng.1": 1, "eng.2": 0.6, "eng.3": 0.442, "eng.4": 0.325, unknown: 0.25 }], "eng.league_cup": ["League Cup", { "eng.1": 1, "eng.2": 0.6, "eng.3": 0.442, "eng.4": 0.325, unknown: 0.25 }] };
if (process.env.ONLY) for (const k of Object.keys(CFG)) if (!process.env.ONLY.split(",").includes(k)) delete CFG[k];
const br = (p, k) => p.reduce((a, v, i) => a + (v - (i === k ? 1 : 0)) ** 2, 0);
const out = [];
for (const [cup, [nom, coefs]] of Object.entries(CFG)) {
  const all = run(cup, { coefs, avg: [1.4, 1.15] });
  const pub = all.filter((x) => x.kh || x.ka);
  const nv = (x) => { const ref = all.filter((y) => y.S === Math.max(2024, x.S - 1) && (y.kh || y.ka)); return [0, 1, 2].map((k) => ref.filter((y) => y.k === k).length / ref.length); };
  for (const [lab, f] of [["2024-25 (réglage)", (x) => x.S === 2024], ["2025-26 + 2026-27 (test)", (x) => x.S >= 2025]]) {
    const r = pub.filter(f);
    const fin = mean(r, (x) => br(x.pr.map((v, i) => (1 - s) * v + s * N[i]), x.k)), naive = mean(r, (x) => br(nv(x), x.k));
    const hit = r.filter((x) => { const p = x.pr.map((v, i) => (1 - s) * v + s * N[i]); return p.indexOf(Math.max(...p)) === x.k; }).length / r.length;
    out.push(`| ${nom} | ${lab} | ${r.length} | ${fin.toFixed(4)} | ${naive.toFixed(4)} | ${(hit * 100).toFixed(0)} % |`);
  }
  out.push(`| ${nom} | non publiés (2 petits clubs) | ${all.length - pub.length} | — | — | — |`);
}
console.log("| Coupe | Saisons | Matchs | Brier moteur | Brier naïf | Issue la plus probable juste |\n|---|---|---|---|---|---|\n" + out.join("\n"));
