import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CircularProgress from "@mui/material/CircularProgress";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { COLORS, MONO_FONT } from "./theme.js";

export { COLORS, MONO_FONT };

/** Page wrapper with shared max width and padding. */
export function Page({ children, sx }) {
  return (
    <Box
      component="main"
      sx={{
        width: "100%",
        maxWidth: 1240,
        mx: "auto",
        px: { xs: 1.5, sm: 2.5 },
        pt: { xs: 2, sm: 3 },
        pb: { xs: 6, sm: 8 },
        display: "flex",
        flexDirection: "column",
        gap: { xs: 1.75, sm: 2.25 },
        ...sx,
      }}
    >
      {children}
    </Box>
  );
}

/** Standard card panel. */
export function Panel({ children, sx, ...rest }) {
  return (
    <Card variant="outlined" sx={{ p: { xs: 1.75, sm: 2.5 }, ...sx }} {...rest}>
      {children}
    </Card>
  );
}

/** Short centered panel for messages and small forms. */
export function CenterPanel({ children, sx, ...rest }) {
  return (
    <Panel
      sx={{ width: "100%", maxWidth: 460, mx: "auto", mt: 5, textAlign: "center", ...sx }}
      {...rest}
    >
      {children}
    </Panel>
  );
}

/** Small heading with an optional icon. */
export function SectionTitle({ icon, children, sx }) {
  return (
    <Stack
      direction="row"
      spacing={0.75}
      sx={{ alignItems: "center", mb: 1.25, "& svg": { color: "text.secondary" }, ...sx }}
    >
      {icon}
      <Typography variant="h3">{children}</Typography>
    </Stack>
  );
}

/** Labelled form field. */
export function Field({ label, hint, children, sx }) {
  return (
    <Box sx={sx}>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: "block", mb: 0.75, fontSize: 13 }}
      >
        {label}
      </Typography>
      {children}
      {hint ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
          {hint}
        </Typography>
      ) : null}
    </Box>
  );
}

const TAG_TONES = {
  info: { bgcolor: "rgba(91, 140, 255, 0.16)", color: "#a9c0ff" },
  good: { bgcolor: "rgba(61, 220, 151, 0.16)", color: "success.main" },
  warn: { bgcolor: "rgba(255, 200, 87, 0.16)", color: "warning.main" },
  bad: { bgcolor: "rgba(255, 107, 129, 0.16)", color: "#ffb3bd" },
};

/** Small pill label, like "you" or "host". */
export function Tag({ children, tone = "info", sx }) {
  return (
    <Box
      component="span"
      sx={{
        display: "inline-block",
        px: 0.9,
        py: 0.1,
        borderRadius: 999,
        fontSize: 10.5,
        fontWeight: 700,
        letterSpacing: "0.05em",
        textTransform: "uppercase",
        lineHeight: 1.7,
        whiteSpace: "nowrap",
        ...(TAG_TONES[tone] || TAG_TONES.info),
        ...sx,
      }}
    >
      {children}
    </Box>
  );
}

/** Player colour square. */
export function Swatch({ color, sx }) {
  return (
    <Box
      component="span"
      sx={{
        display: "inline-block",
        width: 9,
        height: 9,
        borderRadius: "2px",
        bgcolor: color || "text.disabled",
        flexShrink: 0,
        ...sx,
      }}
    />
  );
}

const BADGE_TONES = {
  "first-blood": {
    color: "#ffb3bd",
    borderColor: "rgba(255, 107, 129, 0.45)",
    bgcolor: "rgba(255, 107, 129, 0.1)",
  },
  "clutch-fix": {
    color: "warning.main",
    borderColor: "rgba(255, 200, 87, 0.45)",
    bgcolor: "rgba(255, 200, 87, 0.1)",
  },
  "upset-victory": {
    color: "#c4a6ff",
    borderColor: "rgba(139, 91, 255, 0.45)",
    bgcolor: "rgba(139, 91, 255, 0.12)",
  },
  "new-peak-elo": {
    color: "#a9f0d0",
    borderColor: "rgba(61, 220, 151, 0.45)",
    bgcolor: "rgba(61, 220, 151, 0.1)",
  },
};

/** Small match badge, like "First blood". */
export function Badge({ children }) {
  const key = String(children).toLowerCase().replace(/[^a-z]+/g, "-");
  return (
    <Box
      component="span"
      sx={{
        px: 1,
        py: 0.15,
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 600,
        border: "1px solid",
        borderColor: "divider",
        color: "text.secondary",
        whiteSpace: "nowrap",
        ...(BADGE_TONES[key] || {}),
      }}
    >
      {children}
    </Box>
  );
}

/** Spinner with a short label. */
export function Loading({ children }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", color: "text.secondary" }}>
      <CircularProgress size={18} />
      <Typography variant="body2">{children}</Typography>
    </Stack>
  );
}
