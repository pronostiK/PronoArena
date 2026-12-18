// ============================================================
// DUEL PRONO — logos des clubs pour les championnats suivis via SportAPI (qui ne fournit pas de logos) : Belgique, Écosse.
// Source : SportScore (fixtures par jour, champs home_logo / away_logo). Le robot remonte dans le temps, 3 jours par passage,
// jusqu'à avoir vu tous les clubs, puis garde le résultat dans KV (`clublogos:<ligue>`). Affichage uniquement.
// Règle « tout ou rien » : les logos ne sont appliqués à un championnat que si TOUS ses clubs ont été retrouvés.
// ============================================================
import { LEAGUES, currentSeason } from "./config.js";
import { kvGet, srcKey } from "./sources.js";
import { nameSim, nameTokens } from "./live.js";

const DAY = 86400000, PER_TICK = 3, SCAN_DAYS = 80, REDO_MS = 45 * DAY;
export const logoKey = (id) => `clublogos:${id}`;
export const usesClubLogos = (lg) => !!((lg && (lg.sc || lg.logosc)) && !lg.national && (String(lg.src).startsWith("sp:") || cupFillsLogos(lg)));
// Coupes nationales ESPN (15/12/2026) : ESPN n'a pas d'écusson pour les petits clubs (3e-5e division). On complète club par club
// (pas « tout ou rien » : les autres clubs ont déjà leur écusson ESPN ; un club introuvable garde ses initiales).
export const cupFillsLogos = (lg) => !!(lg?.cup && lg.sc && String(lg.src).startsWith("espn:"));

export async function refreshClubLogos(env, now = Date.now()) {
  if (!env.PRONO_CACHE) return null;
  // Ordre : d'abord les coupes ESPN, celle dont le prochain match est le plus proche en premier (les écussons des matchs du soir
  // passent avant ceux d'une coupe qui ne rejoue que dans trois semaines), puis les autres championnats dans l'ordre habituel.
  const season = currentSeason(new Date(now)), next = {};
  for (const [id, lg] of Object.entries(LEAGUES)) if (usesClubLogos(lg) && cupFillsLogos(lg)) {
    const cur = await kvGet(env, srcKey(lg.src, season));
    next[id] = Math.min(Infinity, ...(cur?.upcoming || []).map((u) => u[3]).filter((t) => t >= now - 3 * 3600e3));
  }
  const order = [...Object.entries(LEAGUES).filter(([id]) => id in next).sort((a, b) => next[a[0]] - next[b[0]]), ...Object.entries(LEAGUES).filter(([id]) => !(id in next))];
  for (const [id, lg] of order) {
    if (!usesClubLogos(lg)) continue;
    if (cupFillsLogos(lg)) { const r = await refreshCupLogos(env, id, lg, now); if (r) return r; continue; }
    let rec = await kvGet(env, logoKey(id));
    if (rec?.done && now - rec.done < (Object.keys(rec.m || {}).length ? REDO_MS : DAY)) continue; // rien trouvé : on réessaie le lendemain
    if (!rec || rec.done) rec = { m: rec?.m || {}, n: 0, done: 0 }; // nouveau passage (on garde ce qu'on sait déjà)
    let calls = 0;
    for (; calls < PER_TICK && rec.n < SCAN_DAYS; calls++, rec.n++) {
      const day = new Date(now - rec.n * DAY).toISOString().slice(0, 10);
      try {
        for (const slug of rec.slug ? [rec.slug] : lg.sc ? [lg.sc] : lg.logosc) {
          const res = await fetch(`https://sportscore.com/api/v1/fixtures/?sport=football&competition=${slug}&date=${day}&limit=100`, { headers: { Accept: "application/json", "User-Agent": "DuelProno/1.0 (+https://duelprono.com)", ...(env.SPORTSCORE_KEY ? { "X-Api-Key": env.SPORTSCORE_KEY } : {}) } });
          if (!res.ok) continue;
          const j = await res.json();
          const ms = (j?.matches || []).filter((x) => lg.sc || new RegExp(lg.name.split(" ").pop(), "i").test(String(x.competition || "").normalize("NFD").replace(/[̀-ͯ]/g, "")) || /super lig|(turk|trendyol).*super/i.test(String(x.competition || "").normalize("NFD").replace(/[̀-ͯ]/g, "")));
          for (const x of ms) {
            if (x.home && /^https?:\/\//.test(x.home_logo || "")) rec.m[x.home] = x.home_logo;
            if (x.away && /^https?:\/\//.test(x.away_logo || "")) rec.m[x.away] = x.away_logo;
          }
          if (ms.length && !lg.sc) { rec.slug = slug; break; }
          if (lg.sc || rec.slug) break;
        }
      } catch { break; }
    }
    if (rec.n >= SCAN_DAYS) rec.done = now;
    await env.PRONO_CACHE.put(logoKey(id), JSON.stringify(rec));
    return `Logos clubs ${lg.name} : ${Object.keys(rec.m).length} clubs, ${rec.n}/${SCAN_DAYS} jours${rec.done ? " (terminé)" : ""}`;
  }
  return null;
}

// Coupes ESPN : on ne lit chez SportScore que les jours où un club sans écusson joue (matchs à venir d'abord, puis les plus
// récents), au lieu de remonter 80 jours. Un jour lu avec succès n'est plus relu. Rien à chercher → coupe suivante, sans appel.
// Renvoie { msg, rebuild } : rebuild = la coupe dont les pronostics doivent être recalculés (nouveaux écussons).
// Version du rapprochement des noms : la changer fait recalculer une fois les pronostics de chaque coupe.
const MATCH_V = 3;
async function refreshCupLogos(env, id, lg, now) {
  const cur = await kvGet(env, srcKey(lg.src, currentSeason(new Date(now))));
  if (!cur) return null;
  const rec = (await kvGet(env, logoKey(id))) || {};
  rec.m ||= {}; rec.days ||= [];
  const missing = new Set(Object.entries(cur.teams || {}).filter(([, t]) => !t[1] && !clubLogo(rec.m, t[0])).map(([i]) => String(i)));
  // écussons trouvés mais pas encore dans les pronostics publiés : on demande un recalcul de la coupe (une fois)
  const applied = async () => { const n = Object.keys(rec.m).length; if (!n || (rec.appliedN === n && rec.mv === MATCH_V)) return false; rec.appliedN = n; rec.mv = MATCH_V; await env.PRONO_CACHE.put(logoKey(id), JSON.stringify(rec)); return true; };
  if (!missing.size) return (await applied()) ? { msg: `Écussons ${lg.name} : appliqués aux pronostics`, rebuild: Number(id) } : null;
  const ms = [...(cur.upcoming || []).map((u) => [u[1], u[2], u[3]]).sort((a, b) => a[2] - b[2]), ...(cur.finished || []).map((f) => [f[1], f[2], f[5]]).sort((a, b) => b[2] - a[2])];
  // Un jour à venir où un club reste sans écusson est relu toutes les 6 h (SportScore complète parfois ses fiches plus tard) ;
  // un jour passé, lui, n'est lu qu'une fois.
  rec.retry ||= {};
  const days = [...new Set(ms.filter(([h, a, ts]) => ts && (missing.has(String(h)) || missing.has(String(a)))).map((x) => new Date(x[2]).toISOString().slice(0, 10)))]
    .filter((d) => (!rec.days.includes(d) || d >= new Date(now).toISOString().slice(0, 10)) && !(rec.retry[d] && now - rec.retry[d] < 6 * 3600e3));
  if (!days.length) return (await applied()) ? { msg: `Écussons ${lg.name} : appliqués aux pronostics`, rebuild: Number(id) } : null;
  let lus = 0;
  for (const day of days.slice(0, PER_TICK)) {
    try {
      const res = await fetch(`https://sportscore.com/api/v1/fixtures/?sport=football&competition=${lg.sc}&date=${day}&limit=100`, { headers: { Accept: "application/json", "User-Agent": "DuelProno/1.0 (+https://duelprono.com)", ...(env.SPORTSCORE_KEY ? { "X-Api-Key": env.SPORTSCORE_KEY } : {}) } });
      if (!res.ok) break; // refus ou limite : on réessaiera au prochain passage
      for (const x of (await res.json())?.matches || []) {
        if (x.home && /^https?:\/\//.test(x.home_logo || "")) rec.m[x.home] = x.home_logo;
        if (x.away && /^https?:\/\//.test(x.away_logo || "")) rec.m[x.away] = x.away_logo;
      }
      const today = new Date(now).toISOString().slice(0, 10);
      const encore = ms.some(([h, a, ts]) => ts && new Date(ts).toISOString().slice(0, 10) === day && [h, a].some((t) => missing.has(String(t)) && !clubLogo(rec.m, cur.teams?.[t]?.[0])));
      if (encore && day >= today) rec.retry[day] = now; else { if (!rec.days.includes(day)) rec.days.push(day); delete rec.retry[day]; }
      lus++;
    } catch { break; }
  }
  const neuf = Object.keys(rec.m).length !== rec.appliedN || rec.mv !== MATCH_V;
  if (neuf) { rec.appliedN = Object.keys(rec.m).length; rec.mv = MATCH_V; }
  await env.PRONO_CACHE.put(logoKey(id), JSON.stringify(rec));
  const reste = Object.values(cur.teams || {}).filter((t) => !t[1] && !clubLogo(rec.m, t[0])).length;
  return { msg: `Écussons ${lg.name} : ${lus} jour(s) lu(s), ${reste} club(s) encore sans écusson`, ...(neuf ? { rebuild: Number(id) } : {}) };
}

// Cherche le logo d'un club par son nom (noms légèrement différents d'un fournisseur à l'autre).
// Le meilleur candidat doit être net : s'il y a égalité entre deux clubs (Club Brugge / Cercle Brugge), on ne prend rien.
// SportScore écrit « Rangers F.C. », « Heart of Midlothian F.C. », « Oud-Heverlee Leuven » : on retire les points (« F.C. » = « FC », mot ignoré)
// et on traduit les noms courts de SportAPI qui n'ont aucun mot en commun avec ceux de SportScore.
const ALIAS = { hearts: "Heart of Midlothian", "oh leuven": "Oud-Heverlee Leuven", "saint-pierre milizac": "St Pierre Milizac", "sablé fc": "Sable-sur-Sarthe" };
const clean = (n) => String(n || "").replace(/\./g, "");
export function clubLogo(map, rawName) {
  const name = ALIAS[clean(rawName).toLowerCase().trim()] || clean(rawName);
  const A = nameTokens(name);
  let best = null, bs = 0, bsS = 0, tie = false;
  for (const [n0, u] of Object.entries(map || {})) {
    const n = clean(n0), B = nameTokens(n);
    if (!A.length || !B.length || Math.min(nameSim(name, n), nameSim(n, name)) < 0.99) continue;
    // Mots identiques d'abord (« Pontarlier » = « CA Pontarlier », pas « Pontivy »), puis la ressemblance approchée.
    const ex = A.filter((w) => B.includes(w)).length / Math.max(A.length, B.length);
    const s = Math.min(A.length, B.length) / Math.max(A.length, B.length);
    const k = ex * 10 + s;
    if (k > bs) { bs = k; bsS = s; best = u; tie = false; } else if (k === bs && u !== best) tie = true;
  }
  return bsS >= 0.5 && !tie ? best : null;
}

// Anciennes données déjà enregistrées : SportAPI donnait un simple nom de fichier (« celtic.svg ») au lieu d'une adresse.
// Tout logo qui n'est pas une adresse http(s) est retiré (le navigateur ne le trouverait pas) pour laisser place aux logos SportScore.
export function dropBareLogos(teams) {
  for (const t of Object.values(teams || {})) if (t[1] && !/^https?:\/\//.test(t[1])) t[1] = null;
}

// teams : { id: [nom, logo] } ; seulement les clubs sans écusson, un par un. Renvoie le nombre d'écussons ajoutés.
export function fillClubLogos(teams, map) {
  let n = 0;
  for (const t of Object.values(teams || {})) if (!t[1]) { const u = clubLogo(map, t[0]); if (u) { t[1] = u; n++; } }
  return n;
}

// teams : { id: [nom, logo] } ; tout ou rien : rien n'est modifié si un seul club manque.
export function applyClubLogos(teams, map) {
  const found = {};
  for (const [id, t] of Object.entries(teams || {})) {
    if (t[1]) continue;
    const u = clubLogo(map, t[0]);
    if (!u) return false;
    found[id] = u;
  }
  for (const [id, u] of Object.entries(found)) teams[id][1] = u;
  return true;
}
