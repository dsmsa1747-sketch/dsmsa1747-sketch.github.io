"""Thin bridge from Python to assets/calc/core.js via the node runtime.

The engine lives in JavaScript because the browser pages need it. Keeping a
second copy in Python would let the two drift, so both the unit tests and the
worked examples printed on the pages go through this bridge instead.

node is used only as a calculator here: no npm install, no bundler, no build
step. If node is missing, run() raises EngineUnavailable and callers fall back
to the cached values in content/_examples_cache.json.
"""
import json
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUNNER = ROOT / "scripts" / "run_engine.js"


class EngineUnavailable(RuntimeError):
    pass


def available() -> bool:
    return shutil.which("node") is not None


def run(jobs):
    """jobs: [{"engine": name, "input": {...}}] -> [result, ...]"""
    if not jobs:
        return []
    node = shutil.which("node")
    if not node:
        raise EngineUnavailable("node runtime not found on PATH")
    p = subprocess.run(
        [node, str(RUNNER)],
        # allow_nan=False: NaN/Infinity are not valid JSON and JSON.parse
        # rejects them, so fail here with a clear message instead.
        input=json.dumps(jobs, allow_nan=False),
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if p.returncode != 0:
        raise EngineUnavailable(f"run_engine.js exit {p.returncode}: {p.stderr.strip()[:300]}")
    try:
        return json.loads(p.stdout)
    except json.JSONDecodeError as e:
        raise EngineUnavailable(f"bad engine output: {e}") from e


def one(engine, inp):
    return run([{"engine": engine, "input": inp}])[0]
