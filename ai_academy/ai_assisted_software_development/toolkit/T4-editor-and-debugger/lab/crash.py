# Lab T4.3 part 2: run `python3 -m pdb -c continue crash.py` (pdb is Python's built-in debugger;
# -c continue runs the program until it crashes, then pauses at the crashing line).
# `xs` is a list of numbers; sum() adds them and len() counts them.
def average(xs):
    return sum(xs) / len(xs)

def report(groups):
    for name, xs in groups.items():
        print(name, average(xs))

report({"web": [120, 80, 95], "batch": []})
