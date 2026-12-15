"""Starter tests for shipping_cost. Lab 5.1 asks you to extend this file.

Run with:  python3 -m pytest -q test_shipping.py
(runs the pytest testing tool on this file; "-q" means quiet output).
pytest runs every function whose name starts with "test_"; a test fails when an
"assert" is false or an unexpected error occurs.
"""
import pytest

from shipping import shipping_cost


def test_light_domestic_parcel():
    # Arrange / Act
    cost = shipping_cost(0.5, "US")
    # Assert
    assert cost == 500


def test_rejects_zero_weight():
    with pytest.raises(ValueError):
        shipping_cost(0, "US")
