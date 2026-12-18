"""Build the JSON files the interactive figures read.

Inputs (from aggregate_baci.py and download_data.sh):
  data/flows_sector.csv.gz, data/country_codes.csv, data/sectors.csv,
  data/raw_geo/ne_50m_admin_0_countries.geojson (Natural Earth, for label points)
  data/raw_cpi/CPIAUCNS.csv (US CPI-U, FRED; annual averages deflate every value to BASE_YEAR dollars)
Outputs in outputs/web/:
  meta.json          years, sectors, countries (name, map point, world-atlas id),
                     per-country exports/imports per year, world totals by sector
  flows.json         per year, the TOP_FLOWS largest directed flows [exp, imp, value]
  country/<ISO3>.json  partner series (top N_PARTNERS + rest, exports and imports)
                     and sector series for every directed flow the page can draw
                     that starts or ends at this country
All values are millions of BASE_YEAR US dollars (deflated by US CPI-U).

Usage: python -I code/make_web_data.py <data dir> <outputs/web dir>
"""
import json
import os
import sys

import numpy as np
import pandas as pd

BASE_YEAR = 2024
TOP_FLOWS = 200        # flows per year kept for the world map
N_PARTNERS = 7         # partners named in the country chart (8th slot = rest of world)

# BACI codes that Natural Earth knows under another ISO3, and display names.
ISO_FIX = {"S19": "TWN"}  # BACI "Other Asia, nes" is Taiwan
MERGE = {58: 56, 736: 729, 891: 688}  # Belgium-Luxembourg -> Belgium, Sudan (...2011) -> Sudan, Serbia & Montenegro -> Serbia
NAME_FIX = {
    "TWN": "Taiwan", "USA": "United States", "KOR": "South Korea", "PRK": "North Korea",
    "HKG": "Hong Kong", "MAC": "Macau", "RUS": "Russia", "IRN": "Iran", "VNM": "Vietnam",
    "SYR": "Syria", "LAO": "Laos", "BOL": "Bolivia", "VEN": "Venezuela", "TZA": "Tanzania",
    "MDA": "Moldova", "CZE": "Czechia", "COD": "DR Congo", "COG": "Congo", "GBR": "United Kingdom",
    "ARE": "United Arab Emirates", "SAU": "Saudi Arabia", "BIH": "Bosnia and Herzegovina",
    "MKD": "North Macedonia", "CIV": "Côte d'Ivoire", "TUR": "Türkiye", "DOM": "Dominican Republic",
    "CAF": "Central African Rep.", "FSM": "Micronesia", "PSE": "Palestine",
}


def r1(x):
    """Round to 1 decimal (millions USD) and return plain floats for JSON."""
    return [round(float(v), 1) for v in x]


def load_points(geo_path):
    with open(geo_path) as fh:
        gj = json.load(fh)
    pts = {}
    for f in gj["features"]:
        p = f["properties"]
        n3 = p.get("ISO_N3")
        rec = {"lon": round(p["LABEL_X"], 2), "lat": round(p["LABEL_Y"], 2),
               "n3": n3 if n3 and n3 != "-99" else None}
        for key in ("ISO_A3", "ISO_A3_EH", "ADM0_A3"):
            code = p.get(key)
            if code and code != "-99" and code not in pts:
                pts[code] = rec
    return pts


def main(data_dir, web_dir):
    os.makedirs(f"{web_dir}/country", exist_ok=True)
    flows = pd.read_csv(f"{data_dir}/flows_sector.csv.gz")
    flows["value"] = flows.pop("value_kusd") / 1e3           # -> millions of current USD
    cpi = pd.read_csv(f"{data_dir}/raw_cpi/CPIAUCNS.csv", parse_dates=["observation_date"])
    cpi = cpi.groupby(cpi.observation_date.dt.year)["CPIAUCNS"].agg(["mean", "size"])
    assert (cpi.loc[sorted(flows.year.unique()), "size"] == 12).all(), "need 12 CPI months per year"
    factor = cpi["mean"].loc[BASE_YEAR] / cpi["mean"]
    flows["value"] *= flows.year.map(factor)                  # -> millions of BASE_YEAR USD
    # Fold pre-split entities into their successor so each country's series is unbroken.
    for col in ("exp", "imp"):
        flows[col] = flows[col].replace(MERGE)
    flows = flows[flows.exp != flows.imp]
    flows = flows.groupby(["year", "exp", "imp", "sector"], as_index=False)["value"].sum()
    sectors = pd.read_csv(f"{data_dir}/sectors.csv")
    cc = pd.read_csv(f"{data_dir}/country_codes.csv", dtype=str, keep_default_na=False)
    years = sorted(flows.year.unique().tolist())
    Y, S = len(years), len(sectors)
    yidx = {y: i for i, y in enumerate(years)}

    # ---- countries: keep every code that trades; attach map points where Natural Earth has one
    cc["iso3"] = cc["country_iso3"].replace(ISO_FIX)
    used = sorted(set(flows.exp) | set(flows.imp))
    cc = cc[cc.country_code.astype(int).isin(used)].copy()
    pts = load_points(f"{data_dir}/raw_geo/ne_50m_admin_0_countries.geojson")
    countries, code2idx = [], {}
    for _, row in cc.sort_values("iso3").iterrows():
        iso = row.iso3
        pt = pts.get(iso)
        code2idx[int(row.country_code)] = len(countries)
        countries.append({"iso3": iso, "name": NAME_FIX.get(iso, row.country_name),
                          "lon": pt["lon"] if pt else None, "lat": pt["lat"] if pt else None,
                          "n3": pt["n3"] if pt else None})
    flows["e"] = flows.exp.map(code2idx)
    flows["m"] = flows.imp.map(code2idx)
    assert flows[["e", "m"]].notna().all().all()
    C = len(countries)
    assert len({c["iso3"] for c in countries}) == C, "duplicate ISO3 codes"

    tot = flows.groupby(["year", "e", "m"], as_index=False)["value"].sum()
    ex = np.zeros((C, Y)); im = np.zeros((C, Y))
    for (y, e), v in tot.groupby(["year", "e"])["value"].sum().items():
        ex[e, yidx[y]] = v
    for (y, m), v in tot.groupby(["year", "m"])["value"].sum().items():
        im[m, yidx[y]] = v
    for i, c in enumerate(countries):
        c["ex"], c["im"] = r1(ex[i]), r1(im[i])

    world = np.zeros((S, Y))
    for (y, s), v in flows.groupby(["year", "sector"])["value"].sum().items():
        world[s, yidx[y]] = v

    # ---- world-map flows: top TOP_FLOWS directed flows per year, among mappable countries
    mappable = np.array([c["lon"] is not None for c in countries])
    tm = tot[mappable[tot.e] & mappable[tot.m]]
    top = tm.sort_values("value", ascending=False).groupby("year").head(TOP_FLOWS)
    flows_json = {str(y): [[int(r.e), int(r.m), round(r.value, 1)] for r in g.itertuples()]
                  for y, g in top.groupby("year")}
    map_pairs = set(zip(top.e, top.m))

    # ---- per-country files
    sec = flows.groupby(["e", "m", "sector", "year"])["value"].sum()
    pair_total = tot.groupby(["e", "m"])["value"].sum()

    def sector_series(e, m):
        arr = np.zeros((S, Y))
        if (e, m) in pair_total.index:
            for (s, y), v in sec.loc[(e, m)].items():
                arr[s, yidx[y]] = v
        return [r1(row) for row in arr]

    by_e = {e: g for e, g in tot.groupby("e")}
    by_m = {m: g for m, g in tot.groupby("m")}
    for i, c in enumerate(countries):
        out_g = by_e.get(i, tot.iloc[0:0]); in_g = by_m.get(i, tot.iloc[0:0])
        both = (out_g.groupby("m")["value"].sum().rename_axis("p")
                .add(in_g.groupby("e")["value"].sum().rename_axis("p"), fill_value=0))
        partners = [int(p) for p in both.sort_values(ascending=False).index[:N_PARTNERS]]

        def per_year(g, key, p):
            arr = np.zeros(Y)
            for r in g[g[key] == p].itertuples():
                arr[yidx[r.year]] = r.value
            return arr

        p_ex = [per_year(out_g, "m", p) for p in partners]
        p_im = [per_year(in_g, "e", p) for p in partners]
        rest_ex = ex[i] - np.sum(p_ex, axis=0) if partners else ex[i]
        rest_im = im[i] - np.sum(p_im, axis=0) if partners else im[i]

        # every directed flow the page may draw that touches this country
        pairs = {(i, p) for p in partners} | {(p, i) for p in partners}
        pairs |= {(e, m) for (e, m) in map_pairs if i in (e, m)}
        pairs |= {(m, e) for (e, m) in pairs}          # the sector chart shows both directions of a pair
        doc = {
            "partners": partners,
            "ex": [r1(a) for a in p_ex] + [r1(np.maximum(rest_ex, 0))],
            "im": [r1(a) for a in p_im] + [r1(np.maximum(rest_im, 0))],
            "pairs": {f"{e}-{m}": sector_series(e, m) for (e, m) in sorted(pairs)},
        }
        with open(f"{web_dir}/country/{c['iso3']}.json", "w") as fh:
            json.dump(doc, fh, separators=(",", ":"))

    meta = {"years": years, "sectors": sectors.label.tolist(), "countries": countries,
            "world": [r1(row) for row in world], "base_year": BASE_YEAR,
            "cpi_factor": [round(float(factor.loc[y]), 4) for y in years],
            "units": f"millions of {BASE_YEAR} US dollars (US CPI-U)"}
    with open(f"{web_dir}/meta.json", "w") as fh:
        json.dump(meta, fh, separators=(",", ":"))
    with open(f"{web_dir}/flows.json", "w") as fh:
        json.dump(flows_json, fh, separators=(",", ":"))
    unmapped = [c["name"] for c in countries if c["lon"] is None]
    print(f"{C} countries ({len(unmapped)} without a map point: {', '.join(unmapped)})")
    print(f"years {years[0]}-{years[-1]}; {len(map_pairs)} distinct map flows")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
