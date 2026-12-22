const [RAW, SRC, LAB] = process.argv.slice(2);
process.argv = [process.argv[0], "x", RAW, SRC];
const { run, mean } = await import(LAB ? LAB + "/bt.mjs" : "./bt.mjs");
const br = (p, k) => p.reduce((s, v, i) => s + (v - (i === k ? 1 : 0)) ** 2, 0);
const base = [0.375, 0.25, 0.375];
const W0 = Date.UTC(2026, 11, 18), W1 = Date.UTC(2026, 11, 22);
for (const l2 of [0.6, 0.5, 0.45]) {
  const all = run("fra.coupe_de_france", { coefs: { "fra.1": 0.88, "fra.2": l2, unknown: 0.45 }, avg: [1.4, 1.15] }).filter((x) => x.kh || x.ka);
  const fit = all.filter((x) => x.S === 2024), test = all.filter((x) => x.S >= 2025 && x.ts < W0), wk = all.filter((x) => x.ts >= W0 && x.ts < W1);
  for (const s of [0.15, 0]) {
    const sh = (x) => x.pr.map((v, i) => (1 - s) * v + s * base[i]);
    const fav = (rows, a, b) => { const r = rows.filter((x) => { const f = Math.max(sh(x)[0], sh(x)[2]); return f >= a && f < b; }); if (!r.length) return "-"; return `${r.length}m ${(mean(r, (x) => Math.max(sh(x)[0], sh(x)[2])) * 100).toFixed(0)}→${(r.filter((x) => (x.pr[0] >= x.pr[2] ? x.k === 0 : x.k === 2)).length / r.length * 100).toFixed(0)}`; };
    console.log(`Ligue2=${l2} shrink=${s} | Brier réglage(24-25,${fit.length}) ${mean(fit, (x) => br(sh(x), x.k)).toFixed(4)} | test(25-déc26,${test.length}) ${mean(test, (x) => br(sh(x), x.k)).toFixed(4)} | week-end(${wk.length}) ${mean(wk, (x) => br(sh(x), x.k)).toFixed(4)} | favoris 70%+ tout: ${fav(all, .7, 1.01)} | week-end 70%+: ${fav(wk, .7, 1.01)}`);
  }
}
const wk = run("fra.coupe_de_france", { coefs: { "fra.1": 0.88, "fra.2": 0.6, unknown: 0.45 }, avg: [1.4, 1.15] }).filter((x) => (x.kh || x.ka) && x.ts >= W0 && x.ts < W1);
for (const x of wk) { const p = x.pr.map((v, i) => 0.85 * v + 0.15 * base[i]); console.log(`  ${x.h} - ${x.a}: ${p.map((v) => Math.round(v * 100)).join("/")} sans prudence ${x.pr.map((v) => Math.round(v * 100)).join("/")} résultat ${["1", "N", "2"][x.k]}`); }
{
  const all = run("fra.coupe_de_france", { coefs: { "fra.1": 0.88, "fra.2": 0.6, unknown: 0.45 }, avg: [1.4, 1.15] }).filter((x) => (x.kh || x.ka) && x.S >= 2025);
  const d = all.map((x) => br(x.pr, x.k) - br(x.pr.map((v, i) => 0.85 * v + 0.15 * base[i]), x.k));
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const bs = []; for (let b = 0; b < 4000; b++) { let s = 0; for (let i = 0; i < d.length; i++) s += d[Math.floor(rnd() * d.length)]; bs.push(s / d.length); }
  bs.sort((a, b) => a - b);
  console.log(`BOOT ${d.length} matchs 2025-déc 2026 : écart moyen ${mean(d, (x) => x).toFixed(4)} [${bs[100].toFixed(4)} ; ${bs[3900].toFixed(4)}] (négatif = sans prudence meilleur) ; part < 0 : ${(bs.filter((x) => x < 0).length / bs.length * 100).toFixed(0)} %`);
}
