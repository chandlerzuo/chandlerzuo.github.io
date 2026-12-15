"""Acceptance tests for parse_duration (Lab 2.1).

Do NOT show this file to the model. (A test is a small piece of code that checks
one behavior and reports pass or fail.) It plays the role of the customer's
real expectations. Run with:  python3 -m pytest -q test_duration.py
"""
import pytest

from duration import parse_duration


# parametrize: run the test below once for each (text, expected) pair in the list
@pytest.mark.parametrize(
    "text, expected",
    [
        ("45s", 45),
        ("1m", 60),
        ("1h", 3600),
        ("1h30m", 5400),
        ("2h5s", 7205),
        ("1h1m1s", 3661),
        ("0s", 0),
        ("05m", 300),
        ("90m", 5400),
        ("100h", 360000),
        ("0h0m0s", 0),
    ],
)
def test_valid(text, expected):
    assert parse_duration(text) == expected


@pytest.mark.parametrize(
    "text",
    [
        "",        # nothing
        "h",       # unit without number
        "10",      # number without unit
        "1x",      # unknown unit
        "30m1h",   # wrong order
        "1h1h",    # repeated unit
        "-5m",     # sign
        "+5m",     # sign
        "1.5h",    # decimal
        " 1h",     # leading space
        "1h ",     # trailing space
        "1h 30m",  # inner space
        "1H",      # uppercase
        "1hr",     # long unit name
        "m30",     # unit before number
        "1h30",    # trailing number without unit
        "١h",      # non-ASCII digit
    ],
)
def test_invalid(text):   # passes only if parse_duration raises ValueError
    with pytest.raises(ValueError):
        parse_duration(text)


def test_error_message_includes_input():
    with pytest.raises(ValueError, match="30m1h"):
        parse_duration("30m1h")


def test_returns_int():
    assert type(parse_duration("1h")) is int
