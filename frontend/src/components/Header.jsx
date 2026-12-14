import { useTheme } from "../theme.jsx";

export default function Header({ user, section, onSection, onLogout }) {
  const { theme, toggle } = useTheme();
  return (
    <header className="header">
      <strong>CSE 108 LEET</strong>
      <nav className="header-nav">
        {["official", "public", "leaderboard"].map((name) => (
          <button
            key={name}
            type="button"
            className={section === name ? "active" : ""}
            onClick={() => onSection(name)}
          >
            {name[0].toUpperCase() + name.slice(1)}
          </button>
        ))}
      </nav>
      <div className="header-actions">
        <button className="btn secondary" type="button" onClick={toggle}>
          {theme === "dark" ? "☀️ Light" : "🌙 Dark"}
        </button>
        <span className="welcome">{user.displayName}</span>
        <button className="btn secondary" onClick={onLogout}>
          Sign out
        </button>
      </div>
    </header>
  );
}