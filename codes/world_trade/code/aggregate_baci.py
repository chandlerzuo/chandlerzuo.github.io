"""Collapse CEPII BACI (HS92, HS6 products) into 8 sector groups per year and country pair.

Input : data/raw/BACI_HS92_V202601.zip (one CSV per year, columns t,i,j,k,v,q;
        v = value in thousands of current USD, FOB; i = exporter, j = importer)
Output: data/flows_sector.csv.gz with columns year, exp, imp, sector, value_kusd
        data/country_codes.csv (BACI's own country table)

Usage: python -I code/aggregate_baci.py <path/to/BACI zip> <output data dir>
"""
import io
import re
import sys
import zipfile

import numpy as np
import pandas as pd

# HS 2-digit chapter -> sector group (8 groups, the most a categorical palette can carry).
SECTORS = [
    ("machinery", "Machinery & electronics", [(84, 85)]),
    ("fuels", "Fuels & ores", [(25, 27)]),
    ("chemicals", "Chemicals, plastics & rubber", [(28, 40)]),
    ("vehicles", "Vehicles & transport", [(86, 89)]),
    ("food", "Agriculture & food", [(1, 24)]),
    ("metals", "Metals, stone & gems", [(68, 83)]),
    ("textiles", "Textiles, apparel & leather", [(41, 43), (50, 67)]),
    ("other", "Other manufactures", [(44, 49), (90, 99)]),
]


def chapter_to_sector():
    lut = np.full(100, -1, dtype=np.int8)
    for idx, (_, _, ranges) in enumerate(SECTORS):
        for lo, hi in ranges:
            lut[lo:hi + 1] = idx
    assert (lut[1:98] >= 0).all(), "every HS chapter 01-97 needs a sector"
    return lut


def main(zip_path, out_dir):
    lut = chapter_to_sector()
    parts = []
    with zipfile.ZipFile(zip_path) as zf:
        names = zf.namelist()
        cc = [n for n in names if re.search(r"country_codes", n)]
        with zf.open(cc[0]) as fh:
            pd.read_csv(fh, dtype=str, keep_default_na=False).to_csv(f"{out_dir}/country_codes.csv", index=False)
        years = sorted(n for n in names if re.search(r"_Y\d{4}_", n))
        for name in years:
            with zf.open(name) as fh:
                df = pd.read_csv(fh, usecols=["t", "i", "j", "k", "v"],
                                 dtype={"t": np.int16, "i": np.int16, "j": np.int16, "k": str, "v": np.float64})
            chapter = df["k"].str.strip().str.zfill(6).str[:2].astype(np.int16).to_numpy()
            df["sector"] = lut[chapter]
            if (df["sector"] < 0).any():
                bad = sorted(set(chapter[df["sector"].to_numpy() < 0]))
                raise ValueError(f"{name}: unmapped HS chapters {bad}")
            g = (df.groupby(["t", "i", "j", "sector"], as_index=False)["v"].sum()
                   .rename(columns={"t": "year", "i": "exp", "j": "imp", "v": "value_kusd"}))
            print(f"{name}: {len(df):,} rows -> {len(g):,}; total {g.value_kusd.sum() / 1e9:,.2f} trn USD", flush=True)
            parts.append(g)
    out = pd.concat(parts, ignore_index=True)
    out["value_kusd"] = out["value_kusd"].round(1)
    out.to_csv(f"{out_dir}/flows_sector.csv.gz", index=False)
    pd.DataFrame([(i, k, lbl) for i, (k, lbl, _) in enumerate(SECTORS)],
                 columns=["sector", "key", "label"]).to_csv(f"{out_dir}/sectors.csv", index=False)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
