# Radar Conjoncture

PWA personnelle de lecture conjoncturelle et de suivi patrimonial. Elle aide à organiser une décision, elle ne passe aucun ordre et ne garantit aucun rendement.

**Application :** https://jeffbuzz060684.github.io/radar-conjoncture/

## Fonctions actuelles

- **Radar :** scores des six actifs, explication des composantes, historique, régime macro, paliers et simulateur de répartition. Les scores sont des heuristiques de tri, pas une juste valeur.
- **Patrimoine :** enveloppes et actifs stockés dans le navigateur, import JSON/CSV validé, exports locaux et restauration avec aperçu avant confirmation.
- **Actions :** opportunité du jour, screen long terme, classement CAC 40 et contexte macro. Les filtres PEA et les zones de prix ne sont pas des ordres automatiques.
- **ETF :** recherche et filtres sur le catalogue disponible, fiche détaillée et score transparent. Le catalogue seed de secours est limité et n'est jamais présenté comme exhaustif.
- **Réglages :** données, sources, historique, notifications et centre de confiance.

## Centre de confiance et sauvegardes

Le centre de confiance lit séparément `deployment-manifest.json`, `verification-report.json`, `quotes.json`, `etf-catalogue.json` et `data-historique.json`. Il affiche le SHA source, l'empreinte de l'artifact, les contrôles, les dates, la couverture et les modes secours. Un bloc IWDA non recoupé est neutralisé avec un warning explicite, jamais remplacé par un cours inventé. Un avertissement ou une contradiction impose de ne pas utiliser l'application comme base suffisante pour décider.

L'export **Radar** contient seulement six champs fonctionnels : `data`, `history`, `refAlert`, `episodes`, `postureOverride` et `postureOverrideDate`.

L'export **Patrimoine** est une copie locale et privée du module Patrimoine : enveloppes, actifs, photos et versements, afin de permettre une restauration fidèle de ce module. Il exclut les montants manuels `radar-reels` et les secrets de notification `radar-notify-v1`, qui ne sont donc pas restaurés par ce fichier. Ces copies personnelles ne doivent jamais être publiées.

La restauration est limitée à 5 Mo, validée, prévisualisée puis confirmée. Une copie de l'état précédent est conservée avant remplacement, y compris les versements et la liste remplacée pour permettre une annulation.

## Vérification et publication

La même porte s'applique en local, dans la CI et avant GitHub Pages :

```sh
node tools/gen-icons.js
node tools/verify-all.js
node tools/test-build.js
node tools/build-dist.js dist
node tools/verify-dist.js dist
```

Les icônes PNG sont régénérées à l'identique par `gen-icons.js` et ne sont pas commitées. `verify-all.js` exécute les 16 contrôles listés dans `tools/checks.js`, puis empreinte les sources hors rapport généré et répertoires de build. Le build refuse un rapport qui ne correspond plus aux octets actuels, même si le SHA Git est inchangé. Il ne part que d'un rapport entièrement vert, du même SHA source et de la même empreinte de sources. `dist` est construit depuis une liste blanche, puis chaque fichier et l'absence de fichier ajouté sont revérifiés. Pages ne collecte plus de données et ne commit plus rien : les workflows de données dédiés publient leurs fichiers avant le déploiement.

Pour un contrôle réel du déploiement, comparer le SHA et l'empreinte du manifeste servi avec le commit et l'artifact validés. Un badge ou une page qui répond HTTP 200 ne suffit pas.

## Sécurité et limites résiduelles

- Les imports Patrimoine sont bornés, normalisés et échappés avant rendu. Les cellules texte CSV commençant par `=`, `+`, `-` ou `@` sont neutralisées sans transformer les nombres négatifs.
- La CSP de `dist` impose les scripts locaux et les empreintes SHA-256 des scripts inline. Elle conserve `'unsafe-inline'` pour les styles et autorise seulement les origines réseau nécessaires. Elle réduit le risque d'injection, elle ne prouve pas l'absence de toute exécution dans tous les navigateurs.
- Les actions GitHub directement utilisées sont épinglées par SHA. `actions/upload-pages-artifact` est une action composite qui appelle en interne `actions/upload-artifact` : les pins directs ne suppriment donc pas tout le risque de supply chain transitive.
- Les données de marché peuvent être partielles, anciennes ou en secours. Le centre de confiance rend ces états visibles, mais ne les corrige pas.
- Aucune donnée patrimoniale n'a vocation à être commitée dans ce dépôt public.

## Backtests et aide à la décision

Les backtests historiques sont descriptifs. `tools/backtest-walkforward.js` produit un test mensuel causal hors échantillon d'une SMA générique, par exemple :

```sh
node tools/backtest-walkforward.js --input tools/fixtures/data-historique-head-1aae33b.json --asset actions --train 60 --fast 6 --slow 12 --cost-bps 0
```

La commande utilise le fixture public figé au SHA audité, car le fichier vivant peut légitimement neutraliser IWDA après un échec de recoupement. Ce test ne valide ni les scores, ni les paliers, ni l'allocation du Radar. Il exclut la fiscalité, les frais de compte et la rémunération du cash selon les paramètres choisis. Une performance passée ne prédit pas une performance future.

La stratégie personnelle, les montants, les paliers et les règles d'allocation restent maîtres. L'application détecte et documente ; elle n'exécute jamais.
