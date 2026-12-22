# Coupes nationales : Coupe du Roi (143), Coupe d'Italie (137), FA Cup (45) — 15/12/2026

Source : ESPN (esp.copa_del_rey, ita.coppa_italia, eng.fa), lue jour par jour. Modèle « coupe » existant
(force en coupe mélangée avec la force en championnat × LEAGUE_COEF), plus trois réglages propres à ces coupes :
- moyenne de buts fixe `cupAvg` [1,4 ; 1,15] (trop peu de matchs par saison pour l'estimer) ;
- `cupShrink` 0,15 vers 37,5 / 25 / 37,5 (sans lui : favoris annoncés à 81 %, gagnés à 73 %) ;
- `unknownCoef` pour les petits clubs sans championnat suivi (0,35 Espagne, 0,25 Italie et Angleterre),
  coefficients de LaLiga 2, Serie B, Championship, League One, League Two dans LEAGUE_COEF.

Réglé sur 2024-25, testé sur 2025-26 et 2026-27 (jamais vus pendant le réglage).
Score de Brier (plus bas = mieux) contre une base naïve (fréquences 1N2 de la saison d'avant).
Prolongation et tirs au but comptent comme un nul (résultat à 90 minutes).

| Coupe | Saisons | Matchs | Moteur | Naïf | Issue la plus probable juste |
|---|---|---|---|---|---|
| Coupe du Roi | 2024 (réglage) | 98 | 0,4962 | 0,5314 | 65 % |
| Coupe du Roi | test | 162 | 0,5373 | 0,5566 | 61 % |
| Coupe d'Italie | 2024 (réglage) | 25 | 0,5334 | 0,5824 | 60 % |
| Coupe d'Italie | test | 36 | 0,5812 | 0,6371 | 53 % |
| FA Cup | 2024 (réglage) | 119 | 0,6006 | 0,6581 | 53 % |
| FA Cup | test | 168 | 0,5628 | 0,6401 | 60 % |

Calibration sur les saisons de test : favoris annoncés à 70 % ou plus → 77 % annoncé, 76 % réel.

Matchs non publiés : ceux où aucune des deux équipes n'a de championnat suivi (deux petits clubs).
Les championnats existants ne changent pas (aucun réglage global du moteur touché).

Charge robot (simulateur) : ESPN ~3360 → ~3505 appels par jour (+4 %), 56 → 61 sources.
Les championnats ajoutés pour la force des clubs (LaLiga 2, Serie B, Championship, League One, League Two
quand absents) sont « quiet » : relus toutes les 6 h, jamais affichés. Premier remplissage en production :
~840 appels ESPN, étalés par le robot (compos en pause quelques heures).

Scripts : fetch.mjs (données ESPN), bt/grid*/calib/shrink/final.mjs (tests), preview.mjs (matchs réels de la semaine).
Aperçu navigateur : test/coupes-preview.mjs (FR/EN, téléphone/PC) — 49 vérifications OK.

## Coupe de France (17/12/2026)
Domestiques : Ligue 1 (0,88, valeur du moteur) et Ligue 2 (0,6). Clubs de National et amateurs (`unknownCoef`) : réglé sur 2024-25.

| unknownCoef | 2024-25 (réglage, 54 matchs) | 2025-26 + 2026-27 (test, 85 matchs) |
|---|---|---|
| 0,35 | 0,6185 | 0,4804 |
| **0,45 (retenu)** | **0,5861** | **0,5095** |
| 0,55 | 0,5801 | 0,5571 |
| Brier naïf | 0,6413 | 0,6026 |

0,55 est à peine meilleur sur 2024-25 mais nettement moins bon ensuite : 0,45 retenu (meilleur que le naïf sur les deux périodes).
Favoris (toutes saisons publiées) : annoncés 59 % → 67 % de victoires ; 75 % → 93 % (14 matchs) : prudent, jamais trop sûr de lui.
124 matchs entre deux clubs non suivis : non publiés (needDomestic).

## Coupe de France : test de la prudence (cupShrink), 22/12/2026
Demandé par Kay le 20/12 après le rapport de Gervais. Script : `prudence-cdf.mjs <raw> <src> <dossier>`. Le backtest reproduit la production (32es de finale : Brier 0,4465, Verdict 0,446).

| Réglage | 2024-25 (réglage, 54) | 2025 → déc. 2026 (test, 85) | 32es de finale 19-21/12 (nouveaux, 23) | Favoris annoncés 70 % et plus |
|---|---|---|---|---|
| prudence 0,15 (actuel) | **0,5861** | 0,5095 | 0,4465 | 21 matchs : 76 % annoncé → 95 % gagnés |
| sans prudence (0) | 0,5895 | **0,5004** | **0,4353** | 34 matchs : 79 % → 82 % |
| Ligue 2 à 0,5 (prudence 0,15 / 0) | 0,5831 / 0,5864 | 0,5332 / 0,5277 | 0,4544 / 0,4446 | — |

Sans prudence vs actuel, sur les 108 matchs 2025 → déc. 2026 : −0,0095 de Brier, intervalle à 95 % [−0,0172 ; −0,0016] (4 000 tirages). Moins bon seulement sur la saison de réglage (+0,0034).
Ligue 2 moins forte (0,5 ou 0,45) : moins bon partout → coefficient 0,6 gardé. Lyon – Nancy (44 / 33 / 23) a fini 1-1 à 90 minutes.
Recommandation : cupShrink 0 pour la Coupe de France seulement (les autres coupes gardent 0,15). **Accord de Kay le 22/12/2026 : appliqué en production.**
