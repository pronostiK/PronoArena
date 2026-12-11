// Fabrique src/elo-cup-seed.js : Elo commun (championnats + Ligue des champions) avec décalage par championnat (S = 900, 10/12/2026).
// Lancé chaque lundi par .github/workflows/elo-c1.yml (et à la main : node mkseed.mjs). N'écrit rien si les contrôles échouent.
import fs from "node:fs";
import { eloSnapshots } from "./elo.mjs";
import { CL, DOM } from "./harness.mjs";
import { norm } from "./load.mjs";
export const SEED_PARAMS = { K: 20, Kcl: 32, home: 60, carry: 0.8, start: 1500, S: 900, unk: 0.62 };
const { elo } = eloSnapshots(SEED_PARAMS);
const ratings = {}; let asOf = 0;
for (const m of CL) { asOf = Math.max(asOf, m.ts); for (const [name, k] of [[m.h, m.hId], [m.a, m.aId]]) if (elo[k] !== undefined) ratings[norm(name)] = Math.round(elo[k]); }
// Contrôles : assez de matchs, tous les clubs de la C1 en cours notés, notes plausibles, données récentes
const seasonNow = Math.max(...CL.map((m) => m.season));
const clubsNow = new Set(CL.filter((m) => m.season === seasonNow).flatMap((m) => [norm(m.h), norm(m.a)]));
const lastDom = Math.max(...DOM.map((d) => d.ts));
const errs = [];
if (DOM.length < 10000) errs.push(`trop peu de matchs de championnat (${DOM.length})`);
for (const c of process.env.EURO ? ["cl", "el", "uecl"] : ["cl"]) { const n = CL.filter((m) => m.comp === c).length; if (n < 300) errs.push(`trop peu de matchs (${c} : ${n})`); }
for (const c of clubsNow) if (ratings[c] === undefined) errs.push(`club sans note : ${c}`);
for (const [c, v] of Object.entries(ratings)) if (!(v > 800 && v < 2400)) errs.push(`note impossible : ${c} ${v}`);
if (Date.now() - lastDom > 21 * 86400000 && ![6, 7].includes(new Date().getUTCMonth())) errs.push("championnats pas à jour (plus de 21 jours)");
if (errs.length) { console.error("SEED NON ÉCRIT :\n" + errs.join("\n")); process.exit(1); }
const names = Object.keys(ratings).sort(), sorted = {}; for (const n of names) sorted[n] = ratings[n];
const out = `// ${process.env.EURO ? "Europa League et Conference League (C1 + C3 + C4, + Danemark, Suisse, Pologne, Roumanie, Suède)" : "Ligue des champions"} : Elo commun des clubs au ${new Date(asOf).toISOString().slice(0, 10)} (championnats + Ligue des champions, décalage par championnat S = ${SEED_PARAMS.S}).
// Fichier fabriqué par test/lab/cdc-elo/mkseed.mjs (chaque lundi, .github/workflows/elo-c1.yml) : ne pas modifier à la main. Clé = nom normalisé.
export const ${process.env.EURO ? "CUP_ELO_SEED_EURO" : "CUP_ELO_SEED"} = ${JSON.stringify({ asOf, ratings: sorted }, null, 1)};
`;
fs.writeFileSync(process.argv[2] || "../../../src/elo-cup-seed.js", out);
console.log(names.length, "clubs, asOf", new Date(asOf).toISOString(), "| derniers matchs de championnat :", new Date(lastDom).toISOString().slice(0, 10));
console.log(names.map((n) => [n, ratings[n]]).sort((a, b) => b[1] - a[1]).map((x) => x.join(":")).join(" | "));
