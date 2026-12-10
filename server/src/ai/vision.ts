import fs from 'node:fs';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

export interface ImageAnalysisResult {
  visionSummary: string;
  tags: string[];
  dominantColors: string[];
  embedding: number[];
}

const COLOR_PALETTE: Array<{ name: string; rgb: [number, number, number] }> = [
  { name: 'black', rgb: [20, 20, 24] },
  { name: 'white', rgb: [240, 242, 245] },
  { name: 'silver', rgb: [185, 192, 202] },
  { name: 'grey', rgb: [115, 122, 132] },
  { name: 'navy', rgb: [18, 38, 78] },
  { name: 'blue', rgb: [37, 99, 235] },
  { name: 'teal', rgb: [20, 184, 166] },
  { name: 'green', rgb: [34, 139, 75] },
  { name: 'red', rgb: [215, 45, 55] },
  { name: 'pink', rgb: [236, 112, 165] },
  { name: 'purple', rgb: [126, 68, 196] },
  { name: 'orange', rgb: [235, 115, 35] },
  { name: 'yellow', rgb: [235, 195, 45] },
  { name: 'gold', rgb: [202, 162, 68] },
  { name: 'brown', rgb: [120, 74, 42] },
  { name: 'beige', rgb: [215, 196, 165] },
];

function nearestColorName(r: number, g: number, b: number): string {
  let bestName = 'grey';
  let bestDist = Infinity;
  for (const c of COLOR_PALETTE) {
    const dr = r - c.rgb[0];
    const dg = g - c.rgb[1];
    const db = b - c.rgb[2];
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      bestName = c.name;
    }
  }
  return bestName;
}

function normalizeVector(vec: number[]): number[] {
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  if (norm === 0) return vec;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

function extractPixelsFromFile(filePath: string, mimeType: string): { width: number; height: number; data: Uint8Array } | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const buffer = fs.readFileSync(filePath);
    if (mimeType === 'image/png' || filePath.toLowerCase().endsWith('.png')) {
      const parsed = PNG.sync.read(buffer);
      return { width: parsed.width, height: parsed.height, data: parsed.data };
    }
    if (
      mimeType === 'image/jpeg' ||
      mimeType === 'image/jpg' ||
      filePath.toLowerCase().endsWith('.jpg') ||
      filePath.toLowerCase().endsWith('.jpeg')
    ) {
      const parsed = jpeg.decode(buffer, { useTArray: true });
      return { width: parsed.width, height: parsed.height, data: parsed.data };
    }
    return null;
  } catch {
    return null;
  }
}

async function tryExternalVisionApi(
  filePath: string,
  mimeType: string,
  itemHint: { itemName?: string; category?: string }
): Promise<Partial<ImageAnalysisResult> | null> {
  const openaiKey = process.env.OPENAI_API_KEY;
  if (!openaiKey || !fs.existsSync(filePath)) return null;

  try {
    const base64 = fs.readFileSync(filePath).toString('base64');
    const model = process.env.OPENAI_VISION_MODEL || 'gpt-4o-mini';
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openaiKey}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: 220,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'You analyze lost-and-found item photos. Return JSON with keys: visionSummary (string), tags (string[]), dominantColors (string[]). Do not invent serial numbers.',
          },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: `Analyze this item photo (context: ${itemHint.itemName || 'item'}, category: ${itemHint.category || 'unknown'}). Identify object type, shape, colour, brand if visible, and key visual traits.`,
              },
              {
                type: 'image_url',
                image_url: { url: `data:${mimeType};base64,${base64}` },
              },
            ],
          },
        ],
      }),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content;
    if (!text) return null;
    const parsed = JSON.parse(text) as { visionSummary?: string; tags?: string[]; dominantColors?: string[] };
    return {
      visionSummary: parsed.visionSummary || '',
      tags: Array.isArray(parsed.tags) ? parsed.tags.map((t) => String(t).toLowerCase()) : [],
      dominantColors: Array.isArray(parsed.dominantColors)
        ? parsed.dominantColors.map((c) => String(c).toLowerCase())
        : [],
    };
  } catch {
    return null;
  }
}

export async function analyzeImageFile(
  filePath: string,
  mimeType: string,
  itemHint: { itemName?: string; category?: string; colour?: string; brandModel?: string } = {}
): Promise<ImageAnalysisResult> {
  // 24-dim visual histogram: 16 palette color bins + 4 brightness quartiles + 4 spatial/edge cues
  const histogram = new Array<number>(24).fill(0);
  const colorCounts = new Map<string, number>();

  const pixels = extractPixelsFromFile(filePath, mimeType);
  if (pixels && pixels.data.length >= 4) {
    const step = Math.max(1, Math.floor((pixels.width * pixels.height) / 1500));
    let sampled = 0;
    for (let idx = 0; idx < pixels.width * pixels.height; idx += step) {
      const offset = idx * 4;
      const r = pixels.data[offset];
      const g = pixels.data[offset + 1];
      const b = pixels.data[offset + 2];
      const a = pixels.data[offset + 3];
      if (a < 32) continue;

      const colorName = nearestColorName(r, g, b);
      colorCounts.set(colorName, (colorCounts.get(colorName) || 0) + 1);
      const colorIdx = COLOR_PALETTE.findIndex((c) => c.name === colorName);
      if (colorIdx >= 0) histogram[colorIdx] += 1;

      const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const lumBin = Math.min(3, Math.floor(luminance * 4));
      histogram[16 + lumBin] += 1;
      sampled++;
    }

    if (sampled > 0) {
      const aspect = pixels.width / Math.max(1, pixels.height);
      histogram[20] = aspect > 1.2 ? 1 : 0;
      histogram[21] = aspect < 0.8 ? 1 : 0;
      histogram[22] = aspect >= 0.8 && aspect <= 1.2 ? 1 : 0;
      histogram[23] = Math.min(1, pixels.width / 2000);
    }
  } else {
    // Fallback deterministic visual signature from colour & metadata when image isn't raster PNG/JPEG (e.g. WebP/SVG)
    const hintColors = (itemHint.colour || '').toLowerCase().split(/[\s,/]+/).filter(Boolean);
    for (const c of hintColors) {
      const idx = COLOR_PALETTE.findIndex((p) => p.name === c || c.includes(p.name));
      if (idx >= 0) {
        histogram[idx] += 5;
        colorCounts.set(COLOR_PALETTE[idx].name, 5);
      }
    }
    histogram[22] = 1;
  }

  const dominantColors = Array.from(colorCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name]) => name);

  if (dominantColors.length === 0 && itemHint.colour) {
    dominantColors.push(itemHint.colour.toLowerCase());
  }

  const baseTags = new Set<string>();
  if (itemHint.category) {
    itemHint.category
      .toLowerCase()
      .split(/[\s&,/]+/)
      .filter((w) => w.length > 2)
      .forEach((w) => baseTags.add(w));
  }
  if (itemHint.itemName) {
    itemHint.itemName
      .toLowerCase()
      .split(/[\s,/()-]+/)
      .filter((w) => w.length > 2)
      .forEach((w) => baseTags.add(w));
  }
  if (itemHint.brandModel) {
    itemHint.brandModel
      .toLowerCase()
      .split(/[\s,/()-]+/)
      .filter((w) => w.length > 1)
      .forEach((w) => baseTags.add(w));
  }
  dominantColors.forEach((c) => baseTags.add(c));

  const external = await tryExternalVisionApi(filePath, mimeType, itemHint);
  const finalColors = external?.dominantColors?.length ? external.dominantColors : dominantColors;
  const finalTags = Array.from(new Set([...baseTags, ...(external?.tags || [])]));
  const finalSummary =
    external?.visionSummary ||
    `Visual profile: ${itemHint.itemName || 'item'} (${itemHint.category || 'general'}) with dominant ${
      finalColors.join('/') || 'neutral'
    } tones${itemHint.brandModel ? `, styled like ${itemHint.brandModel}` : ''}.`;

  return {
    visionSummary: finalSummary,
    tags: finalTags,
    dominantColors: finalColors,
    embedding: normalizeVector(histogram),
  };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return Math.max(0, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
}

export interface StoredImageMeta {
  ai_vision_summary?: string;
  ai_tags?: string;
  ai_dominant_colors?: string;
  ai_embedding?: string;
}

export function compareItemImages(
  lostImages: StoredImageMeta[],
  foundImages: StoredImageMeta[],
  lostColour: string,
  foundColour: string
): { score: number; reason: string } {
  const parseArr = <T,>(raw?: string): T[] => {
    if (!raw) return [];
    try {
      const v = JSON.parse(raw);
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  };

  const normColour = (s: string) =>
    s
      .toLowerCase()
      .split(/[\s,/-]+/)
      .filter(Boolean);

  const lostColTokens = new Set(normColour(lostColour));
  const foundColTokens = new Set(normColour(foundColour));

  let colourOverlap = 0;
  for (const c of lostColTokens) {
    if (foundColTokens.has(c)) colourOverlap++;
  }
  const colourScore =
    lostColTokens.size && foundColTokens.size
      ? (colourOverlap / Math.max(lostColTokens.size, foundColTokens.size)) * 100
      : 45;

  if (!lostImages.length || !foundImages.length) {
    // No photos on one or both sides: use colour & visual attribute compatibility gently
    const score = Math.round(colourOverlap > 0 ? Math.min(82, 50 + colourScore * 0.35) : 32);
    return {
      score,
      reason:
        colourOverlap > 0
          ? `Visual colour attributes align (${lostColour} / ${foundColour}); one side lacks uploaded photos.`
          : 'One or both reports do not include photos yet; scored conservatively on reported colour.',
    };
  }

  let bestEmbeddingSim = 0;
  let bestTagOverlap = 0;
  let bestDomColorOverlap = 0;

  for (const li of lostImages) {
    const embA = parseArr<number>(li.ai_embedding);
    const tagsA = new Set(parseArr<string>(li.ai_tags));
    const colsA = new Set(parseArr<string>(li.ai_dominant_colors));

    for (const fi of foundImages) {
      const embB = parseArr<number>(fi.ai_embedding);
      const tagsB = new Set(parseArr<string>(fi.ai_tags));
      const colsB = new Set(parseArr<string>(fi.ai_dominant_colors));

      const embSim = cosineSimilarity(embA, embB);
      if (embSim > bestEmbeddingSim) bestEmbeddingSim = embSim;

      const tagUnion = new Set([...tagsA, ...tagsB]);
      let tagInter = 0;
      tagsA.forEach((t) => {
        if (tagsB.has(t)) tagInter++;
      });
      const tagSim = tagUnion.size ? tagInter / tagUnion.size : 0;
      if (tagSim > bestTagOverlap) bestTagOverlap = tagSim;

      let colInter = 0;
      colsA.forEach((c) => {
        if (colsB.has(c)) colInter++;
      });
      const colSim = colsA.size && colsB.size ? colInter / Math.max(colsA.size, colsB.size) : 0;
      if (colSim > bestDomColorOverlap) bestDomColorOverlap = colSim;
    }
  }

  const combined =
    bestEmbeddingSim * 45 + bestTagOverlap * 30 + Math.max(bestDomColorOverlap, colourScore / 100) * 25;
  const finalScore = Math.round(Math.max(10, Math.min(100, combined)));

  return {
    score: finalScore,
    reason: `Image embedding similarity ${(bestEmbeddingSim * 100).toFixed(0)}%, visual tag overlap ${(
      bestTagOverlap * 100
    ).toFixed(0)}%, colour alignment ${(Math.max(bestDomColorOverlap, colourScore / 100) * 100).toFixed(0)}%.`,
  };
}
