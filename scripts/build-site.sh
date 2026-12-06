#!/bin/sh
# Bundles site-src/ into site/ so GitHub Pages can serve it without a build step.
# Only needed after changing site-src/ or third_party/; the bundle is committed.
set -eu
cd "$(dirname "$0")/.."
npx --yes esbuild@0.28.2 site-src/background.ts \
  --bundle --minify --format=esm --target=es2022 \
  --legal-comments=none \
  --banner:js="/* instant-replay site background. Gradient engine (c) gradients.sh, MIT. Simplex noise (c) Ian McEwan, Stefan Gustavson, Ashima Arts, MIT. Source: third_party/gradients-sh */" \
  --outfile=site/background.js

# Stamp each asset link in index.html with a short content hash, so a new
# deploy is never stuck behind an old cached copy.
for asset in fonts/barlow-condensed-800i.woff2 styles.css app.js background.js favicon.svg og.png; do
  [ -f "site/$asset" ] || continue
  hash=$(shasum -a 256 "site/$asset" | cut -c1-10)
  escaped=$(printf '%s' "$asset" | sed 's#/#\\/#g')
  sed -i.bak -E "s#${escaped}\?v=[0-9a-f]+#${escaped}?v=${hash}#g" site/index.html site/styles.css
done
rm -f site/index.html.bak site/styles.css.bak
