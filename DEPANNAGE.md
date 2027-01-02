# Dossier de dépannage Duel Prono

_Rédigé le 2 janvier 2027 par Claude, pour Gervais et Parrain (Kay). Complété le même jour après relecture de Gervais (accès, alerte, sauvegarde, crédit du chat)._

À qui il sert : à toute personne, humaine ou IA, qui doit réparer duelprono.com sans Claude.
Règle d'or : **le site tourne tout seul.** On n'intervient que s'il casse. Dans le doute, on ne touche à rien, et on regarde d'abord la page d'état (section 0).

La note technique complète et datée du projet est le fichier `PASSATION.md`, dans le même dépôt. Ce dossier-ci est le mode d'emploi court pour dépanner.

---

## 0. Le premier réflexe : la page d'état

Avant tout, ouvrir : **https://api.duelprono.com/status**

C'est un texte JSON, lisible dans un navigateur. Il dit :
- `dernierPassage.date` : l'heure du dernier passage du robot (en UTC, soit l'heure de Paris moins 1 h en hiver, moins 2 h en été). **Il doit dater de moins de 15 minutes.**
- `dernierPassage.rapport` : ce que le robot a fait à ce passage.
- `sources` : chaque source de données, avec `etat` (« à jour » est normal) et `derniereMiseAJour`.
- `espn` : si ESPN a refusé des appels, le robot fait une pause (30 min, puis 1 h, 2 h, 4 h au maximum). C'est voulu.

Trois contrôles rapides, dans cet ordre :
1. https://duelprono.com s'ouvre-t-il ? (le site)
2. https://api.duelprono.com/status répond-il, avec un passage de moins de 15 min ? (le moteur et le robot)
3. https://api.duelprono.com/upcoming renvoie-t-il des matchs ? (les données)

---

## 1. Le site en général

**Ce qu'il fait** : il affiche, pour les matchs de foot à venir, la probabilité de victoire, de nul et de défaite, les buts attendus, le score le plus probable, les compositions, les absents et la forme des équipes. Il montre ensuite dans le **Verdict** si ses avis étaient justes. Les joueurs inscrits jouent leurs propres pronos dans l'**Arène**, avec un classement. Un **chat IA** répond aux questions. Deux matchs sont offerts chaque jour aux visiteurs sans compte.

**Comment les probabilités sont calculées** (moteur « V7 », fichiers `src/model.js` et `src/build.js`) :
- Pour chaque club, on prend ses matchs des deux dernières saisons (80 au plus). Les 8 plus récents comptent 1,5 fois plus.
- On en tire une force d'attaque et une force de défense, à domicile et à l'extérieur.
- On les mélange avec un classement **Elo** (niveau général du club), à 60 % d'Elo.
- On calcule les buts attendus de chaque équipe, puis toutes les probabilités avec une loi de **Poisson** corrigée (**Dixon-Coles**), qui ajuste les scores serrés (0-0, 1-0, 1-1).
- Coupes d'Europe et coupes nationales : le niveau du championnat de chaque club est pris en compte (coefficients). Les clubs amateurs sans données ne sont pas affichés, exprès.
- Sélections nationales : un Elo spécial (`src/nations.js`).

**Le kit du jour** (onglet de **Mon espace → Tableau de bord**, réservé au compte Laviator) : il est fabriqué **dans le navigateur**, au moment où on l'ouvre (`site/public/tableau.js`), à partir des matchs à venir du site. Il choisit les plus grandes affiches, de compétitions différentes, puis écrit la consigne vidéo, le texte du post et le message WhatsApp. Il n'a pas d'heure de calcul : il reflète toujours les données du moment.

**Le Verdict** : chaque avis est **figé au coup d'envoi**. Le robot garde une archive des avis (`archive` dans le cache). Après le match, le site compare avec le score réel. La page `/verdict` construit le bilan sur 7 ou 30 jours.

**Quand les calculs tournent** : le **robot** passe **toutes les 10 minutes**, jour et nuit. Il ne relit pas tout à chaque fois : il choisit les sources les plus en retard. Une source est relue toutes les 15 min s'il y a un match en cours ou proche, toutes les heures si un match a lieu dans les 24 h, et toutes les 3 h sinon. Les visiteurs ne déclenchent jamais de calcul : ils lisent ce que le robot a préparé.

---

## 2. L'hébergement

| Élément | Où | Nom interne |
|---|---|---|
| Le site (pages, images) | Cloudflare Workers | `prono-arena` (dossier `site/`) |
| Le moteur, l'API et le robot | Cloudflare Workers | `prono-arena-worker` (dossier `src/`) |
| La base des comptes | Cloudflare D1 | `prono-arena` |
| La mémoire (matchs, avis) | Cloudflare KV | `PRONO_CACHE` |
| Le code | GitHub | `pronostiK/PronoArena` |

**Comment le site se déploie** : **automatiquement.** Dès qu'un changement arrive sur la branche **`main`** de GitHub, Cloudflare reconstruit et publie les deux workers en 1 à 3 minutes. Il n'y a aucune commande à lancer. **`main` = la production.** Toute modification sur `main` part en ligne.

**Pour modifier sans risque** : faire la modification sur une autre branche (par exemple `gervais/correction`), vérifier, puis la fusionner dans `main`.

**Revenir en arrière si un déploiement casse tout** (deux méthodes) :
1. **La plus rapide, sans toucher au code** : Cloudflare → **Workers & Pages** → choisir `prono-arena-worker` (ou `prono-arena` pour le site) → onglet **Déploiements** → sur la version précédente qui marchait : **Restaurer** (« Rollback »). C'est immédiat.
2. **Proprement dans le code** : GitHub → onglet **Commits** de `main` → ouvrir le commit fautif → **Revert**. GitHub crée un commit qui annule le changement, et Cloudflare republie.

Faire la méthode 1 d'abord (le site remarche tout de suite), puis la 2 (sinon le prochain déploiement remettrait l'erreur).

**Adresses de secours** (toujours actives) : `prono-arena.hitch-legende.workers.dev` (site) et `prono-arena-worker.hitch-legende.workers.dev` (moteur).

---

## 3. Le domaine

- **Registraire** : **Amen**. Domaines **duelprono.com** et **duelprono.fr**, achetés le **10 novembre 2026**.
- **Renouvellement** : **avant le 10 novembre 2027**, puis chaque année. Activer le renouvellement automatique chez Amen.
- **DNS** : les serveurs de noms chez Amen pointent vers **Cloudflare**. Tous les enregistrements DNS se règlent donc **dans Cloudflare** (onglet DNS du domaine) : ceux du site, ceux de la boîte mail Amen (MX) et ceux de Resend pour l'envoi des e-mails.
- **Certificat HTTPS** : fourni et renouvelé **automatiquement par Cloudflare**. Rien à faire.
- **Adresses** : `duelprono.com` et `www.duelprono.com` → le site ; `duelprono.fr` → redirigé vers duelprono.com ; `api.duelprono.com` → le moteur.
- ⚠️ Ne pas déplacer les domaines de chez Amen (la boîte mail contact@duelprono.com y est).

---

## 4. Les données

| Source | Ce qu'elle donne | Limite | Coût |
|---|---|---|---|
| **football-data.org** | grands championnats (source principale) | 10 appels/min (clé gratuite) | gratuit |
| **ESPN** (site.api.espn.com) | Ligue 2, coupes, 2es divisions, Écosse, etc. ; scores, compositions ; **secours** si football-data est en panne plus de 12 h | officieuse : au-delà d'un certain rythme, refus (403). Le robot se limite à 30-40 appels par passage et fait une pause s'il est refusé | gratuit, sans clé |
| **SportAPI** (sportapi.ai) | Turquie, Belgique, Arabie saoudite, etc. | quota journalier | gratuit |
| **SportScore** | blasons des petits clubs, scores en direct | — | gratuit, **à condition de garder le lien « Powered by SportScore » en bas du site** |
| **Bzzoiro** | absents, statistiques xG | 7 500 requêtes/jour | gratuit |
| **Soccer Data** | statistiques xG | 50 appels/jour | gratuit |
| **Dépôt public PronostiK** (GitHub) | classements Elo des sélections nationales | — | gratuit |

Le robot a une « place » limitée par passage (4 sources) et un budget d'appels : c'est pour ça que tout n'est pas mis à jour en même temps. C'est normal.

---

## 5. La base de données

- **Où** : Cloudflare → **Stockage et bases de données** → **D1** → `prono-arena`.
- **Ce qu'elle contient** (détail dans `schema.sql`) :
  - `joueurs` : pseudo, e-mail, mot de passe **chiffré** (jamais lisible), date d'inscription, club ;
  - `sessions` : connexions en cours (jetons chiffrés) ;
  - `resets` : liens « mot de passe oublié » (valables 1 h) ;
  - `pronos` : les pronos de l'Arène et leurs points ;
  - `limites` : les compteurs anti-abus (essais de connexion, questions au chat) ;
  - tables de statistiques de visite (tableau de bord) et de suivi du moteur.
- **Sauvegarde** : D1 garde automatiquement l'historique (« **Time Travel** ») : avec l'offre Workers Paid, on peut revenir à n'importe quel moment des **30 derniers jours**. Il n'y a pas d'autre sauvegarde.
- **Restaurer** : avec l'outil Cloudflare en ligne de commande (sur un ordinateur, Node.js installé) :
  ```
  npx wrangler d1 time-travel info prono-arena
  npx wrangler d1 time-travel restore prono-arena --timestamp=2027-01-02T10:00:00Z
  ```
  ⚠️ Restaurer **écrase** tout ce qui a été fait après ce moment (inscriptions, pronos). À ne faire qu'en cas de vraie catastrophe.
- **La mémoire KV** (`PRONO_CACHE`) n'a pas besoin de sauvegarde : le robot la reconstruit tout seul à partir des sources.
- **L'archive du Verdict** (avis figés au coup d'envoi et scores) : le site n'en garde que **120 jours**. Une copie complète est faite **chaque nuit à 03 h 47 UTC** sur la branche **`sauvegardes`** du dépôt GitHub, fichier `sauvegardes/verdict-<saison>.json`. Rien ne s'y efface. La copie vient de l'adresse `https://api.duelprono.com/verdict/export` (matchs déjà joués seulement).

---

## 6. Les clés et accès

**Aucune valeur n'est écrite ici, ni dans le code.** Seulement les noms, et où les trouver.

**Secrets du moteur** (Cloudflare → Workers & Pages → `prono-arena-worker` → Paramètres → **Variables et secrets**) :

| Nom | Sert à |
|---|---|
| `FOOTBALL_DATA_KEY` | football-data.org |
| `SPORTAPI_KEY` | SportAPI |
| `SPORTSCORE_KEY` | SportScore (blasons, direct) |
| `BZZOIRO_TOKEN` | Bzzoiro (absents, xG) |
| `SOCCERDATA_KEY` | Soccer Data (xG) |
| `RESEND_API_KEY` | envoi des e-mails (bienvenue, mot de passe oublié) |
| `ANTHROPIC_API_KEY` | chat IA du site (compte Claude Console) |
| `API_FOOTBALL_KEY` | plus utilisée |

**Secrets GitHub** (GitHub → dépôt → Settings → Secrets and variables → Actions) : `BZZOIRO_TOKEN`, `SPORTS_API_KEY`.

**Liaisons Cloudflare** (dans `wrangler.jsonc`, pas secrètes) : `DB` (base D1), `PRONO_CACHE` (mémoire KV).

**Comptes à posséder** : Cloudflare, GitHub, Amen, Resend, Claude Console, et les comptes des sources de données. Les mots de passe sont chez Kay, dans son gestionnaire de mots de passe.

**Qui entre dans les comptes le jour d'une panne** (décidé d'avance, pas dans l'urgence) :
- **Règle recommandée** : **Kay se connecte lui-même** à Cloudflare, GitHub ou Amen, sur son téléphone ou son PC, et Gervais le guide pas à pas avec ce dossier. Les mots de passe ne sont **jamais** donnés à une IA ni écrits dans une conversation.
- Si Gervais sait piloter le téléphone de Kay : il le fait **seulement dans une session que Kay a ouverte lui-même**, et Kay reste devant l'écran.
- **Double authentification obligatoire** sur Cloudflare, GitHub et Amen (code par application) : même si un mot de passe fuit, personne n'entre sans le téléphone de Kay.
- ⚠️ Décision finale à confirmer par Kay.

**Administrateur du site** : le compte **Laviator** est le seul qui ouvre le tableau de bord. C'est réglé dans `src/admin.js` (`ADMIN_HASHES`, une empreinte du pseudo, pas le pseudo en clair).

**Compte de test** : **RevueTest** (revuetest@duelprono.com), gardé exprès pour les vérifications. Ne pas le supprimer.

---

## 7. Les tâches automatiques

| Tâche | Quand | Où | Vérifier que ça a tourné |
|---|---|---|---|
| **Robot** (données, avis, blasons, compositions, absents, notation des pronos de l'Arène) | toutes les 10 min | Cloudflare (cron du moteur) | `/status` → `dernierPassage.date` de moins de 15 min |
| Elo des coupes d'Europe | lundi 05 h 17 UTC | GitHub Actions (`elo-c1.yml`) | GitHub → Actions : coche verte. ⚠️ Il **modifie le code** et déclenche donc un déploiement chaque lundi : c'est normal |
| Export xG Bzzoiro | chaque jour 01 h 20 UTC | GitHub Actions (`xg-export-bzzoiro.yml`) | GitHub → Actions |
| Export xG SportsAPI Pro | chaque jour 00 h 30 UTC | GitHub Actions (`xg-export.yml`) | GitHub → Actions |
| **Alerte robot arrêté** | toutes les 30 min (à :13 et :43) | GitHub Actions (`alerte-robot.yml`) | si le robot n'est pas passé depuis 30 min, un **ticket** (« issue ») s'ouvre dans le dépôt et **GitHub envoie un e-mail** à Kay. Le ticket se ferme tout seul quand le robot repart |
| **Sauvegarde du Verdict** | chaque nuit 03 h 47 UTC | GitHub Actions (`sauvegarde-verdict.yml`) | branche `sauvegardes` : un nouveau commit par jour |
| Suivi du moteur (empreintes) | à :07 et :37 chaque heure | GitHub Actions (`suivi-empreintes.yml`) | GitHub → Actions (écrit sur la branche `suivi-empreintes`, pas sur `main`) |

Les autres fichiers de `.github/workflows/` (`apk.yml`, `audit-liaison.yml`, `test-xg-m7.yml`) ne se lancent qu'à la main.

Une tâche GitHub en rouge **n'arrête pas le site** : ce sont des outils de mesure. Seul le robot Cloudflare est vital.

---

## 8. Les pannes : quoi vérifier en premier

### Page blanche, ou le site ne s'ouvre pas
1. Tester l'adresse de secours `prono-arena.hitch-legende.workers.dev`. Si elle marche → problème de **domaine ou DNS** (domaine expiré chez Amen ? enregistrements modifiés dans Cloudflare ?).
2. Si elle ne marche pas non plus → un déploiement a cassé le site : **Restaurer** la version précédente (section 2).
3. Vérifier que l'abonnement **Cloudflare Workers Paid** est payé.
4. Page à moitié affichée : ouvrir la console du navigateur (touche F12 → Console) et noter l'erreur en rouge.

### Chiffres faux ou bizarres
1. D'abord, **ce n'est peut-être pas une panne** : le site donne des probabilités, pas des certitudes. Comparer avec le Verdict des jours précédents.
2. Regarder dans `/status` si la source de la compétition est « à jour ». Si elle est en erreur, le site calcule avec des données anciennes.
3. Si le secours ESPN est utilisé (`source: "secours"`), les chiffres peuvent un peu changer : c'est prévu.
4. **Ne pas modifier les réglages du moteur** pour « corriger » un match (section 11).

### Le kit du jour est bizarre
1. Le kit est calculé dans le navigateur : **recharger la page** (F5).
2. Peu de matchs ce jour-là ? Le kit passe aux matchs du lendemain : c'est normal.
3. S'il cite un fait étrange (par exemple un absent d'un autre club), c'est une donnée de la source. **Ne pas le reprendre dans la vidéo.** Exemple connu : « T. Douglas » affiché absent chez Juve Stabia alors qu'il est à la Juventus (confusion de noms, pas encore corrigée).

### Des matchs n'apparaissent pas
1. Est-ce un **petit club amateur** en coupe ? Ces matchs sont écartés exprès (pas de données fiables).
2. Trêve, fin de saison, tour de coupe pas encore publié ? Vérifier le calendrier officiel.
3. Vérifier la source dans `/status`. Si elle est en erreur ou en retard de plusieurs heures, attendre 1 à 2 passages.
4. Le site publie les 10 prochains matchs par compétition, plus tous ceux des 4 jours suivants (jusqu'à 24). Au-delà, les matchs apparaissent plus tard : c'est normal.

### Le Verdict n'est pas à jour
1. Les scores arrivent avec le passage suivant de la source (15 min à 3 h selon les cas). Attendre.
2. Vérifier dans `/status` que la source de la compétition est à jour.
3. Si ESPN est en pause (`espn` dans `/status`), les scores des compétitions ESPN attendent la fin de la pause.

### Le chat IA ne répond plus
1. Vérifier le **crédit du compte Claude Console** (console.anthropic.com → **Billing** / Facturation : le solde est affiché en dollars).
2. Le chat est limité à 10 questions par jour et par joueur, plus un plafond de 150 questions par jour pour tout le site : le message « Reviens demain » est normal.

### Le crédit du chat IA : combien, et quand recharger
- Modèle utilisé : **Claude Haiku 5.5**, le moins cher. Chaque question peut aussi lancer jusqu'à **2 recherches web**.
- **Coût estimé par question : entre 0,5 et 3 centimes de dollar** (la recherche web coûte plus que la réponse elle-même). Estimation de Claude à partir des tarifs publics, pas une mesure : le vrai chiffre est dans Claude Console → Usage.
- **Pire cas** (150 questions dans la journée, toutes avec recherche) : environ **4 $ par jour**. Avec le trafic actuel, c'est beaucoup moins : le nombre de questions du jour est dans le **tableau de bord** du site.
- **Règle simple** :
  - garder **au moins 10 $** de crédit ;
  - **recharger dès que le solde passe sous 5 $** ;
  - dans Claude Console, activer la **recharge automatique** (par exemple 10 $ quand le solde passe sous 5 $) **ou** fixer une **limite de dépense mensuelle** (par exemple 20 $), selon le budget du mois.
- Sans crédit, seul le chat s'arrête : le reste du site continue.

### Pannes déjà arrivées et corrigées (historique)
| Date | Symptôme | Cause | Correction |
|---|---|---|---|
| 10/11/2026 | ESPN refuse les appels (403) | rythme trop élevé ou en-tête | en-tête de navigateur neutre, budget d'appels, pause automatique |
| 18/11/2026 | blasons absents (Turquie, Belgique, Écosse) | la source donnait un nom de fichier au lieu d'une image | blasons recherchés chez SportScore |
| 19/11/2026 | la source de secours tardait des heures à prendre le relais | elle attendait un nouvel essai de la source en panne | bascule immédiate |
| 13/12/2026 | des sources restaient 10 à 12 h sans mise à jour les jours chargés | les matchs en direct prenaient toutes les places du robot | une place réservée à la source la plus oubliée (`withStarved`) |
| 15/12/2026 | compositions plus mises à jour | le robot les bloquait pendant le remplissage de nouvelles compétitions | compositions mises à jour même pendant un remplissage |
| 15/12/2026 | chat : « Je n'ai pas de réponse » | l'IA manquait de place pour répondre | plus de place, reprise automatique |
| 16/12/2026 | petits téléphones : page qui déborde | règle de style trop large | règle corrigée |
| 29/12/2026 | matchs de Championship absents | limite de 10 matchs par compétition | 10 + tous les matchs des 4 jours suivants (24 max) |
| 31/12/2026 | impossible de se déconnecter | bouton caché dans Paramètres → Sécurité | bouton en bas de Mon espace |

---

## 9. Les journaux d'erreurs

- **Cloudflare** → Workers & Pages → `prono-arena-worker` → onglet **Observabilité** (ou **Journaux**). On y voit chaque passage du robot et chaque appel de l'API.
  - Filtrer sur le niveau **error**.
  - L'erreur qui compte est **celle qui se répète à chaque passage** (toutes les 10 min). Une erreur isolée (un refus ESPN, une source lente) se répare souvent seule.
  - Les lignes « 403 » ou « 429 » d'ESPN ou d'une autre source = refus passager. Le robot fait une pause tout seul.
- **`/status`** résume déjà l'essentiel : `dernierPassage.rapport`, et le champ `erreur` de chaque source.
- **GitHub → Actions** : journaux des tâches automatiques (section 7). Cliquer sur une exécution rouge pour lire l'erreur.
- **Navigateur** (F12 → Console) : pour les problèmes d'affichage.

---

## 10. Le code

**Organisation** :
```
src/            le moteur, l'API et le robot (worker prono-arena-worker)
  index.js        les adresses de l'API (/upcoming, /status, /verdict, /account/…)
  robot.js        le robot (passage toutes les 10 min)
  config.js       la liste des compétitions et leurs sources, les réglages du moteur
  build.js        fabrique les avis publiés, les matchs offerts, le Verdict
  model.js        le calcul des probabilités (Poisson, Dixon-Coles)
  sources.js      la lecture des sources de données
  arena.js        comptes, connexion, pronos, classement
  chat.js         le chat IA
  admin.js        le tableau de bord (statistiques de visite)
  clublogos.js, compos.js, absents.js, xg*.js …   blasons, compositions, absents, xG
site/           le site (worker prono-arena)
  public/index.html, app.js, app.css, i18n.js (traductions), tableau.js (tableau de bord et kit)
  public/_headers  règles de sécurité et de cache
  worker.js       aperçu WhatsApp de « Défie un pote »
test/           les tests (npm test)
schema.sql      la description de la base de données
wrangler.jsonc  la configuration Cloudflare du moteur (site/wrangler.jsonc pour le site)
PASSATION.md    la note complète et datée du projet
```

**Versions** : JavaScript moderne, sans bibliothèque à installer. Node.js 20 ou plus récent pour les tests. Cloudflare Workers avec la date de compatibilité `2026-11-06`.

**Tester avant de mettre en ligne** (sur un ordinateur, Node.js installé) :
```
git clone https://github.com/pronostiK/PronoArena
cd PronoArena
npm test
```
Résultat attendu aujourd'hui : **433 réussis, 0 échoués** (puis quelques petites séries). Si un test échoue, **ne pas mettre en ligne**.

**Lancer en local sans toucher à la production** :
```
npx wrangler dev          (le moteur, sur http://localhost:8787)
cd site && npx wrangler dev   (le site)
```
⚠️ `wrangler dev` peut demander de se connecter au compte Cloudflare, et certaines fonctions ont besoin des secrets. Le plus sûr pour tester une petite modification reste `npm test`, puis une branche à part.

**Numéro de version du site** : après une modification de `app.js`, `app.css` ou `i18n.js`, il faut augmenter le numéro `?v=dp68` dans `site/public/index.html` (par exemple `dp69`), sinon les navigateurs gardent l'ancienne version.

---

## 11. Ce qu'il ne faut pas toucher

Sans avoir compris exactement l'effet, et sans l'accord de Kay :
- **`src/model.js`** : le calcul des probabilités.
- **`src/config.js`** : les réglages du moteur (`eloAlpha`, `priorMatches`, `recentWeight`, `cupShrink`, coefficients, etc.). Chaque valeur a été testée sur des milliers de matchs passés. En changer une « pour corriger un match » fausse tous les autres.
- **`src/elo-cup-seed*.js`, `src/nations-seed.js`** : classements Elo de départ, recalculés par des outils.
- **`src/robot.js`** : le rythme et les budgets d'appels. Trop d'appels = ESPN bloque le site pendant des heures.
- **`schema.sql`** et la base D1 : ne jamais supprimer une table ni une colonne.
- **`src/admin.js`** (`ADMIN_HASHES`) et **`src/arena.js`** (mots de passe, sessions) : la sécurité des comptes.
- **Les secrets** : ne jamais coller une clé dans le code ni dans une conversation.
- **Le lien « Powered by SportScore »** en bas du site : obligatoire.

**Règles du projet à respecter** :
- Jamais le nom de l'éditeur dans le site ni dans le dépôt.
- Dans ce que voit le visiteur : jamais « pari », « cote », « mise », « bookmaker ». On dit « avis », « duel », « rencontre ».
- On ne cache jamais un mauvais résultat du Verdict.

**Ce qu'on peut modifier sans risque** : un texte de page, une traduction (`i18n.js`), une couleur (`app.css`), les mentions légales.

---

## 12. Les abonnements liés au site

| Service | Coût | Renouvellement | S'il s'arrête |
|---|---|---|---|
| **Cloudflare Workers Paid** | 5 $/mois | chaque mois (depuis le 5/12/2026) | 🔴 le robot et le site se bloquent |
| **Domaines chez Amen** (duelprono.com et .fr, 3 boîtes mail) | annuel | **avant le 10/11/2027** | 🔴 site injoignable, e-mails coupés |
| **Claude Console** (clé du chat IA) | à l'usage | crédit prépayé | 🟠 seul le chat s'arrête |
| **Resend** (e-mails) | gratuit | — | 🟠 plus d'e-mail « mot de passe oublié » |
| **GitHub** | gratuit | — | ⚪ plus de mises à jour possibles |
| **football-data, SportAPI, SportScore, Bzzoiro, Soccer Data** | gratuits | — | 🟢 le site perd une partie des données |
| **Abonnement Claude (Claude Code)** | selon l'offre | mensuel | ⚪ le site continue, seules les évolutions s'arrêtent |

---

## Ordre d'intervention, en résumé

_(Un e-mail « 🚨 Le robot Duel Prono est arrêté » venant de GitHub est le signal de départ.)_


1. Ouvrir `/status`. Le robot est-il passé il y a moins de 15 min ?
2. Tester l'adresse de secours du site.
3. Vérifier les paiements : Cloudflare et le domaine.
4. Lire les journaux Cloudflare et repérer l'erreur qui se répète.
5. Si un déploiement récent a tout cassé : **Restaurer** la version précédente dans Cloudflare, puis **Revert** sur GitHub.
6. Pour une vraie correction : une branche à part, `npm test` tout vert, puis fusion dans `main`.
7. Dans le doute : ne rien changer au moteur, et attendre que Claude soit de retour.
