# Projet Ados — à héberger soi-même

Serveur Node.js + PostgreSQL (Supabase). Il sert le site ET l'API : un seul service à mettre en ligne.
Aucun nom n'est stocké, seulement des montants et des dates.

## 1. Essayer chez toi (2 minutes)
1. Installe les dépendances :
   ```bash
   npm install
   ```
2. Crée un fichier `.env` contenant :
   ```env
   DATABASE_URL=postgresql://...
   ADMIN_TOKEN=un-mot-de-passe-secret
   ```
3. Lance le serveur :
   ```bash
   npm start
   ```
4. Ouvre http://localhost:3000

## 2. Mettre en ligne — Render (offre gratuite)
1. Crée un dépôt GitHub et envoie-y les fichiers du projet.
2. Sur render.com : New → **Blueprint** → choisis ton dépôt (ou crée un **Web Service** Node).
3. Dans l'onglet **Environment** de Render :
   - `DATABASE_URL` : colle l'URL de connexion PostgreSQL Supabase.
   - `ADMIN_TOKEN` : ton mot de passe administrateur pour la finance.
4. Les tables de la base de données sont créées automatiquement au premier démarrage (`CREATE TABLE IF NOT EXISTS`).

## Variables d'environnement
| Nom | Rôle |
|---|---|
| DATABASE_URL | URL de connexion PostgreSQL (ex: Supabase avec SSL). Obligatoire. |
| ADMIN_TOKEN | Mot de passe finance (export CSV, ouverture/fermeture dépôts, suppression). |
| PORT | Port d'écoute (défaut : 3000 ou fourni par l'hébergeur). |

## Ouvrir / fermer les dépôts
Par défaut les dépôts sont **fermés**. Tout le monde voit le site, la cagnotte et le graphique,
mais seul toi peux ouvrir l'enregistrement : en bas de la page, bouton **Ouvrir les dépôts**
(mot de passe `ADMIN_TOKEN`). Le serveur refuse tout dépôt tant que c'est fermé.

En ligne de commande :
```bash
curl -X PUT -H "Authorization: Bearer TON_TOKEN" -H "Content-Type: application/json" -d '{"open":true}' https://ton-site/api/status
```

## Utiliser les données
- Export Excel : `curl -H "Authorization: Bearer TON_TOKEN" https://ton-site/api/export.csv -o depots.csv`
- Statistiques : `https://ton-site/api/stats` (total, moyenne, max, total par jour)
- Corriger une erreur : `curl -X DELETE -H "Authorization: Bearer TON_TOKEN" https://ton-site/api/deposits/12`

## Fichiers
- `server.js` : API + base de données PostgreSQL · `public/index.html` : le site (graphique inclus)
- `Dockerfile`, `render.yaml` : configuration de déploiement
