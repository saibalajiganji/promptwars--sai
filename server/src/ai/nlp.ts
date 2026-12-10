import { cosineSimilarity } from './vision.js';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'is', 'was', 'are', 'were', 'be', 'been', 'it', 'its', 'this', 'that',
  'my', 'i', 'me', 'near', 'around', 'lost', 'found', 'item', 'please', 'help', 'very',
  'has', 'have', 'had', 'some', 'approx', 'approximately',
]);

const CONCEPT_GROUPS: Record<string, string[]> = {
  phone: ['phone', 'smartphone', 'mobile', 'iphone', 'samsung', 'galaxy', 'pixel', 'oneplus', 'xiaomi', 'android', 'cellphone'],
  wallet: ['wallet', 'purse', 'billfold', 'cardholder', 'clutch', 'pouch', 'leather'],
  bag: ['bag', 'backpack', 'rucksack', 'satchel', 'tote', 'duffel', 'luggage', 'suitcase', 'briefcase', 'handbag'],
  laptop: ['laptop', 'macbook', 'notebook', 'thinkpad', 'ultrabook', 'chromebook', 'computer'],
  audio: ['airpods', 'earbuds', 'headphones', 'earphones', 'headset', 'beats', 'sony', 'bose', 'charging case'],
  keys: ['key', 'keys', 'keychain', 'keyring', 'fob', 'car key', 'padlock', 'lanyard'],
  document: ['passport', 'id', 'identity', 'license', 'licence', 'card', 'aadhaar', 'pan', 'badge', 'student card', 'driver'],
  jewellery: ['ring', 'necklace', 'bracelet', 'watch', 'smartwatch', 'rolex', 'chain', 'earring', 'pendant', 'gold', 'silver'],
  glasses: ['glasses', 'sunglasses', 'spectacles', 'frames', 'rayban', 'eyewear'],
  pet: ['dog', 'cat', 'puppy', 'kitten', 'collar', 'pet', 'retriever', 'labrador', 'beagle'],
  vehicle: ['helmet', 'bike', 'bicycle', 'scooter', 'motorcycle', 'car', 'visor'],
  book: ['book', 'notebook', 'journal', 'planner', 'textbook', 'pen', 'stationery', 'kindle'],
  black: ['black', 'dark', 'matte black', 'midnight', 'obsidian', 'charcoal'],
  blue: ['blue', 'navy', 'cobalt', 'azure', 'indigo', 'teal'],
  silver: ['silver', 'grey', 'gray', 'metallic', 'titanium', 'chrome', 'aluminium', 'aluminum'],
  brown: ['brown', 'tan', 'camel', 'chocolate', 'chestnut', 'leather'],
};

const TOKEN_TO_CONCEPT = new Map<string, string[]>();
for (const [concept, words] of Object.entries(CONCEPT_GROUPS)) {
  for (const w of words) {
    const existing = TOKEN_TO_CONCEPT.get(w) || [];
    existing.push(concept);
    TOKEN_TO_CONCEPT.set(w, existing);
  }
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

export function expandConcepts(tokens: string[]): Set<string> {
  const concepts = new Set<string>(tokens);
  for (const t of tokens) {
    const mapped = TOKEN_TO_CONCEPT.get(t);
    if (mapped) {
      mapped.forEach((c) => concepts.add(c));
    }
  }
  return concepts;
}

function hashToken(token: string, dim: number): number {
  let h = 2166136261;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % dim;
}

export function computeSemanticEmbedding(text: string): number[] {
  const dim = 64;
  const vec = new Array<number>(dim).fill(0);
  const tokens = tokenize(text);
  const concepts = expandConcepts(tokens);

  for (const token of tokens) {
    vec[hashToken(token, dim)] += 1.0;
    // Character 3-grams for fuzzy brand/model matching
    if (token.length >= 3) {
      for (let i = 0; i <= token.length - 3; i++) {
        vec[hashToken(token.slice(i, i + 3), dim)] += 0.35;
      }
    }
  }
  for (const concept of concepts) {
    vec[hashToken(`concept:${concept}`, dim)] += 1.5;
  }

  const norm = Math.sqrt(vec.reduce((s, x) => s + x * x, 0));
  if (norm === 0) return vec;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export async function generateTextEmbedding(text: string): Promise<number[]> {
  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    try {
      const resp = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small',
          input: text.slice(0, 2000),
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { data?: Array<{ embedding?: number[] }> };
        const emb = data.data?.[0]?.embedding;
        if (Array.isArray(emb) && emb.length > 0) return emb;
      }
    } catch {
      // fall through to deterministic semantic embedding
    }
  }
  return computeSemanticEmbedding(text);
}

export function extractItemFeatures(input: {
  itemName: string;
  category: string;
  description: string;
  brandModel?: string;
  colour: string;
  marks?: string;
}): {
  keywords: string[];
  concepts: string[];
  brandTokens: string[];
  colourTokens: string[];
} {
  const combined = `${input.itemName} ${input.brandModel || ''} ${input.colour} ${input.description} ${input.marks || ''}`;
  const tokens = tokenize(combined);
  const concepts = Array.from(expandConcepts(tokens));
  const brandTokens = tokenize(input.brandModel || '');
  const colourTokens = tokenize(input.colour);

  return {
    keywords: Array.from(new Set(tokens)).slice(0, 25),
    concepts: concepts.slice(0, 25),
    brandTokens,
    colourTokens,
  };
}

export function compareDescriptions(
  lost: {
    text: string;
    embedding?: number[];
    brandModel?: string;
    colour: string;
    itemName: string;
  },
  found: {
    text: string;
    embedding?: number[];
    brandModel?: string;
    colour: string;
    itemName: string;
  }
): { score: number; matchedKeywords: string[]; reason: string } {
  const embA = lost.embedding && lost.embedding.length ? lost.embedding : computeSemanticEmbedding(lost.text);
  const embB = found.embedding && found.embedding.length ? found.embedding : computeSemanticEmbedding(found.text);

  const vecSim = embA.length === embB.length ? cosineSimilarity(embA, embB) : 0;

  const tokensA = tokenize(`${lost.itemName} ${lost.brandModel || ''} ${lost.text}`);
  const tokensB = tokenize(`${found.itemName} ${found.brandModel || ''} ${found.text}`);
  const conceptsA = expandConcepts(tokensA);
  const conceptsB = expandConcepts(tokensB);

  const matchedKeywords: string[] = [];
  for (const c of conceptsA) {
    if (conceptsB.has(c)) matchedKeywords.push(c);
  }
  const unionSize = new Set([...conceptsA, ...conceptsB]).size;
  const conceptJaccard = unionSize > 0 ? matchedKeywords.length / unionSize : 0;

  let brandBonus = 0;
  if (lost.brandModel && found.brandModel) {
    const bA = tokenize(lost.brandModel);
    const bB = tokenize(found.brandModel);
    if (bA.some((t) => bB.includes(t))) brandBonus = 15;
  }

  const raw = vecSim * 58 + conceptJaccard * 42 + brandBonus;
  const score = Math.round(Math.max(5, Math.min(100, raw)));

  const topMatched = matchedKeywords.filter((k) => k.length > 2).slice(0, 6);
  const reason =
    topMatched.length > 0
      ? `Semantic similarity ${(vecSim * 100).toFixed(0)}% with shared concepts: ${topMatched.join(', ')}.`
      : `Semantic NLP similarity ${(vecSim * 100).toFixed(0)}% across item descriptions.`;

  return { score, matchedKeywords: topMatched, reason };
}

export async function evaluateVerificationAnswer(params: {
  questionText: string;
  expectedReference: string;
  claimantAnswer: string;
}): Promise<{ score: number; reasoning: string; passed: boolean }> {
  const { questionText, expectedReference, claimantAnswer } = params;
  const cleanAns = claimantAnswer.trim();
  if (!cleanAns || cleanAns.length < 2) {
    return { score: 0, reasoning: 'No meaningful answer provided.', passed: false };
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey && expectedReference.trim()) {
    try {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          max_tokens: 160,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'You evaluate lost-and-found ownership verification answers. Never reveal the expected reference in your reasoning. Return JSON: { "score": number (0..1), "reasoning": string }.',
            },
            {
              role: 'user',
              content: `Question: ${questionText}\nProtected Reference: ${expectedReference}\nClaimant Answer: ${cleanAns}`,
            },
          ],
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}') as {
          score?: number;
          reasoning?: string;
        };
        if (typeof parsed.score === 'number') {
          const s = Math.max(0, Math.min(1, parsed.score));
          return {
            score: Number(s.toFixed(2)),
            reasoning: parsed.reasoning || 'Evaluated answer consistency against protected record.',
            passed: s >= 0.65,
          };
        }
      }
    } catch {
      // fallback to deterministic NLP evaluation
    }
  }

  const refTokens = tokenize(expectedReference);
  const ansTokens = tokenize(cleanAns);
  const refConcepts = expandConcepts(refTokens);
  const ansConcepts = expandConcepts(ansTokens);

  if (refTokens.length === 0) {
    // Open-ended verification when no protected string was supplied; check specificity
    const specificity = Math.min(1, ansTokens.length / 6);
    const score = Number((0.45 + specificity * 0.35).toFixed(2));
    return {
      score,
      reasoning: 'Evaluated response detail and consistency; awaiting secondary confirmation or admin review if high-value.',
      passed: score >= 0.65,
    };
  }

  let hits = 0;
  for (const t of refConcepts) {
    if (ansConcepts.has(t)) hits++;
  }
  const recall = hits / Math.max(1, refConcepts.size);
  const embSim = cosineSimilarity(
    computeSemanticEmbedding(expectedReference),
    computeSemanticEmbedding(cleanAns)
  );

  // Number / code exact match bonus (e.g. last 4 digits, year, card count)
  const refNums: string[] = expectedReference.match(/\d{2,}/g) || [];
  const ansNums: string[] = cleanAns.match(/\d{2,}/g) || [];
  let numBonus = 0;
  if (refNums.length > 0 && refNums.some((n) => ansNums.includes(n))) {
    numBonus = 0.25;
  }

  const combined = Math.min(1, recall * 0.55 + embSim * 0.45 + numBonus);
  const score = Number(combined.toFixed(2));

  let reasoning = 'Answer shows weak alignment with protected ownership details.';
  if (score >= 0.75) {
    reasoning = 'Strong consistency with protected ownership identifiers without exposing confidential records.';
  } else if (score >= 0.55) {
    reasoning = 'Partial match with protected attributes; may require a follow-up check.';
  }

  return { score, reasoning, passed: score >= 0.62 };
}

const SUSPICIOUS_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(wire transfer|western union|gift card|crypto|bitcoin|usdt|ransom|pay me first|send money)\b/i, reason: 'Potential financial extortion or payment solicitation detected.' },
  { pattern: /\b(otp|pin code|cvv|bank account|social security|password)\b/i, reason: 'Solicitation of sensitive credentials or financial details detected.' },
  { pattern: /https?:\/\/[^\s]+/i, reason: 'External link shared; verify legitimacy before clicking.' },
  { pattern: /\b(threat|hurt|or else|blackmail)\b/i, reason: 'Potentially coercive or threatening language detected.' },
];

export function moderateMessageContent(content: string): {
  isSuspicious: boolean;
  reason: string;
  status: 'clean' | 'flagged';
} {
  for (const rule of SUSPICIOUS_PATTERNS) {
    if (rule.pattern.test(content)) {
      return { isSuspicious: true, reason: rule.reason, status: 'flagged' };
    }
  }
  return { isSuspicious: false, reason: '', status: 'clean' };
}

export function generateSuggestedResponses(context: {
  userRoleInMatch: 'owner' | 'finder';
  verificationStatus: string;
  stageNumber: number;
  preferredHandover?: string;
}): string[] {
  if (context.verificationStatus !== 'Verification Passed' && context.stageNumber < 5) {
    return [
      'Thank you for reporting this. Let us complete the AI ownership verification steps first before sharing handover details.',
      'I have submitted my verification answers and am happy to provide any additional non-sensitive details needed.',
      'Please let me know once the verification status updates so we can arrange a safe public meeting spot.',
    ];
  }

  if (context.userRoleInMatch === 'finder') {
    return [
      `Verification is complete! I can meet at ${context.preferredHandover || 'a well-lit public security desk'} during daytime hours.`,
      'Could you propose a convenient date and time for the handover at a public venue or police helpdesk?',
      'I have the item ready for safe return. Please confirm once you schedule the handover in the Recovery Tracker.',
    ];
  }

  return [
    `Thank you so much for keeping it safe! Would ${context.preferredHandover || 'the venue security desk'} work for the handover?`,
    'I have suggested a public meeting location and time in the Recovery Tracker. Please let me know if it suits you.',
    'Looking forward to confirming the handover together in the app once we meet.',
  ];
}

export function summarizeConversationMessages(
  messages: Array<{ sender_role: string; content: string; is_flagged_suspicious?: number }>
): string {
  if (messages.length === 0) return 'No messages exchanged yet. AI assistant is standing by.';
  const userMsgs = messages.filter((m) => m.sender_role === 'user');
  const flagged = messages.filter((m) => m.is_flagged_suspicious);
  const lastMsg = userMsgs[userMsgs.length - 1];
  const flagNote = flagged.length > 0 ? ` (${flagged.length} message(s) flagged for safety review)` : '';
  if (!lastMsg) return `System initialized conversation.${flagNote}`;
  return `${userMsgs.length} message(s) exchanged. Latest update: "${lastMsg.content.slice(0, 110)}${
    lastMsg.content.length > 110 ? '...' : ''
  }"${flagNote}`;
}
