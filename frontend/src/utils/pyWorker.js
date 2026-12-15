/**
 * Runs Python tests in this worker, through Pyodide (Python in WebAssembly).
 *
 * The code never goes to Flask, so a player cannot run anything on the server.
 */

const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v0.29.5/full/";

// The test loop lives in Python, so the player code never touches JS.
const HARNESS = `
import json


def _show(value):
    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    try:
        return json.dumps(value)
    except (TypeError, ValueError):
        return repr(value)


def _error_text(exc):
    return type(exc).__name__ + ": " + str(exc)


def run_bug_tests(source, fn_name, cases_json):
    cases = json.loads(cases_json)
    rows = [
        {"index": index, "passed": False, "actual": "", "error": ""}
        for index in range(len(cases))
    ]

    def done(error, syntax_error):
        return json.dumps(
            {"error": error, "syntaxError": syntax_error, "rows": rows}
        )

    if not source.strip():
        return done("Write some code first.", False)
    if not fn_name:
        return done("This challenge has no function to call.", False)

    scope = {}
    try:
        exec(compile(source, "<bug>", "exec"), scope)
    except SyntaxError as exc:
        return done("SyntaxError: " + str(exc), True)
    except BaseException as exc:
        return done(_error_text(exc), True)

    fn = scope.get(fn_name)
    if not callable(fn):
        return done("Define a function named " + fn_name + ".", True)

    for row, case in zip(rows, cases):
        try:
            value = fn(*(case.get("args") or []))
            row["actual"] = _show(value)
            # Python compares 3.0 with 3 as equal, which the tests need.
            row["passed"] = bool(value == case.get("expected"))
        except BaseException as exc:
            row["error"] = _error_text(exc)

    return done("", False)
`;

let loading = null;

function boot() {
  if (!loading) {
    loading = (async () => {
      importScripts(`${PYODIDE_URL}pyodide.js`);
      const py = await loadPyodide({ indexURL: PYODIDE_URL });
      py.runPython(HARNESS);
      return py;
    })();
  }
  return loading;
}

self.onmessage = async (event) => {
  const { id, code, fnName, casesJson } = event.data;
  try {
    const py = await boot();
    const run = py.globals.get("run_bug_tests");
    let text;
    try {
      text = run(String(code ?? ""), String(fnName ?? ""), String(casesJson ?? "[]"));
    } finally {
      run.destroy();
    }
    self.postMessage({ id, ok: true, text });
  } catch (error) {
    self.postMessage({ id, ok: false, error: String((error && error.message) || error) });
  }
};
