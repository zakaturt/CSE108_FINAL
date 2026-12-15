import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";

const DIFFICULTY_COLOR = { easy: "success", medium: "warning", hard: "error" };
const STATUS_COLOR = { approved: "success", pending: "warning", rejected: "error" };
const STATUS_LABEL = {
  approved: "In the pool",
  pending: "Pending",
  rejected: "Rejected",
};

const FILTERS = [
  { key: "all", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "approved", label: "In the pool" },
  { key: "rejected", label: "Rejected" },
];

export default function Review() {
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    if (!user?.is_admin) return undefined;
    let alive = true;
    api
      .adminChallenges()
      .then((data) => alive && setRows(data))
      .catch((err) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, [user?.is_admin]);

  const counts = useMemo(() => {
    const tally = { all: rows?.length || 0, pending: 0, approved: 0, rejected: 0 };
    for (const row of rows || []) tally[row.status] = (tally[row.status] || 0) + 1;
    return tally;
  }, [rows]);

  const shown = (rows || []).filter((row) => filter === "all" || row.status === filter);

  async function decide(bug, status) {
    setBusyId(bug.id);
    setError("");
    setNotice("");
    try {
      const updated = await api.reviewChallenge(bug.id, status);
      setRows((list) =>
        (list || []).map((row) => (row.id === bug.id ? { ...row, status: updated.status } : row))
      );
      setNotice(
        status === "approved"
          ? `“${updated.title}” is in the pool now.`
          : `“${updated.title}” is out of the pool.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  if (!user?.is_admin) {
    return (
      <main className="page">
        <div className="card center-card">
          <h1>Admins only</h1>
          <Alert severity="warning">Your account cannot review bugs.</Alert>
          <Button component={Link} to="/" variant="contained">
            Back to lobby
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main className="page">
      <h1>Review bugs</h1>
      <p className="muted">
        Every bug in the game. Approve one to put it in the match pool. Reject one to take it out.
      </p>

      {error ? <Alert severity="error">{error}</Alert> : null}
      {notice ? <Alert severity="success">{notice}</Alert> : null}

      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 2 }}>
        {FILTERS.map((item) => (
          <Chip
            key={item.key}
            label={`${item.label} (${counts[item.key] || 0})`}
            onClick={() => setFilter(item.key)}
            color={filter === item.key ? "primary" : "default"}
            variant={filter === item.key ? "filled" : "outlined"}
          />
        ))}
      </Box>

      {!rows ? (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, color: "text.secondary" }}>
          <CircularProgress size={18} />
          <span>Loading the bugs…</span>
        </Box>
      ) : shown.length === 0 ? (
        <section className="card">
          <p className="muted" style={{ margin: 0 }}>
            No bug matches this filter.
          </p>
        </section>
      ) : (
        <Box sx={{ display: "grid", gap: 2 }}>
          {shown.map((bug) => (
            <section className="card" key={bug.id}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                <h2 style={{ margin: 0 }}>{bug.title}</h2>
                <Chip
                  size="small"
                  variant="outlined"
                  label={bug.language === "py" ? "Python" : "JavaScript"}
                />
                <Chip
                  size="small"
                  variant="outlined"
                  color={DIFFICULTY_COLOR[bug.difficulty] || "default"}
                  label={bug.difficulty}
                  sx={{ textTransform: "capitalize" }}
                />
                <Chip
                  size="small"
                  variant="outlined"
                  color={STATUS_COLOR[bug.status] || "default"}
                  label={STATUS_LABEL[bug.status] || bug.status}
                />
                <span className="muted small">
                  by <Link to={`/u/${bug.author}`}>{bug.author}</Link> · {bug.fn_name} ·{" "}
                  {bug.test_cases.length} case{bug.test_cases.length === 1 ? "" : "s"}
                </span>
              </Box>

              <p className="muted" style={{ marginTop: 8 }}>
                {bug.prompt}
              </p>
              <pre className="mono review-code">{bug.buggy_code}</pre>

              <Box sx={{ display: "flex", gap: 1, mt: 1.5 }}>
                <Button
                  variant={bug.status === "approved" ? "outlined" : "contained"}
                  color="success"
                  size="small"
                  onClick={() => decide(bug, "approved")}
                  disabled={busyId === bug.id || bug.status === "approved"}
                >
                  {busyId === bug.id ? "Saving…" : bug.status === "approved" ? "In the pool" : "Approve"}
                </Button>
                <Button
                  variant="outlined"
                  color="error"
                  size="small"
                  onClick={() => decide(bug, "rejected")}
                  disabled={busyId === bug.id || bug.status === "rejected"}
                >
                  {bug.status === "rejected" ? "Rejected" : "Reject"}
                </Button>
              </Box>
            </section>
          ))}
        </Box>
      )}
    </main>
  );
}
