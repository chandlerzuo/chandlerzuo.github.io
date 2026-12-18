# Thirty Years of World Trade — interactive map of bilateral goods trade by sector, 1995–2024

Every exporter → importer flow of goods in every year from 1995 to 2024, from CEPII BACI
(release 202601, HS 1992 6-digit products), grouped into 8 sectors and converted to 2024 US
dollars with the annual average of US CPI-U (FRED CPIAUCNS).
The blog post embeds three linked D3 charts: a world map whose arrow widths are the flow values;
a sector chart for a clicked flow; and a partner chart for a clicked country. The last two share
one horizontal flow diagram for the slider's year: a bar of imports split into segments (sectors,
or partners) across the top, arrows into the country's dot, arrows out to a bar of exports across
the bottom. Bars use one scale fixed across years; dot area is on one scale for every chart.

## Layout

```
world_trade/
├── run_all.sh                 # download -> aggregate -> deflate + web JSON
├── code/
│   ├── download_data.sh       # BACI zip (2.4 GB), US CPI-U, Natural Earth 1:50m countries, cached
│   ├── aggregate_baci.py      # 270M HS6 rows -> year x exporter x importer x 8 sectors
│   └── make_web_data.py       # deflates to 2024 dollars, writes the JSON the figures read (web/data/)
├── data/                      # NOT committed; created by run_all.sh
│   ├── raw/                   # BACI_HS92_V202601.zip
│   ├── raw_geo/               # ne_50m_admin_0_countries.geojson (label points, ISO codes)
│   ├── raw_cpi/               # CPIAUCNS.csv (monthly US CPI-U)
│   ├── flows_sector.csv.gz    # year, exp, imp, sector, value_kusd (BACI country codes)
│   ├── country_codes.csv      # BACI's country table
│   └── sectors.csv            # sector id, key, label
├── web/                       # committed; served by GitHub Pages
│   ├── trade_viz.js / .css    # the three figures (needs d3 v7 + topojson-client v3)
│   └── data/                  # all values in millions of 2024 USD
│       ├── meta.json          # years, sectors, countries (name, map point, exports/imports per year), world totals
│       ├── flows.json         # top 200 directed flows of each year (world-view map)
│       └── country/ISO3.json  # loaded on click: 7 largest partners + rest (exports, imports)
│                              # and sector series for every flow the page can draw at that country (both directions)
```

Sectors (HS 2-digit chapters): machinery & electronics 84–85; fuels & ores 25–27; chemicals,
plastics & rubber 28–40; vehicles & transport 86–89; agriculture & food 01–24; metals, stone &
gems 68–83; textiles, apparel & leather 41–43 and 50–67; other manufactures 44–49 and 90–97.

Belgium-Luxembourg (to 1998), Sudan (to 2011) and Serbia and Montenegro (to 2005) are merged
into Belgium, Sudan and Serbia. BACI's "Other Asia, nes" is Taiwan.

The write-up is the blog post `blog/_posts/2026-12-18-world_trade.md`.
