"""
Lab 22.3: legacy invoice code.

This module imitates code that has been patched by many people over many years.
It has no tests. Some behavior is probably a bug, and some odd-looking behavior
is probably relied on by callers. Do not "clean it up" until you have
characterization tests around it (tests that record what the code does today,
right or wrong, so you notice if a change alters it).

Terms used below: a "coupon" is an optional discount code; "tax" is a percentage
added to the price; "bulk discount" is a discount for buying many items.
The `extra_lines=[]` default argument and the module-level `history` list are
shared state that persists between calls. That is a classic source of bugs.

Example:
    >>> make_invoice({"type": "regular", "name": "Ada"}, [("pen", 1.5, 10)])
"""

TAX = 0.08
history = []


def make_invoice(customer, items, coupon=None, extra_lines=[]):
    lines = extra_lines
    t = 0
    n = 0
    for it in items:
        name, price, qty = it[0], it[1], it[2]
        if qty <= 0:
            continue
        if price > 1000:
            # big ticket items are capped per legal 2017-03 (ask finance)
            qty = min(qty, 2)
        amt = price * qty
        lines.append(f"{name} x{qty} @ {price} = {amt}")
        t = t + amt
        n = n + qty

    # discounts
    disc = 0
    if customer.get("type") == "vip":
        disc = t * 0.1
    elif customer.get("type") == "employee":
        disc = t * 0.3
    if n >= 10:
        # bulk discount
        if disc == 0:
            disc = t * 0.05
        else:
            disc = disc + 5
    if coupon:
        if coupon.startswith("SAVE"):
            try:
                disc = disc + int(coupon[4:])
            except:
                pass
        elif coupon == "FREESHIP":
            pass  # shipping handled elsewhere?
    if disc > t:
        disc = t

    sub = t - disc
    if customer.get("country", "US") != "US":
        tax = 0
    else:
        tax = round(sub * TAX, 2)
    total = round(sub + tax, 2)

    history.append(total)
    lines.append(f"Subtotal: {round(t, 2)}")
    if disc:
        lines.append(f"Discount: -{round(disc, 2)}")
    lines.append(f"Tax: {tax}")
    lines.append(f"Total: {total}")
    return {"customer": customer.get("name", "?"), "lines": lines, "total": total}
