import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { signed } from "../format.js";
import { COLORS } from "../theme.js";

const WIDTH = 900;
const HEIGHT = 150;
const PAD = 12;

/** Rating for the last matches, oldest on the left. */
export default function EloSparkline({ matches = [] }) {
  const points = matches
    .slice(0, 15)
    .map((match) => Number(match.elo_after))
    .filter((value) => Number.isFinite(value))
    .reverse();

  if (points.length < 2) {
    return (
      <Box sx={{ py: 1.5 }}>
        <Typography variant="body2" color="text.secondary">
          {points.length === 1
            ? "One match in the books — play another to draw the curve."
            : "No rated matches yet."}
        </Typography>
      </Box>
    );
  }

  const low = Math.min(...points);
  const high = Math.max(...points);
  const span = high - low || 1;
  const stepX = (WIDTH - PAD * 2) / (points.length - 1);

  const coords = points.map((value, index) => {
    const x = PAD + index * stepX;
    const y = HEIGHT - PAD - ((value - low) / span) * (HEIGHT - PAD * 2);
    return [x, y];
  });

  const line = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${PAD},${HEIGHT - PAD} ${line} ${WIDTH - PAD},${HEIGHT - PAD}`;
  const trend = points[points.length - 1] - points[0];

  return (
    <Box>
      <Box
        component="svg"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Rating over the last matches"
        sx={{ width: "100%", height: "auto", display: "block" }}
      >
        <polygon fill="rgba(91, 140, 255, 0.14)" points={area} />
        <polyline
          fill="none"
          stroke={COLORS.accent}
          strokeWidth="2.4"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={line}
        />
        {coords.map(([x, y], index) => (
          <circle
            key={index}
            cx={x}
            cy={y}
            r={index === coords.length - 1 ? 4 : 2.5}
            fill="#cddaff"
          />
        ))}
      </Box>
      <Stack
        direction="row"
        spacing={1.5}
        sx={{ justifyContent: "space-between", mt: 0.5 }}
      >
        <Typography variant="caption" color="text.secondary">
          {matches.length} recent result{matches.length === 1 ? "" : "s"}
        </Typography>
        <Typography
          variant="caption"
          sx={{ color: trend >= 0 ? "success.main" : "error.main", fontWeight: 600 }}
        >
          {signed(trend)} over that run
        </Typography>
      </Stack>
    </Box>
  );
}
