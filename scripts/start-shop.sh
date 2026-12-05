#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose up -d --build
docker compose ps
echo "Open http://localhost:3000 on the server or http://SERVER-LAN-IP:3000 on another laptop."
