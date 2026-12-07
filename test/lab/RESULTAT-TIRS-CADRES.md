# Tirs cadrés par-dessus M7C — test hors ligne (7/12/2026)

Demandé par Kay. **Rien n'a été mis en ligne, le moteur n'a pas bougé** (évaluation M0/M7C en cours).

## Comment
- Script : `test/lab/run-tirs-cadres.mjs`, lancé sur GitHub (`.github/workflows/test-tirs-cadres.yml`, exécution 47779002586, commit af59ada).
- Matchs jugés : 7 437 matchs, 9 championnats, août 2024 → 19/11/2026 (aucun match du suivi). Référence = M7C (promus + Elo 25 % + corners 30 %, corners complets) : Brier 0,5963, identique à l'audit du 20/11 (écart avec le calcul de production = 0).
- Tirs cadrés : fichiers football-data.co.uk (même source que les corners). Liaison par championnat + date + noms d'équipes + score : **100 % des matchs reliés** (1 seul manquant sur 7 437 jugés : Bundesliga 2024-25), 0 score différent. Pas le défaut de liaison « par jours joués ».
- Méthode : comme les corners, les tirs cadrés sont convertis en « buts » (rapport buts / tirs cadrés du championnat) et mêlés aux buts dans le calcul des forces. 5 variantes fixées avant le calcul :
  T10 / T20 / T30 / T40 = 10 à 40 % de tirs cadrés (corners gardés à 30 %), REMPL = tirs cadrés à la place des corners.

## Résultat (Brier, négatif = mieux ; entre crochets : marge d'erreur à 95 %)
| Variante | Total | 2024-25 | 2025-26 | 2026-27 (début) |
|---|---|---|---|---|
| T10 | −0,0003 [−0,0005 ; −0,0001] | −0,0003 | −0,0004 | −0,0001 |
| **T20** | **−0,0005 [−0,0009 ; −0,0001]** | −0,0004 | −0,0007 | −0,0002 |
| T30 | −0,0006 [−0,0012 ; 0,0000] | −0,0004 | −0,0009 | −0,0002 |
| T40 | −0,0006 [−0,0013 ; +0,0002] | −0,0004 | −0,0010 | 0,0000 |
| REMPL | −0,0002 [−0,0007 ; +0,0004] | −0,0004 | −0,0001 | +0,0003 |

Log loss : même sens (T20 −0,0006 [−0,0012 ; −0,0001]).

Par championnat, T20 (total puis 2024 / 2025 / 2026) :
- Mieux : Pays-Bas −0,0013, Ligue 2 −0,0012 (3 saisons sur 3), Bundesliga −0,0011, Championship −0,0010 (3/3), Premier League −0,0007.
- Mitigé : Ligue 1 −0,0004 (pire en 2024-25 : +0,0018, mieux ensuite).
- Neutre : Liga +0,0002.
- **Pire : Serie A +0,0006 (+0,0044 sur le début de saison), Portugal +0,0003.**

## Ce que ça veut dire
- Petit gain, **dans le même sens sur les 3 saisons** et 6 championnats sur 9 : il passe la règle de Kay (« ne pas écarter un petit gain stable »).
- Plus petit que les xG (M7X : −0,0013) : les corners captent déjà une partie de l'information des tirs.
- Au-delà de 20 % le gain n'augmente presque plus et la marge d'erreur touche zéro : **T20 est le meilleur compromis**.
- Remplacer les corners par les tirs cadrés n'apporte rien (REMPL) : les deux s'ajoutent.
- Coût en production : nul en appels (colonnes HST/AST du même fichier que les corners, même liaison stricte M7C).
- Prudence : 5 variantes × 9 championnats = beaucoup d'essais ; retirer Serie A et Portugal après coup serait choisir les bons résultats (biais de sélection), donc à ne pas faire sans preuve future.

## Proposition (Kay décide)
Ajouter **T20 partout** comme variante **cachée** (enregistrée, non affichée) dans le suivi, avec les autres variantes prévues après la validation de M7C. Rien ne change sur le site.
