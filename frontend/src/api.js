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
  entries: () => request("GET", "/api/entries"),
  createEntry: (title, body) => request("POST", "/api/entries", { title, body }),
  deleteEntry: (id) => request("DELETE", `/api/entries/${id}`),
};
