"""Lab 26.1: evaluate an LLM support-ticket classifier against labeled data.

Uses only the Python standard library (modules that ship with Python, no
installs needed) and a local Ollama server (a program on your machine that
runs an open language model and answers requests over HTTP).

    python eval_classifier.py --model <ollama-model> --trials 3
    python eval_classifier.py --model <ollama-model> --prompt my_prompt.txt --schema

Reports per-trial accuracy, invalid-output rate, and latency percentiles
(p50 = the median time, p90 = the time 90% of requests beat), plus a list
of misclassified examples from the last trial.

Key terms: a "trial" is one full pass over every example; running several
trials shows how much the model's answers vary. "Temperature" is a
randomness dial (0 = most predictable). "--schema" asks Ollama to force the
reply into a fixed JSON shape. JSON is a text format for structured data.
"""
import argparse
import json
import statistics
import time
import urllib.error
import urllib.request

CATEGORIES = ["BILLING", "REFUND", "TECHNICAL", "ACCOUNT",
              "EVENT_INFO", "TICKET_TRANSFER", "OTHER"]

BASELINE_PROMPT = """Classify the customer support message into a category.
Categories: {categories}
Respond with JSON like {{"category": "..."}}.

Message: {text}"""

SCHEMA = {
    "type": "object",
    "properties": {"category": {"type": "string", "enum": CATEGORIES}},
    "required": ["category"],
}


def call_ollama(base_url, model, prompt, temperature, use_schema, timeout):
    # Sends one HTTP request (a message over the network) to the local Ollama
    # server and returns the model's text reply. "stream": False means wait
    # for the whole reply instead of receiving it piece by piece.
    body = {
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "stream": False,
        "options": {"temperature": temperature},
    }
    if use_schema:
        body["format"] = SCHEMA
    req = urllib.request.Request(
        f"{base_url}/api/chat",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.load(resp)["message"]["content"]


def parse_category(raw):
    """Return a valid category or None. Never trust model output blindly."""
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return None
    if not isinstance(data, dict):
        return None
    cat = data.get("category")
    return cat if cat in CATEGORIES else None


def run_trial(args, template, rows):
    correct = invalid = 0
    latencies, mistakes = [], []
    for row in rows:
        prompt = template.format(categories=", ".join(CATEGORIES), text=row["text"])
        t0 = time.perf_counter()
        try:
            raw = call_ollama(args.url, args.model, prompt, args.temperature,
                              args.schema, args.timeout)
        except (urllib.error.URLError, TimeoutError) as exc:
            raw = f"<error: {exc}>"
        latencies.append(time.perf_counter() - t0)
        pred = parse_category(raw)
        if pred is None:
            invalid += 1
        if pred == row["label"]:
            correct += 1
        else:
            mistakes.append((row["id"], row["label"], pred, raw[:80]))
    return correct / len(rows), invalid / len(rows), latencies, mistakes


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--model", required=True)
    p.add_argument("--data", default="tickets.jsonl")
    p.add_argument("--prompt", help="file with a prompt template using {categories} and {text}")
    p.add_argument("--trials", type=int, default=3)
    p.add_argument("--temperature", type=float, default=0.7)
    p.add_argument("--schema", action="store_true", help="constrain output with a JSON schema")
    p.add_argument("--timeout", type=float, default=60)
    p.add_argument("--url", default="http://127.0.0.1:11434")
    args = p.parse_args()

    rows = [json.loads(line) for line in open(args.data) if line.strip()]
    template = open(args.prompt).read() if args.prompt else BASELINE_PROMPT

    accs, all_lat = [], []
    for t in range(args.trials):
        acc, inv, lat, mistakes = run_trial(args, template, rows)
        accs.append(acc)
        all_lat.extend(lat)
        print(f"trial {t+1}: accuracy={acc:.2%} invalid={inv:.2%}")

    n = len(rows)
    mean = statistics.mean(accs)
    # standard error: the typical random error in the accuracy; CI = confidence
    # interval, a range likely to contain the true accuracy
    se = (mean * (1 - mean) / n) ** 0.5
    print(f"\nmodel={args.model} n={n} trials={args.trials} schema={args.schema} temp={args.temperature}")
    print(f"accuracy mean={mean:.2%} min={min(accs):.2%} max={max(accs):.2%} "
          f"(~95% CI for one trial: ±{1.96*se:.1%})")
    q = statistics.quantiles(all_lat, n=100) if len(all_lat) > 1 else all_lat * 99
    print(f"latency p50={q[49]:.2f}s p90={q[89]:.2f}s")
    print("\nmistakes in last trial (id, expected, predicted, raw output):")
    for m in mistakes:
        print("  ", m)


if __name__ == "__main__":
    main()
