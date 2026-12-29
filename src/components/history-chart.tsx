"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMYT, indexDefinition } from "@/lib/domain";
import { levelWord, type LevelId } from "@/lib/levels";
import type { HistoryPoint } from "@/lib/types";
import { usePreferences } from "./preferences";

/** The axis ends at the next 50 above the highest value, and never below 100. */
const STEP = 50;
const LOWEST_TOP = 100;
const TICK = { fill: "var(--soft)", fontSize: "0.8125rem" };

type Box = Record<"x" | "y" | "width" | "height", number>;

/** Hourly values as a line over the colours of their levels. A missing value breaks the line. */
export function HistoryChart({
  points,
  scale,
  label,
  clock,
}: {
  points: HistoryPoint[];
  scale: string;
  /** Says in words what the picture shows. */
  label: string;
  /** Marks the time axis with hours instead of days. */
  clock: boolean;
}) {
  const { lang } = usePreferences();
  const { categories, limits, unit } = indexDefinition(scale);
  const values = points.flatMap(({ value }) => (value === null ? [] : [value]));
  const top = Math.max(LOWEST_TOP, Math.ceil(Math.max(0, ...values) / STEP) * STEP);
  const bands = categories
    .map(({ id }, index) => ({
      level: id as LevelId,
      from: index ? limits[index - 1] : 0,
      to: Math.min(limits[index], top),
    }))
    .filter(({ from }) => from < top);
  return (
    <>
      <div
        className="history-chart"
        data-testid="history-chart"
        data-point-count={points.length}
        data-gap-count={points.length - values.length}
        role="img"
        aria-label={label}
      >
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          {/* A picture, not a control: the table has every value for the keyboard. */}
          <LineChart
            data={points}
            margin={{ top: 12, right: 12, bottom: 0, left: 0 }}
            accessibilityLayer={false}
          >
            {bands.map(({ level, from, to }) => (
              <ReferenceArea
                key={level}
                y1={from}
                y2={to}
                shape={({ x, y, width, height }: Box) => (
                  <g data-level={level}>
                    <rect
                      {...{ x, y, width, height }}
                      style={{ fill: "var(--level)", fillOpacity: 0.22 }}
                    />
                  </g>
                )}
              />
            ))}
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis
              dataKey="observedAt"
              minTickGap={48}
              // Clear of the 0 beside it, also when the text is enlarged.
              tickMargin={8}
              height={36}
              tick={TICK}
              tickLine={false}
              axisLine={{ stroke: "var(--soft)" }}
              tickFormatter={(value: string) =>
                formatMYT(
                  value,
                  lang,
                  clock
                    ? { day: undefined, month: undefined, year: undefined }
                    : { year: undefined, hour: undefined, minute: undefined },
                )
              }
            />
            <YAxis
              domain={[0, top]}
              ticks={[0, ...bands.map(({ to }) => to)]}
              width="auto"
              tick={TICK}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              isAnimationActive={false}
              contentStyle={{
                background: "var(--tile)",
                border: "1px solid var(--soft)",
                borderRadius: 10,
                fontSize: "0.875rem",
              }}
              itemStyle={{ color: "var(--ink)" }}
              labelStyle={{ color: "var(--ink)" }}
              labelFormatter={(at) => `${formatMYT(String(at), lang)} MYT`}
              formatter={(value) => [`${value} ${unit}`, "Demo"]}
            />
            <Line
              type="linear"
              dataKey="value"
              stroke="var(--ink)"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 5, fill: "var(--ink)", stroke: "var(--tile)", strokeWidth: 2 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ul role="list" className="history-levels">
        {bands.map(({ level }) => (
          <li key={level} data-level={level}>
            <span className="tile-swatch" aria-hidden="true" />
            {levelWord(level, scale, lang)}
          </li>
        ))}
      </ul>
    </>
  );
}
