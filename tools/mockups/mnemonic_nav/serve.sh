#!/usr/bin/env bash
# Serve the mnemonic keyboard navigation mockup to this machine and to the local network
# (binds all interfaces, like the web runner's serve.sh).
#
# Usage:
#   bash tools/mockups/mnemonic_nav/serve.sh          # port 8020
#   bash tools/mockups/mnemonic_nav/serve.sh 9000     # custom port
#
# If a firewall is active, allow the port (e.g. `sudo ufw allow 8020/tcp`).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${1:-8020}"

echo "Mnemonic nav mockup:"
echo "  Local: http://localhost:${PORT}/"
for ip in $(hostname -I 2>/dev/null); do
  case "$ip" in
    *:*|172.1[7-9].*|172.2*) ;;                      # skip IPv6 and Docker bridges
    *) echo "  LAN:   http://${ip}:${PORT}/" ;;
  esac
done

exec python3 -m http.server "$PORT" --bind 0.0.0.0 --directory "$SCRIPT_DIR"
