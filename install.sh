#!/bin/bash
set -e
cd "$(dirname "$0")"

echo "🦓 Installation de Zebry Radio"

if ! command -v node &> /dev/null; then
    echo "❌ Node.js manquant. Installe Node 18+ → https://nodejs.org"
    exit 1
fi

NODE_V=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
[ "$NODE_V" -lt 18 ] && { echo "❌ Node 18+ requis"; exit 1; }

echo "✅ Node $(node -v)"
echo "📦 Installation (patiente 1-2 min)..."
npm install
mkdir -p data

if [ ! -f .env ]; then
    cp .env.example .env
    echo ""
    echo "📝 Ouvre .env et remplis :"
    echo "   MASTER_TOKEN      → token du bot Zebry"
    echo "   CLIENT_ID         → ID application"
    echo "   OWNER_DISCORD_ID  → TON ID Discord"
    echo ""
    echo "Puis lance : ./start.sh"
    exit 0
fi

echo "✅ Prêt ! Lance : ./start.sh"