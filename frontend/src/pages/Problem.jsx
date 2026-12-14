import { useEffect, useRef, useState } from "react";
import confetti from "canvas-confetti";
import { api } from "../api.js";
import CodeEditor from "../components/CodeEditor.jsx";

function escapeClosing(tag, code) {
  return code.replace(new RegExp(`</${tag}`, "gi"), `<\\/${tag}`);
}

function pageDocument({ html, css, js, tests }) {
  const testScript = tests
    ? `<script>
        const tests = ${JSON.stringify(tests)};
        const results = tests.map((test) => {
          let actual = "";
          let error = "";
          try {
            const el = document.querySelector(test.selector);
            actual = el ? (el.textContent || "").trim() : "";
          } catch (err) {
            error = String(err.message || err);
          }
          return {
            label: test.label,
            selector: test.selector,
            expected: test.expected,
            actual,
            error,
            passed: !error && actual === test.expected,
          };
        });
        parent.postMessage({ source: "chess-site-tests", results }, "*");
      </script>`
    : "";
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>${escapeClosing("style", css)}</style>
</head>
<body>
${html}
<script>${escapeClosing("script", js)}</script>
${testScript}
</body>
</html>`;
}

function starterFor(data) {
  const focus = data.focus || "html";
  const starters = {
    html: data.starterHtml,
    css: data.starterCss,
    js: data.starterJs,
    python: data.starterPy,
  };
  return starters[focus] || "";
}

export default function Problem({ problemId, user, onBack, onDeleted, onVoted, onSolved }) {
  const [problem, setProblem] = useState(null);
  const [code, setCode] = useState("");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  const [runId, setRunId] = useState(0);
  const [results, setResults] = useState(null);
  const [output, setOutput] = useState("");
  const [running, setRunning] = useState(false);
  const iframeRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    api
      .problem(problemId)
      .then((data) => {
        if (cancelled) return;
        setProblem(data);
        const focus = data.focus || "html";
        const draftCode = data.draft
          ? focus === "python"
            ? data.draft.py
            : data.draft[focus]
          : "";
        setCode(draftCode || starterFor(data));
        setReady(true);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [problemId]);

  useEffect(() => {
    if (!ready) return;
    const focus = problem?.focus || "html";
    const timer = setTimeout(() => {
      api
        .saveDraft(
          problemId,
          focus === "html" ? code : "",
          focus === "css" ? code : "",
          focus === "js" ? code : "",
          focus === "python" ? code : "",
        )
        .catch(() => {});
    }, 700);
    return () => clearTimeout(timer);
  }, [ready, problemId, problem, code]);

  useEffect(() => {
    function onMessage(event) {
      if (event.source !== iframeRef.current?.contentWindow) return;
      if (event.data?.source !== "chess-site-tests") return;
      setResults(event.data.results || []);
      setRunning(false);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!running || problem?.focus === "python") return;
    const timer = setTimeout(() => {
      setRunning(false);
      setResults([{ label: "Run", passed: false, error: "Timed out. The code may be stuck in a loop." }]);
    }, 3000);
    return () => clearTimeout(timer);
  }, [running, problem]);

  // Celebrate and record a solve when every test passes
  useEffect(() => {
    if (!results || results.length === 0 || !results.every((r) => r.passed)) return;
    confetti({ particleCount: 140, spread: 75, origin: { y: 0.65 } });
    setProblem((current) => (current ? { ...current, solved: true } : current));
    if (onSolved) onSolved(problemId);
    // Python solves are recorded by the server when the tests run.
    if ((problem?.focus || "html") !== "python") api.markSolved(problemId).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results]);

  function pageParts(withTests) {
    const focus = problem.focus || "html";
    return {
      html: focus === "html" ? code : problem.starterHtml,
      css: focus === "css" ? code : problem.starterCss,
      js: focus === "js" ? code : problem.starterJs,
      tests: withTests ? problem.tests : undefined,
    };
  }

  async function handleRun() {
    if ((problem.focus || "html") === "python") {
      setError("");
      setResults(null);
      setOutput("");
      setPreview("");
      setRunning(true);
      try {
        const data = await api.runPython(problem.id, code, "run");
        const returned = data.results?.[0];
        const lines = [];
        if (data.stdout) lines.push(data.stdout.trimEnd());
        if (returned?.error) lines.push(returned.error);
        else if (returned && returned.actual !== undefined) lines.push(`Returned ${returned.actual}`);
        setOutput(lines.join("\n") || "(no output)");
      } catch (err) {
        setError(err.message);
      } finally {
        setRunning(false);
      }
      return;
    }
    setError("");
    setResults(null);
    setOutput("");
    setRunning(false);
    setRunId((id) => id + 1);
    setPreview(pageDocument(pageParts(false)));
  }

  async function handleTest() {
    if ((problem.focus || "html") === "python") {
      setError("");
      setPreview("");
      setOutput("");
      setResults(null);
      setRunning(true);
      try {
        const data = await api.runPython(problem.id, code, "test");
        setResults(data.results || []);
        if (data.stdout) setOutput(data.stdout.trimEnd());
      } catch (err) {
        setError(err.message);
      } finally {
        setRunning(false);
      }
      return;
    }
    if (!problem.tests.length) {
      setResults([{ label: "Tests", passed: false, error: "This problem has no tests." }]);
      setRunning(false);
      setRunId((id) => id + 1);
      setPreview(pageDocument(pageParts(false)));
      return;
    }
    setError("");
    setResults(null);
    setRunning(true);
    setRunId((id) => id + 1);
    setPreview(pageDocument(pageParts(true)));
  }

  function handleReset() {
    if (window.confirm("Reset to the starter code? Your changes will be lost.")) {
      setCode(starterFor(problem));
      setResults(null);
      setOutput("");
    }
  }

  // Ctrl/Cmd + Enter runs the tests (capture phase so the editor doesn't insert a newline)
  function onEditorKeys(e) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      if (!running && problem) handleTest();
    }
  }

  async function handleVote(value) {
    setError("");
    try {
      const update = await api.vote(problem.id, value);
      setProblem((current) => ({ ...current, ...update }));
      if (onVoted) onVoted(update);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete() {
    setError("");
    try {
      await api.deleteProblem(problem.id);
      onDeleted(problem.id);
    } catch (err) {
      setError(err.message);
    }
  }

  if (error && !problem) return <p className="error">{error}</p>;
  if (!problem) return null;

  const passed = results ? results.filter((result) => result.passed).length : 0;
  const focus = problem.focus || "html";
  const isPython = focus === "python";
  const focusName = focus === "css" ? "CSS" : focus === "js" ? "JavaScript" : isPython ? "Python" : "HTML";

  return (
    <div className="problem-split">
      <section className="problem-left">
        <button className="btn secondary" type="button" onClick={onBack}>
          Back to problems
        </button>
        <div className="title-row">
          <h2>{problem.title}</h2>
          <span className={`pill ${problem.difficulty || "easy"}`}>
            {problem.difficulty === "medium" ? "Medium" : problem.difficulty === "hard" ? "Hard" : "Easy"}
          </span>
        </div>
        {problem.solved && <p className="notice">✓ Solved</p>}
        <p className="description">{problem.description}</p>
        {!problem.official && (
          <p className="votes">
            <button
              type="button"
              className={problem.myVote === 1 ? "vote up" : "vote"}
              onClick={() => handleVote(1)}
            >
              👍
            </button>
            <span>{(problem.score || 0) > 0 ? `+${problem.score}` : problem.score || 0}</span>
            <button
              type="button"
              className={problem.myVote === -1 ? "vote down" : "vote"}
              onClick={() => handleVote(-1)}
            >
              👎
            </button>
          </p>
        )}
      </section>

      <section className="problem-right" onKeyDownCapture={onEditorKeys}>
        {error && <p className="error">{error}</p>}
        <div className="editor-label">{focusName}</div>
        <CodeEditor value={code} onChange={setCode} language={focus} />
        <div className="actions row">
          <button className="btn" type="button" onClick={handleRun} disabled={running}>
            Run
          </button>
          <button className="btn" type="button" onClick={handleTest} disabled={running}>
            Test
          </button>
          <button className="btn secondary" type="button" onClick={handleReset}>
            Reset
          </button>
          {problem.authorId === user.id && (
            <button className="btn danger" type="button" onClick={handleDelete}>
              Remove
            </button>
          )}
          <span className="hint">Ctrl/⌘ + Enter runs the tests</span>
        </div>
        {results && (
          <div className="results">
            <p>
              {passed} of {results.length} passed
            </p>
            <ul>
              {results.map((result, index) => (
                <li key={index} className={result.passed ? "pass" : "fail"}>
                  <strong>{result.passed ? "Pass" : "Fail"}</strong> {result.label || result.selector}
                  {result.error && <span> — {result.error}</span>}
                  {!result.passed && !result.error && result.expected !== undefined && (
                    <span>
                      {" "}
                      — expected “{result.expected}”, got “{result.actual}”
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {output && <pre className="run-output">{output}</pre>}
        {preview && (
          <>
            <h3>Preview</h3>
            <iframe
              key={runId}
              ref={iframeRef}
              className="preview"
              title="Preview"
              sandbox="allow-scripts"
              srcDoc={preview}
            />
          </>
        )}
      </section>
    </div>
  );
}