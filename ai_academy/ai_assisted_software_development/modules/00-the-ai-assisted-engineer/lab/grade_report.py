"""Grade report: a small program with deliberate defects (Lab 0.3).

Specification (what this program SHOULD do):

- average(scores): return the arithmetic mean of a list of numbers.
  If the list is empty, return None.
- letter(avg): return the letter grade for an average:
  90 or above -> "A", 80 or above -> "B", 70 or above -> "C",
  60 or above -> "D", anything lower -> "F".
- report(students): `students` is a dictionary (a collection of pairs, here
  name -> list of scores).
  Print one line per student, in alphabetical order by name, formatted as
  "<name>: <average rounded to 1 decimal place> <letter>".
  A student with no scores is printed as "<name>: N/A".

How to experiment:
    python3 grade_report.py            # runs the demo at the bottom
    python3 -i grade_report.py         # runs the demo, then lets you type
    >>> average([89, 90])              # your own calls at the >>> prompt
                                       # (>>> is Python's "type here" marker;
                                       # don't type it yourself)
"""


def average(scores):
    return sum(scores) // len(scores)


def letter(avg):
    if avg > 90:
        return "A"
    elif avg >= 80:
        return "B"
    elif avg >= 70:
        return "C"
    elif avg >= 60:
        return "D"
    else:
        return "F"


def report(students):
    for name, scores in students.items():
        avg = average(scores)
        if avg is None:
            print(f"{name}: N/A")
        else:
            print(f"{name}: {round(avg, 1)} {letter(avg)}")


if __name__ == "__main__":
    report({
        "Maya": [95, 88, 92],
        "Leo": [72, 65, 80],
        "Ana": [100, 100, 100],
    })
