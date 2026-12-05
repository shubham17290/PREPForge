"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

export function accuracyColor(value: number): string {
  if (value >= 0.6) return "var(--success)";
  if (value >= 0.45) return "var(--warning)";
  return "var(--danger)";
}

export function accuracyToneClass(value: number): string {
  if (value >= 0.6) return "text-success";
  if (value >= 0.45) return "text-warning";
  return "text-danger";
}

export function AccuracyRing({
  value,
  size = 120,
  stroke = 10,
  label,
  sublabel,
  color,
  className,
}: {
  /** 0..1 */
  value: number;
  size?: number;
  stroke?: number;
  label?: string;
  sublabel?: string;
  color?: string;
  className?: string;
}) {
  const id = useId();
  const pct = Math.max(0, Math.min(1, value));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - pct);
  const strokeColor = color ?? accuracyColor(value);

  return (
    <div
      className={cn("relative inline-grid place-items-center", className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label ?? `${Math.round(pct * 100)}%`}${sublabel ? ` — ${sublabel}` : ""}`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <defs>
          <linearGradient id={`ring-${id}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={strokeColor} stopOpacity={0.65} />
            <stop offset="100%" stopColor={strokeColor} stopOpacity={1} />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgb(var(--surface-3-rgb))"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#ring-${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 800ms cubic-bezier(0.16, 1, 0.3, 1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-2xl font-bold tabular-nums tracking-tight text-ink">
          {label ?? `${Math.round(pct * 100)}%`}
        </span>
        {sublabel && <span className="mt-0.5 text-[10px] font-medium text-muted">{sublabel}</span>}
      </div>
    </div>
  );
}

export function TrendAreaChart({
  points,
  height = 200,
}: {
  points: ReadonlyArray<{ week: string; accuracy: number; attempts: number }>;
  height?: number;
}) {
  const id = useId();
  if (points.length === 0) return null;

  const W = 720;
  const H = height;
  const padX = 28;
  const padTop = 20;
  const padBottom = 30;
  const plotW = W - padX * 2;
  const plotH = H - padTop - padBottom;
  const step = points.length > 1 ? plotW / (points.length - 1) : 0;

  const coords = points.map((p, i) => ({
    x: points.length > 1 ? padX + i * step : W / 2,
    y: padTop + (1 - Math.max(0, Math.min(1, p.accuracy))) * plotH,
    ...p,
  }));

  const linePath = coords
    .map((c, i) => {
      if (i === 0) return `M ${c.x.toFixed(2)} ${c.y.toFixed(2)}`;
      const prev = coords[i - 1];
      const cx = (prev.x + c.x) / 2;
      return `C ${cx.toFixed(2)} ${prev.y.toFixed(2)}, ${cx.toFixed(2)} ${c.y.toFixed(2)}, ${c.x.toFixed(2)} ${c.y.toFixed(2)}`;
    })
    .join(" ");

  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(2)} ${(padTop + plotH).toFixed(2)} L ${coords[0].x.toFixed(2)} ${(padTop + plotH).toFixed(2)} Z`;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="min-w-[520px] w-full"
        role="img"
        aria-label="Weekly accuracy trend from oldest to newest"
      >
        <defs>
          <linearGradient id={`area-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgb(var(--primary-rgb))" stopOpacity={0.28} />
            <stop offset="100%" stopColor="rgb(var(--primary-rgb))" stopOpacity={0.01} />
          </linearGradient>
          <linearGradient id={`line-${id}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="rgb(var(--iris-rgb))" />
            <stop offset="100%" stopColor="rgb(var(--primary-rgb))" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((tick) => {
          const y = padTop + (1 - tick) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padX}
                x2={W - padX}
                y1={y}
                y2={y}
                stroke="rgb(var(--border-rgb) / 0.08)"
                strokeDasharray={tick === 0 ? undefined : "4 5"}
              />
              <text x={padX - 8} y={y + 3.5} textAnchor="end" fontSize={10} fill="rgb(var(--muted-rgb))">
                {Math.round(tick * 100)}%
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill={`url(#area-${id})`} />
        <path
          d={linePath}
          fill="none"
          stroke={`url(#line-${id})`}
          strokeWidth={2.5}
          strokeLinecap="round"
        />

        {coords.map((c) => (
          <g key={c.week} className="group cursor-default">
            <circle cx={c.x} cy={c.y} r={9} fill="transparent">
              <title>{`${c.week}: ${Math.round(c.accuracy * 100)}% accuracy · ${c.attempts} attempts`}</title>
            </circle>
            <circle
              cx={c.x}
              cy={c.y}
              r={4}
              fill="rgb(var(--surface-rgb))"
              stroke="rgb(var(--primary-rgb))"
              strokeWidth={2}
            />
            <text
              x={c.x}
              y={H - 8}
              textAnchor="middle"
              fontSize={10}
              fill="rgb(var(--muted-rgb))"
            >
              {c.week.slice(5)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
