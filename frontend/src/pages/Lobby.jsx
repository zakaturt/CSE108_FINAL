import { useEffect, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import LoginIcon from "@mui/icons-material/Login";
import ReplayIcon from "@mui/icons-material/Replay";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import EloBadge from "../components/EloBadge.jsx";
import { Field, MONO_FONT, Page, Panel, Tag } from "../ui.jsx";

const ROUND_CHOICES = [1, 3, 5];
const SECOND_CHOICES = [60, 90, 120, 180];

export default function Lobby() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [rounds, setRounds] = useState(3);
  const [seconds, setSeconds] = useState(120);
  const [mode, setMode] = useState("coop");
  const [stake, setStake] = useState(10);
  const [hidden, setHidden] = useState(false);
  const [code, setCode] = useState("");
  const [openRooms, setOpenRooms] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastRoom] = useState(() => {
    try {
      return localStorage.getItem("cdb_last_room") || "";
    } catch {
      return "";
    }
  });

  useEffect(() => {
    let alive = true;

    async function load() {
      try {
        const rows = await api.rooms();
        if (alive) setOpenRooms(rows);
      } catch {
        if (alive) setOpenRooms([]);
      }
    }

    load();
    // Refresh the room list every 4 seconds.
    const timer = setInterval(load, 4000);
    const wake = () => {
      if (!document.hidden) load();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);

    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
    };
  }, []);

  async function createRoom() {
    setBusy(true);
    setError("");
    try {
      const state = await api.createRoom(rounds, seconds, mode, stake, hidden);
      localStorage.setItem("cdb_last_room", state.room_code);
      navigate(`/room/${state.room_code}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function joinByCode(event) {
    event.preventDefault();
    const clean = code.trim().toUpperCase();
    if (clean.length >= 4) {
      navigate(`/room/${clean}`);
    }
  }

  return (
    <Page>
      {lastRoom ? (
        <Box
          sx={{
            display: "flex",
            alignItems: { xs: "stretch", sm: "center" },
            flexDirection: { xs: "column", sm: "row" },
            justifyContent: "space-between",
            gap: 1.5,
            px: 2,
            py: 1.5,
            borderRadius: 3,
            border: "1px dashed",
            borderColor: "rgba(91, 140, 255, 0.45)",
            bgcolor: "rgba(91, 140, 255, 0.1)",
          }}
        >
          <Typography variant="body2">
            You were in room <strong>{lastRoom}</strong>
          </Typography>
          <Button
            component={RouterLink}
            to={`/room/${lastRoom}`}
            variant="contained"
            size="small"
            startIcon={<ReplayIcon />}
          >
            Rejoin room
          </Button>
        </Box>
      ) : null}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "1.6fr 1fr" },
          gap: 2.25,
          alignItems: "start",
        }}
      >
        <Box>
          <Typography variant="h1">Co&apos;de&apos;Bugging</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
            One broken function, one clock, up to eight players. Fix it as a team,
            or race them for rating.
          </Typography>
        </Box>
        <Panel sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 700 }}
          >
            You
          </Typography>
          <Typography sx={{ fontWeight: 700, fontSize: 17 }}>{user.username}</Typography>
          <EloBadge
            elo={user.elo}
            tier={user.tier}
            provisional={user.provisional}
            streak={user.current_streak}
          />
          <Stack
            direction="row"
            useFlexGap
            spacing={1.25}
            sx={{ color: "text.secondary", fontSize: 13, flexWrap: "wrap" }}
          >
            <span>{user.wins} full fixes</span>
            <span>{user.losses} unfinished</span>
            <span>Peak {user.peak_elo}</span>
            <span>Best streak {user.best_streak}</span>
          </Stack>
          <Link
            component={RouterLink}
            to={`/u/${user.username}`}
            underline="hover"
            sx={{ fontSize: 13, fontWeight: 600, width: "fit-content" }}
          >
            View profile →
          </Link>
        </Panel>
      </Box>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
          gap: 2.25,
          alignItems: "start",
        }}
      >
        <Panel sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
          <Typography variant="h2">
            {mode === "comp" ? "Host a comp room" : "Host a co-op room"}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {mode === "comp"
              ? "Winner takes rating from every other player."
              : "You get the room code. Share it — everyone who joins helps."}
          </Typography>

          <Field label="Mode">
            <ToggleButtonGroup
              exclusive
              size="small"
              value={mode}
              onChange={(_, value) => value && setMode(value)}
              aria-label="Mode"
            >
              <ToggleButton value="coop" aria-label="Co-op mode">
                Co-op
              </ToggleButton>
              <ToggleButton value="comp" aria-label="Comp mode">
                Comp
              </ToggleButton>
            </ToggleButtonGroup>
          </Field>

          {mode === "comp" ? (
            <Field label="Stake: the winner takes this from each loser">
              <ToggleButtonGroup
                exclusive
                size="small"
                value={stake}
                onChange={(_, value) => value && setStake(value)}
                aria-label="Stake"
              >
                {[5, 10, 25].map((value) => (
                  <ToggleButton key={value} value={value} aria-label={`${value} rating stake`}>
                    {value}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Field>
          ) : null}

          <Field
            label="Room code"
            hint={
              hidden
                ? "Hidden: the room stays off the open list and the code starts masked. Share the code yourself."
                : "Public: the room shows in the open list. Anyone can join with the code."
            }
          >
            <ToggleButtonGroup
              exclusive
              size="small"
              value={hidden ? "hidden" : "public"}
              onChange={(_, value) => value && setHidden(value === "hidden")}
              aria-label="Room code"
            >
              <ToggleButton value="public" aria-label="Show room in the open list">
                Public
              </ToggleButton>
              <ToggleButton value="hidden" aria-label="Keep the room off the open list">
                Hidden
              </ToggleButton>
            </ToggleButtonGroup>
          </Field>

          <Field label="Rounds">
            <ToggleButtonGroup
              exclusive
              size="small"
              value={rounds}
              onChange={(_, value) => value && setRounds(value)}
              aria-label="Rounds"
            >
              {ROUND_CHOICES.map((value) => (
                <ToggleButton key={value} value={value} aria-label={`${value} rounds`}>
                  {value}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Field>

          <Field label="Seconds per round">
            <ToggleButtonGroup
              exclusive
              size="small"
              value={seconds}
              onChange={(_, value) => value && setSeconds(value)}
              aria-label="Seconds per round"
            >
              {SECOND_CHOICES.map((value) => (
                <ToggleButton key={value} value={value} aria-label={`${value} seconds`}>
                  {value}s
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Field>

          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={createRoom}
            disabled={busy}
            sx={{ alignSelf: "flex-start" }}
          >
            {busy ? "Building room…" : "Create room"}
          </Button>
          {error ? <Alert severity="error">{error}</Alert> : null}
        </Panel>

        <Panel sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
          <Typography variant="h2">Join with a code</Typography>
          <Typography variant="caption" color="text.secondary">
            Ask the host for the six characters.
          </Typography>
          <Box
            component="form"
            onSubmit={joinByCode}
            sx={{ display: "flex", gap: 1.25, flexWrap: "wrap", alignItems: "stretch" }}
          >
            <TextField
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="ABC123"
              inputProps={{ maxLength: 8, "aria-label": "Room code" }}
              sx={{
                flex: "1 1 160px",
                minWidth: 0,
                "& .MuiOutlinedInput-input": {
                  textTransform: "uppercase",
                  letterSpacing: "0.35em",
                  fontFamily: MONO_FONT,
                  fontSize: 18,
                  fontWeight: 600,
                  textAlign: "center",
                  py: 1.25,
                },
              }}
            />
            <Button type="submit" variant="outlined" startIcon={<LoginIcon />}>
              Join
            </Button>
          </Box>

          <Stack direction="row" spacing={1} sx={{ alignItems: "center", mt: 0.75 }}>
            <Typography variant="h3">Rooms you can join</Typography>
            <Stack
              direction="row"
              spacing={0.75}
              title="This list updates by itself"
              sx={{
                alignItems: "center",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: "text.secondary",
              }}
            >
              <Box
                sx={{
                  width: 7,
                  height: 7,
                  borderRadius: "50%",
                  bgcolor: "success.main",
                  animation: "cdbPulse 2s ease-in-out infinite",
                }}
              />
              live
            </Stack>
          </Stack>
          {openRooms.length === 0 ? (
            <Typography variant="caption" color="text.secondary">
              No open rooms right now. This list updates by itself — create one and invite a
              friend.
            </Typography>
          ) : (
            <Box
              component="ul"
              sx={{
                listStyle: "none",
                m: 0,
                p: 0,
                display: "flex",
                flexDirection: "column",
                gap: 1,
              }}
            >
              {openRooms.map((room) => (
                <Box component="li" key={room.room_code}>
                  <Box
                    component={RouterLink}
                    to={`/room/${room.room_code}`}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 1,
                      px: 1.5,
                      py: 1.25,
                      borderRadius: 2.5,
                      border: "1px solid",
                      borderColor: "divider",
                      color: "text.primary",
                      transition: "border-color 0.15s ease, background-color 0.15s ease",
                      "&:hover": {
                        borderColor: "primary.main",
                        bgcolor: "action.hover",
                        textDecoration: "none",
                      },
                    }}
                  >
                    <Box
                      component="strong"
                      sx={{ fontFamily: MONO_FONT, letterSpacing: "0.1em", fontSize: 15 }}
                    >
                      {room.room_code}
                    </Box>
                    {room.status === "playing" ? <Tag tone="good">running</Tag> : null}
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ ml: "auto", textAlign: "right" }}
                    >
                      {room.host} · {room.players} player{room.players === 1 ? "" : "s"} ·{" "}
                      {room.rounds}×{room.round_seconds}s · {room.mode === "comp" ? "comp" : "co-op"}
                    </Typography>
                  </Box>
                </Box>
              ))}
            </Box>
          )}
        </Panel>
      </Box>

      <Panel
        sx={{
          "& ol": {
            m: 0,
            pl: 2.5,
            color: "text.secondary",
            display: "grid",
            gap: 0.75,
            fontSize: 14,
          },
          "& li": { pl: 0.5 },
        }}
      >
        <Box
          sx={{
            display: "grid",
            gap: { xs: 3, md: 4 },
            gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
          }}
        >
          <Box>
            <Typography variant="h2" sx={{ mb: 1.25 }}>
              How a co-op run works
            </Typography>
            <Box component="ol">
              <li>The team gets one buggy function, one shared editor and one countdown.</li>
              <li>Every edit appears for the whole team within a second. Work on the fix together.</li>
              <li>
                The bug closes the moment the shared fix passes every test — or when the clock hits
                zero.
              </li>
              <li>
                Rating: +1 for each bug the team fixes, −1 for each bug it misses. Every teammate
                moves the same way.
              </li>
            </Box>
          </Box>

          <Box>
            <Typography variant="h2" sx={{ mb: 1.25 }}>
              How a comp run works
            </Typography>
            <Box component="ol">
              <li>Every player gets a private copy of the same buggy function and one countdown.</li>
              <li>You cannot see the other copies. Race to pass every test before the clock.</li>
              <li>A bug counts for you when your own fix passes every test.</li>
              <li>
                The player with the most fixed bugs takes the stake from each loser. A bug tie goes
                to most tests, then fastest time.
              </li>
            </Box>
          </Box>
        </Box>
      </Panel>
    </Page>
  );
}
