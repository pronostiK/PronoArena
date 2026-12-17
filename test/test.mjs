// Tests Duel Prono V7 : robot, pronostics, stats, coupes, face-à-face, état, limites Cloudflare gratuites
import { NOW, SIM, STRENGTH, installFetch, makeKV, makeD1, calls, DB as WORLD, AMATEURS } from "./sim.mjs";
import { res1N2 } from "../src/sources.js";
import worker from "../src/index.js";
import { runRobot, pickDue, withStarved } from "../src/robot.js";
import { robotSources, LEAGUES } from "../src/config.js";
import { cupRoundOpen } from "../src/build.js";
import { calculate_poisson_match, buildModel, calculate_match_prediction, teamStats, computeTeamRatings, leagueTable } from "../src/model.js";
import { weekOf, pointsFor } from "../src/arena.js";
import { nationName, nationsPredict, fitLambdas, applyResults } from "../src/nations.js";
import SEED from "../src/nations-seed.js";
import { dropBareLogos, applyClubLogos, clubLogo, fillClubLogos, usesClubLogos, refreshClubLogos } from "../src/clublogos.js";
import { keyPoints } from "../src/keypoints.js";
import { LIAISON_STRICTE as LIAISON_PROD, _setLiaisonStricte } from "../src/corners.js";
// Le monde simulé a des noms fictifs (« Équipe 12 », « Club 12 ») absents de la vraie table : la mécanique des corners
// est testée avec l'ancienne méthode, puis la liaison stricte avec une table de test (section M7C).
const LIAISON_EN_PROD = LIAISON_PROD; // valeur publiée, lue avant de forcer l'ancienne méthode
_setLiaisonStricte(false);

let ok = 0, ko = 0;
const check = (name, cond, info = "") => { cond ? ok++ : ko++; console.log(`${cond ? "OK   " : "ÉCHEC"} ${name}${info ? "  → " + info : ""}`); };
installFetch();
const realNow = Date.now; Date.now = () => SIM.now;
let T = 0;
const tick = async (env, t) => { SIM.now = t; return runRobot(env, t); };

const env = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", ...makeKV() };
const get = async (path) => { const r = await worker.fetch(new Request("https://w" + path), env, { waitUntil: () => {} }); return r.json(); };

const get61 = async (e) => (await worker.fetch(new Request("https://w/league-predictions?leagueId=61"), e, { waitUntil() {} })).json();

// ---- 1. Le robot remplit tout tout seul ----
console.log("\n— Robot —");
const total = robotSources(2026).length;
let runs = 0, status;
const writes0 = env.stats.writes;
for (; runs < 500; runs++) {
  await tick(env, NOW + runs * 600000);
  status = await get("/status");
  if (status.progression === `${total}/${total} sources à jour`) break;
}
check(`Toutes les sources remplies (${total})`, status.progression === `${total}/${total} sources à jour`, `${runs + 1} passages = ${((runs + 1) * 10 / 60).toFixed(1)} h`);
check("Aucune erreur de source", status.sources.every((s) => !s.etat.startsWith("erreur")));
const fillWrites = env.stats.writes - writes0;

// Régime de croisière : 24 h de robot après remplissage
const w1 = env.stats.writes, fd1 = calls.fd, espn1 = calls.espn, sp1 = calls.sp;
T = NOW + (runs + 1) * 600000;
for (let i = 0; i < 144; i++) { await tick(env, T); T += 600000; }
const dayWrites = env.stats.writes - w1;
check("Écritures cache par jour < 600 (limite gratuite 1000)", dayWrites < 600, `${dayWrites} écritures/jour (remplissage initial : ${fillWrites})`);
check("Appels football-data raisonnables (< 400/jour)", calls.fd - fd1 < 400, `${calls.fd - fd1} appels/jour`);
console.log(`     info : ESPN ${calls.espn - espn1} appels/jour`);
check("Appels SportAPI : très en dessous du quota (2 000/jour jusqu'au 30/11, puis 7 000/mois ≈ 230/jour)", calls.sp - sp1 < 200, `${calls.sp - sp1} appels/jour`);
check("SportAPI : la clé est envoyée dans l'en-tête X-Api-Key", SIM.spAuth === "sp_test");

// ---- 1 ter. Anciennes données déjà enregistrées avec des noms de fichier (bug du 18/11/2026) ----
{
  const teams = { a: ["Celtic", "scottish-premiership--celtic.svg"], b: ["St. Mirren", "wiki2-24635.png"], c: ["Rangers", "https://x.test/r.png"] };
  dropBareLogos(teams);
  const okApply = applyClubLogos(teams, { Celtic: "https://s.test/celtic.svg", "St. Mirren": "https://s.test/mirren.svg" });
  check("Logos : un nom de fichier enregistré n'est pas un logo, l'écusson SportScore le remplace", okApply && teams.a[1] === "https://s.test/celtic.svg" && teams.b[1] === "https://s.test/mirren.svg" && teams.c[1] === "https://x.test/r.png", JSON.stringify(teams));
}
{
  // Noms réels relevés sur /status le 18/11/2026 : SportScore (à droite) contre SportAPI (à gauche)
  const sco = { "Heart of Midlothian F.C.": "H", "Falkirk": "FA", "Celtic FC": "CE", "Kilmarnock F.C.": "KI", "St Johnstone F.C.": "SJ", "Dundee F.C.": "D", "Dundee United": "DU", "Motherwell F.C.": "MO", "Aberdeen F.C.": "AB", "Hibernian F.C.": "HI", "St Mirren F.C.": "SM", "Rangers F.C.": "RA" };
  const nos = ["Rangers", "Aberdeen", "Hibernian", "Kilmarnock", "Motherwell", "Hearts", "Celtic", "Falkirk", "Dundee", "Dundee United", "St. Johnstone", "St. Mirren"];
  const res = Object.fromEntries(nos.map((n) => [n, clubLogo(sco, n)]));
  check("Logos Écosse : les 12 clubs retrouvés, Dundee n'a pas l'écusson de Dundee United", nos.every((n) => res[n]) && res.Dundee === "D" && res["Dundee United"] === "DU" && res.Hearts === "H", JSON.stringify(res));
  check("Logos Belgique : OH Leuven retrouvé (Oud-Heverlee Leuven), Club Brugge ≠ Cercle Brugge", clubLogo({ "Oud-Heverlee Leuven": "L", "Club Brugge": "CB", "Cercle Brugge": "CE" }, "OH Leuven") === "L" && clubLogo({ "Club Brugge": "CB", "Cercle Brugge": "CE" }, "Club Brugge") === "CB");
  check("Écussons : le nom identique passe avant un nom proche (Pontarlier ≠ Pontivy, Tourcoing ≠ Toulouse)", clubLogo({ "CA Pontarlier": "P", Pontivy: "V", "Toulouse FC": "T", Toulon: "O", Tourcoing: "C" }, "Pontarlier") === "P" && clubLogo({ "Toulouse FC": "T", Toulon: "O", Tourcoing: "C" }, "Tourcoing") === "C" && clubLogo({ "Toulouse FC": "T", Tourcoing: "C" }, "Toulouse") === "T");
}
// ---- 1 bis. SportAPI : Turquie, Belgique, Écosse ----
console.log("\n— SportAPI —");
for (const [id, nom, n] of [[203, "Süper Lig (Turquie)", 18], [144, "Pro League (Belgique)", 16], [179, "Scottish Premiership (Écosse)", 12]]) {
  const C = await get(`/league-predictions?leagueId=${id}`);
  const p0 = C.predictions?.[0];
  check(`${nom} : pronostics présents, source SportAPI`, C.count >= 5 && C.predictions.every((x) => x.source === "sportapi"), `${C.count} pronostics`);
  check(`${nom} : logos des deux équipes, classement à ${n} équipes`, C.predictions.every((x) => /^https?:\/\//.test(x.teams.domicile.logo || "") && /^https?:\/\//.test(x.teams.exterieur.logo || "")) && C.classement.length === n && C.classement.every((r) => /^https?:\/\//.test(r.logo || "")), JSON.stringify(C.predictions?.[0]?.teams?.domicile?.logo));
  check(`${nom} : saison précédente intégrée, forme et rang au classement`, C.modele.matchsAnalyses > 100 && p0.teams.domicile.stats?.forme?.length >= 4 && p0.teams.domicile.classement?.rang >= 1 && !p0.teams.domicile.classement.groupe, `${C.modele.matchsAnalyses} matchs analysés`);
  const top = C.classement[0], bottom = C.classement.at(-1);
  check(`${nom} : classement cohérent avec les forces réelles`, STRENGTH[top.id] > STRENGTH[bottom.id]);
}
{
  const CAN = await get("/league-predictions?leagueId=6");
  const c0 = CAN.predictions?.[0];
  check("CAN (qualifications SportAPI) : pronostics présents, source SportAPI", CAN.count > 0 && CAN.predictions.every((x) => x.source === "sportapi"), `${CAN.count} pronostics`);
  check("CAN : calcul par l'Elo des sélections, aucune sélection inconnue", CAN.predictions.every((x) => x.donnees.calcul === "elo-selections") && CAN.modele.selections?.inconnues.length === 0);
  check("CAN : rang dans le groupe (pas au classement général)", CAN.predictions.every((x) => x.teams.domicile.classement?.groupe === true && x.teams.domicile.classement.rang >= 1 && x.teams.domicile.classement.rang <= 4));
  check("CAN : drapeaux des sélections (flagcdn)", CAN.predictions.every((x) => /^https:\/\/flagcdn\.com\/w160\/[a-z]{2}\.png$/.test(x.teams.domicile.logo || "") && /^https:\/\/flagcdn\.com\/w160\/[a-z]{2}\.png$/.test(x.teams.exterieur.logo || "")), c0?.teams.domicile.logo);
  check("Drapeaux : 54 pays africains reconnus, noms usuels (Côte d'Ivoire, RD Congo, Cap-Vert)", (await import("../src/flags.js")).flagUrl("Côte d'Ivoire")?.endsWith("/ci.png") && (await import("../src/flags.js")).flagUrl("DR Congo")?.endsWith("/cd.png") && (await import("../src/flags.js")).flagUrl("Cape Verde")?.endsWith("/cv.png") && new Set((await import("../src/flags.js")).AFRICA_NAMES.map((n) => n)).size >= 50);
  check("CAN : le meilleur Elo est favori (Égypte contre Tunisie)", (() => { const p = CAN.predictions.find((x) => x.teams.domicile.name === "Egypt" && x.teams.exterieur.name === "Tunisia") || CAN.predictions.find((x) => x.teams.domicile.name === "Tunisia" && x.teams.exterieur.name === "Egypt"); return !p || (p.teams.domicile.name === "Egypt" ? p.poisson.proba1 > p.poisson.proba2 : p.poisson.proba2 > p.poisson.proba1); })());
}
const spIds = (await get("/league-predictions?leagueId=203")).classement.map((r) => r.id);
check("SportAPI : compétitions qu'on ne suit pas ignorées", !spIds.includes("q1") && !JSON.stringify(await get("/upcoming")).includes("Autre A"));
check("SportAPI : pas de compositions (identifiants différents d'ESPN)", (await get(`/match-details?matchId=${(await get("/league-predictions?leagueId=203")).predictions[0].matchId}&source=sportapi&teamDomId=${(await get("/league-predictions?leagueId=203")).predictions[0].teams.domicile.id}&teamExtId=${(await get("/league-predictions?leagueId=203")).predictions[0].teams.exterieur.id}&leagueId=203`)).compositions?.domicile == null);
{
  // « Tout ou rien » : tant que le remplissage n'est pas terminé, la compétition n'est pas publiée
  const envP = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", ...makeKV() }, nowSaved = SIM.now;
  for (let i = 0; i < 3; i++) await tick(envP, NOW + i * 600000);
  SIM.now = nowSaved;
  const r = await (await worker.fetch(new Request("https://w/league-predictions?leagueId=203"), envP, { waitUntil() {} })).json();
  const stP = await (await worker.fetch(new Request("https://w/status"), envP, { waitUntil() {} })).json();
  const lgP = await (await worker.fetch(new Request("https://w/leagues"), envP, { waitUntil() {} })).json();
  check("SportAPI « tout ou rien » : compétitions masquées de la liste tant que le chargement n'est pas fini", [203, 144, 179, 6].every((id) => lgP.competitions.find((c) => c.id === id)?.matchsAVenir === 0));
  check("SportAPI « tout ou rien » : Süper Lig non publiée pendant le remplissage", r.count === 0 && stP.sources.find((x) => x.source === "sp:16@2025").etat !== "à jour", stP.sources.find((x) => x.source === "sp:16@2025").etat);
}

// ---- 2. Pronostics de championnat ----
console.log("\n— Ligue 1 —");
const L1 = await get("/league-predictions?leagueId=61");
check("Ligue 1 : 10 pronostics", L1.success && L1.count === 10);
const p = L1.predictions[0];
check("Champs V5/V6 conservés", ["matchId", "leagueId", "season", "date", "status", "source", "teams", "lambdas", "poisson", "cotesJustes", "donnees"].every((k) => k in p));
check("Saison précédente intégrée", L1.modele.matchsAnalyses > 200, `${L1.modele.matchsAnalyses} matchs analysés`);
{ // on laisse tourner le robot jusqu'au prochain coup d'envoi de Ligue 1 + 30 min : le match doit être "en direct"
  const { DB } = await import("./sim.mjs");
  const next = DB["fd:FL1@2026"].filter((m) => m.ts > SIM.now).sort((a, b) => a.ts - b.ts)[0];
  while (SIM.now < next.ts + 30 * 60000) await tick(env, SIM.now + 10 * 60000);
  T = SIM.now + 600000;
  const live = await get("/league-predictions?leagueId=61");
  check("Match en direct listé", live.predictions.some((x) => x.status === "IN_PLAY"));
}
const d = p.teams.domicile;
check("Forme sur 5 matchs", Array.isArray(d.stats?.forme) && d.stats.forme.length === 5, d.stats?.forme?.join(" "));
check("Stats buts / over / BTTS / clean sheet", ["butsMarquesParMatch", "butsEncaissesParMatch", "pctOver25", "pctBTTS", "pctCleanSheet"].every((k) => typeof d.stats[k] === "number"));
check("Adversaires de la forme nommés", d.stats.formeDetail.every((f) => f.adversaire.startsWith("Équipe")));
check("Classement présent", d.classement?.rang >= 1 && L1.classement.length === 18, `rang ${d.classement?.rang}`);
const top = L1.classement[0], bottom = L1.classement[17];
check("Classement cohérent avec les forces réelles", STRENGTH[top.id] > STRENGTH[bottom.id], `1er ${top.id}, dernier ${bottom.id}`);
// Elo : le meilleur club n'est plus "remis à zéro"
const eloTop = Math.max(...L1.predictions.flatMap((x) => [x.teams.domicile.elo, x.teams.exterieur.elo]));
check("Elo reporté de la saison précédente (écart > 150)", eloTop - Math.min(...L1.predictions.flatMap((x) => [x.teams.domicile.elo, x.teams.exterieur.elo])) > 150);

// ---- 3. Coupes renforcées ----
console.log("\n— Coupes —");
for (const [id, nom] of [[2, "Ligue des champions"], [3, "Europa League"], [848, "Conference League"]]) {
  const C = await get(`/league-predictions?leagueId=${id}`);
  const withDom = C.predictions.filter((x) => x.donnees.calcul.startsWith("competition+championnats")).length;
  check(`${nom} : pronostics nourris par les championnats`, C.count > 0 && withDom === C.count, `${withDom}/${C.count}`);
  const faibles = C.predictions.filter((x) => x.donnees.fiabilite === "faible");
  check(`${nom} : fiabilité moyenne ou élevée (≥ 80 % des matchs)`, faibles.length <= 0.2 * C.count, `${faibles.length} faible(s), toujours justifiée(s) par < 4 matchs`);
  check(`${nom} : « faible » seulement si une équipe a moins de 4 matchs`, faibles.every((x) => Math.min(x.donnees.matchsDomicile, x.donnees.matchsExterieur) < 4));
  // Précision : buts attendus vs vérité, coupe seule vs coupe + championnats
  let errMix = 0, errCup = 0, n = 0;
  for (const x of C.predictions) {
    const [h, a] = [x.teams.domicile.id, x.teams.exterieur.id];
    const lh = 1.45 * STRENGTH[h] / STRENGTH[a] ** 0.8, la = 1.15 * STRENGTH[a] / STRENGTH[h] ** 0.8;
    errMix += Math.abs(x.lambdas.lambdaDom - lh) / lh + Math.abs(x.lambdas.lambdaExt - la) / la; n += 2;
  }
  console.log(`     info : écart buts attendus / réalité = ${(100 * errMix / n).toFixed(0)} %`);
  check(`${nom} : forme mélangeant coupe et championnat`, C.predictions[0].teams.domicile.stats?.matchs > 4);
}
const NL = await get("/league-predictions?leagueId=5");
check("Ligue des Nations : pronostics présents", NL.count > 0);

// ---- Classement par groupe (sélections) ----
{
  const { groupTables } = await import("../src/model.js");
  const F = (homeId, awayId, hg, ag) => ({ homeId, awayId, hg, ag });
  // Deux groupes de 4 ; groupe 1 : Chypre 2e, Arménie 3e (comme en vrai le 12/11/2026)
  const fin = [F("MNE", "ARM", 3, 2), F("CYP", "LVA", 2, 1), F("ARM", "LVA", 2, 0), F("MNE", "CYP", 1, 1), F("CYP", "ARM", 2, 0), F("MNE", "LVA", 2, 0), F("MNE", "ARM", 0, 0), F("LVA", "CYP", 1, 0),
    F("A", "B", 1, 0), F("C", "D", 0, 0), F("A", "C", 2, 0)];
  const g = groupTables(fin, [["ARM", "CYP"], ["B", "D"]]);
  check("Sélections : rang dans le groupe, pas au classement général", g.get("CYP").rang === 2 && g.get("ARM").rang === 3 && g.get("MNE").rang === 1 && g.get("A").rang === 1 && g.get("ARM").groupe === true && g.get("ARM").pts === 4);
  check("Sélections : aucun rang si les groupes ne se lisent pas (phase finale, données partielles)", groupTables([...fin, F("MNE", "A", 1, 0)], []) === null && groupTables([F("X", "Y", 1, 0)], []) === null);
}

// ---- 3 bis. Sélections nationales : classement Elo sur tous les matchs internationaux ----
console.log("\n— Sélections —");
{
  const R = SEED.ratings, P = SEED.params;
  const tb = nationsPredict(R[nationName("Türkiye")], R.Belgium, P), [lD, lE] = fitLambdas(tb), g = calculate_poisson_match(lD, lE);
  check("Turquie – Belgique (à domicile) : la Turquie garde de vraies chances", g.proba1 > 0.18 && g.proba1 < 0.33 && g.proba2 > g.proba1 && g.probaN > 0.2, `Turquie ${Math.round(100 * g.proba1)} % · nul ${Math.round(100 * g.probaN)} % · Belgique ${Math.round(100 * g.proba2)} %`);
  check("Marchés cohérents avec les probabilités Elo", Math.abs(g.proba1 - g.proba2 - (tb.p[0] - tb.p[2])) < 0.01 && Math.abs(lD + lE - tb.lam[0] - tb.lam[1]) < 1e-6);
  const eq = calculate_poisson_match(...fitLambdas(nationsPredict(1800, 1800, P))), big = calculate_poisson_match(...fitLambdas(nationsPredict(R.Spain, R["San Marino"], P)));
  check("Deux sélections de même niveau : léger avantage à celle qui reçoit", eq.proba1 > eq.proba2 && eq.proba1 < 0.5, `${Math.round(100 * eq.proba1)} % / ${Math.round(100 * eq.proba2)} %`);
  check("Très gros écart : très net favori", big.proba1 > 0.93, `Espagne – Saint-Marin : ${Math.round(100 * big.proba1)} %`);
  check("Noms des fournisseurs reconnus (Türkiye, Czechia, Bosnia-Herzegovina…)", ["Türkiye", "Czechia", "Bosnia-Herzegovina", "Republic of Ireland", "North Macedonia", "Northern Ireland", "Faroe Islands", "Kosovo", "Wales", "Scotland"].every((n) => nationName(n) in R));
  const up = applyResults(SEED, [{ ts: 1, home: "Turkey", away: "Belgium", hg: 2, ag: 0 }]);
  check("Une victoire fait monter la note, une défaite la fait baisser", up.get("Turkey") > R.Turkey + 10 && up.get("Belgium") < R.Belgium - 10 && Math.abs(up.get("Turkey") + up.get("Belgium") - R.Turkey - R.Belgium) < 1e-6);
  check("Ligue des Nations calculée par l'Elo des sélections, aucune inconnue", NL.predictions.every((x) => x.donnees.calcul === "elo-selections" && x.donnees.fiabilite === "élevée") && NL.modele.selections.inconnues.length === 0 && NL.predictions.some((x) => x.teams.domicile.elo > 1900), `notes au ${NL.modele.selections.notesAu}`);
  const worst = Math.min(...NL.predictions.filter((x) => x.teams.domicile.name !== "San Marino" && x.teams.exterieur.name !== "San Marino").flatMap((x) => [x.poisson.proba1, x.poisson.proba2]));
  check("Aucune grande sélection donnée perdante d'avance (moins de 5 %)", worst > 0.05, `plus faible probabilité de victoire : ${Math.round(100 * worst)} %`);
  check("/status indique l'état des sélections", (await get("/status")).selections["Ligue des Nations"]?.inconnues.length === 0);
}

// ---- 4. Face-à-face et détails ----
console.log("\n— Détails de match —");
const md = await get(`/match-details?matchId=${encodeURIComponent(p.matchId)}&source=football-data&teamDomId=${d.id}&teamExtId=${p.teams.exterieur.id}`);
check("Stats renvoyées par /match-details", md.stats.domicile.forme?.length === 5 && md.stats.domicile.classement?.rang >= 1);
check("Face-à-face football-data", md.h2h.length >= 1, `${md.h2h.length} matchs`);
const okOrient = md.h2h.every((h) => (h.scoreDom > h.scoreExt ? "domicile" : h.scoreDom < h.scoreExt ? "exterieur" : "nul") === h.vainqueur);
check("Face-à-face orienté vers l'équipe du match", okOrient);
check("Face-à-face sans aucun appel API (zéro risque de blocage)", calls.h2h === 0);
const L2 = await get("/league-predictions?leagueId=62");
const e = L2.predictions[0];
const md2 = await get(`/match-details?matchId=${e.matchId}&source=espn&teamDomId=${e.teams.domicile.id}&teamExtId=${e.teams.exterieur.id}`);
check("Face-à-face ESPN (Ligue 2, saison précédente)", md2.h2h.length >= 1, `${md2.h2h.length} matchs`);

// ---- 4 ter. Cartons, fautes, hors-jeu et corners des face-à-face (ESPN) ----
console.log("\n— Face-à-face : cartons, fautes, hors-jeu, corners —");
{
  const { simBox } = await import("./sim.mjs");
  const { extractBox, attachH2HStats, espnSlugFor } = await import("../src/h2hstats.js");
  const fdRows = WORLD["fd:FL1@2026"].concat(WORLD["fd:FL1@2025"]);
  const want = (m, i) => { const x = fdRows.find((y) => new Date(y.ts).toISOString().slice(0, 10) === m.date && y.hg === m.butsDomicile && y.ag === m.butsExterieur); return x && [...simBox("E" + x.id, "home"), ...simBox("E" + x.id, "away")]; };
  const mdS = await get(`/match-details?matchId=${encodeURIComponent(p.matchId)}&source=football-data&teamDomId=${d.id}&teamExtId=${p.teams.exterieur.id}&leagueId=61`);
  const allHave = mdS.h2h.length > 0 && mdS.h2h.every((m) => m.stats);
  check("Ligue 1 (football-data) : chiffres ESPN sur chaque face-à-face", allHave && !!mdS.h2hResume, `${mdS.h2h.length} match(s)`);
  const exact = mdS.h2h.every((m) => { const w = want(m); const s2 = m.stats; return w && [s2.domicile.jaunes, s2.domicile.rouges, s2.domicile.fautes, s2.domicile.horsJeu, s2.domicile.corners, s2.exterieur.jaunes, s2.exterieur.rouges, s2.exterieur.fautes, s2.exterieur.horsJeu, s2.exterieur.corners].join() === w.join(); });
  check("Chiffres exacts et du bon côté (équipe à domicile du match passé)", exact);
  const avgD = mdS.h2h.reduce((t, m) => t + (m.lieu === "domicile" ? m.stats.domicile.fautes : m.stats.exterieur.fautes), 0) / mdS.h2h.length;
  check("Moyenne par match pour l'équipe à domicile du match affiché", Math.abs(mdS.h2hResume.domicile.fautes - Math.round(avgD * 10) / 10) < 1e-9 && mdS.h2hResume.matchs === mdS.h2h.length, `fautes ${mdS.h2hResume.domicile.fautes}`);
  check("Aucune donnée interne envoyée au site", mdS.h2h.every((m) => !("cle" in m)));
  // Tous les matchs à venir de Ligue 1 et de Premier League ont leurs chiffres (rattrapage fini en 24 h)
  let tot = 0, full = 0; const qAt = JSON.parse(env.store.get("h2hs:all")).qAt;
  for (const lid of [61, 39]) for (const q of (await get(`/league-predictions?leagueId=${lid}`)).predictions.filter((x) => Date.parse(x.date) < qAt + 7 * 86400000)) { // matchs déjà dans la fenêtre de 7 jours lors de la dernière liste du robot
    const m2 = await get(`/match-details?matchId=${encodeURIComponent(q.matchId)}&source=football-data&teamDomId=${q.teams.domicile.id}&teamExtId=${q.teams.exterieur.id}&leagueId=${lid}`);
    if (!m2.h2h.length) continue;
    // Monde simulé : un match de Ligue 1 a été déplacé « en cours » après la copie ESPN (sim.mjs), ESPN ne peut donc pas le retrouver : on l'écarte
    const moved = m2.h2h.some((m) => { const x = fdRows.concat(WORLD["fd:PL@2026"], WORLD["fd:PL@2025"]).find((y) => new Date(y.ts).toISOString().slice(0, 10) === m.date && y.hg === m.butsDomicile && y.ag === m.butsExterieur); return !x || Object.values(WORLD).flat().every((y) => y.id !== "E" + x.id || y.ts !== x.ts); });
    if (moved) continue;
    tot++; if (m2.h2hResume && m2.h2h.every((m) => m.stats)) full++;
  }
  check("Tous les face-à-face des 7 prochains jours complétés (Ligue 1, Premier League)", tot > 0 && full === tot, `${full}/${tot} matchs`);
  // Belgique (SportAPI) : dans le monde simulé, ESPN n'a pas ces matchs → tout ou rien, aucun chiffre
  let bel = null;
  for (const q of (await get("/league-predictions?leagueId=144")).predictions) { const m2 = await get(`/match-details?matchId=${encodeURIComponent(q.matchId)}&source=sportapi&teamDomId=${q.teams.domicile.id}&teamExtId=${q.teams.exterieur.id}&leagueId=144`); if (m2.h2h.length) { bel = m2; break; } }
  check("Match introuvable chez ESPN : aucun chiffre (tout ou rien)", bel && bel.h2hResume === null && bel.h2h.every((m) => !m.stats));
  check("CAN : pas de compétition ESPN équivalente", espnSlugFor("sp:72+123") === null && espnSlugFor("sp:5") === "bel.1" && espnSlugFor("fd:CL") === "uefa.champions" && espnSlugFor("fd:PL") === "eng.1");
  const st = (await get("/status")).faceAFace;
  check("/status : suivi des chiffres de face-à-face", st && st.matchsAvecChiffres > 0 && typeof st.enAttente === "number", JSON.stringify(st));
  // Fiche ESPN réelle : chiffres en texte, équipe à domicile retrouvée par son identifiant
  const real = { boxscore: { teams: [
    { team: { id: "360" }, statistics: [["foulsCommitted", "14"], ["yellowCards", "2"], ["redCards", "0"], ["offsides", "0"], ["wonCorners", "4"]].map(([name, displayValue]) => ({ name, displayValue })) },
    { team: { id: "384" }, statistics: [["foulsCommitted", "14"], ["yellowCards", "3"], ["redCards", "0"], ["offsides", "3"], ["wonCorners", "4"]].map(([name, displayValue]) => ({ name, displayValue })) }] } };
  check("Lecture d'une vraie fiche ESPN (Crystal Palace – Man United, 30/11/2025)", extractBox(real, "384").join() === "3,0,14,3,4,2,0,14,0,4");
  check("Fiche sans hors-jeu : rien (jamais un chiffre inventé)", extractBox({ boxscore: { teams: [{ team: { id: "1" }, statistics: [{ name: "yellowCards", displayValue: "1" }] }, { team: { id: "2" }, statistics: [] }] } }, "1") === null);
  const rows = () => [{ cle: "a", lieu: "domicile" }, { cle: "b", lieu: "exterieur" }];
  const okAll = attachH2HStats(rows(), { m: { a: [1, 1, 0, 10, 2, 5, 2, 0, 12, 1, 3], b: [1, 0, 1, 9, 0, 4, 3, 0, 11, 2, 6] } });
  check("Un match sans chiffres sur deux : aucun chiffre affiché", attachH2HStats(rows(), { m: { a: [1, 1, 0, 10, 2, 5, 2, 0, 12, 1, 3], b: [1] } }).resume === null);
  check("Moyenne correcte (lieu inversé pris en compte)", okAll.resume.domicile.fautes === 10.5 && okAll.resume.exterieur.fautes === 10.5 && okAll.resume.domicile.jaunes === 2 && okAll.resume.domicile.rouges === 0 && okAll.resume.exterieur.rouges === 0.5, JSON.stringify(okAll.resume.domicile));
}

// ---- 4 bis. Nouveaux marchés et compositions ----
console.log("\n— Marchés et compositions —");
const P0 = L1.predictions[0].poisson;
check("Nouveaux marchés présents", ["miTemps", "rembourseSiNul", "butsDomicile", "butsExterieur", "victoireSansEncaisser", "victoireEtBTTS", "scoresExacts"].every((k) => k in P0));
check("Marchés cohérents (sans encaisser + avec BTTS = victoire)", Math.abs(P0.victoireSansEncaisser.dom + P0.victoireEtBTTS.dom - P0.proba1) < 0.003);
check("Forme : logos des adversaires", L1.predictions[0].teams.domicile.stats.formeDetail.every((f) => f.logo));
const C2 = (await get("/league-predictions?leagueId=2")).predictions[0];
check("Forme en coupe : adversaires de championnat nommés", C2.teams.domicile.stats.formeDetail.every((f) => !/^\d+$/.test(f.adversaire)));
// Les compositions arrivent équipe par équipe quand aucun match ne se joue : on cherche un match de Ligue 2 dont les deux onze sont là.
// (15/12/2026) Cherché aussi après 24 h de plus (section Verdict) : depuis les coupes nationales, le remplissage simulé dure 13 h
// de plus et la journée de croisière tombe sur d'autres matchs ; les compositions arrivent, un peu plus tard dans la simulation.
const findL2 = async () => {
  for (const q of (await get("/league-predictions?leagueId=62")).predictions) {
    const md = await get(`/match-details?matchId=${q.matchId}&source=espn&teamDomId=${q.teams.domicile.id}&teamExtId=${q.teams.exterieur.id}&leagueId=62`);
    if (md.compositions.domicile?.xi?.length === 11 && md.compositions.exterieur?.xi?.length === 11) return md;
  }
  return null;
};
let mdL2 = await findL2();
const mdL1 = await get(`/match-details?matchId=${p.matchId}&source=football-data&teamDomId=${d.id}&teamExtId=${p.teams.exterieur.id}&leagueId=61`);
check("Compositions football-data (via correspondance ESPN)", mdL1.compositions.domicile?.xi?.length === 11 || mdL1.compositions.exterieur?.xi?.length === 11);
console.log(`     info : ${calls.compos} compositions récupérées`);

// ---- 5. Verdict : pronostics figés puis comparés aux résultats ----
console.log("\n— Verdict —");
const allArchives = () => { const o = {}; for (const [k, v] of env.store) if (k.startsWith("archive:")) for (const e of Object.values(JSON.parse(v))) o[`${k}/${e.id}`] = e; return o; };
const snap = allArchives();
const started = Object.entries(snap).filter(([, e]) => e.ts < T);
for (let i = 0; i < 144; i++) { await tick(env, T); T += 600000; } // 24 h de plus
mdL2 ||= await findL2();
// (15/12/2026) League Cup : une source de plus, les onze arrivent encore un peu plus tard → jusqu'à 12 h de plus si besoin
for (let i = 0; !mdL2 && i < 72; i++) { await tick(env, T); T += 600000; if (i % 6 === 5) mdL2 = await findL2(); }
check("Compositions ESPN (Ligue 2)", mdL2?.compositions.domicile?.xi?.length === 11 && mdL2?.compositions.exterieur?.xi?.length === 11, mdL2?.compositions.domicile?.f);
const after = allArchives();
check("Pronostics figés après le coup d'envoi (jamais modifiés)", started.length >= 10 && started.every(([k, e]) => JSON.stringify(after[k]) === JSON.stringify(e)), `${started.length} matchs vérifiés`);
const V = await get("/verdict?leagueId=all");
check("Verdict : matchs terminés avec score et prono du moteur", V.success && V.matchs.length >= 10 && V.matchs.every((m) => m.score && m.moteur.prono), `${V.bilan.matchs} matchs`);
check("Verdict : taux de réussite calculés", [V.bilan["1N2"], V.bilan.doubleChance, V.bilan.plusMoins25].every((x) => x >= 0 && x <= 100), `1N2 ${V.bilan["1N2"]} % · double chance ${V.bilan.doubleChance} % · +/-2,5 ${V.bilan.plusMoins25} %`);
const okRes = V.matchs.every((m) => { const r = m.score.dom > m.score.ext ? "1" : m.score.dom < m.score.ext ? "2" : "N"; return m.juste["1N2"] === (m.moteur.prono === r); });
check("Verdict : « vu juste / raté » exact", okRes);
check("Verdict par compétition", (await get("/verdict?leagueId=61")).matchs.every((m) => m.leagueId === 61));
{ // Verdict : pronostics figés avant les drapeaux (logo vide) → le drapeau est remis à la lecture
  const { buildVerdict, archiveKey } = await import("../src/build.js");
  const { srcKey } = await import("../src/sources.js");
  const { LEAGUES } = await import("../src/config.js");
  const lg = LEAGUES[6], season = 2026, store = new Map(), t0 = Date.now() - 3600000;
  store.set(archiveKey(6, season), JSON.stringify({ 1: { id: 1, ts: t0, h: ["Guinea", null], a: ["Eritrea", null], p: [0.78, 0.14, 0.08], o25: 0.5, btts: 0.5, l: [2, 0.6], src: "sp" } }));
  store.set(srcKey(lg.src, season), JSON.stringify({ finished: [[1, 0, 0, 2, 1]] }));
  const env = { PRONO_CACHE: { get: async (k, t) => (store.has(k) ? (t === "json" ? JSON.parse(store.get(k)) : store.get(k)) : null), put: async () => {} } };
  const v = await buildVerdict(env, [6], season, Date.now(), 30);
  check("Verdict : drapeaux remis sur les sélections africaines", v.matchs.length === 1 && /flagcdn\.com\/w160\/gn\.png/.test(v.matchs[0].domicile.logo) && /flagcdn\.com\/w160\/er\.png/.test(v.matchs[0].exterieur.logo), JSON.stringify(v.matchs[0]?.domicile));
}
{ // « Favori ou nul » sur les duels serrés (choix de Kay, 6/12/2026) : affichage et jugement seulement, pas avant la mise en ligne
  const { buildVerdict, archiveKey, FAV_OU_NUL_DEPUIS } = await import("../src/build.js");
  const { srcKey } = await import("../src/sources.js");
  const { LEAGUES } = await import("../src/config.js");
  const season = 2026, store = new Map(), t1 = FAV_OU_NUL_DEPUIS + 86400000, t0 = FAV_OU_NUL_DEPUIS - 3600000;
  store.set(archiveKey(61, season), JSON.stringify({
    1: { id: 1, ts: t1, h: ["Lille", null], a: ["Lyon", null], p: [0.38, 0.28, 0.34], o25: 0.5, src: "fd" },        // serré, Lille favori, nul → juste
    2: { id: 2, ts: t1 + 1, h: ["Nice", null], a: ["Monaco", null], p: [0.34, 0.29, 0.37], o25: 0.5, src: "fd" },     // serré, Monaco favori, Nice gagne → raté
    3: { id: 3, ts: t1 + 2, h: ["PSG", null], a: ["Metz", null], p: [0.70, 0.18, 0.12], o25: 0.5, src: "fd" },        // pas serré : vainqueur sec
    4: { id: 4, ts: t0, h: ["Lens", null], a: ["Brest", null], p: [0.38, 0.28, 0.34], o25: 0.5, src: "fd" },          // serré mais joué avant la mise en ligne : inchangé
    5: { id: 5, ts: t1 + 3, h: ["Rennes", null], a: ["Angers", null], p: [0.55, 0.25, 0.20], o25: 0.5, src: "fd" },     // double chance 1X, nul
  }));
  store.set(srcKey(LEAGUES[61].src, season), JSON.stringify({ finished: [[1, 0, 0, 1, 1], [2, 0, 0, 2, 1], [3, 0, 0, 3, 0], [4, 0, 0, 1, 1], [5, 0, 0, 0, 0]] }));
  const env = { PRONO_CACHE: { get: async (k, t) => (store.has(k) ? (t === "json" ? JSON.parse(store.get(k)) : store.get(k)) : null), put: async () => {} } };
  const v = await buildVerdict(env, [61], season, t1 + 3600000, 30), by = Object.fromEntries(v.matchs.map((m) => [m.matchId, m]));
  check("Duel serré : « favori ou nul » annoncé et jugé (nul = vu juste)", by[1]?.moteur.favOuNul === "1X" && by[1].moteur.probaFavOuNul === 0.66 && by[1].juste.favOuNul === true && by[1].juste["1N2"] === false, JSON.stringify(by[1]?.moteur));
  check("Duel serré : favori à l'extérieur, victoire à domicile = raté", by[2]?.moteur.favOuNul === "X2" && by[2].juste.favOuNul === false);
  check("Match pas serré : vainqueur sec, rien ne change", by[3] && by[3].moteur.favOuNul === undefined && by[3].juste.favOuNul === undefined && by[3].juste["1N2"] === true);
  check("Duel serré joué avant la mise en ligne : pas réécrit", by[4] && by[4].moteur.favOuNul === undefined && by[4].juste["1N2"] === false);
  check("Double chance : un nul compte juste pour 1X et X2 (défaut corrigé le 6/12/2026)", by[5]?.moteur.doubleChance === "1X" && by[5].juste.doubleChance === true && by[1].moteur.doubleChance === "12" && by[1].juste.doubleChance === false, `${by[5]?.moteur.doubleChance} / ${by[1].moteur.doubleChance}`);
  check("Bilan « 1N2 justes » inchangé (calculé sur l'issue la plus probable)", v.bilan["1N2"] === 20, `${v.bilan["1N2"]} %`);
}
const LG = await get("/leagues");
const UP = await get("/upcoming");
check("Accueil : tous les matchs des 7 prochains jours, de plusieurs compétitions, triés par date", UP.success && UP.matchs.length >= 20 && new Set(UP.matchs.map((m) => m.leagueId)).size >= 6 && UP.matchs.every((m, i) => (i === 0 || Date.parse(m.date) >= Date.parse(UP.matchs[i - 1].date)) && Date.parse(m.date) < SIM.now + 7 * 86400000 && Math.abs(m.poisson.proba1 + m.poisson.probaN + m.poisson.proba2 - 1) < 0.01 && m.teams.domicile.name), `${UP.matchs.length} matchs, ${new Set(UP.matchs.map((m) => m.leagueId)).size} compétitions`);
{ const l1 = (await get("/league-predictions?leagueId=61")).predictions, next = LG.competitions.find((c) => c.id === 61).prochain;
  check("Compétitions : date du prochain match fournie pour le tri", LG.competitions.filter((c) => c.matchsAVenir > 0).every((c) => c.prochain) && Date.parse(next) === Math.min(...l1.map((p) => Date.parse(p.date)).filter((t) => t > SIM.now - 3 * 3600000)), next); }
check("Chaque compétition a son logo", LG.competitions.every((c) => /^https:\/\/a\.espncdn\.com\/i\/leaguelogos\/soccer\/500\/\d+\.png$/.test(c.logo)) && new Set(LG.competitions.map((c) => c.logo)).size === 29);
check("Liste des compétitions avec matchs à venir", LG.competitions.length === 29 && LG.competitions.find((c) => c.id === 71)?.matchsAVenir > 0, "Brésil inclus");
{
  const ksa = LG.competitions.find((c) => c.id === 307), P = (await get("/league-predictions?leagueId=307")).predictions || [];
  check("Arabie saoudite : compétition listée avec logo et matchs à venir", ksa?.matchsAVenir > 0 && /^https:\/\/.+2488\.png$/.test(ksa?.logo || ""), JSON.stringify(ksa));
  const sb = LG.competitions.find((c) => c.id === 136), PB = (await get("/league-predictions?leagueId=136")).predictions || [];
  check("Serie B : compétition listée avec logo et matchs à venir", sb?.matchsAVenir > 0 && /^https:\/\/.+\/99\.png$/.test(sb?.logo || ""), JSON.stringify(sb));
  check("Serie B : pronostics calculés avec logos des clubs (adresses)", PB.length > 0 && PB.every((p) => /^https?:\/\//.test(p.teams?.domicile?.logo || "") && /^https?:\/\//.test(p.teams?.exterieur?.logo || "")), `${PB.length} matchs`);
  check("Arabie saoudite : pronostics calculés avec logos des clubs (adresses)", P.length > 0 && P.every((p) => /^https?:\/\//.test(p.teams?.domicile?.logo || "") && /^https?:\/\//.test(p.teams?.exterieur?.logo || "")), `${P.length} matchs`);
}
// Coupes nationales (15/12/2026) : Coupe du Roi, Coupe d'Italie, FA Cup
console.log("\n— Coupes nationales —");
for (const [id, code, src, nom] of [[143, "cdr", "espn:esp.copa_del_rey", "Coupe du Roi"], [137, "ci", "espn:ita.coppa_italia", "Coupe d'Italie"], [45, "fa", "espn:eng.fa", "FA Cup"], [48, "lc", "espn:eng.league_cup", "League Cup"]]) {
  const c = LG.competitions.find((x) => x.id === id), P = (await get(`/league-predictions?leagueId=${id}`)).predictions || [];
  const am = AMATEURS[code], amAm = (WORLD[`${src}@2026`] || []).filter((m) => m.ts > SIM.now && am.has(m.h) && am.has(m.a)).length;
  check(`${nom} : listée avec son logo, matchs calculés`, c?.coupe && /^https:\/\/a\.espncdn\.com\/.+\.png$/.test(c.logo) && P.length > 0, `${P.length} matchs`);
  check(`${nom} : jamais un match entre deux petits clubs sans championnat suivi`, amAm > 0 && P.every((p) => !(am.has(p.teams.domicile.id) && am.has(p.teams.exterieur.id))), `${amAm} matchs de ce type écartés`);
  check(`${nom} : probabilités cohérentes et moteur « coupe + championnats »`, P.every((p) => Math.abs(p.poisson.proba1 + p.poisson.probaN + p.poisson.proba2 - 1) < 0.003));
  const fav = P.find((p) => !am.has(p.teams.domicile.id) && am.has(p.teams.exterieur.id)) || P.find((p) => am.has(p.teams.domicile.id) && !am.has(p.teams.exterieur.id));
  check(`${nom} : petit club signalé « non suivi » (jamais « 0 match »)`, P.filter((p) => am.has(p.teams.domicile.id) || am.has(p.teams.exterieur.id)).every((p) => p.donnees.nonSuivi && p.donnees.nonSuivi.domicile === am.has(p.teams.domicile.id) && p.donnees.nonSuivi.exterieur === am.has(p.teams.exterieur.id)) && P.filter((p) => !am.has(p.teams.domicile.id) && !am.has(p.teams.exterieur.id)).every((p) => !p.donnees.nonSuivi));
  if (fav) { const proClubHome = !am.has(fav.teams.domicile.id); check(`${nom} : le club pro est favori contre un petit club`, proClubHome ? fav.poisson.proba1 > fav.poisson.proba2 : fav.poisson.proba2 > fav.poisson.proba1, `${fav.teams.domicile.name} – ${fav.teams.exterieur.name} : ${(fav.poisson.proba1 * 100).toFixed(0)} / ${(fav.poisson.proba2 * 100).toFixed(0)}`); }
}
check("League Cup : premiers tours (août-septembre) non publiés, octobre à juin publiés", !cupRoundOpen(LEAGUES[48], Date.UTC(2026, 7, 26)) && !cupRoundOpen(LEAGUES[48], Date.UTC(2026, 8, 23)) && cupRoundOpen(LEAGUES[48], Date.UTC(2026, 11, 16)) && cupRoundOpen(LEAGUES[48], Date.UTC(2027, 1, 4)) && cupRoundOpen(LEAGUES[45], Date.UTC(2026, 7, 26)));
{ // écussons des petits clubs (SportScore) : seulement ceux sans écusson ESPN, un par un ; un club introuvable garde ses initiales
  const T = { 1: ["Antequera CF", null], 2: ["Villarreal", "https://a.espncdn.com/v.png"], 3: ["Club Inconnu", null] };
  const n = fillClubLogos(T, { Antequera: "https://img.thesports.com/ant.png", Villarreal: "https://img.thesports.com/vil.png" });
  check("Coupes nationales : écussons des petits clubs ajoutés un par un, ESPN jamais remplacé", n === 1 && T[1][1] === "https://img.thesports.com/ant.png" && T[2][1] === "https://a.espncdn.com/v.png" && T[3][1] === null && usesClubLogos(LEAGUES[143]) && usesClubLogos(LEAGUES[45]) && !usesClubLogos(LEAGUES[48]) && !usesClubLogos(LEAGUES[61]));
}
{ // écussons des coupes : jour à venir lu alors que SportScore n'avait pas encore le club → relu 6 h plus tard, pas avant
  const e = makeKV(), D = Date.UTC(2026, 11, 18, 20), seen = [];
  const cur = { teams: { a: ["Pontarlier", null], b: ["Saint-Étienne", "https://a.espncdn.com/s.png"] }, finished: [], upcoming: [["u1", "a", "b", D, "STATUS_SCHEDULED"]] };
  for (const [k, lg] of Object.entries(LEAGUES)) if (lg.src?.startsWith("espn:") && lg.sc) e.store.set(`src:${lg.src}@2026`, JSON.stringify(k === "143" ? cur : { teams: {}, finished: [], upcoming: [] }));
  const f0 = globalThis.fetch; let avec = false;
  globalThis.fetch = async (u) => { if (String(u).includes("competition=copa-del-rey")) seen.push(String(u)); return new Response(JSON.stringify({ matches: avec ? [{ home: "CA Pontarlier", home_logo: "https://img.thesports.com/pon.png", away: "AS Saint-Étienne", away_logo: "https://img.thesports.com/ste.png" }] : [] })); };
  const t0 = Date.UTC(2026, 11, 17, 12);
  await refreshClubLogos(e, t0); const n1 = seen.length;
  await refreshClubLogos(e, t0 + 3600e3); const n2 = seen.length;
  avec = true; await refreshClubLogos(e, t0 + 7 * 3600e3); const n3 = seen.length;
  await refreshClubLogos(e, t0 + 14 * 3600e3);
  globalThis.fetch = f0;
  check("Écussons des coupes : jour à venir relu toutes les 6 h tant qu'un club reste sans écusson, puis plus du tout", n1 === 1 && n2 === 1 && n3 === 2 && seen.length === 2, `${n1}/${n2}/${n3}/${seen.length}`);
}
{ // écussons des coupes : seuls les jours où joue un club sans écusson sont lus chez SportScore (Coupe du Roi d'abord dans LEAGUES)
  const e = makeKV(), D = Date.UTC(2026, 11, 16, 18), seen = [];
  const cur = { teams: { a: ["Antequera CF", null], b: ["Villarreal", "https://a.espncdn.com/v.png"], c: ["Real Madrid", "https://a.espncdn.com/r.png"] }, finished: [["f1", "c", "b", 1, 0, Date.UTC(2026, 10, 1, 20)]], upcoming: [["u1", "a", "b", D, "STATUS_SCHEDULED"]] };
  for (const [k, lg] of Object.entries(LEAGUES)) if (lg.src?.startsWith("espn:") && lg.sc) e.store.set(`src:${lg.src}@2026`, JSON.stringify(k === "143" ? cur : { teams: {}, finished: [], upcoming: [] }));
  const f0 = globalThis.fetch;
  globalThis.fetch = async (u) => { seen.push(String(u)); return new Response(JSON.stringify({ matches: [{ home: "Antequera", home_logo: "https://img.thesports.com/ant.png", away: "Villarreal CF", away_logo: "https://img.thesports.com/vil.png" }] })); };
  const r1 = await refreshClubLogos(e, Date.UTC(2026, 11, 15, 12));
  const r2 = await refreshClubLogos(e, Date.UTC(2026, 11, 15, 12, 10));
  globalThis.fetch = f0;
  check("Écussons des coupes : un seul jour lu (celui du club sans écusson), puis plus aucun appel pour cette coupe", seen.filter((u) => u.includes("competition=copa-del-rey")).length === 1 && seen[0].includes("competition=copa-del-rey") && seen[0].includes("date=2026-12-16") && /0 club/.test(r1?.msg || "") && r1.rebuild === 143 && !/Coupe du Roi/.test(r2?.msg ?? r2 ?? ""), `${seen.length} appel(s) · ${r1?.msg} · ensuite : ${r2?.msg ?? r2}`);
}
{ // écussons des coupes : la coupe qui joue le plus tôt passe en premier (pas l'ordre des numéros : FA Cup 45 avant Coupe du Roi 143)
  const e = makeKV(), seen = [], now = Date.UTC(2026, 11, 15, 12);
  const mk = (name, ts) => ({ teams: { a: [name, null], b: ["Gros Club", "https://a.espncdn.com/g.png"] }, finished: [], upcoming: [["u", "a", "b", ts, "STATUS_SCHEDULED"]] });
  for (const lg of Object.values(LEAGUES)) if (lg.src?.startsWith("espn:") && lg.sc) e.store.set(`src:${lg.src}@2026`, JSON.stringify({ teams: {}, finished: [], upcoming: [] }));
  e.store.set(`src:${LEAGUES[45].src}@2026`, JSON.stringify(mk("Petit Anglais", Date.UTC(2027, 0, 9, 15))));
  e.store.set(`src:${LEAGUES[143].src}@2026`, JSON.stringify(mk("Petit Espagnol", Date.UTC(2026, 11, 15, 20))));
  const f0 = globalThis.fetch;
  globalThis.fetch = async (u) => { seen.push(String(u)); return new Response(JSON.stringify({ matches: [] })); };
  await refreshClubLogos(e, now);
  globalThis.fetch = f0;
  check("Écussons des coupes : la coupe qui joue ce soir passe avant celle qui rejoue en janvier", seen.length > 0 && seen.every((u) => u.includes("competition=copa-del-rey")), seen.map((u) => u.match(/competition=([^&]+)/)?.[1]).join(", "));
}
check("Prolongation : un match gagné après prolongation compte nul à la 90e", res1N2(2, 1, true) === "N" && res1N2(2, 1) === "1" && res1N2(0, 1) === "2" && res1N2(1, 1) === "N");

// ---- 6. Panne football-data : bascule sur ESPN ----
console.log("\n— Secours —");
SIM.fdDown.add("FL1");
for (let i = 0; i < 6 * 15; i++) { await tick(env, T); T += 600000; } // 15 h de panne
const L1s = await get("/league-predictions?leagueId=61");
check("Panne > 12 h : Ligue 1 bascule sur la source de secours", L1s.modele.source === "secours" && L1s.count > 0, `${L1s.count} pronostics`);
SIM.fdDown.delete("FL1");
for (let i = 0; i < 6 * 4; i++) { await tick(env, T); T += 600000; }
check("Retour de football-data : source principale rétablie", (await get("/league-predictions?leagueId=61")).modele.source === "principale");

// ---- 6 bis. ESPN refuse les appels (403) : pause, puis reprise ----
console.log("\n— ESPN bloqué —");
{
  SIM.espnBlocked = true; calls.espnRefus = 0;
  for (let i = 0; i < 6 * 6; i++) { await tick(env, T); T += 600000; } // 6 h de blocage
  const st = await get("/status");
  check("ESPN refuse (403) : le robot se met en pause au lieu d'insister", st.espn.etat === "en pause" && calls.espnRefus <= 6, `${calls.espnRefus} appels refusés en 6 h (36 passages), pause jusqu'à ${st.espn.jusqua}`);
  check("Pendant la pause, les championnats football-data continuent", (await get("/league-predictions?leagueId=61")).count > 0 && st.sources.find((s) => s.source === "fd:FL1@2026").etat === "à jour");
  SIM.espnBlocked = false;
  // SportAPI refuse (429) : le robot note l'erreur, le reste du site continue, les pronostics déjà publiés restent
  SIM.spDown = true; calls.sp = 0;
  for (let i = 0; i < 6 * 8; i++) { await tick(env, T); T += 600000; }
  const stS = await get("/status");
  check("SportAPI en panne : erreur notée, les autres compétitions continuent", stS.sources.filter((x) => x.source.startsWith("sp:") && x.source.endsWith("@2026")).every((x) => x.etat.startsWith("erreur")) && (await get("/league-predictions?leagueId=61")).count > 0 && (await get("/league-predictions?leagueId=144")).count >= 5, `${calls.sp} appel(s) refusé(s) en 8 h`);
  SIM.spDown = false;
  for (let i = 0; i < 6 * 6; i++) { await tick(env, T); T += 600000; } // ESPN répond de nouveau
  const st2 = await get("/status");
  check("SportAPI répond de nouveau : reprise automatique", st2.sources.filter((s) => s.source.startsWith("sp:")).every((s) => s.etat === "à jour"));
  check("ESPN répond de nouveau : reprise automatique", st2.espn.etat === "ok" && st2.sources.filter((s) => s.source.startsWith("espn:")).every((s) => !s.etat.startsWith("erreur")), st2.progression);
}

// ---- 7. Sécurité de fonctionnement ----
console.log("\n— Robustesse —");
const env2 = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", ...makeKV() };
const r = await worker.fetch(new Request("https://w/league-predictions?leagueId=39"), env2, {});
const j = await r.json();
check("Site utilisable avant le premier passage du robot", j.success && j.count === 10);
check("Compétition inconnue : réponse vide propre", (await get("/league-predictions?leagueId=999")).count === 0);
check("Route inconnue : erreur 404 propre", (await worker.fetch(new Request("https://w/xyz"), env, {})).status === 404);
const failEnv = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", ...makeKV() };
const saved = globalThis.fetch; globalThis.fetch = async () => ({ ok: false, status: 429 });
const rep = await runRobot(failEnv, SIM.now);
globalThis.fetch = saved;
check("API en panne : le robot note l'erreur sans planter", rep.filter((x) => x.includes("@")).every((x) => x.includes("ERREUR")));
const s = calculate_poisson_match(1.4, 1.1);
{
  // Identifiants numériques ou en texte : exactement les mêmes forces, statistiques et probabilités
  const raw = WORLD["fd:FL1@2025"].filter((m) => m.ts < NOW).map((m) => ({ id: m.id, homeId: m.h, awayId: m.a, hg: m.hg, ag: m.ag, ts: m.ts, season: 2025 }));
  const asText = raw.map((m) => ({ ...m, homeId: String(Number(m.homeId)), awayId: String(Number(m.awayId)) }));
  const asNum = raw.map((m) => ({ ...m, homeId: Number(m.homeId), awayId: Number(m.awayId) }));
  const mT = buildModel(asText), mN = buildModel(asNum);
  const [dT, eT] = [asText[0].homeId, asText[0].awayId], [dN, eN] = [Number(dT), Number(eT)];
  const pT = calculate_match_prediction({ matchId: 1, teamDomId: dT, teamExtId: eT, date: "2026-01-01" }, { model: mT, leagueId: 61, season: 2025 });
  const pN = calculate_match_prediction({ matchId: 1, teamDomId: dN, teamExtId: eN, date: "2026-01-01" }, { model: mN, leagueId: 61, season: 2025 });
  check("Identifiants numériques ou texte : mêmes forces, mêmes probabilités, mêmes statistiques", JSON.stringify(mT.ratings) === JSON.stringify(mN.ratings) && JSON.stringify(pT.poisson) === JSON.stringify(pN.poisson) && JSON.stringify(teamStats(dT, asText)) === JSON.stringify(teamStats(dN, asNum)) && Object.keys(mT.ratings).length > 10 && mN.ratings[dN].played > 10, `${Object.keys(mN.ratings).length} équipes`);
}
{
  // Le chargement de l'historique SportAPI passe devant les matchs en direct (sinon il reste bloqué les soirs de matchs)
  const src = [{ src: "espn:uefa.nations", season: 2026, kind: "live", main: true }, { src: "sp:16", season: 2025, kind: "history", main: false }];
  const idx = { "espn:uefa.nations@2026": { updatedAt: 0, complete: true, live: true, nextTs: NOW - 600000 }, "sp:16@2025": { updatedAt: NOW - 3000000, complete: false } };
  check("Robot : l'historique SportAPI incomplet passe avant les matchs en direct", pickDue(src, idx, NOW)[0].src === "sp:16");
}
{
  // Jour de nombreux matchs : quand toutes les places vont aux matchs en direct, la source oubliée depuis plus de 4 h obtient une place en plus
  const H = 3600000, live = (src) => ({ src, season: 2026, kind: "live", k: `${src}@2026`, urgent: true });
  const late = { src: "espn:ksa.1", season: 2026, kind: "live", k: "espn:ksa.1@2026", urgent: false };
  const recent = { src: "espn:sco.1", season: 2026, kind: "live", k: "espn:sco.1@2026", urgent: false };
  const due = ["espn:eng.1", "espn:esp.1", "espn:ita.1", "espn:ger.1"].map(live);
  const idx = { "espn:ksa.1@2026": { updatedAt: NOW - 12 * H }, "espn:sco.1@2026": { updatedAt: NOW - 3.5 * H } };
  const r1 = withStarved(due, [...due, recent, late], idx, NOW);
  const r2 = withStarved(due, [...due, recent], idx, NOW);
  const r3 = withStarved([due[0], recent], [due[0], recent, late], idx, NOW);
  check("Robot : une source oubliée depuis plus de 4 h a une place même quand les matchs en direct prennent tout", r1.length === 5 && r1[4] === late && r2.length === 4 && r3.length === 2, `${r1.length}/${r2.length}/${r3.length}`);
}
check("Probabilités 1N2 = 100 %", Math.abs(s.proba1 + s.probaN + s.proba2 - 1) < 0.003);


// ---- 8. Arène : comptes, pronostics des joueurs, notation, classement ----
console.log("\n— Scores en direct —");
{
  const { resetLive, pairMatches, nameSim, espnEvents, scEvents, LIVE_SP_KEY } = await import("../src/live.js");
  SIM.scDown = true; // les tests ci-dessous vérifient d'abord le secours SportAPI ; SportScore est testé à la fin de cette section
  // Rapprochement des matchs entre football-data / SportAPI et ESPN (noms différents d'un fournisseur à l'autre)
  const K = Date.UTC(2026, 10, 14, 20, 0);
  const ours = [
    { key: "a", ts: K, dom: "Paris Saint-Germain FC", ext: "Olympique de Marseille" }, { key: "b", ts: K, dom: "Stade Rennais FC 1901", ext: "AS Monaco FC" },
    { key: "c", ts: K, dom: "Manchester City FC", ext: "Borussia Dortmund" }, { key: "d", ts: K, dom: "1. FC Köln", ext: "FC Bayern München" },
    { key: "e", ts: K + 2 * 3600000, dom: "Galatasaray SK", ext: "İstanbul Başakşehir FK" }, { key: "f", ts: K, dom: "Racing Club de Lens", ext: "LOSC Lille" },
  ];
  const evs = [
    { id: 1, ts: K, home: "Manchester United", away: "Borussia Monchengladbach" }, { id: 2, ts: K, home: "Rennes", away: "Monaco" }, { id: 3, ts: K, home: "Paris Saint-Germain", away: "Marseille" },
    { id: 4, ts: K, home: "Manchester City", away: "Borussia Dortmund" }, { id: 5, ts: K + 300000, home: "FC Cologne", away: "Bayern Munich" }, { id: 6, ts: K + 2 * 3600000, home: "Galatasaray", away: "Istanbul Basaksehir" },
  ];
  const pm = pairMatches(ours, evs);
  check("Direct : chaque match retrouve le bon match ESPN malgré les noms différents (PSG, Rennes, Köln, Başakşehir…)", pm.get("a")?.id === 3 && pm.get("b")?.id === 2 && pm.get("c")?.id === 4 && pm.get("d")?.id === 5 && pm.get("e")?.id === 6, [...pm].map(([k, v]) => k + "→" + v.id).join(" "));
  check("Direct : un match absent d'ESPN ne prend pas le score d'un autre", !pm.has("f") && nameSim("Manchester City FC", "Manchester United") < 1);
  check("Direct : ESPN « pas commencé » ou reporté = aucun score affiché", espnEvents({ events: [{ id: 1, date: "2026-11-01T12:30Z", status: { type: { name: "STATUS_SCHEDULED", state: "pre" } }, competitions: [{ competitors: [{ homeAway: "home", score: "0", team: {} }, { homeAway: "away", score: "0", team: {} }] }] }, { id: 2, date: "2026-11-01T12:30Z", status: { type: { name: "STATUS_POSTPONED", state: "post" } }, competitions: [{ competitors: [{ homeAway: "home", score: "0", team: {} }, { homeAway: "away", score: "0", team: {} }] }] }] }).length === 0);

  // Quatre matchs en cours : Ligue 1 (football-data → ESPN), Ligue 2 (ESPN), Belgique (SportAPI), Turquie (SportAPI → ESPN)
  const L = SIM.now, KO = L + 245 * 60000;
  const next = (k) => WORLD[k].filter((m) => m.ts > KO + 3600000).sort((a, b) => a.ts - b.ts)[0];
  const l1 = next("fd:FL1@2026"), l1e = WORLD["espn:fra.1@2026"].find((m) => m.id === "E" + l1.id), l2 = next("espn:fra.2@2026"), be = next("sp:5@2026"), tr = next("sp:16@2026");
  Object.assign(l1, { ts: KO }); Object.assign(l1e, { ts: KO, lh: 2, la: 1, clock: "55'" });
  Object.assign(l2, { ts: KO, lh: 0, la: 1, clock: "55'" }); Object.assign(be, { ts: KO, lh: 1, la: 1 }); Object.assign(tr, { ts: KO, lh: 0, la: 0 });
  const trE = { id: "Etr", h: "xtur1_0", a: "xtur1_1", ts: KO, hg: 3, ag: 0, lh: 3, la: 0, clock: "55'", hn: `Equipe ${tr.h} SK`, an: `Équipe ${tr.a}` };
  WORLD["espn:tur.1@2026"] = WORLD["espn:tur.1@2026"].filter((m) => Math.abs(m.ts - KO) > 3 * 3600000).concat([trE]);
  resetLive();
  const empty = { ...makeKV() }, c0 = calls.espn + calls.sp;
  const none = await (await worker.fetch(new Request("https://w/live"), empty, {})).json(), noCalls = calls.espn + calls.sp === c0;
  resetLive();
  for (let i = 0; i <= 30; i++) await tick(env, L + i * 600000); // le robot apprend les nouveaux horaires ; les matchs sont à la 55e minute
  const up = (await get("/upcoming")).matchs;
  const has = (lid, m) => up.some((x) => x.leagueId === lid && String(x.matchId) === String(m.id) && Date.parse(x.date) === KO);
  check("Direct : les 4 matchs en cours sont dans la liste du site", has(61, l1) && has(62, l2) && has(144, be) && has(203, tr), [has(61, l1), has(62, l2), has(144, be), has(203, tr)].join() + " " + JSON.stringify(up.filter((x) => [l1.id, l2.id, be.id, tr.id].includes(x.matchId)).map((x) => [x.leagueId, x.date, x.status])) + new Date(KO).toISOString());
  resetLive();
  const e0 = calls.espn, s0 = calls.sp, w0 = env.stats.writes;
  const live = await get("/live"), M = live.matchs;
  check("Direct : aucun match en cours = aucun score, aucun appel", none.success && Object.keys(none.matchs).length === 0 && noCalls);
  check("Direct Ligue 1 (football-data) : score et minute lus chez ESPN", M[`61:${l1.id}`]?.d === 2 && M[`61:${l1.id}`].e === 1 && M[`61:${l1.id}`].min === "55'" && M[`61:${l1.id}`].etat === "live", JSON.stringify(M[`61:${l1.id}`]));
  check("Direct Ligue 2 (ESPN) : score et minute", M[`62:${l2.id}`]?.d === 0 && M[`62:${l2.id}`].e === 1 && M[`62:${l2.id}`].min === "55'");
  check("Direct Belgique (SportAPI) : score avec l'heure du relevé, sans minute", M[`144:${be.id}`]?.d === 1 && M[`144:${be.id}`].e === 1 && M[`144:${be.id}`].at === SIM.now && !M[`144:${be.id}`].min, JSON.stringify(M[`144:${be.id}`]));
  check("Direct Turquie : score et minute lus chez ESPN (pas d'attente de 15 min)", M[`203:${tr.id}`]?.d === 3 && M[`203:${tr.id}`].min === "55'" && !M[`203:${tr.id}`].at, JSON.stringify(M[`203:${tr.id}`]));
  // 30 minutes de visiteurs qui interrogent le site chaque minute
  const t0 = SIM.now;
  be.lh = 2;
  let seen = null;
  for (let i = 1; i <= 30; i++) { SIM.now = t0 + i * 60000; const r = await get("/live"); if (!seen && r.matchs[`144:${be.id}`]?.d === 2) seen = i; }
  check("Direct : SportAPI appelé une fois tous les quarts d'heure au plus (quota gratuit)", calls.sp - s0 <= 3, `${calls.sp - s0} appels en 30 min`);
  check("Direct : but en Belgique visible au relevé suivant (15 min au plus)", seen && seen <= 15, `vu après ${seen} min`);
  check("Direct : ESPN appelé une fois par minute et par compétition au plus", calls.espn - e0 <= 31 * new Set(up.filter((x) => Date.parse(x.date) <= t0 + 30 * 60000).map((x) => x.leagueId)).size, `${calls.espn - e0} appels en 30 min`);
  check("Direct : presque aucune écriture dans le cache (limite gratuite 1000/jour)", env.stats.writes - w0 <= 3, `${env.stats.writes - w0} écritures en 30 min`);
  // SportAPI en panne ou quota atteint : le dernier score reste, avec son heure, et on n'insiste pas
  SIM.spDown = true; const s1 = calls.sp, before = (await get("/live")).matchs[`144:${be.id}`];
  for (let i = 31; i <= 60; i++) { SIM.now = t0 + i * 60000; l1e.ht = i < 40; await get("/live"); }
  const down = (await get("/live")).matchs;
  check("Direct : SportAPI en panne = dernier score connu avec son heure, 2 essais par demi-heure au plus", down[`144:${be.id}`]?.d === 2 && down[`144:${be.id}`].at === before.at && calls.sp - s1 <= 3, `${calls.sp - s1} essais`);
  SIM.spDown = false;
  l1e.ht = true; resetLive(); SIM.now = t0 + 61 * 60000;
  const ht = (await get("/live")).matchs[`61:${l1.id}`];
  check("Direct : mi-temps signalée, sans minute", ht?.etat === "mt" && !ht.min);
  l1e.ht = false; SIM.espnBlocked = true; resetLive();
  const blk = await get("/live");
  check("Direct : ESPN bloqué = pas de score inventé, le reste répond", blk.success && !blk.matchs[`61:${l1.id}`] && blk.matchs[`144:${be.id}`]?.d === 2);
  SIM.espnBlocked = false; resetLive(); SIM.now = KO + 140 * 60000;
  const fin = (await get("/live")).matchs;
  check("Direct : score final « terminé » dès le coup de sifflet", fin[`61:${l1.id}`]?.etat === "fin" && fin[`61:${l1.id}`].d === l1e.hg && fin[`144:${be.id}`]?.etat === "fin" && fin[`144:${be.id}`].d === be.hg, JSON.stringify([fin[`61:${l1.id}`], fin[`144:${be.id}`]]));
  check("Direct : la clé SportAPI n'apparaît jamais dans la réponse", !JSON.stringify(fin).includes("sp_test") && env.store.has(LIVE_SP_KEY));
  await tick(env, SIM.now); await tick(env, SIM.now + 600000);

  // Coup d'envoi retardé (fréquent en CAN) : au relevé, SportAPI ne le donne pas encore « en direct » → nouvel essai après 5 min, pas 15
  const S = SIM.now, be2 = WORLD["sp:5@2026"].filter((m) => m !== be && m.ts > S + 3 * 3600000).sort((a, b) => a.ts - b.ts)[0];
  Object.assign(be2, { ts: S + 20 * 60000, lateUntil: S + 24 * 60000, lh: 0, la: 1 });
  // Le robot doit relire SportAPI avant le coup d'envoi : on fait comme s'il ne l'avait pas relu depuis 4 h et savait qu'un match approche
  // (sinon le test dépend du hasard des passages précédents, constaté le 19/11/2026 en déplaçant la collecte des cartons)
  { const ix = JSON.parse(env.store.get("robot:index")); for (const k of Object.keys(ix)) if (k.startsWith("sp:") && k.endsWith("@2026")) { ix[k].updatedAt = S - 4 * 3600000; ix[k].nextTs = be2.ts; } env.store.set("robot:index", JSON.stringify(ix)); }
  for (const dt of [0, 10, 20]) await tick(env, S + dt * 60000);
  resetLive(); SIM.now = S + 21 * 60000;
  const r0 = (await get("/live")).matchs, sp0 = calls.sp;
  let seen2 = null;
  for (let i = 22; i <= 40; i++) { SIM.now = S + i * 60000; const r = await get("/live"); if (!seen2 && r.matchs[`144:${be2.id}`]) seen2 = i - 21; }
  check("Direct : coup d'envoi retardé = pas de score inventé au premier relevé", !r0[`144:${be2.id}`], JSON.stringify(r0[`144:${be2.id}`]));
  check("Direct : coup d'envoi retardé = le score apparaît 5 à 6 minutes plus tard (pas 15)", seen2 && seen2 >= 5 && seen2 <= 6 && (await get("/live")).matchs[`144:${be2.id}`]?.e === 1, `vu après ${seen2} min`);
  check("Direct : coup d'envoi retardé = peu d'appels SportAPI en plus", calls.sp - sp0 <= 2, `${calls.sp - sp0} appels en 19 min`);

  // ---- SportScore : source principale du direct pour la Belgique, l'Écosse et la CAN ----
  check("SportScore : lecture des statuts (en direct, mi-temps, terminé, pas commencé, scores absents)", (() => { const e = scEvents({ matches: [
    { home: "A", away: "B", home_score: "1", away_score: "0", status: "live", status_text: "2nd half", time: "2026-11-13T13:00:00+00:00" },
    { home: "C", away: "D", home_score: "0", away_score: "0", status: "live", status_text: "Half time", time: "2026-11-13T13:00:00+00:00" },
    { home: "E", away: "F", home_score: "2", away_score: "2", status: "finished", status_text: "Ended", time: "2026-11-13T13:00:00+00:00" },
    { home: "G", away: "H", home_score: null, away_score: null, status: "upcoming", status_text: "Not started", time: "2026-11-13T13:00:00+00:00" },
    { home: "I", away: "J", home_score: null, away_score: null, status: "live", status_text: "1st half", time: "2026-11-13T13:00:00+00:00" }] }); return e[0].etat === "live" && e[0].per === 2 && e[1].etat === "mt" && e[2].etat === "fin" && e[3].etat === null && e[4].etat === null; })());
  SIM.scDown = false; resetLive();
  const S3 = SIM.now, be3 = WORLD["sp:5@2026"].filter((m) => m !== be && m !== be2 && m.ts > S3 + 3 * 3600000).sort((a, b) => a.ts - b.ts)[0], can2 = WORLD["sp:72@2026"].filter((m) => m.ts > S3 + 3 * 3600000).sort((a, b) => a.ts - b.ts)[0];
  Object.assign(be3, { ts: S3 + 20 * 60000, lateUntil: S3 + 23 * 60000, lh: 1, la: 0 }); Object.assign(can2, { ts: S3 + 20 * 60000, lh: 0, la: 0, ht: true });
  for (const dt of [0, 10, 20]) await tick(env, S3 + dt * 60000);
  resetLive(); SIM.now = S3 + 21 * 60000;
  const sp1 = calls.sp, sc1 = calls.sc || 0, r1 = (await get("/live")).matchs;
  check("SportScore : coup d'envoi retardé (« pas commencé ») = aucun score inventé, SportAPI pas appelé", !r1[`144:${be3.id}`] && calls.sp === sp1 && (calls.sc || 0) > sc1);
  check("SportScore : mi-temps de la CAN signalée dès le premier relevé", r1[`6:${can2.id}`]?.etat === "mt" && r1[`6:${can2.id}`].d === 0 && !r1[`6:${can2.id}`].at, JSON.stringify(r1[`6:${can2.id}`]));
  SIM.now = S3 + 25 * 60000; can2.ht = false;
  const r2 = (await get("/live")).matchs, b3 = r2[`144:${be3.id}`];
  check("SportScore : score et période de la Belgique (noms écrits autrement), sans heure de relevé", b3?.d === 1 && b3.e === 0 && b3.etat === "live" && b3.per === 1 && !b3.at, JSON.stringify(b3));
  check("SportScore : plus aucun appel SportAPI pour ces compétitions", calls.sp === sp1, `${calls.sp - sp1} appels`);
  const sc2 = calls.sc;
  for (let i = 26; i <= 35; i++) { SIM.now = S3 + i * 60000; await get("/live"); }
  check("SportScore : un appel par minute et par compétition au plus (10 min, 3 compétitions)", calls.sc - sc2 <= 10 * 3, `${calls.sc - sc2} appels`);
  check("SportScore : aucune clé envoyée tant qu'il n'y en a pas, aucune écriture cache en plus", SIM.scAuth === null);
  env.SPORTSCORE_KEY = "sc_test"; resetLive(); SIM.now = S3 + 40 * 60000; await get("/live");
  check("SportScore : la clé gratuite est envoyée dans l'en-tête X-Api-Key quand elle existe", SIM.scAuth === "sc_test"); delete env.SPORTSCORE_KEY;
  SIM.scDown = true; resetLive(); SIM.now = S3 + 45 * 60000;
  const r3 = (await get("/live")).matchs;
  check("SportScore en panne : retour automatique à SportAPI (avec l'heure du relevé)", r3[`144:${be3.id}`]?.d === 1 && r3[`144:${be3.id}`].at === SIM.now && calls.sp > sp1, JSON.stringify(r3[`144:${be3.id}`]));
  SIM.scDown = false; resetLive(); SIM.now = be3.ts + 135 * 60000;
  const r4 = (await get("/live")).matchs;
  check("SportScore : score final « terminé » avec le résultat exact", r4[`144:${be3.id}`]?.etat === "fin" && r4[`144:${be3.id}`].d === be3.hg && r4[`144:${be3.id}`].e === be3.ag && !r4[`144:${be3.id}`].per, JSON.stringify(r4[`144:${be3.id}`]));
}

console.log("\n— Arène —");
{
  const d1 = await makeD1();
  const A = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", ...makeKV(), DB: d1.DB };
  // Lundi 9 nov. 2026, 9 h (Paris) : début de semaine
  let t = Date.UTC(2026, 10, 9, 8, 0);
  const run = async (until) => { for (; t <= until; t += 600000) { SIM.now = t; await runRobot(A, t); } SIM.now = t; };
  await run(t + 40 * 600000);
  const call = async (path, { body, token, method } = {}) => {
    const r = await worker.fetch(new Request("https://w" + path, { method: method || (body ? "POST" : "GET"), headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "CF-Connecting-IP": "1.2.3.4" }, body: body ? JSON.stringify(path === "/account/signup" && !("accepte" in body) ? { ...body, accepte: true } : body) : undefined }), A, { waitUntil() {} });
    return { status: r.status, ...(await r.json()) };
  };

  // Comptes
  const s1 = await call("/account/signup", { body: { pseudo: "Zizou", email: "Zizou@Exemple.fr", motDePasse: "motdepasse1" } });
  check("Inscription : compte créé et connecté", s1.status === 200 && s1.token?.length === 64 && s1.pseudo === "Zizou");
  const stored = d1.raw.prepare("SELECT * FROM joueurs").all()[0];
  // Chat IA (11/12/2026) : réservé aux inscrits, 10 questions par jour, clé absente = message clair
  {
    const { handleChat, chatQuota, CHAT_PER_DAY } = await import("../src/chat.js"); const { auth } = await import("../src/arena.js");
    const req = (body, token) => new Request("https://w/chat", { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) });
    let sent = null;
    let calls400 = 0;
    const fake = async (url, init) => { sent = JSON.parse(init.body); if (sent.tools && calls400 < 1) { calls400++; return new Response("{}", { status: 400 }); } return new Response(JSON.stringify({ content: [{ type: "text", text: "Réponse de test." }], stop_reason: "end_turn" }), { status: 200 }); };
    const tryChat = async (env, body, token, now = t) => { try { return await handleChat(env, req(body, token), now, fake); } catch (e) { return { status: e.status, error: e.message }; } };
    check("Chat IA : refusé sans compte", (await tryChat({ ...A, ANTHROPIC_API_KEY: "k" }, { question: "Salut" })).status === 401);
    check("Chat IA : clé absente = « pas encore activé »", (await tryChat(A, { question: "Salut" }, s1.token)).status === 503);
    const C = { ...A, ANTHROPIC_API_KEY: "k" };
    const r1 = await tryChat(C, { question: "Qui est favori ?", historique: [{ role: "user", content: "x" }, { role: "assistant", content: "y" }, { role: "user", content: "sans réponse" }] }, s1.token);
    check("Chat IA : réponse et compteur (9 restantes)", r1.success && r1.reponse === "Réponse de test." && r1.restantes === CHAT_PER_DAY - 1, JSON.stringify(r1));
    check("Chat IA : messages alternés, question sans réponse retirée", sent && sent.messages.length === 3 && sent.messages.map((m) => m.role).join() === "user,assistant,user" && sent.messages[2].content === "Qui est favori ?");
    check("Chat IA : recherche web refusée → nouvelle demande sans elle", calls400 === 1 && !sent.tools);
    check("Chat IA : les buts (+2,5, les deux marquent) sont dans la liste des matchs, et le chat sait que le site les publie (15/12)", (/\+2,5 buts \d+ %/.test(sent.system) || /Aucun match à venir/.test(sent.system)) && /Ne dis JAMAIS que le site ne propose pas/.test(sent.system));
    check("Chat IA : les probabilités du site sont dans le contexte", /Matchs à venir sur Duel Prono|Aucun match à venir/.test(sent.system) && /Aucun conseil de mise/.test(sent.system) && sent.model === "claude-haiku-5-5");
    const L61 = await call("/league-predictions?leagueId=61", { token: s1.token }), m61 = L61.predictions?.[0];
    const rm = m61 ? await tryChat(C, { question: "Et ce match ?", leagueId: 61, matchId: m61.matchId }, s1.token) : null;
    check("Chat IA : sur la page d'un duel, le match ouvert est dans le contexte (probabilités du site)", rm?.success && sent.system.includes("Match ouvert par le joueur") && sent.system.includes(m61.teams.domicile.name), sent?.system?.slice(-400));
    { // 15/12/2026 : recherche web en pause (pause_turn) reprise, réponse vide → nouvelle demande sans recherche, jamais « pas de réponse »
      const seq = []; let k = 0;
      const fake2 = async (url, init) => { const b = JSON.parse(init.body); seq.push(b); k++;
        if (k === 1) return new Response(JSON.stringify({ content: [{ type: "server_tool_use", id: "s1", name: "web_search", input: { query: "Liverpool blessés" } }], stop_reason: "pause_turn" }), { status: 200 });
        if (k === 2) return new Response(JSON.stringify({ content: [{ type: "thinking", thinking: "" }], stop_reason: "max_tokens" }), { status: 200 });
        return new Response(JSON.stringify({ content: [{ type: "text", text: "Salah est incertain." }], stop_reason: "end_turn" }), { status: 200 }); };
      const r2 = await handleChat(C, req({ question: "Les absents de Liverpool ?" }, s1.token), t, fake2);
      check("Chat IA : pause de la recherche web reprise, puis réponse vide rattrapée sans recherche web", r2.reponse === "Salah est incertain." && seq.length === 3 && seq[1].messages.at(-1).role === "assistant" && seq[1].messages.at(-1).content[0].type === "server_tool_use" && seq[1].tools && !seq[2].tools && seq[0].max_tokens >= 4000 && seq[0].output_config?.effort === "low", JSON.stringify(seq.map((b) => [b.messages.length, !!b.tools])));
    }
    { // 15/12/2026 (revue) : refus de l'IA rattrapé ; réponse toujours vide = erreur claire et question non décomptée ; vieille réponse vide retirée de l'historique
      const seq = [];
      const refus = async (url, init) => { const b = JSON.parse(init.body); seq.push(b); return new Response(JSON.stringify(seq.length === 1 ? { content: [], stop_reason: "refusal" } : { content: [{ type: "text", text: "Voilà." }], stop_reason: "end_turn" }), { status: 200 }); };
      const r3 = await handleChat(C, req({ question: "Qui gagne ?", historique: [{ role: "user", content: "Bonjour" }, { role: "assistant", content: "Je n'ai pas de réponse à cette question." }, { role: "user", content: "Et Lens ?" }, { role: "assistant", content: "Lens est 2e." }] }, s1.token), t, refus);
      check("Chat IA : refus de l'IA → nouvelle demande sans recherche web", r3.reponse === "Voilà." && seq.length === 2 && !seq[1].tools);
      check("Chat IA : ancienne réponse vide retirée de l'historique avec sa question", seq[0].messages.length === 3 && !JSON.stringify(seq[0].messages).includes("pas de réponse") && seq[0].messages[0].content === "Et Lens ?", JSON.stringify(seq[0].messages));
      const avant = r3.restantes;
      const vide = async () => new Response(JSON.stringify({ content: [{ type: "thinking", thinking: "" }], stop_reason: "end_turn" }), { status: 200 });
      let err = null; try { await handleChat(C, req({ question: "Rien ?" }, s1.token), t, vide); } catch (e) { err = e; }
      const q = await chatQuota(C, await auth(C, req({}, s1.token), t), t);
      check("Chat IA : réponse toujours vide → erreur claire, question non décomptée", err?.status === 502 && /pas été décomptée/.test(err.message) && q.restantes === avant, JSON.stringify([err?.message, q, avant]));
    }
    { const { listContext } = await import("../src/chat.js"); const T0 = Date.UTC(2026, 11, 13, 13, 45);
      const mk = (id, iso) => ({ matchId: id, leagueId: 135, date: iso, teams: { domicile: { name: "SS Lazio" }, exterieur: { name: "AS Roma" } }, poisson: { proba1: 0.4, probaN: 0.3, proba2: 0.3 } });
      const txt = listContext({ matchs: [mk("1", "2026-12-13T11:30:00Z"), mk("2", "2026-12-12T09:00:00Z")] }, T0, { "135:1": { d: 2, e: 1, etat: "fin" } });
      check("Chat IA : match joué il y a 2 h 15 encore connu, avec probabilités d'avant-match et score final (Lazio – Roma, 13/12)", /commencés ou joués/.test(txt) && /score final 2-1/.test(txt) && (txt.match(/Lazio/g) || []).length === 1, txt); }
    for (let i = 2; i < CHAT_PER_DAY; i++) await tryChat(C, { question: "Encore " + i }, s1.token);
    const over = await tryChat(C, { question: "Une de trop" }, s1.token);
    check("Chat IA : 11e question du jour refusée", over.status === 429 && /10 questions du jour/.test(over.error), JSON.stringify(over));
    check("Chat IA : compteur remis à zéro le lendemain", (await tryChat(C, { question: "Demain" }, s1.token, t + 86400000)).success === true);
  }
  check("Mot de passe jamais stocké en clair", stored.mdp.startsWith("pbkdf2$100000$") && !stored.mdp.includes("motdepasse1") && stored.email === "zizou@exemple.fr");
  check("Jeton de connexion jamais stocké en clair", !d1.raw.prepare("SELECT jeton FROM sessions").all().some((x) => x.jeton === s1.token));
  check("Pseudo déjà pris refusé (même en majuscules)", (await call("/account/signup", { body: { pseudo: "ZIZOU", email: "a@b.fr", motDePasse: "motdepasse1" } })).status === 409);
  check("E-mail déjà utilisé refusé", (await call("/account/signup", { body: { pseudo: "Autre", email: "zizou@exemple.fr", motDePasse: "motdepasse1" } })).status === 409);
  const bad = [{ pseudo: "ab", email: "a@b.fr", motDePasse: "motdepasse1" }, { pseudo: "<script>", email: "a@b.fr", motDePasse: "motdepasse1" }, { pseudo: "Valide", email: "pasunmail", motDePasse: "motdepasse1" }, { pseudo: "Valide", email: "a@b.fr", motDePasse: "court" }, { pseudo: "admin", email: "a@b.fr", motDePasse: "motdepasse1" }];
  let badOk = true; for (const b of bad) badOk = badOk && (await call("/account/signup", { body: b })).status === 400;
  check("Inscriptions invalides refusées (pseudo, e-mail, mot de passe trop court)", badOk);
  const noAge = await call("/account/signup", { body: { pseudo: "Mineur", email: "m@exemple.fr", motDePasse: "motdepasse1", accepte: false } });
  check("Inscription refusée sans la case « 18 ans et conditions »", noAge.status === 400 && /18 ans/.test(noAge.error) && d1.raw.prepare("SELECT COUNT(*) n FROM joueurs WHERE pseudo = 'Mineur'").get().n === 0);
  check("Connexion par pseudo", (await call("/account/login", { body: { identifiant: "zizou", motDePasse: "motdepasse1" } })).status === 200);
  const l2 = await call("/account/login", { body: { identifiant: "zizou@exemple.fr", motDePasse: "motdepasse1" } });
  check("Connexion par e-mail", l2.status === 200 && l2.pseudo === "Zizou");
  check("Mauvais mot de passe refusé", (await call("/account/login", { body: { identifiant: "zizou", motDePasse: "mauvais-mdp" } })).status === 401);
  check("Sans connexion : accès refusé", (await call("/me")).status === 401 && (await call("/picks", { body: { leagueId: 61, matchId: "x", choix: "1" } })).status === 401 && (await call("/me", { token: "f".repeat(64) })).status === 401);
  let blocked = 0; for (let i = 0; i < 12; i++) if ((await call("/account/login", { body: { identifiant: "victime", motDePasse: "essai" + i } })).status === 429) blocked++;
  check("Anti-abus : essais de connexion à la chaîne bloqués", blocked === 2, `${blocked} essais bloqués sur 12`);

  // Pronostics
  const s2 = await call("/account/signup", { body: { pseudo: "Platoche", email: "p@exemple.fr", motDePasse: "motdepasse2" } });
  const s3 = await call("/account/signup", { body: { pseudo: "Titi", email: "t@exemple.fr", motDePasse: "motdepasse3" } });
  // Accès réservé : 2 matchs offerts par jour aux visiteurs, tout pour les inscrits
  { const anon = await call("/upcoming"), full = await call("/upcoming", { token: s1.token });
    const open = anon.matchs.filter((m) => !m.verrouille), shut = anon.matchs.filter((m) => m.verrouille);
    check("Visiteur : seulement 2 matchs avec probabilités, les mêmes pour tous", open.length === 2 && open.every((m) => m.gratuit && m.poisson) && anon.matchs.length === full.matchs.length && anon.gratuits.jour === "2026-11-09", open.map((m) => `${m.teams.domicile.name} – ${m.teams.exterieur.name}`).join(" · "));
    check("Visiteur : aucune probabilité dans les matchs réservés", shut.length > 20 && shut.every((m) => !("poisson" in m) && !("lambdas" in m) && !("donnees" in m) && m.teams.domicile.name && m.date) && !/proba|lambda|cote/i.test(JSON.stringify(shut)));
    check("Inscrit : toutes les probabilités", full.matchs.length > 20 && full.matchs.every((m) => m.poisson && !m.verrouille));
    const f = open[0], lgA = await call(`/league-predictions?leagueId=${f.leagueId}`), lgF = await call(`/league-predictions?leagueId=${f.leagueId}`, { token: s1.token });
    const freeIn = lgA.predictions.filter((p) => !p.verrouille), lockIn = lgA.predictions.filter((p) => p.verrouille);
    check("Visiteur : même règle dans la page d'une compétition", freeIn.length >= 1 && freeIn.length <= 2 && freeIn.every((p) => p.gratuit && p.poisson.matrix) && lockIn.length === lgA.predictions.length - freeIn.length && lockIn.length >= Math.min(8, lgA.predictions.length - 2) && lockIn.every((p) => !p.poisson && !p.lambdas && !p.cotesJustes) && lgF.predictions.every((p) => p.poisson && p.lambdas));
    const l0 = lockIn[0], det = (m, lid, tok) => call(`/match-details?matchId=${encodeURIComponent(m.matchId)}&source=${m.source}&teamDomId=${m.teams.domicile.id}&teamExtId=${m.teams.exterieur.id}&leagueId=${lid}`, { token: tok });
    check("Visiteur : analyse d'un match réservé refusée, celle d'un match offert ouverte", (await det(l0, f.leagueId)).status === 401 && (await det(f, f.leagueId)).status === 200 && (await det(l0, f.leagueId, s1.token)).status === 200 && (await det(l0, "")).status === 401);
    check("Faux jeton : traité comme un visiteur", (await call("/upcoming", { token: "f".repeat(64) })).matchs.filter((m) => !m.verrouille).length === 2);
    const before = anon.gratuits.ids.join();
    await run(t + 6 * 3600000); SIM.now += 61000;
    const later = await call("/upcoming");
    const nowL = SIM.now, aheadFree = later.matchs.filter((m) => m.gratuit && Date.parse(m.date) > nowL).length, anyAhead = later.matchs.some((m) => Date.parse(m.date) > nowL);
    check("Les matchs offerts du matin restent offerts ; un match commencé est remplacé par un nouveau (15/12)", later.gratuits.ids.join().startsWith(before) && later.gratuits.jour === "2026-11-09" && (!anyAhead || aheadFree >= Math.min(2, later.matchs.filter((m) => Date.parse(m.date) > nowL).length)), `${later.gratuits.ids.length} offerts dans la journée, ${aheadFree} encore à venir`);
    check("Matchs offerts : deux championnats différents quand c'est possible", new Set(anon.gratuits.ids.slice(0, 2).map((k) => k.split(":")[0])).size === 2, anon.gratuits.ids.join());
    await run(Date.UTC(2026, 10, 9, 23, 30)); SIM.now += 61000;
    const next = await call("/upcoming");
    check("Le lendemain : 2 nouveaux matchs offerts", next.gratuits.jour === "2026-11-10" && next.gratuits.ids.length === 2 && next.gratuits.ids.join() !== before && next.matchs.filter((m) => !m.verrouille).length === 2);
  }
  { const { chooseFree } = await import("../src/build.js"); const T = Date.UTC(2026, 11, 15, 10, 0), H = 3600000;
    const c = (lg, id, h, elo = 3000) => ({ key: `${lg}:${id}`, leagueId: lg, ts: T + h * H, elo });
    const day = [c(307, "a", 4, 3500), c(307, "b", 7, 3400), c(999, "x", 8, 9000), c(143, "z", 9), c(48, "m", 10), c(48, "q", 11), c(39, "p", 12)];
    const k1 = chooseFree(day, T);
    check("Matchs offerts (15/12) : une compétition inconnue passe en dernier, deux compétitions différentes", k1.join() === "39:p,143:z", k1.join());
    const k2 = chooseFree(day, T + 9.5 * H, k1);
    check("Matchs offerts (15/12) : un match offert a commencé → un seul nouveau match ajouté, d'une autre compétition", k2.length === 1 && k2[0] === "48:m", k2.join());
    check("Matchs offerts (15/12) : rien à ajouter quand les 2 sont encore à venir", chooseFree(day, T, k1).length === 0);
    const { cupFame } = await import("../src/build.js"); const tm = (c) => ({ championnat: c });
    const barca = cupFame({ teams: { domicile: tm(null), exterieur: tm({ id: 140, rang: 1 }) } }), petit = cupFame({ teams: { domicile: tm(null), exterieur: tm({ id: 140, rang: 20 }) } }), deux = cupFame({ teams: { domicile: tm({ id: 141, rang: 1 }), exterieur: tm({ id: 141, rang: 18 }) } });
    check("Matchs offerts (15/12) : en coupe, Zaragoza – Barça passe avant CE Europa – Málaga et avant un match de 2e division", barca > petit && barca > deux, `${barca} / ${petit} / ${deux}`);
  }
  { // 15/12/2026 (revue) : compositions pour la Turquie, la Belgique et l'Écosse (SportAPI) via leur double ESPN
    const { buildIdMap, composFor } = await import("../src/compos.js"); const D = 86400000, T0 = Date.UTC(2026, 8, 1);
    const sp = [], es = [];
    for (let i = 0; i < 6; i++) { sp.push([`s${i}`, "101", "102", i % 3, 1, T0 + i * 7 * D]); es.push([`e${i}`, "9001", "9002", i % 3, 1, T0 + i * 7 * D + 3600000]); }
    const store = { [`src:sp:5@2026`]: JSON.stringify({ finished: sp }), [`src:espn:bel.1@2026`]: JSON.stringify({ finished: es }) };
    const map = await buildIdMap({ PRONO_CACHE: { get: async (k) => store[k] || null } }, 2026);
    const cp = { idmap: map, teams: { 9001: { xi: [["1", "Gardien", "G"]] } } };
    check("Compos Belgique : équipe SportAPI reliée à son équipe ESPN (même jour, même score), sans mélange avec football-data", map["sp:101"] === "9001" && map["sp:102"] === "9002" && !("101" in map) && composFor(cp, "sportapi", "101")?.xi?.length === 1 && composFor(cp, "football-data", "101") === null, JSON.stringify(map));
  }
  { // 15/12/2026 : tableau de bord de l'éditeur (visites anonymes, comptes, pronos)
    const { ADMIN_HASHES, sourceOf } = await import("../src/admin.js");
    const h1 = await call("/hit", { body: { page: "duels", nouveauJour: true, premiere: true, ref: "https://www.tiktok.com/@duel" } });
    await call("/hit", { body: { page: "duel", ligue: 61, nouveauJour: false } });
    await call("/hit", { body: { page: "<script>", nouveauJour: true, ref: "https://www.google.fr/" } });
    const refuse = await call("/admin/stats", { token: s1.token });
    check("Tableau de bord : refusé à un joueur ordinaire et aux visiteurs", refuse.status === 403 && (await call("/admin/stats")).status === 401);
    const me0 = await call("/me", { token: s1.token });
    const hz = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("zizou")))).map((b) => b.toString(16).padStart(2, "0")).join("");
    ADMIN_HASHES.add(hz);
    const st = await call("/admin/stats?jours=7", { token: s1.token }), me1 = await call("/me", { token: s1.token });
    const rows = d1.raw.prepare("SELECT cle FROM stats_jour").all().map((r) => r.cle);
    check("Tableau de bord : visites comptées (visiteurs, nouveaux, provenance, compétition), page inconnue rangée dans « autre »", h1.status === 200 && st.totaux.visiteurs === 2 && st.totaux.nouveaux === 1 && st.totaux.vues === 3 && st.provenance.some((x) => x.nom === "tiktok") && st.provenance.some((x) => x.nom === "google") && st.competitions[0]?.nom === LEAGUES[61].name && rows.includes("page:autre") && !rows.some((k) => k.includes("<")), JSON.stringify(st.totaux));
    check("Tableau de bord : comptes et inscriptions du jour lus dans la base, lien visible seulement pour l'éditeur", st.comptes.inscrits >= 1 && st.parJour.length === 7 && st.totaux.inscriptions >= 1 && me1.admin === true && !("admin" in me0));
    check("Tableau de bord : provenance reconnue (TikTok, Instagram, Facebook, Google, accès direct, ?utm_source=)", sourceOf("https://vm.tiktok.com/x") === "tiktok" && sourceOf("https://l.instagram.com/") === "instagram" && sourceOf("https://m.facebook.com/") === "facebook" && sourceOf("", "") === "direct" && sourceOf("", "tiktok") === "tiktok" && sourceOf("https://duelprono.com/#/verdict") === "direct");
    check("Défie un pote : un lien de défi compte comme « Défi entre amis » dans le tableau de bord", sourceOf("https://wa.me/", "defi") === "defi");
    {
      const { defiPage } = await import("../site/worker.js");
      const fakeFetch = async () => new Response(JSON.stringify({ predictions: [{ matchId: 401938086, teams: { domicile: { name: "Real Zaragoza" }, exterieur: { name: "Barcelona" } } }] }));
      const r = await defiPage(new URL("https://duelprono.com/defi/143/401938086?de=Laviator&c=2"), fakeFetch);
      const h = await r.text();
      check("Défie un pote : l'aperçu WhatsApp nomme le match, l'ami et son choix", h.includes('og:title" content="⚔️ Real Zaragoza – Barcelona : Laviator te défie !"') && h.includes("Son choix : Barcelona."));
      check("Défie un pote : la page envoie sur le bon match avec le défi", h.includes('"/?utm_source=defi&defi=Laviator&c=2#/duel/143/401938086"'));
      const bad = await (await defiPage(new URL('https://duelprono.com/defi/143/401938086?de=<script>&c=9'), fakeFetch)).text();
      check("Défie un pote : pseudo ou choix piégé ignoré (aucun code injecté)", !bad.includes("<script>&") && !bad.includes("defi=%3Cscript") && bad.includes("#/duel/143/401938086"));
      const down = await (await defiPage(new URL("https://duelprono.com/defi/143/999?de=Laviator"), async () => { throw new Error("panne"); })).text();
      check("Défie un pote : moteur injoignable → aperçu générique, lien toujours valable", down.includes("Laviator te défie sur Duel Prono") && down.includes("#/duel/143/999"));
      check("Défie un pote : adresse /defi/ invalide → refusée", (await defiPage(new URL("https://duelprono.com/defi/abc"), fakeFetch)) === null);
    }
    ADMIN_HASHES.delete(hz);
    check("Tableau de bord : aucune adresse IP ni identifiant stocké avec les visites", !JSON.stringify(d1.raw.prepare("SELECT * FROM stats_jour").all()).includes("1.2.3.4"));
  }
  const L = await call("/league-predictions?leagueId=61", { token: s1.token });
  const upcoming = L.predictions.filter((x) => Date.parse(x.date) > SIM.now && x.status !== "IN_PLAY").slice(0, 4);
  const m0 = upcoming[0];
  const fav = (x) => (x.poisson.proba1 >= x.poisson.proba2 ? "1" : "2"), out = (x) => (x.poisson.proba1 >= x.poisson.proba2 ? "2" : "1");
  const proba = (x, c) => (c === "1" ? x.poisson.proba1 : c === "N" ? x.poisson.probaN : x.poisson.proba2);
  const k1 = await call("/picks", { token: s1.token, body: { leagueId: 61, matchId: m0.matchId, choix: fav(m0) } });
  check("Pronostic enregistré avec ses points en jeu", k1.status === 200 && k1.prono.mise === pointsFor(proba(m0, fav(m0))), `favori à ${Math.round(100 * proba(m0, fav(m0)))} % → ${k1.prono?.mise} pts`);
  const k1b = await call("/picks", { token: s1.token, body: { leagueId: 61, matchId: m0.matchId, choix: out(m0) } });
  check("Surprise = plus de points que le favori", k1b.prono.mise > k1.prono.mise, `outsider → ${k1b.prono.mise} pts`);
  check("Changement de pronostic avant le match : un seul pronostic gardé", d1.raw.prepare("SELECT COUNT(*) n FROM pronos WHERE joueur_id = 1").get().n === 1);
  await call("/picks", { token: s1.token, body: { leagueId: 61, matchId: m0.matchId, choix: fav(m0) } });
  check("Pronostics invalides refusés", (await call("/picks", { token: s1.token, body: { leagueId: 61, matchId: m0.matchId, choix: "X" } })).status === 400 && (await call("/picks", { token: s1.token, body: { leagueId: 61, matchId: "inconnu", choix: "1" } })).status === 404);
  // Chaque joueur pronostique les 4 prochains matchs : Zizou le favori, Platoche l'outsider, Titi le nul
  for (const x of upcoming) {
    await call("/picks", { token: s1.token, body: { leagueId: 61, matchId: x.matchId, choix: fav(x) } });
    await call("/picks", { token: s2.token, body: { leagueId: 61, matchId: x.matchId, choix: out(x) } });
    await call("/picks", { token: s3.token, body: { leagueId: 61, matchId: x.matchId, choix: "N" } });
  }
  const me0 = await call("/me", { token: s1.token });
  check("Mes pronostics : en attente, sans points", me0.pronos.length === 4 && me0.pronos.every((x) => x.points === null && x.domicile.nom && x.exterieur.nom) && me0.semaine.attente === 4);

  // Annulation (2e appui) : avant le coup d'envoi seulement
  { const c = upcoming[1];
    await call("/picks", { token: s2.token, body: { leagueId: 61, matchId: c.matchId, choix: "1" } });
    const n0 = d1.raw.prepare("SELECT COUNT(*) n FROM pronos WHERE joueur_id = 2").get().n;
    const ok = await call("/picks/cancel", { token: s2.token, body: { leagueId: 61, matchId: c.matchId } });
    check("Annulation avant le match : prono supprimé", ok.status === 200 && d1.raw.prepare("SELECT COUNT(*) n FROM pronos WHERE joueur_id = 2").get().n === n0 - 1 && !d1.raw.prepare("SELECT 1 FROM pronos WHERE joueur_id = 2 AND match_id = ?").get(String(c.matchId)));
    check("Annulation : sans connexion refusée, rien à annuler accepté", (await call("/picks/cancel", { body: { leagueId: 61, matchId: c.matchId } })).status === 401 && (await call("/picks/cancel", { token: s2.token, body: { leagueId: 61, matchId: c.matchId } })).status === 200 && (await call("/picks/cancel", { token: s2.token, body: { leagueId: 9999, matchId: "x" } })).status === 400);
    const again = await call("/picks", { token: s2.token, body: { leagueId: 61, matchId: c.matchId, choix: out(c) } });
    check("Après annulation, on peut repronostiquer", again.status === 200 && d1.raw.prepare("SELECT choix FROM pronos WHERE joueur_id = 2 AND match_id = ?").get(String(c.matchId)).choix === out(c));
  }
  // Coup d'envoi : verrouillage
  const last = upcoming[upcoming.length - 1];
  await run(Date.parse(m0.date) + 20 * 60000);
  const late = await call("/picks", { token: s1.token, body: { leagueId: 61, matchId: m0.matchId, choix: out(m0) } });
  check("Pronostic refusé après le coup d'envoi", late.status === 409, late.error);
  const lateCancel = await call("/picks/cancel", { token: s1.token, body: { leagueId: 61, matchId: m0.matchId } });
  check("Annulation refusée après le coup d'envoi", lateCancel.status === 409 && d1.raw.prepare("SELECT COUNT(*) n FROM pronos WHERE joueur_id = 1 AND match_id = ?").get(String(m0.matchId)).n === 1, lateCancel.error);
  check("Pronostic inchangé après la tentative tardive", d1.raw.prepare("SELECT choix FROM pronos WHERE joueur_id = 1 AND match_id = ?").get(String(m0.matchId)).choix === fav(m0));

  // Fin des matchs : notation par le robot
  const q0 = d1.stats.queries;
  await run(Date.parse(last.date) + 4 * 3600000);
  const rows = d1.raw.prepare("SELECT p.*, j.pseudo FROM pronos p JOIN joueurs j ON j.id = p.joueur_id").all();
  const truth = (id) => { const m = WORLD["fd:FL1@2026"].find((x) => String(x.id) === String(id)); return m.hg > m.ag ? "1" : m.hg < m.ag ? "2" : "N"; };
  check("Tous les pronostics notés après les matchs", rows.length === 12 && rows.every((r) => r.points !== null));
  check("Notation exacte : points en jeu si juste, 0 sinon", rows.every((r) => r.resultat === truth(r.match_id) && r.points === (r.choix === truth(r.match_id) ? r.mise_pts : 0)));
  const gradedLate = await call("/picks", { token: s1.token, body: { leagueId: 61, matchId: m0.matchId, choix: "N" } });
  check("Pronostic noté intouchable", gradedLate.status !== 200);
  check("Pronostic noté impossible à annuler", (await call("/picks/cancel", { token: s1.token, body: { leagueId: 61, matchId: m0.matchId } })).status === 409 && d1.raw.prepare("SELECT COUNT(*) n FROM pronos WHERE joueur_id = 1 AND match_id = ?").get(String(m0.matchId)).n === 1);

  // Classement
  const board = await call("/arena");
  const expect = ["Zizou", "Platoche", "Titi"].map((p) => ({ p, pts: rows.filter((r) => r.pseudo === p).reduce((a, r) => a + r.points, 0), justes: rows.filter((r) => r.pseudo === p && r.points > 0).length }))
    .sort((a, b) => b.pts - a.pts || b.justes - a.justes || a.p.localeCompare(b.p));
  check("Classement de la semaine trié par points", board.joueurs === 3 && board.classement.map((c) => c.pseudo).join() === expect.map((e) => e.p).join() && board.classement.every((c, i) => c.points === expect[i].pts && c.rang === i + 1), board.classement.map((c) => `${c.rang}. ${c.pseudo} ${c.points} pts (${c.justes}/${c.joues})`).join(" · "));
  check("Classement sans donnée privée (ni e-mail ni identifiant)", !JSON.stringify(board).includes("exemple.fr") && Object.keys(board.classement[0]).join() === "rang,pseudo,club,points,justes,joues,attente");
  const meZ = await call("/me", { token: s1.token });
  check("Mon bilan : même rang et mêmes points que le classement", meZ.semaine.rang === board.classement.find((c) => c.pseudo === "Zizou").rang && meZ.semaine.points === expect.find((e) => e.p === "Zizou").pts);

  // Semaine : lundi → dimanche, heure de Paris
  check("Semaine : dimanche 23 h 59 et lundi 0 h (Paris) séparés", weekOf(Date.UTC(2026, 10, 15, 22, 59)) === "2026-11-09" && weekOf(Date.UTC(2026, 10, 15, 23, 0)) === "2026-11-16" && weekOf(Date.UTC(2026, 6, 5, 21, 59)) === "2026-06-29" && weekOf(Date.UTC(2026, 6, 5, 22, 0)) === "2026-07-06");
  const weekNow = weekOf(SIM.now);
  d1.raw.exec(`UPDATE pronos SET semaine = '2026-11-02'`);
  SIM.now += 61000; // le classement est gardé 1 min en mémoire
  const cur = await call("/arena"), prev = await call("/arena?semaine=precedente");
  check("Nouvelle semaine : classement remis à zéro, l'ancien reste consultable", weekNow === "2026-11-09" && cur.classement.length === 0 && prev.classement.length === 3 && prev.semaine.debut === "2026-11-02" && prev.semaine.fin === "2026-11-08");

  // Espace personnel
  const team = L.classement[3];
  const pr = await call("/account/profile", { token: s1.token, body: { prenom: "  Zinédine <b> ", ville: "Marseille", club: { leagueId: 61, teamId: team.id } } });
  check("Espace perso : prénom, ville et club enregistrés", pr.status === 200 && pr.profil.prenom === "Zinédine b" && pr.profil.ville === "Marseille" && pr.profil.club.nom === team.nom && pr.profil.club.logo === team.logo, `${pr.profil?.club?.nom}`);
  check("Espace perso : club inventé refusé", (await call("/account/profile", { token: s1.token, body: { club: { leagueId: 61, teamId: "faux" } } })).status === 400);
  const meP = await call("/me", { token: s1.token });
  check("Mon espace : mes infos, mon e-mail et mon bilan total", meP.profil.email === "zizou@exemple.fr" && meP.profil.club.nom === team.nom && meP.total.joues === 4 && meP.total.notes === 4 && meP.total.points === rows.filter((r) => r.pseudo === "Zizou").reduce((a, r) => a + r.points, 0));
  SIM.now += 61000;
  const b2 = await call("/arena?semaine=precedente");
  check("Classement : blason du club favori, prénom et ville jamais montrés", b2.classement.find((c) => c.pseudo === "Zizou").club.logo === team.logo && !JSON.stringify(b2).includes("Marseille") && !JSON.stringify(b2).includes("Zinédine"));
  check("Retirer son club", (await call("/account/profile", { token: s1.token, body: { prenom: "Zinédine", ville: "Marseille", club: null } })).profil.club === null);
  check("Changer d'e-mail : mot de passe exigé, doublon refusé", (await call("/account/email", { token: s1.token, body: { email: "z2@exemple.fr", motDePasse: "faux-mot" } })).status === 401 && (await call("/account/email", { token: s1.token, body: { email: "p@exemple.fr", motDePasse: "motdepasse1" } })).status === 409);
  const em = await call("/account/email", { token: s1.token, body: { email: "Z2@exemple.fr", motDePasse: "motdepasse1" } });
  check("Changer d'e-mail", em.status === 200 && (await call("/account/login", { body: { identifiant: "z2@exemple.fr", motDePasse: "motdepasse1" } })).status === 200);
  const other = await call("/account/login", { body: { identifiant: "zizou", motDePasse: "motdepasse1" } });
  check("Changer de mot de passe : l'ancien est exigé", (await call("/account/password", { token: s1.token, body: { ancien: "pas-le-bon", nouveau: "nouveau-mdp-1" } })).status === 401 && (await call("/account/password", { token: s1.token, body: { ancien: "motdepasse1", nouveau: "court" } })).status === 400);
  const pw = await call("/account/password", { token: s1.token, body: { ancien: "motdepasse1", nouveau: "nouveau-mdp-1" } });
  check("Changer de mot de passe : nouveau accepté, ancien refusé", pw.status === 200 && (await call("/account/login", { body: { identifiant: "zizou", motDePasse: "nouveau-mdp-1" } })).status === 200 && (await call("/account/login", { body: { identifiant: "zizou", motDePasse: "motdepasse1" } })).status === 401);
  check("Changer de mot de passe : les autres appareils sont déconnectés, pas celui-ci", (await call("/me", { token: other.token })).status === 401 && (await call("/me", { token: s1.token })).status === 200);

  // Mot de passe oublié (e-mail envoyé par Resend, simulé)
  check("Mot de passe oublié : désactivé tant que la clé d'envoi n'est pas réglée", (await call("/leagues")).options.motDePasseOublie === false && (await call("/account/forgot", { body: { email: "z2@exemple.fr" } })).status === 503);
  A.RESEND_API_KEY = "re_test";
  check("Mot de passe oublié : proposé une fois la clé réglée", (await call("/leagues")).options.motDePasseOublie === true);
  SIM.mails.length = 0;
  const fg = await call("/account/forgot", { body: { email: "Z2@exemple.fr", lang: "en" } }), fgNone = await call("/account/forgot", { body: { email: "personne@exemple.fr" } });
  const mail = SIM.mails[0], link = /\/#\/nouveau-mot-de-passe\/([a-f0-9]{64})/.exec(mail?.text || "")?.[1];
  check("Mot de passe oublié : un e-mail avec un lien, en anglais si demandé", fg.status === 200 && SIM.mails.length === 1 && mail.to[0] === "z2@exemple.fr" && mail.from === "Duel Prono <noreply@duelprono.com>" && /new password/.test(mail.subject) && !!link && mail.auth === "Bearer re_test");
  check("Mot de passe oublié : même réponse pour une adresse inconnue, aucun e-mail", fgNone.status === 200 && JSON.stringify(fgNone) === JSON.stringify(fg) && SIM.mails.length === 1);
  check("Lien jamais stocké en clair", !d1.raw.prepare("SELECT jeton FROM resets").all().some((x) => x.jeton === link));
  check("Lien faux ou trop court : refusé", (await call("/account/reset", { body: { jeton: "a".repeat(64), nouveau: "encore-un-mdp" } })).status === 400 && (await call("/account/reset", { body: { jeton: "123", nouveau: "encore-un-mdp" } })).status === 400);
  const other2 = await call("/account/login", { body: { identifiant: "zizou", motDePasse: "nouveau-mdp-1" } });
  const rs = await call("/account/reset", { body: { jeton: link, nouveau: "mdp-retrouve-9" } });
  check("Nouveau mot de passe : connecté aussitôt, ancien mot de passe refusé", rs.status === 200 && rs.pseudo === "Zizou" && (await call("/me", { token: rs.token })).status === 200 && (await call("/account/login", { body: { identifiant: "zizou", motDePasse: "nouveau-mdp-1" } })).status === 401 && (await call("/account/login", { body: { identifiant: "zizou", motDePasse: "mdp-retrouve-9" } })).status === 200);
  check("Nouveau mot de passe : les anciennes connexions sont fermées", (await call("/me", { token: other2.token })).status === 401 && (await call("/me", { token: s1.token })).status === 401);
  check("Lien utilisable une seule fois", (await call("/account/reset", { body: { jeton: link, nouveau: "autre-mdp-77" } })).status === 400);
  SIM.mails.length = 0; await call("/account/forgot", { body: { email: "z2@exemple.fr" } });
  const link2 = /nouveau-mot-de-passe\/([a-f0-9]{64})/.exec(SIM.mails[0].text)[1];
  SIM.now += 61 * 60000;
  check("Lien expiré après 1 heure", (await call("/account/reset", { body: { jeton: link2, nouveau: "autre-mdp-77" } })).status === 400 && /Bonjour Zizou/.test(SIM.mails[0].text));
  let blockedF = 0; for (let i = 0; i < 4; i++) if ((await call("/account/forgot", { body: { email: "z2@exemple.fr" } })).status === 429) blockedF++;
  check("Anti-abus : pas plus de 3 e-mails par heure pour une même adresse", blockedF >= 1, `${blockedF} demande(s) bloquée(s)`);
  s1.token = (await call("/account/login", { body: { identifiant: "zizou", motDePasse: "mdp-retrouve-9" } })).token;

  // E-mail de bienvenue
  SIM.now += 61 * 60000; SIM.mails.length = 0;
  const w1 = await call("/account/signup", { body: { pseudo: "Nouveau1", email: "Nouveau1@exemple.fr", motDePasse: "secret-bienvenue-1" } });
  const wm = SIM.mails[0];
  check("Bienvenue : un e-mail avec le pseudo et l'e-mail du compte", w1.status === 200 && SIM.mails.length === 1 && wm.to[0] === "nouveau1@exemple.fr" && wm.subject === "Bienvenue sur Duel Prono" && /Pseudo : Nouveau1/.test(wm.text) && /E-mail : nouveau1@exemple\.fr/.test(wm.text) && /duelprono\.com\/#\/compte/.test(wm.html));
  check("Bienvenue : le mot de passe n'est jamais dans l'e-mail", !JSON.stringify(wm).includes("secret-bienvenue-1"));
  SIM.mails.length = 0;
  const w2 = await call("/account/signup", { body: { pseudo: "Nouveau2", email: "nouveau2@exemple.fr", motDePasse: "secret-bienvenue-2", lang: "en" } });
  check("Bienvenue : en anglais si le site est en anglais", w2.status === 200 && SIM.mails[0]?.subject === "Welcome to Duel Prono" && /Username: Nouveau2/.test(SIM.mails[0].text));
  SIM.mailDown = true;
  const w3 = await call("/account/signup", { body: { pseudo: "Nouveau3", email: "nouveau3@exemple.fr", motDePasse: "secret-bienvenue-3" } });
  SIM.mailDown = false;
  check("Bienvenue : un envoi raté ne bloque pas l'inscription", w3.status === 200 && w3.token?.length === 64 && (await call("/me", { token: w3.token })).status === 200);
  SIM.mails.length = 0;
  check("Bienvenue : aucun e-mail si le pseudo ou l'e-mail est déjà pris", (await call("/account/signup", { body: { pseudo: "Nouveau1", email: "autre@exemple.fr", motDePasse: "secret-bienvenue-4" } })).status === 409 && SIM.mails.length === 0);

  // Quotas et vie du compte
  const perDay = (d1.stats.queries - q0) / ((Date.parse(last.date) + 4 * 3600000 - Date.parse(m0.date)) / 86400000);
  check("Base : le robot reste très en dessous des limites gratuites", perDay < 1000, `≈ ${Math.round(perDay)} appels base/jour pendant une journée de matchs`);
  const st = await call("/status");
  check("/status montre l'Arène", st.arene.ouverte && st.arene.joueurs === 6 && st.arene.pronostics === 12 && st.arene.enAttenteDeResultat === 0);
  check("Déconnexion : le jeton ne marche plus", (await call("/account/logout", { token: s3.token, method: "POST" })).status === 200 && (await call("/me", { token: s3.token })).status === 401);
  check("Suppression de compte : mot de passe exigé", (await call("/account/delete", { token: s2.token, body: { motDePasse: "faux-mot-de-passe" } })).status === 401);
  const del = await call("/account/delete", { token: s2.token, body: { motDePasse: "motdepasse2" } });
  check("Suppression de compte : tout est effacé", del.status === 200 && d1.raw.prepare("SELECT COUNT(*) n FROM joueurs WHERE pseudo = 'Platoche'").get().n === 0 && d1.raw.prepare("SELECT COUNT(*) n FROM pronos WHERE joueur_id = 2").get().n === 0 && (await call("/me", { token: s2.token })).status === 401);
  const noDb = await worker.fetch(new Request("https://w/account/login", { method: "POST", body: JSON.stringify({ identifiant: "zizou", motDePasse: "motdepasse1" }) }), env, {});
  check("Base absente : réponse propre, le reste du site continue", noDb.status === 503 && (await get("/league-predictions?leagueId=61")).success);
}

console.log("\n— xG (Bzzoiro, en parallèle de Soccer Data) —");
{
  const B = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", SOCCERDATA_KEY: "sd_test", BZZOIRO_TOKEN: "bz_test", ...makeKV() };
  const getB = async (path) => (await worker.fetch(new Request("https://w" + path), B, { waitUntil: () => {} })).json();
  let t = Date.UTC(2026, 10, 9, 8, 0);
  const run = async (n) => { for (let i = 0; i < n; i++, t += 600000) { SIM.now = t; await runRobot(B, t); } };
  calls.bz = 0; SIM.bzAuth = null; SIM.bz429 = false; SIM.bzDown = false; SIM.bzEstimated = false;
  await run(700);
  const s1 = await getB("/status");
  check("xG Bzzoiro : jeton envoyé (Authorization: Token …)", SIM.bzAuth === "Token bz_test", String(SIM.bzAuth));
  check("xG Bzzoiro : championnats retrouvés (ligue féminine ignorée) et xG récupérés", Object.values(s1.xgBzzoiro.competitions).every((c) => c.avecXg > 0), JSON.stringify(s1.xgBzzoiro.competitions[39]));
  check("xG Bzzoiro : noms d'équipes tous rapprochés", Object.values(s1.xgBzzoiro.competitions).every((c) => !c.sansCorrespondance?.length), JSON.stringify(s1.xgBzzoiro.competitions[61].sansCorrespondance));
  check("xG Bzzoiro : Soccer Data continue en parallèle", s1.xg.competitions[39].avecXg > 0);
  const lp = await getB("/league-predictions?leagueId=39");
  let md = null;
  for (const c of lp.predictions) { const d = await getB(`/match-details?matchId=${encodeURIComponent(c.matchId)}&source=football-data&leagueId=39&teamDomId=${c.teams.domicile.id}&teamExtId=${c.teams.exterieur.id}`); if (d.stats?.domicile?.xg && d.stats?.exterieur?.xg) { md = d; break; } }
  check("xG Bzzoiro : affiché en priorité, source indiquée pour les deux équipes", md && md.stats.domicile.xg.src === "Bzzoiro" && md.stats.exterieur.xg.src === "Bzzoiro", md ? JSON.stringify(md.stats.domicile.xg) : "aucun xG");
  // Secours : Bzzoiro en panne et sans données → Soccer Data affiché
  const B2 = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", SOCCERDATA_KEY: "sd_test", BZZOIRO_TOKEN: "bz_test", ...makeKV() };
  SIM.bzDown = true; let t3 = Date.UTC(2026, 10, 9, 8, 0);
  for (let i = 0; i < 700; i++, t3 += 600000) { SIM.now = t3; await runRobot(B2, t3); }
  const lp3 = await (await worker.fetch(new Request("https://w/league-predictions?leagueId=39"), B2, { waitUntil: () => {} })).json();
  let md3 = null;
  for (const c of lp3.predictions) { const d = await (await worker.fetch(new Request(`https://w/match-details?matchId=${encodeURIComponent(c.matchId)}&source=football-data&leagueId=39&teamDomId=${c.teams.domicile.id}&teamExtId=${c.teams.exterieur.id}`), B2, { waitUntil: () => {} })).json(); if (d.stats?.domicile?.xg) { md3 = d; break; } }
  check("xG Bzzoiro : en panne → Soccer Data prend le relais", md3 && md3.stats.domicile.xg.src === "Soccer Data" && md3.stats.exterieur.xg.src === "Soccer Data", md3 ? JSON.stringify(md3.stats.domicile.xg) : "aucun xG");
  SIM.bzDown = false;
  // xG estimés : jamais gardés
  const B3 = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", BZZOIRO_TOKEN: "bz_test", ...makeKV() };
  SIM.bzEstimated = true; let t4 = Date.UTC(2026, 10, 9, 8, 0);
  for (let i = 0; i < 300; i++, t4 += 600000) { SIM.now = t4; await runRobot(B3, t4); }
  const s3 = (await (await worker.fetch(new Request("https://w/status"), B3, { waitUntil: () => {} })).json()).xgBzzoiro;
  check("xG Bzzoiro : xG estimés écartés (mesurés seulement)", s3 && Object.values(s3.competitions).every((c) => c.avecXg === 0) && Object.values(s3.competitions).some((c) => c.matchs > 0), JSON.stringify(s3?.competitions?.[39]));
  SIM.bzEstimated = false;
  // Quota du jour et 429
  check("xG Bzzoiro : jamais plus de 2500 appels par jour", s1.xgBzzoiro.appelsAujourdhui <= 2500);
  const B4 = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", BZZOIRO_TOKEN: "bz_test", ...makeKV() };
  SIM.bz429 = true; calls.bz = 0; let t5 = Date.UTC(2026, 10, 12, 8, 0);
  for (let i = 0; i < 3; i++, t5 += 600000) { SIM.now = t5; await runRobot(B4, t5); }
  check("xG Bzzoiro : un refus 429 met en pause", calls.bz === 1, `${calls.bz} appel(s)`);
  SIM.bz429 = false;
  // Sans jeton : aucun appel
  const B5 = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", ...makeKV() }; calls.bz = 0;
  for (let i = 0; i < 5; i++, t5 += 600000) { SIM.now = t5; await runRobot(B5, t5); }
  check("xG Bzzoiro : sans jeton, aucun appel", calls.bz === 0);
}

console.log("\n— Absents connus (Bzzoiro, affichage seulement) —");
{
  const { ABS_KEY, ABS_DAILY, squadAbsents, absentsFor } = await import("../src/absents.js");
  const A = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", BZZOIRO_TOKEN: "bz_test", ...makeKV() };
  const getA = async (path) => (await worker.fetch(new Request("https://w" + path), A, { waitUntil: () => {} })).json();
  let t = Date.UTC(2026, 10, 9, 8, 0);
  calls.bz = 0; calls.bzAbs = 0; calls.bzSquad = 0; calls.bzLineups = 0; SIM.bz429 = false; SIM.bzDown = false; SIM.bzEstimated = false;
  SIM.noRostersL2 = true; // Ligue 2 : pas de onze ESPN (comme sur le vrai site), d'où la compo probable Bzzoiro
  // Remplissage, puis 24 h mesurées
  for (let i = 0; i < 300; i++, t += 600000) { SIM.now = t; await runRobot(A, t); }
  const w0 = A.stats.writes, a0 = calls.bzAbs; let absWrites = 0;
  const put0 = A.PRONO_CACHE.put.bind(A.PRONO_CACHE);
  A.PRONO_CACHE.put = async (k, v, o) => { if (k === ABS_KEY) absWrites++; return put0(k, v, o); };
  for (let i = 0; i < 144; i++, t += 600000) { SIM.now = t; await runRobot(A, t); }
  A.PRONO_CACHE.put = put0;
  check("Absents : au plus 72 écritures par jour (une toutes les 20 min au plus)", absWrites > 0 && absWrites <= 72, `${absWrites} écritures/jour`);
  check("Absents : appels par jour plafonnés", calls.bzAbs - a0 <= ABS_DAILY && calls.bzAbs - a0 <= 72 * 12, `${calls.bzAbs - a0} appels/jour`);
  const st = JSON.parse(await A.PRONO_CACHE.get(ABS_KEY));
  check("Absents : seuls les joueurs non disponibles sont gardés (pas l'effectif complet)", Object.values(st.teams).every((x) => x.l.every((p) => ["B", "I", "S"].includes(p[1]))) && Object.values(st.teams).some((x) => x.l.length === 3));
  // Affichage : un match des 48 h
  const lp = await getA("/league-predictions?leagueId=39");
  const soon = lp.predictions.filter((c) => Date.parse(c.date || c.dateHeure || c.kickoff || 0) < t + 48 * 3600000);
  let md = null;
  for (const c of (soon.length ? soon : lp.predictions)) { const d = await getA(`/match-details?matchId=${encodeURIComponent(c.matchId)}&source=football-data&leagueId=39&teamDomId=${c.teams.domicile.id}&teamExtId=${c.teams.exterieur.id}`); if (d.absents?.domicile && d.absents?.exterieur) { md = d; break; } }
  check("Absents : affichés pour les deux équipes d'un match proche", !!md, md ? JSON.stringify(md.absents.domicile).slice(0, 120) : "aucun");
  if (md) {
    const any = [md.absents.domicile, md.absents.exterieur].find((x) => x.l.length);
    check("Absents : nom, statut, motif et date de retour transmis", any && any.l.some((p) => p[1] === "B" && p[2] === "Knee Injury" && p[3] === "2026-12-01"), JSON.stringify(any?.l));
  }
  // Le visiteur ne déclenche jamais d'appel
  const c0 = calls.bz;
  for (const c of lp.predictions.slice(0, 5)) await getA(`/match-details?matchId=${encodeURIComponent(c.matchId)}&source=football-data&leagueId=39&teamDomId=${c.teams.domicile.id}&teamExtId=${c.teams.exterieur.id}`);
  check("Absents : ouvrir un match ne fait aucun appel à Bzzoiro", calls.bz === c0);
  const s = await getA("/status");
  check("Absents : section dans /status", s.absents && s.absents.equipes > 0 && !s.absents.erreur, JSON.stringify(s.absents).slice(0, 200));
  // Les probabilités ne changent pas avec ou sans absents
  const N = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", ...makeKV() };
  let tn = Date.UTC(2026, 10, 9, 8, 0);
  for (let i = 0; i < 444; i++, tn += 600000) { SIM.now = tn; await runRobot(N, tn); }
  const lpN = await (await worker.fetch(new Request("https://w/league-predictions?leagueId=39"), N, { waitUntil: () => {} })).json();
  const probs = (l) => JSON.stringify(l.predictions.map((p) => [p.matchId, p.poisson]));
  check("Absents : probabilités identiques avec ou sans absents", lp.predictions.length > 0 && lp.predictions.every((p) => p.poisson?.proba1 != null) && probs(lpN) === probs(lp));
  // Info trop vieille : rien d'affiché ; tout ou rien
  const fake = { teams: { 1: { n: "Équipe 1 FC", lg: 39, at: 0, l: [] } } };
  check("Absents : info de plus de 36 h non affichée", absentsFor(fake, 39, "Équipe 1 FC", 37 * 3600000) === null && !!absentsFor(fake, 39, "Équipe 1 FC", 3600000));
  const amb = { teams: { 1: { n: "Sporting CP", lg: 94, at: 0, l: [] }, 2: { n: "Sporting Braga", lg: 94, at: 0, l: [] } } };
  check("Absents : deux équipes possibles → seulement le nom identique, sinon rien", absentsFor(amb, 94, "Sporting", 1) === null && !!absentsFor(amb, 94, "Sporting CP", 1));
  const { absentsPair } = await import("../src/absents.js");
  const vide = { teams: { 1: { n: "Équipe 1 FC", lg: 62, at: 0, l: [] }, 2: { n: "Équipe 2 FC", lg: 62, at: 0, l: [] } } };
  check("Absents : deux listes vides (championnat non suivi) → rien d'affiché", absentsPair(vide, 62, "Équipe 1 FC", "Équipe 2 FC", 1).domicile === null);
  check("Absents : lecture d'un effectif Bzzoiro (forme réelle { count, players, team_id })", JSON.stringify(squadAbsents({ count: 2, team_id: 7, players: [{ name: "A B", short_name: "A. B", availability: "injured", injury_type: "Ankle", injury_expected_return: "2026-12-03" }, { name: "C", availability: "available" }] })) === JSON.stringify([["A. B", "B", "Ankle", "2026-12-03", ""]]));
  // Titulaires du dernier match et lignes
  const { samePlayer, line, markStarters } = await import("../src/absents.js");
  check("Absents : même joueur ESPN / Bzzoiro (initiale + nom, accents)", samePlayer("K. Mbappé", "Kylian Mbappe") && samePlayer("M. Salah", "M. Salah") && !samePlayer("L. Hernández", "T. Hernández") && !samePlayer("J. Martin", "J. Martins"));
  check("Absents : ligne du joueur (G/D/M/A)", line("G") === "G" && line("Goalkeeper") === "G" && line("D") === "D" && line("Midfielder") === "M" && line("F") === "A" && line("Forward") === "A" && line("") === "");
  const mk = markStarters({ at: 1, l: [["J. Joueur9", "B", "", "", "A"], ["L. Autre", "I", "", "", "M"]] }, [["9", "J. Joueur9", "F"], ["1", "J. Joueur1", "G"]]);
  check("Absents : titulaire du dernier match repéré", mk.xi && mk.l[0][5] === 1 && mk.l[1][5] === 0);
  if (md) {
    const both = [md.absents.domicile, md.absents.exterieur];
    check("Absents : ligne transmise pour chaque absent", both.every((x) => x.l.every((p) => ["G", "D", "M", "A"].includes(p[4]))), JSON.stringify(both[0].l[0]));
  }
  // Compo probable Ligue 2 (Bzzoiro /events/{id}/lineups/) quand ESPN n'a pas le onze
  {
    const { probableLineup, probablePair } = await import("../src/absents.js");
    check("Compo probable : récupérée par le robot (Ligue 2)", calls.bzLineups > 0 && Object.values(st.lu || {}).some((l) => l.lg === 62 && !l.none), `${calls.bzLineups} appels, ${Object.keys(st.lu || {}).length} matchs`);
    check("Compo probable : seulement la Ligue 2", Object.values(st.lu || {}).every((l) => l.lg === 62));
    const l2 = await getA("/league-predictions?leagueId=62");
    let mdl = null;
    for (const c of l2.predictions) { const d = await getA(`/match-details?matchId=${encodeURIComponent(c.matchId)}&source=${encodeURIComponent(c.source || "espn")}&leagueId=62&teamDomId=${c.teams.domicile.id}&teamExtId=${c.teams.exterieur.id}`); if (d.compositions?.domicile?.probable) { mdl = d; break; } } // (simulateur : certains identifiants ESPN de Ligue 2 existent aussi ailleurs)
    check("Compo probable : affichée pour les deux équipes d'un match de Ligue 2", mdl && mdl.compositions.domicile.probable && mdl.compositions.exterieur.probable && mdl.compositions.domicile.xi.length === 11 && mdl.compositions.exterieur.f === "4-3-3", JSON.stringify(mdl?.compositions?.domicile || null).slice(0, 160));
    check("Compo probable : postes traduits pour le terrain (G, CD, CM, F)", mdl && mdl.compositions.domicile.xi[0][2] === "G" && mdl.compositions.domicile.xi[1][2] === "CD" && mdl.compositions.domicile.xi[5][2] === "CM" && mdl.compositions.domicile.xi[10][2] === "F");
    check("Compo probable : Ligue 2 sans absents (effectifs tous disponibles) → pas de bloc absents", mdl && mdl.absents.domicile === null);
    const lpd = await getA("/league-predictions?leagueId=39"), c1 = lpd.predictions[0];
    const d1 = await getA(`/match-details?matchId=${encodeURIComponent(c1.matchId)}&source=football-data&leagueId=39&teamDomId=${c1.teams.domicile.id}&teamExtId=${c1.teams.exterieur.id}`);
    check("Compo probable : jamais à la place du onze ESPN (Premier League inchangée)", !d1.compositions?.domicile?.probable && !d1.compositions?.exterieur?.probable);
    check("Compo probable : lecture de la vraie forme Bzzoiro, moins de 11 titulaires → rien", (() => {
      const pl = (n) => Array.from({ length: n }, (_, i) => ({ short_name: "A. B" + i, position: i ? "M" : "G", jersey_number: i + 1 }));
      const ok = probableLineup({ lineup_status: "predicted", lineups: { home: { team_name: "X", formation: "4-4-2", confidence: 0.6, players: pl(11) }, away: { team_name: "Y", formation: "4-4-2", confidence: 0.7, players: pl(11) } } });
      const ko = probableLineup({ lineups: { home: { players: pl(11) }, away: { players: pl(9) } } });
      return ok.h.xi.length === 11 && ok.h.xi[0][0] === "1" && ok.h.xi[0][2] === "G" && ok.a.c === 0.7 && ko.none === true && probableLineup(null).none === true;
    })());
    const fake = { lu: { 1: { lg: 62, ts: 5, at: 1, s: "predicted", h: { n: "Equipe 1 FC", f: "4-4-2", c: 0.6, xi: [] }, a: { n: "Equipe 2 FC", f: "4-4-2", c: 0.6, xi: [] } } } };
    check("Compo probable : info de plus de 36 h ou autre championnat → rien", !!probablePair(fake, 62, "Equipe 1 FC", "Equipe 2 FC", 3600000) && probablePair(fake, 62, "Equipe 1 FC", "Equipe 2 FC", 37 * 3600000) === null && probablePair(fake, 61, "Equipe 1 FC", "Equipe 2 FC", 3600000) === null);
  }
  SIM.noRostersL2 = false;
  // (titulaires sur un match complet : vérifié par test/absents-preview.mjs, où les compositions sont chargées)
  // Refus 429 : pause commune absents + xG
  const P = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", BZZOIRO_TOKEN: "bz_test", ...makeKV() };
  SIM.bz429 = true; calls.bz = 0; let tp = Date.UTC(2026, 10, 12, 8, 0);
  for (let i = 0; i < 6; i++, tp += 600000) { SIM.now = tp; await runRobot(P, tp); }
  check("Absents : un refus 429 met tout Bzzoiro en pause", calls.bz === 1, `${calls.bz} appel(s) en 1 h`);
  SIM.bz429 = false;
}

console.log("\n— xG (Soccer Data) —");
{
  const X = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", SOCCERDATA_KEY: "sd_test", ...makeKV() };
  const getX = async (path) => (await worker.fetch(new Request("https://w" + path), X, { waitUntil: () => {} })).json();
  let t = Date.UTC(2026, 10, 9, 8, 0);
  const run = async (n) => { for (let i = 0; i < n; i++, t += 600000) { SIM.now = t; await runRobot(X, t); } };
  calls.sd = 0; SIM.sdAuth = null; SIM.sd429 = false; SIM.sdDown = false;
  await run(60); // 10 h
  const st1 = (await getX("/status")).xg;
  check("xG : clé envoyée à Soccer Data", SIM.sdAuth === "sd_test");
  check("xG : jamais plus de 40 appels par jour", calls.sd <= 40 && st1.appelsAujourdhui <= 40, `${calls.sd} appels`);
  const comp39 = st1.competitions[39];
  check("xG : compétitions retrouvées et matchs récupérés (5 championnats)", Object.values(st1.competitions).every((c) => c.matchs > 0) && comp39.avecXg > 0, JSON.stringify(comp39));
  check("xG : noms d'équipes tous rapprochés (aucune équipe orpheline)", Object.values(st1.competitions).every((c) => !c.sansCorrespondance?.length), JSON.stringify(st1.competitions[61].sansCorrespondance));
  await run(160); // + plus d'un jour : le compteur repart et la collecte continue
  const st2 = (await getX("/status")).xg;
  check("xG : la collecte continue le jour suivant (compteur remis à zéro)", st2.jour !== st1.jour && st2.competitions[39].avecXg > comp39.avecXg, `${comp39.avecXg} → ${st2.competitions[39].avecXg}`);
  // Affichage : moyenne des 5 derniers matchs, via /match-details (après quelques jours de collecte)
  await run(430);
  const { kvGet: kvg } = await import("../src/sources.js"), { XG_KEY: XK } = await import("../src/xg.js");
  const stX = await kvg(X, XK);
  const lp = await getX("/league-predictions?leagueId=39");
  const detail = async (p0) => getX(`/match-details?matchId=${encodeURIComponent(p0.matchId)}&source=football-data&leagueId=39&teamDomId=${p0.teams.domicile.id}&teamExtId=${p0.teams.exterieur.id}`);
  let p0 = null, md = null;
  for (const c of lp.predictions) { const d = await detail(c); if (d.stats?.domicile?.xg && d.stats?.exterieur?.xg) { p0 = c; md = d; break; } }
  check("xG : affiché pour les deux équipes quand ≥ 3 matchs ont leurs xG", !!md, md ? JSON.stringify(md.stats.domicile.xg) : "aucun match avec xG");
  if (md) {
    const nm = `Équipe ${p0.teams.domicile.id} FC`;
    const rows = Object.values(stX.m).filter((e) => e[0] === 39 && typeof e[4] === "number" && e[4] >= 0 && (e[2] === nm || e[3] === nm)).sort((a, b) => b[1] - a[1]).slice(0, 5).map((e) => (e[2] === nm ? [e[4], e[5]] : [e[5], e[4]]));
    const avg = (k) => Math.round((rows.reduce((a, r) => a + r[k], 0) / rows.length) * 100) / 100;
    const xd = md.stats.domicile.xg;
    check("xG : moyenne des 5 derniers matchs exacte (pour / contre)", xd.n === rows.length && Math.abs(xd.pour - avg(0)) < 0.011 && Math.abs(xd.contre - avg(1)) < 0.011, `${JSON.stringify(xd)} attendu ${avg(0)} / ${avg(1)}`);
    const mm = Object.entries(stX.m).find(([, e]) => typeof e[4] === "number" && e[4] >= 0), fx = WORLD["fd:PL@2026"].concat(WORLD["fd:PD@2026"], WORLD["fd:SA@2026"], WORLD["fd:BL1@2026"], WORLD["fd:FL1@2026"]).find((x) => `match_${x.id}` === mm[0]);
    check("xG : valeurs enregistrées = celles de Soccer Data", fx && Math.abs(mm[1][4] - (0.7 + 0.5 * fx.hg)) < 0.011 && Math.abs(mm[1][5] - (0.5 + 0.5 * fx.ag)) < 0.011);
  }
  // Noms Bzzoiro qui ne se rapprochaient pas seuls (vus dans /status → xgBzzoiro.sansCorrespondance, 19/11/2026)
  const { sameTeam: sT } = await import("../src/xg.js");
  check("xG : noms Bzzoiro Lille et La Corogne rapprochés", sT("Lille OSC", "LOSC Lille") && sT("RC Deportivo La Coruña", "Deportivo de A Coruña"));
  check("xG : alias sans confusion (Alavés ≠ La Corogne, Lens ≠ Lille)", !sT("Deportivo Alavés", "Deportivo de A Coruña") && !sT("Racing Club de Lens", "LOSC Lille"));
  // Pas d'xG hors des 5 championnats
  const lp2 = await getX("/league-predictions?leagueId=94"), q0 = lp2.predictions?.[0];
  if (q0) { const m2 = await getX(`/match-details?matchId=${encodeURIComponent(q0.matchId)}&source=football-data&leagueId=94&teamDomId=${q0.teams.domicile.id}&teamExtId=${q0.teams.exterieur.id}`); check("xG : rien d'affiché pour un championnat non couvert", !m2.stats?.domicile?.xg); }
  // Blocage 429 : pause, puis reprise
  const Y = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", SOCCERDATA_KEY: "sd_test", ...makeKV() };
  SIM.sd429 = true; calls.sd = 0; let t2 = Date.UTC(2026, 10, 12, 8, 0);
  for (let i = 0; i < 2; i++, t2 += 600000) { SIM.now = t2; await runRobot(Y, t2); }
  check("xG : un refus 429 met en pause (pas d'insistance)", calls.sd === 1, `${calls.sd} appel(s) en 20 min`);
  t2 += 600000;
  SIM.sd429 = false; for (let i = 0; i < 3; i++, t2 += 600000) { SIM.now = t2; await runRobot(Y, t2); }
  check("xG : toujours en pause 30 min après un 429 (limite atteinte)", calls.sd === 1, `${calls.sd} appel(s)`);
  t2 += 3 * 3600000; for (let i = 0; i < 2; i++, t2 += 600000) { SIM.now = t2; await runRobot(Y, t2); }
  check("xG : reprise après la pause", calls.sd > 1);
  // Sans clé : aucun appel
  const Z = { FOOTBALL_DATA_KEY: "x", SPORTAPI_KEY: "sp_test", ...makeKV() }; calls.sd = 0;
  for (let i = 0; i < 5; i++, t2 += 600000) { SIM.now = t2; await runRobot(Z, t2); }
  check("xG : sans clé, aucun appel", calls.sd === 0);
}

// ---------- Points clés et Force / Faiblesse (faits vérifiables) ----------
{
  console.log("\n— Points clés —");
  // Mini-championnat de 6 équipes, 10 journées (aller-retour). A gagne tout, F perd tout, les autres font nul entre elles.
  const ids = ["A", "B", "C", "D", "E", "F"], ms = [];
  let ts = Date.UTC(2026, 7, 1), id = 0;
  for (let leg = 0; leg < 2; leg++) for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
    const [h, a] = leg ? [ids[j], ids[i]] : [ids[i], ids[j]];
    const sc = h === "A" ? [3, 0] : a === "A" ? [0, 2] : h === "F" ? [0, 1] : a === "F" ? [2, 0] : [1, 1];
    ms.push({ id: ++id, homeId: h, awayId: a, hg: sc[0], ag: sc[1], ts: (ts += 86400000) });
  }
  const table = leagueTable(ms), stat = (x) => teamStats(x, ms);
  const kp = keyPoints({ domId: "A", extId: "F", all: ms, cur: ms, table, isLeague: true, statsD: stat("A"), statsE: stat("F") });
  const find = (k, s) => kp.points.find((f) => f.k === k && f.s === s);
  check("Points clés : 4 au plus, 3 au plus par équipe", kp.points.length <= 4 && ["D", "E"].every((s) => kp.points.filter((f) => f.s === s).length <= 3), JSON.stringify(kp.points.map((f) => f.k + f.s)));
  check("Points clés : série exacte du leader (10 victoires de suite)", find("s_win", "D")?.v.n === 10, JSON.stringify(kp.points));
  const nw = find("rk_nowin", "E");
  check("Points clés : seule équipe sans victoire, avec le bon nombre de matchs", nw && nw.v.j === 10, JSON.stringify(nw));
  check("Points clés : pas de doublon « sans victoire depuis » quand « aucune victoire » est affiché", !find("s_winless", "E"));
  const r = (x) => table.find((t) => t.id === x);
  check("Force / Faiblesse : A = meilleure attaque (1re), F = pire attaque ou défense", kp.forces.D.f.v.r === 1 && kp.forces.E.w.v.r === 6, JSON.stringify(kp.forces));
  check("Force / Faiblesse : moyenne exacte (buts / matchs)", kp.forces.D.f.v.m === Math.round((10 * (kp.forces.D.f.k === "att" ? r("A").bp : r("A").bc)) / r("A").j) / 10, JSON.stringify(kp.forces.D));
  // Match entre deux équipes moyennes : rien de marquant sur le classement, mais séries de nuls → pas de fausse série de victoires
  const mid = keyPoints({ domId: "B", extId: "C", all: ms, cur: ms, table, isLeague: true, statsD: stat("B"), statsE: stat("C") });
  check("Points clés : aucune série de victoires inventée pour une équipe qui n'a pas gagné ses derniers matchs", !(mid?.points || []).some((f) => f.k === "s_win" || f.k === "l5_win"), JSON.stringify(mid));
  check("Points clés : pas de « 2e meilleure attaque » quand 4 équipes sont à égalité", !(mid?.points || []).some((f) => /^(att|def)_/.test(f.k)) && !mid?.forces, JSON.stringify(mid));
  // Coupe / sélections : ni classement ni domicile / extérieur
  const cup = keyPoints({ domId: "A", extId: "F", all: ms, cur: ms, table, isLeague: false, statsD: stat("A"), statsE: stat("F") });
  check("Points clés : en coupe, aucun fait de classement ni de domicile", !(cup?.points || []).some((f) => /^(rk_|att_|def_|h_|a_)/.test(f.k)), JSON.stringify(cup?.points));
  check("Points clés : trop peu de matchs (2) → rien", keyPoints({ domId: "A", extId: "F", all: ms.slice(0, 2), cur: ms.slice(0, 2), table: leagueTable(ms.slice(0, 2)), isLeague: true, statsD: null, statsE: null }) === null);
}

// ---- Promus (correction du 20/11/2026) ----
console.log("\n— Promus —");
{
  const { promotedTeams } = await import("../src/build.js");
  const { LEAGUES, MODEL } = await import("../src/config.js");
  // Saison précédente : A, B, C, D ; saison en cours : A, B, C, P (P = promu)
  const mk = (season, pairs) => ({ season, finished: pairs.map(([h, a, hg, ag], i) => [`${season}-${i}`, h, a, hg, ag, Date.UTC(season, 8, 1 + i)]), upcoming: [] });
  const prev = mk(2025, [["A", "B", 2, 1], ["C", "D", 1, 1], ["B", "C", 0, 2], ["D", "A", 1, 3], ["A", "C", 1, 0], ["B", "D", 2, 2]]);
  const cur = mk(2026, [["A", "B", 1, 0], ["C", "P", 2, 0]]); cur.upcoming = [["u1", "P", "A", Date.UTC(2026, 10, 1)], ["u2", "Q", "B", Date.UTC(2026, 10, 1)]];
  const nc = promotedTeams(LEAGUES[61], prev, cur);
  check("Promus : les équipes absentes la saison précédente sont repérées (P joué, Q pas encore)", nc && nc.size === 2 && nc.has("P") && nc.has("Q"), JSON.stringify(nc && [...nc]));
  check("Promus : jamais en Championship ni en Ligue 2 (2e divisions)", promotedTeams(LEAGUES[40], prev, cur) === null && promotedTeams(LEAGUES[62], prev, cur) === null);
  check("Promus : jamais en coupe", promotedTeams(LEAGUES[2], prev, cur) === null);
  // 2. Bundesliga (11/12/2026) : les relégués de la division supérieure ne sont pas des promus
  { const c2 = { ...cur, teams: { P: ["FC St. Pauli 1910"], Q: ["VfL Osnabrück"] } }; const top = { teams: { 1: ["St. Pauli"], 2: ["FC Bayern München"] } };
    const n2 = promotedTeams(LEAGUES[79], prev, c2, top);
    check("Promus 2. Bundesliga : relégué (St. Pauli) écarté, promu (Osnabrück) gardé", n2 && n2.size === 1 && n2.has("Q"), JSON.stringify(n2 && [...n2]));
    check("Promus 2. Bundesliga : sans liste des relégués, aucune correction", promotedTeams(LEAGUES[79], prev, c2, null) === null); }

  check("Promus : rien sans saison précédente", promotedTeams(LEAGUES[61], null, cur) === null);
  const many = mk(2026, [["W", "X", 1, 0], ["Y", "Z", 1, 0], ["V", "A", 1, 0]]);
  check(`Promus : garde-fou, plus de ${MODEL.promotedMaxTeams} nouvelles équipes → aucune correction`, promotedTeams(LEAGUES[61], prev, many) === null);
  const fin = [...prev.finished, ...cur.finished].map(([id, homeId, awayId, hg, ag, ts]) => ({ id, homeId, awayId, hg, ag, ts }));
  const m0 = buildModel(fin), m1 = buildModel(fin, { newcomers: nc });
  check("Promus : les autres équipes gardent exactement les mêmes forces", JSON.stringify(m0.ratings.A) === JSON.stringify(m1.ratings.A) && JSON.stringify(m0.ratings.C) === JSON.stringify(m1.ratings.C));
  check("Promus : un promu attaque moins et encaisse plus qu'avant", m1.ratings.P.attAll < m0.ratings.P.attAll && m1.ratings.P.defAll > m0.ratings.P.defAll, JSON.stringify([m0.ratings.P, m1.ratings.P]));
  check("Promus : un promu sans match joué n'est plus une équipe moyenne", m1.ratings.Q && m1.ratings.Q.attAll === MODEL.promoted.attack && m1.ratings.Q.defAll === MODEL.promoted.defense && m1.ratings.Q.played === 0);
  const pr = (m) => calculate_match_prediction({ teamDomId: "P", teamExtId: "A" }, { model: m, leagueId: 61, season: 2026 }).poisson;
  check("Promus : chances du promu en baisse face à A", pr(m1).proba1 < pr(m0).proba1, `${pr(m0).proba1} → ${pr(m1).proba1}`);
  const tot = pr(m1).proba1 + pr(m1).probaN + pr(m1).proba2;
  check("Promus : les probabilités font toujours 100 %", Math.abs(tot - 1) < 0.01, String(tot));
}

// ---- Elo des clubs mélangé (20/11/2026) ----
console.log("\n— Mélange Elo —");
{
  const { MODEL } = await import("../src/config.js");
  const fin = [];
  for (let k = 0; k < 12; k++) { fin.push({ id: "e" + k, homeId: "Fort", awayId: "Faible", hg: 2, ag: 0, ts: Date.UTC(2026, 7, 1 + k), season: 2026 }); fin.push({ id: "f" + k, homeId: "X", awayId: "Y", hg: 1, ag: 1, ts: Date.UTC(2026, 7, 1 + k), season: 2026 }); }
  const model = buildModel(fin);
  const ctx = (mix) => ({ model, leagueId: 61, season: 2026, eloMix: mix });
  const a = calculate_match_prediction({ teamDomId: "Fort", teamExtId: "Faible" }, ctx(false)).poisson;
  const b = calculate_match_prediction({ teamDomId: "Fort", teamExtId: "Faible" }, ctx(true)).poisson;
  const sum = (p) => p.proba1 + p.probaN + p.proba2;
  check("Elo : sans le réglage, rien ne change", JSON.stringify(a) === JSON.stringify(calculate_poisson_match(calculate_match_prediction({ teamDomId: "Fort", teamExtId: "Faible" }, ctx(false)).lambdas.lambdaDom, calculate_match_prediction({ teamDomId: "Fort", teamExtId: "Faible" }, ctx(false)).lambdas.lambdaExt)));
  check("Elo : le mélange modifie les probabilités 1-N-2", a.proba1 !== b.proba1, `${a.proba1} → ${b.proba1}`);
  check("Elo : probabilités toujours à 100 %", Math.abs(sum(b) - 1) < 0.01, String(sum(b)));
  check("Elo : double chance cohérente avec 1-N-2", Math.abs(b.proba1X - (b.proba1 + b.probaN)) < 0.002 && Math.abs(b.probaX2 - (b.probaN + b.proba2)) < 0.002);
  const g = b.matrix.flat().reduce((x, y) => x + y, 0);
  check("Elo : la grille des scores reste cohérente (somme ≤ 100 %, scores exacts triés)", g <= 1.001 && b.scoresExacts[0].proba >= b.scoresExacts[1].proba, String(g));
  // Valeur exacte : 75 % moteur + 25 % prévision Elo
  const r = calculate_match_prediction({ teamDomId: "Fort", teamExtId: "Faible" }, ctx(false)), E = MODEL.eloMix, x = (r.teams.domicile.elo - r.teams.exterieur.elo) / 100;
  const sg = (z) => 1 / (1 + Math.exp(-z)), pA = sg(E.cut1 - E.slope * x), pAD = sg(E.cut2 - E.slope * x);
  const want = 0.75 * (a.proba1 / sum(a)) + 0.25 * (1 - pAD);
  check("Elo : victoire dom. = 75 % moteur + 25 % Elo (à l'arrondi près)", Math.abs(b.proba1 - want) < 0.003, `${b.proba1} vs ${want.toFixed(3)}`);
}

// ---- Corners (20/11/2026) ----
console.log("\n— Corners —");
{
  const { parseCornersCsv, matchCorners, blendCorners, refreshCorners, cornersKey, CORNERS_LEAGUES } = await import("../src/corners.js");
  const { buildLeague } = await import("../src/build.js");
  check("Corners : pas de Portugal (moins bon au test)", !CORNERS_LEAGUES[94] && CORNERS_LEAGUES[61] === "F1");
  const rows = parseCornersCsv("\uFEFFDiv,Date,HomeTeam,AwayTeam,FTHG,FTAG,HC,AC\r\nF1,15/08/2025,Paris SG,Lyon,2,1,7,3\r\nF1,16/08/25,Nice,Brest,0,0,,4\r\n");
  check("Corners : lecture du CSV (date jj/mm/aa, ligne sans corners ignorée)", rows.length === 1 && rows[0][0] === Date.UTC(2025, 7, 15) && rows[0][5] === 7 && rows[0][6] === 3, JSON.stringify(rows));
  // On réutilise les données déjà chargées par le robot principal ; un fichier par passage
  const idx = JSON.parse(await env.PRONO_CACHE.get("robot:index")) || {}; idx._corners = {};
  const before = calls.csv || 0;
  let res = [];
  const runs = Object.keys(CORNERS_LEAGUES).length * 2 + 2;
  for (let i = 0; i < runs; i++) { const r = await refreshCorners(env, idx, 2026, SIM.now + i * 1000); if (r) res.push(r); }
  check("Corners : un seul fichier par passage", (calls.csv || 0) - before <= runs, `${(calls.csv || 0) - before} fichiers pour ${runs} passages`);
  const fl1 = JSON.parse(await env.PRONO_CACHE.get(cornersKey(61, 2026)) || "null");
  const src = JSON.parse(await env.PRONO_CACHE.get("src:fd:FL1@2026") || "null");
  const nFin = (src?.finished || []).filter((r) => r[5] + 2 * 3600000 < SIM.now).length; // matchs déjà joués à l'heure simulée (le fichier ne contient que ceux-là)
  check("Corners : tous les matchs terminés de Ligue 1 reliés malgré des noms différents", fl1 && Object.keys(fl1.m).length === nFin && nFin > 50 && !fl1.inconnues.length, `${fl1 && Object.keys(fl1.m).length}/${nFin}`);
  check("Corners : aussi la saison précédente", !!JSON.parse(await env.PRONO_CACHE.get(cornersKey(61, 2025)) || "null"));
  check("Corners : rien de refait avant 6 h", (await refreshCorners(env, idx, 2026, SIM.now + runs * 1000 + 60000)) === null);
  const a = await buildLeague(env, 61, 2026, SIM.now);
  const saved = await env.PRONO_CACHE.get(cornersKey(61, 2026)), saved2 = await env.PRONO_CACHE.get(cornersKey(61, 2025));
  await env.PRONO_CACHE.delete(cornersKey(61, 2026)); await env.PRONO_CACHE.delete(cornersKey(61, 2025));
  const b = await buildLeague(env, 61, 2026, SIM.now);
  await env.PRONO_CACHE.put(cornersKey(61, 2026), saved); await env.PRONO_CACHE.put(cornersKey(61, 2025), saved2);
  const p0 = (x) => x?.predictions?.[0]?.poisson;
  check("Corners : le calcul de Ligue 1 les utilise (probabilités différentes avec / sans)", p0(a) && p0(b) && p0(a).proba1 !== p0(b).proba1, `${p0(a)?.proba1} / ${p0(b)?.proba1}`);
  check("Corners : classement inchangé (vrais buts)", JSON.stringify(a.classement) === JSON.stringify(b.classement));
  const pt = await buildLeague(env, 94, 2026, SIM.now);
  check("Corners : le Portugal calcule toujours", pt && pt.predictions?.length > 0);
  // Mélange : 70 % buts + 30 % corners ; un match sans corners garde ses buts
  const fin = [{ id: "a", homeId: "X", awayId: "Y", hg: 2, ag: 0, ts: 1 }, { id: "b", homeId: "Y", awayId: "X", hg: 1, ag: 1, ts: 2 }];
  const bl = blendCorners(fin, [{ m: { a: [8, 2] } }]);
  const ratio = 2 / 10;
  check("Corners : 70 % buts + 30 % corners convertis", Math.abs(bl.finished[0].hg - (0.7 * 2 + 0.3 * 8 * ratio)) < 1e-9 && Math.abs(bl.finished[0].ag - (0.3 * 2 * ratio)) < 1e-9 && bl.finished[1] === fin[1] && bl.n === 1);
  check("Corners : sans corners, rien ne change", blendCorners(fin, [null, null]).finished === fin);
  // Équipe introuvable : signalée, le reste continue
  const r2 = matchCorners([[Date.UTC(2026, 0, 1), "Inconnu FC", "Autre", 1, 0, 5, 5]], [{ id: "z", homeId: "P", awayId: "Q", hg: 3, ag: 3, ts: Date.UTC(2026, 5, 1) }]);
  check("Corners : équipe inconnue signalée, aucun faux rapprochement", Object.keys(r2.m).length === 0 && r2.inconnues.includes("Inconnu FC"));
  SIM.csvDown = true; idx._corners = {};
  const r3 = await refreshCorners(env, idx, 2026, SIM.now + DAYMS());
  check("Corners : fichier indisponible → message, pas d'erreur", typeof r3 === "string" && /indisponible/.test(r3), String(r3));
  SIM.csvDown = false;
  const st = await get("/status");
  check("Corners : visibles dans /status", st.corners && st.corners[61]?.saison > 0, JSON.stringify(st.corners?.[61]));
}
function DAYMS() { return 86400000; }

console.log("\n— Suivi M0 / M7 —");
{
  const { saveLeague } = await import("../src/robot.js");
  const { buildLeague, predsKey } = await import("../src/build.js");
  const { LEAGUES } = await import("../src/config.js");
  const { rowText, SUIVI_LEAGUES } = await import("../src/suivi.js");
  const { createHash } = await import("node:crypto");
  const h = (t) => createHash("sha256").update(t).digest("hex");
  const d1 = await makeD1();
  const E = { ...env, DB: d1.DB };
  SIM.now = NOW;
  const idx = JSON.parse(await env.PRONO_CACHE.get("robot:index")) || {};
  await env.PRONO_CACHE.delete("preds:61@2026");
  await saveLeague(E, 61, 2026, NOW, idx);
  const rows = d1.raw.prepare("SELECT * FROM suivi ORDER BY seq").all();
  const stored = JSON.parse(await env.PRONO_CACHE.get("preds:61@2026"));
  const futur = stored.predictions.filter((p) => Date.parse(p.date) > NOW);
  const pub = rows.filter((r) => JSON.parse(r.infos).publie !== false), extra = rows.filter((r) => JSON.parse(r.infos).publie === false);
  check("Suivi : une ligne par match à venir de Ligue 1 publié", pub.length === futur.length && pub.length > 0, `${pub.length} lignes / ${futur.length} matchs`);
  check("Suivi : matchs des 7 prochains jours au-delà des 10 publiés aussi notés", extra.every((r) => r.coup_envoi <= NOW + 7 * 86400000 && !futur.some((p) => `61:${p.matchId}` === r.match)), `${extra.length} en plus`);
  check("Suivi : rien n'est ajouté aux pronostics publiés", !("_suivi" in stored));
  const byMatch = Object.fromEntries(rows.map((r) => [r.match, r]));
  check("Suivi : M7 = probabilités réellement publiées", futur.every((p) => byMatch[`61:${p.matchId}`]?.m7 === JSON.stringify([p.poisson.proba1, p.poisson.probaN, p.poisson.proba2])));
  check("Suivi : M0 = ancien moteur (sans promus, Elo, corners) et différent de M7", rows.every((r) => JSON.parse(r.m0).length === 3) && rows.some((r) => r.m0 !== r.m7));
  check("Suivi : horodatage avant le coup d'envoi", rows.every((r) => r.cree_le === NOW && r.coup_envoi > r.cree_le));
  let prec = "0".repeat(64), chain = true;
  for (const r of rows) { const c = h(rowText(r)); if (c !== r.contenu || r.prec !== prec || h(prec + "|" + c) !== r.empreinte) chain = false; prec = r.empreinte; }
  check("Suivi : chaîne d'empreintes vérifiable", chain);
  await saveLeague(E, 61, 2026, NOW + 600000, idx);
  check("Suivi : rien de réécrit si les probabilités ne changent pas", d1.raw.prepare("SELECT COUNT(*) AS n FROM suivi").get().n === rows.length);
  let refusU = false, refusD = false;
  try { d1.raw.prepare("UPDATE suivi SET m7 = '[1,0,0]' WHERE seq = 1").run(); } catch { refusU = true; }
  try { d1.raw.prepare("DELETE FROM suivi").run(); } catch { refusD = true; }
  check("Suivi : modification et suppression refusées par la base", refusU && refusD && d1.raw.prepare("SELECT m7 FROM suivi WHERE seq = 1").get().m7 === rows[0].m7);
  const nonSuivi = Object.keys(LEAGUES).map(Number).find((id) => !SUIVI_LEAGUES.has(id) && env.store.has(predsKey(id, 2026)));
  if (nonSuivi) { const n0 = rows.length; await saveLeague(E, nonSuivi, 2026, NOW, idx); check("Suivi : championnats hors audit non enregistrés", d1.raw.prepare("SELECT COUNT(*) AS n FROM suivi").get().n === n0, String(nonSuivi)); }
  const call = async (path) => (await worker.fetch(new Request("https://w" + path), E, { waitUntil() {} })).json();
  const head = await call("/suivi/empreinte");
  check("Suivi : empreinte de tête publique, sans probabilités", head.actif && head.empreinte === rows[rows.length - 1].empreinte && head.lignes === rows.length && !JSON.stringify(head).includes("m7"), JSON.stringify(head));
  const ex = await call("/suivi/export");
  check("Suivi : export, probabilités masquées avant le match", ex.lignes.length === rows.length && ex.lignes.every((l) => l.masque && !l.m7 && l.empreinte));
  Date.now = () => NOW + 30 * 86400000;
  const ex2 = await call("/suivi/export");
  Date.now = () => SIM.now;
  check("Suivi : export, probabilités visibles après le match", ex2.lignes.every((l) => !l.masque && l.m0 && l.m7));
  const sansDB = await buildLeague(env, 61, 2026, NOW);
  check("Suivi : sans base, aucun calcul en plus", !("_suivi" in sansDB));
  const E2 = { ...env, DB: { prepare() { throw new Error("D1 indisponible"); }, batch() { throw new Error("D1 indisponible"); } } };
  await env.PRONO_CACHE.delete("preds:61@2026");
  const okSave = await saveLeague(E2, 61, 2026, NOW, idx);
  check("Suivi : base en panne → pronostics publiés quand même, erreur notée", okSave === true && /indisponible/.test(idx._suiviErreur || ""), idx._suiviErreur);
}

console.log("\n— Suivi expérimental M7X —");
{
  const { saveLeague } = await import("../src/robot.js");
  const { refreshXgHist, xgHistStatus } = await import("../src/xghist.js");
  const { rowTextX, blendXg, SUIVI_X_SHARE } = await import("../src/suivi.js");
  const { CORNERS_SHARE } = await import("../src/corners.js");
  const { createHash } = await import("node:crypto");
  const h = (t) => createHash("sha256").update(t).digest("hex");
  // Même formule que withXg de test/lab/run-xg-m7.mjs (variante figée), sur des matchs fictifs
  const real = [{ id: "a", hg: 2, ag: 0 }, { id: "b", hg: 1, ag: 1 }, { id: "c", hg: 0, ag: 3 }];
  const m7 = [{ ...real[0], hg: 1.9, ag: 0.4 }, real[1], real[2]];
  const xg = { a: [1.2, 0.8], b: [2.1, 0.3] };
  const ref = m7.map((f, i) => { const o = real[i]; if (!xg[o.id]) return f; const w = (f !== o ? 1 - CORNERS_SHARE : 1) * 0.5; return { ...f, hg: f.hg + w * (xg[o.id][0] - o.hg), ag: f.ag + w * (xg[o.id][1] - o.ag) }; });
  const got = blendXg(real, m7, xg);
  check("M7X : même formule que le test hors ligne (70 % × 50/50 avec corners, 50/50 sans, sans xG inchangé)", SUIVI_X_SHARE === 0.5 && JSON.stringify(got) === JSON.stringify(ref) && got[2] === m7[2]);

  // Remplissage de l'historique des xG (D1 seulement)
  const d1 = await makeD1();
  const X = { ...env, DB: d1.DB, BZZOIRO_TOKEN: "bz_test" };
  const w0 = env.stats.writes, bz0 = calls.bz || 0;
  let t = NOW, maxPerPass = 0, passes = 0;
  for (; passes < 3000; passes++, t += 600000) { SIM.now = t; const b = calls.bz || 0; await refreshXgHist(X, t); maxPerPass = Math.max(maxPerPass, (calls.bz || 0) - b); if ((await xgHistStatus(X)).remplissageTermine) break; }
  const hs = await xgHistStatus(X);
  check("M7X : historique des xG rempli (2 saisons, 5 championnats)", !!hs.remplissageTermine && Object.keys(hs.parSaison).length === 10, `${passes} passages, ${JSON.stringify(hs.parSaison["39@2025"])}`);
  check("M7X : au plus 10 appels Bzzoiro par passage", maxPerPass <= 10, String(maxPerPass));
  check("M7X : aucune écriture dans le cache KV", env.stats.writes === w0, `${env.stats.writes - w0}`);
  SIM.now = NOW;

  // Journal : M0 / M7 identiques avec et sans M7X
  const idx = JSON.parse(await env.PRONO_CACHE.get("robot:index")) || {};
  const dSans = await makeD1(), Sans = { ...env, DB: dSans.DB };
  await env.PRONO_CACHE.delete("preds:39@2026"); await saveLeague(Sans, 39, 2026, NOW, idx);
  await env.PRONO_CACHE.delete("preds:39@2026"); await saveLeague(X, 39, 2026, NOW, idx);
  const rowsAvec = d1.raw.prepare("SELECT * FROM suivi ORDER BY seq").all(), rowsSans = dSans.raw.prepare("SELECT * FROM suivi ORDER BY seq").all();
  check("M7X : journal M0 / M7 identique octet pour octet avec et sans M7X", rowsAvec.length > 0 && JSON.stringify(rowsAvec) === JSON.stringify(rowsSans), `${rowsAvec.length} / ${rowsSans.length}`);
  const rx = d1.raw.prepare("SELECT * FROM suivi_x ORDER BY seq").all();
  check("M7X : une ligne M7X par match noté en M0 / M7 (mêmes matchs)", rx.length === rowsAvec.length && rx.every((r, i) => r.match === rowsAvec[i].match && r.coup_envoi === rowsAvec[i].coup_envoi), `${rx.length} lignes`);
  const inf = JSON.parse(rx[0]?.infos || "{}");
  const plFin = JSON.parse(await env.PRONO_CACHE.get("src:fd:PL@2026")).finished.map((r) => r[5]);
  check("M7X : couverture et fraîcheur notées, xG seulement de matchs déjà terminés pour le robot", inf.couverture >= 0.8 && inf.dernierXg && Date.parse(inf.dernierXg) <= Math.max(...plFin) && Date.parse(inf.dernierXg) <= Math.min(...rx.map((r) => r.coup_envoi)), JSON.stringify(inf));
  check("M7X : probabilités différentes de M7", rx.some((r, i) => r.m7x !== rowsAvec[i].m7));
  let prec = "0".repeat(64), chain = true;
  for (const r of rx) { const c = h(rowTextX(r)); if (c !== r.contenu || r.prec !== prec || h(prec + "|" + c) !== r.empreinte) chain = false; prec = r.empreinte; }
  check("M7X : chaîne d'empreintes séparée et vérifiable", chain && rx[0].prec === "0".repeat(64));
  let ru = false, rd = false;
  try { d1.raw.prepare("UPDATE suivi_x SET m7x = '[1,0,0]'").run(); } catch { ru = true; }
  try { d1.raw.prepare("DELETE FROM suivi_x").run(); } catch { rd = true; }
  check("M7X : modification et suppression refusées par la base", ru && rd);
  const call = async (path) => (await worker.fetch(new Request("https://w" + path), X, { waitUntil() {} })).json();
  const hx = await call("/suivi/empreinte-x"), h0 = await call("/suivi/empreinte");
  check("M7X : sceau séparé, sceau M0 / M7 inchangé", hx.actif && hx.empreinte === rx[rx.length - 1].empreinte && h0.empreinte === rowsAvec[rowsAvec.length - 1].empreinte);
  const ex = await call("/suivi/export-x");
  check("M7X : export masqué avant le match", ex.lignes.length === rx.length && ex.lignes.every((l) => l.masque && !l.m7x));
  // Hors des 5 grands championnats : rien
  await env.PRONO_CACHE.delete("preds:94@2026"); const n94 = rx.length; await saveLeague(X, 94, 2026, NOW, idx);
  check("M7X : rien pour le Portugal (pas de xG)", d1.raw.prepare("SELECT COUNT(*) AS n FROM suivi_x").get().n === n94 && d1.raw.prepare("SELECT COUNT(*) AS n FROM suivi WHERE ligue = 94").get().n > 0);
  // Panne de l'historique des xG : M0 / M7 enregistrés quand même
  const dP = await makeD1();
  const realPrepare = dP.DB.prepare;
  const P = { ...env, DB: { ...dP.DB, prepare: (sql) => { if (/xg_/.test(sql)) throw new Error("xG en panne"); return realPrepare(sql); } } };
  await env.PRONO_CACHE.delete("preds:39@2026"); const okP = await saveLeague(P, 39, 2026, NOW, idx);
  check("M7X : historique en panne → M0 / M7 enregistrés, erreur notée", okP === true && dP.raw.prepare("SELECT COUNT(*) AS n FROM suivi").get().n === rowsAvec.length && /panne/.test(idx._suiviX?.[39]?.erreur || ""), JSON.stringify(idx._suiviX?.[39]));
  // Avant la fin du remplissage : aucune ligne M7X
  const dV = await makeD1(), V = { ...env, DB: dV.DB, BZZOIRO_TOKEN: "bz_test" };
  await refreshXgHist(V, NOW);
  await env.PRONO_CACHE.delete("preds:39@2026"); await saveLeague(V, 39, 2026, NOW, idx);
  check("M7X : pas de démarrage partiel (remplissage en cours → aucune ligne)", (() => { try { return dV.raw.prepare("SELECT COUNT(*) AS n FROM suivi_x").get().n; } catch { return 0; } })() === 0 && dV.raw.prepare("SELECT COUNT(*) AS n FROM suivi").get().n > 0);
}

// ---- M7C : liaison stricte des corners (24/11/2026), interrupteur ----
console.log("\n— M7C : liaison stricte (interrupteur) —");
{
  const C = await import("../src/corners.js");
  const { EQUIPES } = await import("../src/liaison-table.js");
  const { controleLiaison } = await import("../src/liaison-controle.js");
  const { MODEL } = await import("../src/config.js");
  const { SUIVI_PARAMS } = await import("../src/suivi.js");
  check("M7C : interrupteur ALLUMÉ en production (25/11/2026)", LIAISON_EN_PROD === true);
  check("M7C : rupture marquée dans l'empreinte des réglages (liaison stricte-v1), reste identique à M0/M7", (() => { const p = JSON.parse(SUIVI_PARAMS); const { liaison, ...rest } = p; return liaison === "stricte-v1" && Object.keys(rest).length > 0; })());
  const modelAvant = JSON.stringify(MODEL);
  // Table de test : noms du robot simulé (« Équipe id ») → noms du fichier simulé (« Club id »)
  const src = JSON.parse(await env.PRONO_CACHE.get("src:fd:FL1@2026")), srcP = JSON.parse(await env.PRONO_CACHE.get("src:fd:FL1@2025") || "null");
  const savedEq = EQUIPES[61]; EQUIPES[61] = {};
  for (const t of [src, srcP]) for (const [id, v] of Object.entries(t?.teams || {})) EQUIPES[61][v[0]] = { csv: [`Club ${id}`] };
  const idx = JSON.parse(await env.PRONO_CACHE.get("robot:index")) || {}; idx._corners = {};
  const runs = Object.keys(C.CORNERS_LEAGUES).length * 2 + 2;
  for (let i = 0; i < runs; i++) await C.refreshCorners(env, idx, 2026, SIM.now + i * 1000); // méthode actuelle
  const ancien = JSON.parse(await env.PRONO_CACHE.get(C.cornersKey(61, 2026)));
  C._setLiaisonStricte(true);
  const w0 = env.stats.writes;
  let relus = 0;
  for (let i = 0; i < runs; i++) { const r = await C.refreshCorners(env, idx, 2026, SIM.now + 5000 + i * 1000); if (r) relus++; }
  const strict = JSON.parse(await env.PRONO_CACHE.get(C.cornersKey(61, 2026)));
  check("M7C : au passage, chaque fichier est relu une fois avec la nouvelle méthode (sans attendre 6 h)", relus >= Object.keys(C.CORNERS_LEAGUES).length * 2 - 2 && strict?.liaison?.version === "stricte-v1", `${relus} relus`);
  check("M7C : écritures KV limitées au passage (une par fichier au plus)", env.stats.writes - w0 <= Object.keys(C.CORNERS_LEAGUES).length * 2, `${env.stats.writes - w0}`);
  check("M7C : Ligue 1 entièrement reliée par la table, mêmes corners que l'ancienne méthode", strict && Object.keys(strict.m).length === Object.keys(ancien.m).length && Object.entries(strict.m).every(([k, v]) => ancien.m[k]?.join() === v.join()), `${Object.keys(strict.m).length}/${Object.keys(ancien.m).length}`);
  check("M7C : rapport de liaison enregistré (refus, équipes introuvables)", strict.liaison.relies === Object.keys(strict.m).length && Array.isArray(strict.liaison.introuvables) && strict.liaison.matchsRobot > 0);
  const st = await get("/status");
  check("M7C : couverture et anomalies visibles dans /status", st.corners?.[61]?.liaison?.methode === "stricte-v1" && typeof st.corners[61].liaison.saison.couverture === "number", JSON.stringify(st.corners?.[61]?.liaison).slice(0, 200));
  // Championnat sans table de test (noms réels ≠ noms simulés) : rien n'est attribué, rien n'est faux
  const pl = JSON.parse(await env.PRONO_CACHE.get(C.cornersKey(39, 2026)) || "null");
  check("M7C : noms introuvables → aucun corner attribué (jamais de donnée fausse)", pl && Object.keys(pl.m).length === 0 && pl.liaison.introuvables.length > 0);
  check("M7C : aucun coefficient du moteur modifié", JSON.stringify(MODEL) === modelAvant);
  // Retour arrière : interrupteur éteint → chaque fichier relu une fois avec l'ancienne méthode
  C._setLiaisonStricte(false);
  for (let i = 0; i < runs; i++) await C.refreshCorners(env, idx, 2026, SIM.now + 60000 + i * 1000);
  const retour = JSON.parse(await env.PRONO_CACHE.get(C.cornersKey(61, 2026))), retourPL = JSON.parse(await env.PRONO_CACHE.get(C.cornersKey(39, 2026)));
  check("M7C : retour arrière complet (ancienne méthode, rapport retiré, PL de nouveau reliée)", !retour.liaison && Object.keys(retour.m).length === Object.keys(ancien.m).length && Object.keys(retourPL.m).length > 0);
  // Contrôle en lecture seule : aucune écriture
  const w1 = env.stats.writes;
  const ctl = await controleLiaison(env, 61, SIM.now);
  check("M7C : contrôle en lecture seule sans aucune écriture KV", env.stats.writes === w1 && ctl.saisons?.[2026]?.stricte?.relies > 50, `${env.stats.writes - w1} écritures ; ${ctl.saisons?.[2026]?.stricte?.relies} reliés`);
  check("M7C : contrôle — aucun match non terminé ne reçoit de données", ctl.saisons[2026].stricte.matchsNonTerminesRecevantDesDonnees === 0);
  // Robot réel : départ de l'évaluation M0/M7C seulement quand TOUS les fichiers sont relus, puis recalcul unique des 9
  {
    const ix0 = JSON.parse(await env.PRONO_CACHE.get("robot:index"));
    check("M7C : avant relecture, départ de l'évaluation non fixé", !ix0._m7cDepart);
    C._setLiaisonStricte(true);
    let t = SIM.now + 3600000, depart = null, rapports = [];
    for (let i = 0; i < 30 && !depart; i++) { const r = await tick(env, t); rapports.push(r); t += 600000; depart = JSON.parse(await env.PRONO_CACHE.get("robot:index"))._m7cDepart || null; }
    const ix1 = JSON.parse(await env.PRONO_CACHE.get("robot:index"));
    check("M7C : départ fixé une fois tous les fichiers relus (liaison stricte)", !!depart && C.liaisonComplete(ix1, 2026), `${depart}`);
    const st = await get("/status");
    check("M7C : départ de l'évaluation visible dans /status", st.suivi?.m7c?.depart === new Date(depart).toISOString(), JSON.stringify(st.suivi?.m7c));
    C._setLiaisonStricte(false);
    await tick(env, t);
    const ix2 = JSON.parse(await env.PRONO_CACHE.get("robot:index"));
    check("M7C : retour arrière noté (départ retiré, date du retour)", !ix2._m7cDepart && ix2._m7cRetour > 0);
  }
  EQUIPES[61] = savedEq;
}

console.log("\n— Variante cachée M7-40 —");
{
  const { saveLeague } = await import("../src/robot.js");
  const { SUIVI_V, rowTextV } = await import("../src/suivi.js");
  const { MODEL } = await import("../src/config.js");
  const { createHash } = await import("node:crypto");
  const h = (t) => createHash("sha256").update(t).digest("hex");
  const idx = JSON.parse(await env.PRONO_CACHE.get("robot:index")) || {};
  const run = async (withV) => {
    const d = await makeD1(), E = { ...env, DB: d.DB };
    const saved = SUIVI_V["M7-40"]; if (withV) SUIVI_V["M7-40"] = { windowMatches: 40 }; else delete SUIVI_V["M7-40"]; // M7-40 non retenue : injectée pour tester le mécanisme
    const w0 = env.stats.writes;
    for (const id of [61, 94]) { await env.PRONO_CACHE.delete(`preds:${id}@2026`); await saveLeague(E, id, 2026, NOW, idx); }
    const kv = env.stats.writes - w0;
    if (saved) SUIVI_V["M7-40"] = saved; else delete SUIVI_V["M7-40"];
    const q = (t) => { try { return d.raw.prepare(`SELECT * FROM ${t} ORDER BY seq`).all(); } catch { return []; } };
    return { suivi: q("suivi"), v: q("suivi_v"), kv };
  };
  await run(false); // amorçage : une éventuelle écriture unique (cache) ne doit pas fausser la comparaison
  const A = await run(true), B = await run(false);
  check("M7-40 : journal M0 / M7 identique octet pour octet avec et sans la variante", A.suivi.length > 0 && JSON.stringify(A.suivi) === JSON.stringify(B.suivi));
  check("M7-40 : aucune écriture KV en plus", A.kv === B.kv, `${A.kv} / ${B.kv}`);
  check("M7-40 : fenêtre de production rétablie (80)", MODEL.windowMatches === 80);
  check("M7-40 : une ligne par match noté en M0 / M7, Portugal compris", A.v.length === A.suivi.length && A.v.every((r, i) => r.variante === "M7-40" && r.match === A.suivi[i].match), `${A.v.length} / ${A.suivi.length}`);
  check("M7-40 : probabilités différentes de M7 (fenêtre 40)", A.v.some((r, i) => r.p !== A.suivi[i].m7) && JSON.parse(A.v[0].infos).fenetre === 40);
  let prec = "0".repeat(64), chain = true;
  for (const r of A.v) { const c = h(rowTextV(r)); if (c !== r.contenu || r.prec !== prec || h(prec + "|" + c) !== r.empreinte) chain = false; prec = r.empreinte; }
  check("M7-40 : chaîne d'empreintes séparée et vérifiable", chain);
  check("M7-40 : rien sans la variante", B.v.length === 0);
  check("M7-40 : non retenue, aucune variante active en production", Object.keys(SUIVI_V).length === 0);
}

// Saison précédente refusée (403) en plein remplissage : revue 30 min plus tard, pas 7 jours (2. Bundesliga, 08/12/2026)
{
  const t = Date.UTC(2026, 11, 8, 8), src = [{ src: "espn:ger.2", season: 2025, kind: "history", main: false }];
  const due = (error, complete) => pickDue(src, { "espn:ger.2@2025": { updatedAt: t - 31 * 60000, error, complete } }, t).length === 1;
  check("Saison précédente refusée (403) pendant le remplissage : réessayée après 30 min", due("ESPN ger.2 [403]", false));
  check("Saison précédente en vraie erreur (400) ou déjà complète : attend toujours 7 jours", !due("ESPN ger.2 [400]", false) && !due("ESPN ger.2 [403]", true));
}
console.log(`\n${ok} réussis, ${ko} échoués`);
Date.now = realNow;
process.exit(ko ? 1 : 0);
