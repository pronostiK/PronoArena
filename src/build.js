// ============================================================
// DUEL PRONO — Construction des pronostics, face-à-face et Verdict
// à partir des données préparées par le robot (aucun appel API ici)
// ============================================================
import { LEAGUES, LEAGUE_COEF, MODEL, VERSION, BACKUP_AFTER_MS } from "./config.js";
import { kvGet, srcKey, toFinished, toUpcoming, res1N2 } from "./sources.js";
import { SUIVI_LEAGUES, SUIVI_X, blendXg, SUIVI_V, withWindow } from "./suivi.js";
import { XGX_LEAGUES, xgRows } from "./xghist.js";
import { buildModel, computeTeamRatings, computeElo, teamStats, leagueTable, groupTables, calculate_match_prediction } from "./model.js";
import { nationalContext } from "./nations.js";
import { CORNERS_LEAGUES, cornersKey, blendCorners, matchCorners, LIAISON_STRICTE } from "./corners.js";
import { linkStrict, buildTable } from "./liaison.js";
import { EQUIPES } from "./liaison-table.js";
import { keyPoints } from "./keypoints.js";
import { COMPOS_KEY } from "./compos.js";
import { cupEloFor, seedFor, eloKey } from "./elo-cup.js";
import { flagTeams, flagUrl } from "./flags.js";
import { usesClubLogos, logoKey, applyClubLogos, clubLogo, dropBareLogos, cupFillsLogos, fillClubLogos } from "./clublogos.js";

const r3 = (x) => Math.round(x * 1000) / 1000;
export const predsKey = (leagueId, season) => `preds:${leagueId}@${season}`;
export const archiveKey = (leagueId, season) => `archive:${leagueId}@${season}`;
export const INDEX_KEY = "robot:index";
export const allKey = (season) => `preds:all@${season}`;

// ---------- Tous les matchs à venir, toutes compétitions confondues (page d'accueil) ----------
// Version allégée de chaque pronostic (ce qu'il faut pour une carte), sur les 7 prochains jours,
// + la date du prochain match de chaque compétition (pour trier la liste des compétitions).
const UPCOMING_DAYS = 7, UPCOMING_MAX = 200;

// ---------- Matchs offerts aux visiteurs non inscrits ----------
// Chaque jour (heure de Paris), 2 matchs sont visibles par tout le monde ; les autres sont réservés aux inscrits.
// Le choix est fait une fois par jour et ne bouge plus de la journée : les mêmes 2 matchs pour tous.
export const FREE_PER_DAY = 2;
export const freeKey = (leagueId, matchId) => `${leagueId}:${matchId}`;
const FREE_PRIORITY = [2, 61, 39, 140, 135, 78, 3, 5, 848, 62, 94, 88, 40, 71, 15, 4, 203, 307, 136, 79, 141, 144, 179, 6]; // les affiches d'abord
const parisDay = (ts) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(ts));
// 15/12/2026 (revue) : deux championnats différents si possible ; une compétition absente de la liste passe en dernier
// (avant : en premier) ; les coupes nationales juste après les grands championnats.
// `keep` = matchs déjà offerts aujourd'hui : quand l'un a commencé, on en ajoute un nouveau (l'ancien reste visible),
// pour qu'un visiteur trouve toujours 2 matchs offerts à venir.
const FREE_ORDER = [...FREE_PRIORITY.slice(0, 6), 66, 143, 48, 137, 45, ...FREE_PRIORITY.slice(6)];
const prio = (id) => { const i = FREE_ORDER.indexOf(id); return i < 0 ? 999 : i; };
// Coupes nationales : pas d'Elo propre (1500 pour tout le monde). Pour choisir l'affiche, on regarde le championnat
// des deux équipes : un club du haut d'un grand championnat vaut plus qu'un club de 2e division ou amateur (15/12).
const BIG5 = new Set([39, 140, 135, 78, 61]);
export const cupFame = (p) => [p.teams.domicile, p.teams.exterieur].reduce((s, t) => {
  const c = t?.championnat; if (!c?.id) return s + 1300;
  return s + (BIG5.has(Number(c.id)) ? 1700 - 10 * (Number(c.rang) || 20) : 1450 - 5 * (Number(c.rang) || 20));
}, 0);
export function chooseFree(cands, now, keep = []) {
  const rank = (a, b) => prio(a.leagueId) - prio(b.leagueId) || b.elo - a.elo || a.ts - b.ts;
  const ahead = cands.filter((c) => c.ts > now && !keep.includes(c.key));
  const live = cands.filter((c) => keep.includes(c.key) && c.ts > now); // déjà offerts et pas encore commencés
  const picked = [];
  const take = (pool) => {
    while (live.length + picked.length < FREE_PER_DAY && pool.length) {
      const used = new Set([...live, ...picked].map((c) => c.leagueId));
      const next = pool.find((c) => !used.has(c.leagueId)) || pool[0];
      picked.push(next); pool.splice(pool.indexOf(next), 1);
    }
  };
  take(ahead.filter((c) => parisDay(c.ts) === parisDay(now)).sort(rank));
  // Pas assez de matchs aujourd'hui : on complète avec les prochains à venir (le plus tôt d'abord)
  take(ahead.filter((c) => !picked.includes(c)).sort((a, b) => a.ts - b.ts || rank(a, b)));
  return picked.map((c) => c.key);
}
const slimTeam = (x) => ({ id: x.id, name: x.name, logo: x.logo });
// Ce qu'un visiteur non inscrit reçoit pour un match réservé : l'affiche, sans aucune probabilité
export const lockPrediction = (p, leagueId) => ({
  matchId: p.matchId, leagueId: p.leagueId ?? leagueId, date: p.date, status: p.status, source: p.source, verrouille: true,
  teams: { domicile: slimTeam(p.teams.domicile), exterieur: slimTeam(p.teams.exterieur) },
});

export async function buildUpcoming(env, season, now = Date.now(), prevFree = null) {
  const matchs = [], prochains = {}, cands = [];
  for (const id of Object.keys(LEAGUES).map(Number)) {
    const raw = await env.PRONO_CACHE.get(predsKey(id, season));
    if (!raw) continue;
    const preds = (JSON.parse(raw).predictions || []).filter((p) => Date.parse(p.date) > now - 3 * 3600000);
    if (!preds.length) continue;
    prochains[id] = Math.min(...preds.map((p) => Date.parse(p.date)));
    for (const p of preds) {
      const fame = LEAGUES[id]?.cup && LEAGUES[id]?.domestic ? cupFame(p) : (p.teams.domicile.elo || 0) + (p.teams.exterieur.elo || 0);
      cands.push({ key: freeKey(id, p.matchId), leagueId: id, ts: Date.parse(p.date), elo: fame });
      if (Date.parse(p.date) > now + UPCOMING_DAYS * 86400000) continue;
      const P = p.poisson, t = slimTeam;
      matchs.push({
        matchId: p.matchId, leagueId: id, date: p.date, status: p.status, source: p.source,
        teams: { domicile: t(p.teams.domicile), exterieur: t(p.teams.exterieur) },
        poisson: { proba1: P.proba1, probaN: P.probaN, proba2: P.proba2, probaOver25: P.probaOver25, probaUnder25: P.probaUnder25, probaBTTS: P.probaBTTS },
        donnees: { fiabilite: p.donnees?.fiabilite },
        affiche: Math.round(fame), // niveau des deux clubs (Elo additionné) : le kit du jour choisit les grandes affiches (26/12/2026)
      });
    }
  }
  matchs.sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.leagueId - b.leagueId);
  const jour = parisDay(now);
  const same = prevFree?.jour === jour && prevFree.ids?.length;
  const keep = same ? prevFree.ids : [];
  const extra = keep.length < 8 ? chooseFree(cands, now, keep) : [];
  const gratuits = same && !extra.length ? prevFree : { jour, ids: [...keep, ...extra] };
  const free = new Set(gratuits.ids);
  for (const m of matchs) if (free.has(freeKey(m.leagueId, m.matchId))) m.gratuit = true;
  return { success: true, season, jours: UPCOMING_DAYS, count: Math.min(matchs.length, UPCOMING_MAX), prochains, gratuits, matchs: matchs.slice(0, UPCOMING_MAX) };
}

// Source principale, ou ESPN si football-data est en panne depuis plus de 12 h
export function chooseSource(lg, season, index, now) {
  const meta = index?.[`${lg.src}@${season}`];
  const broken = meta?.error && now - (meta.lastOk || 0) > BACKUP_AFTER_MS;
  if (lg.backup && broken) {
    const b = index?.[`${lg.backup}@${season}`];
    if (b && !b.error) return { src: lg.backup, secours: true };
  }
  return { src: lg.src, secours: false };
}

// Même club sous deux noms de sources différentes (« FC St. Pauli 1910 » / « St. Pauli ») : tous les mots du plus court dans l'autre
function sameClub(name, names) {
  const k = eloKey(name); if (!k) return false; const tk = new Set(k.split(" "));
  return names.some((n) => { const ts = new Set(eloKey(n).split(" ").filter(Boolean)); if (!ts.size) return false; const [a, b] = ts.size <= tk.size ? [ts, tk] : [tk, ts]; return [...a].every((w) => b.has(w)); });
}

// Onglet Classement (13/12/2026) : championnat de chaque club d'une coupe d'Europe, retrouvé dans les classements déjà calculés
// (même fournisseur : même identifiant ; sinon même nom). Premières divisions d'abord. Rien si le club n'est dans aucun de nos championnats.
// Premiers tours d'une coupe non publiés (lg.cupFromMonth, mois 1-12) : de juillet jusqu'au mois précédent
export const cupRoundOpen = (lg, ts) => { if (!lg.cupFromMonth) return true; const m = new Date(ts).getUTCMonth() + 1; return m < 7 || m >= lg.cupFromMonth; };
export async function domesticTables(env, season) {
  const ids = Object.entries(LEAGUES).filter(([, l]) => !l.cup && !l.national).map(([id]) => Number(id));
  const out = [];
  for (const id of ids) {
    const raw = await env.PRONO_CACHE.get(predsKey(id, season)).catch(() => null);
    if (!raw) continue;
    try { const d = JSON.parse(raw); if (d.classement?.length) out.push({ id, prov: LEAGUES[id].src.split(":")[0], tier: /\.2$|^espn:(ita|esp|ger|fra|eng)\.2/.test(LEAGUES[id].src) || [40, 62, 79, 136, 141].includes(id) ? 2 : 1, rows: d.classement }); } catch { /* clé illisible : ignorée */ }
  }
  return out.sort((a, b) => a.tier - b.tier);
}
export function findDomestic(tables, prov, team) {
  for (const t of tables) { const r = t.prov === prov && t.rows.find((x) => String(x.id) === String(team.id)); if (r) return { id: t.id, rang: r.rang, points: r.points }; }
  const nm = CLUB_ALIAS[String(team.name || "").toLowerCase().trim()] || team.name;
  for (const t of tables) { const r = t.rows.find((x) => sameClub(nm, [x.nom])); if (r) return { id: t.id, rang: r.rang, points: r.points }; }
  return null;
}
// Noms courts d'ESPN sans mot commun avec football-data (affichage du championnat d'un club de coupe seulement)
const CLUB_ALIAS = { lyon: "Olympique Lyonnais" };

// Promus : équipes de la saison en cours absentes de la saison précédente (1res divisions testées seulement)
// topPrev (lg.promusTop, 11/12/2026) : division supérieure la saison précédente ; ses clubs (les relégués) ne sont pas traités en promus
export function promotedTeams(lg, prev, cur, topPrev = null) {
  if (!lg.promus || !prev?.finished?.length) return null;
  if (lg.promusTop && !topPrev?.teams) return null; // sans la liste des relégués, pas de correction (sinon les relégués seraient affaiblis)
  const before = new Set(); for (const f of toFinished(prev)) { before.add(String(f.homeId)); before.add(String(f.awayId)); }
  const now = new Set();
  for (const f of toFinished(cur)) { now.add(String(f.homeId)); now.add(String(f.awayId)); }
  for (const u of cur.upcoming || []) { now.add(String(u[1])); now.add(String(u[2])); }
  const out = new Set([...now].filter((id) => !before.has(id)));
  if (lg.promusTop) { const top = Object.values(topPrev.teams).map((v) => v?.[0]); for (const id of [...out]) if (sameClub(cur.teams?.[id]?.[0], top)) out.delete(id); }
  return out.size && out.size <= MODEL.promotedMaxTeams ? out : null;
}

export async function buildLeague(env, leagueId, season, now = Date.now(), index = null) {
  const lg = LEAGUES[leagueId];
  if (!lg) return null;
  index = index || (await kvGet(env, INDEX_KEY)) || {};
  const { src, secours } = chooseSource(lg, season, index, now);
  const provider = src.split(":")[0];

  const cur = await kvGet(env, srcKey(src, season));
  if (!cur) return null;
  const prev = lg.cup || secours ? null : await kvGet(env, srcKey(src, season - 1));
  if (provider === "sp") { dropBareLogos(cur.teams); if (prev) dropBareLogos(prev.teams); } // noms de fichier SportAPI déjà enregistrés : ce ne sont pas des logos
  if (lg.national && provider === "sp") { flagTeams(cur.teams); if (prev) flagTeams(prev.teams); } // pas de logos chez SportAPI : drapeaux
  if (usesClubLogos(lg) && provider === "sp") { const lr = await kvGet(env, logoKey(leagueId)); if (lr?.m && applyClubLogos(cur.teams, lr.m) && prev) applyClubLogos(prev.teams, lr.m); } // logos des clubs via SportScore, tout ou rien
  if (cupFillsLogos(lg) && provider === "espn") { const lr = await kvGet(env, logoKey(leagueId)); if (lr?.m) fillClubLogos(cur.teams, lr.m); } // coupes ESPN : écussons des petits clubs

  const finishedCur = toFinished(cur);
  const finishedAll = prev ? [...toFinished(prev), ...finishedCur] : finishedCur;
  const topPrev = lg.promusTop && prev ? await kvGet(env, srcKey(lg.promusTop, season - 1)) : null;
  const newcomers = promotedTeams(lg, prev, cur, topPrev);
  const tune = lg.tune || {}; // réglage propre au championnat (11/12/2026) : priorMatches, recentWeight, eloAlpha
  // Corners (20/11/2026) : forces sur 70 % buts + 30 % corners ; Elo, classement et forme sur les vrais buts
  let model, m7fin = null; // m7fin : matchs passés vus par M7 (mêlés aux corners), pour le suivi M7X
  if (CORNERS_LEAGUES[leagueId] && !secours) {
    const maps = await Promise.all([kvGet(env, cornersKey(leagueId, season)), kvGet(env, cornersKey(leagueId, season - 1))]);
    const bl = blendCorners(finishedAll, maps);
    m7fin = bl.finished;
    model = { ...computeTeamRatings(bl.finished, { newcomers }), elo: computeElo(finishedAll), cornersMatchs: bl.n };
  } else model = buildModel(finishedAll, { newcomers, priorMatches: tune.priorMatches, recentWeight: tune.recentWeight });
  // Coupes nationales : moyenne de buts fixe (celle des matchs de coupe est faussée par les écarts de niveau)
  if (lg.cupAvg) { model.avgHome = lg.cupAvg[0]; model.avgAway = lg.cupAvg[1]; }

  // Coupes : forces en championnat de chaque équipe. Ligue des champions : écart de niveau entre championnats accentué
  // (coefficient à la puissance lg.coefPower, 1,5) ; mesuré sur 420 matchs (test/lab/RESULTATS-CDC-COEF.md). Inconnu : inchangé.
  const unknownCoef = (lg.unknownCoef ?? MODEL.unknownLeagueCoef) ** (lg.coefPower ?? 1); // équipe sans championnat connu : même échelle que les autres
  const leagueCoef = (d) => (LEAGUE_COEF[d] !== undefined ? LEAGUE_COEF[d] ** (lg.coefPower ?? 1) : unknownCoef);
  let domestic = null;
  const formePool = [...finishedCur];
  const domesticStatus = [];
  const extraNames = {};
  if (lg.domestic && !secours) {
    domestic = new Map();
    domestic.unknownCoef = unknownCoef;
    const srcs = await Promise.all(lg.domestic.map((d) => kvGet(env, srcKey(d, season))));
    lg.domestic.forEach((d, i) => {
      const s = srcs[i];
      domesticStatus.push({ source: d, disponible: !!s, matchs: s?.finished?.length || 0 });
      if (!s) return;
      Object.assign(extraNames, s.teams);
      const f = toFinished(s);
      formePool.push(...f);
      const rt = computeTeamRatings(f);
      for (const [id, rating] of Object.entries(rt.ratings)) {
        if (!domestic.has(id)) domestic.set(id, { rating, coef: leagueCoef(d), played: rating.played, league: d });
      }
    });
  }

  // Ligue des champions : équipes de championnats absents de football-data (Turquie, Belgique, Écosse). Leurs forces viennent des
  // sources ESPN déjà tenues à jour par le robot (aucun appel de plus) ; l'identifiant football-data de l'équipe est retrouvé
  // par la correspondance de compos.js. Sans correspondance pour une équipe, elle garde le calcul d'avant (coupe seule).
  if (domestic && lg.domesticEspn?.length) {
    const idmap = (await kvGet(env, COMPOS_KEY))?.idmap || {};
    const fdOf = {}; for (const [fd, es] of Object.entries(idmap)) fdOf[es] = fd;
    const srcs = await Promise.all(lg.domesticEspn.map((d) => kvGet(env, srcKey(d, season))));
    lg.domesticEspn.forEach((d, i) => {
      const s = srcs[i];
      domesticStatus.push({ source: d, disponible: !!s, matchs: s?.finished?.length || 0, ...(s ? { equipesRetrouvees: 0 } : {}) });
      if (!s) return;
      const st = domesticStatus[domesticStatus.length - 1];
      const rt = computeTeamRatings(toFinished(s));
      for (const [espnId, rating] of Object.entries(rt.ratings)) {
        const fdId = fdOf[espnId];
        if (fdId && !domestic.has(fdId)) { domestic.set(fdId, { rating, coef: leagueCoef(d), played: rating.played, league: d }); st.equipesRetrouvees++; }
      }
    });
  }

  // Coupes d'Europe : Elo commun des clubs (src/elo-cup.js). Équipe sans Elo : calcul d'avant, signalé dans le statut.
  let cupElo = null;
  if (lg.cupElo && !secours) {
    const ce = cupEloFor(cur.teams, finishedCur, seedFor(lg.cupElo));
    cupElo = ce.elo;
    domesticStatus.push({ source: "elo-commun", equipes: ce.elo.size, ...(ce.inconnus.length ? { sansElo: ce.inconnus } : {}) });
  }

  const table = leagueTable(finishedCur);
  // Sélections : rang dans le groupe (ou rien si les groupes ne se lisent pas) ; ailleurs : rang au classement général
  const rank = lg.national ? groupTables(finishedCur, (cur.upcoming || []).map((u) => [u[1], u[2]])) || new Map() : new Map(table.map((r) => [r.id, r]));
  const names = { ...extraNames, ...(prev?.teams || {}), ...cur.teams };

  const national = lg.national ? await nationalContext(env, finishedCur, cur.teams) : null;
  // Coupes nationales : seulement les matchs dont au moins un club a un championnat suivi (tout ou rien pour les autres)
  const allUpcoming = toUpcoming(cur, provider).filter((m) => cupRoundOpen(lg, m.ts) && (!lg.needDomestic || (domestic && (domestic.has(String(m.teamDomId)) || domestic.has(String(m.teamExtId)))))).sort((a, b) => a.ts - b.ts);
  // Coupes nationales : tout le tour d'un coup (32es de finale = 32 matchs), sinon les gros clubs du dimanche restent cachés.
  // 29/12/2026 (Kay) : 10 matchs ne suffisaient pas (Championship 12 par journée, LaLiga 2 11, deux journées en 3 jours
  // pendant les fêtes) : on publie aussi tous les matchs des 4 prochains jours, jusqu'à 24.
  const upcoming = lg.needDomestic ? allUpcoming.slice(0, 32)
    : allUpcoming.filter((m, i) => i < 10 || (i < 24 && m.ts <= now + 4 * 86400000));
  // Suivi M0 / M7 (validation de l'auditeur, 20/11/2026) : ancien moteur recalculé à côté, sans rien changer au moteur en production
  const model0 = SUIVI_LEAGUES.has(+leagueId) && env.DB ? buildModel(finishedAll) : null;
  const suivi = [];
  const predictions = upcoming.map((m) => {
    const p = calculate_match_prediction(m, { model, leagueId, season, domestic, national, cupElo, eloMix: !lg.cup && !lg.national, eloAlpha: tune.eloAlpha, shrink: lg.cupShrink });
    if (model0) {
      const p0 = calculate_match_prediction(m, { model: model0, leagueId, season, domestic, national });
      suivi.push({ match: p.matchId, ts: Date.parse(p.date), dom: p.teams.domicile.name, ext: p.teams.exterieur.name,
        m0: [p0.poisson.proba1, p0.poisson.probaN, p0.poisson.proba2], m7: [p.poisson.proba1, p.poisson.probaN, p.poisson.proba2],
        infos: { source: secours ? "secours" : "principale", promus: newcomers ? newcomers.size : 0, cornersMatchs: model.cornersMatchs || 0 } });
    }
    for (const side of ["domicile", "exterieur"]) {
      const team = p.teams[side];
      const st = teamStats(team.id, formePool);
      if (st) for (const f of st.formeDetail) { f.logo = names[f.adversaire]?.[1] || null; f.adversaire = names[f.adversaire]?.[0] || f.adversaire; }
      const row = rank.get(team.id);
      team.stats = st;
      team.classement = row ? { rang: row.rang, points: row.pts, joues: row.j, diff: row.diff, ...(row.groupe ? { groupe: true } : {}) } : null;
    }
    // Points clés et Force / Faiblesse (faits vérifiables tirés des matchs déjà en mémoire)
    const kp = keyPoints({ domId: p.teams.domicile.id, extId: p.teams.exterieur.id, all: formePool, cur: finishedCur, table, isLeague: !lg.cup && !lg.national, statsD: p.teams.domicile.stats, statsE: p.teams.exterieur.stats });
    if (kp) p.analyse = kp;
    // Sélections : tableau du groupe du match (onglet Classement)
    if (lg.national && p.teams.domicile.classement?.groupe) {
      const grp = [...rank.values()].filter((r) => r.groupe && (r.gid ?? null) === (rank.get(p.teams.domicile.id)?.gid ?? null));
      if (grp.length >= 3 && grp.length <= 6) p.groupe = grp.sort((a, b) => a.rang - b.rang).map((r) => ({ rang: r.rang, id: r.id, nom: names[r.id]?.[0] || r.id, logo: names[r.id]?.[1] || null, joues: r.j, v: r.v, n: r.n, d: r.d, diff: r.diff, points: r.pts }));
    }
    return p;
  });
  // Coupes d'Europe : championnat de chaque club (onglet Classement)
  if (lg.cup && !lg.national && predictions.length) {
    const tables = await domesticTables(env, season);
    for (const p of predictions) for (const side of ["domicile", "exterieur"]) p.teams[side].championnat = findDomestic(tables, provider, p.teams[side]);
  }

  // Suivi : matchs des 7 prochains jours au-delà de ceux publiés (ex. Championship, 12 matchs le samedi). Mêmes fonctions,
  // même modèle que les matchs publiés ; ces probabilités ne sont pas affichées sur le site (infos.publie = false).
  function suiviExtra() {
    return allUpcoming.slice(upcoming.length).filter((m) => m.ts <= now + 7 * 86400000).map((m) => {
      const p = calculate_match_prediction(m, { model, leagueId, season, domestic, national, cupElo, eloMix: !lg.cup && !lg.national, eloAlpha: tune.eloAlpha });
      const p0 = calculate_match_prediction(m, { model: model0, leagueId, season, domestic, national });
      return { match: p.matchId, ts: Date.parse(p.date), dom: p.teams.domicile.name, ext: p.teams.exterieur.name,
        m0: [p0.poisson.proba1, p0.poisson.probaN, p0.poisson.proba2], m7: [p.poisson.proba1, p.poisson.probaN, p.poisson.proba2],
        infos: { source: secours ? "secours" : "principale", promus: newcomers ? newcomers.size : 0, cornersMatchs: model.cornersMatchs || 0, publie: false } };
    });
  }

  // Suivi expérimental M7X (5 grands championnats, non affiché) : calculé après tout le reste, ne touche à rien de publié.
  // Enregistré seulement quand l'historique des xG est complet ; couverture et fraîcheur notées sur chaque ligne.
  async function suiviX() {
    try {
      if (secours || !m7fin) return { entries: [], raison: "source de secours ou sans corners" };
      const { rows, complet } = await xgRows(env, leagueId, season);
      if (!complet) return { entries: [], raison: "historique des xG en cours de remplissage" };
      // M7C : liaison stricte des xG (table explicite, équipes de la saison en cours et précédente)
      const { m } = LIAISON_STRICTE ? linkStrict(rows, finishedAll, buildTable(EQUIPES[leagueId] || {}, { ...(prev?.teams || {}), ...(cur.teams || {}) }, "xg").table, now) : matchCorners(rows, finishedAll);
      const xg = {}; let last = 0;
      for (const f of finishedAll) { const x = m[f.id]; if (x && x[0] !== null && x[1] !== null) { xg[f.id] = x; if (f.ts > last) last = f.ts; } }
      const n = Object.keys(xg).length, couverture = finishedAll.length ? n / finishedAll.length : 0;
      const modelX = { ...computeTeamRatings(blendXg(finishedAll, m7fin, xg), { newcomers }), elo: model.elo };
      const targets = [...upcoming, ...allUpcoming.slice(upcoming.length).filter((u) => u.ts <= now + 7 * 86400000)];
      const infos = { couverture: Math.round(couverture * 1000) / 1000, xg: n, matchs: finishedAll.length, dernierXg: last ? new Date(last).toISOString().slice(0, 10) : null, promus: newcomers ? newcomers.size : 0, cornersMatchs: model.cornersMatchs || 0 };
      return { entries: targets.map((u) => { const p = calculate_match_prediction(u, { model: modelX, leagueId, season, domestic, national, cupElo, eloMix: !lg.cup && !lg.national });
        return { match: p.matchId, ts: Date.parse(p.date), dom: p.teams.domicile.name, ext: p.teams.exterieur.name, m7x: [p.poisson.proba1, p.poisson.probaN, p.poisson.proba2], infos }; }) };
    } catch (e) { return { entries: [], erreur: String(e.message).slice(0, 160) }; }
  }

  // Variantes cachées (M7-40…) : mêmes matchs passés que M7, autre fenêtre ; calculées après tout le reste
  function suiviV() {
    try {
      const targets = [...upcoming, ...allUpcoming.slice(upcoming.length).filter((u) => u.ts <= now + 7 * 86400000)];
      const out = [];
      for (const [variante, v] of Object.entries(SUIVI_V)) {
        const mv = { ...withWindow(v.windowMatches, () => computeTeamRatings(m7fin || finishedAll, { newcomers })), elo: model.elo };
        const infos = { fenetre: v.windowMatches, source: secours ? "secours" : "principale", promus: newcomers ? newcomers.size : 0, cornersMatchs: model.cornersMatchs || 0 };
        for (const u of targets) {
          const p = calculate_match_prediction(u, { model: mv, leagueId, season, domestic, national, eloMix: !lg.cup && !lg.national });
          out.push({ variante, match: p.matchId, ts: Date.parse(p.date), dom: p.teams.domicile.name, ext: p.teams.exterieur.name, p: [p.poisson.proba1, p.poisson.probaN, p.poisson.proba2], infos });
        }
      }
      return { entries: out };
    } catch (e) { return { entries: [], erreur: String(e.message).slice(0, 160) }; }
  }

  return {
    success: true,
    leagueId,
    season,
    count: predictions.length,
    modele: {
      version: VERSION,
      matchsAnalyses: model.matchesAnalysed,
      moyenneButsDom: r3(model.avgHome),
      moyenneButsExt: r3(model.avgAway),
      donneesMisesAJour: new Date(cur.updatedAt).toISOString(),
      source: secours ? "secours" : "principale",
      ...(domesticStatus.length ? { championnatsUtilises: domesticStatus } : {}),
      ...(national ? { selections: { notesAu: national.asOf, inconnues: [...national.unknown] } } : {}),
    },
    classement: table.map((r) => ({ rang: r.rang, id: r.id, nom: names[r.id]?.[0] || r.id, logo: names[r.id]?.[1] || null, joues: r.j, v: r.v, n: r.n, d: r.d, bp: r.bp, bc: r.bc, diff: r.diff, points: r.pts })),
    predictions,
    ...(model0 ? { _suivi: [...suivi, ...suiviExtra()] } : {}),
    ...(model0 && SUIVI_X && XGX_LEAGUES[leagueId] ? { _suiviX: await suiviX() } : {}),
    ...(model0 ? { _suiviV: suiviV() } : {}),
  };
}

// ---------- Archive (pronostics figés au coup d'envoi) ----------
// Entrée : { id, ts, h:[nom, logo], a:[nom, logo], p:[p1,pN,p2], o25, btts, l:[lD,lE], src }
// Mise à jour tant que le match n'a pas commencé ; ensuite plus jamais modifiée.
const ARCHIVE_DAYS = 120;
export function mergeArchive(archive, result, now) {
  const out = { ...(archive || {}) };
  for (const p of result.predictions) {
    const ts = Date.parse(p.date);
    if (ts <= now) continue; // déjà commencé : figé
    out[p.matchId] = {
      id: p.matchId, ts,
      h: [p.teams.domicile.name, p.teams.domicile.logo], a: [p.teams.exterieur.name, p.teams.exterieur.logo],
      p: [p.poisson.proba1, p.poisson.probaN, p.poisson.proba2], o25: p.poisson.probaOver25, btts: p.poisson.probaBTTS,
      l: [p.lambdas.lambdaDom, p.lambdas.lambdaExt], src: p.source,
    };
  }
  for (const [id, e] of Object.entries(out)) if (now - e.ts > ARCHIVE_DAYS * 86400000) delete out[id];
  return out;
}

// ---------- Verdict ----------
const pick1N2 = (p) => (p[0] >= p[1] && p[0] >= p[2] ? "1" : p[2] >= p[1] ? "2" : "N");
// « Favori ou nul » (choix de Kay, 6/12/2026) : sur un duel serré (moins de 8 points entre les deux victoires,
// même règle que le badge « Duel serré » du site), le site annonce « favori ou nul » au lieu d'un vainqueur sec,
// et le Verdict juge ce match là-dessus. Affichage seulement : les probabilités du moteur ne changent pas.
// Ne s'applique qu'aux matchs dont le coup d'envoi suit la mise en ligne (pas de réécriture du passé).
export const SERRE = 0.08;
export const FAV_OU_NUL_DEPUIS = Date.parse("2026-12-07T09:00:00Z");
export const favOuNul = (p) => (Math.abs(p[0] - p[2]) < SERRE ? (p[0] >= p[2] ? { choix: "1X", proba: p[0] + p[1] } : { choix: "X2", proba: p[2] + p[1] }) : null);
const dcOf = (p) => [["1X", p[0] + p[1]], ["X2", p[1] + p[2]], ["12", p[0] + p[2]]].sort((x, y) => y[1] - x[1])[0][0];

export async function buildVerdict(env, leagueIds, season, now = Date.now(), days = 30, fonDepuis = FAV_OU_NUL_DEPUIS, limit = 60) {
  const out = [];
  // 15/12/2026 : toutes les compétitions lues en même temps (avant : l'une après l'autre, 6 à 10 s au premier affichage)
  const loaded = await Promise.all(leagueIds.map(async (id) => {
    const lg = LEAGUES[id];
    if (!lg) return null;
    const archive = await kvGet(env, archiveKey(id, season));
    if (!archive) return null;
    const [lr, ...datas] = await Promise.all([usesClubLogos(lg) ? kvGet(env, logoKey(id)) : null, ...[lg.src, lg.backup].filter(Boolean).map((s) => kvGet(env, srcKey(s, season)))]);
    return { id, lg, archive, lmap: lr?.m || null, datas };
  }));
  for (const L of loaded) {
    if (!L) continue;
    const { id, lg, archive, lmap, datas } = L;
    const scores = new Map();
    for (const data of datas) {
      for (const f of data?.finished || []) scores.set(String(f[0]), [f[3], f[4], f[6] === "aet"]);
    }
    for (const e of Object.values(archive)) {
      const sc = scores.get(String(e.id));
      if (!sc || now - e.ts > days * 86400000) continue;
      const [hg, ag, aet] = sc;
      const res = res1N2(hg, ag, aet);
      const resDC = res === "N" ? "X" : res; // les doubles chances s'écrivent avec « X » pour le nul (1X, X2, 12)
      const prono = pick1N2(e.p), dc = dcOf(e.p);
      const fon = e.ts >= fonDepuis ? favOuNul(e.p) : null;
      out.push({
        matchId: e.id, leagueId: id, competition: lg.name, date: new Date(e.ts).toISOString(),
        domicile: { nom: e.h[0], logo: (lg.national && flagUrl(e.h[0])) || e.h[1] || (lmap && clubLogo(lmap, e.h[0])) || null }, exterieur: { nom: e.a[0], logo: (lg.national && flagUrl(e.a[0])) || e.a[1] || (lmap && clubLogo(lmap, e.a[0])) || null }, // pronostics figés avant les drapeaux : on les remet
        score: { dom: hg, ext: ag },
        moteur: { prono, proba: e.p[prono === "1" ? 0 : prono === "N" ? 1 : 2], doubleChance: dc, plus25: e.o25, ...(fon && { favOuNul: fon.choix, probaFavOuNul: Math.round(fon.proba * 1000) / 1000 }) },
        juste: { "1N2": prono === res, doubleChance: dc.includes(resDC), plusMoins25: (e.o25 >= 0.5) === (hg + ag > 2.5), ...(fon && { favOuNul: fon.choix.includes(resDC) }) },
        brier: ["1", "N", "2"].reduce((s, k, i) => s + (e.p[i] - (k === res ? 1 : 0)) ** 2, 0),
      });
    }
  }
  out.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const n = out.length, pct = (k) => (n ? Math.round((100 * out.filter((x) => x.juste[k]).length) / n) : null);
  // Erreur de Brier : 0 = parfait, 0,667 = « un tiers partout ». Plus c'est bas, mieux c'est.
  const brier = n ? Math.round((1000 * out.reduce((s, x) => s + x.brier, 0)) / n) / 1000 : null;
  for (const x of out) delete x.brier;
  return { success: true, periodeJours: days, bilan: { matchs: n, "1N2": pct("1N2"), doubleChance: pct("doubleChance"), plusMoins25: pct("plusMoins25"), brier }, matchs: out.slice(0, limit) };
}

// ---------- Face-à-face (depuis les données stockées, aucun appel API) ----------
// Les 5 derniers matchs entre les deux équipes (bruts : identifiant, source, équipes, score, date)
export function meetings(list, teamDomId, teamExtId) {
  const seen = new Set();
  return list
    .filter((f) => (f.homeId === teamDomId && f.awayId === teamExtId) || (f.homeId === teamExtId && f.awayId === teamDomId))
    .sort((a, b) => b.ts - a.ts)
    .filter((f) => { const k = `${f.ts}-${f.hg}-${f.ag}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, 5);
}

function orient(list, teamDomId, teamExtId, names) {
  return meetings(list, teamDomId, teamExtId)
    .map((f) => {
      const domAtHome = f.homeId === teamDomId;
      const sd = domAtHome ? f.hg : f.ag, se = domAtHome ? f.ag : f.hg;
      return {
        date: new Date(f.ts).toISOString().slice(0, 10),
        scoreDom: sd, scoreExt: se,
        vainqueur: sd > se ? "domicile" : sd < se ? "exterieur" : "nul",
        lieu: domAtHome ? "domicile" : "exterieur",
        equipeDomicile: names?.[f.homeId]?.[0] || null,
        equipeExterieur: names?.[f.awayId]?.[0] || null,
        butsDomicile: f.hg, butsExterieur: f.ag,
        cle: h2hMatchKey(f), // pour retrouver cartons, fautes, hors-jeu et corners (h2hstats.js) ; retiré avant l'envoi au site
      };
    });
}

// Identifiant d'un match passé, unique tous fournisseurs confondus (« fd:123 », « espn:740725 », « sp:9 »)
export const h2hMatchKey = (f) => `${String(f.src || "").split(":")[0]}:${f.id}`;

// Tous les matchs terminés utiles au face-à-face d'une compétition (memo : lectures partagées entre plusieurs matchs)
export async function h2hPool(env, { source, leagueId }, season, memo = null) {
  const provider = source === "football-data" ? "fd:" : source === "sportapi" ? "sp:" : "espn:";
  const keys = new Set();
  // Économie de quota : seulement les données de la compétition du match (2 à 11 lectures au lieu de 40)
  const leagues = leagueId && LEAGUES[leagueId] ? [LEAGUES[leagueId]] : Object.values(LEAGUES);
  for (const lg of leagues) {
    for (const s of [lg.src, lg.backup].filter((x) => x && x.startsWith(provider))) {
      keys.add(srcKey(s, season)); if (!lg.cup) keys.add(srcKey(s, season - 1));
    }
    for (const d of (lg.domestic || []).filter((x) => x.startsWith(provider))) keys.add(srcKey(d, season));
  }
  const read = (k) => { if (!memo) return kvGet(env, k); if (!memo.has(k)) memo.set(k, kvGet(env, k)); return memo.get(k); };
  const srcs = (await Promise.all([...keys].map(read))).filter(Boolean);
  const all = [], names = {};
  for (const s of srcs) { for (const f of toFinished(s)) all.push({ ...f, src: s.src }); Object.assign(names, s.teams); }
  return { all, names };
}

export async function getH2H(env, { source, teamDomId, teamExtId, leagueId }, season) {
  const { all, names } = await h2hPool(env, { source, leagueId }, season);
  return { h2h: orient(all, String(teamDomId), String(teamExtId), names) };
}
