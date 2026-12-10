#!/bin/sh
set -eu
cd "$(dirname "$0")"
if command -v node >/dev/null 2>&1; then
  exec node ./connect-yandex.mjs
fi
runtime="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
if [ -x "$runtime" ]; then
  exec "$runtime" ./connect-yandex.mjs
fi
echo 'Для настройки нужен Node.js 22 или новее.'
exit 1
