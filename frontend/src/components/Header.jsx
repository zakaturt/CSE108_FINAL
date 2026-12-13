export default function Header({ user, section, onSection, onLogout }) {
  return (
    <header className="header">
      <strong>CSE 108 LEET</strong>
      <nav className="header-nav">
        <button
          type="button"
          className={section === "official" ? "active" : ""}
          onClick={() => onSection("official")}
        >
          Official
        </button>
        <button
          type="button"
          className={section === "public" ? "active" : ""}
          onClick={() => onSection("public")}
        >
          Public
        </button>
      </nav>
      <div className="header-actions">
        <span className="welcome">{user.displayName}</span>
        <button className="btn secondary" onClick={onLogout}>
          Sign out
        </button>
      </div>
    </header>
  );
}
