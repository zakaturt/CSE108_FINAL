import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link as RouterLink, useNavigate, useParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import BoltIcon from "@mui/icons-material/Bolt";
import ChatBubbleOutlineIcon from "@mui/icons-material/ChatBubbleOutlineRounded";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import MoreVertIcon from "@mui/icons-material/MoreVert";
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
import { runPyBugTests } from "../utils/runPyTests.js";
import { applySuggestion, suggestFor } from "../utils/suggest.js";
import { useTitle } from "../utils/useTitle.js";
import TierBadge from "../components/TierBadge.jsx";
import {
  CenterPanel,
  COLORS,
  Loading,
  MONO_FONT,
  Page,
  Panel,
  SectionTitle,
  Swatch,
  Tag,
} from "../ui.jsx";

const POLL_MS = 1500;
// Wait this long before sending edits.
const PUSH_MS = 700;
// Do not pull teammate edits while typing.
const IDLE_MS = 1300;

const DIFFICULTY_COLOR = { easy: "success", medium: "warning", hard: "error" };
const FEED_COLOR = {
  badge: "warning.main",
  submit: "success.main",
  round_end: "primary.main",
  match_end: "primary.main",
  rematch: "secondary.main",
};

/** "line 4, col 12" for a text position. */
function cursorLabel(text, index) {
  if (typeof index !== "number") return "";
  const head = String(text || "").slice(0, Math.max(0, index));
  const lines = head.split("\n");
  return `line ${lines.length}, col ${lines[lines.length - 1].length + 1}`;
}

/** Coloured text span for each author. */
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

/** Player pill, lit when ready. */
function ReadyDots({ players, titleFor }) {
  return (
    <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap" }}>
      {players.map((player) => (
        <Box
          component="span"
          key={player.user_id}
          title={titleFor(player)}
          sx={{
            px: 1.25,
            py: 0.75,
            borderRadius: 999,
            border: "1px solid",
            fontSize: 12,
            borderColor: player.ready ? "rgba(61, 220, 151, 0.5)" : "divider",
            bgcolor: player.ready ? "rgba(61, 220, 151, 0.12)" : "transparent",
            color: player.ready ? "success.main" : "text.secondary",
          }}
        >
          {player.username}
        </Box>
      ))}
    </Stack>
  );
}

function TeamPanel({ room, viewerId, canForce, onVote, onKick }) {
  const comp = room.mode === "comp";
  // A kick vote needs 3 players.
  const voteAllowed = room.players.length >= 3;
  // Open player menu.
  const [menu, setMenu] = useState(null);
  const percent = room.team_total
    ? Math.round((100 * room.team_passed) / room.team_total)
    : 0;
  const editor = room.code_by;
  const editing = editor && room.code_at && Date.now() - room.code_at < 6000;
  const editorRow = room.players.find((player) => player.username === editor);
  const editorColor = editorRow?.color || "#4ea1ff";

  return (
    <Panel>
      <SectionTitle icon={<GroupsIcon fontSize="small" />}>
        {comp ? "Players" : "Team"}
      </SectionTitle>
      <LinearProgress variant="determinate" value={percent} sx={{ mb: 0.75 }} />
      <Typography variant="caption" color="text.secondary">
        {comp ? "Your best check: " : ""}
        {room.team_passed}/{room.team_total || 0} tests pass
      </Typography>
      <Stack
        direction="row"
        spacing={0.5}
        useFlexGap
        sx={{ mt: 1.25, alignItems: "center", flexWrap: "wrap" }}
      >
        {comp ? null : editing ? (
          <Chip
            size="small"
            variant="outlined"
            label={`${editor} is typing`}
            sx={{ borderColor: editorColor, color: editorColor }}
          />
        ) : (
          <Chip size="small" variant="outlined" label="Shared file idle" />
        )}
      </Stack>
      <Box
        component="ul"
        sx={{ listStyle: "none", m: 0, mt: 1.5, p: 0, display: "grid", gap: 1.5 }}
      >
        {room.players.map((player) => (
          <Box component="li" key={player.user_id}>
            <Stack
              direction="row"
              spacing={0.75}
              useFlexGap
              sx={{ alignItems: "center", flexWrap: "wrap", mb: 0.25 }}
            >
              <Swatch color={player.color} />
              <Link
                component={RouterLink}
                to={`/u/${player.username}`}
                underline="hover"
                sx={{ color: player.color || "text.primary", fontWeight: 600, fontSize: 14 }}
              >
                {player.username}
              </Link>
              {player.user_id === viewerId ? <Tag>you</Tag> : null}
              {player.user_id === room.host_id ? <Tag tone="warn">host</Tag> : null}
              {player.user_id !== viewerId && player.user_id !== room.host_id ? (
                <Tooltip title={`Remove ${player.username}`}>
                  <IconButton
                    size="small"
                    aria-label={`Remove ${player.username}`}
                    onClick={(event) => setMenu({ anchor: event.currentTarget, player })}
                    sx={{ p: 0.25 }}
                  >
                    <MoreVertIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                </Tooltip>
              ) : null}
            </Stack>
            <Typography variant="caption" color="text.secondary">
              {comp
                ? player.solved
                  ? `fixed it · ${secondsLabel(player.time_ms)}`
                  : `${player.passed || 0}/${player.total || 0} tests pass`
                : player.submitted
                  ? `checked the fix · ${secondsLabel(player.time_ms)}`
                  : room.code_by === player.username
                    ? "editing the shared file"
                    : "ready to help"}
            </Typography>
          </Box>
        ))}
      </Box>

      <KickMenu
        menu={menu}
        voteOpen={room.kick_vote}
        onClose={() => setMenu(null)}
        onVote={onVote}
        onKick={onKick}
        voteAllowed={voteAllowed}
        forceAllowed={canForce}
      />
    </Panel>
  );
}

/** Player menu: start a vote or remove them now. */
function KickMenu({
  menu,
  voteOpen,
  onClose,
  onVote,
  onKick,
  voteAllowed = true,
  forceAllowed = true,
}) {
  return (
    <Menu anchorEl={menu?.anchor || null} open={Boolean(menu)} onClose={onClose}>
      {voteAllowed ? (
        <MenuItem
          disabled={Boolean(voteOpen)}
          onClick={() => {
            onVote(menu.player);
            onClose();
          }}
        >
          Start a vote
        </MenuItem>
      ) : null}
      {forceAllowed ? (
        <MenuItem
          onClick={() => {
            onKick(menu.player);
            onClose();
          }}
        >
          Remove now
        </MenuItem>
      ) : null}
    </Menu>
  );
}

/** Open kick vote. */
function KickVote({ room, viewerId, onAnswer }) {
  const vote = room.kick_vote;
  if (!vote) return null;

  const mine = vote.my_vote;
  const isTarget = vote.target_id === viewerId;

  return (
    <Panel sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.25, my: 1.5 }}>
      <Typography sx={{ fontWeight: 700 }}>Vote: remove {vote.target} from the room?</Typography>
      <Typography variant="caption" color="text.secondary">
        {vote.yes} of {vote.need} yes needed · {vote.no} no
      </Typography>
      {isTarget ? (
        <Typography variant="caption" color="text.secondary">
          The room is voting on you. You cannot vote.
        </Typography>
      ) : mine === true ? (
        <Chip size="small" color="error" variant="outlined" label="You said yes" />
      ) : mine === false ? (
        <Chip size="small" variant="outlined" label="You said no" />
      ) : vote.can_vote ? (
        <Stack direction="row" spacing={1}>
          <Button size="small" variant="contained" color="error" onClick={() => onAnswer(true)}>
            Yes
          </Button>
          <Button size="small" variant="outlined" onClick={() => onAnswer(false)}>
            No
          </Button>
        </Stack>
      ) : null}
    </Panel>
  );
}

function TensionFeed({ feed = [] }) {
  if (!feed.length) {
    return (
      <Typography variant="caption" color="text.secondary">
        Nothing has happened yet.
      </Typography>
    );
  }
  return (
    <Box
      component="ul"
      sx={{
        listStyle: "none",
        m: 0,
        p: 0,
        display: "flex",
        flexDirection: "column",
        gap: 1,
        maxHeight: 340,
        overflowY: "auto",
      }}
    >
      {feed.map((item) => (
        <Box
          component="li"
          key={item.id}
          sx={{
            display: "flex",
            flexDirection: "column",
            gap: 0.25,
            px: 1.1,
            py: 0.85,
            borderLeft: "2px solid",
            borderColor: FEED_COLOR[item.kind] || "divider",
          }}
        >
          <Box component="span" sx={{ color: "#c9d5f0", fontSize: 12.5 }}>
            {item.text}
          </Box>
          <Box component="span" sx={{ color: "text.secondary", fontSize: 11 }}>
            {timeAgo(item.at)}
          </Box>
        </Box>
      ))}
    </Box>
  );
}

/** Room chat. */
function ChatPanel({ room, viewerId, onSend, sx }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);
  const messages = room.chat || [];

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
    <Panel sx={sx}>
      <SectionTitle icon={<ChatBubbleOutlineIcon fontSize="small" />}>
        Room chat
      </SectionTitle>
      {messages.length ? (
        <Box
          component="ul"
          ref={listRef}
          sx={{
            listStyle: "none",
            m: 0,
            p: 0,
            display: "flex",
            flexDirection: "column",
            gap: 1.25,
            maxHeight: 260,
            overflowY: "auto",
          }}
        >
          {messages.map((item) => (
            <Box
              component="li"
              key={item.id}
              sx={{ display: "flex", flexDirection: "column", gap: 0.25 }}
            >
              <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
                <Swatch color={item.color} />
                <Box component="strong" sx={{ color: item.color || "text.primary", fontSize: 12.5 }}>
                  {item.username}
                </Box>
                <Box component="span" sx={{ ml: "auto", color: "text.secondary", fontSize: 11 }}>
                  {timeAgo(item.at)}
                </Box>
              </Stack>
              <Typography
                sx={{
                  fontSize: 13,
                  color: item.user_id === viewerId ? "#ffffff" : "#dbe4f8",
                  overflowWrap: "anywhere",
                }}
              >
                {item.text}
              </Typography>
            </Box>
          ))}
        </Box>
      ) : (
        <Typography variant="caption" color="text.secondary">
          No messages yet. Say hello.
        </Typography>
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
    </Panel>
  );
}

function TestTable({ result }) {
  if (!result) return null;
  return (
    <Box sx={{ mt: 1.75, borderTop: "1px solid", borderColor: "divider", pt: 1.5 }}>
      <Stack
        direction="row"
        spacing={1.5}
        useFlexGap
        sx={{ mb: 1, alignItems: "center", flexWrap: "wrap" }}
      >
        <Box
          component="span"
          sx={{ fontSize: 13, fontWeight: 600, color: result.ok ? "success.main" : "error.main" }}
        >
          {result.passed}/{result.total} passing
        </Box>
        {result.error ? (
          <Alert severity="error" variant="outlined">
            {result.error}
          </Alert>
        ) : null}
      </Stack>
      <TableContainer>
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
                <TableCell sx={{ fontFamily: MONO_FONT }}>{row.label}</TableCell>
                <TableCell sx={{ fontFamily: MONO_FONT }}>{row.expected}</TableCell>
                <TableCell
                  sx={{
                    fontFamily: MONO_FONT,
                    color: row.passed ? "success.main" : "error.main",
                  }}
                >
                  {row.error ? row.error : row.actual}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}

export default function Arena() {
  const params = useParams();
  // Keep the code in session storage when the URL hides it.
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
  // Python takes longer on the first run.
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hideCode, setHideCode] = useState(() => {
    try {
      return localStorage.getItem("cdb_hide_code") === "1";
    } catch {
      return false;
    }
  });
  const [suggest, setSuggest] = useState(null);
  // Waiting room player menu.
  const [kickMenu, setKickMenu] = useState(null);
  // Result table player menu.
  const [podiumMenu, setPodiumMenu] = useState(null);
  const editorRef = useRef(null);
  const mirrorRef = useRef(null);
  // Character and line size in pixels.
  const charRef = useRef(null);
  const metrics = useRef({ char: 7.9, line: 20, top: 17, left: 15, width: 600 });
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
      /* storage is blocked */
    }
  }, []);

  // Hidden rooms start with the code masked.
  useEffect(() => {
    if (!room?.private) return;
    try {
      if (localStorage.getItem("cdb_hide_code") === null) setHideCode(true);
    } catch {
      /* no storage */
    }
  }, [room?.private]);

  // Invite links still show the code.
  useEffect(() => {
    if (!room?.room_code) return;
    const wanted = hideCode ? "/room" : `/room/${room.room_code}`;
    if (window.location.pathname !== wanted) {
      window.history.replaceState(window.history.state, "", wanted);
    }
  }, [hideCode, room?.room_code]);

  // Poll every 1.5s. The first call joins the room, the rest just read.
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
        if (error.status === 403) {
          // Not in this room, or removed: stop asking.
          setFatal(error.message);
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

    // Refresh at once when the tab becomes visible.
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

  // New round: load the server copy.
  useEffect(() => {
    if (!room) return;
    lastRev.current = room.code_rev ?? -1;
    lastEditAt.current = 0;
    setDraft(room.shared_code || "");
    setResult(null);
  }, [roundKey]);

  // Pull teammate edits unless I am typing.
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
  // Hosts and admins can remove players at once.
  const canForce = isHost || Boolean(user?.is_admin);
  const leftMs = round?.ends_at ? Math.max(0, round.ends_at - (tick + offset)) : 0;

  // Show the clock in the tab title.
  useTitle(
    fatal
      ? "Room not open"
      : !room
        ? `Joining ${code}…`
        : room.status === "playing"
          ? `${solved ? "Solved" : clock(leftMs)} · Bug ${room.current_round}/${room.rounds} · ${
              room.room_code
            }`
          : room.status === "finished"
            ? `Result · ${room.room_code}`
            : `Waiting (${room.players.length}) · ${room.room_code}`
  );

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
      /* next poll will sync */
    }
  }

  // Typing heartbeat.
  function pingTyping(cursor) {
    if (room?.status !== "playing" || solved) return;
    const now = Date.now();
    if (now - lastPingAt.current < 700) return;
    lastPingAt.current = now;
    api.typing(code, cursor).catch(() => {});
  }

  function handleCodeChange(event) {
    const value = event.target.value;
    const caret = event.target.selectionStart;
    setDraft(value);
    lastEditAt.current = Date.now();
    pingTyping(caret);
    // Only ask for words on a real keystroke.
    if (typeof caret === "number") refreshSuggest(value, caret);
    clearTimeout(pushTimer.current);
    pushTimer.current = setTimeout(() => pushCode(value, caret), PUSH_MS);
  }

  /** Suggest words for the text at the caret. */
  function refreshSuggest(value, caret) {
    if (locked || room?.status !== "playing") {
      setSuggest(null);
      return;
    }
    const found = suggestFor(value, caret, round?.language, round?.fn_name);
    if (!found) {
      setSuggest(null);
      return;
    }
    const head = value.slice(0, found.start);
    const lines = head.split("\n");
    const { char, line, top, left, width } = metrics.current;
    setSuggest({
      ...found,
      // Nothing picked yet.
      index: -1,
      top: top + lines.length * line + 2,
      left: Math.max(4, Math.min(left + lines[lines.length - 1].length * char, width - 240)),
    });
  }

  /** Swap the typed word for the picked one. */
  function acceptSuggest(index) {
    if (!suggest) return;
    const word = suggest.items[index ?? suggest.index];
    if (!word) {
      setSuggest(null);
      return;
    }
    const next = applySuggestion(draft, suggest.start, suggest.prefix, word);
    setSuggest(null);
    handleCodeChange({ target: { value: next.value, selectionStart: next.caret } });
    pendingCaret.current = { start: next.caret, end: next.caret };
    editorRef.current?.focus();
  }

  function flushCode() {
    clearTimeout(pushTimer.current);
    if (room?.status === "playing" && !locked) {
      pushCode(draft, editorRef.current?.selectionStart);
    }
  }

  // Start a vote, or remove the player now.
  async function kickPlayer(player, force) {
    setBusy(true);
    try {
      apply(
        force
          ? await api.kick(code, player.user_id)
          : await api.kickVote(code, player.user_id)
      );
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function answerKick(value) {
    try {
      apply(await api.answerKickVote(code, value));
    } catch (error) {
      setActionError(error.message);
    }
  }

  // Line up the colour layer with the textarea and its padding,
  // so the text does not move.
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
    // Exclude the scrollbar so wrapping matches.
    const content = editor.clientWidth - padLeft - padRight;
    // Measure the editor font for the popup position.
    const span = charRef.current;
    metrics.current = {
      char: span ? span.getBoundingClientRect().width / 10 : metrics.current.char,
      line: parseFloat(style.lineHeight) || metrics.current.line,
      top: padTop,
      left: padLeft,
      width: editor.clientWidth,
    };
    mirror.style.paddingLeft = `${left}px`;
    mirror.style.paddingTop = `${top}px`;
    mirror.style.paddingRight = `${Math.max(0, mirrorBox.width - left - content)}px`;
  }

  // Keep the colour layer in sync with the textarea scroll.
  function syncMirror(event) {
    const mirror = mirrorRef.current;
    if (!mirror) return;
    setSuggest(null);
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
        /* storage is blocked */
      }
      return next;
    });
  }

  // Tab indents, Shift+Tab outdents (4 spaces in Python).
  // Up and Down move through suggestions; Enter accepts one.
  function handleEditorKeyDown(event) {
    if (suggest) {
      if (event.key === "Escape") {
        event.preventDefault();
        setSuggest(null);
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const count = suggest.items.length;
        const step = event.key === "ArrowDown" ? 1 : -1;
        const next =
          suggest.index < 0
            ? step > 0
              ? 0
              : count - 1
            : (suggest.index + step + count) % count;
        setSuggest({ ...suggest, index: next });
        return;
      }
      if (event.key === "Enter" && suggest.index >= 0) {
        event.preventDefault();
        acceptSuggest(suggest.index);
        return;
      }
      // Close the list so Tab and Enter work as usual.
      setSuggest(null);
    }
    if (event.key !== "Tab" || locked) return;
    // Handler is on the wrapper, so read the textarea.
    const area = editorRef.current;
    if (!area) return;
    event.preventDefault();
    const { selectionStart, selectionEnd, value } = area;
    const unit = round?.language === "py" ? "    " : "\t";
    const next = indentSelection(value, selectionStart, selectionEnd, event.shiftKey, unit);
    if (next.value === value) return;
    handleCodeChange({ target: { value: next.value } });
    pendingCaret.current = { start: next.start, end: next.end };
  }

  // Python uses a worker; JavaScript runs directly.
  function runFor(source, target) {
    return target?.language === "py"
      ? runPyBugTests(source, target.fn_name, target.test_cases)
      : Promise.resolve(runBugTests(source, target.fn_name, target.test_cases));
  }

  async function runTests({ report = true } = {}) {
    if (!round) return null;
    setRunning(true);
    let outcome;
    try {
      outcome = await runFor(draft, round);
    } finally {
      setRunning(false);
    }
    setResult(outcome);
    if (report && room?.status === "playing" && !locked) {
      try {
        apply(await api.progress(code, outcome.passed, outcome.total));
      } catch {
        /* progress is only a hint */
      }
    }
    return outcome;
  }

  async function handleSubmit() {
    setBusy(true);
    try {
      const outcome = await runFor(draft, round);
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

  async function handleLeave() {
    const running = room?.status === "playing" || room?.status === "between_rounds";
    if (running) {
      let cost;
      if (comp) {
        cost = `You lose ${room.stake ?? 10} rating.`;
      } else {
        const rounds = Math.max(1, Number(room.rounds) || 1);
        const solved = Math.min(Number(room.rounds_solved) || 0, rounds);
        cost = `You leave with ${signed(solved - (rounds - solved))} rating.`;
      }
      const ask = comp ? `Forfeit this match? ${cost}` : `Quit this run? ${cost}`;
      if (!window.confirm(ask)) return;
    }
    setBusy(true);
    let closed = true;
    try {
      const result = await api.leaveRoom(code);
      closed = Boolean(result?.closed);
    } catch {
      // The room may already be closed.
    }
    try {
      if (closed) {
        localStorage.removeItem("cdb_last_room");
        sessionStorage.removeItem("cdb_room_code");
      } else {
        // Keep the room for the lobby rejoin button.
        localStorage.setItem("cdb_last_room", code);
      }
    } catch {
      // No storage to clear.
    }
    navigate("/");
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
      <Page>
        <CenterPanel>
          <Typography variant="h1" sx={{ mb: 1.25 }}>
            Room code needed
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Open the invite link again, or pick a room in the lobby.
          </Typography>
          <Button component={RouterLink} to="/" variant="contained">
            Back to lobby
          </Button>
        </CenterPanel>
      </Page>
    );
  }

  if (fatal) {
    return (
      <Page>
        <CenterPanel>
          <Typography variant="h1" sx={{ mb: 1.25 }}>
            Room unavailable
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {fatal}
          </Typography>
          <Button component={RouterLink} to="/" variant="contained">
            Back to lobby
          </Button>
        </CenterPanel>
      </Page>
    );
  }

  if (!room) {
    return (
      <Page>
        <Loading>Joining room {code}…</Loading>
      </Page>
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
    <Page>
      <Stack
        component="header"
        direction="row"
        spacing={2}
        useFlexGap
        sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}
      >
        <Box>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block", fontWeight: 600 }}
          >
            {comp ? "Comp room" : "Co-op room"}
          </Typography>
          <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
            <Typography
              variant="h1"
              sx={{
                fontFamily: MONO_FONT,
                letterSpacing: "0.22em",
                fontSize: { xs: 19, sm: 26 },
                lineHeight: 1.3,
              }}
            >
              {hideCode ? "••••••" : room.room_code}
            </Typography>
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
        </Box>
        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          sx={{
            alignItems: "center",
            flexWrap: "wrap",
            justifyContent: { xs: "flex-start", sm: "flex-end" },
          }}
        >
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
          {room.status !== "finished" ? (
            <Button
              variant="outlined"
              size="small"
              color={room.status === "waiting" ? "inherit" : "error"}
              onClick={handleLeave}
              disabled={busy}
            >
              {room.status === "waiting" ? "Leave room" : comp ? "Forfeit" : "Quit"}
            </Button>
          ) : null}
        </Stack>
      </Stack>

      {actionError ? <Alert severity="error">{actionError}</Alert> : null}
      {linkNote ? <Alert severity="warning">{linkNote}</Alert> : null}

      {room.kick_vote ? (
        <KickVote room={room} viewerId={user.id} onAnswer={answerKick} />
      ) : null}

      {room.status === "waiting" ? (
        <Box
          sx={{
            display: "grid",
            gap: 2.25,
            gridTemplateColumns: { xs: "1fr", md: "1.05fr 0.95fr" },
          }}
        >
          <Panel
            sx={{
              display: "flex",
              flexDirection: "column",
              gap: 1,
              alignItems: "flex-start",
              minWidth: 0,
              gridRow: { md: "span 2" },
            }}
          >
            <Typography variant="h2">
              {comp ? "Waiting for players" : "Waiting for the team"}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {comp
                ? "Share the code. Each player races on their own copy of the bug."
                : "Share the code — the first bug starts when the host says go."}
            </Typography>
            <Box
              sx={{
                width: "100%",
                my: 1.25,
                p: { xs: 1.5, sm: 2.25 },
                textAlign: "center",
                fontFamily: MONO_FONT,
                fontSize: { xs: 24, sm: 40 },
                lineHeight: 1.25,
                letterSpacing: { xs: "0.16em", sm: "0.3em" },
                borderRadius: 3,
                border: "1px dashed",
                borderColor: "divider",
                bgcolor: COLORS.bgSoft,
              }}
            >
              {hideCode ? "••••••" : room.room_code}
            </Box>
            {room.private ? (
              <Typography variant="caption" color="text.secondary">
                Hidden room — it is not in the open list.
              </Typography>
            ) : null}
            <Typography variant="caption" color="text.secondary">
              {room.rounds} bug{room.rounds === 1 ? "" : "s"} · {room.round_seconds}s each ·{" "}
              {playerCount} player{playerCount === 1 ? "" : "s"} in the room
            </Typography>
            {isHost ? (
              <Button
                variant="contained"
                startIcon={<PlayArrowIcon />}
                onClick={handleStart}
                disabled={busy}
                sx={{ mt: 1 }}
              >
                {busy ? "Starting…" : comp ? "Start comp match" : "Start co-op run"}
              </Button>
            ) : (
              <Typography variant="caption" color="text.secondary">
                Waiting for the host to start the run…
              </Typography>
            )}
            {playerCount > 1 ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                To remove a player, open the ⋮ next to their name. Any player can start a
                vote. The host and an admin can remove a player at once.
              </Typography>
            ) : null}
          </Panel>

          <Panel sx={{ minWidth: 0 }}>
            <Typography variant="h2" sx={{ mb: 1.25 }}>
              {comp ? "Players" : "Team"}
            </Typography>
            {comp ? (
              <Box sx={{ mb: 1.5 }}>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
                  One clock, one private copy for each player. The winner takes the stake
                  from every loser. The stake with the most picks wins. A split vote goes to
                  the host.
                </Typography>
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
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                  Stake in play: <strong>{room.stake ?? 10}</strong> rating
                </Typography>
              </Box>
            ) : (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1.5 }}>
                One shared editor, one clock. Each bug the team fixes adds 1 rating.
                Each miss takes 1 away.
              </Typography>
            )}
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Player</TableCell>
                    <TableCell>Rating</TableCell>
                    {comp ? <TableCell align="right">Stake</TableCell> : null}
                    <TableCell align="right" sx={{ width: 40 }} />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {room.players.map((player) => (
                    <TableRow key={player.user_id} hover selected={player.user_id === user.id}>
                      <TableCell>
                        <Stack
                          direction="row"
                          spacing={0.75}
                          useFlexGap
                          sx={{ alignItems: "center", flexWrap: "wrap" }}
                        >
                          <Swatch color={player.color} />
                          <Link
                            component={RouterLink}
                            to={`/u/${player.username}`}
                            underline="hover"
                            sx={{ fontWeight: 600 }}
                          >
                            {player.username}
                          </Link>
                          {player.user_id === room.host_id ? <Tag tone="warn">host</Tag> : null}
                        </Stack>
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
                      <TableCell align="right" sx={{ width: 40, pr: 0.5 }}>
                        {player.user_id === user.id || player.user_id === room.host_id ? null : (
                          <Tooltip title={`Remove ${player.username}`}>
                            <IconButton
                              size="small"
                              aria-label={`Remove ${player.username}`}
                              onClick={(event) =>
                                setKickMenu({ anchor: event.currentTarget, player })
                              }
                              sx={{ p: 0.25 }}
                            >
                              <MoreVertIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>

            <KickMenu
              menu={kickMenu}
              voteOpen={room.kick_vote}
              onClose={() => setKickMenu(null)}
              onVote={(player) => kickPlayer(player, false)}
              onKick={(player) => kickPlayer(player, true)}
              voteAllowed={playerCount >= 3}
              forceAllowed={canForce}
            />
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
              {comp
                ? "The player with the most fixed bugs wins. A tie moves no rating."
                : "Rating: +1 for each bug the team fixes, −1 for each bug it misses. Everyone moves together."}
            </Typography>
          </Panel>

          <ChatPanel room={room} viewerId={user.id} onSend={handleChat} sx={{ minWidth: 0 }} />
        </Box>
      ) : null}

      {room.status === "playing" && round ? (
        <Box
          sx={{
            display: "grid",
            gap: 2.25,
            alignItems: "start",
            gridTemplateColumns: { xs: "1fr", md: "1fr 1fr", lg: "0.85fr 1.5fr 0.85fr" },
          }}
        >
          <Panel component="section" sx={{ minWidth: 0 }}>
            <Stack
              direction="row"
              spacing={1.5}
              useFlexGap
              sx={{ mb: 1.25, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}
            >
              <Typography variant="h2">{round.title}</Typography>
              <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
                <Chip
                  label={round.language === "py" ? "Python" : "JavaScript"}
                  size="small"
                  variant="outlined"
                  sx={{ height: 22, fontSize: 11 }}
                />
                <DifficultyChip level={round.difficulty} />
              </Stack>
            </Stack>
            <Typography sx={{ color: "#c9d5f0", fontSize: 14.5, mb: 1.5 }}>
              {round.prompt}
            </Typography>
            <Typography variant="h3" sx={{ mb: 1 }}>
              Test cases
            </Typography>
            <Box
              component="ul"
              sx={{
                listStyle: "none",
                m: 0,
                mb: 1.5,
                p: 0,
                display: "flex",
                flexDirection: "column",
                gap: 0.75,
              }}
            >
              {round.test_cases.map((testCase, index) => (
                <Box
                  component="li"
                  key={index}
                  sx={{
                    px: 1.25,
                    py: 1,
                    borderRadius: 2,
                    bgcolor: COLORS.bgSoft,
                    border: "1px solid",
                    borderColor: "divider",
                    color: "#b9c6e4",
                    fontFamily: MONO_FONT,
                    fontSize: 13,
                    overflowX: "auto",
                  }}
                >
                  {round.fn_name}({testCase.args.map((arg) => JSON.stringify(arg)).join(", ")}) →{" "}
                  {JSON.stringify(testCase.expected)}
                </Box>
              ))}
            </Box>
            <Typography variant="caption" color="text.secondary">
              Tests run in your browser only. Nothing you type is executed on the server.
            </Typography>
          </Panel>

          <Panel component="section" sx={{ minWidth: 0 }}>
            <Stack
              direction="row"
              spacing={1.5}
              useFlexGap
              sx={{ mb: 1.25, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}
            >
              <Typography variant="h2">{comp ? "Your fix" : "Shared fix"}</Typography>
              <Stack
                direction="row"
                spacing={1}
                useFlexGap
                sx={{ alignItems: "center", flexWrap: "wrap" }}
              >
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
                  disabled={busy || running || locked}
                >
                  {running ? "Running…" : "Run tests"}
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
              </Stack>
            </Stack>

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
                <Box component="span" sx={{ fontSize: 13, color: typist.color || "text.primary" }}>
                  <strong>{typist.username}</strong> is typing
                  {typeof typist.cursor === "number"
                    ? ` · ${cursorLabel(room.shared_code || draft, typist.cursor)}`
                    : ""}
                </Box>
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
                    <Box component="span" sx={{ fontSize: 13, color: edit.color || "text.primary" }}>
                      <strong>{edit.username}</strong>{" "}
                      {edit.added ? `+${edit.added}` : ""}
                      {edit.removed ? ` −${edit.removed}` : ""}
                    </Box>
                    <Box component="span" sx={{ color: "text.secondary", fontSize: 12.5 }}>
                      {typeof edit.line === "number"
                        ? `line ${edit.line}, col ${edit.col}`
                        : cursorLabel(draft, edit.start)}
                    </Box>
                  </Box>
                ))}
              </Box>
            ) : (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
                {room.code_by
                  ? `Last edit by ${room.code_by} · ${timeAgo(room.code_at)}`
                  : comp
                    ? "Only you edit this copy."
                    : "Every edit appears for the whole team."}
              </Typography>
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
                <span
                  ref={charRef}
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    visibility: "hidden",
                    pointerEvents: "none",
                    whiteSpace: "pre",
                    fontFamily: "ui-monospace, monospace",
                    fontSize: 13,
                  }}
                >
                  {"MMMMMMMMMM"}
                </span>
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
                  onBlur={() => {
                    setSuggest(null);
                    flushCode();
                  }}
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
                        // Remove the input border and padding so the caret lines up
                        // with the coloured text.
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
                      "aria-label": round?.language === "py"
                        ? comp
                          ? "Your Python editor"
                          : "Shared Python editor"
                        : comp
                          ? "Your JavaScript editor"
                          : "Shared JavaScript editor",
                      onScroll: syncMirror,
                    },
                  }}
                />

                {suggest ? (
                  <Box
                    role="listbox"
                    aria-label="Word suggestions"
                    sx={{
                      position: "absolute",
                      zIndex: 3,
                      top: `${suggest.top}px`,
                      left: `${suggest.left}px`,
                      minWidth: 190,
                      maxWidth: 260,
                      bgcolor: "background.paper",
                      border: 1,
                      borderColor: "divider",
                      borderRadius: 1,
                      boxShadow: 8,
                      overflow: "hidden",
                      fontFamily: "ui-monospace, monospace",
                      fontSize: 12,
                    }}
                  >
                    {suggest.items.map((word, index) => (
                      <Box
                        key={word}
                        role="option"
                        aria-selected={index === suggest.index}
                        // Keep the caret in the textarea, so the pick lands there.
                        onMouseDown={(event) => {
                          event.preventDefault();
                          acceptSuggest(index);
                        }}
                        sx={{
                          px: 1,
                          py: 0.4,
                          cursor: "pointer",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          bgcolor: index === suggest.index ? "action.selected" : "transparent",
                          "&:hover": { bgcolor: "action.hover" },
                        }}
                      >
                        {word}
                      </Box>
                    ))}
                    <Box
                      sx={{
                        px: 1,
                        py: 0.3,
                        borderTop: 1,
                        borderColor: "divider",
                        color: "text.secondary",
                        fontSize: 11,
                      }}
                    >
                      ↑ ↓ to pick · Enter to take it · Esc to close
                    </Box>
                  </Box>
                ) : null}
              </Box>
            </Box>

            {solved ? (
              <Stack
                direction="row"
                spacing={0.75}
                sx={{
                  alignItems: "flex-start",
                  mt: 1.25,
                  px: 1.5,
                  py: 1.25,
                  borderRadius: 2.5,
                  bgcolor: "rgba(61, 220, 151, 0.1)",
                  border: "1px solid",
                  borderColor: "rgba(61, 220, 151, 0.3)",
                  color: "#a9f0d0",
                  fontSize: 13,
                }}
              >
                <TaskAltIcon sx={{ fontSize: 18, mt: 0.1 }} />
                <Box component="span">
                  {comp
                    ? "You fixed this bug. Wait for the clock or the host to end it."
                    : "The team fixed this bug. Waiting for the others to move on."}
                </Box>
              </Stack>
            ) : checked ? (
              <Stack
                direction="row"
                spacing={0.75}
                sx={{
                  alignItems: "flex-start",
                  mt: 1.25,
                  px: 1.5,
                  py: 1.25,
                  borderRadius: 2.5,
                  bgcolor: "rgba(61, 220, 151, 0.1)",
                  border: "1px solid",
                  borderColor: "rgba(61, 220, 151, 0.3)",
                  color: "#a9f0d0",
                  fontSize: 13,
                }}
              >
                <TaskAltIcon sx={{ fontSize: 18, mt: 0.1 }} />
                <Box component="span">
                  You checked the fix at {secondsLabel(me?.time_ms)}.
                  {comp
                    ? " Check again until it passes."
                    : " Keep working together and check again until it passes."}
                </Box>
              </Stack>
            ) : (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                {comp
                  ? "Changes save as you type. Submit when your fix passes every test."
                  : "Changes save as you type. Submit when the shared fix passes every test."}
              </Typography>
            )}

            <TestTable result={result} />
          </Panel>

          <Box
            component="aside"
            sx={{
              display: "flex",
              gap: 2,
              flexDirection: { xs: "column", md: "row", lg: "column" },
              flexWrap: { md: "wrap" },
              gridColumn: { md: "1 / -1", lg: "auto" },
              "& > *": { flex: { md: "1 1 280px", lg: "0 0 auto" }, minWidth: 0 },
            }}
          >
            <TeamPanel
              room={room}
              viewerId={user.id}
              canForce={canForce}
              onVote={(player) => kickPlayer(player, false)}
              onKick={(player) => kickPlayer(player, true)}
            />
            <ChatPanel room={room} viewerId={user.id} onSend={handleChat} />
            <Panel>
              <SectionTitle icon={<BoltIcon fontSize="small" />}>
                {comp ? "Comp feed" : "Team feed"}
              </SectionTitle>
              <TensionFeed feed={room.feed} />
            </Panel>
          </Box>
        </Box>
      ) : null}

      {room.status === "between_rounds" ? (
        <Box
          sx={{
            display: "grid",
            gap: 2.25,
            alignItems: "start",
            gridTemplateColumns: { xs: "1fr", md: "1fr 1fr", lg: "0.85fr 1.5fr 0.85fr" },
          }}
        >
          <Panel component="section" sx={{ minWidth: 0 }}>
            <Typography variant="h2" sx={{ mb: 1 }}>
              Bug {summary?.round} complete
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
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
            </Typography>
            <TableContainer>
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
            </TableContainer>
          </Panel>

          <Panel
            component="section"
            sx={{
              display: "flex",
              flexDirection: "column",
              gap: 1.5,
              borderColor: "rgba(91, 140, 255, 0.4)",
              minWidth: 0,
            }}
          >
            <Typography variant="h2">Ready for bug {room.current_round + 1}?</Typography>
            <Typography variant="body2" color="text.secondary">
              Ready {readyCount}/{playerCount}
            </Typography>
            <ReadyDots
              players={room.players}
              titleFor={(player) =>
                `${player.username}${player.ready ? " is ready" : " is not ready"}`
              }
            />
            <Stack direction="row" spacing={1.25} useFlexGap sx={{ flexWrap: "wrap" }}>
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
            </Stack>
            <Typography variant="caption" color="text.secondary">
              The next bug starts the moment everyone is ready, or when the host forces it.
            </Typography>
          </Panel>

          <Box
            component="aside"
            sx={{
              display: "flex",
              gap: 2,
              flexDirection: { xs: "column", md: "row", lg: "column" },
              flexWrap: { md: "wrap" },
              gridColumn: { md: "1 / -1", lg: "auto" },
              "& > *": { flex: { md: "1 1 280px", lg: "0 0 auto" }, minWidth: 0 },
            }}
          >
            <TeamPanel
              room={room}
              viewerId={user.id}
              canForce={canForce}
              onVote={(player) => kickPlayer(player, false)}
              onKick={(player) => kickPlayer(player, true)}
            />
            <ChatPanel room={room} viewerId={user.id} onSend={handleChat} />
            <Panel>
              <SectionTitle icon={<BoltIcon fontSize="small" />}>
                {comp ? "Comp feed" : "Team feed"}
              </SectionTitle>
              <TensionFeed feed={room.feed} />
            </Panel>
          </Box>
        </Box>
      ) : null}

      {room.status === "finished" ? (
        <Box
          sx={{
            display: "grid",
            gap: 2,
            alignItems: "start",
            gridTemplateColumns: { xs: "1fr", lg: "1.6fr 1fr" },
          }}
        >
          <Panel component="section" sx={{ minWidth: 0 }}>
            <Typography variant="h2">{comp ? "Result" : "Team result"}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5, mb: 1.25 }}>
              Run #{room.match_id} · {team?.solved ?? 0}/{team?.rounds ?? room.rounds}{" "}
              {comp ? "bugs fixed by the winner" : "bugs fixed together"}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 1.5 }}>
              <EmojiEventsIcon sx={{ color: "#ffc857" }} />
              <Typography sx={{ fontWeight: 700, fontSize: 14.5 }}>
                {comp
                  ? room.comp?.winner
                    ? `${room.comp.winner} wins ${room.comp.stake} rating from each other player.`
                    : "Draw — no rating moved."
                  : (team?.solved ?? 0) >= (team?.rounds ?? room.rounds)
                    ? "Clean sweep — every bug fixed."
                    : "Good run. Try to fix the rest next time."}
              </Typography>
            </Stack>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Player</TableCell>
                    <TableCell align="right">Bugs fixed</TableCell>
                    <TableCell>Rating</TableCell>
                    <TableCell align="right" sx={{ width: 40 }} />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(room.podium || []).map((row) => (
                    <TableRow key={row.user_id} hover selected={row.user_id === user.id}>
                      <TableCell>
                        <Stack
                          direction="row"
                          spacing={0.75}
                          useFlexGap
                          sx={{ alignItems: "center", flexWrap: "wrap" }}
                        >
                          {comp ? (
                            <Box component="span" sx={{ color: "text.secondary", fontSize: 12.5 }}>
                              #{row.rank}
                            </Box>
                          ) : null}
                          <Link
                            component={RouterLink}
                            to={`/u/${row.username}`}
                            underline="hover"
                            sx={{ fontWeight: 600 }}
                          >
                            {row.username}
                          </Link>
                          {row.streak >= 3 ? (
                            <Box
                              component="span"
                              sx={{ color: "warning.main", fontWeight: 700, fontSize: 13 }}
                            >
                              🔥 {row.streak}
                            </Box>
                          ) : null}
                        </Stack>
                        <Stack direction="row" spacing={0.5} sx={{ mt: 0.75 }}>
                          <TierBadge tier={row.tier} />
                        </Stack>
                      </TableCell>
                      <TableCell align="right">{row.bugs_fixed ?? 0}</TableCell>
                      <TableCell>
                        <Box component="span" sx={{ color: "text.secondary" }}>
                          {row.elo_before} →
                        </Box>{" "}
                        <strong>{row.elo_after}</strong>{" "}
                        <Box
                          component="span"
                          sx={{
                            color:
                              row.elo_delta > 0
                                ? "success.main"
                                : row.elo_delta < 0
                                  ? "error.main"
                                  : "text.secondary",
                            fontWeight: 600,
                          }}
                        >
                          ({signed(row.elo_delta)})
                        </Box>
                        {row.provisional ? (
                          <Tooltip title="Provisional rating: fewer than 10 games played">
                            <Box
                              component="span"
                              tabIndex={0}
                              aria-label="Provisional rating: fewer than 10 games played"
                              sx={{
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                width: 15,
                                height: 15,
                                ml: 0.5,
                                border: "1px dashed",
                                borderColor: "rgba(255, 200, 87, 0.65)",
                                borderRadius: "50%",
                                color: "warning.main",
                                fontSize: 10,
                                fontWeight: 700,
                                lineHeight: 1,
                                cursor: "help",
                                verticalAlign: "middle",
                              }}
                            >
                              ?
                            </Box>
                          </Tooltip>
                        ) : null}
                      </TableCell>
                      <TableCell align="right" sx={{ width: 40, pr: 0.5 }}>
                        {row.user_id === user.id ||
                        row.user_id === room.host_id ||
                        !room.players.some((player) => player.user_id === row.user_id) ? null : (
                          <Tooltip title={`Remove ${row.username}`}>
                            <IconButton
                              size="small"
                              aria-label={`Remove ${row.username}`}
                              onClick={(event) =>
                                setPodiumMenu({ anchor: event.currentTarget, player: row })
                              }
                              sx={{ p: 0.25 }}
                            >
                              <MoreVertIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            <KickMenu
              menu={podiumMenu}
              voteOpen={room.kick_vote}
              onClose={() => setPodiumMenu(null)}
              onVote={(player) => kickPlayer(player, false)}
              onKick={(player) => kickPlayer(player, true)}
              voteAllowed={playerCount >= 3}
              forceAllowed={canForce}
            />
            {room.podium && !room.podium.some((row) => row.user_id === user.id) ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                You joined after this run ended. Queue below to play the next run.
              </Typography>
            ) : null}
            <Box sx={{ display: "grid", gap: 1, mt: 2 }}>
              <Typography variant="caption" color="text.secondary">
                Rematch queue {rematchCount}/{playerCount}
              </Typography>
              <ReadyDots
                players={room.players}
                titleFor={(player) =>
                  player.ready
                    ? `${player.username} queued a rematch`
                    : `${player.username} has not queued`
                }
              />
            </Box>
            <Stack
              direction="row"
              spacing={1.5}
              useFlexGap
              sx={{ mt: 2, alignItems: "center", flexWrap: "wrap" }}
            >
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
              <Button onClick={handleLeave} disabled={busy}>
                Back to lobby
              </Button>
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.25 }}>
              Everyone has to queue before the next run starts. The host can force one at any time.
            </Typography>
          </Panel>

          <Panel sx={{ minWidth: 0 }}>
            <SectionTitle icon={<TaskAltIcon fontSize="small" />}>
              Bugs in this run
            </SectionTitle>
            <Typography variant="caption" color="text.secondary">
              Hints for every bug this run drew.
            </Typography>
            <Box
              component="ul"
              sx={{ listStyle: "none", m: 0, mt: 1.75, p: 0, display: "grid", gap: 1.75 }}
            >
              {(room.review || []).map((item) => (
                <Box component="li" key={item.round}>
                  <Stack
                    direction="row"
                    spacing={0.75}
                    useFlexGap
                    sx={{ mb: 0.35, alignItems: "center", flexWrap: "wrap" }}
                  >
                    <Box component="span" sx={{ color: "text.secondary", fontSize: 12.5 }}>
                      Bug {item.round}
                    </Box>
                    <Box component="strong" sx={{ fontSize: 14 }}>
                      {item.title}
                    </Box>
                    <DifficultyChip level={item.difficulty} />
                  </Stack>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: "block", lineHeight: 1.5 }}
                  >
                    {item.hint || "No hint was submitted for this bug."}
                  </Typography>
                </Box>
              ))}
            </Box>
          </Panel>

          <Panel sx={{ minWidth: 0 }}>
            <SectionTitle icon={<BoltIcon fontSize="small" />}>
              {comp ? "Comp feed" : "Team feed"}
            </SectionTitle>
            <TensionFeed feed={room.feed} />
          </Panel>

          <ChatPanel room={room} viewerId={user.id} onSend={handleChat} />
        </Box>
      ) : null}

      <Snackbar
        open={copied}
        autoHideDuration={1800}
        onClose={() => setCopied(false)}
        message="Invite link copied"
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </Page>
  );
}
