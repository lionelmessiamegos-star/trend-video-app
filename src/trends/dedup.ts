const ARABIC_DIACRITICS = /[\u064B-\u065F\u0670\u0640]/g;

export function normalizeArabic(text: string): string {
  return text
    .replace(ARABIC_DIACRITICS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/گ/g, "ك")
    .replace(/ڤ/g, "ف");
}

/**
 * Converts Franco-Arabic and English-transliterated Arabic words into a common consonant/vowel skeleton
 * so "el ahly", "الأهلي", "al-ahly", "3amal el kahwa", "عمل القهوة" can be matched cleanly.
 */
export function toPhoneticSkeleton(raw: string): string {
  let s = normalizeArabic(raw.toLowerCase());
  s = s.replace(/[#@!؟?.,:;'"()\[\]{}\-_/\\]+/g, " ");

  // Remove definite article prefixes ("ال", "el ", "al ", "el-", "al-")
  s = s.replace(/(?:^|\s)(?:ال|el\s+|al\s+|el(?=[a-z0-9])|al(?=[a-z0-9]))/g, " ");

  // Franco-Arabic numbers -> phonetic equivalents
  s = s
    .replace(/3/g, "a")
    .replace(/7/g, "h")
    .replace(/5/g, "kh")
    .replace(/2/g, "a")
    .replace(/8/g, "k")
    .replace(/9/g, "s")
    .replace(/6/g, "t")
    .replace(/4/g, "sh");

  // Multi-char Latin digraphs -> unified phonetic ascii
  s = s
    .replace(/kh/g, "x")
    .replace(/sh/g, "c")
    .replace(/ch/g, "c")
    .replace(/gh/g, "g")
    .replace(/th/g, "t")
    .replace(/dh/g, "d")
    .replace(/q/g, "k")
    .replace(/oo|ou|u|w/g, "o")
    .replace(/ee|ei|i|y/g, "i")
    .replace(/aa|ae|e/g, "a");

  // Map Arabic letters to the same phonetic ascii space (Egyptian-friendly)
  const arMap: Record<string, string> = {
    ا: "a",
    ب: "b",
    ت: "t",
    ث: "t",
    ج: "g",
    ح: "h",
    خ: "x",
    د: "d",
    ذ: "d",
    ر: "r",
    ز: "z",
    س: "s",
    ش: "c",
    ص: "s",
    ض: "d",
    ط: "t",
    ظ: "z",
    ع: "a",
    غ: "g",
    ف: "f",
    ق: "k",
    ك: "k",
    ل: "l",
    م: "m",
    ن: "n",
    ه: "h",
    و: "o",
    ي: "i",
  };

  let out = "";
  for (const ch of s) {
    if (arMap[ch]) {
      out += arMap[ch];
    } else if (/[a-z0-9\s]/.test(ch)) {
      out += ch;
    }
  }

  // Collapse repeated adjacent letters and drop short internal vowels in long words
  return out
    .replace(/(.)\1+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildCanonicalKey(title: string): string {
  const norm = normalizeArabic(title.toLowerCase())
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return norm || toPhoneticSkeleton(title);
}

function tokenSet(str: string): Set<string> {
  return new Set(
    str
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2)
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) {
    if (b.has(x)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function diceBigrams(a: string, b: string): number {
  const cleanA = a.replace(/\s+/g, "");
  const cleanB = b.replace(/\s+/g, "");
  if (cleanA.length < 2 || cleanB.length < 2) return cleanA === cleanB ? 1 : 0;
  const mapA = new Map<string, number>();
  for (let i = 0; i < cleanA.length - 1; i++) {
    const bg = cleanA.slice(i, i + 2);
    mapA.set(bg, (mapA.get(bg) ?? 0) + 1);
  }
  let matches = 0;
  for (let i = 0; i < cleanB.length - 1; i++) {
    const bg = cleanB.slice(i, i + 2);
    const count = mapA.get(bg) ?? 0;
    if (count > 0) {
      matches += 1;
      mapA.set(bg, count - 1);
    }
  }
  return (2 * matches) / (cleanA.length - 1 + (cleanB.length - 1));
}

function stripMedialVowels(skel: string): string {
  return skel
    .split(/\s+/)
    .map((tok) => (tok.length <= 2 ? tok : tok[0] + tok.slice(1).replace(/[aio]/g, "")))
    .join(" ");
}

export function areTrendsDuplicate(titleA: string, titleB: string): boolean {
  const keyA = buildCanonicalKey(titleA);
  const keyB = buildCanonicalKey(titleB);
  if (keyA && keyA === keyB) return true;

  const skelA = toPhoneticSkeleton(titleA);
  const skelB = toPhoneticSkeleton(titleB);
  if (skelA && skelA === skelB) return true;

  const consA = stripMedialVowels(skelA);
  const consB = stripMedialVowels(skelB);
  if (consA.length >= 4 && consA === consB) return true;

  const tokenSim = jaccard(tokenSet(keyA), tokenSet(keyB));
  if (tokenSim >= 0.72) return true;

  const skelTokenSim = jaccard(tokenSet(skelA), tokenSet(skelB));
  if (skelTokenSim >= 0.72) return true;

  if (consA.length >= 5 && consB.length >= 5) {
    const bigramSim = diceBigrams(consA, consB);
    if (bigramSim >= 0.78) return true;
  }

  return false;
}
