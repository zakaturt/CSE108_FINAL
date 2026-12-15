import { useEffect, useMemo, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { CenterPanel, Loading, MONO_FONT, Page, Panel } from "../ui.jsx";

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
      <Page>
        <CenterPanel>
          <Typography variant="h1" sx={{ mb: 1.5 }}>
            Admins only
          </Typography>
          <Stack spacing={2} sx={{ alignItems: "center" }}>
            <Alert severity="warning" sx={{ width: "100%" }}>
              Your account cannot review bugs.
            </Alert>
            <Button component={RouterLink} to="/" variant="contained">
              Back to lobby
            </Button>
          </Stack>
        </CenterPanel>
      </Page>
    );
  }

  return (
    <Page sx={{ maxWidth: 1040 }}>
      <Box>
        <Typography variant="h1">Review bugs</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
          Every bug in the game. Approve one to put it in the match pool. Reject one to take it
          out.
        </Typography>
      </Box>

      {error ? <Alert severity="error">{error}</Alert> : null}
      {notice ? <Alert severity="success">{notice}</Alert> : null}

      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
        {FILTERS.map((item) => (
          <Chip
            key={item.key}
            label={`${item.label} (${counts[item.key] || 0})`}
            onClick={() => setFilter(item.key)}
            color={filter === item.key ? "primary" : "default"}
            variant={filter === item.key ? "filled" : "outlined"}
          />
        ))}
      </Stack>

      {!rows ? (
        <Loading>Loading the bugs…</Loading>
      ) : shown.length === 0 ? (
        <Panel>
          <Typography variant="body2" color="text.secondary">
            No bug matches this filter.
          </Typography>
        </Panel>
      ) : (
        <Box sx={{ display: "grid", gap: 2 }}>
          {shown.map((bug) => (
            <Panel key={bug.id} sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
              <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                <Typography variant="h2">{bug.title}</Typography>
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
                <Typography variant="caption" color="text.secondary">
                  by{" "}
                  <Link component={RouterLink} to={`/u/${bug.author}`} underline="hover">
                    {bug.author}
                  </Link>{" "}
                  · {bug.fn_name} · {bug.test_cases.length} case
                  {bug.test_cases.length === 1 ? "" : "s"}
                </Typography>
              </Stack>

              <Typography variant="body2" color="text.secondary">
                {bug.prompt}
              </Typography>
              <Box
                component="pre"
                sx={{
                  m: 0,
                  p: 1.5,
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 2,
                  bgcolor: "rgba(8, 12, 24, 0.6)",
                  fontFamily: MONO_FONT,
                  fontSize: 12.5,
                  lineHeight: 1.5,
                  whiteSpace: "pre-wrap",
                  overflowX: "auto",
                }}
              >
                {bug.buggy_code}
              </Box>

              <Stack direction="row" spacing={1}>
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
              </Stack>
            </Panel>
          ))}
        </Box>
      )}
    </Page>
  );
}
