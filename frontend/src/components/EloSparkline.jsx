import { signed } from "../format.js";

const WIDTH = 320;
const HEIGHT = 84;
const PAD = 6;

/** Rating after each of the last 15 matches. Oldest on the left. */
export default function EloSparkline({ matches = [] }) {
  const points = matches
    .slice(0, 15)
    .map((match) => Number(match.elo_after))
    .filter((value) => Number.isFinite(value))
    .reverse();

  if (points.length < 2) {
    return (
      <div className="sparkline empty">
        <p className="muted">
          {points.length === 1 ? "One match in the books — play another to draw the curve." : "No rated matches yet."}
        </p>
      </div>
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
    <div className="sparkline">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Rating over the last matches">
        <polygon className="spark-area" points={area} />
        <polyline className="spark-line" points={line} />
        {coords.map(([x, y], index) => (
          <circle key={index} className="spark-dot" cx={x} cy={y} r={index === coords.length - 1 ? 3.5 : 2} />
        ))}
      </svg>
      <div className="spark-meta">
        <span className="muted">
          {matches.length} recent result{matches.length === 1 ? "" : "s"}
        </span>
        <span className={trend >= 0 ? "up" : "down"}>{signed(trend)} over that run</span>
      </div>
    </div>
  );
}
