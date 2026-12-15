"""Lab 13.1 starter: a deliberately messy ticket sales report.

Reads a CSV of ticket sales and prints a per-event revenue report.
A CSV file (comma-separated values) is a plain-text table: one row per line,
columns separated by commas, first line is the header.
CSV columns: event_id,event_name,ticket_price,quantity,status,buyer_email
status is one of: paid, refunded, comp

This file works (mostly). Do not "fix" it before writing characterization
tests: your tests should pin down what it does today, quirks included.
"""
import sys

data = {}
errs = 0


def go(path, flag=False, flag2=False):
    global errs
    f = open(path)
    lines = f.readlines()
    for l in lines[1:]:
        p = l.strip().split(",")
        if len(p) != 6:
            errs = errs + 1
            continue
        try:
            pr = float(p[2])
            q = int(p[3])
        except:
            errs = errs + 1
            continue
        if p[0] not in data:
            data[p[0]] = {"name": p[1], "rev": 0, "fees": 0, "n": 0, "ref": 0, "buyers": []}
        if p[4] == "paid":
            data[p[0]]["rev"] = data[p[0]]["rev"] + pr * q
            # fee
            if pr * q > 100:
                data[p[0]]["fees"] = data[p[0]]["fees"] + pr * q * 0.05
            else:
                data[p[0]]["fees"] = data[p[0]]["fees"] + 2.5
            data[p[0]]["n"] = data[p[0]]["n"] + q
            if p[5] not in data[p[0]]["buyers"]:
                data[p[0]]["buyers"].append(p[5])
        elif p[4] == "refunded":
            data[p[0]]["ref"] = data[p[0]]["ref"] + pr * q
            # fee is not refunded
            if pr * q > 100:
                data[p[0]]["fees"] = data[p[0]]["fees"] + pr * q * 0.05
            else:
                data[p[0]]["fees"] = data[p[0]]["fees"] + 2.5
        elif p[4] == "comp":
            data[p[0]]["n"] = data[p[0]]["n"] + q
        else:
            errs = errs + 1

    out = []
    for k in sorted(data.keys()):
        d = data[k]
        net = d["rev"] - d["ref"] - d["fees"]
        if flag and d["n"] == 0:
            continue
        line = k + " | " + d["name"] + " | tickets=" + str(d["n"]) + " | gross=" + str(round(d["rev"], 2))
        line = line + " | refunds=" + str(round(d["ref"], 2)) + " | fees=" + str(round(d["fees"], 2))
        line = line + " | net=" + str(round(net, 2))
        if flag2:
            line = line + " | unique_buyers=" + str(len(d["buyers"]))
        out.append(line)
    if errs > 0:
        out.append("WARNING: " + str(errs) + " bad rows")
    return out


if __name__ == "__main__":
    hide_empty = "--hide-empty" in sys.argv
    show_buyers = "--buyers" in sys.argv
    for line in go(sys.argv[1], hide_empty, show_buyers):
        print(line)
