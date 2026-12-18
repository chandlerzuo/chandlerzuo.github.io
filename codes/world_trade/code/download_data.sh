#!/usr/bin/env bash
# Fetch the public inputs into data/raw (BACI) and data/raw_geo (Natural Earth). Cached.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p data/raw data/raw_geo
BACI=BACI_HS92_V202601.zip
[ -s data/raw/$BACI ] || curl -fL -o data/raw/$BACI "https://www.cepii.fr/DATA_DOWNLOAD/baci/data/$BACI"
NE=ne_50m_admin_0_countries.geojson
[ -s data/raw_geo/$NE ] || curl -fL -o data/raw_geo/$NE \
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/$NE"
