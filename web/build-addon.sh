#!/usr/bin/env bash
# Fallback build for the add-on web app without npm packages (no vite):
# TypeScript (tsc) lowers the code to ES2015, bun bundles it into one file.
# hls.js comes from the CDN in index.html (window.Hls), the logo is inlined.
# Usage: ./build-addon.sh   -> writes ../gmbl_tv/app/www/main.js and main.css
set -euo pipefail
cd "$(dirname "$0")"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
cp -r src "$TMP/src"

LOGO_B64=$(base64 -w0 src/assets/logo-96.png)
sed -i "s#^import logo from './assets/logo-96.png';#const logo = 'data:image/png;base64,${LOGO_B64}';#" "$TMP/src/icons.ts"
sed -i "s#^import Hls from 'hls.js';#// eslint-disable-next-line @typescript-eslint/no-explicit-any\nconst Hls: any = (window as any).Hls;#" "$TMP/src/player.ts"
sed -i "/^import '.\/styles.css';/d" "$TMP/src/main.ts"
# Types only: hls.js typings are not installed here.
sed -i "s/private hls: Hls | null = null;/private hls: any = null;/" "$TMP/src/player.ts"

cat > "$TMP/tsconfig.json" <<'EOF'
{
  "compilerOptions": {
    "target": "ES2015",
    "module": "ES2015",
    "moduleResolution": "bundler",
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "strict": true,
    "skipLibCheck": true,
    "isolatedModules": true,
    "outDir": "js",
    "rootDir": "src",
    "noEmitOnError": true
  },
  "include": ["src"]
}
EOF
(cd "$TMP" && tsc -p tsconfig.json)
bun build "$TMP/js/main.js" --outfile ../gmbl_tv/app/www/main.js --minify --target browser --format iife >/dev/null
cp src/styles.css ../gmbl_tv/app/www/main.css
echo "Web-App nach ../gmbl_tv/app/www gebaut"
