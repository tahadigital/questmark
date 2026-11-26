import type { AiHintPack, AiProviderId, ErrorType } from '../core/types';

export interface AiImagePart {
  mime: string;
  base64: string;
}

export interface AiMessage {
  role: 'user' | 'assistant';
  text: string;
  images?: AiImagePart[];
}

export interface AiRequest {
  system: string;
  messages: AiMessage[];
  json: boolean;
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
}

export interface AiResponse {
  text: string;
  usage?: {
    input: number;
    output: number;
  };
}

export interface ProviderConfig {
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export interface HttpRequestSpec {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface HttpResponseSpec {
  status: number;
  text: string;
}

export type HttpTransport = (req: HttpRequestSpec) => Promise<HttpResponseSpec>;

export interface AiProvider {
  id: AiProviderId;
  label: string;
  shortDesc: string;
  supportsVision: boolean;
  needsKey: boolean;
  defaultModel: string;
  suggestedModels: string[];
  defaultBaseUrl?: string;
  complete(req: AiRequest, cfg: ProviderConfig, transport?: HttpTransport): Promise<AiResponse>;
  listModels?(cfg: ProviderConfig, transport?: HttpTransport): Promise<string[]>;
  test(cfg: ProviderConfig, transport?: HttpTransport): Promise<{ ok: boolean; message: string; latencyMs?: number }>;
}

export interface SocraticResult {
  hintLevel: 0 | 1 | 2 | 3;
  solvedAfterHint: boolean;
  errorType: ErrorType | null;
  reflection: string;
}

export type SocraticPhase =
  | 'idle'
  | 'loading'
  | 'hint1'
  | 'hint2'
  | 'steps'
  | 'reveal'
  | 'reflect'
  | 'saved';

export interface SocraticState {
  phase: SocraticPhase;
  pack: AiHintPack | null;
  offline: boolean;
  error: string | null;
  stepIndex: number;
  hintLevel: 0 | 1 | 2 | 3;
  solvedAfterHint: boolean;
  selectedErrorType: ErrorType | null;
  reflection: string;
  takeawayAdded: boolean;
}

export type SocraticAction =
  | { type: 'OPEN' }
  | { type: 'LOADED'; pack: AiHintPack; offline: boolean; error?: string }
  | { type: 'NEXT_HINT' }
  | { type: 'JUMP_TO_STEPS' }
  | { type: 'NEXT_STEP' }
  | { type: 'SOLVED_AFTER_HINT' }
  | { type: 'REVEAL_SOLUTION' }
  | { type: 'START_REFLECT' }
  | { type: 'SELECT_ERROR'; errorType: ErrorType }
  | { type: 'SET_REFLECTION'; text: string }
  | { type: 'MARK_TAKEAWAY_ADDED' }
  | { type: 'SAVED' }
  | { type: 'RESET' };
