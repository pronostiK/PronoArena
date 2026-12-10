// Test du décalage par championnat (10/12/2026) : Brier sur les matchs réels de C1, loi Elo → probabilités réglée sur 2024-25 seulement.
// Usage (dans ce dossier, avec data/ rempli et un lien src -> ../../../src) : node decalage.mjs
import { run, mean, CL } from "./harness.mjs";
import { eloSnapshots, fitTheta } from "./elo.mjs";
const sig = (x) => 1 / (1 + Math.exp(-x));
const probs = (d, th) => { const x = d / 100; const pA = sig(th.c1 - th.s * x), pAD = sig(th.c2 - th.s * x); return [1 - pAD, Math.max(pAD - pA, 1e-9), pA]; };
const base = run({ domSeasons: 1 });
const byKey = new Map(CL.map((m) => [m.ts + m.h + m.a, m]));
const br = (p, k) => p.reduce((a, v, i) => a + (v - (i === k ? 1 : 0)) ** 2, 0);
for (const S of [0, 300, 600, 900, 1200, 1500]) {
  const P = { K: 20, Kcl: 32, home: 60, carry: 0.8, start: 1500, S, unk: 0.62 };
  const { snap } = eloSnapshots(P);
  const rows = base.map((r) => { const m = byKey.get(r.ts + r.h + r.a); const [eh, ea] = snap.get(m); return { ...r, d: eh - ea + P.home }; });
  const th = fitTheta(rows.filter((r) => r.season === 2024));
  for (const a of [0.4, 0.5, 0.6, 0.7]) {
    const s = (y) => mean(rows.filter((x) => x.season === y), (x) => br(x.pr.map((v, i) => (1 - a) * v + a * probs(x.d, th)[i]), x.k)).toFixed(4);
    console.log(`S=${S} part Elo=${a} loi=${JSON.stringify({ s: th.s, c1: th.c1, c2: th.c2 })} | 24-25 ${s(2024)} | 25-26 ${s(2025)} | 26-27 ${s(2026)}`);
  }
}
