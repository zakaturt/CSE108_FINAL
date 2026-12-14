/**
 * Runs the tests in this browser tab. The code never goes to Flask.
 *
 * new Function keeps the student function in its own scope. Each call has
 * try/catch, so one bad case does not stop the rest.
 */

/** Stable text for a value, so key order does not matter. */
function canonical(value, stack = []) {
  if (value === null) return "null";

  const type = typeof value;
  if (type === "undefined") return "undefined";
  if (type === "number") {
    if (Number.isNaN(value)) return "NaN";
    if (value === Infinity) return "Infinity";
    if (value === -Infinity) return "-Infinity";
    return `n:${value}`;
  }
  if (type === "string") return `s:${JSON.stringify(value)}`;
  if (type === "boolean") return `b:${value}`;
  if (type === "bigint") return `big:${value}`;
  if (type === "function") return "function";
  if (type === "symbol") return "symbol";

  if (stack.includes(value)) return "[circular]";
  stack.push(value);

  let text;
  if (Array.isArray(value)) {
    text = `[${value.map((item) => canonical(item, stack)).join(",")}]`;
  } else if (value instanceof Date) {
    text = `date:${value.toISOString()}`;
  } else if (value instanceof Set) {
    text = `set:[${[...value].map((item) => canonical(item, stack)).join(",")}]`;
  } else if (value instanceof Map) {
    text = `map:{${[...value.entries()]
      .map(([key, item]) => `${canonical(key, stack)}=>${canonical(item, stack)}`)
      .join(",")}}`;
  } else {
    const keys = Object.keys(value).sort();
    text = `{${keys
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key], stack)}`)
      .join(",")}}`;
  }

  stack.pop();
  return text;
}

export function deepEqual(a, b) {
  return canonical(a) === canonical(b);
}

/** Text for the test table. It never throws. */
export function show(value) {
  if (typeof value === "undefined") return "undefined";
  if (typeof value === "function") return "[function]";
  try {
    const text = JSON.stringify(value);
    return text === undefined ? String(value) : text;
  } catch {
    return String(value);
  }
}

function describeCall(fnName, args) {
  const shown = (Array.isArray(args) ? args : []).map(show).join(", ");
  return `${fnName}(${shown})`;
}

function errorText(error) {
  if (error && typeof error === "object" && "message" in error) {
    return `${error.name || "Error"}: ${error.message}`;
  }
  return String(error);
}

/**
 * Run each case and return { ok, passed, total, results }. A syntax error stops
 * the run, but the case rows still come back for the table.
 */
export function runBugTests(code, fnName, testCases) {
  const cases = Array.isArray(testCases) ? testCases : [];
  const source = String(code ?? "");
  const name = String(fnName ?? "").trim();

  const results = cases.map((testCase, index) => ({
    index,
    label: describeCall(name, testCase?.args),
    args: Array.isArray(testCase?.args) ? testCase.args : [],
    expected: show(testCase?.expected),
    actual: "",
    passed: false,
    error: "",
  }));

  const done = (error = "") => {
    const passed = results.filter((row) => row.passed).length;
    return {
      ok: results.length > 0 && passed === results.length,
      error,
      passed,
      total: results.length,
      results,
    };
  };

  if (!source.trim()) {
    return { ...done("Write some code first."), syntaxError: false };
  }
  if (!name) {
    return { ...done("This challenge has no function to call."), syntaxError: false };
  }

  let fn;
  try {
    const factory = new Function(
      `"use strict";\n${source}\n;return typeof ${name} === "function" ? ${name} : undefined;`
    );
    fn = factory();
  } catch (error) {
    return { ...done(errorText(error)), syntaxError: true };
  }

  if (typeof fn !== "function") {
    return { ...done(`Define a function named ${name}.`), syntaxError: true };
  }

  for (const row of results) {
    try {
      const actual = fn(...row.args);
      if (actual && typeof actual.then === "function") {
        row.error = "Returned a Promise; keep the function synchronous.";
        continue;
      }
      row.actual = show(actual);
      row.passed = deepEqual(actual, cases[row.index]?.expected);
    } catch (error) {
      row.error = errorText(error);
    }
  }

  return { ...done(""), syntaxError: false };
}

export default runBugTests;
