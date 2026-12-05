import { useEffect, useRef } from "react";
import { appearance, type Star, type Tint } from "@/lib/sky/sky";

export type StarPoint = {
  id: number;
  x: number;
  y: number;
};

type SkyFieldProps = {
  stars: Star[];
  tightness: number;
  activeId: number | null;
  pinnedId: number | null;
  onHover: (point: StarPoint | null) => void;
  onSelect: (point: StarPoint | null) => void;
};

type Rgb = [number, number, number];

type LiveStar = {
  x: number;
  y: number;
  opacity: number;
  r: number;
  pull: number;
  pulsed: boolean;
  ready: boolean;
};

type StarNodes = {
  halo: SVGCircleElement;
  core: SVGCircleElement;
  spikeH: SVGRectElement;
  spikeV: SVGRectElement;
};

type Ripple = {
  x: number;
  y: number;
  start: number;
  duration: number;
  maxR: number;
};

const NS = "http://www.w3.org/2000/svg";
const FALLBACK = {
  amber: [230, 179, 106] as Rgb,
  amberBright: [248, 223, 178] as Rgb,
  cold: [215, 230, 247] as Rgb,
  white: [252, 245, 232] as Rgb,
};

const HALO_URL: Record<Tint, string> = {
  amber: "url(#star-halo-amber)",
  cold: "url(#star-halo-cold)",
  white: "url(#star-halo-white)",
};

const SPIKE_H_URL: Record<Tint, string> = {
  amber: "url(#spike-h-amber)",
  cold: "url(#spike-h-cold)",
  white: "url(#spike-h-white)",
};

const SPIKE_V_URL: Record<Tint, string> = {
  amber: "url(#spike-v-amber)",
  cold: "url(#spike-v-cold)",
  white: "url(#spike-v-white)",
};

export function SkyField({
  stars,
  tightness,
  activeId,
  pinnedId,
  onHover,
  onSelect,
}: SkyFieldProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const starsRef = useRef(stars);
  const tightRef = useRef(tightness);
  const activeRef = useRef(activeId);
  const pinnedRef = useRef(pinnedId);
  const hoverRef = useRef(onHover);
  const selectRef = useRef(onSelect);

  starsRef.current = stars;
  tightRef.current = tightness;
  activeRef.current = activeId;
  pinnedRef.current = pinnedId;
  hoverRef.current = onHover;
  selectRef.current = onSelect;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const colors = readColors();
    const coreColorOf: Record<Tint, Rgb> = {
      amber: colors.amberBright,
      cold: [244, 250, 255],
      white: colors.white,
    };

    const chartGroup = document.createElementNS(NS, "g");
    const fixedGroup = document.createElementNS(NS, "g");
    const veilGroup = document.createElementNS(NS, "g");
    const lineGroup = document.createElementNS(NS, "g");
    const rippleGroup = document.createElementNS(NS, "g");
    const starGroup = document.createElementNS(NS, "g");
    const reticleGroup = document.createElementNS(NS, "g");
    svg.append(chartGroup, fixedGroup, veilGroup, lineGroup, rippleGroup, starGroup, reticleGroup);

    // Build reticle elements once
    const reticleCircle = document.createElementNS(NS, "circle");
    reticleCircle.setAttribute("fill", "none");
    reticleCircle.setAttribute("stroke", rgba(colors.amber, 0.58));
    reticleCircle.setAttribute("stroke-width", "0.7");
    reticleCircle.setAttribute("stroke-dasharray", "3 3");
    reticleGroup.appendChild(reticleCircle);

    const reticleTicks: SVGLineElement[] = [];
    for (let i = 0; i < 4; i += 1) {
      const tick = document.createElementNS(NS, "line");
      tick.setAttribute("stroke", rgba(colors.amber, 0.78));
      tick.setAttribute("stroke-width", "0.75");
      tick.setAttribute("stroke-linecap", "round");
      reticleGroup.appendChild(tick);
      reticleTicks.push(tick);
    }
    reticleGroup.setAttribute("opacity", "0");

    // Static deep-field background stars (completely still — zero drifting particles)
    const FIXED_COUNT = 115;
    const fixedSpecs: Array<{ rx: number; ry: number; r: number; cold: boolean; alpha: number }> =
      [];
    const rng = mulberry32(0x51a7c3);
    for (let i = 0; i < FIXED_COUNT; i += 1) {
      const rx = rng();
      const ry = rng() * 0.94;
      const cold = rng() > 0.8;
      const r = rng() > 0.92 ? 0.95 : rng() > 0.65 ? 0.62 : 0.4;
      const alpha = 0.06 + rng() * 0.22;
      fixedSpecs.push({ rx, ry, r, cold, alpha });
    }
    const fixedDots = fixedSpecs.map((spec) => {
      const dot = document.createElementNS(NS, "circle");
      dot.setAttribute("r", String(spec.r));
      dot.setAttribute("fill", rgba(spec.cold ? colors.cold : colors.amber, spec.alpha));
      fixedGroup.appendChild(dot);
      return dot;
    });

    // Subtle celestial chart declination arcs (purely quiet optical reference lines)
    const arcPaths = [0, 1, 2].map(() => {
      const path = document.createElementNS(NS, "path");
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", "rgba(182, 202, 232, 0.035)");
      path.setAttribute("stroke-width", "0.65");
      chartGroup.appendChild(path);
      return path;
    });

    const layoutBackdrop = () => {
      const w = svg.clientWidth || 1;
      const h = svg.clientHeight || 1;
      fixedDots.forEach((dot, i) => {
        const spec = fixedSpecs[i];
        dot.setAttribute("cx", String(round1(spec.rx * w)));
        dot.setAttribute("cy", String(round1(spec.ry * h)));
      });
      // Three faint celestial declination curves sweeping gently across the dome
      const cx = w * 0.5;
      const poleY = h * 1.48;
      const radii = [h * 0.88, h * 1.18, h * 1.46];
      arcPaths.forEach((path, idx) => {
        const r = radii[idx];
        const x1 = cx - r * 0.72;
        const x2 = cx + r * 0.72;
        const yEnd = poleY - Math.sqrt(Math.max(1, r * r - (r * 0.72) ** 2));
        path.setAttribute(
          "d",
          `M ${round1(x1)} ${round1(yEnd)} A ${round1(r)} ${round1(r)} 0 0 1 ${round1(x2)} ${round1(yEnd)}`,
        );
      });
    };
    layoutBackdrop();
    const observer = new ResizeObserver(layoutBackdrop);
    observer.observe(svg);

    const nodes = new Map<number, StarNodes>();
    const veilPool: SVGCircleElement[] = [];
    const linePool: SVGLineElement[] = [];
    const ripplePool: SVGCircleElement[] = [];
    const ripples: Ripple[] = [];
    const live = new Map<number, LiveStar>();
    const hits: Array<{ id: number; x: number; y: number; hit: number }> = [];
    let signature = "";
    let last = performance.now();
    let running = true;
    let raf = 0;

    const ensureStar = (id: number): StarNodes => {
      const existing = nodes.get(id);
      if (existing) return existing;
      const halo = document.createElementNS(NS, "circle");
      const spikeH = document.createElementNS(NS, "rect");
      const spikeV = document.createElementNS(NS, "rect");
      const core = document.createElementNS(NS, "circle");
      starGroup.append(halo, spikeH, spikeV, core);
      const made = { halo, core, spikeH, spikeV };
      nodes.set(id, made);
      return made;
    };

    const frame = (now: number) => {
      if (!running) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const w = svg.clientWidth || 1;
      const h = svg.clientHeight || 1;
      const list = starsRef.current;
      const sig = `${list.length}:${list[0]?.text ?? ""}:${list.at(-1)?.text ?? ""}:${list[0]?.nx ?? 0}:${Math.round(w)}:${Math.round(h)}`;
      if (sig !== signature) {
        signature = sig;
        live.clear();
        ripples.length = 0;
      }

      const byId = new Map(list.map((star) => [star.id, star]));
      const seen = new Set<number>();
      const t = tightRef.current;
      // Slow, exact optical lens damping — no jitter, no floating particles
      const tau = reduce ? 0.0001 : 0.44;
      const k = 1 - Math.exp(-dt / tau);
      const scale = Math.max(0.88, Math.min(1.24, Math.min(w, h) / 820));
      hits.length = 0;

      const activeIdNow = activeRef.current;
      const pinnedIdNow = pinnedRef.current;
      const activeStar = activeIdNow !== null ? byId.get(activeIdNow) : undefined;
      const activeCluster = activeStar ? activeStar.clusterId : -1;

      type Drawn = {
        star: Star;
        x: number;
        y: number;
        opacity: number;
        r: number;
        pull: number;
      };
      const drawn: Drawn[] = [];
      const drawnById = new Map<number, Drawn>();

      for (const star of list) {
        seen.add(star.id);
        const look = appearance(star, t);
        const own = project(star.nx, star.ny, w, h);
        const rep = byId.get(star.repId) ?? star;
        const repPt = project(rep.nx, rep.ny, w, h);
        const tx = own.x + (repPt.x - own.x) * look.pull;
        const ty = own.y + (repPt.y - own.y) * look.pull;
        const baseR = starRadius(star, scale);

        let node = live.get(star.id);
        if (!node || !node.ready) {
          node = {
            x: tx,
            y: ty,
            opacity: look.opacity,
            r: baseR,
            pull: look.pull,
            pulsed: look.pull >= 0.78,
            ready: true,
          };
          live.set(star.id, node);
        } else if (reduce) {
          node.x = tx;
          node.y = ty;
          node.opacity = look.opacity;
          node.r = baseR;
          node.pull = look.pull;
          node.pulsed = look.pull >= 0.78;
        } else {
          node.x += (tx - node.x) * k;
          node.y += (ty - node.y) * k;
          node.opacity += (look.opacity - node.opacity) * k;
          node.r += (baseR - node.r) * k;
          const prevPull = node.pull;
          node.pull += (look.pull - node.pull) * k;

          // Trigger a quiet "afterglow" ripple when a cluster echo finishes folding into its anchor
          if (
            !star.dust &&
            !star.representative &&
            !node.pulsed &&
            prevPull < 0.76 &&
            node.pull >= 0.76
          ) {
            node.pulsed = true;
            if (ripples.length < 18) {
              ripples.push({
                x: repPt.x,
                y: repPt.y,
                start: now,
                duration: 1350,
                maxR: 22 * scale,
              });
            }
          } else if (node.pull < 0.45) {
            node.pulsed = false;
          }
        }

        const el = ensureStar(star.id);
        const inActiveCluster = activeCluster !== -1 && star.clusterId === activeCluster;
        const isActiveStar = activeIdNow === star.id;

        if (node.opacity < 0.02) {
          el.halo.setAttribute("opacity", "0");
          el.core.setAttribute("opacity", "0");
          el.spikeH.setAttribute("opacity", "0");
          el.spikeV.setAttribute("opacity", "0");
          continue;
        }

        const boost = isActiveStar ? 1.24 : inActiveCluster ? 1.15 : 1;
        const opacity = Math.min(1, node.opacity * boost);
        const item: Drawn = { star, x: node.x, y: node.y, opacity, r: node.r, pull: node.pull };
        drawn.push(item);
        drawnById.set(star.id, item);
        hits.push({ id: star.id, x: node.x, y: node.y, hit: Math.max(15, node.r + 12) });

        // 1) Multi-stop soft radial optical halo (no flat edges)
        const haloMult = star.dust
          ? 3.8
          : star.recent
            ? 9.2
            : star.kind === "cluster-rep"
              ? 7.8
              : 6.4;
        const haloR = node.r * haloMult * (isActiveStar ? 1.2 : 1);
        const haloOpacity = star.dust ? opacity * 0.55 : opacity * (star.recent ? 0.92 : 0.78);
        el.halo.setAttribute("cx", String(round1(node.x)));
        el.halo.setAttribute("cy", String(round1(node.y)));
        el.halo.setAttribute("r", String(round1(haloR)));
        el.halo.setAttribute("fill", HALO_URL[star.tint]);
        el.halo.setAttribute("opacity", String(round3(haloOpacity)));

        // 2) Crisp pinpoint stellar core
        const coreR = star.dust ? Math.max(0.55, node.r * 0.72) : Math.max(0.95, node.r * 0.92);
        el.core.setAttribute("cx", String(round1(node.x)));
        el.core.setAttribute("cy", String(round1(node.y)));
        el.core.setAttribute("r", String(round2(coreR)));
        el.core.setAttribute("fill", rgba(coreColorOf[star.tint], Math.min(1, opacity * 1.05)));
        el.core.setAttribute("opacity", "1");

        // 3) Tapered optical diffraction spikes on brightest recent constellation & rare cool stars
        const showSpikes =
          (star.recent && opacity > 0.55) ||
          (star.tint === "cold" && star.representative && opacity > 0.55);
        if (showSpikes) {
          const span = node.r * (star.recent ? 11.5 : 8.5);
          const thickness = star.recent ? 1.05 : 0.85;
          const spikeAlpha = opacity * (star.recent ? 0.62 : 0.36);

          el.spikeH.setAttribute("x", String(round1(node.x - span)));
          el.spikeH.setAttribute("y", String(round1(node.y - thickness / 2)));
          el.spikeH.setAttribute("width", String(round1(span * 2)));
          el.spikeH.setAttribute("height", String(thickness));
          el.spikeH.setAttribute("fill", SPIKE_H_URL[star.tint]);
          el.spikeH.setAttribute("opacity", String(round3(spikeAlpha)));

          el.spikeV.setAttribute("x", String(round1(node.x - thickness / 2)));
          el.spikeV.setAttribute("y", String(round1(node.y - span)));
          el.spikeV.setAttribute("width", String(thickness));
          el.spikeV.setAttribute("height", String(round1(span * 2)));
          el.spikeV.setAttribute("fill", SPIKE_V_URL[star.tint]);
          el.spikeV.setAttribute("opacity", String(round3(spikeAlpha)));
        } else {
          el.spikeH.setAttribute("opacity", "0");
          el.spikeV.setAttribute("opacity", "0");
        }
      }

      // Clean up removed star nodes
      for (const [id, el] of nodes) {
        if (seen.has(id)) continue;
        el.halo.remove();
        el.core.remove();
        el.spikeH.remove();
        el.spikeV.remove();
        nodes.delete(id);
        live.delete(id);
      }

      // Subtle atmospheric nebula veils behind genuine multi-star clusters
      const veils: Array<{ x: number; y: number; r: number; alpha: number }> = [];
      for (const item of drawn) {
        if (!item.star.representative || item.star.dust || item.star.clusterSize < 2) continue;
        const sizeBoost = Math.min(1.5, 0.85 + item.star.clusterSize * 0.14);
        const contracted = 1 - smoothstep(0.18, 0.62, t) * 0.42;
        const r = 38 * scale * sizeBoost * contracted;
        const highlight = activeCluster === item.star.clusterId ? 1.45 : 1;
        const alpha = item.opacity * (1 - smoothstep(0.25, 0.72, t) * 0.55) * highlight;
        if (alpha > 0.05) veils.push({ x: item.x, y: item.y, r, alpha });
      }
      while (veilPool.length < veils.length) {
        const circle = document.createElementNS(NS, "circle");
        circle.setAttribute("fill", "url(#cluster-veil)");
        veilGroup.appendChild(circle);
        veilPool.push(circle);
      }
      veilPool.forEach((circle, idx) => {
        const v = veils[idx];
        if (!v) {
          circle.setAttribute("opacity", "0");
          return;
        }
        circle.setAttribute("cx", String(round1(v.x)));
        circle.setAttribute("cy", String(round1(v.y)));
        circle.setAttribute("r", String(round1(v.r)));
        circle.setAttribute("opacity", String(round3(Math.min(1, v.alpha))));
      });

      // Constellation lines + cluster echo filaments (trimmed away from star cores)
      const segments: Array<{
        x1: number;
        y1: number;
        x2: number;
        y2: number;
        alpha: number;
        width: number;
        color: Rgb;
        dashed: boolean;
      }> = [];

      const recentDrawn = drawn
        .filter((item) => item.star.recent)
        .sort((a, b) => a.star.id - b.star.id);
      for (let i = 1; i < recentDrawn.length; i += 1) {
        const a = recentDrawn[i - 1];
        const b = recentDrawn[i];
        const trimmed = trimSegment(a.x, a.y, b.x, b.y, 7.5 * scale);
        if (!trimmed) continue;
        const alpha = Math.min(a.opacity, b.opacity) * 0.36;
        if (alpha > 0.03) {
          segments.push({
            ...trimmed,
            alpha,
            width: 0.75,
            color: colors.amberBright,
            dashed: false,
          });
        }
      }

      for (const item of drawn) {
        if (item.star.representative || item.star.dust) continue;
        const repDraw = drawnById.get(item.star.repId);
        if (!repDraw) continue;
        const trimmed = trimSegment(item.x, item.y, repDraw.x, repDraw.y, 5.5 * scale);
        if (!trimmed) continue;
        const highlighted = activeCluster === item.star.clusterId;
        const baseAlpha = Math.min(item.opacity, repDraw.opacity) * (highlighted ? 0.56 : 0.24);
        if (baseAlpha > 0.03) {
          segments.push({
            ...trimmed,
            alpha: baseAlpha,
            width: highlighted ? 0.75 : 0.55,
            color: colors.amber,
            dashed: !highlighted && item.star.duplicate,
          });
        }
      }

      while (linePool.length < segments.length) {
        const line = document.createElementNS(NS, "line");
        line.setAttribute("stroke-linecap", "round");
        lineGroup.appendChild(line);
        linePool.push(line);
      }
      linePool.forEach((line, index) => {
        const seg = segments[index];
        if (!seg) {
          line.setAttribute("opacity", "0");
          return;
        }
        line.setAttribute("x1", String(round1(seg.x1)));
        line.setAttribute("y1", String(round1(seg.y1)));
        line.setAttribute("x2", String(round1(seg.x2)));
        line.setAttribute("y2", String(round1(seg.y2)));
        line.setAttribute("stroke", rgba(seg.color, seg.alpha));
        line.setAttribute("stroke-width", String(seg.width));
        if (seg.dashed) line.setAttribute("stroke-dasharray", "2 3.5");
        else line.removeAttribute("stroke-dasharray");
        line.setAttribute("opacity", "1");
      });

      // Quiet expanding afterglow ripples when cluster echoes merge
      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        if (now - ripples[i].start >= ripples[i].duration) {
          ripples.splice(i, 1);
        }
      }
      while (ripplePool.length < ripples.length) {
        const ring = document.createElementNS(NS, "circle");
        ring.setAttribute("fill", "none");
        ring.setAttribute("stroke-width", "0.75");
        rippleGroup.appendChild(ring);
        ripplePool.push(ring);
      }
      ripplePool.forEach((ring, idx) => {
        const rp = ripples[idx];
        if (!rp) {
          ring.setAttribute("opacity", "0");
          return;
        }
        const u = Math.min(1, Math.max(0, (now - rp.start) / rp.duration));
        const eased = 1 - (1 - u) ** 3;
        const r = 3.5 + eased * rp.maxR;
        const alpha = (1 - u) ** 2 * 0.42;
        ring.setAttribute("cx", String(round1(rp.x)));
        ring.setAttribute("cy", String(round1(rp.y)));
        ring.setAttribute("r", String(round1(r)));
        ring.setAttribute("stroke", rgba(colors.amber, alpha));
        ring.setAttribute("opacity", "1");
      });

      // Optical targeting reticle on hovered or pinned star
      const targetDraw = activeIdNow !== null ? drawnById.get(activeIdNow) : undefined;
      if (targetDraw) {
        const rr = Math.max(12, targetDraw.r * 2.4 + 9);
        const rx = targetDraw.x;
        const ry = targetDraw.y;
        const isPinned = pinnedIdNow === targetDraw.star.id;
        reticleCircle.setAttribute("cx", String(round1(rx)));
        reticleCircle.setAttribute("cy", String(round1(ry)));
        reticleCircle.setAttribute("r", String(round1(rr)));
        reticleCircle.setAttribute(
          "stroke",
          rgba(colors.amber, isPinned ? 0.72 : 0.44),
        );
        if (isPinned) reticleCircle.removeAttribute("stroke-dasharray");
        else reticleCircle.setAttribute("stroke-dasharray", "3 3");

        const inner = rr + 2.5;
        const outer = rr + 6.5;
        const dirs: Array<[number, number]> = [
          [0, -1],
          [1, 0],
          [0, 1],
          [-1, 0],
        ];
        dirs.forEach(([dx, dy], i) => {
          const tk = reticleTicks[i];
          tk.setAttribute("x1", String(round1(rx + dx * inner)));
          tk.setAttribute("y1", String(round1(ry + dy * inner)));
          tk.setAttribute("x2", String(round1(rx + dx * outer)));
          tk.setAttribute("y2", String(round1(ry + dy * outer)));
        });
        reticleGroup.setAttribute("opacity", isPinned ? "0.95" : "0.75");
      } else {
        reticleGroup.setAttribute("opacity", "0");
      }

      raf = requestAnimationFrame(frame);
    };

    const locate = (clientX: number, clientY: number): StarPoint | null => {
      const rect = svg.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      let best: { id: number; x: number; y: number; d: number } | null = null;
      for (const hit of hits) {
        const d = Math.hypot(hit.x - x, hit.y - y);
        if (d <= hit.hit && (!best || d < best.d)) best = { id: hit.id, x: hit.x, y: hit.y, d };
      }
      return best ? { id: best.id, x: best.x, y: best.y } : null;
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      hoverRef.current(locate(event.clientX, event.clientY));
    };
    const onDown = (event: PointerEvent) => {
      const found = locate(event.clientX, event.clientY);
      selectRef.current(found);
      if (event.pointerType === "touch") {
        hoverRef.current(found);
      }
    };
    const onLeave = () => hoverRef.current(null);

    svg.addEventListener("pointermove", onMove);
    svg.addEventListener("pointerdown", onDown);
    svg.addEventListener("pointerleave", onLeave);
    raf = requestAnimationFrame(frame);

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      observer.disconnect();
      svg.removeEventListener("pointermove", onMove);
      svg.removeEventListener("pointerdown", onDown);
      svg.removeEventListener("pointerleave", onLeave);
      chartGroup.remove();
      fixedGroup.remove();
      veilGroup.remove();
      lineGroup.remove();
      rippleGroup.remove();
      starGroup.remove();
      reticleGroup.remove();
    };
  }, []);

  return (
    <svg
      ref={svgRef}
      className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="star-halo-amber" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff4dc" stopOpacity="0.96" />
          <stop offset="10%" stopColor="#f0c47a" stopOpacity="0.56" />
          <stop offset="28%" stopColor="#d19046" stopOpacity="0.19" />
          <stop offset="56%" stopColor="#8d5b24" stopOpacity="0.042" />
          <stop offset="100%" stopColor="#8d5b24" stopOpacity="0" />
        </radialGradient>

        <radialGradient id="star-halo-white" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fffcf5" stopOpacity="1" />
          <stop offset="11%" stopColor="#f7e8ce" stopOpacity="0.64" />
          <stop offset="28%" stopColor="#dcbe92" stopOpacity="0.21" />
          <stop offset="56%" stopColor="#8f7e68" stopOpacity="0.042" />
          <stop offset="100%" stopColor="#8f7e68" stopOpacity="0" />
        </radialGradient>

        <radialGradient id="star-halo-cold" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f7fbff" stopOpacity="1" />
          <stop offset="11%" stopColor="#d4e6fa" stopOpacity="0.62" />
          <stop offset="28%" stopColor="#82aadb" stopOpacity="0.2" />
          <stop offset="56%" stopColor="#3c5e8a" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#3c5e8a" stopOpacity="0" />
        </radialGradient>

        <radialGradient id="cluster-veil" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#dfa95d" stopOpacity="0.11" />
          <stop offset="44%" stopColor="#4c6998" stopOpacity="0.032" />
          <stop offset="100%" stopColor="#0f182c" stopOpacity="0" />
        </radialGradient>

        <linearGradient id="spike-h-white" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#fff7e8" stopOpacity="0" />
          <stop offset="42%" stopColor="#f6e3c2" stopOpacity="0.34" />
          <stop offset="50%" stopColor="#fffdf8" stopOpacity="0.92" />
          <stop offset="58%" stopColor="#f6e3c2" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#fff7e8" stopOpacity="0" />
        </linearGradient>

        <linearGradient id="spike-v-white" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fff7e8" stopOpacity="0" />
          <stop offset="42%" stopColor="#f6e3c2" stopOpacity="0.34" />
          <stop offset="50%" stopColor="#fffdf8" stopOpacity="0.92" />
          <stop offset="58%" stopColor="#f6e3c2" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#fff7e8" stopOpacity="0" />
        </linearGradient>

        <linearGradient id="spike-h-cold" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#d7e6f7" stopOpacity="0" />
          <stop offset="42%" stopColor="#c4dcf6" stopOpacity="0.34" />
          <stop offset="50%" stopColor="#f5faff" stopOpacity="0.9" />
          <stop offset="58%" stopColor="#c4dcf6" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#d7e6f7" stopOpacity="0" />
        </linearGradient>

        <linearGradient id="spike-v-cold" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#d7e6f7" stopOpacity="0" />
          <stop offset="42%" stopColor="#c4dcf6" stopOpacity="0.34" />
          <stop offset="50%" stopColor="#f5faff" stopOpacity="0.9" />
          <stop offset="58%" stopColor="#c4dcf6" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#d7e6f7" stopOpacity="0" />
        </linearGradient>

        <linearGradient id="spike-h-amber" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#e6b36a" stopOpacity="0" />
          <stop offset="42%" stopColor="#e6b36a" stopOpacity="0.3" />
          <stop offset="50%" stopColor="#fff0d1" stopOpacity="0.82" />
          <stop offset="58%" stopColor="#e6b36a" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#e6b36a" stopOpacity="0" />
        </linearGradient>

        <linearGradient id="spike-v-amber" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#e6b36a" stopOpacity="0" />
          <stop offset="42%" stopColor="#e6b36a" stopOpacity="0.3" />
          <stop offset="50%" stopColor="#fff0d1" stopOpacity="0.82" />
          <stop offset="58%" stopColor="#e6b36a" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#e6b36a" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function starRadius(star: Star, scale: number): number {
  if (star.dust) return (0.85 + star.magnitude * 1.15) * scale;
  if (star.recent) return (1.85 + star.magnitude * 1.15) * scale;
  if (star.kind === "cluster-rep") return (1.5 + star.magnitude * 1.15) * scale;
  if (star.kind === "cluster-echo") return (1.05 + star.magnitude * 1.1) * scale;
  return (1.3 + star.magnitude * 1.1) * scale;
}

function trimSegment(x1: number, y1: number, x2: number, y2: number, gap: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist <= gap * 2.2) return null;
  const ux = dx / dist;
  const uy = dy / dist;
  return {
    x1: x1 + ux * gap,
    y1: y1 + uy * gap,
    x2: x2 - ux * gap,
    y2: y2 - uy * gap,
  };
}

function project(nx: number, ny: number, w: number, h: number) {
  const padX = Math.max(18, w * 0.042);
  const padY = Math.max(14, h * 0.048);
  return {
    x: padX + nx * (w - padX * 2),
    y: padY + ny * (h - padY * 2),
  };
}

function readColors() {
  const style = getComputedStyle(document.documentElement);
  return {
    amber: hex(style.getPropertyValue("--color-amber"), FALLBACK.amber),
    amberBright: hex(style.getPropertyValue("--color-amber-bright"), FALLBACK.amberBright),
    cold: hex(style.getPropertyValue("--color-cold"), FALLBACK.cold),
    white: FALLBACK.white,
  };
}

function hex(raw: string, fallback: Rgb): Rgb {
  const value = raw.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(value)) return fallback;
  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
  ];
}

function rgba(color: Rgb, alpha: number): string {
  return `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${round3(alpha)})`;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
