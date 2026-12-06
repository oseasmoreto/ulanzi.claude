#!/usr/bin/env bash
# Instala o plugin no Ulanzi Studio (Windows) e a bridge no WSL; registra os hooks do Claude Code.
set -e
cd "$(dirname "$0")"
NAME=com.ulanzi.claude.ulanziPlugin
WINUSER=$(cmd.exe /c "echo %USERNAME%" 2>/dev/null | tr -d '\r')
DEST="/mnt/c/Users/$WINUSER/AppData/Roaming/Ulanzi/UlanziDeck/Plugins"
CHANNEL="/mnt/c/Users/$WINUSER/AppData/Local/claude-ulanzi"
BRIDGE="$HOME/.claude-ulanzi/bridge"
[ -d "$DEST" ] || { echo "Pasta de plugins não encontrada: $DEST"; exit 1; }

# Dependência JS pura (ws): instala uma vez; o plugin roda no Node do Studio (Windows) com estes arquivos.
[ -d "$NAME/node_modules/ws" ] || (cd "$NAME" && npm install --omit=dev --no-audit --no-fund)

# Plugin (sem módulo nativo: pode copiar por cima). ${VAR:?} aborta se vazio.
# Sobrescreve sem apagar a pasta: apagar com o Studio abrindo/rodando derruba o plugin (processo morto sem log).
mkdir -p "${DEST:?}/${NAME:?}"
cp -r "$NAME/." "$DEST/$NAME/"

# Bridge no WSL (+ protocolo compartilhado)
mkdir -p "$BRIDGE" "$CHANNEL/sessions"
cp bridge/cu-hook.js bridge/cu-status.js bridge/cu-scan.js bridge/scan.js bridge/package.json "$BRIDGE/"
cp "$NAME/plugin/protocol.js" "$BRIDGE/protocol.js"

# O plugin (Windows) usa isto para disparar a varredura dentro do WSL (node do nvm não está no PATH do wsl.exe).
NODEBIN=$(command -v node)
node -e 'const [d,n,s,c]=process.argv.slice(1);require("fs").writeFileSync(c+"/bridge.json",JSON.stringify({distro:d,node:n,scan:s,channel:c},null,2))' \
  "${WSL_DISTRO_NAME:?}" "$NODEBIN" "$BRIDGE/cu-scan.js" "$CHANNEL"

node scripts/setup-claude.js "$BRIDGE" "$CHANNEL"
echo "Varredura inicial: $(node "$BRIDGE/cu-scan.js" "$CHANNEL")"
echo "Plugin em $DEST/$NAME — reinicie o Ulanzi Studio. Canal: $CHANNEL"
