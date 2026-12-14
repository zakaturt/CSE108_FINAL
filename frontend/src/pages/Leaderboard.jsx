import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import TierBadge, { TIER_ORDER, TIER_RANGE } from "../components/TierBadge.jsx";

function countByTier(rows) {
  const counts = {};
  for (const row of rows || []) {
    counts[row.tier] = (counts[row.tier] || 0) + 1;
  }
  return counts;
}

export default function Leaderboard() {
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    api
      .leaderboard()
      .then((data) => alive && setRows(data))
      .catch((err) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, []);

  const counts = countByTier(rows);

  return (
    <main className="page">
      <h1>Leaderboard</h1>
      <p className="muted">
        Top 25 by rating. Each bug the team fixes adds 1 rating point, and each bug it misses takes 1
        away.
      </p>

      {error ? <Alert severity="error">{error}</Alert> : null}

      <section className="card">
        <h2>Tiers</h2>
        <p className="muted small">Rating bands, highest first. Counts come from this leaderboard.</p>
        <Box
          sx={{
            display: "grid",
            gap: 1.5,
            mt: 1.5,
            gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(5, 1fr)" },
          }}
        >
          {TIER_ORDER.map((tier) => {
            const count = counts[tier] || 0;
            const mine = user && user.tier === tier;
            return (
              <Box
                key={tier}
                sx={{
                  p: 1.5,
                  display: "grid",
                  gap: 0.75,
                  justifyItems: "start",
                  border: "1px solid",
                  borderColor: mine ? "primary.main" : "divider",
                  borderRadius: 2,
                  bgcolor: "rgba(23, 33, 56, 0.5)",
                }}
              >
                <TierBadge tier={tier} />
                <Typography variant="caption" color="text.secondary">
                  {TIER_RANGE[tier]} Elo · {count} {count === 1 ? "player" : "players"}
                  {mine ? " · you" : ""}
                </Typography>
              </Box>
            );
          })}
        </Box>
      </section>

      {!rows ? (
        <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", color: "text.secondary" }}>
          <CircularProgress size={18} />
          <Typography variant="body2">Loading…</Typography>
        </Box>
      ) : (
        <section className="card">
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>#</TableCell>
                <TableCell>Player</TableCell>
                <TableCell>Tier</TableCell>
                <TableCell align="right">ELO</TableCell>
                <TableCell align="right">Peak</TableCell>
                <TableCell align="right">Full fixes</TableCell>
                <TableCell align="right">Streak</TableCell>
                <TableCell align="right">Games</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => {
                const mine = user && user.id === row.id;
                return (
                  <TableRow key={row.id} hover selected={mine}>
                    <TableCell>{row.rank}</TableCell>
                    <TableCell>
                      <Link to={`/u/${row.username}`}>{row.username}</Link>
                    </TableCell>
                    <TableCell>
                      <TierBadge tier={row.tier} />
                    </TableCell>
                    <TableCell align="right">{row.elo}</TableCell>
                    <TableCell align="right" sx={{ color: "text.secondary" }}>
                      {row.peak_elo}
                    </TableCell>
                    <TableCell align="right">{row.win_rate}%</TableCell>
                    <TableCell align="right">
                      {row.current_streak}
                      {row.current_streak >= 3 ? " 🔥" : ""}
                    </TableCell>
                    <TableCell align="right" sx={{ color: "text.secondary" }}>
                      {row.games_played}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {rows.length === 0 ? <p className="muted">Nobody has played yet.</p> : null}
        </section>
      )}
    </main>
  );
}
