/**
 * GTA coarse-area gazetteer. Areas only — never precise addresses.
 * `region` groups neighbourhoods so "Markham" matches "Unionville", etc.
 */
export interface Area {
  id: string;
  en: string;
  zh: string;
  aliases: string[];
  region: string;
}

export const AREAS: Area[] = [
  { id: "toronto", en: "Toronto", zh: "多伦多", aliases: ["downtown", "市中心", "dt", "多伦多市区", "tor"], region: "toronto" },
  { id: "north-york", en: "North York", zh: "北约克", aliases: ["northyork", "北约"], region: "toronto" },
  { id: "scarborough", en: "Scarborough", zh: "士嘉堡", aliases: ["士家堡", "scarb"], region: "toronto" },
  { id: "etobicoke", en: "Etobicoke", zh: "怡陶碧谷", aliases: [], region: "toronto" },
  { id: "markham", en: "Markham", zh: "万锦", aliases: ["unionville", "万锦市", "马克姆"], region: "york" },
  { id: "richmond-hill", en: "Richmond Hill", zh: "列治文山", aliases: ["richmondhill", "列治文", "rh"], region: "york" },
  { id: "vaughan", en: "Vaughan", zh: "旺市", aliases: [], region: "york" },
  { id: "mississauga", en: "Mississauga", zh: "密西沙加", aliases: ["密市", "sauga"], region: "peel" },
  { id: "oakville", en: "Oakville", zh: "奥克维尔", aliases: [], region: "halton" },
];

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");

/** Find the first area mentioned in free text. */
export function findArea(text: string): Area | undefined {
  const t = norm(text);
  // Longer names first so "North York" wins over "York"-ish aliases.
  const candidates = AREAS.flatMap((a) =>
    [a.en, a.zh, ...a.aliases].map((name) => ({ a, name: norm(name) })),
  ).sort((x, y) => y.name.length - x.name.length);
  return candidates.find((c) => c.name.length >= 2 && t.includes(c.name))?.a;
}

export function areaById(id: string | null | undefined): Area | undefined {
  if (!id) return undefined;
  return AREAS.find((a) => a.id === id) ?? findArea(id);
}

/** 1 = same area, 0.6 = same region, 0.2 = elsewhere in GTA, 0.5 = unknown. */
export function areaAffinity(wanted?: string | null, actual?: string | null): number {
  if (!wanted) return 1;
  if (!actual) return 0.5;
  const w = areaById(wanted);
  const a = areaById(actual);
  if (!w || !a) return 0.5;
  if (w.id === a.id) return 1;
  if (w.region === a.region) return 0.6;
  return 0.2;
}
