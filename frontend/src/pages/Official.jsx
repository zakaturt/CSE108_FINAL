import { useEffect, useState } from "react";
import { api } from "../api.js";
import ProblemList from "../components/ProblemList.jsx";
import Problem from "./Problem.jsx";

export default function Official({ user }) {
  const [problems, setProblems] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.problems().then(setProblems).catch((err) => setError(err.message));
  }, []);

  async function handleDelete(id) {
    setError("");
    try {
      await api.deleteProblem(id);
      setProblems((rows) => rows.filter((row) => row.id !== id));
    } catch (err) {
      setError(err.message);
    }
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
        onSolved={(id) =>
          setProblems((rows) => rows.map((row) => (row.id === id ? { ...row, solved: true } : row)))
        }
      />
    );
  }

  const shown = problems.filter((problem) => problem.official);
  const solvedCount = shown.filter((problem) => problem.solved).length;
  const percent = shown.length ? (solvedCount / shown.length) * 100 : 0;

  return (
    <>
      <div className="page-head">
        <h2>Official</h2>
      </div>
      <div className="progress">
        <div className="progress-bar" style={{ width: `${percent}%` }} />
      </div>
      <p className="hint">
        {solvedCount} of {shown.length} solved
      </p>
      {error && <p className="error">{error}</p>}
      <div className="problem-columns">
        <section className="problem-group">
          <ProblemList
            problems={shown}
            user={user}
            onOpen={setOpenId}
            onDelete={handleDelete}
            empty="No official problems yet."
          />
        </section>
      </div>
    </>
  );
}