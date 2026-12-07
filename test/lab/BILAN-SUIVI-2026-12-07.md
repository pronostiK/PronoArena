# Bilan du suivi n° 2 (en retard), 7/12/2026

Le bilan du 30/11 n'a pas été produit à temps. Celui-ci couvre tout ce qui manquait, sans rien changer à la méthode.
- Script : `test/lab/bilan-suivi.mjs`. Nouveauté : l'option REGLAGES sépare les deux suivis selon l'empreinte des réglages.
- Scores : ceux du robot, contrôlés avec l'historique football-data.co.uk (mis à jour le 6/12).
- Journal : 3 752 lignes, chaîne d'empreintes intacte, 103 sceaux GitHub vérifiés. **Aucun incident.**

Brier : plus c'est bas, mieux c'est. Écart M7 − M0 négatif = M7 meilleur.

## 1. Suivi M0/M7 (clos) : matchs du 21/11 au 25/11 19:50 UTC

| Mesure | M0 | M7 | Écart |
|---|---|---|---|
| Brier (81 matchs) | 0,5902 | 0,5845 | −0,0056 (IC 95 % −0,0151 ; +0,0082) |
| Log loss | 0,9899 | 0,9837 | −0,0062 |
| M7 meilleur que M0 | | | 49 matchs sur 81 |

- Aucun ancrage tardif, aucun match exclu. 80 scores contrôlés, 0 désaccord.
- Ce suivi est terminé : il comprend les 65 matchs du bilan 1 et 16 matchs du 23 au 25/11.

## 2. Suivi M0/M7C : matchs depuis le 25/11 19:50 UTC (jusqu'au 6/12)

| Mesure | M0 | M7C | Écart |
|---|---|---|---|
| Brier (172 matchs) | 0,6397 | 0,6332 | −0,0065 (IC 95 % −0,0164 ; +0,0040) |
| Log loss | 1,0630 | 1,0517 | −0,0113 |
| M7C meilleur que M0 | | | 95 matchs sur 172 |

- 1 match exclu : pas de résultat (reporté ou annulé). 169 scores contrôlés, 0 désaccord. Aucun ancrage tardif.
- Sans les 3 matchs non affichés : −0,0070 (169 matchs).

Par championnat (écart M7C − M0 ; trop peu de matchs pour conclure) :

| Championnat | Matchs | Écart |
|---|---|---|
| Premier League | 30 | +0,0083 |
| Championship | 25 | −0,0092 |
| Ligue 1 | 18 | +0,0167 |
| Ligue 2 | 8 | −0,0119 |
| Bundesliga (à part) | 18 | −0,0314 |
| Eredivisie | 17 | −0,0318 |
| Serie A | 18 | +0,0088 |
| Liga | 21 | −0,0030 |
| Portugal (à part, sans corners) | 17 | −0,0191 |

## 3. M7X (non affiché), comparé à M7C sur les mêmes matchs

- Base : 105 matchs des 5 grands championnats depuis le départ M7C.
- Chaque match est jugé sur la dernière ligne M7X (réglages 93726f9a…) écrite avant le coup d'envoi.
- Brier : M7X 0,6257, M7C 0,6274, M0 0,6267. M7X est meilleur que M7C sur 50 matchs.
- Écart M7X − M7C par championnat :
  - Liga : −0,0117 ;
  - Bundesliga : −0,0071 ;
  - Ligue 1 : +0,0008 ;
  - Serie A : +0,0028 ;
  - Premier League : +0,0044.

## Lecture

- M7 puis M7C font mieux que M0 dans les deux périodes, du même ordre (environ −0,006).
- **Ce n'est pas encore une preuve.** L'intervalle contient encore 0, et il faut beaucoup plus de matchs. Le critère reste fixé en fin de saison.
- Les deux suivis ne sont jamais additionnés.
- Moteur et réglages inchangés depuis le 25/11.
