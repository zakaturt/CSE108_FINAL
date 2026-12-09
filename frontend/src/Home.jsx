import { useEffect, useState } from "react";
import { api } from "./api.js";

export default function Home() {
  const [entries, setEntries] = useState([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api.entries().then(setEntries).catch((err) => setError(err.message));
  }, []);

  async function handleAdd(e) {
    e.preventDefault();
    setError("");
    try {
      const created = await api.createEntry(title, body);
      setEntries((rows) => [created, ...rows]);
      setTitle("");
      setBody("");
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(id) {
    setError("");
    try {
      await api.deleteEntry(id);
      setEntries((rows) => rows.filter((row) => row.id !== id));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <h2>Workspace</h2>
      <p className="hint">
        This list is a placeholder. Each row is saved in the database and belongs
        only to the signed-in user. Replace it with your own feature.
      </p>
      <form className="panel" onSubmit={handleAdd}>
        <label>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          Notes
          <input value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="actions">
          <button className="btn" type="submit">
            Add
          </button>
        </div>
      </form>
      {entries.length === 0 ? (
        <p className="hint">Nothing here yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Title</th>
              <th>Notes</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {entries.map((row) => (
              <tr key={row.id}>
                <td>{row.title}</td>
                <td>{row.body}</td>
                <td>
                  <button className="btn danger small" onClick={() => handleDelete(row.id)}>
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
