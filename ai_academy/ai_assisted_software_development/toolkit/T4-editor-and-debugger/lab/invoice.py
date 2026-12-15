"""Print invoices for three customers.

Bug report: "Ana's invoice is right, but Bo's and Cy's totals are far too high."
The code looks fine when you read it. Find the bug by inspecting state in the
debugger (see the module README, Lab T4.2), not by guessing.
"""

# Key terms: a "dict" is a set of named values like {"qty": 2}; a "list" is an ordered
# collection like [1, 2, 3]; `items=[]` in a function definition gives the parameter
# `items` a default value used whenever the caller doesn't supply one.
# `__main__` below means "only run main() when this file is run directly".

TAX_RATE = 0.08


def parse_line(line):
    name, qty, price_cents = line.split(",")
    return {"name": name.strip(), "qty": int(qty), "price_cents": int(price_cents)}


def build_invoice(customer, lines, items=[]):
    for line in lines:
        items.append(parse_line(line))
    subtotal = sum(item["qty"] * item["price_cents"] for item in items)
    tax = round(subtotal * TAX_RATE)
    return {"customer": customer, "items": items, "total_cents": subtotal + tax}


def main():
    orders = {
        "Ana": ["notebook, 2, 450", "pen, 3, 120"],
        "Bo": ["stapler, 1, 1599"],
        "Cy": ["paper, 5, 699", "pen, 1, 120"],
    }
    for customer, lines in orders.items():
        invoice = build_invoice(customer, lines)
        print(f"{customer}: total ${invoice['total_cents'] / 100:.2f}")


if __name__ == "__main__":
    main()
