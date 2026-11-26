export { buildOfflineHintPack, SUBJECT_HINT_BANK, TOPIC_HINT_OVERRIDES } from './offline/hintBank';
export { AiParseError, extractJsonObject, parseHintPackResponse } from './parser';
export {
  buildHintPackUserPrompt,
  buildStepExplainPrompt,
  JSON_REPAIR_PROMPT,
  SOCRATIC_SYSTEM_PROMPT,
} from './prompts';
export { anthropicProvider, buildAnthropicRequest } from './providers/anthropic';
export {
  buildCustomRequest,
  customProvider,
  LM_STUDIO_DEFAULT_BASE,
  OLLAMA_DEFAULT_BASE,
} from './providers/custom';
export { buildGeminiRequest, geminiProvider } from './providers/gemini';
export { AiHttpError, defaultHttpTransport, sendHttpWithRetry } from './providers/httpHelper';
export { offlineProvider } from './providers/offline';
export { buildOpenAiRequest, openaiProvider } from './providers/openai';
export { buildOpenRouterRequest, openrouterProvider } from './providers/openrouter';
export {
  AI_PROVIDER_LIST,
  AI_PROVIDERS,
  cacheKeyFor,
  explainStep,
  getHintPack,
  getProvider,
  type GetHintPackOptions,
  type GetHintPackResult,
} from './service';
export {
  canRevealFinalAnswer,
  getExposedFinalAnswer,
  getSocraticDotIndex,
  getVisibleSteps,
  initialSocraticState,
  socraticReducer,
} from './socratic';
export type {
  AiImagePart,
  AiMessage,
  AiProvider,
  AiRequest,
  AiResponse,
  HttpRequestSpec,
  HttpResponseSpec,
  HttpTransport,
  ProviderConfig,
  SocraticAction,
  SocraticPhase,
  SocraticResult,
  SocraticState,
} from './types';
export { AiSettingsSection } from './ui/AiSettingsSection';
export { SocraticPanel } from './ui/SocraticPanel';
