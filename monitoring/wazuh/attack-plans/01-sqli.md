# Attack Plan 0 - Injection SQL sur /tickets

## Règles d'engagement
- Cible exclusive : l'instance Docker locale de SupportDesk (`localhost:3000`).
- Aucune cible externe. Un seul membre de l'équipe attaque à la fois, après annonce dans le canal de coordination.
- Toute donnée produite reste dans le repo du projet.

## Scope
- Endpoints ciblés : `GET /tickets` (paramètre de requête `status` ou équivalent) et `POST /tickets/search` (corps JSON, champ `search`).
- Pas de tentative d'exploitation destructive (pas de `DROP`, pas de modification de données réelles) : seules des charges de détection (`OR 1=1`, commentaire `--`) sont utilisées.

## Vecteurs
1. **SQLi dans la query string** : `?status=open' OR '1'='1` (et variantes encodées URL), pour valider la règle 100010.
2. **SQLi dans le corps** : `{"search": "' OR 1=1 --"}` sur `POST /tickets/search`, pour valider la règle 100011.
3. **Cas limite (faux positif)** : une recherche légitime contenant une apostrophe (`Laptop won't boot`), pour vérifier qu'aucune règle ne se déclenche à tort.
4. **Provocation d'erreur SQL** : une charge cassant volontairement la syntaxe (`status=open'`) pour vérifier qu'une 500 avec message SQLite déclenche la règle 100041 (déjà couverte par le bootstrap, à revalider en conditions réelles ici).

## Outils
- `curl`, avec les charges en dur dans les commandes du runbook.
- Encodage URL géré manuellement ou via `curl --data-urlencode` pour la query string.

## Déroulé (résumé, détail dans le runbook)
1. État initial : compter les `100010`/`100011`/`100041` dans `alerts.json`.
2. Vecteur 1 : requête GET avec charge SQLi dans `status`.
3. Vérifier l'alerte 100010.
4. Vecteur 2 : requête POST avec charge SQLi dans `search`.
5. Vérifier l'alerte 100011.
6. Vecteur 3 : requête POST avec apostrophe légitime.
7. Vérifier l'absence d'alerte.
8. Vecteur 4 : requête provoquant une erreur SQL.
9. Vérifier l'alerte 100041.

## Critères de succès
- Les règles 100010 et 100011 se déclenchent sur les charges SQLi (query et body), sévérité 10, mapping MITRE T1190.
- Le cas légitime (apostrophe dans une recherche normale) ne déclenche aucune alerte.
- La règle 100041 se déclenche sur l'erreur SQL provoquée.
- Un coéquipier peut reproduire chaque résultat depuis le runbook.

## Critères d'arrêt
- Arrêt immédiat si une charge semble affecter les données de l'app au-delà de l'erreur attendue (ex. une table vidée).
- Volume maximum : 20 requêtes au total sur ce scénario.
- Durée maximum : 5 minutes.

## Mapping MITRE ATT&CK
- Tactique : Initial Access
- Technique : T1190 (Exploit Public-Facing Application)