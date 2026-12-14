import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Stack from "@mui/material/Stack";
import LinearProgress from "@mui/material/LinearProgress";
import Snackbar from "@mui/material/Snackbar";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import BoltIcon from "@mui/icons-material/Bolt";
import ChatBubbleOutlineIcon from "@mui/icons-material/ChatBubbleOutlineRounded";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import GroupsIcon from "@mui/icons-material/Groups";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import SendIcon from "@mui/icons-material/Send";
import TaskAltIcon from "@mui/icons-material/TaskAlt";
import VisibilityIcon from "@mui/icons-material/Visibility";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOff";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import EloBadge from "../components/EloBadge.jsx";
import { clock, secondsLabel, signed, timeAgo } from "../format.js";
import { indentSelection } from "../utils/indentCode.js";
import { runBugTests } from "../utils/runBugTests.js";
import TierBadge from "../components/TierBadge.jsx";

const POLL_MS = 1500;
// Send the text this long after a keypress.
const PUSH_MS = 700;
// Do not pull a teammate's text while you type.
const IDLE_MS = 1300;

const DIFFICULTY_COLOR = { easy: "success", medium: "warning", hard: "error" };

/** "line 4, col 12" for a caret index. */
function cursorLabel(text, index) {
  if (typeof index !== "number") return "";
  const head = String(text || "").slice(0, Math.max(0, index));
  const lines = head.split("\n");
  return `line ${lines.length}, col ${lines[lines.length - 1].length + 1}`;
}

/** One coloured span per author. Unsaved text uses your own colour. */
function textSegments(text, runs, players, mine) {
  const colors = new Map((players || []).map((player) => [player.username, player.color]));
  const segments = [];
  let index = 0;
  for (const run of runs || []) {
    if (index >= text.length) break;
    const take = Math.min(Math.max(0, Number(run.length) || 0), text.length - index);
    if (take > 0) {
      segments.push({
        text: text.slice(index, index + take),
        color: run.username ? colors.get(run.username) || mine : null,
      });
      index += take;
    }
  }
  if (index < text.length) segments.push({ text: text.slice(index), color: mine });
  return segments;
}

function DifficultyChip({ level }) {
  return (
    <Chip
      label={level}
      size="small"
      variant="outlined"
      color={DIFFICULTY_COLOR[level] || "default"}
      sx={{ textTransform: "capitalize", height: 22, fontSize: 11 }}
    />
  );
}

function TeamPanel({ room, viewerId }) {
  const comp = room.mode === "comp";
  const percent = room.team_total
    ? Math.round((100 * room.team_passed) / room.team_total)
    : 0;
  const editor = room.code_by;
  const editing = editor && room.code_at && Date.now() - room.code_at < 6000;
  const editorRow = room.players.find((player) => player.username === editor);
  const editorColor = editorRow?.color || "#4ea1ff";

  return (
    <div className="card">
      <h3 className="section-title">
        <GroupsIcon fontSize="small" /> {comp ? "Players" : "Team"}
      </h3>
      <LinearProgress variant="determinate" value={percent} sx={{ height: 6, mb: 0.5 }} />
      <span className="muted small">
        {comp ? "Your best check: " : ""}
        {room.team_passed}/{room.team_total || 0} tests pass
      </span>
      <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
        {comp ? null : editing ? (
          <Chip
            size="small"
            variant="outlined"
            label={`${editor} is typing`}
            sx={{
              borderColor: editorColor,
              color: editorColor,
            }}
          />
        ) : (
          <Chip size="small" variant="outlined" label="Shared file idle" />
        )}
      </Stack>
      <ul className="hint-list" style={{ marginTop: 12 }}>
        {room.players.map((player) => (
          <li key={player.user_id}>
            <p className="hint-head">
              <span className="player-swatch" style={{ background: player.color }} />
              <Link to={`/u/${player.username}`} style={{ color: player.color || undefined }}>
                {player.username}
              </Link>
              {player.user_id === viewerId ? <span className="tag">you</span> : null}
              {player.user_id === room.host_id ? <span className="tag">host</span> : null}
            </p>
            <p className="muted small">
              {comp
                ? player.solved
                  ? `fixed it · ${secondsLabel(player.time_ms)}`
                  : `${player.passed || 0}/${player.total || 0} tests pass`
                : player.submitted
                  ? `checked the fix · ${secondsLabel(player.time_ms)}`
                  : room.code_by === player.username
                    ? "editing the shared file"
                    : "ready to help"}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TensionFeed({ feed = [] }) {
  if (!feed.length) {
    return <p className="muted small">Nothing has happened yet.</p>;
  }
  return (
    <ul className="feed">
      {feed.map((item) => (
        <li key={item.id} className={`feed-item kind-${item.kind}`}>
          <span className="feed-text">{item.text}</span>
          <span className="feed-time">{timeAgo(item.at)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Room chat. One shared list, read on each poll. */
function ChatPanel({ room, viewerId, onSend }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);
  const messages = room.chat || [];

  // Scroll to the newest line.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  async function send() {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    try {
      await onSend(message);
      setText("");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="card">
      <h3 className="section-title">
        <ChatBubbleOutlineIcon fontSize="small" /> Room chat
      </h3>
      {messages.length ? (
        <ul className="chat" ref={listRef}>
          {messages.map((item) => (
            <li
              key={item.id}
              className={item.user_id === viewerId ? "chat-item mine" : "chat-item"}
            >
              <p className="chat-head">
                <span className="player-swatch" style={{ background: item.color }} />
                <strong style={{ color: item.color || undefined }}>{item.username}</strong>
                <span className="chat-time">{timeAgo(item.at)}</span>
              </p>
              <p className="chat-text">{item.text}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">No messages yet. Say hello.</p>
      )}
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 1.5 }}>
        <TextField
          size="small"
          fullWidth
          value={text}
          placeholder="Message the room"
          aria-label="Chat message"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
          slotProps={{ htmlInput: { maxLength: 400, spellCheck: true } }}
          sx={{ "& .MuiOutlinedInput-input": { py: 1, fontSize: 13 } }}
        />
        <IconButton onClick={send} disabled={sending || !text.trim()} aria-label="Send message">
          <SendIcon fontSize="small" />
        </IconButton>
      </Box>
    </div>
  );
}

function TestTable({ result }) {
  if (!result) return null;
  return (
    <div className="test-result">
      <div className="test-summary">
        <span className={result.ok ? "up" : "down"}>
          {result.passed}/{result.total} passing
        </span>
        {result.error ? (
          <Alert severity="error" variant="outlined">
            {result.error}
          </Alert>
        ) : null}
      </div>
      <Table>
        <TableHead>
          <TableRow>
            <TableCell>Call</TableCell>
            <TableCell>Expected</TableCell>
            <TableCell>Got</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {result.results.map((row) => (
            <TableRow key={row.index}>
              <TableCell sx={{ fontFamily: "ui-monospace, monospace" }}>{row.label}</TableCell>
              <TableCell sx={{ fontFamily: "ui-monospace, monospace" }}>{row.expected}</TableCell>
              <TableCell
                sx={{ fontFamily: "ui-monospace, monospace", color: row.passed ? "#3ddc97" : "#ff6b81" }}
              >
                {row.error ? row.error : row.actual}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export default function Arena() {
  const params = useParams();
  // The address bar shows /room, so keep the code in the tab.
  const [storedCode] = useState(() => {
    try {
      return sessionStorage.getItem("cdb_room_code") || "";
    } catch {
      return "";
    }
  });
  const code = (params.code || storedCode || "").toUpperCase();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [room, setRoom] = useState(null);
  const [fatal, setFatal] = useState("");
  const [linkNote, setLinkNote] = useState("");
  const [offset, setOffset] = useState(0);
  const [tick, setTick] = useState(() => Date.now());
  const [draft, setDraft] = useState("");
  const [result, setResult] = useState(null);
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hideCode, setHideCode] = useState(() => {
    try {
      return localStorage.getItem("cdb_hide_code") === "1";
    } catch {
      return false;
    }
  });
  const editorRef = useRef(null);
  const mirrorRef = useRef(null);
  const pendingCaret = useRef(null);
  const lastRev = useRef(-1);
  const lastEditAt = useRef(0);
  const pushTimer = useRef(null);
  const lastPingAt = useRef(0);

  const absorb = useCallback((state) => {
    setRoom(state);
    setOffset(state.server_time - Date.now());
    try {
      localStorage.setItem("cdb_last_room", state.room_code);
      sessionStorage.setItem("cdb_room_code", state.room_code);
    } catch {
      /* private mode: nothing is saved */
    }
  }, []);

  // Invite links still show the code.
  useEffect(() => {
    if (!room?.room_code) return;
    const wanted = hideCode ? "/room" : `/room/${room.room_code}`;
    if (window.location.pathname !== wanted) {
      window.history.replaceState(window.history.state, "", wanted);
    }
  }, [hideCode, room?.room_code]);

  // Poll every 1.5 s. The first call joins, the rest only read.
  // A hidden tab holds still. Three misses in a row slow the poll to 5 s.
  useEffect(() => {
    if (!code) return undefined;
    let alive = true;
    let timer = null;
    let delay = POLL_MS;
    let misses = 0;

    function plan() {
      if (!alive) return;
      clearTimeout(timer);
      timer = setTimeout(() => poll(false), delay);
    }

    async function poll(first) {
      if (!alive) return;
      if (!first && document.hidden) {
        delay = POLL_MS;
        plan();
        return;
      }
      try {
        const state = first ? await api.joinRoom(code) : await api.room(code);
        if (!alive) return;
        absorb(state);
        setFatal("");
        misses = 0;
        setLinkNote("");
      } catch (error) {
        if (!alive) return;
        if (error.status === 401) {
          navigate("/login");
          return;
        }
        if (first) {
          setFatal(error.message);
        } else {
          misses += 1;
          if (misses >= 3) setLinkNote("Connection lost. Trying again…");
        }
      }
      delay = misses >= 3 ? 5000 : POLL_MS;
      plan();
    }

    // Coming back to the tab asks for news at once.
    function wake() {
      if (document.hidden || !alive) return;
      clearTimeout(timer);
      delay = POLL_MS;
      misses = 0;
      poll(false);
    }

    poll(true);
    document.addEventListener("visibilitychange", wake);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [code, navigate, absorb]);

  useEffect(() => {
    const ticker = setInterval(() => setTick(Date.now()), 250);
    return () => clearInterval(ticker);
  }, []);

  const round = room?.current_round_data;
  const roundKey = `${code}:${round?.round ?? 0}:${round?.challenge_id ?? 0}`;

  // A new bug brings a new file. Take the server copy.
  useEffect(() => {
    if (!room) return;
    lastRev.current = room.code_rev ?? -1;
    lastEditAt.current = 0;
    setDraft(room.shared_code || "");
    setResult(null);
  }, [roundKey]);

  // A teammate saved. Pull it in unless you are typing.
  useEffect(() => {
    if (!room) return;
    if (room.code_rev === lastRev.current) return;
    const mine = room.code_by && user && room.code_by === user.username;
    if (mine || Date.now() - lastEditAt.current > IDLE_MS) {
      lastRev.current = room.code_rev;
      const next = room.shared_code || "";
      // Keep the caret in place when their text arrives.
      const editor = editorRef.current;
      if (editor && document.activeElement === editor && next !== draft) {
        pendingCaret.current = {
          start: Math.min(editor.selectionStart, next.length),
          end: Math.min(editor.selectionEnd, next.length),
        };
      }
      setDraft(next);
      setResult(null);
    }
  }, [room, user, draft]);

  useEffect(() => () => clearTimeout(pushTimer.current), []);

  useEffect(() => {
    if (pendingCaret.current == null || !editorRef.current) return;
    const caret = pendingCaret.current;
    pendingCaret.current = null;
    editorRef.current.setSelectionRange(caret.start, caret.end);
  }, [draft]);

  const me = room?.players?.find((player) => player.user_id === user?.id);
  const checked = Boolean(me?.submitted);
  const solved = Boolean(room?.round_solved);
  const locked = solved;
  const isHost = room?.host_id === user?.id;
  const leftMs = round?.ends_at ? Math.max(0, round.ends_at - (tick + offset)) : 0;

  const apply = useCallback(
    (state) => {
      absorb(state);
      setActionError("");
    },
    [absorb]
  );

  async function pushCode(value, cursor) {
    try {
      const state = await api.setCode(code, value, cursor);
      lastRev.current = state.code_rev ?? lastRev.current;
      absorb(state);
    } catch {
      /* the next poll syncs again */
    }
  }

  // A heartbeat every 0.7 s shows who is typing.
  function pingTyping(cursor) {
    if (room?.status !== "playing" || solved) return;
    const now = Date.now();
    if (now - lastPingAt.current < 700) return;
    lastPingAt.current = now;
    api.typing(code, cursor).catch(() => {});
  }

  function handleCodeChange(event) {
    const value = event.target.value;
    setDraft(value);
    lastEditAt.current = Date.now();
    pingTyping(event.target.selectionStart);
    clearTimeout(pushTimer.current);
    pushTimer.current = setTimeout(
      () => pushCode(value, event.target.selectionStart),
      PUSH_MS
    );
  }

  function flushCode() {
    clearTimeout(pushTimer.current);
    if (room?.status === "playing" && !locked) {
      pushCode(draft, editorRef.current?.selectionStart);
    }
  }

  // Put the colour layer on the same spot as the textarea.
  // Read the padding, so a style change does not move the text.
  function alignMirror() {
    const editor = editorRef.current;
    const mirror = mirrorRef.current;
    if (!editor || !mirror) return;
    const style = getComputedStyle(editor);
    const editorBox = editor.getBoundingClientRect();
    const mirrorBox = mirror.getBoundingClientRect();
    const padLeft = parseFloat(style.paddingLeft) || 0;
    const padRight = parseFloat(style.paddingRight) || 0;
    const padTop = parseFloat(style.paddingTop) || 0;
    const borderLeft = parseFloat(style.borderLeftWidth) || 0;
    const borderTop = parseFloat(style.borderTopWidth) || 0;
    const left = editorBox.left - mirrorBox.left + borderLeft + padLeft;
    const top = editorBox.top - mirrorBox.top + borderTop + padTop;
    // clientWidth leaves out the scrollbar, so the wrap matches.
    const content = editor.clientWidth - padLeft - padRight;
    mirror.style.paddingLeft = `${left}px`;
    mirror.style.paddingTop = `${top}px`;
    mirror.style.paddingRight = `${Math.max(0, mirrorBox.width - left - content)}px`;
  }

  // The colour layer sits behind the textarea and scrolls with it.
  function syncMirror(event) {
    const mirror = mirrorRef.current;
    if (!mirror) return;
    alignMirror();
    mirror.scrollTop = event.currentTarget.scrollTop;
    mirror.scrollLeft = event.currentTarget.scrollLeft;
  }

  useLayoutEffect(() => {
    alignMirror();
    window.addEventListener("resize", alignMirror);
    return () => window.removeEventListener("resize", alignMirror);
  }, [draft, room?.status]);

  function toggleCode() {
    setHideCode((value) => {
      const next = !value;
      try {
        localStorage.setItem("cdb_hide_code", next ? "1" : "0");
      } catch {
        /* private mode: the choice is not saved */
      }
      return next;
    });
  }

  // Tab indents. Shift+Tab outdents.
  function handleEditorKeyDown(event) {
    if (event.key !== "Tab" || locked) return;
    event.preventDefault();
    const { selectionStart, selectionEnd, value } = event.currentTarget;
    const next = indentSelection(value, selectionStart, selectionEnd, event.shiftKey);
    if (next.value === value) return;
    handleCodeChange({ target: { value: next.value } });
    pendingCaret.current = { start: next.start, end: next.end };
  }

  async function runTests({ report = true } = {}) {
    if (!round) return null;
    const outcome = runBugTests(draft, round.fn_name, round.test_cases);
    setResult(outcome);
    if (report && room?.status === "playing" && !locked) {
      try {
        apply(await api.progress(code, outcome.passed, outcome.total));
      } catch {
        /* progress is cosmetic, so ignore a failure */
      }
    }
    return outcome;
  }

  async function handleSubmit() {
    setBusy(true);
    try {
      const outcome = runBugTests(draft, round.fn_name, round.test_cases);
      setResult(outcome);
      apply(await api.submit(code, outcome.passed, outcome.total));
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function handlePickStake(value) {
    setBusy(true);
    try {
      apply(await api.pickStake(code, value));
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleForceEnd() {
    const endQuestion = comp
      ? "End this bug now for every player?"
      : "End this bug now for the whole team?";
    if (!window.confirm(endQuestion)) return;
    setBusy(true);
    try {
      apply(await api.forceEnd(code));
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleStart() {
    setBusy(true);
    try {
      apply(await api.startRoom(code));
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleReady(force = false) {
    setBusy(true);
    try {
      apply(await api.ready(code, force));
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRematch(force = false) {
    setBusy(true);
    try {
      apply(await api.rematch(code, force));
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleChat(message) {
    try {
      apply(await api.chat(code, message));
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function copyInvite() {
    const link = `${window.location.origin}/room/${code}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setActionError(`Copy failed — share the code ${code} instead.`);
    }
  }

  if (!code) {
    return (
      <main className="page">
        <div className="card center-card">
          <h1>Room code needed</h1>
          <p className="muted">Open the invite link again, or pick a room in the lobby.</p>
          <Button component={Link} to="/" variant="contained">
            Back to lobby
          </Button>
        </div>
      </main>
    );
  }

  if (fatal) {
    return (
      <main className="page">
        <div className="card center-card">
          <h1>Room unavailable</h1>
          <p className="muted">{fatal}</p>
          <Button component={Link} to="/" variant="contained">
            Back to lobby
          </Button>
        </div>
      </main>
    );
  }

  if (!room) {
    return (
      <main className="page">
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, color: "text.secondary" }}>
          <CircularProgress size={18} />
          <span>Joining room {code}…</span>
        </Box>
      </main>
    );
  }

  const comp = room.mode === "comp";
  const summary = room.last_round_summary;
  const readyCount = room.ready_for_next?.length ?? 0;
  const rematchCount = room.status === "finished" ? readyCount : 0;
  const playerCount = room.players.length;
  const team = room.team;
  const nowServer = tick + offset;
  const typist =
    (room.typists || []).find(
      (item) => item.username !== user?.username && nowServer - item.at < 4500
    ) || null;
  const recentEdits = (room.edits || [])
    .filter((edit) => nowServer - edit.at < 20000)
    .slice(0, 3);
  const lastEdit = recentEdits[0] || null;
  const segments = textSegments(
    draft,
    room.code_runs,
    room.players,
    me?.color || "#e9eefb"
  );

  return (
    <main className="page arena">
      <header className="arena-head">
        <div>
          <span className="muted small">{comp ? "Comp room" : "Co-op room"}</span>
          <Stack direction="row" spacing={0.5} alignItems="center">
            <h1 className="room-code">{hideCode ? "••••••" : room.room_code}</h1>
            <Tooltip title={hideCode ? "Show room code" : "Hide room code"}>
              <IconButton
                size="small"
                onClick={toggleCode}
                aria-pressed={hideCode}
                aria-label={hideCode ? "Show room code" : "Hide room code"}
              >
                {hideCode ? (
                  <VisibilityOffIcon fontSize="small" />
                ) : (
                  <VisibilityIcon fontSize="small" />
                )}
              </IconButton>
            </Tooltip>
          </Stack>
        </div>
        <div className="arena-head-right">
          <Chip
            size="small"
            variant="outlined"
            color={comp ? "warning" : "success"}
            label={comp ? "Comp" : "Co-op"}
            sx={{ textTransform: "uppercase", fontSize: 11, letterSpacing: "0.05em" }}
          />
          <Chip
            size="small"
            variant="outlined"
            sx={{ textTransform: "uppercase", fontSize: 11, letterSpacing: "0.05em" }}
            label={
              room.status === "waiting"
                ? "Waiting"
                : room.status === "finished"
                  ? "Finished"
                  : `Bug ${room.current_round}/${room.rounds}`
            }
          />
          {room.status === "playing" ? (
            <Chip
              label={clock(leftMs)}
              color={leftMs <= 10000 ? "error" : "default"}
              variant="outlined"
              sx={{
                height: 34,
                fontFamily: "ui-monospace, monospace",
                fontSize: 18,
                fontWeight: 700,
                "& .MuiChip-label": { px: 1.5 },
              }}
            />
          ) : null}
          <Button
            variant="outlined"
            size="small"
            startIcon={<ContentCopyIcon />}
            onClick={copyInvite}
          >
            {copied ? "Link copied" : "Copy invite link"}
          </Button>
        </div>
      </header>

      {actionError ? <Alert severity="error">{actionError}</Alert> : null}
      {linkNote ? <Alert severity="warning">{linkNote}</Alert> : null}

      {room.status === "waiting" ? (
        <section className="waiting-grid">
          <div className="card">
            <h2>{comp ? "Waiting for players" : "Waiting for the team"}</h2>
            <p className="muted">
              {comp
                ? "Share the code. Each player races on their own copy of the bug."
                : "Share the code — the first bug starts when the host says go."}
            </p>
            <div className="room-code-big">{hideCode ? "••••••" : room.room_code}</div>
            <p className="muted small">
              {room.rounds} bug{room.rounds === 1 ? "" : "s"} · {room.round_seconds}s each ·{" "}
              {playerCount} player{playerCount === 1 ? "" : "s"} in the room
            </p>
            {isHost ? (
              <Button
                variant="contained"
                startIcon={<PlayArrowIcon />}
                onClick={handleStart}
                disabled={busy}
              >
                {busy ? "Starting…" : comp ? "Start comp match" : "Start co-op run"}
              </Button>
            ) : (
              <p className="muted small">Waiting for the host to start the run…</p>
            )}
          </div>

          <div className="card">
            <h2>{comp ? "Players" : "Team"}</h2>
            {comp ? (
              <div style={{ marginBottom: 12 }}>
                <p className="muted small" style={{ marginTop: 0 }}>
                  One clock, one private copy for each player. The winner takes the stake
                  from every loser. The stake with the most picks wins. A split vote goes to
                  the host.
                </p>
                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={room.stake_votes?.[String(user.id)] ?? null}
                  onChange={(_, value) => value && handlePickStake(value)}
                  disabled={busy}
                  aria-label="Your stake pick"
                >
                  {[5, 10, 25].map((value) => (
                    <ToggleButton key={value} value={value} aria-label={`Pick ${value}`}>
                      {value}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
                <p className="muted small">
                  Stake in play: <strong>{room.stake ?? 10}</strong> rating
                </p>
              </div>
            ) : (
              <p className="muted small">
                One shared editor, one clock. Each bug the team fixes adds 1 rating.
                Each miss takes 1 away.
              </p>
            )}
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Player</TableCell>
                  {comp ? <TableCell align="right">Stake</TableCell> : null}
                  <TableCell>Rating</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {room.players.map((player) => (
                  <TableRow key={player.user_id} hover selected={player.user_id === user.id}>
                    <TableCell>
                      <span className="player-swatch" style={{ background: player.color }} />
                      <Link to={`/u/${player.username}`}>{player.username}</Link>
                      {player.user_id === room.host_id ? <span className="tag">host</span> : null}
                    </TableCell>
                    <TableCell>
                      <EloBadge
                        elo={player.elo}
                        tier={player.tier}
                        provisional={player.provisional}
                        streak={player.streak}
                        compact
                      />
                    </TableCell>
                    {comp ? (
                      <TableCell align="right">
                        {room.stake_votes?.[String(player.user_id)] ?? "—"}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="muted small">
              {comp
                ? "The player with the most fixed bugs wins. A tie moves no rating."
                : "Rating: +1 for each bug the team fixes, −1 for each bug it misses. Everyone moves together."}
            </p>
          </div>

          <ChatPanel room={room} viewerId={user.id} onSend={handleChat} />
        </section>
      ) : null}

      {room.status === "playing" && round ? (
        <div className="arena-grid">
          <section className="card panel-prompt">
            <div className="panel-head">
              <h2>{round.title}</h2>
              <DifficultyChip level={round.difficulty} />
            </div>
            <p className="prompt">{round.prompt}</p>
            <h3 className="subsection">Test cases</h3>
            <ul className="case-list">
              {round.test_cases.map((testCase, index) => (
                <li key={index} className="mono">
                  {round.fn_name}({testCase.args.map((arg) => JSON.stringify(arg)).join(", ")}) →{" "}
                  {JSON.stringify(testCase.expected)}
                </li>
              ))}
            </ul>
            <p className="muted small">
              Tests run in your browser only. Nothing you type is executed on the server.
            </p>
          </section>

          <section className="card panel-editor">
            <div className="panel-head">
              <h2>{comp ? "Your fix" : "Shared fix"}</h2>
              <div className="editor-actions">
                {isHost ? (
                  <Button
                    variant="text"
                    size="small"
                    color="warning"
                    onClick={handleForceEnd}
                    disabled={busy}
                  >
                    Force end
                  </Button>
                ) : null}
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<PlayArrowIcon />}
                  onClick={() => runTests()}
                  disabled={busy || locked}
                >
                  Run tests
                </Button>
                <Button
                  variant="contained"
                  size="small"
                  startIcon={<SendIcon />}
                  onClick={handleSubmit}
                  disabled={busy || locked}
                >
                  {solved ? "Fixed" : busy ? "Checking…" : checked ? "Check again" : "Submit fix"}
                </Button>
              </div>
            </div>

            {typist ? (
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
                <Box
                  sx={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    bgcolor: typist.color || "primary.main",
                    "@keyframes coopPulse": {
                      "0%, 100%": { opacity: 0.25 },
                      "50%": { opacity: 1 },
                    },
                    animation: "coopPulse 1.2s ease-in-out infinite",
                  }}
                />
                <span className="small" style={{ color: typist.color || undefined }}>
                  <strong>{typist.username}</strong> is typing
                  {typeof typist.cursor === "number"
                    ? ` · ${cursorLabel(room.shared_code || draft, typist.cursor)}`
                    : ""}
                </span>
              </Box>
            ) : null}

            {recentEdits.length ? (
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, mb: 1 }}>
                {recentEdits.map((edit) => (
                  <Box
                    key={edit.id}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 0.75,
                      px: 1,
                      py: 0.25,
                      borderRadius: 1,
                      border: 1,
                      borderColor: edit.color || "divider",
                      bgcolor: "action.hover",
                    }}
                  >
                    <Box
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: "2px",
                        bgcolor: edit.color || "text.disabled",
                      }}
                    />
                    <span className="small" style={{ color: edit.color || undefined }}>
                      <strong>{edit.username}</strong>{" "}
                      {edit.added ? `+${edit.added}` : ""}
                      {edit.removed ? ` −${edit.removed}` : ""}
                    </span>
                    <span className="muted small">
                      {typeof edit.line === "number"
                        ? `line ${edit.line}, col ${edit.col}`
                        : cursorLabel(draft, edit.start)}
                    </span>
                  </Box>
                ))}
              </Box>
            ) : (
              <p className="muted small" style={{ marginTop: 0 }}>
                {room.code_by
                  ? `Last edit by ${room.code_by} · ${timeAgo(room.code_at)}`
                  : comp
                    ? "Only you edit this copy."
                    : "Every edit appears for the whole team."}
              </p>
            )}

            <Box
              sx={{
                borderLeft: 3,
                borderColor: lastEdit?.color || "transparent",
                pl: lastEdit ? 1 : 0,
                transition: "border-color 0.3s ease",
              }}
            >
              <Box sx={{ position: "relative" }}>
                <Box
                  ref={mirrorRef}
                  component="pre"
                  aria-hidden="true"
                  sx={{
                    position: "absolute",
                    inset: 0,
                    zIndex: 0,
                    m: 0,
                    px: "15px",
                    py: "17.5px",
                    overflow: "hidden",
                    pointerEvents: "none",
                    whiteSpace: "pre-wrap",
                    overflowWrap: "break-word",
                    fontFamily: "ui-monospace, monospace",
                    fontSize: 13,
                    lineHeight: 1.55,
                    color: "text.primary",
                  }}
                >
                  {segments.map((segment, index) => (
                    <span
                      key={index}
                      style={segment.color ? { color: segment.color } : undefined}
                    >
                      {segment.text}
                    </span>
                  ))}
                  {"\n"}
                </Box>
                <TextField
                  multiline
                  fullWidth
                  minRows={16}
                  inputRef={editorRef}
                  value={draft}
                  onChange={handleCodeChange}
                  onSelect={(event) => pingTyping(event.currentTarget.selectionStart)}
                  onBlur={flushCode}
                  onKeyDown={handleEditorKeyDown}
                  sx={{ position: "relative", zIndex: 1, bgcolor: "transparent" }}
                  slotProps={{
                    input: {
                      sx: {
                        fontFamily: "ui-monospace, monospace",
                        fontSize: 13,
                        lineHeight: 1.55,
                        color: "transparent",
                        WebkitTextFillColor: "transparent",
                        caretColor: me?.color || "#e9eefb",
                        bgcolor: "transparent",
                        // The global form style adds a border and padding. Clear them,
                        // or the caret misses the coloured text.
                        "& textarea": {
                          color: "transparent",
                          WebkitTextFillColor: "transparent",
                          caretColor: me?.color || "#e9eefb",
                          border: 0,
                          borderRadius: 0,
                          background: "transparent",
                          boxShadow: "none",
                          padding: "16.5px 14px",
                          resize: "none",
                        },
                        "& textarea:focus": { outline: "none" },
                      },
                    },
                    htmlInput: {
                      spellCheck: false,
                      readOnly: locked,
                      "aria-label": comp ? "Your JavaScript editor" : "Shared JavaScript editor",
                      onScroll: syncMirror,
                    },
                  }}
                />
              </Box>
            </Box>

            {solved ? (
              <p className="submitted-note">
                <TaskAltIcon fontSize="small" />{" "}
                {comp
                  ? "You fixed this bug. Wait for the clock or the host to end it."
                  : "The team fixed this bug. Waiting for the others to move on."}
              </p>
            ) : checked ? (
              <p className="submitted-note">
                <TaskAltIcon fontSize="small" /> You checked the fix at {secondsLabel(me?.time_ms)}.
                {comp ? " Check again until it passes." : " Keep working together and check again until it passes."}
              </p>
            ) : (
              <p className="muted small">
                {comp
                  ? "Changes save as you type. Submit when your fix passes every test."
                  : "Changes save as you type. Submit when the shared fix passes every test."}
              </p>
            )}

            <TestTable result={result} />
          </section>

          <aside className="panel-side">
            <TeamPanel room={room} viewerId={user.id} />
            <ChatPanel room={room} viewerId={user.id} onSend={handleChat} />
            <div className="card">
              <h3 className="section-title">
                <BoltIcon fontSize="small" /> {comp ? "Comp feed" : "Team feed"}
              </h3>
              <TensionFeed feed={room.feed} />
            </div>
          </aside>
        </div>
      ) : null}

      {room.status === "between_rounds" ? (
        <div className="arena-grid">
          <section className="card">
            <h2>Bug {summary?.round} complete</h2>
            <p className="muted">
              {comp
                ? summary?.results?.some((row) => row.solved)
                  ? `${summary.results
                      .filter((row) => row.solved)
                      .map((row) => row.username)
                      .join(", ")} fixed this bug.`
                  : "No one fixed this bug."
                : summary?.solved
                  ? `The team fixed it in ${secondsLabel(summary?.time_ms)}.`
                  : summary?.reason === "all_submitted"
                    ? "Everyone checked the fix, so the bug closed."
                    : summary?.reason === "forced"
                      ? "The host ended this bug early."
                      : "The clock ran out."}{" "}
              {comp
                ? "Whoever fixes the most bugs wins the rating."
                : summary?.solved
                  ? "Every round you fix together counts."
                  : `Best run: ${summary?.passed || 0}/${summary?.total || 0} tests passing.`}
            </p>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Player</TableCell>
                  <TableCell align="right">Checked</TableCell>
                  {comp ? <TableCell align="right">Tests</TableCell> : null}
                  <TableCell align="right">Time</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {summary?.results?.map((row) => (
                  <TableRow key={row.user_id} hover selected={row.user_id === user.id}>
                    <TableCell>{row.username}</TableCell>
                    <TableCell align="right">{row.submitted ? "yes" : "no"}</TableCell>
                    {comp ? (
                      <TableCell align="right">
                        {row.passed ?? 0}/{row.total ?? 0}
                      </TableCell>
                    ) : null}
                    <TableCell align="right">
                      {row.submitted ? secondsLabel(row.time_ms) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>

          <section className="card ready-card">
            <h2>Ready for bug {room.current_round + 1}?</h2>
            <p className="muted">
              Ready {readyCount}/{playerCount}
            </p>
            <div className="ready-dots">
              {room.players.map((player) => (
                <span
                  key={player.user_id}
                  className={`ready-dot ${player.ready ? "on" : ""}`}
                  title={`${player.username}${player.ready ? " is ready" : " is not ready"}`}
                >
                  {player.username}
                </span>
              ))}
            </div>
            <div className="ready-actions">
              <Button
                variant="contained"
                onClick={() => handleReady(false)}
                disabled={busy || me?.ready}
              >
                {me?.ready ? "You are ready" : "Go to next bug"}
              </Button>
              {isHost ? (
                <Button variant="outlined" onClick={() => handleReady(true)} disabled={busy}>
                  Force continue
                </Button>
              ) : null}
            </div>
            <p className="muted small">
              The next bug starts the moment everyone is ready, or when the host forces it.
            </p>
          </section>

          <aside className="panel-side">
            <TeamPanel room={room} viewerId={user.id} />
            <ChatPanel room={room} viewerId={user.id} onSend={handleChat} />
            <div className="card">
              <h3 className="section-title">
                <BoltIcon fontSize="small" /> {comp ? "Comp feed" : "Team feed"}
              </h3>
              <TensionFeed feed={room.feed} />
            </div>
          </aside>
        </div>
      ) : null}

      {room.status === "finished" ? (
        <section className="podium-grid">
          <div className="card podium">
            <h2>{comp ? "Result" : "Team result"}</h2>
            <p className="muted small">
              Run #{room.match_id} · {team?.solved ?? 0}/{team?.rounds ?? room.rounds}{" "}
              {comp ? "bugs fixed by the winner" : "bugs fixed together"}
            </p>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
              <EmojiEventsIcon sx={{ color: "#ffc857" }} />
              <strong>
                {comp
                  ? room.comp?.winner
                    ? `${room.comp.winner} wins ${room.comp.stake} rating from each other player.`
                    : "Draw — no rating moved."
                  : (team?.solved ?? 0) >= (team?.rounds ?? room.rounds)
                    ? "Clean sweep — every bug fixed."
                    : "Good run. Try to fix the rest next time."}
              </strong>
            </Box>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Player</TableCell>
                  <TableCell align="right">Bugs fixed</TableCell>
                  <TableCell>Rating</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(room.podium || []).map((row) => (
                  <TableRow key={row.user_id} hover selected={row.user_id === user.id}>
                    <TableCell>
                      {comp ? <span className="muted small">#{row.rank} </span> : null}
                      <Link to={`/u/${row.username}`}>{row.username}</Link>
                      {row.streak >= 3 ? <span className="streak"> 🔥 {row.streak}</span> : null}
                      <Stack direction="row" spacing={0.5} sx={{ mt: 0.5 }}>
                        <TierBadge tier={row.tier} />
                      </Stack>
                    </TableCell>
                    <TableCell align="right">{row.bugs_fixed ?? 0}</TableCell>
                    <TableCell>
                      <span className="muted">{row.elo_before} → </span>
                      <strong>{row.elo_after}</strong>{" "}
                      <span className={row.elo_delta >= 0 ? "up" : "down"}>
                        ({signed(row.elo_delta)})
                      </span>
                      {row.provisional ? (
                        <Tooltip title="Provisional rating: fewer than 10 games played">
                          <span
                            className="elo-prov"
                            tabIndex={0}
                            aria-label="Provisional rating: fewer than 10 games played"
                          >
                            ?
                          </span>
                        </Tooltip>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="rematch-queue">
              <p className="muted small">
                Rematch queue {rematchCount}/{playerCount}
              </p>
              <div className="ready-dots">
                {room.players.map((player) => (
                  <span
                    key={player.user_id}
                    className={`ready-dot ${player.ready ? "on" : ""}`}
                    title={
                      player.ready
                        ? `${player.username} queued a rematch`
                        : `${player.username} has not queued`
                    }
                  >
                    {player.username}
                  </span>
                ))}
              </div>
            </div>
            <div className="podium-actions">
              <Button
                variant="contained"
                onClick={() => handleRematch(false)}
                disabled={busy || me?.ready}
              >
                {me?.ready ? "Queued — waiting for others" : busy ? "Queuing…" : "Run it again"}
              </Button>
              {isHost ? (
                <Button variant="outlined" onClick={() => handleRematch(true)} disabled={busy}>
                  Force rerun
                </Button>
              ) : null}
              <Button component={Link} to="/">
                Back to lobby
              </Button>
            </div>
            <p className="muted small">
              Everyone has to queue before the next run starts. The host can force one at any time.
            </p>
          </div>

          <div className="card">
            <h3 className="section-title">
              <TaskAltIcon fontSize="small" /> Bugs in this run
            </h3>
            <p className="muted small">Hints for every bug this run drew.</p>
            <ul className="hint-list">
              {(room.review || []).map((item) => (
                <li key={item.round}>
                  <p className="hint-head">
                    <span className="muted small">Bug {item.round}</span> <strong>{item.title}</strong>{" "}
                    <DifficultyChip level={item.difficulty} />
                  </p>
                  <p className={item.hint ? "hint-text" : "muted small"}>
                    {item.hint || "No hint was submitted for this bug."}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          <div className="card">
            <h3 className="section-title">
              <BoltIcon fontSize="small" /> {comp ? "Comp feed" : "Team feed"}
            </h3>
            <TensionFeed feed={room.feed} />
          </div>

          <ChatPanel room={room} viewerId={user.id} onSend={handleChat} />
        </section>
      ) : null}

      <Snackbar
        open={copied}
        autoHideDuration={1800}
        onClose={() => setCopied(false)}
        message="Invite link copied"
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </main>
  );
}
