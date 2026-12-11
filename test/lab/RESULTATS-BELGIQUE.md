# Pro League belge : contrôle du 10/12/2026 (demande de Kay : « 33 % de pronostics justes »)

**En ligne (Verdict)** : 18 matchs (20-29/11/2026), 6 justes (33 %), Brier 0,643.
**Bookmakers sur ces 18 matchs** (cotes moyennes football-data.co.uk) : 10 justes (56 %), Brier 0,571.
Écarts principaux : Lommel à domicile (moteur 44-50 %, marché 30-35 %, perdu deux fois), Antwerp – Anderlecht, Westerlo – La Louvière.

**Rejeu du moteur** (`belgique/bt.mjs`, CSV football-data.co.uk dans `belgique/data/`) :
24-25 : 304 matchs, moteur 0,6065 (51 %), bookmakers 0,5904 (52 %)
25-26 : 311 matchs, moteur 0,6287 (45 %), bookmakers 0,6109 (47 %)
26-27 : 117 matchs, moteur 0,5627 (61 %), bookmakers 0,5387 (62 %)

**Correctif adopté (accord de Kay, 10/12/2026 23:52)** : correction des promus (Lommel, Courtrai, Beveren en 26-27).
Brier : 0,6065 → 0,6041 (24-25), 0,6287 → 0,6272 (25-26), 0,5627 → 0,5578 (26-27) (`belgique/promus.mjs`).
Non retenu : part d'Elo 0,4 / 0,55 / 0,7 (gain ≤ 0,001). Turquie, Écosse : promus pas meilleurs sur toutes les saisons.
Belgique hors suivi M0/M7C : évaluation intacte.

## Autres championnats hors évaluation (11/12/2026, accord de Kay pour publier si meilleur sur chaque saison)
Même test des promus (`belgique/promus-autres.mjs <code>`), règle : meilleur sur les 3 saisons, sinon rien.
- **Brasileirão (BRA) : retenu.** 0,6173 → 0,6142 (2024), 0,5974 → 0,5971 (2025), 0,6040 → 0,6035 (2026).
- Süper Lig (T1) : non retenu (pire en 24-25 et 26-27). Scottish Premiership (SC0) : non retenu (pire en 24-25 et 26-27).
- 2. Bundesliga, Serie B, LaLiga 2 : aucun effet (6 nouveaux clubs par saison, promus + relégués : au-delà du garde-fou de 4, la correction ne s'applique pas).
- Saudi Pro League : pas de cotes historiques disponibles, non testé.

## 2es divisions (11/12/2026, accord de Kay) : réglages propres (`belgique/div2.mjs`, `belgique/combo.mjs`)
Leviers testés un par un (part d'Elo 40/55 %, lissage 3/10, récents ×1/×2, promus sans relégués), puis combinés ; retenu seulement si meilleur sur les 3 saisons.
- **Serie B** : Elo 55 %, lissage 10, récents ×1 : 0,6550 → 0,6541 / 0,6260 → 0,6222 / 0,6600 → 0,6501 (bookmakers 26-27 : 0,6421).
- **LaLiga 2** : idem : 0,6254 → 0,6217 / 0,6361 → 0,6316 / 0,6119 → 0,6100 (bookmakers 26-27 : 0,5916).
- **2. Bundesliga** : promus seuls (relégués de Bundesliga reconnus par leur nom dans fd:BL1 de la saison précédente) + lissage 10 + récents ×1 :
  0,6527 → 0,6463 / 0,6331 → 0,6297 / 0,6257 → 0,6169 (bookmakers 26-27 : 0,6215, battus).
Non retenu : Elo 55 % en 2. Bundesliga (pire), promus sans relégués en Serie B (pire en 24-25) et LaLiga 2 (pire en 26-27).
Moteur : `lg.tune` (priorMatches, recentWeight, eloAlpha) et `lg.promusTop` ; MODEL inchangé, empreinte du suivi intacte.
