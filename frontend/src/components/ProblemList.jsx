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
  if (problems.length === 0) return <p className="hint">{empty}</p>;
  return (
    <table>
      <thead>
        <tr>
          <th>Title</th>
          <th>Edit</th>
          <th>Difficulty</th>
          <th>Tests</th>
          {onVote && <th>Votes</th>}
          <th></th>
        </tr>
      </thead>
      <tbody>
        {problems.map((problem) => (
          <tr key={problem.id} className="clickable" onClick={() => onOpen(problem.id)}>
            <td>{problem.title}</td>
            <td>{focusLabel(problem.focus)}</td>
            <td className={`difficulty ${problem.difficulty || "easy"}`}>
              {difficultyLabel(problem.difficulty)}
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
  );
}
