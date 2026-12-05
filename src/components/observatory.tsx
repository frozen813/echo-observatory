import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { ApertureRing } from "@/components/aperture-ring";
import { SkyField, type StarPoint } from "@/components/sky-field";
import {
  APERTURE_STOPS,
  fNumber,
  formatCount,
  getCopy,
  stageKey,
  type Locale,
} from "@/lib/sky/copy";
import { SAMPLE_EN, SAMPLE_ZH } from "@/lib/sky/sample";
import { buildSky, countChars, estimateTokens, observe, type Star } from "@/lib/sky/sky";

export function Observatory() {
  const [locale, setLocale] = useState<Locale>("zh");
  const [source, setSource] = useState<"sample" | "custom">("sample");
  const [text, setText] = useState(SAMPLE_ZH);
  const [tightness, setTightness] = useState(0);
  const [hasTuned, setHasTuned] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [composer, setComposer] = useState(false);
  const [draft, setDraft] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [hover, setHover] = useState<StarPoint | null>(null);
  const [pinned, setPinned] = useState<StarPoint | null>(null);
  const [showResidue, setShowResidue] = useState(false);
  const [copied, setCopied] = useState(false);

  const mainRef = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const copyTimer = useRef(0);
  const composerRef = useRef(composer);
  const residueRef = useRef(showResidue);
  composerRef.current = composer;
  residueRef.current = showResidue;

  const copy = getCopy(locale);
  const isEn = locale === "en";

  const model = useMemo(
    () => buildSky(text, mobile ? "mobile" : "desktop"),
    [text, mobile],
  );
  const obs = useMemo(() => observe(model, tightness), [model, tightness]);

  const activePoint = pinned ?? hover;
  const activeStar = activePoint
    ? model.stars.find((star) => star.id === activePoint.id)
    : undefined;

  const stage = copy.stage(stageKey(tightness));
  const stop = copy.fStop(fNumber(tightness));
  const retainedPct = Math.round(obs.retainedRatio * 100);
  const savedPct = Math.max(0, 100 - retainedPct);

  const applyCustom = useCallback((next: string) => {
    const clean = next.replace(/^\uFEFF/, "").replace(/\0/g, "").trim();
    if ([...clean].length < 2) return;
    setText(clean.slice(0, 120_000));
    setSource("custom");
    setComposer(false);
    setShowResidue(false);
    setHover(null);
    setPinned(null);
    setCopied(false);
  }, []);

  const tighten = useCallback((value: number) => {
    const next = Math.min(1, Math.max(0, value));
    setTightness(next);
    if (next > 0.01) setHasTuned(true);
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const apply = () => setMobile(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("textarea, input")) return;
      const pasted = event.clipboardData?.getData("text/plain") ?? "";
      if (!pasted.trim()) return;
      event.preventDefault();
      applyCustom(pasted);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [applyCustom]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setComposer(false);
        setShowResidue(false);
        setPinned(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Gentle scroll-wheel tuning over the open desktop sky (paused when reading or pasting)
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (mobile || composerRef.current || residueRef.current) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest(".plate, textarea, pre")) return;
      event.preventDefault();
      const dir = event.deltaY > 0 ? 1 : -1;
      const step = event.shiftKey ? 0.01 : 0.025;
      setTightness((prev) => {
        const next = Math.min(1, Math.max(0, prev + dir * step));
        if (next > 0.01) setHasTuned(true);
        return next;
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [mobile]);

  function chooseLocale(next: Locale) {
    setLocale(next);
    const nextCopy = getCopy(next);
    document.documentElement.lang = next === "zh" ? "zh-CN" : "en";
    document.title = nextCopy.docTitle;
    if (source === "sample") {
      setText(next === "zh" ? SAMPLE_ZH : SAMPLE_EN);
      setHover(null);
      setPinned(null);
      setShowResidue(false);
    }
  }

  function openComposer() {
    setShowResidue(false);
    setDraft(source === "custom" ? text : "");
    setComposer(true);
  }

  function restoreSample() {
    setSource("sample");
    setText(locale === "zh" ? SAMPLE_ZH : SAMPLE_EN);
    setComposer(false);
    setShowResidue(false);
    setHover(null);
    setPinned(null);
    setCopied(false);
  }

  async function copyResidue() {
    if (!obs.keptText) return;
    try {
      await navigator.clipboard.writeText(obs.keptText);
      setCopied(true);
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  async function takeDrop(event: DragEvent) {
    event.preventDefault();
    dragDepth.current = 0;
    setDragOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      const slice = file.size > 800_000 ? file.slice(0, 800_000) : file;
      applyCustom(await slice.text());
      return;
    }
    applyCustom(event.dataTransfer.getData("text/plain"));
  }

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const slice = file.size > 800_000 ? file.slice(0, 800_000) : file;
    applyCustom(await slice.text());
  }

  function handleDraftKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      applyCustom(draft);
    }
  }

  const kicker = activeStar ? captionKicker(activeStar, obs.foldedByRep, copy) : "";
  const draftChars = useMemo(() => countChars(draft), [draft]);
  const draftTokens = useMemo(() => estimateTokens(draft), [draft]);

  // Compute safe desktop annotation coordinates that never clip outside viewport
  const readingStyle = useMemo(() => {
    if (!activePoint || mobile) return undefined;
    const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
    const vh = typeof window !== "undefined" ? window.innerHeight : 800;
    const boxW = 316;
    const preferRight = activePoint.x + 24 + boxW < vw - 24;
    const left = preferRight
      ? Math.max(20, activePoint.x + 22)
      : Math.max(20, activePoint.x - boxW - 22);
    const top = Math.min(Math.max(22, activePoint.y - 34), vh - 165);
    return { left, top };
  }, [activePoint, mobile]);

  return (
    <main
      ref={mainRef}
      className="relative h-dvh w-full overflow-hidden bg-night text-paper select-none"
      onDragEnter={(event) => {
        event.preventDefault();
        dragDepth.current += 1;
        setDragOver(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={() => {
        dragDepth.current -= 1;
        if (dragDepth.current <= 0) {
          dragDepth.current = 0;
          setDragOver(false);
        }
      }}
      onDrop={(event) => void takeDrop(event)}
    >
      <div className="sky-wash pointer-events-none absolute inset-0" />
      <div className="sky-vignette pointer-events-none absolute inset-0" />

      <SkyField
        stars={model.stars}
        tightness={tightness}
        activeId={activeStar ? activeStar.id : null}
        pinnedId={pinned ? pinned.id : null}
        onHover={(next) => {
          setHover((prev) => {
            if (!prev && !next) return prev;
            if (prev && next && prev.id === next.id) return prev;
            return next;
          });
        }}
        onSelect={(next) => {
          setPinned((prev) => {
            if (!next) return null;
            if (prev && prev.id === next.id) return null;
            return next;
          });
        }}
      />

      {/* Quiet observatory title — restrained instrument header, never a landing-page hero */}
      <header className="rise pointer-events-none absolute top-0 left-0 z-10 max-w-sm p-5 md:p-8">
        <div className="pointer-events-auto">
          <h1
            className={`font-serif text-title leading-title font-medium text-paper text-balance ${
              isEn ? "tracking-[0.04em]" : "tracking-[0.16em]"
            }`}
          >
            {copy.title}
          </h1>
          <p
            className={`mt-2.5 max-w-[23rem] font-serif text-quiet leading-relaxed text-mist text-pretty ${
              isEn ? "italic" : "not-italic"
            }`}
          >
            {model.stars.length === 0 ? copy.empty : copy.subtitle}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            <button type="button" className="quiet-trigger" onClick={openComposer}>
              <span className="text-amber/80" aria-hidden="true">
                +
              </span>
              <span>{copy.paste}</span>
            </button>
            {source === "custom" ? (
              <button type="button" className="quiet-btn text-faint" onClick={restoreSample}>
                {copy.restore}
              </button>
            ) : null}
          </div>
          {source === "sample" ? (
            <p className="mt-1.5 hidden font-sans text-micro text-faint/80 md:block">
              {copy.pasteCue}
            </p>
          ) : null}
        </div>
      </header>

      {/* Top-right bilingual toggle */}
      <nav
        aria-label="Language"
        className="rise absolute top-0 right-0 z-10 p-4 md:p-8"
      >
        <div className="flex items-center gap-1.5 font-sans text-quiet">
          <button
            type="button"
            className={`min-h-11 px-2 transition-colors duration-200 ${
              locale === "zh"
                ? "text-paper underline decoration-amber/70 decoration-1 underline-offset-8"
                : "text-faint hover:text-mist"
            }`}
            aria-pressed={locale === "zh"}
            onClick={() => chooseLocale("zh")}
          >
            {copy.langZh}
          </button>
          <span className="text-faint/60" aria-hidden="true">
            /
          </span>
          <button
            type="button"
            className={`min-h-11 px-2 transition-colors duration-200 ${
              locale === "en"
                ? "text-paper underline decoration-amber/70 decoration-1 underline-offset-8"
                : "text-faint hover:text-mist"
            }`}
            aria-pressed={locale === "en"}
            onClick={() => chooseLocale("en")}
          >
            {copy.langEn}
          </button>
        </div>
      </nav>

      {/* Center desktop mechanical telescope aperture ring */}
      <div className="pointer-events-none absolute top-1/2 left-1/2 z-10 hidden -translate-x-1/2 -translate-y-1/2 md:block">
        <div className="pointer-events-auto">
          <ApertureRing value={tightness} label={`${copy.aperture} ${stop}`} onChange={tighten} />
        </div>
      </div>
      <div className="stop-readout star-caption pointer-events-none absolute left-1/2 z-10 hidden -translate-x-1/2 text-center md:block">
        <p className="font-mono text-micro tracking-[0.16em] text-mist tabular-nums">
          <span className="text-amber/95">{stop}</span>
          <span className="px-2.5 text-faint">·</span>
          <span
            className={`font-serif tracking-[0.06em] text-paper/90 ${isEn ? "italic" : "not-italic"}`}
          >
            {stage}
          </span>
        </p>
        <p
          className={`mt-1.5 font-sans text-[0.65rem] tracking-[0.1em] text-faint transition-opacity duration-700 ${
            hasTuned ? "opacity-0" : "opacity-80"
          }`}
        >
          {copy.apertureHint}
        </p>
      </div>

      {/* Desktop star sentence reading plate (hover or click-to-pin) */}
      {activeStar && readingStyle && !mobile ? (
        <div
          className="star-reading plate-reveal pointer-events-none absolute z-20 w-[19.5rem] px-3.5 py-2.5"
          style={readingStyle}
        >
          <p className="font-sans text-[0.65rem] tracking-[0.12em] text-amber/90">{kicker}</p>
          <p
            className={`mt-1.5 font-serif text-[0.98rem] leading-caption text-paper ${
              isEn ? "italic" : "not-italic"
            }`}
          >
            {activeStar.text}
          </p>
          {pinned ? (
            <p className="mt-1.5 font-sans text-[0.625rem] tracking-[0.08em] text-faint">
              {copy.pinnedHint}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Desktop restrained corner observation log (non-SaaS archival ledger) */}
      <aside className="notes rise-late absolute right-7 bottom-10 z-10 hidden w-64 md:block">
        <Log
          copy={copy}
          isEn={isEn}
          beforeChars={formatCount(obs.sourceChars, locale)}
          afterChars={formatCount(obs.keptChars, locale)}
          beforeTokens={formatCount(obs.sourceTokens, locale)}
          afterTokens={formatCount(obs.keptTokens, locale)}
          retainedPct={retainedPct}
          stars={`${obs.total} → ${obs.visible}`}
          clusters={copy.clusters(obs.clusterCount, obs.folded)}
          trimmed={model.trimmed ? copy.trimmed(obs.total) : null}
          showResidue={showResidue}
          copied={copied}
          onToggle={() => {
            setComposer(false);
            setShowResidue((open) => !open);
          }}
          onCopy={() => void copyResidue()}
        />
      </aside>

      {/* Desktop tiny footer */}
      <footer className="pointer-events-none absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 font-sans text-[0.65rem] tracking-[0.06em] text-faint/80 md:block">
        {copy.footer}
      </footer>

      {/* Mobile bottom rangefinder slider dock */}
      <div
        className="mobile-dock absolute inset-x-0 bottom-0 z-10 px-4 pt-9 md:hidden"
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
      >
        {activeStar ? (
          <div className="star-reading mb-3 flex items-start justify-between gap-3 px-3 py-2">
            <div className="min-w-0">
              <p className="font-sans text-[0.625rem] tracking-[0.1em] text-amber/90">{kicker}</p>
              <p
                className={`mt-1 line-clamp-3 font-serif text-quiet leading-relaxed text-paper ${
                  isEn ? "italic" : "not-italic"
                }`}
              >
                {activeStar.text}
              </p>
            </div>
            <button
              type="button"
              className="shrink-0 px-1 text-mist"
              aria-label={copy.close}
              onClick={() => {
                setPinned(null);
                setHover(null);
              }}
            >
              ×
            </button>
          </div>
        ) : null}

        <div className="flex items-baseline justify-between gap-2">
          <p className="font-sans text-micro text-mist tabular-nums">
            <span className="text-paper/90">
              {formatCount(obs.sourceChars, locale)} → {formatCount(obs.keptChars, locale)}
            </span>{" "}
            {copy.chars}
            <span className="px-1.5 text-faint">·</span>
            {copy.tokenPrefix}
            {formatCount(obs.sourceTokens, locale)} → {formatCount(obs.keptTokens, locale)}{" "}
            {copy.tokensUnit}
          </p>
          <button
            type="button"
            className="shrink-0 font-sans text-micro tracking-[0.1em] text-amber/90"
            onClick={() => {
              setComposer(false);
              setShowResidue((open) => !open);
            }}
          >
            {showResidue ? copy.hide : copy.reveal}
          </button>
        </div>

        <label className="mt-2.5 block">
          <span className="flex items-baseline justify-between font-sans text-micro">
            <span>
              <span className="tracking-[0.12em] text-mist">{copy.slider}</span>
              <span className="ml-2.5 font-mono text-amber tabular-nums">{stop}</span>
              <span
                className={`ml-2 font-serif text-paper/85 ${isEn ? "italic" : "not-italic"}`}
              >
                {stage}
              </span>
            </span>
            <span className="font-mono text-[0.65rem] text-faint tabular-nums">
              {retainedPct}%
            </span>
          </span>

          {/* Rangefinder linear track with engraved f-stop ticks */}
          <span className="relative mt-0.5 block">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 right-2 left-2 h-px -translate-y-1/2 bg-line"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2 h-px -translate-y-1/2 bg-amber/85"
              style={{ width: `calc((100% - 1rem) * ${tightness})` }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-2 bottom-1 left-2 flex justify-between"
            >
              {APERTURE_STOPS.map((item) => (
                <span
                  key={item.f}
                  className={`h-1.5 w-px ${
                    tightness >= item.t - 0.01 ? "bg-amber/75" : "bg-faint/45"
                  }`}
                />
              ))}
            </span>
            <input
              className="lens-range"
              type="range"
              min={0}
              max={1000}
              value={Math.round(tightness * 1000)}
              aria-valuetext={`${stop} ${stage}`}
              aria-label={copy.slider}
              onChange={(event) => tighten(Number(event.target.value) / 1000)}
            />
          </span>
        </label>

        <p className="pt-0.5 pb-1 text-center font-sans text-[0.65rem] tracking-[0.04em] text-faint/80">
          {copy.footer}
        </p>
      </div>

      {/* Archival residue reading slip (desktop bottom-left opposite log; mobile above dock) */}
      {showResidue ? (
        <section
          aria-label={copy.residueTitle}
          className="plate plate-reveal absolute inset-x-3 bottom-36 z-30 flex max-h-[54dvh] flex-col p-5 md:inset-x-auto md:bottom-10 md:left-8 md:w-[25rem]"
        >
          <div className="flex items-baseline justify-between gap-3 border-b border-line pb-2.5">
            <h2
              className={`font-serif text-sm text-paper ${
                isEn ? "italic" : "not-italic tracking-[0.1em]"
              }`}
            >
              {copy.residueTitle}
            </h2>
            <span className="font-mono text-[0.65rem] text-mist tabular-nums">
              {copy.residueSummary(obs.keptCount, obs.total, savedPct)}
            </span>
          </div>
          <pre className="ink-scroll mt-3 flex-1 overflow-auto font-serif text-quiet leading-relaxed whitespace-pre-wrap text-paper/95 select-text">
            {obs.keptText || "—"}
          </pre>
          <div className="mt-3 flex items-center justify-between border-t border-line pt-2">
            <button
              type="button"
              className="quiet-btn"
              data-hot="true"
              onClick={() => void copyResidue()}
            >
              {copied ? copy.copied : copy.copy}
            </button>
            <button type="button" className="quiet-btn" onClick={() => setShowResidue(false)}>
              {copy.hide}
            </button>
          </div>
        </section>
      ) : null}

      {/* Archival text composer plate */}
      {composer ? (
        <section
          aria-label={copy.composerTitle}
          className="plate plate-reveal absolute inset-x-3 bottom-3 z-30 p-5 md:inset-x-auto md:bottom-8 md:left-8 md:w-[27rem]"
        >
          <div className="flex items-baseline justify-between gap-3 border-b border-line pb-2.5">
            <h2
              className={`font-serif text-sm text-paper ${
                isEn ? "italic" : "not-italic tracking-[0.1em]"
              }`}
            >
              {copy.composerTitle}
            </h2>
            <button
              type="button"
              className="font-sans text-micro tracking-[0.08em] text-mist transition-colors hover:text-amber"
              onClick={() => fileInputRef.current?.click()}
            >
              {copy.openFile}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.markdown,.log,.json,text/plain"
              className="hidden"
              onChange={(event) => void handleFileSelect(event)}
            />
          </div>

          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleDraftKeyDown}
            placeholder={copy.placeholder}
            className="ink-scroll mt-3 h-48 w-full resize-none bg-transparent font-serif text-[0.95rem] leading-relaxed text-paper select-text placeholder:text-faint focus:outline-none"
            autoFocus
          />

          <div className="mt-1 flex items-center justify-between text-[0.65rem] text-faint">
            <span className="font-mono tabular-nums">
              {draftChars > 0
                ? `${formatCount(draftChars, locale)} ${copy.chars} · ${copy.tokenPrefix}${formatCount(draftTokens, locale)} ${copy.tokensUnit}`
                : copy.composerHint}
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-y-1 border-t border-line pt-2">
            <div className="flex flex-wrap gap-x-5">
              <button
                type="button"
                className="quiet-btn"
                data-hot="true"
                onClick={() => applyCustom(draft)}
              >
                {copy.lay}
              </button>
              <button type="button" className="quiet-btn" onClick={restoreSample}>
                {copy.restore}
              </button>
              {draft.length > 0 ? (
                <button type="button" className="quiet-btn text-faint" onClick={() => setDraft("")}>
                  {copy.clear}
                </button>
              ) : null}
            </div>
            <button type="button" className="quiet-btn" onClick={() => setComposer(false)}>
              {copy.close}
            </button>
          </div>
        </section>
      ) : null}

      {/* Full-sky drop zone veil */}
      {dragOver ? (
        <div className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center bg-zenith/90">
          <div className="border border-amber/35 px-10 py-8 text-center">
            <p
              className={`font-serif text-2xl text-paper ${
                isEn ? "italic" : "not-italic tracking-[0.14em]"
              }`}
            >
              {copy.drop}
            </p>
            <p className="mt-2 font-sans text-micro tracking-[0.1em] text-mist">{copy.dropSub}</p>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function captionKicker(
  star: Star,
  foldedByRep: Map<number, number>,
  copy: ReturnType<typeof getCopy>,
): string {
  const foldedCount = star.representative ? (foldedByRep.get(star.id) ?? 0) : 0;
  const kind = copy.kindLabel(star.kind, foldedCount, star.clusterSize);
  const index = copy.sentence(star.id + 1);
  const role = copy.role(star.role);
  return role ? `${kind} · ${index} · ${role}` : `${kind} · ${index}`;
}

function Log({
  copy,
  isEn,
  beforeChars,
  afterChars,
  beforeTokens,
  afterTokens,
  retainedPct,
  stars,
  clusters,
  trimmed,
  showResidue,
  copied,
  onToggle,
  onCopy,
}: {
  copy: ReturnType<typeof getCopy>;
  isEn: boolean;
  beforeChars: string;
  afterChars: string;
  beforeTokens: string;
  afterTokens: string;
  retainedPct: number;
  stars: string;
  clusters: string;
  trimmed: string | null;
  showResidue: boolean;
  copied: boolean;
  onToggle: () => void;
  onCopy: () => void;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p
          className={`font-serif text-quiet text-mist ${
            isEn ? "italic" : "not-italic tracking-[0.12em]"
          }`}
        >
          {copy.logTitle}
        </p>
        <span className="font-mono text-micro text-amber/85 tabular-nums">{retainedPct}%</span>
      </div>

      {/* Hairline optical survival filament (1px line, never a SaaS progress bar) */}
      <div className="relative mt-2 h-px w-full bg-line">
        <div
          className="absolute inset-y-0 left-0 bg-amber/75 transition-all duration-500"
          style={{ width: `${retainedPct}%` }}
        />
      </div>

      <div className="mt-3.5 grid grid-cols-2 gap-x-5 gap-y-1">
        <p className="font-sans text-[0.65rem] tracking-[0.14em] text-faint">{copy.before}</p>
        <p className="font-sans text-[0.65rem] tracking-[0.14em] text-faint">{copy.after}</p>

        <p className="font-mono text-sm text-paper/85 tabular-nums">
          {beforeChars}
          <span className="ml-1 font-sans text-micro text-faint">{copy.chars}</span>
        </p>
        <p className="font-mono text-sm text-paper tabular-nums">
          {afterChars}
          <span className="ml-1 font-sans text-micro text-faint">{copy.chars}</span>
        </p>

        <p className="font-mono text-micro text-mist/90 tabular-nums">
          {copy.tokenPrefix}
          {beforeTokens} <span className="font-sans text-faint">{copy.tokensUnit}</span>
        </p>
        <p className="font-mono text-micro text-amber/90 tabular-nums">
          {copy.tokenPrefix}
          {afterTokens} <span className="font-sans text-faint">{copy.tokensUnit}</span>
        </p>
      </div>

      <div className="mt-3.5 space-y-1 border-t border-line/70 pt-3 font-sans text-micro text-mist">
        <p className="tabular-nums">
          {copy.stars} <span className="font-mono text-paper/90">{stars}</span>
        </p>
        <p>{clusters}</p>
        {trimmed ? <p className="text-faint">{trimmed}</p> : null}
      </div>

      <p className="mt-2.5 font-sans text-[0.65rem] text-faint/85">{copy.about}</p>

      <div className="mt-1 flex items-center gap-5">
        <button type="button" className="quiet-btn" onClick={onToggle}>
          {showResidue ? copy.hide : copy.reveal}
        </button>
        <button
          type="button"
          className="quiet-btn"
          data-hot={copied ? "true" : undefined}
          onClick={onCopy}
        >
          {copied ? copy.copied : copy.copy}
        </button>
      </div>
    </div>
  );
}
