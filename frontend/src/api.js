/** Small fetch wrapper. Flask serves the app, so cookies go with each call. */
export const API_URL = import.meta.env.VITE_API_URL || "";

function offlineMessage() {
  if (window.location.protocol === "file:") {
    return "This page was opened from disk. Run the server, then open http://localhost:5000.";
  }
  return "Cannot reach the server. Check your connection and retry.";
}

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(offlineMessage());
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || `Request failed (${res.status})`);
    error.status = res.status;
    throw error;
  }
  return data;
}

const post = (path, body) => request("POST", path, body ?? {});
const get = (path) => request("GET", path);

export const api = {
  health: () => get("/api/health"),

  me: () => get("/api/auth/me"),
  login: (username, password) => post("/api/auth/login", { username, password }),
  register: (username, password) => post("/api/auth/register", { username, password }),
  logout: () => post("/api/auth/logout"),

  challenges: () => get("/api/challenges"),
  myChallenges: () => get("/api/challenges/mine"),
  pendingChallenges: () => get("/api/challenges/pending"),
  adminChallenges: () => get("/api/challenges/all"),
  createChallenge: (body) => post("/api/challenges", body),
  reviewChallenge: (id, status) => post(`/api/challenges/${id}/review`, { status }),

  user: (username) => get(`/api/users/${encodeURIComponent(username)}`),
  leaderboard: () => get("/api/leaderboard"),

  rooms: () => get("/api/rooms"),
  leaveRoom: (code) => post(`/api/rooms/${encodeURIComponent(code)}/leave`),
  createRoom: (rounds, roundSeconds, mode = "coop", stake = 10, privateRoom = false) =>
    post("/api/rooms", {
      rounds,
      round_seconds: roundSeconds,
      mode,
      stake,
      private: privateRoom,
    }),
  pickStake: (code, stake) => post(`/api/rooms/${code}/stake`, { stake }),
  room: (code) => get(`/api/rooms/${encodeURIComponent(code)}`),
  joinRoom: (code) => post(`/api/rooms/${encodeURIComponent(code)}/join`),
  startRoom: (code) => post(`/api/rooms/${encodeURIComponent(code)}/start`),
  setCode: (code, text, cursor) =>
    post(`/api/rooms/${encodeURIComponent(code)}/code`, { code: text, cursor }),
  typing: (code, cursor) =>
    post(`/api/rooms/${encodeURIComponent(code)}/typing`, { cursor }),
  progress: (code, passed, total) =>
    post(`/api/rooms/${encodeURIComponent(code)}/progress`, { passed, total }),
  submit: (code, passed, total) =>
    post(`/api/rooms/${encodeURIComponent(code)}/submit`, { passed, total }),
  chat: (code, message) =>
    post(`/api/rooms/${encodeURIComponent(code)}/chat`, { message }),
  forceEnd: (code) => post(`/api/rooms/${encodeURIComponent(code)}/force_end`),
  kickVote: (code, userId) =>
    post(`/api/rooms/${encodeURIComponent(code)}/kick_vote`, { user_id: userId }),
  answerKickVote: (code, vote) =>
    post(`/api/rooms/${encodeURIComponent(code)}/kick_vote/answer`, { vote }),
  kick: (code, userId) =>
    post(`/api/rooms/${encodeURIComponent(code)}/kick`, { user_id: userId }),
  ready: (code, force = false) =>
    post(`/api/rooms/${encodeURIComponent(code)}/ready`, { force }),
  rematch: (code, force = false) =>
    post(`/api/rooms/${encodeURIComponent(code)}/rematch`, { force }),
};
