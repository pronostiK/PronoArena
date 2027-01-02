// ============================================================
// DUEL PRONO — Point d'entrée du Worker (V7)
//   /league-predictions?leagueId=61[&season=2026]  pronostics + stats + classement
//   /match-details?matchId=..&source=..&teamDomId=..&teamExtId=..[&leagueId=..]
//   /verdict?leagueId=61|all[&days=30]             résultats vs pronostics figés + taux de réussite
//   /leagues                                        compétitions disponibles, nombre de matchs à venir, date du prochain
//   /upcoming                                       tous les matchs des 7 prochains jours (page d'accueil)
// Accès : un visiteur non inscrit ne reçoit les probabilités que des 2 matchs offerts du jour ; un inscrit reçoit tout.
//   /status                                         état du robot (transparence)
//   /live                                           scores des matchs en cours (ESPN chaque minute ; SportAPI tous les quarts d'heure)
// Arène (bloc 2, base D1) :
//   POST /account/signup | /account/login | /account/logout | /account/delete
//   POST /account/profile | /account/email | /account/password   espace personnel
//   POST /account/forgot | /account/reset                         mot de passe oublié (lien par e-mail)
//   GET  /me            mon bilan de la semaine + mes pronostics
//   POST /picks         enregistrer mon pronostic (refusé après le coup d'envoi)
//   POST /picks/cancel  annuler mon pronostic (refusé après le coup d'envoi)
//   GET  /arena[?semaine=precedente]                classement hebdomadaire
//   POST /chat · GET /chat/quota                     chat IA (inscrits, 10 questions par jour ; src/chat.js)
// ============================================================
import { controleLiaison } from "./liaison-controle.js";
import { LEAGUES, currentSeason, VERSION } from "./config.js";
import { kvGet, refreshSource, srcKey, resetEspnBudget, ESPN_HEADERS } from "./sources.js";
import { predsKey, getH2H, buildVerdict, buildUpcoming, allKey, INDEX_KEY, freeKey, lockPrediction } from "./build.js";
import { runRobot, robotStatus, saveLeague } from "./robot.js";
import { COMPOS_KEY, composFor } from "./compos.js";
import { ABS_KEY, absentsPair, absentsStatus, markStarters, probablePair } from "./absents.js";
import { XG_KEY, XG_LEAGUES, xgTeam, xgStatus } from "./xg.js";
import { XGB_KEY } from "./xgbz.js";
import { buildLive } from "./live.js";
import { H2HS_KEY, attachH2HStats } from "./h2hstats.js";
import { suiviHead, suiviExport, suiviHeadX, suiviExportX, suiviHeadV, suiviExportV } from "./suivi.js";
import { handleChat, chatQuota } from "./chat.js";
import { recordHit, adminStats, isAdmin } from "./admin.js";
import { readBody, signup, login, logout, deleteAccount, saveProfile, changeEmail, changePassword, forgotPassword, resetPassword, resetAvailable, auth, me, savePick, cancelPick, leaderboard, arenaStatus } from "./arena.js";

const CORS = {
  "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", "Strict-Transport-Security": "max-age=31536000", "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Max-Age": "86400",
};
const PRIVATE = { "Cache-Control": "no-store" };
// Mémoire partagée entre visiteurs (5 min) pour les calculs lourds : économise le quota de lectures
const memo = new Map();
async function remember(key, ttl, fn) {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  const v = await fn();
  memo.set(key, { t: Date.now(), v });
  if (memo.size > 100) memo.delete(memo.keys().next().value);
  return v;
}

// ---------- Accès : inscrit = tout ; visiteur = les 2 matchs offerts du jour ----------
// (Tant que la base des comptes n'est pas branchée, personne ne peut s'inscrire : tout reste ouvert.)
async function viewer(env, request) {
  if (!env.DB) return "all";
  if (!request.headers.get("Authorization")) return "free";
  try { await auth(env, request); return "all"; } catch { return "free"; }
}
const freeIds = async (env) => new Set((await remember("free-ids", 60000, async () => ((await kvGet(env, INDEX_KEY)) || {})._free?.ids || [])));
// En-têtes de cache : la réponse dépend de la connexion
const cacheFor = (who, env, seconds) => ({ "Cache-Control": !env.DB ? `public, max-age=${seconds}` : who === "all" ? "private, max-age=60" : "public, max-age=60", Vary: "Authorization" });

const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { ...CORS, ...extra } });

async function getPredictions(env, leagueId, season) {
  const cached = env.PRONO_CACHE ? await env.PRONO_CACHE.get(predsKey(leagueId, season)) : null;
  if (cached) return cached;
  // Pas encore préparé par le robot : calcul immédiat (une seule fois, ensuite c'est le robot qui entretient)
  const lg = LEAGUES[leagueId];
  resetEspnBudget();
  try {
    if (!(await kvGet(env, srcKey(lg.src, season)))) await refreshSource(env, lg.src, season);
  } catch (e) {
    // Source indisponible pour l'instant : réponse vide propre, le robot réessaiera
    return JSON.stringify({ success: true, leagueId, season, count: 0, predictions: [], enPreparation: true, detail: e.message });
  }
  await saveLeague(env, leagueId, season, Date.now());
  return env.PRONO_CACHE.get(predsKey(leagueId, season));
}

async function findPrediction(env, matchId, leagueId, season) {
  const ids = leagueId ? [leagueId] : Object.keys(LEAGUES).map(Number);
  for (const id of ids) {
    const raw = await env.PRONO_CACHE.get(predsKey(id, season));
    if (!raw) continue;
    const p = JSON.parse(raw).predictions.find((x) => String(x.matchId) === String(matchId));
    if (p) return p;
  }
  return null;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, "") || "/";
    const q = (k) => url.searchParams.get(k);

    try {
      if (path === "/league-predictions") {
        const leagueId = parseInt(q("leagueId"));
        if (!leagueId) throw new Error("LeagueId manquant.");
        if (!LEAGUES[leagueId]) return json({ success: true, leagueId, predictions: [], count: 0 });
        const season = parseInt(q("season")) || currentSeason();
        const body = await getPredictions(env, leagueId, season);
        if (!body) return json({ success: true, leagueId, season, count: 0, predictions: [] });
        const who = await viewer(env, request);
        if (who === "all") return new Response(body, { headers: { ...CORS, ...cacheFor(who, env, 120) } });
        // Visiteur non inscrit : probabilités des 2 matchs offerts seulement
        const locked = await remember(`anon:${leagueId}:${season}`, 60000, async () => {
          const free = await freeIds(env), o = JSON.parse(body);
          o.predictions = o.predictions.map((p) => (free.has(freeKey(leagueId, p.matchId)) ? { ...p, gratuit: true } : lockPrediction(p, leagueId)));
          return JSON.stringify({ ...o, acces: "visiteur" });
        });
        return new Response(locked, { headers: { ...CORS, ...cacheFor(who, env, 120) } });
      }

      if (path === "/upcoming") {
        // Préparé par le robot ; calculé à la volée seulement s'il n'existe pas encore
        const season = currentSeason();
        const body = (env.PRONO_CACHE && (await env.PRONO_CACHE.get(allKey(season)))) || JSON.stringify(await remember(`upcoming:${season}`, 60000, async () => buildUpcoming(env, season, Date.now(), ((await kvGet(env, INDEX_KEY)) || {})._free)));
        const who = await viewer(env, request);
        if (who === "all") return new Response(body, { headers: { ...CORS, ...cacheFor(who, env, 120) } });
        const locked = await remember(`anon:all:${season}`, 60000, async () => {
          const o = JSON.parse(body);
          return JSON.stringify({ ...o, acces: "visiteur", matchs: o.matchs.map((m) => (m.gratuit ? m : lockPrediction(m))) });
        });
        return new Response(locked, { headers: { ...CORS, ...cacheFor(who, env, 120) } });
      }

      if (path === "/match-details") {
        const matchId = q("matchId"), source = q("source");
        if (!matchId || !source) throw new Error("Paramètres manquants");
        const season = parseInt(q("season")) || currentSeason();
        const leagueId = parseInt(q("leagueId")) || null;
        const who = await viewer(env, request);
        if (who !== "all" && !(leagueId && (await freeIds(env)).has(freeKey(leagueId, matchId)))) return json({ success: false, verrouille: true, error: "Inscris-toi gratuitement pour voir cette analyse." }, 401, PRIVATE);
        const [pred, h, compos, abs] = await Promise.all([
          findPrediction(env, matchId, leagueId, season),
          getH2H(env, { source, teamDomId: q("teamDomId"), teamExtId: q("teamExtId"), leagueId }, season),
          kvGet(env, COMPOS_KEY),
          kvGet(env, ABS_KEY),
        ]);
        const stats = pred
          ? { domicile: { ...(pred.teams.domicile.stats || {}), classement: pred.teams.domicile.classement }, exterieur: { ...(pred.teams.exterieur.stats || {}), classement: pred.teams.exterieur.classement } }
          : { domicile: {}, exterieur: {} };
        if (pred && leagueId && XG_LEAGUES[leagueId]) { // xG des 5 derniers matchs (affichage seulement)
          // Bzzoiro en priorité, Soccer Data en secours : une seule source par match (jamais une équipe de chaque), source indiquée pour l'affichage
          const [xb, xs] = await Promise.all([kvGet(env, XGB_KEY), kvGet(env, XG_KEY)]);
          for (const [st, label] of [[xb, "Bzzoiro"], [xs, "Soccer Data"]]) {
            const xd = xgTeam(st, leagueId, pred.teams.domicile.name), xe = xgTeam(st, leagueId, pred.teams.exterieur.name);
            if (xd && xe) { stats.domicile.xg = { ...xd, src: label }; stats.exterieur.xg = { ...xe, src: label }; break; }
          }
        }
        let lineups = { domicile: composFor(compos, source, q("teamDomId")), exterieur: composFor(compos, source, q("teamExtId")) };
        // Onze ESPN manquant (Ligue 2) : compo probable Bzzoiro, lue dans la clé du robot (tout ou rien, jamais d'appel ici)
        if (pred && !(lineups.domicile && lineups.exterieur)) lineups = probablePair(abs, leagueId, pred.teams.domicile.name, pred.teams.exterieur.name) || lineups;
        const h2hs = attachH2HStats(h.h2h, await kvGet(env, H2HS_KEY)); // cartons, fautes, hors-jeu, corners : tout ou rien
        // Absents connus (Bzzoiro, affichage seulement) : lus dans la clé du robot, jamais d'appel ici
        const ab = pred ? absentsPair(abs, leagueId, pred.teams.domicile.name, pred.teams.exterieur.name) : { domicile: null, exterieur: null };
        // Titulaires du dernier match parmi les absents (onze ESPN déjà connu) : tout ou rien, les deux onzes sinon rien
        const both = !lineups.domicile?.probable && lineups.domicile?.xi?.length && lineups.exterieur?.xi?.length;
        const absents = both ? { domicile: markStarters(ab.domicile, lineups.domicile.xi), exterieur: markStarters(ab.exterieur, lineups.exterieur.xi) } : ab;
        return json({ success: true, stats, h2h: h2hs.h2h, h2hResume: h2hs.resume, compositions: lineups, absents }, 200, cacheFor(who, env, 1800));
      }

      // 02/01/2027 : copie complète de l'archive du Verdict (matchs déjà joués seulement), lue chaque nuit par
      // .github/workflows/sauvegarde-verdict.yml et gardée sur la branche « sauvegardes » du dépôt.
      if (path === "/verdict/export") {
        const season = parseInt(q("season")) || currentSeason();
        const v = await buildVerdict(env, Object.keys(LEAGUES).map(Number), season, Date.now(), 120, undefined, Infinity);
        return json({ ...v, saison: season, exporteLe: new Date().toISOString() }, 200, { "Cache-Control": "public, max-age=3600" });
      }
      if (path === "/verdict") {
        const season = parseInt(q("season")) || currentSeason();
        const lid = q("leagueId") || "all";
        const ids = lid === "all" ? Object.keys(LEAGUES).map(Number) : [parseInt(lid)];
        const days = Math.min(120, Math.max(1, parseInt(q("days")) || 30));
        // 15/12/2026 : copie partagée par tous les visiteurs d'un même centre Cloudflare (5 min), en plus de la mémoire du serveur
        const cache = typeof caches !== "undefined" ? caches.default : null, ck = new Request(`https://cache.duelprono.com/verdict/${lid}/${season}/${days}`);
        const hit = cache && (await cache.match(ck).catch(() => null));
        if (hit) return new Response(hit.body, { headers: { ...CORS, "Cache-Control": "public, max-age=300" } });
        const v = await remember(`verdict:${lid}:${season}:${days}`, 300000, () => buildVerdict(env, ids, season, Date.now(), days));
        const body = JSON.stringify(v);
        if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(ck, new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300" } })).catch(() => {}));
        return new Response(body, { headers: { ...CORS, "Cache-Control": "public, max-age=300" } });
      }

      if (path === "/leagues") {
        const season = currentSeason();
        const index = (await kvGet(env, "robot:index")) || {};
        const list = Object.entries(LEAGUES).map(([id, lg]) => ({ id: Number(id), nom: lg.name, logo: lg.logo, pays: lg.country, coupe: !!lg.cup, prochain: index[`next:${id}`] ? new Date(index[`next:${id}`]).toISOString() : null, matchsAVenir: index[`count:${id}`] ?? (lg.robot === false || lg.src.startsWith("sp:") ? 0 : null) })); // SportAPI : masquée tant que ses données ne sont pas complètes (« tout ou rien »)
        return json({ success: true, saison: season, options: { motDePasseOublie: resetAvailable(env) }, competitions: list }, 200, { "Cache-Control": "public, max-age=300" });
      }

      // Scores en direct : appelé par le site une fois par minute pendant les matchs (voir src/live.js)
      if (path === "/live") return json(await buildLive(env), 200, { "Cache-Control": "public, max-age=30" });

      // Suivi M0 / M7 (validation prospective) : empreinte de tête publique, export pour le bilan
      if (path === "/suivi/empreinte") return json(await suiviHead(env), 200, { "Cache-Control": "no-store" });
      if (path === "/suivi/empreinte-x") return json(await suiviHeadX(env), 200, { "Cache-Control": "no-store" });
      if (path === "/suivi/export-x") return json(await suiviExportX(env, Date.now(), parseInt(q("depuis")) || 0), 200, { "Cache-Control": "no-store" });
      if (path === "/suivi/empreinte-v") return json(await suiviHeadV(env), 200, { "Cache-Control": "no-store" });
      if (path === "/suivi/export-v") return json(await suiviExportV(env, Date.now(), parseInt(q("depuis")) || 0), 200, { "Cache-Control": "no-store" });
      if (path === "/suivi/export") return json(await suiviExport(env, Date.now(), parseInt(q("depuis")) || 0), 200, { "Cache-Control": "no-store" });

      // Contrôle en lecture seule de la liaison stricte (M7C) : aucune écriture, aucun effet sur les pronostics
      if (path === "/liaison-controle") return json(await controleLiaison(env, q("ligue")), 200, { "Cache-Control": "no-store" });

      if (path === "/status") {
        const xs = await kvGet(env, XG_KEY), xb = await kvGet(env, XGB_KEY), names = {};
        if (xs || xb) for (const id of Object.keys(XG_LEAGUES)) { const pr = await kvGet(env, predsKey(Number(id), currentSeason())); names[id] = (pr?.classement || []).map((r) => r.nom); }
        return json({ success: true, version: VERSION, ...(await robotStatus(env)), arene: await arenaStatus(env), xg: xgStatus(xs, names), xgBzzoiro: xgStatus(xb, names), absents: absentsStatus(await kvGet(env, ABS_KEY)) });
      }

      // ---------- Arène ----------
      const post = request.method === "POST";
      if (path === "/account/signup" && post) return json(await signup(env, await readBody(request), request.headers.get("CF-Connecting-IP")), 200, PRIVATE);
      if (path === "/account/login" && post) return json(await login(env, await readBody(request), Date.now(), request.headers.get("CF-Connecting-IP")), 200, PRIVATE);
      if (path === "/account/logout" && post) return json(await logout(env, await auth(env, request)), 200, PRIVATE);
      if (path === "/account/delete" && post) return json(await deleteAccount(env, await auth(env, request), await readBody(request)), 200, PRIVATE);
      if (path === "/account/forgot" && post) return json(await forgotPassword(env, await readBody(request), request.headers.get("CF-Connecting-IP")), 200, PRIVATE);
      if (path === "/account/reset" && post) return json(await resetPassword(env, await readBody(request)), 200, PRIVATE);
      if (path === "/account/profile" && post) return json(await saveProfile(env, await auth(env, request), await readBody(request)), 200, PRIVATE);
      if (path === "/account/email" && post) return json(await changeEmail(env, await auth(env, request), await readBody(request)), 200, PRIVATE);
      if (path === "/account/password" && post) return json(await changePassword(env, await auth(env, request), await readBody(request)), 200, PRIVATE);
      if (path === "/me") { const u = await auth(env, request); return json({ ...(await me(env, u)), ...((await isAdmin(u)) ? { admin: true } : {}) }, 200, PRIVATE); }
      // Tableau de bord de l'éditeur (15/12/2026) : compteurs de visites anonymes + comptes, pronos, chat
      if (path === "/hit" && post) return json(await recordHit(env, await readBody(request).catch(() => ({}))), 200, PRIVATE);
      if (path === "/admin/stats") return json(await adminStats(env, await auth(env, request), Date.now(), q("jours")), 200, PRIVATE);
      // Chat IA (11/12/2026) : réservé aux inscrits, 10 questions par jour
      if (path === "/chat" && post) return json(await handleChat(env, request), 200, PRIVATE);
      if (path === "/chat/quota") return json({ success: true, ...(await chatQuota(env, await auth(env, request))) }, 200, PRIVATE);
      if (path === "/picks" && post) return json(await savePick(env, await auth(env, request), await readBody(request)), 200, PRIVATE);
      if (path === "/picks/cancel" && post) return json(await cancelPick(env, await auth(env, request), await readBody(request)), 200, PRIVATE);
      if (path === "/arena") {
        const which = q("semaine") === "precedente" ? "precedente" : "courante";
        const board = await remember(`arena:${which}`, 60000, () => leaderboard(env, which));
        return json(board, 200, { "Cache-Control": "public, max-age=60" });
      }

      return json({ success: false, error: "Route inconnue" }, 404);
    } catch (err) {
      return json({ success: false, error: err.message }, err.status || 400, PRIVATE);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(runRobot(env));
  },
};
