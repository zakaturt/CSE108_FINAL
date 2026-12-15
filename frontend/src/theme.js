import { createTheme } from "@mui/material/styles";

/** Shared colours. */
export const COLORS = {
  bg: "#080c18",
  bgSoft: "#0d1425",
  panel: "#121a2e",
  panel2: "#172138",
  line: "#24304f",
  text: "#e9eefb",
  muted: "#94a2c2",
  accent: "#5b8cff",
  accent2: "#8b5bff",
  good: "#3ddc97",
  bad: "#ff6b81",
  warn: "#ffc857",
};

export const MONO_FONT =
  'ui-monospace, SFMono-Regular, "Cascadia Mono", Menlo, Consolas, monospace';

const SANS_FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

const theme = createTheme({
  palette: {
    mode: "dark",
    primary: { main: COLORS.accent },
    secondary: { main: COLORS.accent2 },
    success: { main: COLORS.good },
    error: { main: COLORS.bad },
    warning: { main: COLORS.warn },
    background: { default: COLORS.bg, paper: COLORS.panel },
    text: { primary: COLORS.text, secondary: COLORS.muted },
    divider: COLORS.line,
    action: {
      hover: "rgba(91, 140, 255, 0.08)",
      selected: "rgba(91, 140, 255, 0.14)",
    },
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: SANS_FONT,
    h1: { fontSize: 28, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.2 },
    h2: { fontSize: 19, fontWeight: 700, lineHeight: 1.3 },
    h3: {
      fontSize: 12,
      fontWeight: 700,
      textTransform: "uppercase",
      letterSpacing: "0.08em",
      color: COLORS.muted,
      lineHeight: 1.4,
    },
    body2: { fontSize: 14 },
    caption: { fontSize: 12.5 },
    button: { textTransform: "none", fontWeight: 600 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        "html, body, #root": { minHeight: "100%" },
        "*": { boxSizing: "border-box" },
        body: {
          margin: 0,
          background: `radial-gradient(900px 500px at 15% -10%, rgba(91, 140, 255, 0.16), transparent 60%),
            radial-gradient(700px 400px at 95% 0%, rgba(139, 91, 255, 0.14), transparent 55%),
            ${COLORS.bg}`,
          backgroundAttachment: "fixed",
          color: COLORS.text,
          fontFamily: SANS_FONT,
          lineHeight: 1.5,
          WebkitFontSmoothing: "antialiased",
          MozOsxFontSmoothing: "grayscale",
        },
        a: { color: COLORS.accent, textDecoration: "none" },
        "::selection": { background: "rgba(91, 140, 255, 0.35)" },
        "*::-webkit-scrollbar": { width: 9, height: 9 },
        "*::-webkit-scrollbar-thumb": { background: COLORS.line, borderRadius: 999 },
        "*::-webkit-scrollbar-track": { background: "transparent" },
        "@keyframes cdbPulse": { "50%": { opacity: 0.55 } },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: 10,
          fontWeight: 600,
          padding: "9px 18px",
          transition: "transform 0.08s ease, filter 0.15s ease",
          "&:active": { transform: "translateY(1px)" },
        },
        sizeSmall: { padding: "6px 13px", fontSize: 13 },
      },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: {
          padding: "6px 14px",
          minWidth: 46,
          textTransform: "none",
          fontWeight: 600,
          fontSize: 13,
          color: COLORS.muted,
          borderColor: COLORS.line,
          "&.Mui-selected": {
            color: "#cddaff",
            backgroundColor: "rgba(91, 140, 255, 0.18)",
            borderColor: "rgba(91, 140, 255, 0.55)",
            "&:hover": { backgroundColor: "rgba(91, 140, 255, 0.24)" },
          },
        },
      },
    },
    MuiToggleButtonGroup: {
      styleOverrides: { root: { display: "inline-flex" } },
    },
    MuiTextField: { defaultProps: { size: "small", fullWidth: true } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          backgroundColor: COLORS.bgSoft,
          borderRadius: 10,
          fontSize: 14,
          "& .MuiOutlinedInput-notchedOutline": { borderColor: COLORS.line },
          "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: "#33456f" },
          "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: COLORS.accent },
        },
      },
    },
    MuiInputLabel: {
      styleOverrides: { root: { fontSize: 14 } },
    },
    MuiAlert: {
      styleOverrides: {
        root: { borderRadius: 10, fontSize: 14, alignItems: "center" },
      },
    },
    MuiCard: {
      defaultProps: { variant: "outlined" },
      styleOverrides: {
        root: {
          backgroundColor: COLORS.panel,
          backgroundImage: `linear-gradient(180deg, ${COLORS.panel}, ${COLORS.bgSoft})`,
          borderColor: COLORS.line,
          borderRadius: 14,
          boxShadow: "none",
        },
      },
    },
    MuiAppBar: { defaultProps: { color: "transparent", elevation: 0 } },
    MuiTab: {
      styleOverrides: {
        root: { textTransform: "none", fontWeight: 600, fontSize: 14, minHeight: 46, minWidth: "auto" },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: { fontWeight: 600 },
        sizeSmall: { height: 24, fontSize: 12 },
      },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: { borderRadius: 999, backgroundColor: "rgba(148, 162, 194, 0.2)", height: 6 },
        bar: { background: `linear-gradient(90deg, ${COLORS.accent}, ${COLORS.accent2})`, borderRadius: 999 },
      },
    },
    MuiTable: { defaultProps: { size: "small" } },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: COLORS.line, fontSize: 13.5, padding: "8px 10px" },
        sizeSmall: { padding: "8px 10px" },
        head: {
          color: COLORS.muted,
          fontWeight: 700,
          fontSize: 11,
          textTransform: "uppercase",
          letterSpacing: "0.06em",
          borderColor: COLORS.line,
          whiteSpace: "nowrap",
          padding: "6px 10px",
        },
      },
    },
    MuiTooltip: {
      defaultProps: { arrow: true },
      styleOverrides: { tooltip: { fontSize: 12 } },
    },
  },
});

export default theme;
