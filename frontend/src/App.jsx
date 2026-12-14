import { useEffect, useState } from "react";
import { api } from "./api.js";
import Header from "./components/Header.jsx";
import SignIn from "./pages/SignIn.jsx";
import Official from "./pages/Official.jsx";
import Public from "./pages/Public.jsx";
import Leaderboard from "./pages/Leaderboard.jsx";

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState("official");

  useEffect(() => {
    api.me().then(setUser).catch(() => setUser(null)).finally(() => setLoading(false));
  }, []);

  async function handleLogout() {
    await api.logout();
    setUser(null);
  }

  if (loading) return null;
  if (!user) return <SignIn onAuth={setUser} />;

  return (
    <>
      <Header user={user} section={section} onSection={setSection} onLogout={handleLogout} />
      <main className="page">
        {section === "official" && <Official user={user} />}
        {section === "public" && <Public user={user} />}
        {section === "leaderboard" && <Leaderboard />}
      </main>
    </>
  );
}