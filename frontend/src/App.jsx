import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import Box from "@mui/material/Box";
import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { AuthProvider, useAuth } from "./auth.jsx";
import theme from "./theme.js";
import Navbar from "./components/Navbar.jsx";
import Arena from "./pages/Arena.jsx";
import CreateBug from "./pages/CreateBug.jsx";
import Leaderboard from "./pages/Leaderboard.jsx";
import Lobby from "./pages/Lobby.jsx";
import Login from "./pages/Login.jsx";
import Profile from "./pages/Profile.jsx";
import Register from "./pages/Register.jsx";
import Review from "./pages/Review.jsx";
import { useTitle } from "./utils/useTitle.js";

const APP = "Co'de'Bugging";

/** Tab title for each page. The room sets its own. */
function titleFor(pathname) {
  if (pathname === "/") return `Lobby · ${APP}`;
  if (pathname === "/login") return `Log in · ${APP}`;
  if (pathname === "/register") return `Sign up · ${APP}`;
  if (pathname === "/leaderboard") return `Leaderboard · ${APP}`;
  if (pathname === "/review") return `Review queue · ${APP}`;
  if (pathname === "/create") return `New bug · ${APP}`;
  if (pathname.startsWith("/u/")) {
    return `${decodeURIComponent(pathname.slice(3))} · ${APP}`;
  }
  return "";
}

function Protected({ children }) {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
}

function Shell() {
  const { ready } = useAuth();
  const { pathname } = useLocation();
  useTitle(titleFor(pathname));
  if (!ready) {
    return (
      <Box sx={{ py: 10, px: 3, textAlign: "center", color: "text.secondary" }}>
        Warming up the arena…
      </Box>
    );
  }
  return (
    <>
      <Navbar />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route
          path="/"
          element={
            <Protected>
              <Lobby />
            </Protected>
          }
        />
        <Route
          path="/room/:code"
          element={
            <Protected>
              <Arena />
            </Protected>
          }
        />
        {/* Hide the room code in the address bar. */}
        <Route
          path="/room"
          element={
            <Protected>
              <Arena />
            </Protected>
          }
        />
        <Route
          path="/review"
          element={
            <Protected>
              <Review />
            </Protected>
          }
        />
        <Route path="/leaderboard" element={<Leaderboard />} />
        <Route path="/u/:username" element={<Profile />} />
        <Route
          path="/create"
          element={
            <Protected>
              <CreateBug />
            </Protected>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </ThemeProvider>
  );
}
