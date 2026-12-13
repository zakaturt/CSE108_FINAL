import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";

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

export default function ProblemPage({ problemId, user, onBack, onDeleted }) {
  const [problem, setProblem] = useState(null);
  const [code, setCode] = useState("");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  const [runId, setRunId] = useState(0);
  const [results, setResults] = useState(null);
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
        const starters = { html: data.starterHtml, css: data.starterCss, js: data.starterJs };
        setCode(data.draft ? data.draft[focus] || "" : starters[focus] || "");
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
    if (!running) return;
    const timer = setTimeout(() => {
      setRunning(false);
      setResults([{ label: "Run", passed: false, error: "Timed out. The code may be stuck in a loop." }]);
    }, 3000);
    return () => clearTimeout(timer);
  }, [running]);

  function pageParts(withTests) {
    const focus = problem.focus || "html";
    return {
      html: focus === "html" ? code : problem.starterHtml,
      css: focus === "css" ? code : problem.starterCss,
      js: focus === "js" ? code : problem.starterJs,
      tests: withTests ? problem.tests : undefined,
    };
  }

  function handleRun() {
    setError("");
    setResults(null);
    setRunning(false);
    setRunId((id) => id + 1);
    setPreview(pageDocument(pageParts(false)));
  }

  function handleTest() {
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
  const focusName = focus === "css" ? "CSS" : focus === "js" ? "JavaScript" : "HTML";
  const hidden =
    focus === "html" ? "CSS and JavaScript" : focus === "css" ? "HTML and JavaScript" : "HTML and CSS";

  return (
    <>
      <button className="btn secondary" type="button" onClick={onBack}>
        Back to problems
      </button>
      <h2>{problem.title}</h2>
      <p className="hint">Added by {problem.author}</p>
      <p className="description">{problem.description}</p>
      <p className="hint">{hidden} are applied automatically when you run or test.</p>
      {error && <p className="error">{error}</p>}
      <label>
        {focusName}
        <textarea className="code" value={code} onChange={(e) => setCode(e.target.value)} />
      </label>
      <div className="actions row">
        <button className="btn" type="button" onClick={handleRun}>
          Run
        </button>
        <button className="btn" type="button" onClick={handleTest}>
          Test
        </button>
        {problem.authorId === user.id && (
          <button className="btn danger" type="button" onClick={handleDelete}>
            Delete problem
          </button>
        )}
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
    </>
  );
}
