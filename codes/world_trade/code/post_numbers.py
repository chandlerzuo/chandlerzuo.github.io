"""Print every number quoted in the blog post.

Usage: python -I code/post_numbers.py <data dir> <web data dir>   (> outputs/post_numbers.txt)
"""
import json
import sys

import pandas as pd

data_dir, web_dir = sys.argv[1], sys.argv[2]
meta = json.load(open(f"{web_dir}/meta.json"))
flows = json.load(open(f"{web_dir}/flows.json"))
years, sectors, C = meta["years"], meta["sectors"], meta["countries"]
y0, y1 = years[0], years[-1]
name = {i: c["name"] for i, c in enumerate(C)}
idx = {c["iso3"]: i for i, c in enumerate(C)}
world = [sum(s[t] for s in meta["world"]) for t in range(len(years))]
T = lambda y: years.index(y)

print("== World goods trade (trn USD, current)")
for y in years:
    print(f"  {y}: {world[T(y)] / 1e6:6.2f}")
n = y1 - y0
print(f"  growth {y0}->{y1}: x{world[-1] / world[0]:.2f}, CAGR {((world[-1] / world[0]) ** (1 / n) - 1) * 100:.1f}%")
for a, b in [(2008, 2009), (2014, 2016), (2019, 2020), (2022, 2023)]:
    print(f"  {a}->{b}: {(world[T(b)] / world[T(a)] - 1) * 100:+.1f}%")

print("\n== Sector shares of world trade")
for k, s in enumerate(sectors):
    w = meta["world"][k]
    print(f"  {s:32s} {y0}: {w[0] / world[0] * 100:5.1f}%  2008: {w[T(2008)] / world[T(2008)] * 100:5.1f}%  "
          f"{y1}: {w[-1] / world[-1] * 100:5.1f}%  x{w[-1] / w[0]:.1f}")

print("\n== Share of world exports / imports")
for iso in ["CHN", "USA", "DEU", "JPN", "MEX", "VNM", "IND", "KOR", "RUS"]:
    c = C[idx[iso]]
    print(f"  {c['name']:14s} ex {y0} {c['ex'][0] / world[0] * 100:4.1f}% 2008 {c['ex'][T(2008)] / world[T(2008)] * 100:4.1f}% "
          f"{y1} {c['ex'][-1] / world[-1] * 100:4.1f}% | im {y0} {c['im'][0] / world[0] * 100:4.1f}% {y1} {c['im'][-1] / world[-1] * 100:4.1f}%"
          f" | ex {y0} {c['ex'][0] / 1e3:.0f}bn {y1} {c['ex'][-1] / 1e3:.0f}bn")

print("\n== Largest flows")
for y in [y0, 2008, 2018, y1]:
    tops = flows[str(y)][:8]
    print(f"  {y}: " + "; ".join(f"{name[e]}->{name[m]} {v / 1e3:.0f}bn" for e, m, v in tops))
    s100 = sum(v for _, _, v in flows[str(y)][:100])
    print(f"     top 100 flows = {s100 / world[T(y)] * 100:.0f}% of world trade")

def pair(e, m):
    doc = json.load(open(f"{web_dir}/country/{C[e]['iso3']}.json"))
    return doc["pairs"].get(f"{e}-{m}")

print("\n== Selected flows (bn USD) and sector mix")
for a, b in [("CHN", "USA"), ("MEX", "USA"), ("USA", "CHN"), ("VNM", "USA"), ("RUS", "DEU"), ("RUS", "CHN"), ("CHN", "RUS"), ("DEU", "CHN"), ("CHN", "VNM")]:
    secs = pair(idx[a], idx[b])
    if secs is None:
        print(f"  {a}->{b}: not stored"); continue
    tot = [sum(s[t] for s in secs) for t in range(len(years))]
    pk = max(range(len(years)), key=lambda t: tot[t])
    print(f"  {a}->{b}: {y0} {tot[0] / 1e3:.0f}, 2008 {tot[T(2008)] / 1e3:.0f}, 2018 {tot[T(2018)] / 1e3:.0f}, 2021 {tot[T(2021)] / 1e3:.0f}, "
          f"2022 {tot[T(2022)] / 1e3:.0f}, {y1} {tot[-1] / 1e3:.0f}; peak {years[pk]} {tot[pk] / 1e3:.0f}")
    for t in (0, T(2018), len(years) - 1):
        mix = sorted(((secs[k][t] / tot[t], sectors[k]) for k in range(len(sectors)) if tot[t]), reverse=True)[:3]
        print(f"      {years[t]}: " + ", ".join(f"{s} {sh * 100:.0f}%" for sh, s in mix))

print("\n== Largest partner (exports + imports) of each country")
f = pd.read_csv(f"{data_dir}/flows_sector.csv.gz")
f = f.groupby(["year", "exp", "imp"], as_index=False)["value_kusd"].sum()
cc = pd.read_csv(f"{data_dir}/country_codes.csv", dtype=str, keep_default_na=False)
iso = dict(zip(cc.country_code.astype(int), cc.country_iso3))
MERGE = {58: 56, 736: 729, 891: 688}
f["exp"] = f.exp.replace(MERGE); f["imp"] = f.imp.replace(MERGE)
a = f.rename(columns={"exp": "c", "imp": "p"}); b = f.rename(columns={"imp": "c", "exp": "p"})
both = pd.concat([a, b]).groupby(["year", "c", "p"], as_index=False)["value_kusd"].sum()
both = both[both.c != both.p]
ctot = both.groupby(["year", "c"])["value_kusd"].sum()
big = ctot[ctot > 1e6].reset_index()[["year", "c"]]  # countries trading > $1bn that year
top = both.sort_values("value_kusd").groupby(["year", "c"]).tail(1).merge(big)
for y in [y0, 2000, 2008, 2018, y1]:
    t = top[top.year == y]
    vc = t.p.map(iso).value_counts()
    print(f"  {y}: {len(t)} countries; top partner is CHN for {vc.get('CHN', 0)}, USA for {vc.get('USA', 0)}, "
          f"DEU for {vc.get('DEU', 0)}")
