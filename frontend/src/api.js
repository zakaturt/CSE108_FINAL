function unreachableMessage() {
  if (window.location.protocol === "file:") {
    return "This page was opened from disk. Run ./run.sh, then open http://localhost:5050.";
  }
  return "Cannot reach the server. Run ./run.sh, then retry.";
}

async function request(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      credentials: "same-origin",
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(unreachableMessage());
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  signup: (displayName, username, password) =>
    request("POST", "/api/signup", { displayName, username, password }),
  login: (username, password) => request("POST", "/api/login", { username, password }),
  logout: () => request("POST", "/api/logout"),
  me: () => request("GET", "/api/me"),
  problems: () => request("GET", "/api/problems"),
  problem: (id) => request("GET", `/api/problems/${id}`),
  createProblem: (body) => request("POST", "/api/problems", body),
  deleteProblem: (id) => request("DELETE", `/api/problems/${id}`),
  saveDraft: (id, html, css, js, py = "") =>
    request("PUT", `/api/problems/${id}/draft`, { html, css, js, py }),
  runPython: (id, code, mode) =>
    request("POST", `/api/problems/${id}/python`, { code, mode }),
  vote: (id, value) => request("POST", `/api/problems/${id}/vote`, { value }),
  markSolved: (id) => request("POST", `/api/problems/${id}/solved`),
  leaderboard: () => request("GET", "/api/leaderboard"),
};