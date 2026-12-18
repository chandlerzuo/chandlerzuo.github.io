---
layout: post
title: Who Sells What to Whom - An Explorer of World Trade, 1995-2024
author: <a href="http://chandlerzuo.github.io/">Chandler</a>
topic: finance
---

<link rel="stylesheet" href="/codes/world_trade/web/trade_viz.css">

Every year some two hundred countries sell goods to one another. Each pair of countries is a flow with a direction, a size and a mix of products. The explorer below puts every one of those flows from 1995 to 2024 on a single map, in 2024 dollars, and lets the reader take any of them apart: by sector, and by trading partner.

<div id="trade-viz" data-base="/codes/world_trade/web/data/"></div>
<script src="https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js"></script>
<script src="/codes/world_trade/web/trade_viz.js"></script>

**How to read it**

*Figure 1, the map.* Each arrow runs from exporter to importer, and its width is the value of the flow, on one scale for every year. Press ▶ to play the thirty years, or drag the slider; choose to show the 50, 100 or 200 largest flows. Europe and East Asia are crowded at world scale, so use the zoom buttons, or drag and pinch (Ctrl + scroll with a mouse). Selecting a country, by clicking it or picking it from the list, switches the map to that country's trade with its seven largest partners.

*Figure 2, a flow by sector.* Clicking an arrow shows what that flow is made of, year by year, in eight sectors. "Share" rescales it to 100%; a link swaps to the flow in the opposite direction.

*Figure 3, a country and its partners.* For the year on the slider, the left bar is the selected country's imports, split by where they come from, and the right bar is its exports, split by where they go. Both bars use one scale, fixed across the years, so they grow and shrink as the slider moves. Arrows run from each supplier into the country and out from the country to each customer, with widths proportional to value. The area of the central dot is proportional to the country's exports plus imports, on a scale shared by every country and every year. Partner colours match those on the map. Clicking an arrow or a segment opens that flow in Figure 2.

"Show table" under Figures 2 and 3 lists the numbers behind them.

---

**DATA DETAILS**

*Data and code: [github.com/chandlerzuo/chandlerzuo.github.io/tree/master/codes/world_trade](https://github.com/chandlerzuo/chandlerzuo.github.io/tree/master/codes/world_trade).*

**Source.** BACI, built by CEPII from UN Comtrade customs records ([release 202601](https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37), HS 1992 nomenclature). Each flow is reported twice, by the exporter and by the importer, and the two rarely agree; BACI reconciles them into one free-on-board value per exporter, importer, 6-digit product (about 5,000 of them) and year, filling a missing side from the partner's report. It covers 1995-2024 and goods only: services are not included.

**Inflation.** BACI reports current US dollars. Every value here is converted to 2024 dollars with the annual average of the US consumer price index for all urban consumers (CPI-U, [FRED series CPIAUCNS](https://fred.stlouisfed.org/series/CPIAUCNS)). A 1995 dollar is worth 2.06 dollars of 2024. One deflator is applied to every country and sector, so the adjustment removes general US inflation, not changes in the relative prices of oil, chips or clothing.

**Sectors.** Products are grouped by their 2-digit HS chapter:

| Sector | HS chapters | Examples |
|---|---|---|
| Machinery & electronics | 84–85 | computers, phones, chips, engines, industrial machines |
| Fuels & ores | 25–27 | crude oil, gas, coal, iron ore, salt, cement |
| Chemicals, plastics & rubber | 28–40 | pharmaceuticals, fertilisers, plastics, tyres |
| Vehicles & transport | 86–89 | cars, car parts, aircraft, ships |
| Agriculture & food | 01–24 | grains, meat, soybeans, beverages, tobacco |
| Metals, stone & gems | 68–83 | steel, aluminium, copper, gold, diamonds, glass |
| Textiles, apparel & leather | 41–43, 50–67 | fabric, clothing, shoes, handbags |
| Other manufactures | 44–49, 90–97 | medical and optical instruments, furniture, toys, paper, wood, art |

**Partners.** The seven partners named for each country are its largest over 1995-2024 by exports plus imports; everyone else is "Rest of world", so a partner that rose only recently may sit there.

**Borders.** Belgium-Luxembourg (reported jointly until 1998), Sudan before South Sudan's independence in 2011, and Serbia and Montenegro (until 2005) are folded into Belgium, Sudan and Serbia. BACI's "Other Asia, n.e.s." is Taiwan. Hong Kong's imports include goods that are re-exported onwards.

**Reproducibility.** `run_all.sh` downloads BACI (2.4GB), the CPI series and Natural Earth's country boundaries, and rebuilds every file the figures read. `aggregate_baci.py` sums the 270m product-level rows into eight sectors for each year, exporter and importer; `make_web_data.py` deflates them and writes the JSON behind the figures. The figures are drawn with [D3](https://d3js.org) on the [world-atlas](https://github.com/topojson/world-atlas) map.

*(c)2017-2026 CHANDLER ZUO ALL RIGHTS PRESERVED*
