// ============================================================
// DUEL PRONO — Configuration centrale
// ============================================================

export const VERSION = "v7";

export const MODEL = {
  // Réglages choisis le 12/11/2026 par test sur matchs réels (test/tune.mjs : réglage sur 2024-25,
  // vérification sur 2025-26 et après). Avant : 40 matchs, 5 récents ×2, lissage 3.
  windowMatches: 80,     // tous les matchs des deux dernières saisons (au plus 80 par équipe)…
  recentMatches: 8,      // …dont les 8 plus récents…
  recentWeight: 1.5,     // …comptent une fois et demie
  priorMatches: 6,       // lissage vers la moyenne (évite les extrêmes)
  specificWeight: 0.3,   // part domicile/extérieur spécifique vs global
  defaultAvgHome: 1.45,
  defaultAvgAway: 1.15,
  minLeagueMatches: 30,
  rho: -0.08,            // correction Dixon-Coles
  // Promus (20/11/2026, accord de Kay) : une équipe absente du championnat la saison précédente est lissée vers
  // une équipe plus faible (attaque ×0,75, défense ×1,30) sur 15 matchs fictifs, au lieu d'une équipe moyenne sur 6.
  // Réglé sur 2024-25, 1res divisions seulement (test/lab/run-promus.mjs) ; gain de précision non prouvé statistiquement.
  promoted: { priorMatches: 15, attack: 0.75, defense: 1.3 },
  promotedMaxTeams: 4,   // garde-fou : au-delà, les identifiants ont sans doute changé d'une saison à l'autre → pas de correction
  // Elo des clubs mélangé au calcul (20/11/2026, accord de Kay) : 25 % d'une prévision tirée de l'écart d'Elo
  // (régression ordonnée réglée sur 2024-25) ; Brier −0,0008 / −0,0021 / −0,0006 sur 2024-25 / 2025-26 / 2026-27.
  // Championnats de clubs seulement (pas les coupes ni les sélections).
  eloMix: { alpha: 0.25, slope: 0.514, cut1: -0.904, cut2: 0.29 },
  // Coupes d'Europe : Elo commun des clubs mélangé au calcul (23-24/11/2026, accord de Kay). 40 % d'une prévision tirée de l'écart d'Elo
  // (régression ordonnée réglée sur 2024-25) ; test/lab/RESULTATS-CDC-ELO.md. Ligue des champions seulement (lg.cupElo).
  // 10/12/2026 (accord de Kay) : Elo avec décalage par championnat et rafraîchi chaque lundi (championnats compris), 60 % d'Elo,
  // loi réglée sur 2024-25 : Brier 0,5228 → 0,5087 (24-25), 0,5616 → 0,5561 (25-26), 0,5566 → 0,5292 (26-27). Avant : alpha 0,4, slope 0,5.
  cupElo: { alpha: 0.6, slope: 0.4, cut1: -0.6, cut2: 0.1, home: 60, K: 32 },
  maxGoalsCalc: 10,
  maxGoalsMatrix: 5,
  lambdaMin: 0.2,
  lambdaMax: 4.0,
  eloStart: 1500,
  eloK: 20,
  eloHomeAdv: 60,
  eloSeasonCarry: 0.8,   // entre deux saisons, l'Elo revient de 20 % vers 1500
  cupDomesticPrior: 6,   // en coupe : nb de matchs de coupe pour peser autant que le championnat
  unknownLeagueCoef: 0.72,
};

// Niveau relatif des championnats (pour comparer les équipes en coupe d'Europe)
// Ordre inspiré du classement UEFA ; 1 = Premier League.
export const LEAGUE_COEF = {
  "fd:PL": 1.0, "espn:eng.1": 1.0,
  "fd:PD": 0.96, "espn:esp.1": 0.96,
  "fd:SA": 0.94, "espn:ita.1": 0.94,
  "fd:BL1": 0.94, "espn:ger.1": 0.94,
  "fd:FL1": 0.88, "espn:fra.1": 0.88,
  "fd:PPL": 0.84, "espn:por.1": 0.84,
  "fd:DED": 0.82, "espn:ned.1": 0.82,
  "espn:bel.1": 0.78, "espn:tur.1": 0.76, "espn:sco.1": 0.72,
  // Ajoutés le 22/11/2026 pour la Ligue des champions (Bodø/Glimt, Viking, LASK, AEK, Slavia) : niveaux estimés, non testés
  "espn:nor.1": 0.70, "espn:aut.1": 0.72, "espn:gre.1": 0.70, "espn:cze.1": 0.70,
  // Coupes nationales (15/12/2026) : divisions inférieures, réglées sur 2024-25 et testées sur 2025-26 et 2026-27 (test/lab/coupes-nationales)
  "espn:esp.2": 0.6, "espn:ita.2": 0.6, "espn:eng.2": 0.6, "espn:fra.2": 0.6, "espn:eng.3": 0.442, "espn:eng.4": 0.325,
};

const FD_DOMESTIC = ["fd:PL", "fd:PD", "fd:SA", "fd:BL1", "fd:FL1", "fd:PPL", "fd:DED"];
const ESPN_DOMESTIC = ["espn:eng.1", "espn:esp.1", "espn:ita.1", "espn:ger.1", "espn:fra.1", "espn:por.1", "espn:ned.1", "espn:bel.1", "espn:tur.1", "espn:sco.1", "espn:nor.1", "espn:aut.1", "espn:gre.1", "espn:cze.1"];

// Logo officiel de chaque compétition (images ESPN, comme les logos des clubs)
const logo = (n) => `https://a.espncdn.com/i/leaguelogos/soccer/500/${n}.png`;

// leagueId (utilisé par le site) -> source de données
export const LEAGUES = {
  61: { name: "Ligue 1", logo: logo(9), country: "France", src: "fd:FL1", backup: "espn:fra.1", promus: true },
  39: { name: "Premier League", logo: logo(23), country: "Angleterre", src: "fd:PL", backup: "espn:eng.1", promus: true },
  140: { name: "LaLiga", logo: logo(15), country: "Espagne", src: "fd:PD", backup: "espn:esp.1", promus: true },
  135: { name: "Serie A", logo: logo(12), country: "Italie", src: "fd:SA", backup: "espn:ita.1", promus: true },
  78: { name: "Bundesliga", logo: logo(10), country: "Allemagne", src: "fd:BL1", backup: "espn:ger.1", promus: true },
  94: { name: "Liga Portugal", logo: logo(14), country: "Portugal", src: "fd:PPL", backup: "espn:por.1", promus: true },
  88: { name: "Eredivisie", logo: logo(11), country: "Pays-Bas", src: "fd:DED", backup: "espn:ned.1", promus: true },
  40: { name: "Championship", logo: logo(24), country: "Angleterre", src: "fd:ELC", backup: "espn:eng.2" },
  // 11/12/2026 (accord de Kay) : promus activés, meilleurs sur les 3 saisons rejouées (Brier 0,6173 → 0,6142 / 0,5974 → 0,5971 / 0,6040 → 0,6035). Hors suivi.
  71: { name: "Brasileirão", logo: logo(85), country: "Brésil", src: "fd:BSA", backup: "espn:bra.1", promus: true },
  // domesticEspn : championnats ESPN dont les équipes jouent aussi la Ligue des champions mais n'existent pas chez football-data
  // (Turquie, Belgique, Écosse, Norvège, Autriche, Grèce, Tchéquie). Leurs forces sont retrouvées par la correspondance d'identifiants football-data -> ESPN (compos.js).
  2: { name: "Ligue des champions", logo: logo(2), country: "Europe", src: "fd:CL", backup: "espn:uefa.champions", cup: true, coefPower: 1.5, cupElo: true, domestic: FD_DOMESTIC, domesticEspn: ["espn:tur.1", "espn:bel.1", "espn:sco.1", "espn:nor.1", "espn:aut.1", "espn:gre.1", "espn:cze.1"] },
  // Arabie saoudite : ESPN (ksa.1) donne matchs, logos des clubs et direct ; 2 saisons d'historique vérifiées le 19/11/2026
  307: { name: "Saudi Pro League", logo: logo(2488), country: "Arabie saoudite", src: "espn:ksa.1" },
  // Italie, 2e division : ESPN (ita.2), matchs et logos vérifiés le 19/11/2026
  // 11/12/2026 (accord de Kay) : réglage propre, meilleur sur les 3 saisons rejouées (Brier 0,6550 → 0,6541 / 0,6260 → 0,6222 / 0,6600 → 0,6501 ; test/lab/RESULTATS-BELGIQUE.md)
  136: { name: "Serie B", logo: logo(99), country: "Italie", src: "espn:ita.2", tune: { eloAlpha: 0.55, priorMatches: 10, recentWeight: 1 } },
  // Allemagne et Espagne, 2es divisions : ESPN (ger.2, esp.2), matchs, saisons 2025-26 / 2026-27 et logos vérifiés le 07/12/2026.
  // Moteur inchangé (pas de promus, pas de corners : ces deux championnats n'entrent ni dans le suivi M0/M7C ni dans ses empreintes)
  // 11/12/2026 (accord de Kay) : promus seuls (les relégués de Bundesliga, lus dans fd:BL1, ne sont pas affaiblis) + réglage propre ;
  // Brier 0,6527 → 0,6463 / 0,6331 → 0,6297 / 0,6257 → 0,6169 (bookmakers 26-27 : 0,6215)
  79: { name: "2. Bundesliga", logo: logo(97), country: "Allemagne", src: "espn:ger.2", promus: true, promusTop: "fd:BL1", tune: { priorMatches: 10, recentWeight: 1 } },
  // 11/12/2026 (accord de Kay) : réglage propre ; Brier 0,6254 → 0,6217 / 0,6361 → 0,6316 / 0,6119 → 0,6100
  141: { name: "LaLiga 2", logo: logo(107), country: "Espagne", src: "espn:esp.2", tune: { eloAlpha: 0.55, priorMatches: 10, recentWeight: 1 } },
  62: { name: "Ligue 2", logo: logo(96), country: "France", src: "espn:fra.2" },
  // 11/12/2026 (accord de Kay) : Elo commun « euro » (C1 + C3 + C4), Brier 0,5976 → 0,5828 / 0,5909 → 0,5623 / 0,5888 → 0,5586 (test/lab/RESULTATS-CDC-ELO.md)
  3: { name: "Europa League", logo: logo(2310), country: "Europe", src: "espn:uefa.europa", cup: true, cupElo: "euro", domestic: ESPN_DOMESTIC },
  // 11/12/2026 : idem, Brier 0,5846 → 0,5676 / 0,6150 → 0,5871 / 0,5939 → 0,5391
  848: { name: "Conference League", logo: logo(20296), country: "Europe", src: "espn:uefa.europa.conf", cup: true, cupElo: "euro", domestic: ESPN_DOMESTIC },
  // Coupes nationales (15/12/2026, test/lab/coupes-nationales/RESULTATS.md) : force de chaque club tirée de son championnat (même
  // identifiants ESPN), moyenne de buts fixe (cupAvg), niveau des clubs sans championnat suivi (unknownCoef), probabilités rapprochées
  // de 15 % d'une issue neutre (cupShrink : sans cela, favoris annoncés à 81 % pour 73 % de victoires). Un match n'est publié que
  // si au moins un des deux clubs a un championnat suivi (needDomestic) : entre deux petits clubs, le moteur ne fait pas mieux qu'au hasard.
  143: { name: "Coupe du Roi", logo: logo(80), country: "Espagne", src: "espn:esp.copa_del_rey", sc: "copa-del-rey", cup: true, domestic: ["espn:esp.1", "espn:esp.2"], unknownCoef: 0.35, cupAvg: [1.4, 1.15], cupShrink: 0.15, needDomestic: true },
  137: { name: "Coupe d'Italie", logo: logo(2192), country: "Italie", src: "espn:ita.coppa_italia", sc: "coppa-italia", cup: true, domestic: ["espn:ita.1", "espn:ita.2"], unknownCoef: 0.25, cupAvg: [1.4, 1.15], cupShrink: 0.15, needDomestic: true },
  45: { name: "FA Cup", logo: logo(40), country: "Angleterre", src: "espn:eng.fa", sc: "fa-cup", cup: true, domestic: ["espn:eng.1", "espn:eng.2", "espn:eng.3", "espn:eng.4"], unknownCoef: 0.25, cupAvg: [1.4, 1.15], cupShrink: 0.15, needDomestic: true },
  // Coupe de France (17/12/2026, test/lab/coupes-nationales/RESULTATS.md) : clubs de Ligue 1 et Ligue 2 jugés sur leur championnat ;
  // clubs de National et amateurs à 0,45 (réglé sur 2024-25 : Brier 0,586 contre 0,641 ; testé sur 2025-26 et 2026-27 : 0,510 contre 0,603, 85 matchs).
  66: { name: "Coupe de France", logo: logo(182), country: "France", src: "espn:fra.coupe_de_france", sc: "coupe-de-france", cup: true, domestic: ["espn:fra.1", "espn:fra.2"], unknownCoef: 0.45, cupAvg: [1.4, 1.15], cupShrink: 0, needDomestic: true }, // 22/12/2026 : sans prudence (accord de Kay), test/lab/coupes-nationales/RESULTATS.md
  // Coupes nationales : écussons des petits clubs absents chez ESPN, pris chez SportScore (sc), club par club (clublogos.js)
  // League Cup (15/12/2026) : mêmes réglages que la FA Cup. Les premiers tours (août-septembre) ne sont pas publiés (cupFromMonth) :
  // en début de saison, les championnats ont trop peu de matchs et le moteur fait moins bien qu'au hasard (Brier 0,674 contre 0,637).
  // D'octobre à la finale : Brier 0,5736 contre 0,6055 (43 matchs, 2024-25 à 2026-27).
  48: { name: "League Cup", logo: logo(41), country: "Angleterre", src: "espn:eng.league_cup", cup: true, domestic: ["espn:eng.1", "espn:eng.2", "espn:eng.3", "espn:eng.4"], unknownCoef: 0.25, cupAvg: [1.4, 1.15], cupShrink: 0.15, needDomestic: true, cupFromMonth: 10 },
  5: { name: "Ligue des Nations", logo: logo(2395), country: "Europe", src: "espn:uefa.nations", cup: true, national: true },
  15: { name: "Coupe du monde", logo: logo(4), country: "Monde", src: "fd:WC", cup: true, national: true, robot: false },
  // SportAPI (sportapi.ai) : la clé « sp:<id> » est l'identifiant de la compétition chez SportAPI
  // espn : même compétition chez ESPN (cartons, fautes, hors-jeu et corners des face-à-face, h2hstats.js)
  // sc : compétition SportScore (sportscore.com) qui donne le score en direct ; live : compétition ESPN qui donne le score en direct (ESPN suit la Turquie, pas la Belgique, l'Écosse ni la CAN → SportAPI)
  203: { name: "Süper Lig", logo: logo(18), country: "Turquie", src: "sp:16", live: "espn:tur.1", logosc: ["turkish-super-league", "super-lig", "turkish-super-lig", "trendyol-super-lig", "turkey-super-lig"] },
  // 10/12/2026 (demande de Kay, 33 % de justes) : correction des promus (Lommel, Courtrai, Beveren), meilleure sur les 3 saisons rejouées
  // (Brier 0,6065 → 0,6041 en 24-25, 0,6287 → 0,6272 en 25-26, 0,5627 → 0,5578 en 26-27 ; test/lab/RESULTATS-BELGIQUE.md). Hors suivi M0/M7C.
  144: { name: "Pro League", logo: logo(6), country: "Belgique", src: "sp:5", sc: "belgian-pro-league", espn: "espn:bel.1", promus: true },
  179: { name: "Scottish Premiership", logo: logo(45), country: "Écosse", src: "sp:88", sc: "scottish-premiership", espn: "espn:sco.1" },
  // CAN : qualifications (72) et phase finale (123) réunies ; sélections notées par l'Elo des sélections
  6: { name: "Qualifications CAN", logo: logo(76), country: "Afrique", src: "sp:72+123", sc: "caf-africa-cup-of-nations", cup: true, national: true },
  4: { name: "Euro", logo: logo(74), country: "Europe", src: "fd:EC", cup: true, national: true, robot: false },
};

export function currentSeason(now = new Date()) {
  return now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}

// Toutes les sources que le robot entretient, avec la saison et la priorité
export function robotSources(season) {
  const list = new Map();
  // main : source principale d'une compétition affichée (chargée avant les sources de secours)
  const add = (src, s, kind, main = false) => { const k = `${src}@${s}`; if (!list.has(k)) list.set(k, { src, season: s, kind, main }); else if (main) list.get(k).main = true; };
  for (const lg of Object.values(LEAGUES)) {
    if (lg.robot === false) continue;
    add(lg.src, season, "live", true);
    if (!lg.cup) add(lg.src, season - 1, "history"); // saison précédente : Elo + forces + face-à-face
    if (lg.backup) add(lg.backup, season, "live");   // source de secours (ESPN) si football-data tombe
  }
  for (const d of ESPN_DOMESTIC) add(d, season, "live");
  // championnats utilisés par une coupe (coupes nationales : 2e à 4e divisions anglaises, etc.)
  // quiet : seulement pour la force des clubs en coupe, jamais affichés → relus toutes les 6 h, jamais en urgence (pas de direct)
  for (const lg of Object.values(LEAGUES)) if (lg.robot !== false) for (const d of lg.domestic || []) if (!list.has(`${d}@${season}`)) { add(d, season, "live"); list.get(`${d}@${season}`).quiet = true; }
  return [...list.values()];
}

// Ligues dont le calcul dépend d'une source (pour recalculer après une mise à jour)
export function leaguesUsing(src) {
  return Object.entries(LEAGUES)
    .filter(([, lg]) => lg.robot !== false && (lg.src === src || lg.backup === src || (lg.domestic || []).includes(src) || (lg.domesticEspn || []).includes(src)))
    .map(([id]) => Number(id));
}

// Bascule sur la source de secours si la principale est en erreur depuis plus de 12 h
export const BACKUP_AFTER_MS = 12 * 3600000;
