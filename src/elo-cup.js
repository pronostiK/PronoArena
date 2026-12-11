// Elo commun des clubs pour les coupes d'Europe (23-24/11/2026). Le modèle de buts ne voit que la saison en cours et compresse les
// favoris ; l'Elo, lui, résume plusieurs saisons et relie les championnats entre eux par les matchs européens.
// Point de départ : elo-cup-seed.js ; chaque match de coupe terminé après sa date le met à jour (même formule que le calcul du seed).
// Mesuré sur 420 matchs réels : 25 à 50 % d'Elo améliore le Brier sur 2025-26 et 2026-27 (test/lab/RESULTATS-CDC-ELO.md).
import { CUP_ELO_SEED } from "./elo-cup-seed.js";
import { CUP_ELO_SEED_EURO } from "./elo-cup-seed-euro.js"; // Europa League et Conference League (11/12/2026)
// lg.cupElo === "euro" : seed C1 + C3 + C4 (+ 5 championnats) ; sinon seed de la C1
export const seedFor = (kind) => (kind === "euro" ? CUP_ELO_SEED_EURO : CUP_ELO_SEED);
import { MODEL } from "./config.js";

export const eloKey = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/ø/g, "o").replace(/ł/g, "l").replace(/[^a-z0-9 ]/g, " ")
  .replace(/\b(fc|cf|sc|ac|as|afc|fk|sk|rc|ssc|us|ud|cd|sv|bv|vfb|vfl|tsg|rb|ca|sl|club|de|the|1907|1909|1913|1893|calcio|balompie|bk|if|ik|pae)\b/g, " ").replace(/\s+/g, " ").trim();

const KEYS = new Map();
const keysOf = (seed) => { if (!KEYS.has(seed)) KEYS.set(seed, Object.keys(seed.ratings)); return KEYS.get(seed); };
// Nom du site -> clé du seed : égalité, sinon tous les mots du plus court contenus dans l'autre, à condition qu'une seule clé convienne
// Noms de football-data qui ne ressemblent pas à ceux d'ESPN (vus dans /status, rubrique elo-commun → sansElo, le 10/12/2026)
const ALIAS = { "bayern munchen": "bayern munich", "sporting clube portugal": "sporting cp", "slavia praha": "slavia prague" };
export function seedKeyFor(name, seed = CUP_ELO_SEED) {
  let k = eloKey(name); if (!k) return null;
  if (ALIAS[k]) k = ALIAS[k];
  if (seed.ratings[k] !== undefined) return k;
  const tk = new Set(k.split(" "));
  const hits = keysOf(seed).filter((s) => { const ts = new Set(s.split(" ")); const [small, big] = ts.size <= tk.size ? [ts, tk] : [tk, ts]; return [...small].every((w) => big.has(w)); });
  return hits.length === 1 ? hits[0] : null;
}

// teams : { id: [nom, logo] } ; finished : matchs de la coupe [{homeId, awayId, hg, ag, ts}] -> { elo: Map(id -> Elo), inconnus: [noms] }
export function cupEloFor(teams, finished, seed = CUP_ELO_SEED) {
  const E = MODEL.cupElo, byKey = {}, elo = new Map(), inconnus = [];
  for (const [id, v] of Object.entries(teams || {})) {
    const k = seedKeyFor(v?.[0], seed);
    if (k) { elo.set(String(id), seed.ratings[k]); byKey[k] = String(id); } else inconnus.push(v?.[0] || id);
  }
  for (const f of [...finished].filter((x) => x.ts > seed.asOf).sort((a, b) => a.ts - b.ts)) {
    const h = String(f.homeId), a = String(f.awayId);
    if (!elo.has(h) || !elo.has(a)) continue; // une équipe sans Elo : le match ne change rien
    const rh = elo.get(h), ra = elo.get(a), exp = 1 / (1 + Math.pow(10, (ra - (rh + E.home)) / 400));
    const res = f.hg > f.ag ? 1 : f.hg === f.ag ? 0.5 : 0;
    const d = E.K * (1 + Math.log(1 + Math.abs(f.hg - f.ag))) * (res - exp);
    elo.set(h, rh + d); elo.set(a, ra - d);
  }
  return { elo, inconnus };
}
