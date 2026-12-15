import { Link as RouterLink, useLocation, useNavigate } from "react-router-dom";
import AppBar from "@mui/material/AppBar";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Toolbar from "@mui/material/Toolbar";
import Tooltip from "@mui/material/Tooltip";
import BugReportIcon from "@mui/icons-material/BugReport";
import LogoutIcon from "@mui/icons-material/Logout";
import { useAuth } from "../auth.jsx";
import EloBadge from "./EloBadge.jsx";

const LINKS = [
  { to: "/", label: "Lobby", end: true },
  { to: "/leaderboard", label: "Leaderboard" },
  { to: "/create", label: "New bug", needsAuth: true },
  { to: "/review", label: "Review", needsAuth: true, adminOnly: true },
];

export default function Navbar() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const links = LINKS.filter(
    (link) => (!link.needsAuth || user) && (!link.adminOnly || user?.is_admin)
  );
  const current = links.findIndex((link) =>
    link.end ? pathname === link.to : pathname.startsWith(link.to)
  );

  async function handleSignOut() {
    await signOut();
    navigate("/login");
  }

  return (
    <AppBar
      position="sticky"
      sx={{
        bgcolor: "rgba(8, 12, 24, 0.86)",
        backgroundImage: "none",
        backdropFilter: "blur(10px)",
        borderBottom: "1px solid",
        borderColor: "divider",
      }}
    >
      <Toolbar sx={{ gap: { xs: 1, sm: 1.5 }, px: { xs: 1.5, sm: 2.5 }, minHeight: { xs: 56, sm: 64 } }}>
        <Box
          component={RouterLink}
          to={user ? "/" : "/login"}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            color: "text.primary",
            fontWeight: 700,
            fontSize: 17,
            textDecoration: "none",
            whiteSpace: "nowrap",
            "&:hover": { color: "primary.main" },
          }}
        >
          <BugReportIcon color="primary" />
          <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
            Co&apos;de&apos;Bugging
          </Box>
        </Box>

        <Tabs
          value={current === -1 ? false : current}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          sx={{
            flex: 1,
            minWidth: 0,
            minHeight: 46,
            "& .MuiTab-root": { minHeight: 46, minWidth: "auto", px: { xs: 1.25, sm: 1.75 } },
          }}
        >
          {links.map((link) => (
            <Tab key={link.to} label={link.label} component={RouterLink} to={link.to} />
          ))}
        </Tabs>

        {user ? (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Box
              component={RouterLink}
              to={`/u/${user.username}`}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
                color: "text.primary",
                textDecoration: "none",
                "&:hover": { textDecoration: "none" },
              }}
            >
              <Avatar
                sx={{ width: 30, height: 30, bgcolor: "primary.main", fontSize: 14, fontWeight: 700 }}
              >
                {user.username.slice(0, 1).toUpperCase()}
              </Avatar>
              <Box sx={{ display: { xs: "none", sm: "block" }, fontWeight: 600 }}>
                {user.username}
              </Box>
              <Box sx={{ display: { xs: "none", md: "block" } }}>
                <EloBadge
                  elo={user.elo}
                  tier={user.tier}
                  provisional={user.provisional}
                  streak={user.current_streak}
                  compact
                />
              </Box>
            </Box>
            <Tooltip title="Sign out">
              <IconButton onClick={handleSignOut} aria-label="Sign out" size="small">
                <LogoutIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
        ) : (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Button component={RouterLink} to="/login" size="small">
              Sign in
            </Button>
            <Button component={RouterLink} to="/register" variant="contained" size="small">
              Create account
            </Button>
          </Box>
        )}
      </Toolbar>
    </AppBar>
  );
}
