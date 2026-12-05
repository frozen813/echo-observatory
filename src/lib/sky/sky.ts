import type { StarKind } from "@/lib/sky/copy";

export type Role = "user" | "assistant" | "voice";
export type Tint = "amber" | "cold" | "white";
export type LayoutMode = "desktop" | "mobile";

export type Star = {
  id: number;
  text: string;
  role: Role;
  clusterId: number;
  clusterSize: number;
  dust: boolean;
  duplicate: boolean;
  kind: StarKind;
  salience: number;
  recency: number;
  recent: boolean;
  representative: boolean;
  repId: number;
  nx: number;
  ny: number;
  tint: Tint;
  magnitude: number;
};

export type SkyModel = {
  raw: string;
  stars: Star[];
  trimmed: boolean;
  /** Number of semantic clusters that contain at least 2 sentences. */
  clusterCount: number;
};

export type Appearance = {
  opacity: number;
  pull: number;
  kept: boolean;
};

export type Observation = {
  sourceChars: number;
  sourceTokens: number;
  keptChars: number;
  keptTokens: number;
  keptText: string;
  visible: number;
  keptCount: number;
  total: number;
  folded: number;
  clusterCount: number;
  retainedRatio: number;
  foldedByRep: Map<number, number>;
};

const MAX_SENTENCES = 400;
const CLUSTER_MIN = 0.2;
const DUP_MIN = 0.56;

const HAN_STOP = new Set(
  [..."的了是我你他她它在有和与或也就都而及把被这那吗呢吧啊很到说会要能可为来去上下中里还对就又让给从以并且非但所其及"].filter(
    (ch) => ch !== " ",
  ),
);

const EN_STOP = new Set(
  "a an the of to and or in on for with is are was were be been being it this that i you we they he she as at by from not no yes just so if but about into over after before out up down my your our their me them do did does will would can could should".split(
    " ",
  ),
);

const FILLERS = [
  "当然可以",
  "没问题",
  "我很高兴",
  "很高兴",
  "作为一个",
  "语言模型",
  "写作助手",
  "希望这对你有帮助",
  "希望对你有帮助",
  "希望这个版本",
  "如果你还有",
  "随时告诉我",
  "总结一下",
  "让我来",
  "我来帮你",
  "我理解你",
  "完全理解",
  "下面是一个版本",
  "以下是最终",
  "请告诉我",
  "我很乐意",
  "很好的方向",
  "按照你的要求",
  "不再添加",
  "不再询问",
  "如需",
  "收到",
  "明白了",
  "好的",
  "按你的意思",
  "去掉多余",
  "不再加收尾",
  "改短",
  "重新写一版",
  "我会避免",
  "帮你删掉",
  "不再复述",
  "帮你完成",
  "我不再",
  "当然",
  "of course",
  "no problem",
  "i'd be happy",
  "i would be happy",
  "as a language model",
  "as an ai",
  "as a writing assistant",
  "hope this helps",
  "hope that helps",
  "hope this version",
  "let me know",
  "feel free",
  "to summarize",
  "in summary",
  "great question",
  "absolutely",
  "certainly",
  "here's a version",
  "here is a version",
  "here is the final",
  "here's the trimmed",
  "final version",
  "happy to help",
  "i understand",
  "sounds good",
  "got it",
  "great details",
  "great direction",
  "i'll make it shorter",
  "i'll cut",
  "i won't add",
  "i won't ask",
  "i won't restate",
  "i'll remove",
  "i'll rewrite",
  "i will avoid",
  "i will focus",
  "let me write",
  "let me organize",
];

// Asymmetric, organic astronomical asterism curving gracefully above/around the aperture
const ARC_DESKTOP: Array<[number, number]> = [
  [0.31, 0.24],
  [0.41, 0.16],
  [0.53, 0.2],
  [0.64, 0.15],
  [0.75, 0.24],
  [0.83, 0.36],
  [0.77, 0.47],
  [0.68, 0.41],
];

const ARC_MOBILE: Array<[number, number]> = [
  [0.16, 0.29],
  [0.31, 0.23],
  [0.48, 0.28],
  [0.64, 0.22],
  [0.81, 0.29],
  [0.74, 0.4],
  [0.58, 0.37],
  [0.42, 0.42],
];

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export function countChars(text: string): number {
  let n = 0;
  for (const ch of text) {
    if (!/\s/u.test(ch)) n += 1;
  }
  return n;
}

/** Rough budget: CJK ≈ 1.5, Latin letters ≈ 4 per token, punctuation a little. */
export function estimateTokens(text: string): number {
  if (!text.trim()) return 0;
  let tokens = 0;
  for (const ch of text) {
    if (/\s/u.test(ch)) continue;
    if (/\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}/u.test(ch)) {
      tokens += 1.5;
    } else if (/[A-Za-z0-9]/.test(ch)) {
      tokens += 0.25;
    } else {
      tokens += 0.35;
    }
  }
  return Math.max(1, Math.round(tokens));
}

export function buildSky(raw: string, mode: LayoutMode): SkyModel {
  const parsed = parseSentences(raw);
  const trimmed = parsed.length > MAX_SENTENCES;
  const rows = trimmed
    ? [...parsed.slice(0, 48), ...parsed.slice(parsed.length - (MAX_SENTENCES - 48))]
    : parsed;

  const feats = rows.map((row) => features(row.text));
  const dup = markDuplicates(
    rows.map((row) => row.text),
    feats,
  );
  const fillerDust = rows.map((row) => isFillerDust(row.text));
  const clusterOf = clusterIds(
    rows.map((row) => row.text),
    feats,
    fillerDust,
  );

  const byClusterRaw = new Map<number, number[]>();
  clusterOf.forEach((cid, i) => {
    const list = byClusterRaw.get(cid);
    if (list) list.push(i);
    else byClusterRaw.set(cid, [i]);
  });

  // A duplicate in a multi-member substantive cluster acts as a faint cluster echo
  // that visibly glides into its representative when tightened; pure filler is stardust.
  const dust = rows.map((_, i) => {
    if (fillerDust[i]) return true;
    const members = byClusterRaw.get(clusterOf[i]) ?? [i];
    const hasSubstantivePeer = members.some((j) => j !== i && !fillerDust[j]);
    if (dup[i] && !hasSubstantivePeer) return true;
    return false;
  });

  const sizes = new Map<number, number>();
  for (const id of clusterOf) sizes.set(id, (sizes.get(id) ?? 0) + 1);
  const n = rows.length;
  const recentSet = recentIds(dust, dup);

  const draft: Star[] = rows.map((row, i) => {
    const recency = n <= 1 ? 1 : i / (n - 1);
    const cSize = sizes.get(clusterOf[i]) ?? 1;
    const salience = scoreSalience(row.text, dust[i], dup[i], cSize);
    return {
      id: i,
      text: row.text,
      role: row.role,
      clusterId: clusterOf[i],
      clusterSize: cSize,
      dust: dust[i],
      duplicate: dup[i],
      kind: "anchor",
      salience,
      recency,
      recent: recentSet.has(i),
      representative: false,
      repId: i,
      nx: 0.5,
      ny: 0.5,
      tint: "amber",
      magnitude: 0.5,
    };
  });

  const byCluster = new Map<number, Star[]>();
  for (const star of draft) {
    const list = byCluster.get(star.clusterId);
    if (list) list.push(star);
    else byCluster.set(star.clusterId, [star]);
  }

  let multiClusterCount = 0;
  for (const members of byCluster.values()) {
    let best = members[0];
    let bestScore = -Infinity;
    for (const star of members) {
      const score =
        (star.dust ? 0 : 2.2) +
        (star.duplicate ? -0.45 : 0.35) +
        star.recency * 1.6 +
        star.salience +
        (star.recent ? 1.2 : 0);
      if (score > bestScore) {
        best = star;
        bestScore = score;
      }
    }
    best.representative = true;
    for (const star of members) star.repId = best.id;
    const substantiveMembers = members.filter((s) => !s.dust);
    if (substantiveMembers.length >= 2) {
      multiClusterCount += 1;
    }
  }

  for (const star of draft) {
    const members = byCluster.get(star.clusterId) ?? [star];
    const substantiveCount = members.filter((s) => !s.dust).length;
    star.clusterSize = substantiveCount > 0 ? substantiveCount : members.length;

    if (star.dust) {
      star.kind = "dust";
      star.magnitude = 0.2 + 0.14 * Math.min(1, star.salience + 0.25);
      star.tint = "amber";
    } else if (star.recent) {
      star.kind = "recent";
      star.magnitude = (0.86 + 0.42 * star.salience) * (0.88 + 0.16 * star.recency) * 1.18;
      star.tint = "white";
    } else if (star.representative && substantiveCount >= 2) {
      star.kind = "cluster-rep";
      star.magnitude =
        (0.68 + 0.44 * star.salience + Math.min(0.26, (substantiveCount - 1) * 0.06)) *
        (0.82 + 0.18 * star.recency);
      star.tint = "amber";
    } else if (!star.representative) {
      star.kind = "cluster-echo";
      star.magnitude = star.duplicate
        ? 0.28 + 0.18 * star.salience
        : 0.42 + 0.28 * star.salience;
      star.tint = "amber";
    } else {
      star.kind = "anchor";
      star.magnitude = (0.52 + 0.42 * star.salience) * (0.8 + 0.2 * star.recency);
      star.tint = "amber";
    }
  }

  // Keep cool-white rare & precious (2-3 high-salience non-recent anchors, plus 1 recent star)
  const coldCandidates = draft
    .filter((star) => star.representative && !star.dust && !star.recent)
    .sort((a, b) => b.salience - a.salience);
  for (const star of coldCandidates.slice(0, 2)) star.tint = "cold";
  const recentStars = draft.filter((s) => s.recent);
  if (recentStars.length >= 4) {
    recentStars[1].tint = "cold";
  }

  placeStars(draft, byCluster, mode);

  return {
    raw,
    stars: draft,
    trimmed,
    clusterCount: multiClusterCount,
  };
}

export function appearance(star: Star, t: number): Appearance {
  const tt = clamp(t, 0, 1);

  // Strict lossless full-open aperture at rest
  if (tt <= 0.015) {
    if (star.dust) {
      return {
        opacity: 0.36 + 0.24 * Math.min(1, star.magnitude * 2.2),
        pull: 0,
        kept: true,
      };
    }
    if (!star.representative) {
      return {
        opacity: star.duplicate ? 0.44 + 0.24 * star.salience : 0.62 + 0.26 * star.salience,
        pull: 0,
        kept: true,
      };
    }
    if (star.recent) {
      return { opacity: 1, pull: 0, kept: true };
    }
    return { opacity: 0.66 + 0.32 * star.salience, pull: 0, kept: true };
  }

  // Phase 1: Boilerplate & filler stardust extinguishes first
  if (star.dust) {
    const fade = 1 - smoothstep(0.02, 0.28, tt);
    const opacity = fade * (0.36 + 0.24 * Math.min(1, star.magnitude * 2.2));
    return {
      opacity,
      pull: smoothstep(0.04, 0.28, tt) * 0.35,
      kept: fade > 0.55,
    };
  }

  // Phase 2: Cluster echoes glide along filaments into their primary star and merge
  if (!star.representative) {
    const start = star.duplicate ? 0.12 : 0.22;
    const end = star.duplicate ? 0.42 : 0.58;
    const pull = smoothstep(start, end, tt);
    const fade = 1 - smoothstep(start + 0.06, end, tt);
    const base = star.duplicate ? 0.44 + 0.24 * star.salience : 0.62 + 0.26 * star.salience;
    return {
      opacity: fade * base,
      pull,
      kept: pull < 0.68,
    };
  }

  // Phase 4: Brightest recent constellation holds up the shape even at narrowest stop
  if (star.recent) {
    const fade = 1 - smoothstep(0.95, 1, tt) * 0.05;
    return { opacity: fade, pull: 0, kept: true };
  }

  // Phase 3: Standalone & cluster representatives fade in order of salience
  const clusterBonus = star.kind === "cluster-rep" ? 0.14 : 0;
  const start = clamp(0.42 + 0.42 * star.salience + clusterBonus, 0.44, 0.88);
  const fade = 1 - smoothstep(start, Math.min(1, start + 0.14), tt);
  const opacity = fade * (0.62 + 0.36 * star.salience);
  return { opacity, pull: 0, kept: fade > 0.35 };
}

export function observe(model: SkyModel, t: number): Observation {
  const looks = model.stars.map((star) => appearance(star, t));
  const keptStars = model.stars.filter((_, i) => looks[i].kept);
  const allKept = model.stars.length === 0 || looks.every((look) => look.kept);
  const keptText = allKept ? model.raw : keptStars.map((star) => star.text).join("\n");

  const byCluster = new Map<number, number[]>();
  model.stars.forEach((star, i) => {
    const list = byCluster.get(star.clusterId);
    if (list) list.push(i);
    else byCluster.set(star.clusterId, [i]);
  });

  let folded = 0;
  const foldedByRep = new Map<number, number>();
  for (const indexes of byCluster.values()) {
    const content = indexes.filter((i) => !model.stars[i].dust);
    if (content.length < 2) continue;
    const droppedEchoes = content.filter(
      (i) => !model.stars[i].representative && !looks[i].kept,
    ).length;
    const repIndex = content.find((i) => model.stars[i].representative);
    if (repIndex !== undefined && droppedEchoes > 0) {
      foldedByRep.set(model.stars[repIndex].id, droppedEchoes);
    }
    const still = content.filter((i) => looks[i].kept).length;
    if (still <= 1) folded += 1;
  }

  const visible = looks.filter((look) => look.opacity > 0.06).length;
  const sourceChars = countChars(model.raw);
  const sourceTokens = estimateTokens(model.raw);
  const keptChars = countChars(keptText);
  const keptTokens = estimateTokens(keptText);
  const retainedRatio = sourceTokens > 0 ? clamp(keptTokens / sourceTokens, 0, 1) : 1;

  return {
    sourceChars,
    sourceTokens,
    keptChars,
    keptTokens,
    keptText,
    visible,
    keptCount: keptStars.length,
    total: model.stars.length,
    folded,
    clusterCount: model.clusterCount,
    retainedRatio,
    foldedByRep,
  };
}

function parseSentences(raw: string): Array<{ text: string; role: Role }> {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  let role: Role = "voice";
  const out: Array<{ text: string; role: Role }> = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || /^[-—_=*]{3,}$/.test(trimmed)) continue;
    const marked = trimmed.match(
      /^(?:\[[^\]]*\]\s*)?(用户|使用者|user|human|助手|助理|模型|assistant|ai|系统|system)\s*[:：]\s*([\s\S]*)$/i,
    );
    let body = trimmed;
    if (marked) {
      role = roleFrom(marked[1] ?? "");
      body = (marked[2] ?? "").trim();
    }
    if (!body) continue;
    for (const sentence of splitBody(body)) {
      out.push({ text: sentence, role });
    }
  }
  return out;
}

function roleFrom(label: string): Role {
  if (/user|human|用户|使用/i.test(label)) return "user";
  if (/system|系统/i.test(label)) return "voice";
  return "assistant";
}

function splitBody(body: string): string[] {
  const chars = [...body];
  const parts: string[] = [];
  let buf = "";
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i] ?? "";
    buf += ch;
    const next = chars[i + 1] ?? "";
    const prev = chars[i - 1] ?? "";
    const hanEnd = "。！？；".includes(ch);
    const enEnd =
      ".!?".includes(ch) &&
      !/\d/.test(prev) &&
      (next === "" || /\s/.test(next) || /[\p{Script=Han}]/u.test(next));
    const longClause = (ch === "，" || ch === ",") && [...buf].length >= 54;
    if (hanEnd || enEnd || longClause) {
      pushPart(parts, buf);
      buf = "";
    }
  }
  pushPart(parts, buf);
  return parts;
}

function pushPart(parts: string[], buf: string) {
  const trimmed = buf.trim().replace(/^[,，]\s*/, "");
  if (!trimmed) return;
  if ([...trimmed].length <= 1 && parts.length > 0) {
    parts[parts.length - 1] = `${parts[parts.length - 1]}${trimmed}`;
    return;
  }
  parts.push(trimmed);
}

function features(text: string): Set<string> {
  const set = new Set<string>();
  const han: string[] = [];
  for (const ch of text) {
    if (/\p{Script=Han}/u.test(ch) && !HAN_STOP.has(ch)) han.push(ch);
  }
  for (const ch of han) set.add(`c:${ch}`);
  for (let i = 0; i < han.length - 1; i += 1) set.add(`b:${han[i]}${han[i + 1]}`);
  const words = text.toLowerCase().match(/[a-z][a-z'-]{1,}/g) ?? [];
  for (const word of words) {
    if (!EN_STOP.has(word) && word.length > 2) set.add(`w:${word}`);
  }
  return set;
}

function compact(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  for (const item of small) if (large.has(item)) inter += 1;
  return inter / (a.size + b.size - inter);
}

function similarity(a: Set<string>, b: Set<string>, ta: string, tb: string): number {
  const score = jaccard(a, b);
  const na = compact(ta);
  const nb = compact(tb);
  if (na.length >= 8 && nb.length >= 8 && (na.includes(nb) || nb.includes(na))) {
    return Math.max(score, 0.92);
  }
  return score;
}

function markDuplicates(texts: string[], feats: Set<string>[]): boolean[] {
  const dup = texts.map(() => false);
  for (let i = 0; i < texts.length; i += 1) {
    for (let j = i + 1; j < texts.length; j += 1) {
      if (similarity(feats[i], feats[j], texts[i], texts[j]) >= DUP_MIN) {
        dup[i] = true;
        break;
      }
    }
  }
  return dup;
}

function fillerWeight(text: string): number {
  const lower = text.toLowerCase();
  let hits = 0;
  for (const part of FILLERS) {
    if (lower.includes(part)) hits += 1;
  }
  const len = compact(text).length;
  const glue =
    /^(好的|当然|明白了|总结一下|让我|我来|我理解|希望|如果|作为|收到|没问题|of course|sure\b|let me|i understand|to summarize|in summary|here'?s|hope\b|as a |feel free|got it|absolutely|certainly)/i.test(
      text.trim(),
    );
  let weight = 0;
  if (hits >= 2) weight = 0.94;
  else if (hits === 1 && len < 42) weight = 0.86;
  else if (hits === 1) weight = 0.48;
  if (glue && len < 34) weight = Math.max(weight, 0.9);
  else if (glue) weight = Math.max(weight, 0.56);
  if (len <= 6) weight = Math.max(weight, 0.84);
  return Math.min(1, weight);
}

function isFillerDust(text: string): boolean {
  if (compact(text).length <= 4) return true;
  return fillerWeight(text) >= 0.8;
}

function scoreSalience(text: string, dust: boolean, dup: boolean, clusterSize: number): number {
  const len = clamp(compact(text).length / 34, 0, 1);
  const filler = fillerWeight(text);
  const strength = clamp((clusterSize - 1) / 3, 0, 1);
  let score = 0.18 * len + 0.46 * strength + 0.36 * (1 - filler);
  if (dust) score *= 0.18;
  else if (dup) score *= 0.72;
  return clamp(score, 0, 1);
}

function clusterIds(texts: string[], feats: Set<string>[], fillerDust: boolean[]): number[] {
  const ids = texts.map(() => -1);
  const members: number[][] = [];
  for (let i = 0; i < texts.length; i += 1) {
    let best = -1;
    let bestScore = CLUSTER_MIN;
    for (let c = 0; c < members.length; c += 1) {
      const group = members[c];
      if (group.length >= 14) continue;
      // Avoid merging pure filler sentences into substantive clusters
      const groupIsFiller = group.every((idx) => fillerDust[idx]);
      if (fillerDust[i] !== groupIsFiller) continue;
      let local = 0;
      for (const j of group) {
        local = Math.max(local, similarity(feats[i], feats[j], texts[i], texts[j]));
      }
      if (local > bestScore) {
        best = c;
        bestScore = local;
      }
    }
    if (best === -1) {
      ids[i] = members.length;
      members.push([i]);
    } else {
      ids[i] = best;
      members[best].push(i);
    }
  }
  return ids;
}

function recentIds(dust: boolean[], dup: boolean[]): Set<number> {
  const content: number[] = [];
  for (let i = dust.length - 1; i >= 0 && content.length < 6; i -= 1) {
    if (!dust[i] && !dup[i]) content.push(i);
  }
  if (content.length < 4) {
    for (let i = dust.length - 1; i >= 0 && content.length < 6; i -= 1) {
      if (!dust[i] && !content.includes(i)) content.push(i);
    }
  }
  content.reverse();
  if (content.length >= 3) return new Set(content);
  const fallback: number[] = [];
  for (let i = Math.max(0, dust.length - 6); i < dust.length; i += 1) fallback.push(i);
  return new Set(fallback);
}

function placeStars(stars: Star[], byCluster: Map<number, Star[]>, mode: LayoutMode) {
  const arc = mode === "mobile" ? ARC_MOBILE : ARC_DESKTOP;
  const recent = stars.filter((star) => star.recent).sort((a, b) => a.id - b.id);
  const points = resample(arc, Math.max(recent.length, 1));
  recent.forEach((star, i) => {
    const point = points[Math.min(i, points.length - 1)] ?? [0.5, 0.3];
    star.nx = point[0];
    star.ny = point[1];
  });

  const taken = recent.map((star) => ({ x: star.nx, y: star.ny, pinned: true }));
  const rng = mulberry32(hashString(stars.map((star) => star.text).join("|") + mode));

  const clusterCenters = new Map<number, { x: number; y: number }>();
  const movableIds: number[] = [];
  let placed = 0;

  // Place multi-star clusters first so they claim the best prime celestial positions
  const orderedClusters = [...byCluster.entries()].sort((a, b) => {
    const aSub = a[1].filter((s) => !s.dust).length;
    const bSub = b[1].filter((s) => !s.dust).length;
    return bSub - aSub;
  });

  for (const [id, members] of orderedClusters) {
    const rep = members.find((star) => star.representative) ?? members[0];
    if (rep.recent) {
      clusterCenters.set(id, { x: rep.nx, y: rep.ny });
      continue;
    }
    const allDust = members.every((star) => star.dust);
    const center = allDust
      ? scatterDust(rng, mode, taken)
      : placeCluster(placed, rng, mode, taken);
    placed += 1;
    clusterCenters.set(id, center);
    taken.push({ x: center.x, y: center.y, pinned: allDust });
    if (!allDust) movableIds.push(id);
  }

  // Gentle repulsion relaxation among substantive cluster centers to guarantee clean spacing
  const minSep = mode === "mobile" ? 0.115 : 0.095;
  for (let pass = 0; pass < 14; pass += 1) {
    for (let i = 0; i < movableIds.length; i += 1) {
      const idA = movableIds[i];
      const a = clusterCenters.get(idA);
      if (!a) continue;
      let fx = 0;
      let fy = 0;
      for (const pt of recent) {
        const dx = a.x - pt.nx;
        const dy = a.y - pt.ny;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d < minSep * 1.15) {
          const push = (minSep * 1.15 - d) * 0.45;
          fx += (dx / d) * push;
          fy += (dy / d) * push;
        }
      }
      for (let j = 0; j < movableIds.length; j += 1) {
        if (i === j) continue;
        const b = clusterCenters.get(movableIds[j]);
        if (!b) continue;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d < minSep) {
          const push = (minSep - d) * 0.42;
          fx += (dx / d) * push;
          fy += (dy / d) * push;
        }
      }
      // On desktop, softly nudge substantive anchors away from the central aperture bezel
      if (mode === "desktop") {
        const dx = a.x - 0.5;
        const dy = a.y - 0.5;
        const ed = Math.hypot(dx * 1.48, dy * 1.0);
        if (ed < 0.245) {
          const angle = Math.atan2(dy, dx);
          const push = (0.245 - ed) * 0.55;
          fx += Math.cos(angle) * push;
          fy += Math.sin(angle) * push;
        }
      }
      const nx = clamp(a.x + fx, 0.06, 0.94);
      const ny = clamp(a.y + fy, mode === "mobile" ? 0.21 : 0.1, mode === "mobile" ? 0.72 : 0.87);
      if (!forbidden(nx, ny, mode, false)) {
        a.x = nx;
        a.y = ny;
      }
    }
  }

  // Assign coordinates to every star; cluster echoes orbit tightly around their cluster center
  for (const [, members] of byCluster) {
    const rep = members.find((s) => s.representative) ?? members[0];
    const center = clusterCenters.get(rep.clusterId) ?? { x: 0.5, y: 0.5 };
    if (!rep.recent) {
      rep.nx = center.x;
      rep.ny = center.y;
    }

    const echoes = members.filter((s) => s.id !== rep.id && !s.recent);
    echoes.forEach((star, idx) => {
      const baseAngle = (idx / Math.max(1, echoes.length)) * Math.PI * 2 + rng() * 0.75;
      const rad = star.dust
        ? 0.025 + rng() * 0.055
        : mode === "mobile"
          ? 0.024 + rng() * 0.032
          : 0.018 + rng() * 0.028;
      const sx = mode === "mobile" ? 1.15 : 0.85;
      const sy = mode === "mobile" ? 0.88 : 1.08;
      star.nx = clamp(center.x + Math.cos(baseAngle) * rad * sx, 0.04, 0.96);
      star.ny = clamp(
        center.y + Math.sin(baseAngle) * rad * sy,
        mode === "mobile" ? 0.2 : 0.08,
        mode === "mobile" ? 0.73 : 0.89,
      );
    });
  }
}

function placeCluster(
  index: number,
  rng: () => number,
  mode: LayoutMode,
  taken: Array<{ x: number; y: number }>,
): { x: number; y: number } {
  for (let attempt = 0; attempt < 36; attempt += 1) {
    const ang = index * GOLDEN + attempt * 0.43 + 0.65;
    if (mode === "desktop") {
      const rad = 0.27 + (index % 5) * 0.048 + attempt * 0.012;
      const x = clamp(0.5 + Math.cos(ang) * rad * 0.95, 0.06, 0.94);
      const y = clamp(0.52 + Math.sin(ang) * rad * 0.78, 0.12, 0.86);
      if (valid(x, y, mode, taken, 0.09, false)) return { x, y };
    } else {
      const rad = 0.14 + (index % 6) * 0.045 + attempt * 0.014;
      const x = clamp(0.5 + Math.cos(ang) * rad * 0.96, 0.08, 0.92);
      const y = clamp(0.49 + Math.sin(ang) * rad * 0.65, 0.22, 0.71);
      if (valid(x, y, mode, taken, 0.1, false)) return { x, y };
    }
  }
  return mode === "mobile"
    ? { x: clamp(0.14 + rng() * 0.72, 0.08, 0.92), y: clamp(0.32 + rng() * 0.36, 0.22, 0.71) }
    : { x: clamp(0.1 + rng() * 0.8, 0.06, 0.94), y: clamp(0.28 + rng() * 0.56, 0.14, 0.86) };
}

function scatterDust(
  rng: () => number,
  mode: LayoutMode,
  taken: Array<{ x: number; y: number }>,
): { x: number; y: number } {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const x = 0.06 + rng() * 0.88;
    const y = mode === "mobile" ? 0.24 + rng() * 0.47 : 0.14 + rng() * 0.73;
    if (valid(x, y, mode, taken, 0.045, true)) return { x, y };
  }
  return {
    x: 0.12 + rng() * 0.76,
    y: mode === "mobile" ? 0.48 + rng() * 0.2 : 0.54 + rng() * 0.28,
  };
}

function valid(
  x: number,
  y: number,
  mode: LayoutMode,
  taken: Array<{ x: number; y: number }>,
  minDist: number,
  isDustPoint: boolean,
): boolean {
  if (forbidden(x, y, mode, isDustPoint)) return false;
  for (const point of taken) {
    if (Math.hypot(point.x - x, point.y - y) < minDist) return false;
  }
  return true;
}

function forbidden(x: number, y: number, mode: LayoutMode, isDustPoint: boolean): boolean {
  if (x < 0.04 || x > 0.96 || y < 0.06 || y > 0.92) return true;
  if (mode === "mobile") {
    if (y < 0.21) return true;
    if (y > 0.73) return true;
    return false;
  }
  // Keep top-left title, top-right lang switch, bottom-right log, stop readout, and bottom footer clean
  if (x < 0.31 && y < 0.26) return true;
  if (x > 0.83 && y < 0.13) return true;
  if (x > 0.71 && y > 0.57) return true;
  if (x > 0.41 && x < 0.59 && y > 0.68 && y < 0.8) return true;
  if (y > 0.89) return true;

  // Keep substantive clusters off the central aperture bezel; allow delicate stardust near/inside eyepiece
  if (!isDustPoint) {
    const ed = Math.hypot((x - 0.5) * 1.48, (y - 0.5) * 1.0);
    if (ed < 0.235) return true;
  } else {
    // Keep stardust off the engraved brass tick ring itself (0.14..0.21), allowing a few inside center (<0.12)
    const ed = Math.hypot((x - 0.5) * 1.48, (y - 0.5) * 1.0);
    if (ed > 0.12 && ed < 0.215) return true;
  }

  return false;
}

function resample(points: Array<[number, number]>, n: number): Array<[number, number]> {
  if (n <= 0) return [];
  if (points.length === 0) return [[0.5, 0.24]];
  if (n === 1) return [points[Math.floor(points.length / 2)] ?? points[0]];
  if (n <= points.length) {
    const start = Math.floor((points.length - n) / 2);
    return points.slice(start, start + n);
  }
  const seg = [0];
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i][0] - points[i - 1][0];
    const dy = points[i][1] - points[i - 1][1];
    seg.push(seg[i - 1] + Math.hypot(dx, dy));
  }
  const total = seg[seg.length - 1] || 1;
  const out: Array<[number, number]> = [];
  for (let i = 0; i < n; i += 1) {
    const dist = (i / (n - 1)) * total;
    let j = 1;
    while (j < seg.length - 1 && seg[j] < dist) j += 1;
    const span = seg[j] - seg[j - 1] || 1;
    const u = (dist - seg[j - 1]) / span;
    const a = points[j - 1];
    const b = points[j];
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
  }
  return out;
}

function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
