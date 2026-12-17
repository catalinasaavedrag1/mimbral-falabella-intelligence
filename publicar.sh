#!/bin/sh
# Compila la versión web (sin datos) en docs/index.html y la publica en GitHub Pages (rama main, carpeta /docs).
set -e
cd "$(dirname "$0")"
node build.mjs
mkdir -p docs
cp dist/web/index.html docs/index.html
touch docs/.nojekyll
git add -A
if git diff --cached --quiet; then echo "Sin cambios que publicar."; exit 0; fi
git commit -q -m "${MFI_MENSAJE:-Actualiza la versión web ($(date +%d-%m-%Y))}"
git push -q origin main
echo "Publicado: https://catalinasaavedrag1.github.io/mimbral-falabella-intelligence/ (GitHub Pages tarda 1 o 2 minutos)"
