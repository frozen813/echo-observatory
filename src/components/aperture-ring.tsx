import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { APERTURE_STOPS } from "@/lib/sky/copy";

const MAX_SWEEP = Math.PI * 1.75;
const TICKS = 72;
const BLADES = 9;
const CENTER = 110;
const CHAMBER_R = 66;
const OUTER_BLADE_R = 76;

type ApertureRingProps = {
  value: number;
  label: string;
  onChange: (value: number) => void;
};

export function ApertureRing({ value, label, onChange }: ApertureRingProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const dir = event.deltaY > 0 ? 1 : -1;
      const step = event.shiftKey ? 0.01 : 0.028;
      onChangeRef.current(clamp(valueRef.current + dir * step));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  const ticks = Array.from({ length: TICKS }, (_, i) => {
    const cw = (i / TICKS) * Math.PI * 2;
    const isMajor = i % 9 === 0;
    const isMid = i % 3 === 0;
    const inner = isMajor ? 77.5 : isMid ? 81.5 : 84;
    const outer = isMajor ? 90.5 : 88.5;
    const active = cw <= value * MAX_SWEEP + 0.012;
    return { i, cw, isMajor, isMid, inner, outer, active };
  });

  // 9-blade optical iris diaphragm geometry (mathematically exact tangent blades)
  const irisR = 65 - value * 46; // 65 (wide open) -> 19 (narrowest)
  const halfAngle = Math.PI / BLADES;
  const bladeRot = value * 0.42;
  const bladeData = Array.from({ length: BLADES }, (_, i) => {
    const theta = (i / BLADES) * Math.PI * 2 + bladeRot;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const tx = -sinT;
    const ty = cosT;

    const p0x = CENTER + irisR * cosT;
    const p0y = CENTER + irisR * sinT;

    const h = irisR * Math.tan(halfAngle);
    const vx = p0x - tx * h;
    const vy = p0y - ty * h;

    const dOut = Math.sqrt(Math.max(1, OUTER_BLADE_R * OUTER_BLADE_R - irisR * irisR));
    const e1x = p0x + tx * dOut;
    const e1y = p0y + ty * dOut;

    const a1 = Math.atan2(e1y - CENTER, e1x - CENTER);
    const a2 = a1 - (Math.PI * 2) / BLADES;
    const e2x = CENTER + OUTER_BLADE_R * Math.cos(a2);
    const e2y = CENTER + OUTER_BLADE_R * Math.sin(a2);

    const path = `M ${n(vx)} ${n(vy)} L ${n(e1x)} ${n(e1y)} A ${OUTER_BLADE_R} ${OUTER_BLADE_R} 0 0 0 ${n(e2x)} ${n(e2y)} Z`;
    return { i, path, vx, vy, e1x, e1y };
  });

  const knobCw = value * MAX_SWEEP;
  const knob = polar(73.5, knobCw);
  const pointerOuter = polar(83, knobCw);
  const circ = 2 * Math.PI * 73.5;
  const dash = (MAX_SWEEP / (Math.PI * 2)) * circ * value;
  const bladeOpacity = value <= 0.01 ? 0 : Math.min(1, value * 4.5);

  function pointValue(clientX: number, clientY: number): number {
    const svg = svgRef.current;
    if (!svg) return valueRef.current;
    const rect = svg.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    let cw = Math.atan2(dx, -dy);
    if (cw < 0) cw += Math.PI * 2;
    if (cw > MAX_SWEEP) {
      const intoDead = cw - MAX_SWEEP;
      const back = Math.PI * 2 - cw;
      return intoDead < back ? 1 : 0;
    }
    return cw / MAX_SWEEP;
  }

  function begin(event: ReactPointerEvent<SVGPathElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    onChange(pointValue(event.clientX, event.clientY));
  }

  function move(event: ReactPointerEvent<SVGPathElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    onChange(pointValue(event.clientX, event.clientY));
  }

  function end(event: ReactPointerEvent<SVGPathElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  }

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 220 220"
      className="aperture pointer-events-none touch-none select-none"
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      aria-valuetext={label}
      tabIndex={0}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 0.02 : 0.055;
        if (event.key === "ArrowRight" || event.key === "ArrowUp") {
          event.preventDefault();
          onChange(clamp(value + step));
        } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
          event.preventDefault();
          onChange(clamp(value - step));
        } else if (event.key === "Home") {
          event.preventDefault();
          onChange(0);
        } else if (event.key === "End") {
          event.preventDefault();
          onChange(1);
        }
      }}
    >
      <defs>
        <clipPath id="iris-chamber-clip">
          <circle cx={CENTER} cy={CENTER} r={CHAMBER_R} />
        </clipPath>
        <radialGradient id="iris-blade-fill" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#091020" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#050811" stopOpacity="0.72" />
        </radialGradient>
      </defs>

      {/* Circular keyboard focus halo (replaces harsh rectangular outline) */}
      <circle
        className="aperture-focus-ring transition-opacity duration-200"
        cx={CENTER}
        cy={CENTER}
        r="107.5"
        fill="none"
        stroke="var(--color-amber)"
        strokeWidth="0.8"
        strokeDasharray="3 3"
        opacity="0"
      />

      {/* Outer machined housing rings */}
      <circle
        cx={CENTER}
        cy={CENTER}
        r="93.5"
        fill="none"
        stroke="var(--color-line)"
        strokeWidth="0.65"
        strokeOpacity="0.85"
      />
      <circle
        cx={CENTER}
        cy={CENTER}
        r={CHAMBER_R}
        fill="none"
        stroke="var(--color-line)"
        strokeWidth="0.65"
        strokeOpacity="0.95"
      />

      {/* Mechanical 9-blade optical iris diaphragm */}
      <g clipPath="url(#iris-chamber-clip)" opacity={n(bladeOpacity)}>
        {bladeData.map((blade) => (
          <path
            key={blade.i}
            d={blade.path}
            fill="url(#iris-blade-fill)"
            stroke="none"
          />
        ))}
        {bladeData.map((blade) => (
          <line
            key={`seam-${blade.i}`}
            x1={n(blade.vx)}
            y1={n(blade.vy)}
            x2={n(blade.e1x)}
            y2={n(blade.e1y)}
            stroke="var(--color-amber)"
            strokeOpacity={n(0.18 + value * 0.2)}
            strokeWidth="0.55"
          />
        ))}
      </g>

      {/* Inner clear aperture perimeter ring */}
      <circle
        cx={CENTER}
        cy={CENTER}
        r={n(Math.min(CHAMBER_R, irisR))}
        fill="none"
        stroke="var(--color-amber)"
        strokeOpacity={n(0.24 + value * 0.34)}
        strokeWidth="0.65"
      />

      {/* Whisper-faint cardinal optical reticle ticks inside chamber */}
      {[0, Math.PI * 0.5, Math.PI, Math.PI * 1.5].map((cw, idx) => {
        const a = polar(CHAMBER_R - 5.5, cw);
        const b = polar(CHAMBER_R - 1.5, cw);
        return (
          <line
            key={`cardinal-${idx}`}
            x1={n(a.x)}
            y1={n(a.y)}
            x2={n(b.x)}
            y2={n(b.y)}
            stroke="var(--color-mist)"
            strokeOpacity="0.24"
            strokeWidth="0.55"
          />
        );
      })}

      {/* Engraved vernier bezel ticks */}
      {ticks.map((tick) => {
        const a = polar(tick.inner, tick.cw);
        const b = polar(tick.outer, tick.cw);
        return (
          <line
            key={tick.i}
            x1={n(a.x)}
            y1={n(a.y)}
            x2={n(b.x)}
            y2={n(b.y)}
            stroke={tick.active ? "var(--color-amber)" : "var(--color-faint)"}
            strokeOpacity={tick.active ? (tick.isMajor ? 0.92 : 0.65) : tick.isMajor ? 0.55 : 0.3}
            strokeWidth={tick.isMajor ? 0.9 : 0.5}
          />
        );
      })}

      {/* Engraved f-stop numerals around outer barrel */}
      {APERTURE_STOPS.map((stop) => {
        const cw = stop.t * MAX_SWEEP;
        const pt = polar(100.5, cw);
        const passed = value >= stop.t - 0.015;
        return (
          <text
            key={stop.f}
            x={n(pt.x)}
            y={n(pt.y)}
            textAnchor="middle"
            dominantBaseline="central"
            fill={passed ? "var(--color-amber)" : "var(--color-faint)"}
            fillOpacity={passed ? 0.88 : 0.52}
            fontSize="5.4"
            fontFamily="var(--font-mono)"
            letterSpacing="0.02em"
          >
            {stop.f}
          </text>
        );
      })}

      {/* Active brass sweep arc */}
      <circle
        cx={CENTER}
        cy={CENTER}
        r="73.5"
        fill="none"
        stroke="var(--color-line)"
        strokeOpacity="0.55"
        strokeWidth="0.7"
      />
      <circle
        cx={CENTER}
        cy={CENTER}
        r="73.5"
        fill="none"
        stroke="var(--color-amber)"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeDasharray={`${n(dash)} ${n(circ)}`}
        transform={`rotate(-90 ${CENTER} ${CENTER})`}
      />

      {/* Tactile vernier index needle + brass knob */}
      <line
        x1={n(knob.x)}
        y1={n(knob.y)}
        x2={n(pointerOuter.x)}
        y2={n(pointerOuter.y)}
        stroke="var(--color-amber)"
        strokeOpacity="0.82"
        strokeWidth="0.85"
      />
      <circle
        cx={n(knob.x)}
        cy={n(knob.y)}
        r={dragging ? "4.2" : "3.5"}
        fill="var(--color-night)"
        stroke="var(--color-amber-bright)"
        strokeWidth="1.2"
      />

      {/* Annular drag hit-zone — leaves central iris open so inner stars stay interactive */}
      <path
        className={`pointer-events-auto ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
        d="M110 4 A106 106 0 1 1 109.9 4 Z M110 46 A64 64 0 1 0 110.1 46 Z"
        fill="var(--color-night)"
        fillOpacity="0.01"
        fillRule="evenodd"
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      />
    </svg>
  );
}

function polar(radius: number, cw: number) {
  return {
    x: CENTER + Math.sin(cw) * radius,
    y: CENTER - Math.cos(cw) * radius,
  };
}

function clamp(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function n(value: number): number {
  return Math.round(value * 100) / 100;
}
