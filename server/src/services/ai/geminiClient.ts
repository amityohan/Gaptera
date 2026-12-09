import {
  ApiError,
  GoogleGenAI,
  MediaResolution,
  ThinkingLevel,
  type GenerateContentConfig,
  type GenerateContentResponse,
  type Part,
  type Schema,
} from '@google/genai';
import { env } from '../../config/env.js';
import type { ThinkingLevelSetting } from '../../config/structuringProfiles.js';
import type { VisualResolutionTier } from '../../models/visualInterpretation.model.js';
import { ContentStructuringError } from '../structuring/structuring.types.js';
import type { RawGeminiUsageMetadata } from './budgetGuard.service.js';

export type GeminiContentInput = string | Part[];

export interface GeminiSdkAdapter {
  countTokens(params: {
    model: string;
    contents: GeminiContentInput;
    config?: { abortSignal?: AbortSignal };
  }): Promise<{ totalTokens?: number }>;
  generateContent(params: {
    model: string;
    contents: GeminiContentInput;
    config?: GenerateContentConfig;
  }): Promise<Pick<GenerateContentResponse, 'text' | 'usageMetadata'>>;
}

export interface GeminiClientOptions {
  apiKey?: string;
  requestTimeoutMs?: number;
  maxRetries?: number;
  sdkAdapterFactory?: (apiKey: string) => GeminiSdkAdapter;
  sleep?: (ms: number) => Promise<void>;
}

export interface GenerateStructuredJsonRequest {
  modelId: string;
  contents: GeminiContentInput;
  systemInstruction: string;
  responseSchema: Schema;
  maxOutputTokens: number;
  thinkingLevel: ThinkingLevelSetting;
  mediaResolution?: VisualResolutionTier;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface GenerateStructuredJsonResponse {
  text: string;
  usageMetadata?: RawGeminiUsageMetadata;
  durationMs: number;
  retryCount: number;
}

export class GeminiRequestError extends ContentStructuringError {
  readonly mayHaveDispatched: boolean;
  readonly outcomeType: 'failed' | 'timeout_uncertain';

  constructor(
    code: ContentStructuringError['code'],
    statusCode: number,
    message: string,
    options: {
      mayHaveDispatched?: boolean;
      outcomeType?: 'failed' | 'timeout_uncertain';
    } = {},
  ) {
    super(code, statusCode, message);
    this.name = 'GeminiRequestError';
    this.mayHaveDispatched = options.mayHaveDispatched ?? false;
    this.outcomeType = options.outcomeType ?? 'failed';
  }
}

function mapThinkingLevel(level: ThinkingLevelSetting): ThinkingLevel {
  switch (level) {
    case 'minimal':
      return ThinkingLevel.MINIMAL;
    case 'low':
      return ThinkingLevel.LOW;
    case 'medium':
      return ThinkingLevel.MEDIUM;
    case 'high':
      return ThinkingLevel.HIGH;
  }
}

function mapMediaResolution(tier: VisualResolutionTier): MediaResolution {
  switch (tier) {
    case 'low':
      return MediaResolution.MEDIA_RESOLUTION_LOW;
    case 'medium':
      return MediaResolution.MEDIA_RESOLUTION_MEDIUM;
    case 'high':
      return MediaResolution.MEDIA_RESOLUTION_HIGH;
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createDefaultSdkAdapter(apiKey: string): GeminiSdkAdapter {
  const ai = new GoogleGenAI({ apiKey });
  return {
    countTokens: (params) => ai.models.countTokens(params),
    generateContent: (params) => ai.models.generateContent(params),
  };
}

function extractStatusAndMessage(error: unknown): {
  status?: number;
  message: string;
  name: string;
} {
  if (error instanceof ApiError) {
    return {
      status: error.status,
      message: error.message ?? '',
      name: error.name ?? 'ApiError',
    };
  }
  if (error && typeof error === 'object') {
    const candidate = error as {
      status?: unknown;
      statusCode?: unknown;
      message?: unknown;
      name?: unknown;
    };
    const status =
      typeof candidate.status === 'number'
        ? candidate.status
        : typeof candidate.statusCode === 'number'
          ? candidate.statusCode
          : undefined;
    return {
      status,
      message: typeof candidate.message === 'string' ? candidate.message : '',
      name: typeof candidate.name === 'string' ? candidate.name : 'Error',
    };
  }
  return {
    message: typeof error === 'string' ? error : '',
    name: 'Error',
  };
}

function isTransientNetworkError(error: unknown, message: string): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  if (
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'EAI_AGAIN'
  ) {
    return true;
  }
  return /network|fetch failed|socket hang up|econnreset|temporarily unavailable/i.test(
    message,
  );
}

/**
 * Maps Gemini SDK / HTTP errors into safe client-facing errors while distinguishing
 * retryable transient failures from quota/auth/model errors and scrubbing secrets.
 */
function classifyGeminiError(
  error: unknown,
  timedOut: boolean,
): { mapped: GeminiRequestError; retryable: boolean } {
  if (error instanceof GeminiRequestError) {
    return {
      mapped: error,
      retryable: error.code === 'PROVIDER_RATE_LIMITED',
    };
  }

  const { status, message, name } = extractStatusAndMessage(error);
  const lower = message.toLowerCase();

  if (timedOut || name === 'AbortError' || lower.includes('aborted')) {
    return {
      mapped: new GeminiRequestError(
        'STRUCTURING_TIMEOUT',
        504,
        'Gemini content structuring request timed out',
        { mayHaveDispatched: true, outcomeType: 'timeout_uncertain' },
      ),
      retryable: false,
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('permission denied')
  ) {
    if (
      lower.includes('tier') ||
      lower.includes('billing') ||
      lower.includes('free tier') ||
      lower.includes('not available in your country')
    ) {
      return {
        mapped: new GeminiRequestError(
          'MODEL_UNAVAILABLE_FOR_TIER',
          422,
          'Selected Gemini model is unavailable for the configured API tier',
          { mayHaveDispatched: false },
        ),
        retryable: false,
      };
    }

    return {
      mapped: new GeminiRequestError(
        'PROVIDER_AUTH_FAILED',
        503,
        'Gemini provider authentication failed. Check server API key configuration.',
        { mayHaveDispatched: false },
      ),
      retryable: false,
    };
  }

  if (
    status === 404 ||
    lower.includes('is not found') ||
    lower.includes('not supported for generatecontent') ||
    lower.includes('unsupported model') ||
    lower.includes('unknown model')
  ) {
    return {
      mapped: new GeminiRequestError(
        'MODEL_UNSUPPORTED',
        422,
        'Configured Gemini model is unsupported or unavailable',
        { mayHaveDispatched: false },
      ),
      retryable: false,
    };
  }

  if (
    lower.includes('exceeded your current quota') ||
    lower.includes('quota exhausted') ||
    lower.includes('daily limit') ||
    lower.includes('billing') ||
    (status === 429 && lower.includes('quota'))
  ) {
    return {
      mapped: new GeminiRequestError(
        'PROVIDER_QUOTA_EXCEEDED',
        503,
        'Gemini API quota exceeded. Please try again later.',
        { mayHaveDispatched: false },
      ),
      retryable: false,
    };
  }

  if (
    status === 429 ||
    lower.includes('rate limit') ||
    lower.includes('resource_exhausted') ||
    lower.includes('too many requests')
  ) {
    return {
      mapped: new GeminiRequestError(
        'PROVIDER_RATE_LIMITED',
        429,
        'Gemini API rate limit reached. Please retry shortly.',
        { mayHaveDispatched: false },
      ),
      retryable: true,
    };
  }

  if (status === 400 || lower.includes('invalid argument')) {
    return {
      mapped: new GeminiRequestError(
        'STRUCTURING_FAILED',
        500,
        'Gemini rejected the structuring request configuration',
        { mayHaveDispatched: false },
      ),
      retryable: false,
    };
  }

  if (
    (status !== undefined && status >= 500) ||
    isTransientNetworkError(error, message)
  ) {
    return {
      mapped: new GeminiRequestError(
        'STRUCTURING_FAILED',
        500,
        'Gemini service encountered a temporary error',
        { mayHaveDispatched: true },
      ),
      retryable: true,
    };
  }

  return {
    mapped: new GeminiRequestError(
      'STRUCTURING_FAILED',
      500,
      'Gemini content structuring request failed',
      { mayHaveDispatched: true },
    ),
    retryable: false,
  };
}

/**
 * Server-only wrapper around the official `@google/genai` SDK with explicit
 * timeout enforcement, bounded transient retries, and safe error classification.
 */
export class GeminiClient {
  private readonly apiKey: string;
  private readonly requestTimeoutMs: number;
  private readonly maxRetries: number;
  private readonly sdkAdapterFactory: (apiKey: string) => GeminiSdkAdapter;
  private readonly sleep: (ms: number) => Promise<void>;
  private cachedAdapter: GeminiSdkAdapter | null = null;

  constructor(options: GeminiClientOptions = {}) {
    this.apiKey = (options.apiKey ?? env.geminiApiKey).trim();
    this.requestTimeoutMs =
      options.requestTimeoutMs ?? env.geminiRequestTimeoutMs;
    this.maxRetries = Math.max(0, options.maxRetries ?? env.geminiMaxRetries);
    this.sdkAdapterFactory =
      options.sdkAdapterFactory ?? createDefaultSdkAdapter;
    this.sleep = options.sleep ?? defaultSleep;
  }

  get isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  private getAdapterOrThrow(): GeminiSdkAdapter {
    if (!this.isConfigured) {
      throw new GeminiRequestError(
        'PROVIDER_NOT_CONFIGURED',
        503,
        'Gemini API key is not configured on the server',
      );
    }
    if (!this.cachedAdapter) {
      this.cachedAdapter = this.sdkAdapterFactory(this.apiKey);
    }
    return this.cachedAdapter;
  }

  private async runWithTimeout<T>(
    timeoutMs: number,
    fn: (signal: AbortSignal) => Promise<T>,
    externalSignal?: AbortSignal,
  ): Promise<T> {
    if (externalSignal?.aborted) {
      throw new GeminiRequestError(
        'STRUCTURING_FAILED',
        503,
        'Structuring request was cancelled during shutdown',
        { mayHaveDispatched: false },
      );
    }

    const controller = new AbortController();
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onExternalAbort = () => {
      controller.abort();
    };
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          controller.abort();
          reject(
            new GeminiRequestError(
              'STRUCTURING_TIMEOUT',
              504,
              'Gemini content structuring request timed out',
              { mayHaveDispatched: true, outcomeType: 'timeout_uncertain' },
            ),
          );
        }, timeoutMs);
      });

      return await Promise.race([fn(controller.signal), timeoutPromise]);
    } catch (error) {
      if (externalSignal?.aborted && !timedOut) {
        throw new GeminiRequestError(
          'STRUCTURING_FAILED',
          503,
          'Structuring request was cancelled during shutdown',
          { mayHaveDispatched: true },
        );
      }
      const { mapped } = classifyGeminiError(error, timedOut);
      throw mapped;
    } finally {
      externalSignal?.removeEventListener('abort', onExternalAbort);
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  async countTokens(params: {
    modelId: string;
    contents: GeminiContentInput;
    systemInstruction?: string;
    timeoutMs?: number;
    signal?: AbortSignal;
  }): Promise<number> {
    const adapter = this.getAdapterOrThrow();
    const timeoutMs = params.timeoutMs ?? this.requestTimeoutMs;
    const countableContents: GeminiContentInput =
      typeof params.contents === 'string'
        ? params.systemInstruction
          ? `${params.systemInstruction}\n\n${params.contents}`
          : params.contents
        : params.systemInstruction
          ? [{ text: params.systemInstruction }, ...params.contents]
          : params.contents;

    try {
      const result = await this.runWithTimeout(
        timeoutMs,
        (abortSignal) =>
          adapter.countTokens({
            model: params.modelId,
            contents: countableContents,
            config: {
              abortSignal,
            },
          }),
        params.signal,
      );
      if (
        typeof result.totalTokens !== 'number' ||
        !Number.isFinite(result.totalTokens) ||
        result.totalTokens < 0
      ) {
        if (typeof params.contents === 'string') {
          return Math.ceil(params.contents.length / 4);
        }
        // Conservative multimodal fallback when token count is absent
        return params.contents.reduce((sum, part) => {
          if (typeof part.text === 'string') {
            return sum + Math.ceil(part.text.length / 4);
          }
          if (part.inlineData) {
            return sum + 1024;
          }
          return sum;
        }, 0);
      }
      return Math.floor(result.totalTokens);
    } catch (error) {
      const { mapped } = classifyGeminiError(error, false);
      throw mapped;
    }
  }

  async generateStructuredJson(
    request: GenerateStructuredJsonRequest,
  ): Promise<GenerateStructuredJsonResponse> {
    const adapter = this.getAdapterOrThrow();
    const timeoutMs = request.timeoutMs ?? this.requestTimeoutMs;
    const startedAt = Date.now();

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      if (request.signal?.aborted) {
        throw new GeminiRequestError(
          'STRUCTURING_FAILED',
          503,
          'Structuring request was cancelled during shutdown',
          { mayHaveDispatched: false },
        );
      }

      let timedOut = false;
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const onExternalAbort = () => {
        controller.abort();
      };
      request.signal?.addEventListener('abort', onExternalAbort, { once: true });

      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            timedOut = true;
            controller.abort();
            reject(
              new GeminiRequestError(
                'STRUCTURING_TIMEOUT',
                504,
                'Gemini content structuring request timed out',
                { mayHaveDispatched: true, outcomeType: 'timeout_uncertain' },
              ),
            );
          }, timeoutMs);
        });

        const response = await Promise.race([
          adapter.generateContent({
            model: request.modelId,
            contents: request.contents,
            config: {
              systemInstruction: request.systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: request.responseSchema,
              maxOutputTokens: request.maxOutputTokens,
              thinkingConfig: {
                thinkingLevel: mapThinkingLevel(request.thinkingLevel),
              },
              ...(request.mediaResolution
                ? { mediaResolution: mapMediaResolution(request.mediaResolution) }
                : {}),
              abortSignal: controller.signal,
            },
          }),
          timeoutPromise,
        ]);

        const text = response.text?.trim() ?? '';
        if (!text) {
          throw new GeminiRequestError(
            'INVALID_STRUCTURED_OUTPUT',
            422,
            'Gemini returned an empty structured response',
            { mayHaveDispatched: true, outcomeType: 'failed' },
          );
        }

        return {
          text,
          usageMetadata: response.usageMetadata as
            | RawGeminiUsageMetadata
            | undefined,
          durationMs: Math.max(0, Date.now() - startedAt),
          retryCount: attempt,
        };
      } catch (error) {
        if (request.signal?.aborted && !timedOut) {
          throw new GeminiRequestError(
            'STRUCTURING_FAILED',
            503,
            'Structuring request was cancelled during shutdown',
            { mayHaveDispatched: true },
          );
        }
        if (error instanceof GeminiRequestError && error.code === 'INVALID_STRUCTURED_OUTPUT') {
          throw error;
        }

        const { mapped, retryable } = classifyGeminiError(error, timedOut);
        const canRetry =
          retryable && attempt < this.maxRetries && !request.signal?.aborted;

        if (!canRetry) {
          throw mapped;
        }

        const baseDelay = Math.min(4000, 300 * 2 ** attempt);
        const jitter = Math.floor(Math.random() * 150);
        await this.sleep(baseDelay + jitter);
      } finally {
        request.signal?.removeEventListener('abort', onExternalAbort);
        if (timer !== undefined) {
          clearTimeout(timer);
        }
      }
    }

    throw new GeminiRequestError(
      'STRUCTURING_FAILED',
      500,
      'Gemini content structuring failed after retry exhaustion',
    );
  }
}

export const geminiClient = new GeminiClient();
