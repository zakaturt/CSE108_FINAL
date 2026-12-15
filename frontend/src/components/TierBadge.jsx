import Chip from "@mui/material/Chip";
import HandymanIcon from "@mui/icons-material/Handyman";
import PestControlIcon from "@mui/icons-material/PestControl";
import SchoolIcon from "@mui/icons-material/School";
import TerminalIcon from "@mui/icons-material/Terminal";
import WorkspacePremiumIcon from "@mui/icons-material/WorkspacePremium";

/** Colour for each tier. */
export const TIER_COLOR = {
  "Syntax Novice": "#94a2c2",
  "Stack Tracer": "#5b8cff",
  "Bug Hunter": "#3ddc97",
  "Patch Master": "#b18cff",
  "Grand Debugger": "#ffc857",
};

/** Tiers from highest to lowest. */
export const TIER_ORDER = [
  "Grand Debugger",
  "Patch Master",
  "Bug Hunter",
  "Stack Tracer",
  "Syntax Novice",
];

export const TIER_RANGE = {
  "Grand Debugger": "180+",
  "Patch Master": "150–179",
  "Bug Hunter": "120–149",
  "Stack Tracer": "90–119",
  "Syntax Novice": "Under 90",
};

const TIER_ICON = {
  "Syntax Novice": SchoolIcon,
  "Stack Tracer": TerminalIcon,
  "Bug Hunter": PestControlIcon,
  "Patch Master": HandymanIcon,
  "Grand Debugger": WorkspacePremiumIcon,
};

export default function TierBadge({ tier, size = "small" }) {
  const name = TIER_COLOR[tier] ? tier : "Syntax Novice";
  const Icon = TIER_ICON[name];
  const color = TIER_COLOR[name];

  return (
    <Chip
      icon={<Icon />}
      label={name}
      size={size}
      variant="outlined"
      sx={{
        color,
        borderColor: `${color}66`,
        bgcolor: `${color}14`,
        fontWeight: 600,
        "& .MuiChip-icon": { color },
      }}
    />
  );
}
