# Image officielle Node.js 20 LTS (légère)
FROM node:20-slim

# Répertoire de travail dans le conteneur
WORKDIR /app

# Copie des fichiers de configuration des dépendances
COPY be/package*.json ./

# Installation des dépendances de production
RUN npm install --omit=dev

# Copie du code source de l'application
COPY be/ ./

# Port d'écoute par défaut (Render utilise par défaut le port 10000)
ENV PORT=10000

# Exposition du port
EXPOSE 10000

# Démarrage de l'application
CMD ["node", "server.js"]
