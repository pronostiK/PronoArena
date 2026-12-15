process.argv = [process.argv[0], "x", process.argv[2], process.argv[3]];
const { run, mean } = await import("/home/user/pronoarena/test/lab/coupes-nationales/bt.mjs");
const CFG = { "esp.copa_del_rey": { "esp.1": 0.96, "esp.2": 0.6, unknown: 0.35 }, "eng.fa": { "eng.1": 1, "eng.2": 0.6, "eng.3": 0.442, "eng.4": 0.325, unknown: 0.25 } };
for (const [cup, coefs] of Object.entries(CFG)) {
  const all = run(cup, { coefs, avg: [1.4, 1.15] });
  for (const [lab, r] of [["un inconnu", all.filter((x) => x.kh !== x.ka)], ["deux connus", all.filter((x) => x.kh && x.ka)]]) {
    // buts du club connu (favori) et du club inconnu
    const fav = r.filter((x) => x.kh !== x.ka).map((x) => x.kh ? [x.lam[0], x.lam[1], x.g[0], x.g[1]] : [x.lam[1], x.lam[0], x.g[1], x.g[0]]);
    const big = r.filter((x) => Math.max(...x.lam) >= 3);
    console.log(cup, lab, "n", r.length, "total attendu", mean(r, (x) => x.lam[0] + x.lam[1]).toFixed(2), "réel", mean(r, (x) => x.g[0] + x.g[1]).toFixed(2),
      fav.length ? `| connu attendu ${mean(fav, (q) => q[0]).toFixed(2)} réel ${mean(fav, (q) => q[2]).toFixed(2)} · inconnu attendu ${mean(fav, (q) => q[1]).toFixed(2)} réel ${mean(fav, (q) => q[3]).toFixed(2)}` : "",
      `| matchs avec un club à 3+ buts attendus: ${big.length}, attendu ${mean(big, (x) => Math.max(...x.lam)).toFixed(2)} réel ${mean(big, (x) => x.lam[0] >= x.lam[1] ? x.g[0] : x.g[1]).toFixed(2)}`);
  }
}
