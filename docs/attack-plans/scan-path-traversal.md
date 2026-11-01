# Attack Plan -- Scan et path traversal

## Règles d'engagement
- Cible exclusive : l'instance Docker locale de SupportDesk (`localhost:3000`).
- Un seul membre de l'équipe attaque à la fois, après annonce dans le canal de coordination.
- Toute donnée produite reste dans le repo du projet.

## Scope
- Endpoints ciblés : routes inexistantes (pour le scan) et `GET /kb/view?doc=...` (pour le path traversal).
- Aucune tentative de lecture de fichier réel hors conteneur : les charges testent le pattern, pas une exfiltration effective.

## Vecteurs
1. **Scan de routes** : rafale de requêtes vers des chemins inexistants (`/admin`, `/.env`, `/backup`, `/config`, etc.) depuis la même source, pour valider le seuil de la règle 100031 (10 x 404 en 30 s).
2. **Cas limite (faux positif)** : moins de 10 requêtes 404 depuis la même source (ex. 9), pour vérifier l'absence d'alerte.
3. **Path traversal** : requêtes sur `/kb/view?doc=../../etc/passwd` (et variantes encodées `%2e%2e%2f`), pour valider la règle 100020.

## Outils
- `curl` en boucle shell, avec une liste de chemins courants pour le scan.

## Déroulé (résumé, détail dans le runbook)
1. État initial : compter les `100020`/`100030`/`100031` dans `alerts.json`.
2. Vecteur 2 (en premier, pour isoler le seuil) : 9 requêtes 404, même source.
3. Vérifier l'absence d'alerte 100031.
4. Vecteur 1 : 10 requêtes 404 (ou plus), même source.
5. Vérifier l'alerte 100031.
6. Vecteur 3 : requête(s) avec charge de path traversal.
7. Vérifier l'alerte 100020.

## Critères de succès
- La règle 100031 ne se déclenche pas en dessous de 10 x 404 en 30 s, et se déclenche à partir de 10.
- La règle 100020 se déclenche sur la charge de path traversal (brute et encodée URL).
- Les alertes contiennent : sévérité correcte (8 pour 100031, 10 pour 100020), `data.source_ip`, mapping MITRE T1595.002 et T1190.
- Un coéquipier peut reproduire chaque résultat depuis le runbook.

## Critères d'arrêt
- Arrêt immédiat si le conteneur devient indisponible.
- Volume maximum : 30 requêtes au total sur ce scénario.
- Durée maximum : 5 minutes.

## Mapping MITRE ATT&CK
- Scan : Reconnaissance — T1595.002 (Active Scanning: Vulnerability Scanning)
- Path traversal : Initial Access — T1190 (Exploit Public-Facing Application)