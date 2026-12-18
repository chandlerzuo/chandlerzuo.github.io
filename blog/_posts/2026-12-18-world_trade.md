---
layout: post
title: Thirty Years of World Trade, Country by Country and Sector by Sector
author: <a href="http://chandlerzuo.github.io/">Chandler</a>
topic: finance
---

Every year, about two hundred countries sell goods to each other. Each of those country pairs is a flow with a direction, a size, and a mix of products. This post puts all of them, from 1995 to 2024, on one interactive map. Arrows go from exporter to importer, and an arrow's width is the value of the flow. Clicking an arrow opens what that flow is made of, year by year. Clicking a country opens who it trades with, year by year.

The short version. World goods trade grew from $5.1 trillion in 1995 to $22.8 trillion in 2024, 4.5 times larger in current dollars. Over the same thirty years, the title of world's largest trade flow changed hands twice: Canada to the United States until 2006, China to the United States from 2007 to 2022, and Mexico to the United States since 2023. China is now the largest trading partner of 81 of the 186 countries that trade more than $1 billion a year. In 1995 it was the largest partner of 3.

**1. The data**

The numbers are from BACI, a dataset built by CEPII, a French research institute, from the UN Comtrade customs records ([CEPII BACI](https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37), release 202601, HS 1992 product codes). Every country's customs office reports what it exports and what it imports. Each flow is therefore reported twice, once by the exporter and once by the importer, and the two reports rarely agree. Importers record values including freight and insurance, partners classify products differently, and some countries report late or not at all. BACI turns the two reports into one number per flow: it removes the estimated freight and insurance from import values, weights each country's report by how reliable that country's reports have been, and uses the partner's report when one side is missing. The result is one value for every exporter, importer, product and year, with products at the 6-digit level of the Harmonized System (about 5,000 products). The values are in current US dollars, so they include inflation. The data covers goods only. Services such as tourism, software and finance are not in it.

<link rel="stylesheet" href="/codes/world_trade/web/trade_viz.css">

Five thousand products are too many to show, so I group them into eight sectors by their 2-digit HS chapter:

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

**2. The map**

Press ▶ to play the thirty years, or drag the slider. Hovering over an arrow shows its value and what share of the exporter's exports and the importer's imports it is. In the world view, the arrows are the 50, 100 or 200 largest flows of the year, and arrow widths use the same scale in every year, so the map visibly fills in as trade grows. Selecting a country, by clicking it or picking it from the list, switches the map to that country's flows with its seven largest partners, in the partner colours of Figure 3. Small European and East Asian countries crowd together at world scale. Use the zoom buttons, or drag and pinch (Ctrl + scroll on a mouse), to look closer.


<div id="trade-viz" data-base="/codes/world_trade/web/data/"></div>
<script src="https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js"></script>
<script src="/codes/world_trade/web/trade_viz.js"></script>

Figure 2 opens on the largest flow of 2024, Mexico to the United States, and Figure 3 on Mexico. The vertical line in both marks the year on the slider. The "Share" buttons rescale either chart to 100%, which makes changes in mix easier to see than changes in size. "Show table" lists the numbers behind each chart.

**3. How much the world trades**

World goods trade grew 5.3% a year in current dollars from 1995 to 2024. It did not grow smoothly. It fell four times:

- *2008–09: −23%.* The financial crisis. This one was a genuine collapse in volume: trade outside fuels also fell 20%.
- *2014–16: −15%.* Mostly prices. Oil prices halved and the dollar strengthened, and fuels account for 59% of the fall. Trade outside fuels fell 7%.
- *2019–20: −7.5%.* The pandemic. Fuels again account for more than half of the fall.
- *2022–23: −5%.* Energy prices came back down after their 2022 spike. Two-thirds of this fall is fuels; trade outside fuels fell 2%.

The sector mix is more stable than one might expect. Machinery and electronics was 28% of world trade in 1995 and 27% in 2024. The two sectors that moved are fuels and ores, which went from 8% to 19% at the 2008 commodity peak and was still 15% in 2024, and textiles, apparel and leather, which fell from 9% to 5%. Textile and clothing trade did grow, 2.4 times over the thirty years, but everything else grew faster.

Trade also became less concentrated. In 1995 the 100 largest flows carried half of all world trade. By 2008 they carried 40%, and in 2024 42%. More of world trade now runs through mid-sized corridors that never make the top 100.

**4. Three holders of the largest flow**

From 1995 to 2006 the largest single flow in the world was Canada's exports to the United States, $142 billion in 1995 and $296 billion in 2006. In 2007 China's exports to the United States passed it, at $319 billion, and stayed the largest flow for sixteen years, peaking at $563 billion in 2022. In 2023 Mexico's exports to the United States passed China's, $465 billion against $437 billion, and the gap widened in 2024 to $491 billion against $449 billion.

Click the China → United States arrow and switch Figure 2 to "Share" to see how the flow changed in content. In 1995, 35% of it was textiles, apparel and leather and 26% was machinery and electronics. By 2018 machinery and electronics were 49% and textiles 13%. Mexico's exports to the United States have kept roughly the same mix the whole time: about 40% machinery and electronics, and a vehicles share that grew from 17% to 28%. The flow that passed China's in 2023 is mostly cars, car parts, computers and electrical equipment.

Two other flows grew at the same time as US imports from China stopped growing. Vietnam's exports to the United States went from almost nothing in 1995 to $50 billion in 2018 and $140 billion in 2024. In 1995, 86% of them were food. In 2024, 51% are machinery and electronics. China's exports to Vietnam grew from $67 billion in 2018 to $159 billion in 2024, and half of them are also machinery and electronics. The data can't show where a particular Vietnamese export's parts came from. But the two flows growing together is what a supply chain looks like when its final assembly moves from China to Vietnam.

**5. China as everyone's largest partner**

China's share of world exports went from 4.5% in 1995 to 10.6% in 2008 and 15.7% in 2024, $3.6 trillion. Its share of world imports went from 2.7% to 9.5%. Over the same years the US share of world exports fell from 12.3% to 8.2%, Germany's from 9.7% to 6.6% and Japan's from 9.2% to 3.3%.

One way to see what that means for other countries is to ask, for each country, which partner it trades with most (exports plus imports):

| Year | Countries trading > $1 bn | Largest partner is China | … the United States | … Germany |
|---|---|---|---|---|
| 1995 | 138 | 3 | 37 | 27 |
| 2000 | 162 | 7 | 45 | 22 |
| 2008 | 181 | 25 | 36 | 19 |
| 2018 | 186 | 63 | 29 | 24 |
| 2024 | 186 | 81 | 26 | 22 |

Pick almost any country in Africa, South America or Asia in Figure 3 and the same picture appears: China's band is thin in the 1990s and the largest by the 2010s.

**6. Russia turns east**

Pick Russia in Figure 3 and press play. In 2021 its largest partners were China, Germany and the United States. Russia's exports to Germany were $23 billion in 2021, then $31 billion in 2022 as gas prices spiked, then $2 billion in 2024. Over the same years its exports to China went from $73 billion to $130 billion, 78% of it fuels, and China's exports to Russia from $73 billion to $114 billion. Those exports changed in content too: vehicles were 23% of them in 2024, and in 2018 they were mostly machinery and electronics (48%), with clothing second (14%).

**7. What the figures leave out**

- *Goods only.* Services trade, about a quarter of all world trade, is not in BACI, so countries that mostly export services, such as the United Kingdom, India and Ireland, look smaller here than in their balance of payments.
- *Current dollars.* The values include inflation and changes in commodity prices and exchange rates. A real-terms version would need a price index for each sector and country, which does not exist at this level.
- *Re-exports.* Hong Kong is China's second-largest export destination ($277 billion in 2024), but most of it is re-exported onwards. BACI records the flow where the customs records put it.
- *Borders change.* Belgium-Luxembourg (reported jointly until 1998), Sudan before South Sudan's independence in 2011, and Serbia and Montenegro (until 2005) are folded into Belgium, Sudan and Serbia, so each country's line is unbroken.
- *Partners are fixed per country.* Figure 3 names the seven largest partners over the whole 1995–2024 period; everyone else is "Rest of world". A partner that rose only recently may sit in "Rest of world" for a country whose trade it now leads.
- *2024 is the latest year.* BACI lags by about a year, so the 2025 tariff changes are not yet in the data.

*Reproducibility.* Full source code is available at
[github.com/chandlerzuo/chandlerzuo.github.io/tree/master/codes/world_trade](https://github.com/chandlerzuo/chandlerzuo.github.io/tree/master/codes/world_trade);
`run_all.sh` downloads the BACI release (2.4 GB) and Natural Earth's country label points and rebuilds every file the figures read. `aggregate_baci.py` adds up the 270 million product-level rows into the eight sectors for each year, exporter and importer. `make_web_data.py` writes the JSON behind the figures. `post_numbers.py` prints every number quoted in this post. The figures are drawn with [D3](https://d3js.org) on the [world-atlas](https://github.com/topojson/world-atlas) map from Natural Earth.

*(c)2017-2026 CHANDLER ZUO ALL RIGHTS PRESERVED*
