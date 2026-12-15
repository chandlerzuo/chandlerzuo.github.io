"""Send the same prompt to a local Ollama model N times and compare the outputs.

Standard library only (no packages to install). Examples (a backslash at the end
of a line means the command continues on the next line):

    python3 sample_n.py --model qwen2.5-coder:7b --n 5 --temperature 0.8 \
        --prompt "Write a Python function that reverses a string."

    python3 sample_n.py --model qwen2.5-coder:7b --n 5 --temperature 0 \
        --prompt-file prompt.txt --out-dir runs --extract-code

Each response is saved to <out-dir>/response_<k>.txt (and response_<k>.py if
--extract-code finds a ```python block, meaning code fenced by triple
backticks in the reply). A summary of how many distinct
responses came back is printed at the end.
"""
import argparse
import json
import pathlib
import re
import sys
import urllib.error
import urllib.request

# A regular expression (a compact text-matching pattern) that finds the code block.
CODE_BLOCK = re.compile(r"```(?:python|py)?\s*\n(.*?)```", re.DOTALL)


def generate(base_url, model, prompt, temperature, seed, num_ctx):
    # Sends one request to Ollama's local web API and returns the reply text.
    # JSON is a plain-text format for structured data; here it carries the request.
    options = {"temperature": temperature}
    if seed is not None:
        options["seed"] = seed
    if num_ctx is not None:
        options["num_ctx"] = num_ctx
    body = json.dumps({"model": model, "prompt": prompt,
                       "stream": False, "options": options}).encode()
    req = urllib.request.Request(f"{base_url}/api/generate", data=body,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=600) as resp:
        data = json.load(resp)
    return data["response"], data.get("prompt_eval_count")


def main():
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--model", required=True)
    p.add_argument("--n", type=int, default=5)
    p.add_argument("--temperature", type=float, default=0.8)
    p.add_argument("--seed", type=int, default=None,
                   help="fixed seed (same seed for every run)")
    p.add_argument("--num-ctx", type=int, default=None,
                   help="context window in tokens (Ollama option num_ctx)")
    group = p.add_mutually_exclusive_group(required=True)
    group.add_argument("--prompt")
    group.add_argument("--prompt-file")
    p.add_argument("--out-dir", default="runs")
    p.add_argument("--extract-code", action="store_true")
    p.add_argument("--base-url", default="http://127.0.0.1:11434")
    args = p.parse_args()

    prompt = args.prompt if args.prompt is not None else pathlib.Path(args.prompt_file).read_text()
    out = pathlib.Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)

    responses = []
    for k in range(1, args.n + 1):
        try:
            text, prompt_tokens = generate(args.base_url, args.model, prompt,
                                           args.temperature, args.seed, args.num_ctx)
        except urllib.error.URLError as e:
            sys.exit(f"Could not reach Ollama at {args.base_url}: {e}. Is `ollama serve` running?")
        responses.append(text)
        (out / f"response_{k}.txt").write_text(text)
        note = ""
        if args.extract_code:
            m = CODE_BLOCK.search(text)
            if m:
                (out / f"response_{k}.py").write_text(m.group(1))
            else:
                note = " (no python code block found)"
        print(f"run {k}: {len(text)} chars, prompt tokens seen by model: {prompt_tokens}{note}")

    print(f"\n{len(set(responses))} distinct responses out of {len(responses)}.")


if __name__ == "__main__":
    main()
