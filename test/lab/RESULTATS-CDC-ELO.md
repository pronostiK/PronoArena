# Elo commun en Ligue des champions (rev 15)

Principe : Elo unique calculé sur matchs nationaux + Ligue des champions, mélangé (α = 0,4) aux probabilités Poisson.
Seed statique au 04/11/2026 (src/elo-cup-seed.js), mis à jour ensuite par les matchs de C1 seulement.

## Backtest (420 matchs réels de C1, Brier, plus bas = mieux)
| Saison | Sans Elo | Avec Elo α=0,4 |
|---|---|---|
| 24-25 (réglage) | 0,5211 | 0,5195 |
| 25-26 (hors réglage) | 0,5635 | 0,5581 |
| 26-27 (hors réglage) | 0,5602 | 0,5259 |

Écart moyen au marché sur les 10 matchs du 24-25/11 : 8,6 → 7,6 points.

## Limites connues
- Galatasaray et Sabah s'éloignent du marché ; Real Madrid ne bouge presque pas.
- Seed figé : les matchs nationaux ne mettent pas l'Elo à jour (seuls les matchs de C1 le font).
- Rafraîchir le seed : test/lab/cdc-elo/mkseed.mjs.

## Révision du 10/12/2026 (accord de Kay) : décalage par championnat + Elo rafraîchi
Constat : en réel, la C1 faisait 0,640 de Brier (36 matchs des 24-25/11 et 8-9/12, 47 % justes), loin du test (0,53). Deux causes :
1. **Seed figé** au 04/11 : les matchs de championnat n'entraient plus dans l'Elo (seuls ceux de C1 le mettaient à jour), alors que le test, lui, les comptait.
2. **Pas de décalage entre championnats** : tous les clubs partaient de 1500, les championnats n'étant reliés que par quelques matchs européens.
   Résultat : Viking 1735 et Bodø/Glimt 1730 devant Manchester City (1716), Porto (1814) devant le Bayern (1780).

Correctif : un club démarre à 1500 + S × ln(coef de son championnat) (Premier League = 1 ; club sans championnat chez nous : coef 0,62), S = 900 ;
part d'Elo 0,6 ; loi Elo → probabilités réglée sur 2024-25 seulement (s 0,4, c1 −0,6, c2 0,1). Script : `cdc-elo/decalage.mjs`.

| Saison (Brier, plus bas = mieux) | Avant (S = 0, α = 0,4) | Après (S = 900, α = 0,6) |
|---|---|---|
| 24-25 (réglage) | 0,5228 | 0,5087 |
| 25-26 (hors réglage) | 0,5616 | 0,5561 |
| 26-27 (hors réglage) | 0,5566 | 0,5292 |

Rejeu des 36 matchs vus sur le site (24-25/11, 8-9/12) : en ligne (seed figé) 0,6467 et 47 % justes ; après correctif 0,6248 et 50 %.
Le calcul Poisson seul faisait 0,6200 sur ces 36 matchs (échantillon trop petit pour conclure ; sur les 3 saisons, le correctif est meilleur partout).
Nuls annoncés / observés (après) : 16,6 / 13,7 % (24-25), 17,2 / 18,0 % (25-26), 16,8 / 17,8 % (26-27).
Arsenal – Real Madrid (9/12) : 47 % Arsenal en ligne, 49 % après correctif ; les cotes du marché donnaient ≈ 46 / 18 / 36 (Arsenal à domicile favori aussi).

Nouveau seed (65 clubs, au 09/12/2026) : Barcelone 1818, Real 1809, PSG 1804, Arsenal 1758, Bayern 1687, City 1668… Bodø 1486, Viking 1457.
Rafraîchir : dans `cdc-elo/`, lien `src` → `../../../src`, CSV football-data.co.uk dans `data/`, puis `node fetch_cl.mjs && node mkseed.mjs`
(contrôles intégrés : rien n'est écrit si un club de la C1 en cours n'a pas de note). Le robot recalcule la C1 dès que `asOf` du seed change (`index._cupEloAsOf`).

## Europa League et Conference League (11/12/2026, accord de Kay)
Avant : aucun Elo (modèle de buts seul). Seed séparé « euro » (`EURO=1 node mkseed.mjs`) : Elo commun nourri par la C1, l'Europa League,
la Conference League et 5 championnats de plus (Danemark, Suisse, Pologne, Roumanie, Suède, coef 0,62-0,70), décalage S = 900.
Mêmes réglages que la C1 (60 % d'Elo, loi s 0,4 / c1 −0,6 / c2 0,1). Évaluation : `COMP=el|uecl EURO=1 node evalcup.mjs` (dossier w_euro du 11/12).

| Brier (justes) | 24-25 | 25-26 | 26-27 |
|---|---|---|---|
| Europa League avant | 0,5976 (56 %) | 0,5909 (52 %) | 0,5888 (57 %) |
| Europa League après | 0,5828 (56 %) | 0,5623 (58 %) | 0,5586 (57 %) |
| Conference League avant | 0,5846 (54 %) | 0,6150 (51 %) | 0,5939 (51 %) |
| Conference League après | 0,5676 (57 %) | 0,5871 (53 %) | 0,5391 (54 %) |

La C1 garde son propre seed : avec le seed euro elle aurait été moins bonne en 24-25 (0,5116 contre 0,5087).
ESPN : les coupes jouées le jeudi n'étaient pas relevées par `fetch_cl.mjs` (mardi et mercredi seulement) ; jeudi ajouté.
Seed euro au 10/12/2026 : 174 clubs (Barcelone 1816, Real 1803, PSG 1799, Arsenal 1766… Aston Villa 1637, Betis 1595, Roma 1600).
