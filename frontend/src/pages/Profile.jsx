import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import EloBadge from "../components/EloBadge.jsx";
import EloSparkline from "../components/EloSparkline.jsx";
import { secondsLabel, shortDate, signed } from "../format.js";

export default function Profile() {
  const { username } = useParams();
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    setProfile(null);
    setError("");
    api
      .user(username)
      .then((data) => alive && setProfile(data))
      .catch((err) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, [username]);

  if (error) {
    return (
      <main className="page">
        <div className="card center-card">
          <h1>Player not found</h1>
          <Alert severity="warning">{error}</Alert>
          <Button
            component={Link}
            to="/leaderboard"
            variant="contained"
            startIcon={<EmojiEventsIcon />}
          >
            See the leaderboard
          </Button>
        </div>
      </main>
    );
  }

  if (!profile) {
    return (
      <main className="page">
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, color: "text.secondary" }}>
          <CircularProgress size={18} />
          <span>Loading profile…</span>
        </Box>
      </main>
    );
  }

  const isMe = user && user.username === profile.username;

  return (
    <main className="page">
      <section className="card profile-head">
        <div>
          <h1>
            {profile.username}
            {isMe ? <span className="tag">you</span> : null}
          </h1>
          <EloBadge
            elo={profile.elo}
            tier={profile.tier}
            provisional={profile.provisional}
            streak={profile.current_streak}
          />
        </div>
        <div className="stat-grid">
          <div className="stat">
            <span className="muted small">Peak ELO</span>
            <strong>{profile.peak_elo}</strong>
          </div>
          <div className="stat">
            <span className="muted small">Full-fix rate</span>
            <strong>{profile.win_rate}%</strong>
          </div>
          <div className="stat">
            <span className="muted small">Matches</span>
            <strong>
              {profile.wins} full / {profile.losses} short
            </strong>
          </div>
          <div className="stat">
            <span className="muted small">Best streak</span>
            <strong>
              {profile.best_streak}
              {profile.current_streak >= 3 ? ` 🔥 ${profile.current_streak}` : ""}
            </strong>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Rating trend</h2>
        <p className="muted small">
          Last {Math.min(profile.matches.length, 15)} matches, oldest to newest.
        </p>
        <EloSparkline matches={profile.matches} />
      </section>

      <section className="card">
        <h2>Match history</h2>
        {profile.matches.length === 0 ? (
          <p className="muted">No rated runs yet. Host a room and invite your team.</p>
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Room</TableCell>
                <TableCell>Mode</TableCell>
                <TableCell>Winner</TableCell>
                <TableCell>Rating</TableCell>
                <TableCell align="right">Tests passed</TableCell>
                <TableCell>Callouts</TableCell>
                <TableCell>Date</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {profile.matches.map((match) => (
                <TableRow key={match.match_id} hover>
                  <TableCell sx={{ fontFamily: "ui-monospace, monospace" }}>{match.room_code}</TableCell>
                  <TableCell>{match.mode === "comp" ? "Comp" : "Co-op"}</TableCell>
                  <TableCell>
                    {match.mode === "comp"
                      ? match.winner
                        ? match.winner === profile.username
                          ? "You"
                          : match.winner
                        : "Draw"
                      : "Team"}
                  </TableCell>
                  <TableCell>
                    <span className="muted">
                      {match.elo_before} → {match.elo_after}
                    </span>{" "}
                    <span className={match.elo_delta >= 0 ? "up" : "down"}>
                      {signed(match.elo_delta)}
                    </span>
                  </TableCell>
                  <TableCell align="right">{match.tests_passed}</TableCell>
                  <TableCell>
                    <div className="badge-row">
                      {(match.badges || []).map((badge) => (
                        <span
                          key={badge}
                          className={`badge ${badge.toLowerCase().replace(/[^a-z]+/g, "-")}`}
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell sx={{ color: "text.secondary" }}>{shortDate(match.created_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {profile.matches.length > 0 ? (
          <p className="muted small">
            Total time on the last run: {secondsLabel(profile.matches[0].time_ms)}
          </p>
        ) : null}
      </section>
    </main>
  );
}
