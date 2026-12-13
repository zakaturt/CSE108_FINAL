import { useEffect, useState } from "react";
import { api } from "./api.js";
import Auth from "./Auth.jsx";
import Header from "./Header.jsx";
import Home from "./Home.jsx";

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.me().then(setUser).catch(() => setUser(null)).finally(() => setLoading(false));
  }, []);

  async function handleLogout() {
    await api.logout();
    setUser(null);
  }

  if (loading) return null;
  if (!user) return <Auth onAuth={setUser} />;

  return (
    <>
      <Header user={user} onLogout={handleLogout} />
      <main className="page">
        <Home user={user} />
      </main>
    </>
  );
}
