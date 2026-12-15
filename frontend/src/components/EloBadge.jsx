import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import LocalFireDepartmentIcon from "@mui/icons-material/LocalFireDepartment";
import TierBadge, { TIER_COLOR } from "./TierBadge.jsx";
import { signed } from "../format.js";

/** Rating, tier, change and streak chips. */
export default function EloBadge({ elo, tier, provisional, streak = 0, delta, compact }) {
  const color = TIER_COLOR[tier] || TIER_COLOR["Syntax Novice"];

  return (
    <Stack direction="row" spacing={0.75} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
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
          fontVariantNumeric: "tabular-nums",
        }}
      />
      {!compact ? <TierBadge tier={tier} /> : null}
      {typeof delta === "number" && delta !== 0 ? (
        <Box
          component="span"
          sx={{
            fontSize: 13,
            fontWeight: 600,
            fontVariantNumeric: "tabular-nums",
            color: delta > 0 ? "success.main" : "error.main",
          }}
        >
          {signed(delta)}
        </Box>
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
