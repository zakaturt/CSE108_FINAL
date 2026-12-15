import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import AddIcon from "@mui/icons-material/Add";
import LoginIcon from "@mui/icons-material/Login";
import ReplayIcon from "@mui/icons-material/Replay";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import EloBadge from "../components/EloBadge.jsx";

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
    // Keep the list fresh, so new rooms show up without a page refresh.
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
    <main className="page">
      {lastRoom ? (
        <div className="rejoin-banner">
          <span>
            You were in room <strong>{lastRoom}</strong>
          </span>
          <Button
            component={Link}
            to={`/room/${lastRoom}`}
            variant="contained"
            size="small"
            startIcon={<ReplayIcon />}
          >
            Rejoin room
          </Button>
        </div>
      ) : null}

      <section className="lobby-head">
        <div>
          <h1>Co&apos;de&apos;Bugging</h1>
          <p className="muted">
            One broken JavaScript function, one clock, up to eight players. Fix it as a team,
            or race them for rating.
          </p>
        </div>
        <div className="player-card card">
          <span className="muted small">You</span>
          <strong>{user.username}</strong>
          <EloBadge
            elo={user.elo}
            tier={user.tier}
            provisional={user.provisional}
            streak={user.current_streak}
          />
          <div className="player-card-stats">
            <span>{user.wins} full fixes</span>
            <span>{user.losses} unfinished</span>
            <span>Peak {user.peak_elo}</span>
            <span>Best streak {user.best_streak}</span>
          </div>
          <Link className="link" to={`/u/${user.username}`}>
            View profile →
          </Link>
        </div>
      </section>

      <section className="lobby-grid">
        <div className="card">
          <h2>{mode === "comp" ? "Host a comp room" : "Host a co-op room"}</h2>
          <p className="muted small">
            {mode === "comp"
              ? "Winner takes rating from every other player."
              : "You get the room code. Share it — everyone who joins helps."}
          </p>

          <div className="field">
            <span className="muted small">Mode</span>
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
          </div>

          {mode === "comp" ? (
            <div className="field">
              <span className="muted small">Stake: the winner takes this from each loser</span>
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
            </div>
          ) : null}

          <div className="field">
            <span className="muted small">Room code</span>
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
            <span className="muted small">
              {hidden
                ? "Hidden: the room stays off the open list and the code starts masked. Share the code yourself."
                : "Public: the room shows in the open list. Anyone can join with the code."}
            </span>
          </div>

          <div className="field">
            <span className="muted small">Rounds</span>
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
          </div>

          <div className="field">
            <span className="muted small">Seconds per round</span>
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
          </div>

          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={createRoom}
            disabled={busy}
          >
            {busy ? "Building room…" : "Create room"}
          </Button>
          {error ? <Alert severity="error">{error}</Alert> : null}
        </div>

        <div className="card">
          <h2>Join with a code</h2>
          <p className="muted small">Ask the host for the six characters.</p>
          <form className="join-form" onSubmit={joinByCode}>
            <TextField
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="ABC123"
              inputProps={{ maxLength: 8, "aria-label": "Room code" }}
              className="code-input"
            />
            <Button type="submit" variant="outlined" startIcon={<LoginIcon />}>
              Join
            </Button>
          </form>

          <div className="section-title">
            <h3 className="subsection">Rooms you can join</h3>
            <span className="live-tag" title="This list updates by itself">
              live
            </span>
          </div>
          {openRooms.length === 0 ? (
            <p className="muted small">
              No open rooms right now. This list updates by itself — create one and invite a
              friend.
            </p>
          ) : (
            <ul className="room-list">
              {openRooms.map((room) => (
                <li key={room.room_code}>
                  <Link to={`/room/${room.room_code}`}>
                    <strong>{room.room_code}</strong>
                    {room.status === "playing" ? <span className="tag">running</span> : null}
                    <span className="muted small">
                      {room.host} · {room.players} player{room.players === 1 ? "" : "s"} ·{" "}
                      {room.rounds}×{room.round_seconds}s · {room.mode === "comp" ? "comp" : "co-op"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="card how">
        <h2>{mode === "comp" ? "How a comp run works" : "How a co-op run works"}</h2>
        <ol>
          {mode === "comp" ? (
            <>
              <li>Every player gets a private copy of the same buggy function and one countdown.</li>
              <li>You cannot see the other copies. Race to pass every test before the clock.</li>
              <li>A bug counts for you when your own fix passes every test.</li>
              <li>The player with the most fixed bugs wins and takes 10 rating from each loser.</li>
            </>
          ) : (
            <>
              <li>The team gets one buggy function, one shared editor and one countdown.</li>
              <li>
                Every edit appears for the whole team within a second. Work on the fix together.
              </li>
              <li>
                The bug closes the moment the shared fix passes every test — or when the clock
                hits zero.
              </li>
              <li>
                Rating: +1 for each bug the team fixes, −1 for each bug it misses. Every teammate
                moves the same way.
              </li>
            </>
          )}
        </ol>
      </section>
    </main>
  );
}
