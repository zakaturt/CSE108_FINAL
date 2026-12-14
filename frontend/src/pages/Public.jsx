import { useEffect, useState } from "react";
import { api } from "../api.js";
import ProblemList from "../components/ProblemList.jsx";
import Problem from "./Problem.jsx";

const emptyTest = { selector: "", expected: "", args: "" };

export default function Public({ user }) {
  const [problems, setProblems] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [starterHtml, setStarterHtml] = useState("");
  const [starterCss, setStarterCss] = useState("");
  const [starterJs, setStarterJs] = useState("");
  const [starterPy, setStarterPy] = useState("");
  const [focus, setFocus] = useState("html");
  const [functionName, setFunctionName] = useState("");
  const [difficulty, setDifficulty] = useState("easy");
  const [adding, setAdding] = useState(false);
  const [tests, setTests] = useState([{ ...emptyTest }]);
  const [error, setError] = useState("");

  useEffect(() => {
    api.problems().then(setProblems).catch((err) => setError(err.message));
  }, []);

  async function handleAdd(e) {
    e.preventDefault();
    setError("");
    try {
      let problemTests = tests;
      if (focus === "python") {
        if (!functionName.trim()) {
          setError("Name the function");
          return;
        }
        try {
          problemTests = tests.map((test) => {
            const args = JSON.parse(test.args);
            if (!Array.isArray(args) || test.expected.trim() === "") throw new Error("bad test");
            return { args, expected: JSON.parse(test.expected) };
          });
        } catch {
          setError("Each test needs a JSON list of arguments and a JSON expected value");
          return;
        }
      } else if (!tests.some((test) => test.selector.trim())) {
        setError("Add at least one test");
        return;
      }
      const created = await api.createProblem({
        title,
        description,
        starterHtml: focus === "python" ? "" : starterHtml,
        starterCss: focus === "python" ? "" : starterCss,
        starterJs: focus === "python" ? "" : starterJs,
        starterPy,
        functionName,
        focus,
        difficulty,
        tests: problemTests,
      });
      setProblems((rows) => [created, ...rows]);
      setTitle("");
      setDescription("");
      setStarterHtml("");
      setStarterCss("");
      setStarterJs("");
      setStarterPy("");
      setFocus("html");
      setFunctionName("");
      setDifficulty("easy");
      setTests([{ ...emptyTest }]);
      setAdding(false);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleVote(id, value) {
    setError("");
    try {
      const update = await api.vote(id, value);
      setProblems((rows) => rows.map((row) => (row.id === id ? { ...row, ...update } : row)));
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(id) {
    setError("");
    try {
      await api.deleteProblem(id);
      setProblems((rows) => rows.filter((row) => row.id !== id));
    } catch (err) {
      setError(err.message);
    }
  }

  function updateTest(index, field, value) {
    setTests((rows) => rows.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  }

  if (openId) {
    return (
      <Problem
        problemId={openId}
        user={user}
        onBack={() => setOpenId(null)}
        onDeleted={(id) => {
          setProblems((rows) => rows.filter((row) => row.id !== id));
          setOpenId(null);
        }}
        onVoted={(update) =>
          setProblems((rows) => rows.map((row) => (row.id === update.id ? { ...row, ...update } : row)))
        }
        onSolved={(id) =>
          setProblems((rows) => rows.map((row) => (row.id === id ? { ...row, solved: true } : row)))
        }
      />
    );
  }

  const shown = problems.filter((problem) => !problem.official);
  const popular = shown.filter((problem) => problem.popular);
  const rest = shown.filter((problem) => !problem.popular);

  return (
    <>
      <div className="page-head">
        <h2>Public</h2>
        <button className="btn" type="button" onClick={() => { setError(""); setAdding(true); }}>
          Add a problem
        </button>
      </div>
      {!adding && error && <p className="error">{error}</p>}
      <div className="problem-columns">
        <section className="problem-group">
          <h3>Popular</h3>
          <ProblemList
            problems={popular}
            user={user}
            onOpen={setOpenId}
            onDelete={handleDelete}
            onVote={handleVote}
            empty="No popular problems yet."
          />
        </section>
        <section className="problem-group">
          <h3>All public</h3>
          <ProblemList
            problems={rest}
            user={user}
            onOpen={setOpenId}
            onDelete={handleDelete}
            onVote={handleVote}
            empty={shown.length === 0 ? "No public problems yet." : "No other public problems yet."}
          />
        </section>
      </div>

      {adding && (
      <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setAdding(false)}>
      <form className="modal" onSubmit={handleAdd}>
        <h3>Add a problem</h3>
        {error && <p className="error">{error}</p>}
        <label>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          Description
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label>
          Difficulty
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </label>
        <label>
          Student edits
          <select value={focus} onChange={(e) => setFocus(e.target.value)}>
            <option value="html">HTML</option>
            <option value="css">CSS</option>
            <option value="js">JavaScript</option>
            <option value="python">Python function</option>
          </select>
        </label>
        {focus === "python" ? (
          <>
            <label>
              Function name
              <input value={functionName} onChange={(e) => setFunctionName(e.target.value)} placeholder="total" />
            </label>
            <label>
              Python
              <textarea className="code" value={starterPy} onChange={(e) => setStarterPy(e.target.value)} />
            </label>
          </>
        ) : (
          <>
            <label>
              HTML
              <textarea className="code" value={starterHtml} onChange={(e) => setStarterHtml(e.target.value)} />
            </label>
            <label>
              CSS
              <textarea className="code" value={starterCss} onChange={(e) => setStarterCss(e.target.value)} />
            </label>
            <label>
              JavaScript
              <textarea className="code" value={starterJs} onChange={(e) => setStarterJs(e.target.value)} />
            </label>
          </>
        )}
        <div className="tests">
          <div className="tests-head">
            <strong>Tests</strong>
            <button
              className="btn secondary small"
              type="button"
              onClick={() => setTests((rows) => [...rows, { ...emptyTest }])}
            >
              Add a test
            </button>
          </div>
          {tests.map((test, index) => (
            <div className="test-row" key={index}>
              {focus === "python" ? (
                <label>
                  Arguments
                  <input
                    value={test.args}
                    onChange={(e) => updateTest(index, "args", e.target.value)}
                    placeholder="[[2, 5, 3]]"
                  />
                </label>
              ) : (
                <label>
                  CSS selector
                  <input
                    value={test.selector}
                    onChange={(e) => updateTest(index, "selector", e.target.value)}
                    placeholder="selector"
                  />
                </label>
              )}
              <label>
                {focus === "python" ? "Expected return" : "Expected text"}
                <input
                  value={test.expected}
                  onChange={(e) => updateTest(index, "expected", e.target.value)}
                />
              </label>
              {tests.length > 1 && (
                <button
                  className="btn danger small"
                  type="button"
                  onClick={() => setTests((rows) => rows.filter((_, i) => i !== index))}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
        <div className="actions row">
          <button className="btn" type="submit">
            Add problem
          </button>
          <button className="btn secondary" type="button" onClick={() => { setError(""); setAdding(false); }}>
            Cancel
          </button>
        </div>
      </form>
      </div>
      )}
    </>
  );
}