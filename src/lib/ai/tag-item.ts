import { db } from "@/lib/db";
import { isMockAi, structured } from "@/lib/ai/claude";
import { FEATURE_KEYS, isFeatureKey } from "@/lib/tryon/features";

export type Named = { id: string; name: string };
export type TagLists = {
  categories: (Named & { subcategories: Named[] })[];
  colors: Named[];
  patterns: Named[];
  fabrics: Named[];
  seasons: Named[];
  formalities: Named[];
  brands: Named[];
};

/** The AI's answer, already mapped onto list ids. Anything not in the lists is null/empty so the person picks. */
export type TagResult = {
  name: string;
  categoryId: string | null;
  subcategoryId: string | null;
  colorIds: string[];
  patternId: string | null;
  fabricId: string | null;
  fabricConfidence: number;
  seasonIds: string[];
  formalityId: string | null;
  brandText: string | null;
  brandId: string | null;
  sizeText: string | null;
  confidence: number;
  /** How the piece is made (button_front, zip_front, long_sleeve, hood, collar): the mirror's styling chips key off these. */
  features: string[];
  /** Several garments in one photo (the owner, 2 Nov 2026): the card offers to split them. 1 for one piece. */
  pieceCount?: number;
  /** Raw names the model said, kept for the confirm screen's "(best guess)" notes and debugging. */
  raw: RawTags;
};

export type RawTags = {
  name: string;
  category: string;
  subcategory: string | null;
  colors: string[];
  pattern: string;
  fabric: string;
  fabricConfidence: number;
  seasons: string[];
  formality: string;
  brandText: string | null;
  sizeText: string | null;
  confidence: number;
  /** How the photo must turn so the piece hangs the way it is worn (collar, waistband or hood at the top). */
  orientation?: Orientation;
  /** How the piece is made, from a fixed vocabulary (src/lib/tryon/styling.ts FEATURE_KEYS). */
  features?: string[];
  /** How many separate garments lie in the photo (several shirts side by side); 1 for one piece. */
  pieceCount?: number;
};

export type Orientation = "upright" | "rotate_right" | "rotate_left" | "upside_down";
/** Degrees clockwise that fix the photo, 0 when it is already upright. */
export function rotationFor(o: Orientation | string | null | undefined): 0 | 90 | 180 | 270 {
  return o === "rotate_right" ? 90 : o === "upside_down" ? 180 : o === "rotate_left" ? 270 : 0;
}

const UNKNOWN = "unknown";

export async function loadTagLists(): Promise<TagLists> {
  const [categories, colors, patterns, fabrics, seasons, formalities, brands] = await Promise.all([
    db.category.findMany({ where: { isArchived: false }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, subcategories: { where: { isArchived: false }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } } } }),
    db.color.findMany({ where: { isArchived: false }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.pattern.findMany({ where: { isArchived: false }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.fabric.findMany({ where: { isArchived: false }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.season.findMany({ where: { isArchived: false }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.formalityLevel.findMany({ where: { isArchived: false }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.brand.findMany({ where: { isArchived: false }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
  ]);
  return { categories, colors, patterns, fabrics, seasons, formalities, brands };
}

const names = (xs: Named[]) => xs.map((x) => x.name);

/** JSON schema whose enums are built from the editable lists, so the model can only answer with real entries (or "unknown"). */
export function tagSchema(lists: TagLists): Record<string, unknown> {
  const withUnknown = (xs: Named[]) => [...names(xs), UNKNOWN];
  return {
    type: "object",
    additionalProperties: false,
    required: ["name", "category", "subcategory", "colors", "pattern", "fabric", "fabricConfidence", "seasons", "formality", "brandText", "sizeText", "confidence", "orientation", "features", "pieceCount"],
    properties: {
      name: { type: "string", description: "Short item name a person would use, e.g. 'Black ribbed tank', 'Levi's 501 jeans'. 2–6 words." },
      category: { type: "string", enum: withUnknown(lists.categories) },
      subcategory: { anyOf: [{ type: "string", enum: [...new Set(lists.categories.flatMap((c) => names(c.subcategories)))] }, { type: "null" }], description: "Must belong to the chosen category." },
      colors: { type: "array", items: { type: "string", enum: names(lists.colors) }, description: "Dominant color first, at most three." },
      pattern: { type: "string", enum: withUnknown(lists.patterns) },
      fabric: { type: "string", enum: withUnknown(lists.fabrics) },
      fabricConfidence: { type: "number", description: "0 to 1." },
      seasons: { type: "array", items: { type: "string", enum: names(lists.seasons) } },
      formality: { type: "string", enum: withUnknown(lists.formalities) },
      brandText: { type: ["string", "null"], description: "Brand if a logo or label is readable, else null." },
      sizeText: { type: ["string", "null"], description: "Size if a label is readable (S, M, 28, 8…), else null." },
      confidence: { type: "number", description: "0 to 1: overall confidence that category and colors are right." },
      pieceCount: { type: "integer", description: "How many separate garments lie in the photo, at least 1. 1 for one piece (a folded pile or a stack counts as 1). More only when several garments lie side by side, each fully visible." },
      features: { type: "array", items: { type: "string", enum: [...FEATURE_KEYS] }, description: "How the piece is made, every one that applies: button_front = buttons (or a placket) down the front; zip_front = a zipper down the front; long_sleeve = sleeves to the wrist; hood = a hood; collar = a collar. Empty for pieces with none (a t-shirt, shorts, shoes)." },
      orientation: { type: "string", enum: ["upright", "rotate_right", "rotate_left", "upside_down"], description: "Is the piece shown the way it is worn (collar, waistband, hood or neckline at the TOP of the photo; shoes sole down)? If not, which single turn fixes it: rotate_right = turn the photo 90° clockwise, rotate_left = 90° counterclockwise, upside_down = 180°. Bags, hats and accessories with no clear top are upright." },
    },
  };
}

const norm = (s: string) => s.trim().toLowerCase();
function findByName<T extends Named>(xs: T[], name: string | null | undefined): T | null {
  if (!name || norm(name) === UNKNOWN) return null;
  return xs.find((x) => norm(x.name) === norm(name)) ?? null;
}

/** Pure mapping from the model's names to list ids. Unknown names become null (never invented). */
export function mapTags(raw: RawTags, lists: TagLists): TagResult {
  const category = findByName(lists.categories, raw.category);
  const subcategory = category ? findByName(category.subcategories, raw.subcategory) : null;
  const colorIds = (raw.colors ?? []).map((c) => findByName(lists.colors, c)?.id).filter((x): x is string => Boolean(x));
  const brand = findByName(lists.brands, raw.brandText);
  const clamp = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
  return {
    name: (raw.name ?? "").trim().slice(0, 80) || "Untitled piece",
    categoryId: category?.id ?? null,
    subcategoryId: subcategory?.id ?? null,
    colorIds: [...new Set(colorIds)],
    patternId: findByName(lists.patterns, raw.pattern)?.id ?? null,
    fabricId: findByName(lists.fabrics, raw.fabric)?.id ?? null,
    fabricConfidence: clamp(raw.fabricConfidence),
    seasonIds: [...new Set((raw.seasons ?? []).map((s) => findByName(lists.seasons, s)?.id).filter((x): x is string => Boolean(x)))],
    formalityId: findByName(lists.formalities, raw.formality)?.id ?? null,
    brandText: raw.brandText?.trim() || null,
    brandId: brand?.id ?? null,
    sizeText: raw.sizeText?.trim() || null,
    confidence: clamp(raw.confidence),
    features: [...new Set((raw.features ?? []).filter(isFeatureKey))],
    pieceCount: Math.max(1, Math.floor(Number(raw.pieceCount ?? 1)) || 1),
    raw,
  };
}

const SYSTEM = `You tag clothing photos for a private family wardrobe app. Look at the single garment or accessory in the photo and answer with JSON only, using exactly the allowed list values. Pick "unknown" rather than guessing when a field is not visible. Colors: the garment's own colors, not the background or hanger. Seasons: every season the piece is reasonable to wear. Fabric: judge from texture and sheen; report your fabricConfidence honestly.`;

function mockRaw(lists: TagLists): RawTags {
  const pick = (xs: Named[], want: string) => xs.find((x) => norm(x.name) === norm(want))?.name ?? xs[0]?.name ?? UNKNOWN;
  const cat = lists.categories.find((c) => norm(c.name) === "tops") ?? lists.categories[0];
  return {
    name: "Mock black tee",
    category: cat?.name ?? UNKNOWN,
    subcategory: cat?.subcategories[0]?.name ?? null,
    colors: [pick(lists.colors, "Black")],
    pattern: pick(lists.patterns, "Solid"),
    fabric: pick(lists.fabrics, "Cotton"),
    fabricConfidence: 0.7,
    seasons: lists.seasons.slice(0, 2).map((s) => s.name),
    formality: pick(lists.formalities, "Casual"),
    brandText: null,
    sizeText: null,
    confidence: 0.9,
    orientation: (process.env.MOCK_ORIENTATION as Orientation | undefined) || "upright",
    features: (process.env.MOCK_FEATURES ?? "").split(",").map((x) => x.trim()).filter(Boolean),
    pieceCount: Number(process.env.MOCK_PIECE_COUNT ?? 1) || 1,
  };
}

/** Vision tagging constrained to the editable lists. `image` is base64 JPEG/PNG. */
export async function tagItem(opts: { image: { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" }; back?: { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" }; lists: TagLists; personId?: string }): Promise<TagResult> {
  const raw = isMockAi()
    ? mockRaw(opts.lists)
    : await structured<RawTags>({
        system: SYSTEM,
        prompt: opts.back ? "Tag this piece. The first photo is the front, the second is the back; use both (a graphic, print or cut may only show from behind)." : "Tag this piece.",
        image: opts.image,
        images: opts.back ? [{ label: "Back of the piece", ...opts.back }] : undefined,
        schema: tagSchema(opts.lists),
        effort: "low",
        personId: opts.personId,
      });
  return mapTags(raw, opts.lists);
}
