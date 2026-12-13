export default function Header({ user, onLogout }) {
  return (
    <header className="header">
      <div>
        <strong>CSE 108 LEET</strong>
        <span className="welcome">{user.displayName}</span>
      </div>
      <button className="btn secondary" onClick={onLogout}>
        Sign out
      </button>
    </header>
  );
}
