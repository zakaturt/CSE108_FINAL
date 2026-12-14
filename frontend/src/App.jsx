import { Navigate, Route, Routes } from "react-router-dom";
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

function Protected({ children }) {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
}

function Shell() {
  const { ready } = useAuth();
  if (!ready) {
    return <div className="boot">Warming up the arena…</div>;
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
        {/* Keeps the room code out of the address bar. */}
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
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </ThemeProvider>
  );
}
