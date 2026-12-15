"""Shipping cost calculator (Module 05 labs).

Specification:

shipping_cost(weight_kg, country, express=False) -> int
    Return the shipping cost in integer US cents (500 means $5.00; whole
    numbers avoid rounding problems with decimals).

    1. weight_kg must satisfy 0 < weight_kg <= 30, otherwise raise ValueError (Python's error signal for an invalid value).
    2. country must be a two-letter uppercase code such as "US" or "DE",
       otherwise raise ValueError.
    3. Base cost by weight:
         weight_kg <= 1         -> 500
         1 < weight_kg <= 5     -> 800
         weight_kg > 5          -> 800 + 100 for each started kilogram above 5
                                   (5.1 kg -> 900, 6.0 kg -> 900, 6.01 kg -> 1000)
    4. Express shipping doubles the base cost.
    5. Any country other than "US" adds an international fee of 1500,
       applied AFTER the express doubling (the fee itself is never doubled).
"""
import math


def shipping_cost(weight_kg: float, country: str, express: bool = False) -> int:
    if weight_kg <= 0 or weight_kg > 30:
        raise ValueError(f"weight_kg must be in (0, 30], got {weight_kg}")
    if len(country) != 2 or not country.isalpha() or not country.isupper():
        raise ValueError(f"country must be a two-letter uppercase code, got {country!r}")

    if weight_kg <= 1:
        cost = 500
    elif weight_kg <= 5:
        cost = 800
    else:
        cost = 800 + 100 * math.ceil(weight_kg - 5)

    if express:
        cost *= 2
    if country != "US":
        cost += 1500
    return cost
