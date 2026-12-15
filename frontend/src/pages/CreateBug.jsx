import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import SaveIcon from "@mui/icons-material/Save";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import { api } from "../api.js";
import { runBugTests } from "../utils/runBugTests.js";
import { runPyBugTests } from "../utils/runPyTests.js";

const BLANK_CASE = { args: "[[2, 5, 3]]", expected: "10" };

// Starter code per language, so the right shape is on screen from the start.
const TEMPLATE = {
  js: "function myBug(x) {\n  return x;\n}\n",
  py: "def my_bug(x):\n    return x\n",
};

const STATUS_COPY = {
  approved: "In the pool",
  pending: "Waiting for review",
  rejected: "Rejected",
};

const MONO = { fontFamily: "ui-monospace, monospace" };

export default function CreateBug() {
  const [form, setForm] = useState({
    title: "",
    prompt: "",
    hint: "",
    fn_name: "",
    difficulty: "medium",
    language: "js",
    buggy_code: TEMPLATE.js,
  });
  const [cases, setCases] = useState([{ ...BLANK_CASE }]);
  const [mine, setMine] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .myChallenges()
      .then((rows) => alive && setMine(rows))
      .catch(() => alive && setMine([]));
    return () => {
      alive = false;
    };
  }, []);

  // Replace the starter code only while it is still the starter code.
  function changeLanguage(language) {
    const untouched = form.buggy_code === TEMPLATE[form.language];
    setForm({
      ...form,
      language,
      buggy_code: untouched ? TEMPLATE[language] : form.buggy_code,
    });
  }

  function updateCase(index, field, value) {
    setCases((rows) => rows.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  }

  function parseCases() {
    return cases.map((row) => ({
      args: JSON.parse(row.args || "[]"),
      expected: JSON.parse(row.expected === "" ? "null" : row.expected),
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setNotice("");

    let parsed;
    try {
      parsed = parseCases();
    } catch {
      setError("Arguments and expected values must be valid JSON.");
      return;
    }

    setBusy(true);
    try {
      const created = await api.createChallenge({ ...form, test_cases: parsed });
      setForm({ ...form, title: "", prompt: "", hint: "", fn_name: "" });
      setCases([{ ...BLANK_CASE }]);
      setMine((rows) => [created, ...rows]);
      setNotice(
        created.status === "approved"
          ? `“${created.title}” is live in the challenge pool.`
          : `“${created.title}” sent for review — an admin adds it to the pool once approved.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function previewRun() {
    setError("");
    setNotice("");
    let parsed;
    try {
      parsed = parseCases();
    } catch {
      setError("Arguments and expected values must be valid JSON.");
      return;
    }
    setChecking(true);
    let outcome;
    try {
      outcome = await (form.language === "py"
        ? runPyBugTests(form.buggy_code, form.fn_name.trim(), parsed)
        : Promise.resolve(runBugTests(form.buggy_code, form.fn_name.trim(), parsed)));
    } finally {
      setChecking(false);
    }
    setNotice(
      `Buggy code passes ${outcome.passed}/${outcome.total} of these cases` +
        (outcome.passed === outcome.total
          ? " — the bug is not captured yet. Make a case fail first."
          : " — good, at least one case catches the bug.")
    );
  }

  return (
    <main className="page">
      <h1>Add a bug challenge</h1>
      <p className="muted">
        Write a function in JavaScript or Python with one real bug, then list the calls that expose
        it. Everything runs in the browser, so no test code reaches the server. Submissions go to the
        review queue — an admin approves them before they can appear in a match.
      </p>

      <form className="card form-grid" onSubmit={handleSubmit}>
        <TextField
          label="Title"
          value={form.title}
          onChange={(event) => setForm({ ...form, title: event.target.value })}
          inputProps={{ maxLength: 120 }}
          required
        />

        <div className="row-3">
          <TextField
            label="Function name"
            value={form.fn_name}
            onChange={(event) => setForm({ ...form, fn_name: event.target.value })}
            placeholder={form.language === "py" ? "count_words" : "total"}
            required
          />
          <TextField
            select
            label="Language"
            value={form.language}
            onChange={(event) => changeLanguage(event.target.value)}
          >
            <MenuItem value="js">JavaScript</MenuItem>
            <MenuItem value="py">Python</MenuItem>
          </TextField>
          <TextField
            select
            label="Difficulty"
            value={form.difficulty}
            onChange={(event) => setForm({ ...form, difficulty: event.target.value })}
          >
            <MenuItem value="easy">easy</MenuItem>
            <MenuItem value="medium">medium</MenuItem>
            <MenuItem value="hard">hard</MenuItem>
          </TextField>
        </div>

        <TextField
          label="Prompt (describe the symptom, not the fix)"
          value={form.prompt}
          onChange={(event) => setForm({ ...form, prompt: event.target.value })}
          multiline
          minRows={3}
          required
        />

        <TextField
          label="Hint (a nudge, not the fix — shown when the match ends)"
          value={form.hint}
          onChange={(event) => setForm({ ...form, hint: event.target.value })}
          multiline
          minRows={2}
          inputProps={{ maxLength: 1000 }}
          placeholder="Point at the line and the failing case. Do not write the fixed line."
        />

        <TextField
          label="Buggy code"
          value={form.buggy_code}
          onChange={(event) => setForm({ ...form, buggy_code: event.target.value })}
          multiline
          minRows={10}
          spellCheck={false}
          required
          slotProps={{ input: { sx: MONO } }}
        />

        <fieldset className="cases">
          <legend>Test cases</legend>
          {cases.map((row, index) => (
            <div className="case-row" key={index}>
              <TextField
                label="args (JSON list)"
                value={row.args}
                onChange={(event) => updateCase(index, "args", event.target.value)}
                slotProps={{ input: { sx: MONO } }}
              />
              <TextField
                label="expected (JSON)"
                value={row.expected}
                onChange={(event) => updateCase(index, "expected", event.target.value)}
                slotProps={{ input: { sx: MONO } }}
              />
              <Button
                variant="outlined"
                size="small"
                color="error"
                startIcon={<DeleteIcon />}
                onClick={() => setCases((rows) => rows.filter((_, i) => i !== index))}
                disabled={cases.length === 1}
              >
                Remove
              </Button>
            </div>
          ))}
          <Button
            variant="outlined"
            size="small"
            startIcon={<AddIcon />}
            sx={{ justifySelf: "start" }}
            onClick={() => setCases((rows) => [...rows, { args: "[]", expected: "null" }])}
          >
            Add case
          </Button>
        </fieldset>

        {error ? <Alert severity="error">{error}</Alert> : null}
        {notice ? <Alert severity="info">{notice}</Alert> : null}

        <div className="form-actions">
          <Button type="submit" variant="contained" startIcon={<SaveIcon />} disabled={busy}>
            {busy ? "Saving…" : "Submit for review"}
          </Button>
          <Button
            variant="outlined"
            startIcon={<PlayArrowIcon />}
            onClick={previewRun}
            disabled={checking}
          >
            {checking ? "Checking…" : "Check the bug locally"}
          </Button>
          <Button component={Link} to="/">
            Back to lobby
          </Button>
        </div>
      </form>

      <section className="card">
        <h2>Your submissions</h2>
        {mine.length === 0 ? (
          <p className="muted small">Nothing submitted yet. Your bugs show up here with their status.</p>
        ) : (
          <ul className="submission-list">
            {mine.map((bug) => (
              <li key={bug.id}>
                <span>
                  {bug.title}{" "}
                  <span className="muted small">
                    · {bug.fn_name} · {bug.language === "py" ? "Python" : "JavaScript"}
                  </span>
                </span>
                <span className={`pill ${bug.status}`}>{STATUS_COPY[bug.status] || bug.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
