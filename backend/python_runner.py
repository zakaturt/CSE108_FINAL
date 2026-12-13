"""Run a student's Python function in a separate process.

The process gets a short time limit and a clean environment. It is not a
security sandbox: the function should be a normal class exercise.
"""

import json
import os
import signal
import subprocess
import sys
import tempfile

TIMEOUT_SECONDS = 3
OUTPUT_LIMIT = 8000

HARNESS = r"""
import importlib.util
import io
import json
import contextlib

def normalize(value):
    if isinstance(value, tuple):
        return [normalize(item) for item in value]
    if isinstance(value, list):
        return [normalize(item) for item in value]
    if isinstance(value, dict):
        return {str(key): normalize(item) for key, item in value.items()}
    return value

def main():
    with open("cases.json", encoding="utf-8") as handle:
        payload = json.load(handle)
    spec = importlib.util.spec_from_file_location("student_code", "student_code.py")
    module = importlib.util.module_from_spec(spec)
    stdout = io.StringIO()
    results = []
    try:
        with contextlib.redirect_stdout(stdout):
            spec.loader.exec_module(module)
    except Exception as exc:
        results.append({
            "label": payload["function"],
            "passed": False,
            "error": type(exc).__name__ + ": " + str(exc),
        })
        with open("results.json", "w", encoding="utf-8") as handle:
            json.dump({"stdout": stdout.getvalue(), "results": results}, handle)
        return
    fn = getattr(module, payload["function"], None)
    cases = payload["tests"] if payload["mode"] == "test" else payload["tests"][:1]
    if not callable(fn):
        results.append({
            "label": payload["function"],
            "passed": False,
            "error": "Define a function named " + payload["function"],
        })
    else:
        for case in cases:
            try:
                with contextlib.redirect_stdout(stdout):
                    actual = fn(*case["args"])
                actual = normalize(actual)
                passed = actual == case["expected"]
                try:
                    shown = json.dumps(actual)
                except TypeError:
                    results.append({
                        "label": case["label"],
                        "passed": False,
                        "error": "Return a number, string, list, or dict",
                    })
                    continue
                results.append({
                    "label": case["label"],
                    "passed": passed,
                    "expected": json.dumps(case["expected"]),
                    "actual": shown,
                    "error": "",
                })
            except Exception as exc:
                results.append({
                    "label": case["label"],
                    "passed": False,
                    "error": type(exc).__name__ + ": " + str(exc),
                })
    with open("results.json", "w", encoding="utf-8") as handle:
        json.dump({"stdout": stdout.getvalue(), "results": results}, handle)

if __name__ == "__main__":
    main()
"""


def clip(text):
    text = text or ""
    if len(text) <= OUTPUT_LIMIT:
        return text
    return text[:OUTPUT_LIMIT] + "\n... output cut off"


def run_student_python(code, function_name, tests, mode):
    """Return stdout, stderr, and per-test results. mode is "run" or "test"."""
    if "\x00" in code:
        return {"stdout": "", "stderr": "", "results": [{"label": function_name, "passed": False, "error": "The code could not be run"}]}
    payload = {
        "function": function_name,
        "mode": mode,
        "tests": tests,
    }
    env = {
        "PATH": os.environ.get("PATH", ""),
        "PYTHONIOENCODING": "utf-8",
        "PYTHONDONTWRITEBYTECODE": "1",
    }
    with tempfile.TemporaryDirectory() as folder:
        with open(os.path.join(folder, "student_code.py"), "w", encoding="utf-8") as handle:
            handle.write(code)
        with open(os.path.join(folder, "cases.json"), "w", encoding="utf-8") as handle:
            json.dump(payload, handle)
        harness_path = os.path.join(folder, "harness.py")
        with open(harness_path, "w", encoding="utf-8") as handle:
            handle.write(HARNESS)
        process = subprocess.Popen(
            [sys.executable, "-I", harness_path],
            cwd=folder,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            start_new_session=True,
            env=env,
        )
        try:
            stdout, stderr = process.communicate(timeout=TIMEOUT_SECONDS)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.communicate()
            return {
                "stdout": "",
                "stderr": "",
                "results": [{
                    "label": function_name,
                    "passed": False,
                    "error": "Timed out. The function may be stuck in a loop.",
                }],
            }
        results_path = os.path.join(folder, "results.json")
        if not os.path.isfile(results_path):
            message = (stderr or stdout or "The function stopped before it returned").strip()
            return {
                "stdout": "",
                "stderr": clip(message),
                "results": [{"label": function_name, "passed": False, "error": clip(message) or "The function stopped"}],
            }
        with open(results_path, encoding="utf-8") as handle:
            data = json.load(handle)
        data["stdout"] = clip(data.get("stdout", ""))
        data["stderr"] = clip(stderr)
        data["results"] = data.get("results") or []
        return data
