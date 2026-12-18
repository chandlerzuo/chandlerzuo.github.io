#!/usr/bin/env bash
# download -> aggregate HS6 to 8 sectors -> JSON for the interactive figures -> numbers quoted in the post
set -euo pipefail
cd "$(dirname "$0")"
bash code/download_data.sh
[ -s data/flows_sector.csv.gz ] || python3 -I code/aggregate_baci.py data/raw/BACI_HS92_V202601.zip data
python3 -I code/make_web_data.py data web/data
python3 -I code/post_numbers.py data web/data > outputs/post_numbers.txt
