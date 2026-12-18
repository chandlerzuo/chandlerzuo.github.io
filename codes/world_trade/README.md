# Thirty Years of World Trade — interactive map of bilateral goods trade by sector, 1995–2024

Every exporter → importer flow of goods in every year from 1995 to 2024, from CEPII BACI
(release 202601, HS 1992 6-digit products, values in current USD), grouped into 8 sectors.
The blog post embeds three linked D3 figures: a world map whose arrow widths are the flow
values (Figure 1), the sector mix of a clicked flow over time (Figure 2), and the partner mix
of a clicked country over time (Figure 3).

## Layout

```
world_trade/
├── run_all.sh                 # download -> aggregate -> web JSON -> numbers quoted in the post
├── code/
│   ├── download_data.sh       # BACI zip (2.4 GB) and Natural Earth 1:50m countries, cached
│   ├── aggregate_baci.py      # 270M HS6 rows -> year x exporter x importer x 8 sectors
│   ├── make_web_data.py       # JSON the figures read (web/data/)
│   └── post_numbers.py        # prints every number in the post
├── data/                      # NOT committed; created by run_all.sh
│   ├── raw/                   # BACI_HS92_V202601.zip
│   ├── raw_geo/               # ne_50m_admin_0_countries.geojson (label points, ISO codes)
│   ├── flows_sector.csv.gz    # year, exp, imp, sector, value_kusd (BACI country codes)
│   ├── country_codes.csv      # BACI's country table
│   └── sectors.csv            # sector id, key, label
├── web/                       # committed; served by GitHub Pages
│   ├── trade_viz.js / .css    # the three figures (needs d3 v7 + topojson-client v3)
│   └── data/
│       ├── meta.json          # years, sectors, countries (name, map point, exports/imports per year), world totals
│       ├── flows.json         # top 200 directed flows of each year (world-view map)
│       └── country/ISO3.json  # loaded on click: 7 largest partners + rest (exports, imports)
│                              # and sector series for every flow the page can draw at that country
└── outputs/post_numbers.txt
```

Sectors (HS 2-digit chapters): machinery & electronics 84–85; fuels & ores 25–27; chemicals,
plastics & rubber 28–40; vehicles & transport 86–89; agriculture & food 01–24; metals, stone &
gems 68–83; textiles, apparel & leather 41–43 and 50–67; other manufactures 44–49 and 90–97.

Belgium-Luxembourg (to 1998), Sudan (to 2011) and Serbia and Montenegro (to 2005) are merged
into Belgium, Sudan and Serbia. BACI's "Other Asia, nes" is Taiwan.

The write-up is the blog post `blog/_posts/2026-12-18-world_trade.md`.
