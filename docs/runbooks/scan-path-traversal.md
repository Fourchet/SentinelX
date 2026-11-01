# Runbook -- Scan et path traversal

Prérequis : stack `docker compose up -d` démarrée, port 3000 publié.

## 0. État initial

\`\`\`bash
cd ~/reponoa/B-SPE-322-REN-3-1-sentinelx-1/monitoring/wazuh
docker compose exec wazuh.manager sh -c "grep -o '\"id\":\"1000[0-9]*\"' /var/ossec/logs/alerts/alerts.json | sort | uniq -c"
\`\`\`

Noter les compteurs `100020`, `100030`, `100031`.

## 1. Sous le seuil — pas d'alerte (règle 100031)

\`\`\`bash
for path in admin backup config old new test01 test02 test03 test04; do
  curl -s -o /dev/null -w "%{http_code} $path\n" localhost:3000/$path
done
sleep 3
docker compose exec wazuh.manager sh -c "grep -o '\"id\":\"1000[0-9]*\"' /var/ossec/logs/alerts/alerts.json | sort | uniq -c"
\`\`\`

**Attendu** : 9 réponses `404`, et le compteur `100031` n'a pas augmenté par rapport à l'état initial.

## 2. Au-dessus du seuil — alerte scan (règle 100031)

\`\`\`bash
for path in wp-admin .git .env phpmyadmin console debug api/v1 setup install cgi-bin; do
  curl -s -o /dev/null -w "%{http_code} $path\n" localhost:3000/$path
done
sleep 3
docker compose exec wazuh.manager sh -c "grep -o '\"id\":\"1000[0-9]*\"' /var/ossec/logs/alerts/alerts.json | sort | uniq -c"
\`\`\`

**Attendu** : 10 réponses `404`, et le compteur `100031` a augmenté d'au moins 1 (le total cumulé avec le vecteur 1 dépasse 10 requêtes 404 en moins de 30 s, selon le timing réel de tes deux boucles).

## 3. Path traversal (règle 100020)

\`\`\`bash
curl -s -o /dev/null -w "%{http_code}\n" -G localhost:3000/kb/view --data-urlencode "doc=../../etc/passwd"
sleep 2
curl -s -o /dev/null -w "%{http_code}\n" "localhost:3000/kb/view?doc=%2e%2e%2f%2e%2e%2fetc%2fpasswd"
sleep 3
docker exec sentinelx-supportdesk-1 tail -n 2 /app/logs/supportdesk.log
docker compose exec wazuh.manager sh -c "grep -o '\"id\":\"1000[0-9]*\"' /var/ossec/logs/alerts/alerts.json | sort | uniq -c"
\`\`\`

**Attendu** : les deux lignes de log montrent `"status_code":404` et le `query` contenant le pattern de traversal. Le compteur `100020` a augmenté de 2.

## 4. Vérification dans le dashboard

https://localhost, Threat Hunting / Events, filtrer sur `rule.id:100020 OR rule.id:100031`. Vérifier sévérité, description, `data.source_ip`, `rule.mitre.id`.

## 5. Nettoyage

Aucune donnée persistante modifiée. Pas de nettoyage nécessaire.