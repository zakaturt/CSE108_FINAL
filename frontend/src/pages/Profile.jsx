import { useEffect, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import EloBadge from "../components/EloBadge.jsx";
import EloSparkline from "../components/EloSparkline.jsx";
import { secondsLabel, shortDate, signed } from "../format.js";
import { Badge, CenterPanel, COLORS, Loading, MONO_FONT, Page, Panel, Tag } from "../ui.jsx";

function Stat({ label, children }) {
  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 0.25,
        p: 1.25,
        borderRadius: 2.5,
        bgcolor: COLORS.bgSoft,
        border: "1px solid",
        borderColor: "divider",
      }}
    >
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Box
        component="strong"
        sx={{ fontSize: 18, fontVariantNumeric: "tabular-nums", lineHeight: 1.3 }}
      >
        {children}
      </Box>
    </Box>
  );
}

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
      <Page>
        <CenterPanel>
          <Typography variant="h1" sx={{ mb: 1.5 }}>
            Player not found
          </Typography>
          <Stack spacing={2} sx={{ alignItems: "center" }}>
            <Alert severity="warning" sx={{ width: "100%" }}>
              {error}
            </Alert>
            <Button
              component={RouterLink}
              to="/leaderboard"
              variant="contained"
              startIcon={<EmojiEventsIcon />}
            >
              See the leaderboard
            </Button>
          </Stack>
        </CenterPanel>
      </Page>
    );
  }

  if (!profile) {
    return (
      <Page>
        <Loading>Loading profile…</Loading>
      </Page>
    );
  }

  const isMe = user && user.username === profile.username;

  return (
    <Page>
      <Panel
        sx={{
          display: "grid",
          gap: 2.5,
          alignItems: "center",
          gridTemplateColumns: { xs: "1fr", md: "1fr 1.4fr" },
        }}
      >
        <Box>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 1.25 }}>
            <Typography variant="h1">{profile.username}</Typography>
            {isMe ? <Tag>you</Tag> : null}
          </Stack>
          <EloBadge
            elo={profile.elo}
            tier={profile.tier}
            provisional={profile.provisional}
            streak={profile.current_streak}
          />
        </Box>
        <Box
          sx={{
            display: "grid",
            gap: 1.5,
            gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(4, 1fr)" },
          }}
        >
          <Stat label="Peak ELO">{profile.peak_elo}</Stat>
          <Stat label="Full-fix rate">{profile.win_rate}%</Stat>
          <Stat label="Matches">
            {profile.wins} full / {profile.losses} short
          </Stat>
          <Stat label="Best streak">
            {profile.best_streak}
            {profile.current_streak >= 3 ? ` 🔥 ${profile.current_streak}` : ""}
          </Stat>
        </Box>
      </Panel>

      <Panel>
        <Typography variant="h2">Rating trend</Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5, mb: 1.5 }}>
          Last {Math.min(profile.matches.length, 15)} matches, oldest to newest.
        </Typography>
        <EloSparkline matches={profile.matches} />
      </Panel>

      <Panel>
        <Typography variant="h2" sx={{ mb: 1.5 }}>
          Match history
        </Typography>
        {profile.matches.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            No rated runs yet. Host a room and invite your team.
          </Typography>
        ) : (
          <TableContainer>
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
                    <TableCell sx={{ fontFamily: MONO_FONT }}>{match.room_code}</TableCell>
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
                      <Box component="span" sx={{ color: "text.secondary" }}>
                        {match.elo_before} → {match.elo_after}
                      </Box>
                      <Box
                        component="span"
                        sx={{
                          ml: 0.75,
                          color:
                            match.elo_delta > 0
                              ? "success.main"
                              : match.elo_delta < 0
                                ? "error.main"
                                : "text.secondary",
                          fontWeight: 600,
                        }}
                      >
                        {signed(match.elo_delta)}
                      </Box>
                    </TableCell>
                    <TableCell align="right">{match.tests_passed}</TableCell>
                    <TableCell>
                      <Stack direction="row" useFlexGap spacing={0.75} sx={{ flexWrap: "wrap" }}>
                        {(match.badges || []).map((badge) => (
                          <Badge key={badge}>{badge}</Badge>
                        ))}
                      </Stack>
                    </TableCell>
                    <TableCell sx={{ color: "text.secondary" }}>
                      {shortDate(match.created_at)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        {profile.matches.length > 0 ? (
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.25 }}>
            Total time on the last run: {secondsLabel(profile.matches[0].time_ms)}
          </Typography>
        ) : null}
      </Panel>
    </Page>
  );
}
