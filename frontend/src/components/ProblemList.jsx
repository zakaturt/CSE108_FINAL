import { useState } from "react";

function focusLabel(focus) {
  if (focus === "css") return "CSS";
  if (focus === "js") return "JavaScript";
  if (focus === "python") return "Python";
  return "HTML";
}

function difficultyLabel(difficulty) {
  if (difficulty === "medium") return "Medium";
  if (difficulty === "hard") return "Hard";
  return "Easy";
}

function Votes({ problem, onVote }) {
  const score = problem.score || 0;
  return (
    <span className="votes">
      <button
        type="button"
        className={problem.myVote === 1 ? "vote up" : "vote"}
        aria-label="Thumbs up"
        onClick={(e) => {
          e.stopPropagation();
          onVote(problem.id, 1);
        }}
      >
        👍
      </button>
      <span>{score > 0 ? `+${score}` : score}</span>
      <button
        type="button"
        className={problem.myVote === -1 ? "vote down" : "vote"}
        aria-label="Thumbs down"
        onClick={(e) => {
          e.stopPropagation();
          onVote(problem.id, -1);
        }}
      >
        👎
      </button>
    </span>
  );
}

export default function ProblemList({ problems, user, onOpen, onDelete, onVote, empty }) {
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("all");

  if (problems.length === 0) return <p className="hint">{empty}</p>;

  const shown = problems.filter((problem) => {
    const matchesLevel = level === "all" || (problem.difficulty || "easy") === level;
    const matchesText = problem.title.toLowerCase().includes(query.trim().toLowerCase());
    return matchesLevel && matchesText;
  });

  return (
    <>
      {problems.length > 4 && (
        <div className="filters">
          <input
            placeholder="Search problems…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="all">All levels</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </div>
      )}
      <table>
        <thead>
          <tr>
            <th></th>
            <th>Title</th>
            <th>Edit</th>
            <th>Difficulty</th>
            <th>Tests</th>
            {onVote && <th>Votes</th>}
            <th></th>
          </tr>
        </thead>
        <tbody>
          {shown.map((problem) => (
            <tr key={problem.id} className="clickable" onClick={() => onOpen(problem.id)}>
              <td className="solved-cell">{problem.solved ? "✓" : ""}</td>
              <td>{problem.title}</td>
              <td>{focusLabel(problem.focus)}</td>
              <td>
                <span className={`pill ${problem.difficulty || "easy"}`}>
                  {difficultyLabel(problem.difficulty)}
                </span>
              </td>
              <td>{problem.testCount}</td>
              {onVote && (
                <td>
                  <Votes problem={problem} onVote={onVote} />
                </td>
              )}
              <td>
                {problem.authorId === user.id ? (
                  <button
                    className="btn danger small"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(problem.id);
                    }}
                  >
                    {onVote ? "Remove" : "Delete"}
                  </button>
                ) : (
                  onVote && problem.author
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {shown.length === 0 && <p className="hint">No problems match.</p>}
    </>
  );
}