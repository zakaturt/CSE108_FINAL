import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import LocalFireDepartmentIcon from "@mui/icons-material/LocalFireDepartment";
import TierBadge, { TIER_COLOR } from "./TierBadge.jsx";
import { signed } from "../format.js";

/** Rating, tier, change and win-streak chips. */
export default function EloBadge({ elo, tier, provisional, streak = 0, delta, compact }) {
  const color = TIER_COLOR[tier] || TIER_COLOR["Syntax Novice"];

  return (
    <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
      <Chip
        label={provisional ? `${elo} ?` : elo}
        size="small"
        variant="outlined"
        title={
          provisional
            ? "Provisional rating: fewer than 10 games played"
            : `Rating ${elo}`
        }
        sx={{
          color,
          borderColor: `${color}66`,
          fontWeight: 700,
          fontFamily: "ui-monospace, monospace",
        }}
      />
      {!compact ? <TierBadge tier={tier} /> : null}
      {typeof delta === "number" && delta !== 0 ? (
        <span className={`small ${delta > 0 ? "up" : "down"}`}>{signed(delta)}</span>
      ) : null}
      {streak >= 3 ? (
        <Chip
          icon={<LocalFireDepartmentIcon />}
          label={streak}
          size="small"
          color="warning"
          variant="outlined"
          title={`${streak} wins in a row`}
        />
      ) : null}
    </Stack>
  );
}
