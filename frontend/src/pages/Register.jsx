import { useState } from "react";
import { Link as RouterLink, Navigate, useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import { useAuth } from "../auth.jsx";
import { Panel } from "../ui.jsx";

export default function Register() {
  const { user, signUp } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (form.password !== form.confirm) {
      setError("The two passwords do not match");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await signUp(form.username.trim(), form.password);
      navigate("/");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box
      component="main"
      sx={{ display: "flex", justifyContent: "center", px: 2, py: { xs: 4, sm: 7.5 } }}
    >
      <Panel
        component="form"
        onSubmit={handleSubmit}
        sx={{
          width: "100%",
          maxWidth: 420,
          display: "flex",
          flexDirection: "column",
          gap: 1.75,
        }}
      >
        <Typography variant="h1">Create account</Typography>
        <Typography variant="body2" color="text.secondary">
          You start at 0 Elo. Each bug your team fixes adds 1 point.
        </Typography>

        <TextField
          label="Username"
          value={form.username}
          onChange={(event) => setForm({ ...form, username: event.target.value })}
          autoComplete="username"
          helperText="3–20 letters, numbers, or underscores"
          inputProps={{ minLength: 3, maxLength: 20 }}
          required
        />
        <TextField
          label="Password"
          type="password"
          value={form.password}
          onChange={(event) => setForm({ ...form, password: event.target.value })}
          autoComplete="new-password"
          helperText="At least 6 characters"
          inputProps={{ minLength: 6 }}
          required
        />
        <TextField
          label="Confirm password"
          type="password"
          value={form.confirm}
          onChange={(event) => setForm({ ...form, confirm: event.target.value })}
          autoComplete="new-password"
          required
        />

        {error ? <Alert severity="error">{error}</Alert> : null}

        <Button type="submit" variant="contained" startIcon={<PersonAddIcon />} disabled={busy}>
          {busy ? "Creating…" : "Create account"}
        </Button>

        <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center", fontSize: 13 }}>
          Already playing?{" "}
          <Link component={RouterLink} to="/login" underline="hover">
            Sign in
          </Link>
        </Typography>
      </Panel>
    </Box>
  );
}
