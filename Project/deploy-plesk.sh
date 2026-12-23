#!/bin/sh
set -eu

# An die auf eurem Plesk installierte Node-Version anpassen.
export PATH="/opt/plesk/node/24/bin:$PATH"

PROJECT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

# Frontend inklusive Build-Werkzeugen installieren und bauen.
cd "$PROJECT_DIR/Frontend"
npm ci --include=dev

# Leere Basis-URL ergibt bei eurem API-Client relative /api-Aufrufe.
VITE_API_URL="" npm run build
test -s dist/index.html

# Backend-Abhängigkeiten installieren.
cd "$PROJECT_DIR/Backend"
npm ci --omit=dev

# Neustart durch Plesk/Passenger anfordern.
mkdir -p tmp
touch tmp/restart.txt