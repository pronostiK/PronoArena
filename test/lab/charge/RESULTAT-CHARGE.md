# Charge du robot : ajout de la 2. Bundesliga et de LaLiga 2 (07/12/2026)

Script : `node test/lab/charge/charge-robot.mjs <sources par passage> [sans-nouvelles]` (variable `ESPN=<appels par passage>`).
Monde simulé (`test/sim.mjs`) : remplissage complet depuis zéro, puis 3 jours de croisière (432 passages de 10 min).
« Attente » = temps entre deux mises à jour réussies d'une source principale (championnat affiché).

| Réglage | Sources | Remplissage | Pire attente | Attente moyenne | ESPN/jour | Face-à-face (appels/jour) | Écritures KV/jour | Reports budget/jour |
|---|---|---|---|---|---|---|---|---|
| Aujourd'hui (3 par passage, ESPN 30) | 52 | 72,3 h | 8,3 h | 1,4 h | 2 451 | 99 | 449 | 30 |
| + 2 ligues, sans rien changer | 56 | 96,3 h | 8,8 h | 1,5 h | 2 527 | 104 | 462 | 36 |
| + 2 ligues, 4 par passage, ESPN 30 | 56 | 81,8 h | 7,7 h | 1,3 h | 3 013 | 82 | 449 | 52 |
| **+ 2 ligues, 4 par passage, ESPN 34 (retenu)** | 56 | **70,2 h** | **6,8 h** | **1,3 h** | 3 194 | **110** | 464 | **17** |

Choix : 4 sources et 34 appels ESPN par passage. Tout est au moins aussi bon qu'aujourd'hui (pire attente 8,3 h → 6,8 h,
chiffres des face-à-face 99 → 110 appels/jour). Prix : +30 % d'appels ESPN par jour (+4 par passage).
Risque : ESPN a déjà refusé des appels une fois (10/11/2026, cause non prouvée). La pause automatique (30 min → 4 h) reste en place ;
si des refus reviennent (/status → espn), remettre `ESPN_BUDGET` à 30 dans `src/sources.js`.

Limites Cloudflare (Workers Paid, doc vérifiée le 07/12/2026) : 10 000 appels sortants par exécution (gratuit : 50),
KV 1 million d'écritures par mois inclus (≈ 14 000 utilisées), aucun coût en plus prévu.

Moteur et suivi : aucun réglage du moteur modifié. Les deux ligues ne sont ni dans `SUIVI_LEAGUES` ni dans les corners ni les promus.
Empreinte des réglages du suivi recalculée : `b1c31e33…` (identique à M0/M7C).
En réel, seules les 4 nouvelles sources (2 ligues × 2 saisons) sont à remplir : environ 1 200 appels ESPN (1 par jour de match), donc quelques heures.
