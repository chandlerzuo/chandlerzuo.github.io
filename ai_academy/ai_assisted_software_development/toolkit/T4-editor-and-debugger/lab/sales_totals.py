"""Sum 10,000 sales records imported from a CSV export.

The total is lower than the finance team expects, and there is no error.
Use a conditional breakpoint to find the bad record (see Lab T4.3).
"""
import random  # "import" pulls in Python's built-in random-number code

# Key terms: a "record" is one row of data, stored here as a dict (named values like
# {"id": 1, "qty": 2}). "price_cents" is stored in cents so money stays whole numbers.
# A fixed "seed" makes the random numbers repeat identically every run.


def load_records(n=10_000, seed=42):
    rng = random.Random(seed)
    records = []
    for i in range(n):
        records.append({"id": 100_000 + i, "qty": rng.randint(1, 5), "price_cents": rng.randint(199, 4999)})
    # A refund row slipped into the sales export, with its sign flipped.
    records[7342]["price_cents"] = -129_900
    return records


def total_cents(records):
    total = 0
    for rec in records:
        total += rec["qty"] * rec["price_cents"]
    return total


if __name__ == "__main__":
    print(f"Total sales: ${total_cents(load_records()) / 100:,.2f}")
