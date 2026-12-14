import { createTheme } from "@mui/material/styles";

/** Dark theme. Colours match the CSS variables in App.css. */
const theme = createTheme({
  palette: {
    mode: "dark",
    primary: { main: "#5b8cff" },
    secondary: { main: "#8b5bff" },
    success: { main: "#3ddc97" },
    error: { main: "#ff6b81" },
    warning: { main: "#ffc857" },
    background: { default: "#080c18", paper: "#121a2e" },
    text: { primary: "#e9eefb", secondary: "#94a2c2" },
    divider: "#24304f",
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    button: { textTransform: "none", fontWeight: 600 },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { borderRadius: 10 } },
    },
    MuiToggleButton: {
      styleOverrides: { root: { padding: "6px 16px", minWidth: 52, textTransform: "none" } },
    },
    MuiToggleButtonGroup: {
      styleOverrides: { root: { display: "inline-flex" } },
    },
    MuiTextField: { defaultProps: { size: "small", fullWidth: true } },
    MuiOutlinedInput: {
      styleOverrides: { root: { backgroundColor: "#0d1425" } },
    },
    MuiAlert: {
      styleOverrides: { root: { borderRadius: 10 } },
    },
    MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
    MuiAppBar: { defaultProps: { color: "transparent" } },
    MuiTab: {
      styleOverrides: { root: { textTransform: "none", fontWeight: 600, fontSize: 14 } },
    },
    MuiChip: { styleOverrides: { root: { fontWeight: 600 } } },
    MuiLinearProgress: {
      styleOverrides: { root: { borderRadius: 999, backgroundColor: "#172138" } },
    },
    MuiTable: { defaultProps: { size: "small" } },
    MuiTableCell: {
      styleOverrides: {
        head: { color: "#94a2c2", fontWeight: 600, borderColor: "#24304f" },
        root: { borderColor: "#24304f" },
      },
    },
  },
});

export default theme;
