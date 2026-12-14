import { useEffect, useState } from "react";
import { api } from "../api.js";

const medals = ["🥇", "🥈", "🥉"];

export default function Leaderboard() {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api.leaderboard().then(setRows).catch((err) => setError(err.message));
  }, []);

  return (
    <>
      <div className="page-head">
        <h2>Leaderboard</h2>
      </div>
      {error && <p className="error">{error}</p>}
      <section className="problem-group">
        {rows.length === 0 ? (
          <p className="hint">Nobody has solved a problem yet. Be the first!</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Rank</th>
                <th>Name</th>
                <th>Solved</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.name + i}>
                  <td>{medals[i] || i + 1}</td>
                  <td>{row.name}</td>
                  <td>{row.solved}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}