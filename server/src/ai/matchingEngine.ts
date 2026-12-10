import { getDb } from '../db/database.js';
import { getConfidenceLabel } from '../constants.js';
import { compareItemImages, StoredImageMeta } from './vision.js';
import { compareDescriptions } from './nlp.js';
import { compareLocations, compareTimestamps } from './geoTime.js';

export interface MatchingWeights {
  image: number;
  description: number;
  location: number;
  timestamp: number;
  category: number;
}

const CATEGORY_COMPATIBILITY: Record<string, Record<string, number>> = {
  'Mobile Phones': { 'Electronics & Chargers': 75, 'Laptops & Tablets': 35 },
  'Laptops & Tablets': { 'Electronics & Chargers': 75, 'Mobile Phones': 35, 'Bags and Backpacks': 30 },
  'Electronics & Chargers': { 'Mobile Phones': 75, 'Laptops & Tablets': 75, 'Books, Notes & Lab Gear': 25 },
  'Wallets and Purses': { 'Bags and Backpacks': 55, 'Student ID & Access Cards': 55 },
  'Bags and Backpacks': { 'Wallets and Purses': 55, 'Books, Notes & Lab Gear': 35, 'Clothing & Sports Gear': 30 },
  'Student ID & Access Cards': { 'Wallets and Purses': 55, 'Keys & Hostel Tags': 35 },
  'Jewellery and Accessories': { 'Clothing & Sports Gear': 25, 'Wallets and Purses': 25 },
  'Keys & Hostel Tags': { 'Cycles & Helmets': 50, 'Student ID & Access Cards': 35, Other: 25 },
  'Cycles & Helmets': { 'Keys & Hostel Tags': 50, 'Clothing & Sports Gear': 25 },
  'Books, Notes & Lab Gear': { 'Bags and Backpacks': 35, 'Electronics & Chargers': 25 },
};

export function getMatchingWeights(): MatchingWeights {
  const db = getDb();
  const row = db
    .prepare('SELECT value_json FROM platform_settings WHERE key = ?')
    .get('matching_weights') as { value_json: string } | undefined;

  if (row) {
    try {
      const parsed = JSON.parse(row.value_json) as Partial<MatchingWeights>;
      const total =
        (parsed.image || 0) +
        (parsed.description || 0) +
        (parsed.location || 0) +
        (parsed.timestamp || 0) +
        (parsed.category || 0);
      if (total > 0) {
        return {
          image: (parsed.image || 0) / total,
          description: (parsed.description || 0) / total,
          location: (parsed.location || 0) / total,
          timestamp: (parsed.timestamp || 0) / total,
          category: (parsed.category || 0) / total,
        };
      }
    } catch {
      // use defaults
    }
  }
  return { image: 0.3, description: 0.3, location: 0.2, timestamp: 0.1, category: 0.1 };
}

export function compareCategoriesAndCharacteristics(
  lost: { category: string; colour: string; brand_model?: string },
  found: { category: string; colour: string; brand_model?: string }
): { score: number; reason: string } {
  let base = 15;
  if (lost.category === found.category) {
    base = 90;
  } else {
    const compat = CATEGORY_COMPATIBILITY[lost.category]?.[found.category];
    if (compat) base = compat;
  }

  const lCol = lost.colour.trim().toLowerCase();
  const fCol = found.colour.trim().toLowerCase();
  const colourMatch = lCol && fCol && (lCol.includes(fCol) || fCol.includes(lCol));
  if (colourMatch) base = Math.min(100, base + 10);

  const lBrand = (lost.brand_model || '').trim().toLowerCase();
  const fBrand = (found.brand_model || '').trim().toLowerCase();
  if (lBrand && fBrand && (lBrand.includes(fBrand) || fBrand.includes(lBrand))) {
    base = Math.min(100, base + 10);
  }

  const reason =
    lost.category === found.category
      ? `Exact category match (${lost.category})${colourMatch ? ` and matching colour (${found.colour})` : ''}.`
      : `Related categories (${lost.category} / ${found.category})${colourMatch ? ` with matching colour (${found.colour})` : ''}.`;

  return { score: Math.round(base), reason };
}

export interface LostItemRow {
  id: number;
  user_id: number;
  item_name: string;
  category: string;
  description: string;
  date_lost: string;
  time_lost: string;
  lost_timestamp: number;
  last_known_location: string;
  city: string;
  area: string;
  latitude: number | null;
  longitude: number | null;
  brand_model: string;
  colour: string;
  distinguishing_marks: string;
  identifying_characteristics: string;
  confidential_details: string;
  ai_embedding: string;
}

export interface FoundItemRow {
  id: number;
  user_id: number;
  item_name: string;
  category: string;
  description: string;
  date_found: string;
  time_found: string;
  found_timestamp: number;
  location_found: string;
  city: string;
  area: string;
  latitude: number | null;
  longitude: number | null;
  colour: string;
  brand_model: string;
  visible_characteristics: string;
  possession_status: string;
  preferred_handover_location: string;
  ai_embedding: string;
}

export interface MatchEvaluation {
  overall_score: number;
  confidence_label: string;
  image_score: number;
  description_score: number;
  location_score: number;
  timestamp_score: number;
  category_score: number;
  weights: MatchingWeights;
  ai_explanation: string;
  matching_highlights: string[];
}

export function evaluateMatchPair(
  lost: LostItemRow,
  found: FoundItemRow,
  lostImages: StoredImageMeta[],
  foundImages: StoredImageMeta[],
  weights: MatchingWeights = getMatchingWeights()
): MatchEvaluation {
  const parseEmbedding = (raw: string): number[] => {
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  };

  const imageEval = compareItemImages(lostImages, foundImages, lost.colour, found.colour);

  const descEval = compareDescriptions(
    {
      itemName: lost.item_name,
      brandModel: lost.brand_model,
      colour: lost.colour,
      text: `${lost.item_name} ${lost.brand_model} ${lost.colour} ${lost.description} ${lost.distinguishing_marks} ${lost.identifying_characteristics}`,
      embedding: parseEmbedding(lost.ai_embedding),
    },
    {
      itemName: found.item_name,
      brandModel: found.brand_model,
      colour: found.colour,
      text: `${found.item_name} ${found.brand_model} ${found.colour} ${found.description} ${found.visible_characteristics}`,
      embedding: parseEmbedding(found.ai_embedding),
    }
  );

  const locEval = compareLocations(
    {
      city: lost.city,
      area: lost.area,
      locationText: lost.last_known_location,
      latitude: lost.latitude,
      longitude: lost.longitude,
    },
    {
      city: found.city,
      area: found.area,
      locationText: found.location_found,
      latitude: found.latitude,
      longitude: found.longitude,
    }
  );

  const timeEval = compareTimestamps(lost.lost_timestamp, found.found_timestamp);
  const catEval = compareCategoriesAndCharacteristics(lost, found);

  let rawWeighted =
    imageEval.score * weights.image +
    descEval.score * weights.description +
    locEval.score * weights.location +
    timeEval.score * weights.timestamp +
    catEval.score * weights.category;

  // Apply gentle feedback calibration based on historically rejected/confirmed pairs in same category
  const db = getDb();
  const feedbackStats = db
    .prepare(
      `SELECT
        SUM(CASE WHEN m.status IN ('verified','recovered','closed') OR m.owner_decision = 'accepted' THEN 1 ELSE 0 END) AS positive_count,
        SUM(CASE WHEN m.status = 'rejected' THEN 1 ELSE 0 END) AS rejected_count
       FROM ai_matches m
       JOIN lost_items l ON l.id = m.lost_item_id
       WHERE l.category = ? AND m.lost_item_id != ? AND m.found_item_id != ?`
    )
    .get(lost.category, lost.id, found.id) as { positive_count: number | null; rejected_count: number | null } | undefined;

  if (feedbackStats && (feedbackStats.positive_count || 0) > (feedbackStats.rejected_count || 0) + 2) {
    rawWeighted = Math.min(100, rawWeighted + 1.5);
  }

  // Prevent contradictory category + incompatible timeline from scoring falsely high
  if (catEval.score < 25 && descEval.score < 45) {
    rawWeighted = Math.min(rawWeighted, 42);
  }

  const overall = Number(Math.max(0, Math.min(100, rawWeighted)).toFixed(1));
  const confidenceLabel = getConfidenceLabel(overall);

  const highlights: string[] = [
    catEval.reason,
    descEval.reason,
    locEval.reason,
    timeEval.reason,
    imageEval.reason,
  ];

  const aiExplanation = [
    `AI confidence ${overall}% (${confidenceLabel}).`,
    catEval.reason,
    descEval.reason,
    locEval.reason,
    timeEval.reason,
    'Note: Match confidence reflects candidate similarity only; ownership must be confirmed through protected verification.',
  ].join(' ');

  return {
    overall_score: overall,
    confidence_label: confidenceLabel,
    image_score: imageEval.score,
    description_score: descEval.score,
    location_score: locEval.score,
    timestamp_score: timeEval.score,
    category_score: catEval.score,
    weights,
    ai_explanation: aiExplanation,
    matching_highlights: highlights,
  };
}
