export type Locale = "zh" | "en";

export type StarKind = "recent" | "cluster-rep" | "cluster-echo" | "anchor" | "dust";
export type StageKey = "open" | "dust" | "fold" | "shape" | "narrow";

export type Copy = {
  title: string;
  docTitle: string;
  subtitle: string;
  paste: string;
  pasteCue: string;
  openFile: string;
  langZh: string;
  langEn: string;
  logTitle: string;
  before: string;
  after: string;
  chars: string;
  tokensUnit: string;
  about: string;
  stars: string;
  clusters: (total: number, folded: number) => string;
  tokenPrefix: string;
  reveal: string;
  hide: string;
  copy: string;
  copied: string;
  residueTitle: string;
  residueSummary: (keptStars: number, totalStars: number, savedPct: number) => string;
  composerTitle: string;
  composerHint: string;
  placeholder: string;
  lay: string;
  restore: string;
  clear: string;
  close: string;
  drop: string;
  dropSub: string;
  empty: string;
  trimmed: (n: number) => string;
  stage: (key: StageKey) => string;
  fStop: (f: string) => string;
  aperture: string;
  apertureHint: string;
  slider: string;
  footer: string;
  role: (role: "user" | "assistant" | "voice") => string | null;
  kindLabel: (kind: StarKind, foldedCount: number, clusterSize: number) => string;
  sentence: (n: number) => string;
  pinnedHint: string;
};

const zh: Copy = {
  title: "残响天文台",
  docTitle: "残响天文台",
  subtitle: "每句话是一颗星。拧紧光圈，只留撑得起形状的部分。",
  paste: "放入文本",
  pasteCue: "可直接粘贴，或将文本拖入夜空",
  openFile: "读取本地文件",
  langZh: "中文",
  langEn: "EN",
  logTitle: "观测日志",
  before: "入夜前",
  after: "残响",
  chars: "字",
  tokensUnit: "tok",
  about: "token 按中英字符粗估，无后端处理",
  stars: "可见星",
  clusters: (total, folded) =>
    total === 0
      ? "暂无聚拢星团"
      : folded > 0
        ? `星团 ${total} · 已收拢 ${folded}`
        : `星团 ${total} · 尚未收拢`,
  tokenPrefix: "约",
  reveal: "查看残响",
  hide: "收起",
  copy: "抄下",
  copied: "已抄下",
  residueTitle: "留下的残响",
  residueSummary: (keptStars, totalStars, savedPct) =>
    savedPct > 0
      ? `留 ${keptStars} / ${totalStars} 句 · 省去约 ${savedPct}%`
      : `完整保留 ${keptStars} 句`,
  composerTitle: "观测文本",
  composerHint: "⌘/Ctrl + Enter 铺成夜空",
  placeholder: "粘贴一段很长的提示词，或一整段聊天记录。中英文都可以。",
  lay: "铺成夜空",
  restore: "还原示例",
  clear: "清空",
  close: "取消",
  drop: "松开，铺成夜空",
  dropSub: "支持纯文本、Markdown 或聊天记录",
  empty: "夜空还空着，粘贴或拖入一段话试试。",
  trimmed: (n) => `篇幅过长，仅观测其中 ${n} 句`,
  stage: (key) =>
    ({
      open: "全开",
      dust: "星尘先灭",
      fold: "星团收拢",
      shape: "只留骨架",
      narrow: "最窄光圈",
    })[key],
  fStop: (f) => `f / ${f}`,
  aperture: "光圈",
  apertureHint: "拖动光圈或滚动滚轮",
  slider: "光圈",
  footer: "这是一件关于上下文的小作品，非商业产品",
  role: (role) => (role === "user" ? "用户" : role === "assistant" ? "助手" : null),
  kindLabel: (kind, foldedCount, clusterSize) => {
    if (kind === "recent") {
      return foldedCount > 0 ? `近句星座 · 收拢 ${foldedCount + 1} 句` : "近句星座";
    }
    if (kind === "cluster-rep") {
      return foldedCount > 0
        ? `星团主星 · 已收拢 ${foldedCount + 1} 句`
        : `星团主星 · 聚 ${clusterSize} 句`;
    }
    if (kind === "cluster-echo") return "星团复述";
    if (kind === "dust") return "套话星尘";
    return "孤星";
  },
  sentence: (n) => `第 ${n} 句`,
  pinnedHint: "已定格 · Esc 取消",
};

const en: Copy = {
  title: "Echo Observatory",
  docTitle: "Echo Observatory",
  subtitle: "Each sentence is a star. Tighten the aperture until only the shape holds.",
  paste: "Place text",
  pasteCue: "Paste anywhere, or drop a text file onto the sky",
  openFile: "Open file",
  langZh: "中文",
  langEn: "EN",
  logTitle: "Field log",
  before: "Before",
  after: "Residue",
  chars: "chars",
  tokensUnit: "tok",
  about: "Tokens estimated locally by simple rules.",
  stars: "Stars",
  clusters: (total, folded) =>
    total === 0
      ? "No multi-star clusters"
      : folded > 0
        ? `${total} clusters · ${folded} folded`
        : `${total} clusters · open`,
  tokenPrefix: "~",
  reveal: "Read residue",
  hide: "Close",
  copy: "Copy",
  copied: "Copied",
  residueTitle: "Surviving residue",
  residueSummary: (keptStars, totalStars, savedPct) =>
    savedPct > 0
      ? `${keptStars} of ${totalStars} lines · ~${savedPct}% shed`
      : `All ${keptStars} lines intact`,
  composerTitle: "Observation text",
  composerHint: "Ctrl/⌘ + Enter to lay on sky",
  placeholder: "Paste a long prompt or a whole chat transcript. Chinese or English.",
  lay: "Lay on sky",
  restore: "Restore sample",
  clear: "Clear",
  close: "Cancel",
  drop: "Release onto the sky",
  dropSub: "Plain text, Markdown, or chat transcripts",
  empty: "The sky is empty. Paste or drop text to begin.",
  trimmed: (n) => `Too long — observing ${n} sentences`,
  stage: (key) =>
    ({
      open: "Wide open",
      dust: "Dust fading",
      fold: "Clusters folding",
      shape: "Skeleton only",
      narrow: "Narrowest",
    })[key],
  fStop: (f) => `f / ${f}`,
  aperture: "Aperture",
  apertureHint: "Drag ring or scroll to tighten",
  slider: "Aperture",
  footer: "A small piece about context — not a commercial product",
  role: (role) => (role === "user" ? "User" : role === "assistant" ? "Assistant" : null),
  kindLabel: (kind, foldedCount, clusterSize) => {
    if (kind === "recent") {
      return foldedCount > 0
        ? `Recent constellation · ${foldedCount + 1} folded`
        : "Recent constellation";
    }
    if (kind === "cluster-rep") {
      return foldedCount > 0
        ? `Cluster anchor · ${foldedCount + 1} folded`
        : `Cluster anchor · ${clusterSize} lines`;
    }
    if (kind === "cluster-echo") return "Cluster echo";
    if (kind === "dust") return "Filler stardust";
    return "Anchor star";
  },
  sentence: (n) => `Line ${n}`,
  pinnedHint: "Pinned · Esc to release",
};

export function getCopy(locale: Locale): Copy {
  return locale === "zh" ? zh : en;
}

export function stageKey(t: number): StageKey {
  if (t <= 0.02) return "open";
  if (t < 0.28) return "dust";
  if (t < 0.58) return "fold";
  if (t < 0.86) return "shape";
  return "narrow";
}

export const APERTURE_STOPS = [
  { t: 0, f: "1.4" },
  { t: 1 / 7, f: "2" },
  { t: 2 / 7, f: "2.8" },
  { t: 3 / 7, f: "4" },
  { t: 4 / 7, f: "5.6" },
  { t: 5 / 7, f: "8" },
  { t: 6 / 7, f: "11" },
  { t: 1, f: "16" },
] as const;

export function fNumber(t: number): string {
  let best: (typeof APERTURE_STOPS)[number] = APERTURE_STOPS[0];
  let bestD = Infinity;
  for (const stop of APERTURE_STOPS) {
    const d = Math.abs(stop.t - t);
    if (d < bestD) {
      best = stop;
      bestD = d;
    }
  }
  return best.f;
}

export function formatCount(n: number, locale: Locale): string {
  return new Intl.NumberFormat(locale === "zh" ? "zh-CN" : "en-US").format(n);
}
