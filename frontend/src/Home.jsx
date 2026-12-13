import { useEffect, useState } from "react";
import { api } from "./api.js";
import ProblemPage from "./ProblemPage.jsx";

const emptyTest = { selector: "", expected: "" };

function focusLabel(focus) {
  if (focus === "css") return "CSS";
  if (focus === "js") return "JavaScript";
  return "HTML";
}

function ProblemList({ problems, user, onOpen, onDelete, empty }) {
  if (problems.length === 0) return <p className="hint">{empty}</p>;
  return (
    <table>
      <thead>
        <tr>
          <th>Title</th>
          <th>Edit</th>
          <th>Author</th>
          <th>Tests</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {problems.map((problem) => (
          <tr key={problem.id} className="clickable" onClick={() => onOpen(problem.id)}>
            <td>{problem.title}</td>
            <td>{focusLabel(problem.focus)}</td>
            <td>{problem.author}</td>
            <td>{problem.testCount}</td>
            <td>
              {problem.authorId === user.id && (
                <button
                  className="btn danger small"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(problem.id);
                  }}
                >
                  Delete
                </button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Home({ user }) {
  const [problems, setProblems] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [starterHtml, setStarterHtml] = useState("");
  const [starterCss, setStarterCss] = useState("");
  const [starterJs, setStarterJs] = useState("");
  const [focus, setFocus] = useState("html");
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
      if (!tests.some((test) => test.selector.trim())) {
        setError("Add at least one test");
        return;
      }
      const created = await api.createProblem({
        title,
        description,
        starterHtml,
        starterCss,
        starterJs,
        focus,
        tests,
      });
      setProblems((rows) => [created, ...rows]);
      setTitle("");
      setDescription("");
      setStarterHtml("");
      setStarterCss("");
      setStarterJs("");
      setFocus("html");
      setTests([{ ...emptyTest }]);
      setAdding(false);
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
      <ProblemPage
        problemId={openId}
        user={user}
        onBack={() => setOpenId(null)}
        onDeleted={(id) => {
          setProblems((rows) => rows.filter((row) => row.id !== id));
          setOpenId(null);
        }}
      />
    );
  }

  return (
    <>
      <div className="page-head">
        <h2>Problems</h2>
        <button className="btn" type="button" onClick={() => { setError(""); setAdding(true); }}>
          Add a problem
        </button>
      </div>
      <p className="hint">
        Open a problem and edit the one language it asks for. The other parts are applied when you run it.
        Problems you add are saved for everyone who signs in.
      </p>
      {!adding && error && <p className="error">{error}</p>}
      <div className="problem-columns">
        <section className="problem-group">
          <h3>Official</h3>
          <ProblemList
            problems={problems.filter((problem) => problem.official)}
            user={user}
            onOpen={setOpenId}
            onDelete={handleDelete}
            empty="No official problems yet."
          />
        </section>
        <section className="problem-group">
          <h3>Uploaded by users</h3>
          <ProblemList
            problems={problems.filter((problem) => !problem.official)}
            user={user}
            onOpen={setOpenId}
            onDelete={handleDelete}
            empty="No uploaded problems yet."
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
          Student edits
          <select value={focus} onChange={(e) => setFocus(e.target.value)}>
            <option value="html">HTML</option>
            <option value="css">CSS</option>
            <option value="js">JavaScript</option>
          </select>
        </label>
        <p className="hint">
          The language the student edits is shown on the problem. The other two are saved and applied automatically.
        </p>
        <label>
          HTML {focus === "html" ? "(student edits this)" : "(applied automatically)"}
          <textarea className="code" value={starterHtml} onChange={(e) => setStarterHtml(e.target.value)} />
        </label>
        <label>
          CSS {focus === "css" ? "(student edits this)" : "(applied automatically)"}
          <textarea className="code" value={starterCss} onChange={(e) => setStarterCss(e.target.value)} />
        </label>
        <label>
          JavaScript {focus === "js" ? "(student edits this)" : "(applied automatically)"}
          <textarea className="code" value={starterJs} onChange={(e) => setStarterJs(e.target.value)} />
        </label>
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
          <p className="hint">
            At least one test is required. A test reads the text of one CSS selector and compares it to the expected text.
          </p>
          {tests.map((test, index) => (
            <div className="test-row" key={index}>
              <label>
                CSS selector
                <input
                  value={test.selector}
                  onChange={(e) => updateTest(index, "selector", e.target.value)}
                  placeholder="selector"
                />
              </label>
              <label>
                Expected text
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
