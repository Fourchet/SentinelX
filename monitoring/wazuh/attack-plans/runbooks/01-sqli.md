# Runbook - Attack Plan 01 (Injection SQL)

Prérequis : stack `docker compose up -d` démarrée, port 3000 publié (voir Attack Plan 01 pour le diagnostic si besoin).

## 0. État initial

\`\`\`bash
cd ~/reponoa/B-SPE-322-REN-3-1-sentinelx-1/monitoring/wazuh
docker compose exec wazuh.manager sh -c "grep -o '\"id\":\"1000[0-9]*\"' /var/ossec/logs/alerts/alerts.json | sort | uniq -c"
\`\`\`

Noter les compteurs `100010`, `100011`, `100041` avant d'attaquer.

## 1. SQLi dans la query string (règle 100010)

\`\`\`bash
curl -s -o /dev/null -w "%{http_code}\n" -G localhost:3000/tickets --data-urlencode "status=open' OR '1'='1"
sleep 3
docker exec sentinelx-supportdesk-1 tail -n 1 /app/logs/supportdesk.log
\`\`\`

**Attendu** : la ligne de log contient `"query":"status=open%27+OR+%271%27%3D%271"` (ou équivalent encodé) et `event_type":"http_request"`.

\`\`\`bash
sleep 2
docker compose exec wazuh.manager sh -c "grep -o '\"id\":\"1000[0-9]*\"' /var/ossec/logs/alerts/alerts.json | sort | uniq -c"
\`\`\`

**Attendu** : le compteur `100010` a augmenté de 1 par rapport à l'état initial.

## 2. SQLi dans le corps (règle 100011)

\`\`\`bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST localhost:3000/tickets/search \
  -H "Content-Type: application/json" \
  -d '{"search": "'"'"' OR 1=1 --"}'
sleep 3
docker exec sentinelx-supportdesk-1 tail -n 1 /app/logs/supportdesk.log
\`\`\`

**Attendu** : la ligne de log contient `"body":"{\"search\":\"' OR 1=1 --\"}"`.

\`\`\`bash
sleep 2
docker compose exec wazuh.manager sh -c "grep -o '\"id\":\"1000[0-9]*\"' /var/ossec/logs/alerts/alerts.json | sort | uniq -c"
\`\`\`

**Attendu** : le compteur `100011` a augmenté de 1.

## 3. Cas légitime — pas de faux positif

\`\`\`bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST localhost:3000/tickets/search \
  -H "Content-Type: application/json" \
  -d '{"search": "Laptop won'"'"'t boot"}'
sleep 3
docker exec sentinelx-supportdesk-1 tail -n 1 /app/logs/supportdesk.log
sleep 2
docker compose exec wazuh.manager sh -c "grep -o '\"id\":\"1000[0-9]*\"' /var/ossec/logs/alerts/alerts.json | sort | uniq -c"
\`\`\`

**Attendu** : `100010` et `100011` n'augmentent pas.

## 4. Provocation d'une erreur SQL (règle 100041)

\`\`\`bash
curl -s -o /dev/null -w "%{http_code}\n" -G localhost:3000/tickets --data-urlencode "status=open'"
sleep 3
docker exec sentinelx-supportdesk-1 tail -n 1 /app/logs/supportdesk.log
sleep 2
docker compose exec wazuh.manager sh -c "grep -o '\"id\":\"1000[0-9]*\"' /var/ossec/logs/alerts/alerts.json | sort | uniq -c"
\`\`\`

**Attendu** : `status_code":500` dans le log, et le compteur `100041` augmente de 1. Si le serveur ne renvoie pas de message contenant `unrecognized token` ou `syntax error`, la règle 100041 ne se déclenchera pas — dans ce cas, noter le message exact reçu et l'ajouter au pattern de la règle si besoin.

## 5. Vérification dans le dashboard

Ouvrir https://localhost, Threat Hunting / Events, filtrer sur `rule.id:100010 OR rule.id:100011 OR rule.id:100041`. Vérifier : sévérité 10, description correcte, `data.source_ip`, `rule.mitre.id: T1190`.

## 6. Nettoyage

Aucune donnée persistante n'est modifiée par ce scénario (lectures SQLi, pas d'écriture). Pas de nettoyage nécessaire au-delà de la rotation habituelle des logs si le volume devient important.