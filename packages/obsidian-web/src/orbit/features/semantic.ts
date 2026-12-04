import {
  DEFAULT_LOCAL_EMBEDDING_MODEL,
  getEmbeddingEndpoint,
  getEmbeddingModelName,
  getSemanticProviderMode
} from '../core/config';
import { normalizeDenseVector } from '../core/normalization';
import { normalizeServerUrl } from '../core/utilities';
import type { MediaEmbeddingRecord, MediaFeatureRecord } from '../core/types';
import type { OrbitRepository } from '../storage/repositories';

export const LOCAL_SEMANTIC_DIMENSIONS = 128;
const CONCEPT_COUNT = 32;

interface ThematicConcept {
  label: string;
  terms: string[];
}

/**
 * 32 cross-genre narrative/thematic dimensions covering psychological, political,
 * survival, sci-fi, crime, relational, and multilingual keywords (EN/DE/FR/ES/SL stems).
 */
export const THEMATIC_CONCEPTS: ThematicConcept[] = [
  { label: 'Isolation & Confinement', terms: ['isolated', 'isolation', 'trapped', 'stranded', 'cabin', 'island', 'bunker', 'submarine', 'solitary', 'alone', 'space station', 'prison', 'einsam', 'isolement', 'samota'] },
  { label: 'Survival & Endurance', terms: ['survive', 'survival', 'wilderness', 'disaster', 'rescue', 'expedition', 'shipwreck', 'winter', 'desert', 'hunger', 'outlast', 'uberleben', 'supervivencia'] },
  { label: 'Time & Reality Manipulation', terms: ['time loop', 'timeline', 'memory', 'amnesia', 'dream', 'reality', 'multiverse', 'paradox', 'alter ego', 'illusion', 'simulation', 'zeit', 'temps'] },
  { label: 'Psychological Tension', terms: ['psychological', 'paranoia', 'obsession', 'sanity', 'mind', 'delusion', 'hallucination', 'manipulation', 'gaslight', 'trauma', 'guilt', 'psyche'] },
  { label: 'Moral Ambiguity', terms: ['corrupt', 'corruption', 'betrayal', 'compromise', 'antihero', 'conscience', 'dilemma', 'ruthless', 'ambiguous', 'grey', 'double agent', 'verrat'] },
  { label: 'Political Intrigue & Conspiracy', terms: ['political', 'conspiracy', 'senate', 'intelligence', 'espionage', 'spy', 'whistleblower', 'regime', 'state', 'election', 'coup', 'surveillance', 'cia', 'mi6'] },
  { label: 'Dystopia & Authoritarianism', terms: ['dystopia', 'totalitarian', 'rebellion', 'resistance', 'oppression', 'class divide', 'cyberpunk', 'post-apocalyptic', 'apocalypse', 'wasteland', 'revolt'] },
  { label: 'Heist & Caper', terms: ['heist', 'robbery', 'vault', 'thief', 'con artist', 'scam', 'casino', 'mastermind', 'crew', 'gang', 'smuggler', 'raub', 'braquage'] },
  { label: 'Detective & Whodunit', terms: ['detective', 'investigation', 'investigator', 'forensic', 'murder', 'missing person', 'clue', 'suspect', 'cold case', 'case', 'inspector', 'mystery'] },
  { label: 'Cosmic & Hard Sci-Fi', terms: ['space', 'astronaut', 'galaxy', 'alien', 'first contact', 'colonization', 'interstellar', 'orbit', 'planet', 'mars', 'artificial intelligence', 'android', 'robot'] },
  { label: 'AI & Technology Ethics', terms: ['algorithm', 'ai', 'synthetic', 'consciousness', 'hacker', 'cyber', 'quantum', 'clone', 'biotech', 'virtual', 'upload'] },
  { label: 'War & Aftermath', terms: ['war', 'soldier', 'battle', 'frontline', 'platoon', 'veteran', 'occupy', 'resistance', 'military', 'conflict', 'sniper', 'krieg', 'guerre'] },
  { label: 'Organized Crime & Underworld', terms: ['cartel', 'mafia', 'mob', 'syndicate', 'kingpin', 'drug', 'hitman', 'assassin', 'gangster', 'underworld', 'empire'] },
  { label: 'Revenge & Vigilante', terms: ['revenge', 'vengeance', 'retribution', 'vigilante', 'payback', 'hunt down', 'rache', 'venganza'] },
  { label: 'Family & Generational Drama', terms: ['family', 'father', 'mother', 'daughter', 'son', 'siblings', 'inheritance', 'lineage', 'marriage', 'divorce', 'famil', 'parents'] },
  { label: 'Coming of Age', terms: ['coming of age', 'teen', 'adolescent', 'graduation', 'high school', 'youth', 'growing up', 'first love', 'college', 'childhood'] },
  { label: 'Grief & Healing', terms: ['grief', 'mourning', 'loss', 'bereaved', 'heal', 'forgiveness', 'terminal', 'memory', 'widow', 'trauer'] },
  { label: 'Artistic Ambition & Obsession', terms: ['musician', 'composer', 'painter', 'writer', 'theater', 'ballet', 'orchestra', 'perfection', 'virtuoso', 'genius', 'stage'] },
  { label: 'Journalism & Truth', terms: ['journalist', 'reporter', 'newspaper', 'editor', 'scandal', 'expose', 'truth', 'press', 'publish', 'cover-up'] },
  { label: 'Legal & Courtroom', terms: ['lawyer', 'attorney', 'trial', 'jury', 'verdict', 'verbrechen', 'prosecutor', 'defense', 'innocent', 'justice'] },
  { label: 'Medical & Outbreak', terms: ['pandemic', 'virus', 'quarantine', 'outbreak', 'surgeon', 'hospital', 'vaccine', 'contagion', 'epidemic'] },
  { label: 'Occult & Supernatural Dread', terms: ['haunted', 'curse', 'demon', 'ritual', 'witch', 'cult', 'folklore', 'ghost', 'possession', 'supernatural', 'folk horror'] },
  { label: 'Monster & Creature Feature', terms: ['creature', 'beast', 'shark', 'predator', 'zombie', 'vampire', 'kaiju', 'infected', 'mutation'] },
  { label: 'Satire & Dark Comedy', terms: ['satire', 'dark comedy', 'black comedy', 'absurd', 'irony', 'eccentric', 'farce', 'misunderstanding'] },
  { label: 'Romance & Unspoken Love', terms: ['romance', 'love affair', 'affair', 'passion', 'reunion', 'unrequited', 'wedding', 'crush', 'lieb', 'amour'] },
  { label: 'Sports & Underdog Rise', terms: ['champion', 'tournament', 'coach', 'boxer', 'athlete', 'underdog', 'olympic', 'match', 'race'] },
  { label: 'Small Town Secrets', terms: ['small town', 'village', 'rural', 'neighbors', 'townspeople', 'sheriff', 'secrets', 'whisper', 'suburban'] },
  { label: 'Road Trip & Odyssey', terms: ['road trip', 'journey', 'cross-country', 'odyssey', 'wanderer', 'pilgrimage', 'hitchhike', 'highway'] },
  { label: 'Historical Biography & Empire', terms: ['historical', 'monarch', 'king', 'queen', 'dynasty', 'revolution', 'century', 'biopic', 'histor'] },
  { label: 'High-Octane Action & Pursuit', terms: ['chase', 'pursuit', 'escape', 'mercenary', 'hostage', 'extraction', 'explosive', 'combat', 'martial arts'] },
  { label: 'Whimsical Animation & Wonder', terms: ['enchanted', 'magical', 'fairy', 'quest', 'spirit', 'myth', 'kingdom', 'talking', 'adventure', 'wonder'] },
  { label: 'Nature, Sea & Frontier', terms: ['ocean', 'sea', 'mountain', 'forest', 'frontier', 'voyage', 'expedition', 'wildlife', 'nature', 'arctic'] }
];

function fnv1aHash(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function extractSemanticThemes(feature: Pick<MediaFeatureRecord, 'title' | 'overview' | 'genres' | 'tags'>): string[] {
  const haystack = `${feature.title} ${feature.overview} ${feature.genres.join(' ')} ${feature.tags.join(' ')}`.toLowerCase();
  const matched: string[] = [];
  for (const concept of THEMATIC_CONCEPTS) {
    if (concept.terms.some((term) => haystack.includes(term))) {
      matched.push(concept.label);
    }
  }
  return matched;
}

export function computeLocalSemanticVector(
  feature: Pick<MediaFeatureRecord, 'title' | 'overview' | 'genres' | 'tags'>
): number[] {
  const vec = new Array<number>(LOCAL_SEMANTIC_DIMENSIONS).fill(0);
  const text = `${feature.title}. ${feature.tags.join(' ')}. ${feature.overview}`.toLowerCase();

  // Dimensions 0..31: Explicit narrative & thematic concept matching
  for (let i = 0; i < THEMATIC_CONCEPTS.length; i += 1) {
    const concept = THEMATIC_CONCEPTS[i]!;
    let hits = 0;
    for (const term of concept.terms) {
      if (text.includes(term)) {
        hits += 1;
      }
    }
    if (hits > 0) {
      vec[i] = Math.min(2.2, 1.0 + Math.log1p(hits) * 0.7);
    }
  }

  // Dimensions 32..127: Sublinear signed projection over unigrams, bigrams & char 4-grams
  const words = text
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 140);

  const projectionSpan = LOCAL_SEMANTIC_DIMENSIONS - CONCEPT_COUNT;
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i]!;
    const h = fnv1aHash(w);
    const bucket = CONCEPT_COUNT + (h % projectionSpan);
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[bucket] = (vec[bucket] ?? 0) + sign * 0.45;

    if (i + 1 < words.length) {
      const bigram = `${w}_${words[i + 1]!}`;
      const bh = fnv1aHash(bigram, 1469598103);
      const bBucket = CONCEPT_COUNT + (bh % projectionSpan);
      const bSign = (bh & 1) === 0 ? 1 : -1;
      vec[bBucket] = (vec[bBucket] ?? 0) + bSign * 0.55;
    }

    if (w.length >= 5) {
      const gram = w.slice(0, 4);
      const gh = fnv1aHash(gram, 97);
      const gBucket = CONCEPT_COUNT + (gh % projectionSpan);
      const gSign = (gh & 1) === 0 ? 1 : -1;
      vec[gBucket] = (vec[gBucket] ?? 0) + gSign * 0.2;
    }
  }

  return normalizeDenseVector(vec);
}

async function fetchExternalEmbedding(
  endpoint: string,
  model: string,
  text: string
): Promise<number[] | null> {
  const safeEndpoint = normalizeServerUrl(endpoint);
  if (!safeEndpoint) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${safeEndpoint}/api/embeddings`, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt: text.slice(0, 2000) }),
      signal: controller.signal
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { embedding?: unknown };
    if (
      !Array.isArray(json.embedding)
      || json.embedding.length < 16
      || json.embedding.length > 4096
      || !json.embedding.every((v) => typeof v === 'number' && Number.isFinite(v))
    ) {
      return null;
    }
    return normalizeDenseVector(json.embedding);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateFeatureEmbedding(
  feature: MediaFeatureRecord,
  options?: { allowExternalProvider?: boolean }
): Promise<MediaEmbeddingRecord | null> {
  const mode = getSemanticProviderMode();
  if (mode === 'disabled') return null;

  const text = `${feature.title} (${feature.genres.join(', ')}) — ${feature.tags.join(', ')}. ${feature.overview}`.trim();
  if (text.length < 3) return null;

  let vector: number[] | null = null;
  let modelVersion = DEFAULT_LOCAL_EMBEDDING_MODEL;

  if (options?.allowExternalProvider && mode === 'ollama') {
    const endpoint = getEmbeddingEndpoint();
    const extModel = getEmbeddingModelName();
    if (endpoint) {
      vector = await fetchExternalEmbedding(endpoint, extModel, text);
      if (vector) {
        modelVersion = `ollama:${extModel}`;
      }
    }
  }

  if (!vector) {
    vector = computeLocalSemanticVector(feature);
    modelVersion = DEFAULT_LOCAL_EMBEDDING_MODEL;
  }

  return {
    itemId: feature.itemId,
    serverKey: feature.serverKey,
    modelVersion,
    contentHash: feature.contentHash,
    dimensions: vector.length,
    vector,
    updatedAt: Date.now()
  };
}

/**
 * Incrementally generates missing/stale semantic embeddings with bounded batch size
 * so ordinary homepage requests remain fast and non-blocking.
 */
export async function syncMissingEmbeddings(
  repo: OrbitRepository,
  serverKey: string,
  features: MediaFeatureRecord[],
  options?: { batchLimit?: number; allowExternalProvider?: boolean }
): Promise<Map<string, MediaEmbeddingRecord>> {
  const activeModel = getSemanticProviderMode() === 'ollama' && options?.allowExternalProvider
    ? `ollama:${getEmbeddingModelName()}`
    : DEFAULT_LOCAL_EMBEDDING_MODEL;

  let existing = repo.getEmbeddingsForServer(serverKey, activeModel);
  if (existing.size === 0 && activeModel !== DEFAULT_LOCAL_EMBEDDING_MODEL) {
    existing = repo.getEmbeddingsForServer(serverKey, DEFAULT_LOCAL_EMBEDDING_MODEL);
  }

  const batchLimit = Math.max(0, options?.batchLimit ?? 60);
  if (batchLimit === 0) {
    return existing;
  }

  const toCreate: MediaEmbeddingRecord[] = [];
  for (const f of features) {
    if (toCreate.length >= batchLimit) break;
    const prev = existing.get(f.itemId);
    if (prev && prev.contentHash === f.contentHash) {
      continue;
    }
    const generated = await generateFeatureEmbedding(f, {
      allowExternalProvider: options?.allowExternalProvider
    });
    if (generated) {
      toCreate.push(generated);
      existing.set(f.itemId, generated);
    }
  }

  if (toCreate.length > 0) {
    repo.upsertEmbeddings(toCreate);
  }

  return existing;
}
