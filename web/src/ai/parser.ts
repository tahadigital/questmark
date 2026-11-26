import { ERROR_TYPE_ORDER } from '../core/taxonomy/labels';
import type { AiHintPack, AiProviderId, ErrorType } from '../core/types';

export class AiParseError extends Error {
  readonly rawText: string;

  constructor(message: string, rawText: string) {
    super(message);
    this.name = 'AiParseError';
    this.rawText = rawText;
  }
}

const VALID_ERROR_TYPES = new Set<string>(ERROR_TYPE_ORDER);

/**
 * Strips markdown code fences (```json ... ```) and extracts the first balanced JSON object `{ ... }`.
 * Handles prose wrapping around JSON cleanly.
 */
export function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new AiParseError('Boş AI yanıtı', raw);
  }

  // Strip fenced block if present
  const fenceMatch = trimmed.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  const start = candidate.indexOf('{');
  if (start === -1) {
    throw new AiParseError('JSON nesnesi bulunamadı', raw);
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return candidate.slice(start, i + 1);
      }
    }
  }

  throw new AiParseError('JSON nesnesi eksik veya kesik (kapanış parantezi yok)', raw);
}

function asNonEmptyString(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const cleaned = val.trim();
  return cleaned.length > 0 ? cleaned : null;
}

function coerceSteps(val: unknown): { title: string; body: string }[] {
  if (!Array.isArray(val)) return [];
  const out: { title: string; body: string }[] = [];
  for (let i = 0; i < val.length; i++) {
    const item = val[i];
    if (typeof item === 'string' && item.trim()) {
      out.push({ title: `Adım ${i + 1}`, body: item.trim() });
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const body = asNonEmptyString(rec.body) ?? asNonEmptyString(rec.text) ?? asNonEmptyString(rec.content);
      const title = asNonEmptyString(rec.title) ?? `Adım ${i + 1}`;
      if (body) {
        out.push({ title, body });
      }
    }
  }
  return out;
}

function coerceErrorTypes(val: unknown): ErrorType[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<ErrorType>();
  for (const item of val) {
    if (typeof item === 'string') {
      const normalized = item.trim().toLowerCase();
      if (VALID_ERROR_TYPES.has(normalized)) {
        seen.add(normalized as ErrorType);
      }
    }
  }
  return Array.from(seen);
}

function coerceConcepts(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((x) => (typeof x === 'string' ? x.trim() : ''))
    .filter((x) => x.length > 0)
    .slice(0, 8);
}

export interface ParseHintPackMeta {
  questionId: string;
  providerId: AiProviderId;
  model: string;
  createdAt?: number;
}

/**
 * Parses and validates raw LLM text into a complete AiHintPack.
 * Throws AiParseError on malformed or incomplete JSON so callers can retry once.
 */
export function parseHintPackResponse(raw: string, meta: ParseHintPackMeta): AiHintPack {
  const jsonSlice = extractJsonObject(raw);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonSlice);
  } catch (err) {
    throw new AiParseError(
      `JSON ayrıştırma hatası: ${err instanceof Error ? err.message : String(err)}`,
      raw,
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AiParseError('JSON kökü nesne değil', raw);
  }

  const obj = parsed as Record<string, unknown>;
  const microHint = asNonEmptyString(obj.microHint) ?? asNonEmptyString(obj.micro_hint);
  const strategy = asNonEmptyString(obj.strategy) ?? asNonEmptyString(obj.deeperHint);
  const steps = coerceSteps(obj.steps);

  if (!microHint && steps.length === 0) {
    throw new AiParseError('microHint ve steps alanları eksik', raw);
  }

  const finalAnswer =
    asNonEmptyString(obj.finalAnswer) ?? asNonEmptyString(obj.final_answer) ?? null;
  const distractorNote =
    asNonEmptyString(obj.distractorNote) ?? asNonEmptyString(obj.distractor_note) ?? null;
  const takeaway = asNonEmptyString(obj.takeaway) ?? asNonEmptyString(obj.goldenRule) ?? null;
  const likelyErrorTypes = coerceErrorTypes(obj.likelyErrorTypes ?? obj.likely_error_types);
  const concepts = coerceConcepts(obj.concepts);

  const safeMicroHint =
    microHint ?? 'Soru kökünde verilenleri ve senden isteneni tek cümlede ayırıp tekrar kontrol et.';
  const safeStrategy =
    strategy ??
    'Önce sorunun hangi temel kurala dayandığını belirle, ardından verilenleri adım adım yerine koy.';
  const safeSteps =
    steps.length > 0
      ? steps
      : [
          { title: 'Adım 1: Verilenleri ayır', body: safeMicroHint },
          { title: 'Adım 2: Yöntemi kur', body: safeStrategy },
        ];

  return {
    id: `${meta.questionId}:${meta.providerId}:${meta.model}`,
    questionId: meta.questionId,
    providerId: meta.providerId,
    model: meta.model,
    createdAt: meta.createdAt ?? Date.now(),
    microHint: safeMicroHint,
    strategy: safeStrategy,
    steps: safeSteps,
    finalAnswer,
    distractorNote,
    takeaway,
    likelyErrorTypes: likelyErrorTypes.length > 0 ? likelyErrorTypes : ['kavram'],
    concepts,
  };
}
