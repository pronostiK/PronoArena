// ============================================================
// DUEL PRONO — Robot autonome (déclenché toutes les 10 minutes)
// À chaque passage : met à jour les sources les plus "en retard",
// puis recalcule les pronostics des compétitions concernées.
// ============================================================
import { currentSeason, robotSources, leaguesUsing } from "./config.js";
import { kvGet, srcKey, kvPutIfChanged, refreshSource, resetEspnBudget, espnBudgetLeft, takeEspnCall, giveBackEspnCalls, ESPN_RECENT_DAYS, ESPN_EXTRA_DAYS, refreshSportapi, resetSpBudget, spBudgetLeft } from "./sources.js";
import { buildLeague, predsKey, archiveKey, mergeArchive, INDEX_KEY, buildUpcoming, allKey } from "./build.js";
import { lastEvents, refreshOneCompo } from "./compos.js";
import { gradePicks, cleanArena, sourcesToGrade } from "./arena.js";
import { refreshXg } from "./xg.js";
import { refreshXgBz, passCalls } from "./xgbz.js";
import { refreshAbsents, bzPaused } from "./absents.js";
import { refreshClubLogos, usesClubLogos, logoKey, clubLogo, cupFillsLogos } from "./clublogos.js";
import { refreshSeed } from "./nations.js";
import { refreshH2HStats, h2hStatsStatus } from "./h2hstats.js";
import { refreshCorners, cornersStatus, liaisonComplete, LIAISON_STRICTE } from "./corners.js";
import { logSuivi, logSuiviX, logSuiviV, SUIVI_LEAGUES } from "./suivi.js";
import { refreshXgHist, xgHistStatus } from "./xghist.js";
import { LEAGUES, BACKUP_AFTER_MS } from "./config.js";
import { CUP_ELO_SEED } from "./elo-cup-seed.js";
import { CUP_ELO_SEED_EURO } from "./elo-cup-seed-euro.js";

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
let MAX_PER_RUN = 4; // 3 jusqu'au 07/12/2026 (offre gratuite : 50 appels sortants par exécution) ; 4 avec Workers Paid, pour la 2. Bundesliga et LaLiga 2 (test/lab/charge/RESULTAT-CHARGE.md)
export function _setMaxPerRun(n) { MAX_PER_RUN = n; } // simulateur seulement (test/lab/charge/charge-robot.mjs)

// Délai souhaité entre deux mises à jour d'une source
function targetDelay(meta, kind, now, quiet = false) {
  // Saison précédente en erreur : revue dans 7 jours. Sauf un refus passager (403 / 429) en plein remplissage : revue dans 30 min
  // (la pause ESPN protège déjà la source) ; sinon la saison restait à moitié chargée une semaine (2. Bundesliga, 08/12/2026).
  if (meta?.error) return kind === "history" && !(meta.complete === false && /\[(403|429)\]/.test(meta.error)) ? 7 * DAY : 30 * MIN;
  if (!meta || meta.complete === false) return 0;            // saison en cours de remplissage
  if (kind === "history") return 30 * DAY;                    // saison terminée : quasi figée
  if (quiet) return 6 * HOUR;                                 // championnat non affiché (force des clubs en coupe) : pas de direct
  if (meta.live || (meta.nextTs && meta.nextTs < now + 30 * MIN && meta.nextTs > now - 3 * HOUR)) return 15 * MIN; // match en cours / imminent
  if (meta.nextTs && meta.nextTs < now + DAY) return HOUR;    // match dans les 24 h
  return 3 * HOUR;
}

export function pickDue(sources, index, now, waiting = new Set()) {
  return sources
    .map((s) => {
      const k = `${s.src}@${s.season}`, meta = index[k];
      const overdue = (now - (meta?.updatedAt || 0)) - targetDelay(meta, s.kind, now, s.quiet);
      // priorité : match en cours ou imminent > saison en cours > historique
      // Pronostics de joueurs qui attendent leur score : la source de ce championnat est relue toutes les 15 min au plus,
      // même si d'autres championnats en direct occupent les places (sinon elle peut rester sans mise à jour pendant des heures)
      const grading = s.kind === "live" && waiting.has(k) && (now - (meta?.updatedAt || 0)) >= 15 * MIN;
      const urgent = grading || (s.kind === "live" && targetDelay(meta, s.kind, now, s.quiet) === 15 * MIN);
      // Premier chargement : les compétitions affichées passent avant les sources de secours
      const first = s.main && !meta?.error && (!meta || meta.complete === false);
      // SportAPI : le chargement de l'historique (saison précédente) passe avant tout, même avant les matchs en direct,
      // sinon il reste bloqué les soirs de matchs et la compétition n'est jamais publiée. Coût : 15 appels par passage, pendant ~4 h.
      const fill = s.src.startsWith("sp:") && !meta?.error && (!meta || meta.complete === false);
      // Les sources ESPN / football-data en direct sont revues à chaque passage ; SportAPI (quota d'appels par jour) toutes les 15 min seulement
      const dueNow = overdue >= 0 || grading || (urgent && !s.src.startsWith("sp:"));
      return { ...s, k, urgent, dueNow, overdue: overdue + (s.kind === "live" ? 1 : 0) + (urgent ? 1e13 : 0) + (grading ? 2e13 : 0) + (first && overdue >= 0 ? 1e12 : 0) + (fill ? 1e14 : 0) };
    })
    .filter((s) => s.dueNow)
    .sort((a, b) => b.overdue - a.overdue);
}

export async function saveLeague(env, leagueId, season, now, index = null) {
  const result = await buildLeague(env, leagueId, season, now, index);
  if (!result) return false;
  // Suivi M0 / M7 : journal à part (base D1), jamais stocké avec les pronostics ; une erreur ici ne bloque jamais le robot
  const suivi = result._suivi;
  delete result._suivi;
  if (suivi) {
    try {
      const n = await logSuivi(env, leagueId, suivi, now);
      if (index) index._suivi = { ...(index._suivi || {}), [leagueId]: { at: now, lignes: n } };
    } catch (e) { if (index) index._suiviErreur = `${new Date(now).toISOString()} ${leagueId} : ${e.message}`; }
  }
  // Suivi expérimental M7X : journal séparé, après M0 / M7 ; une erreur ici ne bloque ni M0 / M7 ni le robot
  const sx = result._suiviX;
  delete result._suiviX;
  if (sx) {
    try {
      const n = await logSuiviX(env, leagueId, sx.entries, now);
      if (index) index._suiviX = { ...(index._suiviX || {}), [leagueId]: { at: now, lignes: n, ...(sx.entries[0] ? { couverture: sx.entries[0].infos.couverture, dernierXg: sx.entries[0].infos.dernierXg } : {}), ...(sx.raison ? { attente: sx.raison } : {}), ...(sx.erreur ? { erreur: sx.erreur } : {}) } };
    } catch (e) { if (index) index._suiviXErreur = `${new Date(now).toISOString()} ${leagueId} : ${e.message}`; }
  }
  // Variantes cachées (M7-40…) : journal séparé, après tout le reste
  const sv = result._suiviV;
  delete result._suiviV;
  if (sv) {
    try {
      const n = await logSuiviV(env, leagueId, sv.entries, now);
      if (index) index._suiviV = { ...(index._suiviV || {}), [leagueId]: { at: now, lignes: n, ...(sv.erreur ? { erreur: sv.erreur } : {}) } };
    } catch (e) { if (index) index._suiviVErreur = `${new Date(now).toISOString()} ${leagueId} : ${e.message}`; }
  }
  if (index) {
    index[`count:${leagueId}`] = result.count; // pour /leagues, sans relire les pronostics
    if (result.modele?.selections) index[`selections:${leagueId}`] = result.modele.selections; // pour /status
    index[`teams:${leagueId}`] = [...new Set(result.predictions.flatMap((p) => [p.teams.domicile.id, p.teams.exterieur.id]))]; // pour les compositions
  }
  const key = predsKey(leagueId, season);
  const old = await env.PRONO_CACHE.get(key);
  const strip = (o) => JSON.stringify({ p: o.predictions, c: o.classement, m: o.modele?.matchsAnalyses, s: o.modele?.source });
  if (old && strip(JSON.parse(old)) === strip(result)) return false;
  await env.PRONO_CACHE.put(key, JSON.stringify(result));
  // Archive pour le Verdict : chaque pronostic est figé au coup d'envoi
  const aKey = archiveKey(leagueId, season);
  const prevArchive = JSON.parse((await env.PRONO_CACHE.get(aKey)) || "{}");
  const next = mergeArchive(prevArchive, result, now);
  if (JSON.stringify(next) !== JSON.stringify(prevArchive)) await env.PRONO_CACHE.put(aKey, JSON.stringify(next));
  return true;
}

// Jours de nombreux matchs : les matchs en direct prenaient toutes les places du passage, et les autres sources
// n'étaient plus relues pendant 10 à 12 h (vu le 13/12/2026 : Arabie saoudite, Ligue 2, Turquie en erreur sans nouvel essai).
// Si toutes les places vont aux matchs en direct, une place de plus pour la source oubliée depuis le plus longtemps (au-delà de 4 h).
export function withStarved(due, all, index, now) {
  if (!due.length || !due.every((x) => x.urgent)) return due;
  const late = all
    .filter((x) => !x.urgent && !due.includes(x) && now - (index[x.k]?.updatedAt || 0) > 4 * HOUR)
    .sort((a, b) => (index[a.k]?.updatedAt || 0) - (index[b.k]?.updatedAt || 0))[0];
  return late ? [...due, late] : due;
}

export async function runRobot(env, now = Date.now()) {
  const season = currentSeason(new Date(now));
  const index = (await kvGet(env, INDEX_KEY)) || {};
  const report = [];
  resetEspnBudget();
  resetSpBudget();
  // ESPN refuse parfois les appels (403 / 429) : on arrête tout de suite et on attend avant de réessayer,
  // de plus en plus longtemps (30 min, 1 h, 2 h, 4 h), au lieu d'insister et d'aggraver le blocage.
  let espnPaused = (index._espnPause?.until || 0) > now;
  if (espnPaused) report.push(`ESPN en pause jusqu'à ${new Date(index._espnPause.until).toISOString()} (${index._espnPause.raison})`);
  const pauseEspn = (raison) => {
    const n = (index._espnPause?.n || 0) + 1;
    index._espnPause = { n, until: now + Math.min(30 * MIN * 2 ** (n - 1), 4 * HOUR), raison };
    espnPaused = true;
  };
  const refused = (e) => /\[(403|429)\]/.test(String(e?.message || e));
  // Compositions : une équipe par passage (prend une des 3 places du passage s'il y a du travail)
  let compoDone = false;
  // Pas de composition tant que des données manquent (remplissage) ou qu'un match se joue
  const waiting = await sourcesToGrade(env, now).catch(() => new Set());
  const pending = pickDue(robotSources(season), index, now, waiting);
  // (un match SportAPI en cours ne bloque pas les compositions : ses appels sont comptés à part et peu nombreux)
  // 15/12/2026 : une coupe nationale ou une division inférieure qui se remplit ne bloque plus les compositions de tout le site
  // (elles n'en ont pas besoin ; avant, l'ajout des coupes avait arrêté toutes les compositions pendant des heures)
  const side = (x) => x.quiet || Object.values(LEAGUES).some((l) => l.src === x.src && l.needDomestic);
  const busy = pending.some((x) => (x.urgent && !x.src.startsWith("sp:")) || (!side(x) && (!index[x.k] || index[x.k].complete === false)));
  if (!busy && !espnPaused) try { const r = await refreshOneCompo(env, index, season, now); if (r) { report.push(r); compoDone = true; } }
  catch (e) { report.push(`compositions : ERREUR ${e.message}`); compoDone = true; if (refused(e)) pauseEspn("compositions refusées"); }
  // xG (Soccer Data, affichage seulement) : quelques appels par passage, plafonnés par jour
  { const r = await refreshXg(env, now); if (r) report.push(r); }
  // Absents connus (Bzzoiro, affichage seulement) : une rafale de 12 appels par heure au plus ;
  // pendant ce passage-là, les xG Bzzoiro sont sautés (même nombre d'appels sortants qu'un passage normal)
  // Un refus de Bzzoiro (absents ou xG) met les deux en pause
  if (!(await bzPaused(env, now))) {
    let absDone = false;
    try { const r = await refreshAbsents(env, index, now); if (r) { report.push(r); absDone = true; } }
    catch (e) { report.push(`absents : ERREUR ${e.message}`); absDone = true; }
    // xG (Bzzoiro, affichage seulement, en parallèle de Soccer Data) : 10 appels par passage au plus
    if (!absDone) {
      const r = await refreshXgBz(env, now); if (r) report.push(r);
      // Historique des xG pour le suivi M7X : avec les appels que l'affichage n'a pas utilisés (10 par passage en tout, comme avant)
      try { const h = await refreshXgHist(env, now, 10 - passCalls); if (h) report.push(h); } catch (e) { report.push(`xG historique : ERREUR ${e.message}`); }
    }
  }
  const logosRes = await refreshClubLogos(env, now); // coupes ESPN : { msg, rebuild } ; autres : texte
  if (logosRes) report.push(logosRes.msg ?? logosRes);
  // Matchs en cours : jusqu'à 6 compétitions par passage (mises à jour éclair, légères)
  // SportAPI : un seul appel alimente toutes ses compétitions d'une saison, donc une seule place par saison
  const spSeen = new Set();
  const all = pickDue(robotSources(season), index, now, waiting).filter((x) => !x.src.startsWith("sp:") || (!spSeen.has(x.season) && spSeen.add(x.season)));
  const nUrgent = all.filter((x) => x.urgent).length;
  const due = withStarved(all.slice(0, Math.max(MAX_PER_RUN - (compoDone ? 1 : 0), Math.min(6, nUrgent))), all, index, now);
  const toRebuild = new Set();
  if (logosRes?.rebuild) toRebuild.add(logosRes.rebuild); // nouveaux écussons de coupe : pronostics recalculés

  const ready = (id) => {
    const lg = LEAGUES[id];
    if (!lg.src.startsWith("sp:")) return true;
    return [`${lg.src}@${season}`, ...(lg.cup ? [] : [`${lg.src}@${season - 1}`])].every((k) => index[k]?.complete && !index[k]?.error);
  };
  // Après une mise à jour réussie d'une source : état dans l'index et compétitions à recalculer
  const afterOk = async (s, data, changed) => {
    const next = (data.upcoming || []).map((u) => u[3]).filter((t) => t > now - 3 * 3600000).sort((a, b) => a - b)[0] || null;
    const live = (data.upcoming || []).some((u) => /IN_PLAY|PAUSED|LIVE|IN_PROGRESS|HALFTIME|FIRST_HALF|SECOND_HALF/.test(u[4]));
    index[s.k] = { updatedAt: now, lastOk: now, complete: data.complete, nextTs: next, live, finished: data.finished.length, upcoming: data.upcoming.length, changed };
    // Sources ESPN : dernier match de chaque équipe et noms (pour les compositions). Pas les coupes nationales : les grands clubs y
    // font tourner leur effectif, la compo d'un match de coupe annoncerait une équipe bis pour le match de championnat suivant
    if (s.kind === "live" && !s.quiet && s.src.startsWith("espn:") && !Object.values(LEAGUES).some((l) => l.src === s.src && l.needDomestic)) {
      index[`last:${s.k}`] = lastEvents(data);
      index[`names:${s.src.slice(5)}`] = Object.fromEntries(Object.entries(data.teams).map(([id, t]) => [id, t[0]]));
    }
    // Saison en cours OU saison précédente : les pronostics qui en dépendent sont recalculés
    // (pendant le remplissage, on attend que les données soient complètes : économise les écritures)
    for (const id of leaguesUsing(s.src)) {
      if (!ready(id)) continue; // SportAPI : « tout ou rien », on ne publie une compétition que lorsque ses saisons sont entièrement chargées
      const missing = s.kind === "live" && !(await env.PRONO_CACHE.get(predsKey(id, season)));
      if ((changed && data.complete !== false) || missing) toRebuild.add(id);
    }
    report.push(`${s.k}: ok (${data.finished.length} terminés, ${data.upcoming.length} à venir${changed ? ", mis à jour" : ""})`);
  };
  const afterError = (s, e) => {
    index[s.k] = { ...(index[s.k] || {}), updatedAt: now, error: String(e.message || e) };
    // Source en panne : on revérifie les compétitions concernées (bascule sur le secours si besoin)
    if (s.kind === "live") for (const id of leaguesUsing(s.src)) toRebuild.add(id);
    report.push(`${s.k}: ERREUR ${e.message}`);
  };

  // Cartons, fautes, hors-jeu et corners des anciens face-à-face (ESPN, h2hstats.js). D'habitude : avec ce qui reste du budget ESPN
  // après les sources. Mais pendant le remplissage d'une compétition ESPN, celui-ci prend tout le budget et la collecte n'avançait plus
  // (vu le 19/11/2026 : 6 matchs en 2 h) ; dans ce cas, 4 appels sont mis de côté avant les sources. Jamais pendant une pause ESPN
  // ni quand un match ESPN se joue. Le total d'appels ESPN par passage ne change pas (30 au plus).
  const h2hOk = !espnPaused && !due.some((x) => x.urgent && x.src.startsWith("espn:"));
  const espnFilling = due.some((x) => x.src.startsWith("espn:") && (!index[x.k] || index[x.k].complete === false));
  let h2hReserve = 0;
  if (h2hOk && espnFilling) while (h2hReserve < 4 && takeEspnCall()) h2hReserve++;

  for (const s of due) {
    if (s.src.startsWith("sp:")) {
      // SportAPI : toutes les sources "sp:" de cette saison sont mises à jour ensemble
      const group = robotSources(season).filter((x) => x.src.startsWith("sp:") && x.season === s.season);
      if (spBudgetLeft() <= 0) { report.push(`${s.k}: reporté (budget du passage)`); continue; }
      try {
        const res = await refreshSportapi(env, group.map((x) => x.src), s.season, now, spBudgetLeft());
        for (const g of group) await afterOk(g.kind ? { ...g, k: `${g.src}@${g.season}` } : g, res[g.src].data, res[g.src].changed);
      } catch (e) { for (const g of group) afterError({ ...g, k: `${g.src}@${g.season}` }, e); }
      continue;
    }
    // ESPN : un appel par jour ; on garde la mise à jour dans le budget du passage
    let extra = ESPN_EXTRA_DAYS;
    if (s.src.startsWith("espn:") && espnPaused) continue; // on ne touche pas à ESPN pendant la pause
    if (s.src.startsWith("espn:")) {
      const left = espnBudgetLeft() - (s.kind === "live" ? ESPN_RECENT_DAYS : 0);
      if (left < (s.kind === "live" ? 0 : 1)) { report.push(`${s.k}: reporté (budget du passage)`); continue; }
      const filling = !index[s.k] || index[s.k].complete === false;
      extra = filling ? left : Math.min(ESPN_EXTRA_DAYS, left); // remplissage : tout le budget du passage
    }
    try {
      const { changed, data } = await refreshSource(env, s.src, s.season, now, extra);
      await afterOk(s, data, changed);
      if (s.src.startsWith("espn:")) delete index._espnPause; // ESPN répond de nouveau
    } catch (e) {
      afterError(s, e);
      if (s.src.startsWith("espn:") && refused(e)) pauseEspn(String(e.message));
    }
  }

  giveBackEspnCalls(h2hReserve);
  const h2hCalls = h2hReserve ? Math.min(4, espnBudgetLeft()) : espnBudgetLeft() >= 6 ? Math.min(4, espnBudgetLeft() - 2) : 0;
  if (h2hOk && !espnPaused && h2hCalls > 0) {
    try { const r = await refreshH2HStats(env, season, now, h2hCalls); if (r) report.push(r); }
    catch (e) { report.push(`face-à-face (cartons, fautes…) : ERREUR ${e.message}`); if (refused(e)) pauseEspn(String(e.message)); }
  }

  // Corners des matchs passés (football-data.co.uk) : un fichier par passage au plus ; recalcul du championnat si nouveaux corners
  try { const r = await refreshCorners(env, index, season, now); if (r) { report.push(typeof r === "string" ? r : r.report); if (r.changed) toRebuild.add(r.leagueId); } }
  catch (e) { report.push(`corners : ERREUR ${e.message}`); }

  // Changement de méthode pour les sélections : leurs pronostics sont recalculés une fois, sans attendre de nouvelles données
  // Nouveaux réglages du modèle (12/11/2026) puis rang dans le groupe pour les sélections (12/11/2026, rév. 3) : toutes les compétitions sont recalculées une fois
  if (index._modelRev !== 15) { index._modelRev = 15; for (const [id, lg] of Object.entries(LEAGUES)) if (lg.robot !== false) toRebuild.add(Number(id)); }
  // Suivi M0 / M7 : un recalcul unique des 9 championnats pour que chaque match à venir ait sa première ligne (même moteur)
  if (index._suiviRev !== 1) { index._suiviRev = 1; for (const id of SUIVI_LEAGUES) if (LEAGUES[id]?.robot !== false) toRebuild.add(id); }
  // M7C : dès que TOUS les fichiers de corners sont relus avec la liaison stricte, recalcul unique des 9 championnats.
  // Ce moment (index._m7cDepart) est le départ de l'évaluation M0/M7C : les lignes antérieures sont une transition, non comptée.
  if (LIAISON_STRICTE && !index._m7cDepart && liaisonComplete(index, season)) { index._m7cDepart = now; for (const id of SUIVI_LEAGUES) if (LEAGUES[id]?.robot !== false) toRebuild.add(id); }
  if (!LIAISON_STRICTE && index._m7cDepart) { index._m7cRetour = now; delete index._m7cDepart; }
  // Elo commun de la C1 : nouveau fichier (rafraîchi chaque lundi par .github/workflows/elo-c1.yml) = recalcul unique des compétitions concernées
  // 10/12/2026 : promus activés pour la Belgique (144) = un recalcul unique
  if (index._promusBel !== 1) { index._promusBel = 1; toRebuild.add(144); }
  if (index._classementRev !== 1) { index._classementRev = 1; for (const [id, lg] of Object.entries(LEAGUES)) if ((lg.cup || lg.national) && lg.robot !== false) toRebuild.add(Number(id)); } // 13/12/2026 : onglet Classement (championnat des clubs, groupe des sélections)
  if (index._div2Rev !== 1) { index._div2Rev = 1; for (const id of [79, 136, 141]) toRebuild.add(id); } // 11/12/2026 : réglages propres des 2es divisions
  if (index._publieRev !== 1) { index._publieRev = 1; for (const [id, lg] of Object.entries(LEAGUES)) if (lg.robot !== false) toRebuild.add(Number(id)); } // 29/12/2026 : plus de 10 matchs publiés
  if (index._cdfPrudenceRev !== 1) { index._cdfPrudenceRev = 1; toRebuild.add(66); } // 22/12/2026 : Coupe de France sans prudence
  if (index._coupeTourRev !== 1) { index._coupeTourRev = 1; for (const [id, lg] of Object.entries(LEAGUES)) if (lg.needDomestic && lg.robot !== false) toRebuild.add(Number(id)); } // 18/12/2026 : coupes nationales, tour complet publié
  if (index._promusBra !== 1) { index._promusBra = 1; toRebuild.add(71); } // 11/12/2026 : promus activés pour le Brésil
  const cupEloRev = `${CUP_ELO_SEED.asOf}:${CUP_ELO_SEED_EURO.asOf}:noms1`; // « noms1 » : correspondances de noms du 10/12/2026 (Bayern, Sporting, Slavia)
  if (index._cupEloAsOf !== cupEloRev) { index._cupEloAsOf = cupEloRev; for (const [id, lg] of Object.entries(LEAGUES)) if (lg.cupElo && lg.robot !== false) toRebuild.add(Number(id)); }
  if (index._natRev !== 2) { index._natRev = 2; for (const [id, lg] of Object.entries(LEAGUES)) if (lg.national && lg.robot !== false) toRebuild.add(Number(id)); }
  // Sélections : notes Elo rafraîchies une fois par semaine (tous les matchs internationaux)
  if (now - (index._nationsAt || 0) > 7 * DAY) {
    index._nationsAt = now;
    try { if (await refreshSeed(env)) { report.push("sélections : notes Elo mises à jour"); for (const [id, lg] of Object.entries(LEAGUES)) if (lg.national && lg.robot !== false) toRebuild.add(Number(id)); } }
    catch (e) { report.push(`sélections : ERREUR ${e.message}`); }
  }

  // Bascule sur la source de secours dès les 12 h de panne passées (et retour à la normale), sans attendre
  // que la source en panne soit réessayée : les jours chargés, la file d'attente peut la repousser de plusieurs heures
  for (const [id, lg] of Object.entries(LEAGUES)) {
    if (!lg.backup || lg.robot === false) continue;
    const m = index[`${lg.src}@${season}`], broken = !!(m?.error && now - (m.lastOk || 0) > BACKUP_AFTER_MS);
    if (broken !== !!index[`bk:${id}`]) { if (broken) index[`bk:${id}`] = 1; else delete index[`bk:${id}`]; toRebuild.add(Number(id)); }
  }

  for (const id of toRebuild) {
    try { if (await saveLeague(env, id, season, now, index)) report.push(`pronostics ${id}: recalculés`); }
    catch (e) { report.push(`pronostics ${id}: ERREUR ${e.message}`); }
  }

  // Page d'accueil : tous les matchs à venir + date du prochain match de chaque compétition
  try {
    const up = await buildUpcoming(env, season, now, index._free);
    if (up.gratuits.ids.length) index._free = up.gratuits; // les 2 matchs offerts du jour, figés jusqu'à minuit
    for (const k of Object.keys(index)) if (k.startsWith("next:")) delete index[k];
    for (const [id, ts] of Object.entries(up.prochains)) index[`next:${id}`] = ts;
    await kvPutIfChanged(env, allKey(season), up);
  } catch (e) { report.push(`accueil : ERREUR ${e.message}`); }

  // Arène : les pronostics des joueurs sont notés dès que le score final est connu
  try {
    const n = await gradePicks(env, now);
    if (n) report.push(`arène : ${n} match(s) noté(s)`);
    if (env.DB && now - (index._arenaClean || 0) > DAY) { await cleanArena(env, now); index._arenaClean = now; }
  } catch (e) { report.push(`arène : ERREUR ${e.message}`); }

  index._lastRun = { at: now, report };
  await env.PRONO_CACHE.put(INDEX_KEY, JSON.stringify(index));
  return report;
}

export async function robotStatus(env, now = Date.now()) {
  const season = currentSeason(new Date(now));
  const index = (await kvGet(env, INDEX_KEY)) || {};
  const sources = robotSources(season).map((s) => {
    const k = `${s.src}@${s.season}`, m = index[k];
    return {
      source: k,
      type: s.kind === "history" ? "saison précédente" : "saison en cours",
      etat: !m ? "en attente" : m.error ? `erreur : ${m.error}` : m.complete === false ? "remplissage en cours" : "à jour",
      derniereMiseAJour: m?.updatedAt ? new Date(m.updatedAt).toISOString() : null,
      matchsTermines: m?.finished ?? null,
      matchsAVenir: m?.upcoming ?? null,
    };
  });
  const total = sources.length, ok = sources.filter((s) => s.etat === "à jour").length;
  const pause = (index._espnPause?.until || 0) > now ? { jusqua: new Date(index._espnPause.until).toISOString(), raison: index._espnPause.raison, refusConsecutifs: index._espnPause.n } : null;
  const selections = Object.fromEntries(Object.entries(index).filter(([k]) => k.startsWith("selections:")).map(([k, v]) => [LEAGUES[k.slice(11)]?.name || k, v]));
  // Logos des clubs (SportScore) : pour chaque championnat concerné, clubs sans écusson (tout ou rien : un seul manquant = aucun écusson)
  const logos = {};
  for (const [id, lg] of Object.entries(LEAGUES)) {
    if (!usesClubLogos(lg)) continue;
    const [rec, cur] = [await kvGet(env, logoKey(id)), await kvGet(env, srcKey(lg.src, season))];
    const noms = [...new Set(Object.values(cur?.teams || {}).filter((t) => !cupFillsLogos(lg) || !t[1]).map((t) => t[0]))]; // coupes ESPN : seulement les clubs sans écusson ESPN
    const manquants = noms.filter((n) => !clubLogo(rec?.m, n));
    logos[lg.name] = { clubsConnus: noms.length, clubsSportScore: Object.keys(rec?.m || {}).length, jours: rec?.days ? `${rec.days.length} jours de match lus` : rec ? `${rec.n}/80${rec.done ? " (terminé)" : ""}` : "pas commencé", manquants, noms_sportscore: Object.keys(rec?.m || {}) };
  }
  const faceAFace = await h2hStatsStatus(env);
  const corners = await cornersStatus(env, season);
  return { saison: season, faceAFace, corners, suivi: { parChampionnat: index._suivi || {}, ...(LIAISON_STRICTE ? { m7c: { depart: index._m7cDepart ? new Date(index._m7cDepart).toISOString() : null, attente: index._m7cDepart ? null : "relecture des fichiers de corners en cours" } } : {}), ...(index._m7cRetour ? { m7cRetourArriere: new Date(index._m7cRetour).toISOString() } : {}), ...(index._suiviErreur ? { derniereErreur: index._suiviErreur } : {}), m7x: { parChampionnat: index._suiviX || {}, ...(index._suiviXErreur ? { derniereErreur: index._suiviXErreur } : {}), xgHistorique: await xgHistStatus(env).catch((e) => ({ erreur: e.message })) }, variantes: { parChampionnat: index._suiviV || {}, ...(index._suiviVErreur ? { derniereErreur: index._suiviVErreur } : {}) } }, logos, selections, matchsOfferts: index._free || null, progression: `${ok}/${total} sources à jour`, espn: pause ? { etat: "en pause", ...pause } : { etat: "ok" }, dernierPassage: index._lastRun ? { date: new Date(index._lastRun.at).toISOString(), rapport: index._lastRun.report } : null, sources };
}
