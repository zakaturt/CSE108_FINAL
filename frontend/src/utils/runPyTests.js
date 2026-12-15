/**
 * The Python side of runBugTests. Same result shape, so the table does not care
 * which language it shows.
 *
 * Python runs in a worker, so a code loop cannot lock the page. The worker is
 * killed when the time is up.
 */

import { describeCall, show } from "./runBugTests.js";

// Python is big, so the first run gets more time than later ones.
const LOAD_MS = 90000;
const RUN_MS = 8000;

let worker = null;
let booted = false;
let seq = 0;
const waiting = new Map();

function stopWorker() {
  if (worker) worker.terminate();
  worker = null;
  booted = false;
}

function failAll(message) {
  for (const job of waiting.values()) {
    clearTimeout(job.timer);
    job.reject(new Error(message));
  }
  waiting.clear();
  stopWorker();
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./pyWorker.js", import.meta.url), { type: "classic" });
  worker.onmessage = (event) => {
    const job = waiting.get(event.data.id);
    if (!job) return;
    waiting.delete(event.data.id);
    clearTimeout(job.timer);
    booted = true;
    if (event.data.ok) job.resolve(event.data.text);
    else job.reject(new Error(event.data.error || "Python stopped."));
  };
  worker.onerror = (event) => {
    failAll(event.message || "Python could not start. Check your connection.");
  };
  return worker;
}

function ask(message) {
  const target = getWorker();
  const id = (seq += 1);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(id);
      stopWorker();
      reject(new Error("Python took too long. Look for an endless loop."));
    }, booted ? RUN_MS : LOAD_MS);
    waiting.set(id, { resolve, reject, timer });
    target.postMessage({ id, ...message });
  });
}

/** Run each case and return { ok, passed, total, results, error }. */
export async function runPyBugTests(code, fnName, testCases) {
  const cases = Array.isArray(testCases) ? testCases : [];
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

  const payload = cases.map((testCase) => ({
    args: Array.isArray(testCase?.args) ? testCase.args : [],
    expected: testCase?.expected,
  }));

  let text;
  try {
    text = await ask({
      code: String(code ?? ""),
      fnName: name,
      casesJson: JSON.stringify(payload),
    });
  } catch (error) {
    return { ...done(error.message), syntaxError: false, offline: true };
  }

  let report;
  try {
    report = JSON.parse(text);
  } catch {
    return done("Python sent back text this page cannot read.");
  }

  for (const row of results) {
    const found = (report.rows || []).find((item) => item.index === row.index);
    if (found) {
      row.actual = found.actual ?? "";
      row.passed = Boolean(found.passed);
      row.error = found.error ?? "";
    }
  }

  return { ...done(report.error || ""), syntaxError: Boolean(report.syntaxError) };
}

/** True once Python has loaded in this tab. */
export function pyIsWarm() {
  return booted;
}

export default runPyBugTests;
