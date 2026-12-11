// DeepSeek chat configuration.
//
// The API key isn't shipped — it's prompted from the user and stored in
// localStorage on devices they explicitly arm. Calls go directly from the
// browser to api.deepseek.com (CORS-permitting).

export const DEEPSEEK_API_BASE = 'https://api.deepseek.com';
export const DEEPSEEK_KEY_STORAGE_KEY = '120cell_deepseek_key';

// max-output ceilings per model (tokens). Input window is 1,048,576 across
// the v4 family; the legacy chat/reasoner have a smaller window.
export const DEEPSEEK_MODELS: ReadonlyArray<{
  id: string;
  label: string;
  v4: boolean;
  maxOutput: number;
}> = [
  { id: 'deepseek-v4-pro',   label: 'v4-pro (default)',  v4: true,  maxOutput: 384_000 },
  { id: 'deepseek-v4-flash', label: 'v4-flash',          v4: true,  maxOutput: 131_072 },
  { id: 'deepseek-chat',     label: 'chat (legacy)',     v4: false, maxOutput: 8_192 },
  { id: 'deepseek-reasoner', label: 'reasoner (legacy)', v4: false, maxOutput: 8_192 },
];

export const DEFAULT_MODEL = 'deepseek-v4-pro';
export const DEFAULT_TEMPERATURE = 1.0;
export const DEFAULT_MAX_TOKENS = 32000;
export const DEFAULT_REASONING: 'low' | 'medium' | 'high' = 'medium';
export const DEFAULT_THINKING = true;

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatParams {
  model: string;
  temperature: number;
  maxTokens: number;
  reasoningEffort: 'low' | 'medium' | 'high';
  thinking: boolean;
  systemPrompt: string;
}

export interface DeepSeekUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

// MMR-8-needle benchmark points. Used to estimate retrieval-quality
// decay as the prompt window grows. Pairs are [tokens, mmr].
type MmrCurve = ReadonlyArray<readonly [tokens: number, mmr: number]>;

const MMR_V4_PRO: MmrCurve = [
  [8_000, 0.90], [16_000, 0.85], [32_000, 0.94], [64_000, 0.90],
  [128_000, 0.92], [256_000, 0.82], [512_000, 0.66], [1_024_000, 0.59],
];
const MMR_V4_FLASH: MmrCurve = [
  [8_000, 0.91], [16_000, 0.84], [32_000, 0.87], [64_000, 0.85],
  [128_000, 0.87], [256_000, 0.76], [512_000, 0.60], [1_024_000, 0.49],
];

export function mmrCurveFor(modelId: string): MmrCurve | null {
  if (modelId === 'deepseek-v4-pro')   return MMR_V4_PRO;
  if (modelId === 'deepseek-v4-flash') return MMR_V4_FLASH;
  return null;
}

// Linear interpolation between table points; clamps at the ends so we
// never extrapolate into invented territory.
export function estimateMmr(curve: MmrCurve, tokens: number): number {
  if (tokens <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [t1, m1] = curve[i];
    if (tokens <= t1) {
      const [t0, m0] = curve[i - 1];
      const f = (tokens - t0) / (t1 - t0);
      return m0 + (m1 - m0) * f;
    }
  }
  return curve[curve.length - 1][1];
}

// ~4 chars/token rule-of-thumb for English. Good enough for a live
// preview; corrected from API `usage` after every response.
export const estimateTokens = (s: string): number =>
  Math.ceil(s.length / 4);

export const HEAT_MAX_TOKENS = 1_024_000;
export const heatLevel = (tokens: number): number =>
  Math.max(0, Math.min(1, tokens / HEAT_MAX_TOKENS));
