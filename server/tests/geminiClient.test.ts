import { Type } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';
import {
  GeminiClient,
  GeminiRequestError,
  type GeminiSdkAdapter,
} from '../src/services/ai/geminiClient.js';

function createMockAdapter(
  overrides: Partial<GeminiSdkAdapter> = {},
): GeminiSdkAdapter {
  return {
    countTokens: overrides.countTokens ?? vi.fn().mockResolvedValue({ totalTokens: 120 }),
    generateContent:
      overrides.generateContent ??
      vi.fn().mockResolvedValue({
        text: '{"topics":[],"concepts":[]}',
        usageMetadata: {
          promptTokenCount: 120,
          candidatesTokenCount: 40,
          thoughtsTokenCount: 0,
        },
      }),
  };
}

describe('GeminiClient', () => {
  it('throws PROVIDER_NOT_CONFIGURED when API key is missing and never creates SDK adapter', async () => {
    const adapterFactory = vi.fn();
    const client = new GeminiClient({
      apiKey: '   ',
      sdkAdapterFactory: adapterFactory,
    });

    expect(client.isConfigured).toBe(false);
    await expect(
      client.countTokens({
        modelId: 'gemini-3.1-flash-lite',
        contents: 'Hello',
      }),
    ).rejects.toMatchObject({
      code: 'PROVIDER_NOT_CONFIGURED',
      statusCode: 503,
    });
    expect(adapterFactory).not.toHaveBeenCalled();
  });

  it('maps invalid API key, unsupported model, and tier-unavailable errors without retrying or leaking secrets', async () => {
    const secretKey = 'AIza-FAKE-TEST-SECRET-KEY-9999';
    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error(`API_KEY_INVALID for key ${secretKey}`), {
          status: 401,
        }),
      )
      .mockRejectedValueOnce(
        Object.assign(new Error('Model gemini-99-unknown is not found'), {
          status: 404,
        }),
      )
      .mockRejectedValueOnce(
        Object.assign(
          new Error('Selected model not available on free tier without billing'),
          { status: 403 },
        ),
      );

    const client = new GeminiClient({
      apiKey: secretKey,
      maxRetries: 2,
      sleep: vi.fn().mockResolvedValue(undefined),
      sdkAdapterFactory: () => createMockAdapter({ generateContent }),
    });

    const baseReq = {
      modelId: 'gemini-3.1-flash-lite',
      contents: 'Page 1',
      systemInstruction: 'System',
      responseSchema: { type: Type.OBJECT },
      maxOutputTokens: 1024,
      thinkingLevel: 'minimal' as const,
    };

    const err1 = await client
      .generateStructuredJson(baseReq)
      .catch((e: unknown) => e);
    expect(err1).toMatchObject({
      code: 'PROVIDER_AUTH_FAILED',
      statusCode: 503,
    });
    expect((err1 as Error).message).not.toContain(secretKey);

    await expect(client.generateStructuredJson(baseReq)).rejects.toMatchObject({
      code: 'MODEL_UNSUPPORTED',
      statusCode: 422,
    });

    await expect(client.generateStructuredJson(baseReq)).rejects.toMatchObject({
      code: 'MODEL_UNAVAILABLE_FOR_TIER',
      statusCode: 422,
    });

    // None of those permanent errors may trigger retries
    expect(generateContent).toHaveBeenCalledTimes(3);
  });

  it('retries transient 429 rate-limit errors up to maxRetries and never retries quota exhaustion', async () => {
    const sleepSpy = vi.fn().mockResolvedValue(undefined);
    const rateThenSuccess = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error('Too many requests: rate limit'), {
          status: 429,
        }),
      )
      .mockResolvedValueOnce({
        text: '{"topics":[{"slug":"a","title":"A"}],"concepts":[]}',
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 30 },
      });

    const client = new GeminiClient({
      apiKey: 'test-key',
      maxRetries: 2,
      sleep: sleepSpy,
      sdkAdapterFactory: () => createMockAdapter({ generateContent: rateThenSuccess }),
    });

    const res = await client.generateStructuredJson({
      modelId: 'gemini-3.1-flash-lite',
      contents: 'Study text',
      systemInstruction: 'System',
      responseSchema: { type: Type.OBJECT },
      maxOutputTokens: 1024,
      thinkingLevel: 'minimal',
    });
    expect(res.text).toContain('"topics"');
    expect(rateThenSuccess).toHaveBeenCalledTimes(2);
    expect(sleepSpy).toHaveBeenCalledOnce();

    // Exhaustion on persistent 429
    const alwaysRateLimited = vi.fn().mockRejectedValue(
      Object.assign(new Error('Rate limit reached'), { status: 429 }),
    );
    const exhaustedClient = new GeminiClient({
      apiKey: 'test-key',
      maxRetries: 2,
      sleep: sleepSpy,
      sdkAdapterFactory: () =>
        createMockAdapter({ generateContent: alwaysRateLimited }),
    });

    await expect(
      exhaustedClient.generateStructuredJson({
        modelId: 'gemini-3.1-flash-lite',
        contents: 'Study text',
        systemInstruction: 'System',
        responseSchema: { type: Type.OBJECT },
        maxOutputTokens: 1024,
        thinkingLevel: 'minimal',
      }),
    ).rejects.toMatchObject({
      code: 'PROVIDER_RATE_LIMITED',
      statusCode: 429,
    });
    expect(alwaysRateLimited).toHaveBeenCalledTimes(3);

    // Daily/billing quota exhaustion must NOT retry
    const quotaFail = vi.fn().mockRejectedValue(
      Object.assign(new Error('You exceeded your current quota, check billing'), {
        status: 429,
      }),
    );
    const quotaClient = new GeminiClient({
      apiKey: 'test-key',
      maxRetries: 2,
      sleep: sleepSpy,
      sdkAdapterFactory: () => createMockAdapter({ generateContent: quotaFail }),
    });
    await expect(
      quotaClient.generateStructuredJson({
        modelId: 'gemini-3.1-flash-lite',
        contents: 'Study text',
        systemInstruction: 'System',
        responseSchema: { type: Type.OBJECT },
        maxOutputTokens: 1024,
        thinkingLevel: 'minimal',
      }),
    ).rejects.toMatchObject({
      code: 'PROVIDER_QUOTA_EXCEEDED',
      statusCode: 503,
    });
    expect(quotaFail).toHaveBeenCalledTimes(1);
  });

  it('aborts on timeout with mayHaveDispatched=true without retrying duplicate expensive calls', async () => {
    const generateContent = vi.fn(
      ({ config }) =>
        new Promise<{ text: string }>((_resolve, reject) => {
          config?.abortSignal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('Request aborted'), { name: 'AbortError' }));
          });
        }),
    );

    const client = new GeminiClient({
      apiKey: 'test-key',
      requestTimeoutMs: 25,
      maxRetries: 2,
      sdkAdapterFactory: () => createMockAdapter({ generateContent }),
    });

    const thrown = await client
      .generateStructuredJson({
        modelId: 'gemini-3.1-flash-lite',
        contents: 'Long text',
        systemInstruction: 'System',
        responseSchema: { type: Type.OBJECT },
        maxOutputTokens: 1024,
        thinkingLevel: 'minimal',
      })
      .catch((e: unknown) => e);

    expect(thrown).toBeInstanceOf(GeminiRequestError);
    expect(thrown).toMatchObject({
      code: 'STRUCTURING_TIMEOUT',
      statusCode: 504,
      mayHaveDispatched: true,
      outcomeType: 'timeout_uncertain',
    });
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it('rejects empty responses as INVALID_STRUCTURED_OUTPUT', async () => {
    const client = new GeminiClient({
      apiKey: 'test-key',
      sdkAdapterFactory: () =>
        createMockAdapter({
          generateContent: vi.fn().mockResolvedValue({ text: '   ' }),
        }),
    });

    await expect(
      client.generateStructuredJson({
        modelId: 'gemini-3.1-flash-lite',
        contents: 'Study text',
        systemInstruction: 'System',
        responseSchema: { type: Type.OBJECT },
        maxOutputTokens: 1024,
        thinkingLevel: 'minimal',
      }),
    ).rejects.toMatchObject({
      code: 'INVALID_STRUCTURED_OUTPUT',
      statusCode: 422,
    });
  });

  it('folds systemInstruction into countTokens contents without passing config.systemInstruction', async () => {
    const countTokensSpy = vi.fn().mockResolvedValue({ totalTokens: 75 });
    const client = new GeminiClient({
      apiKey: 'test-key',
      sdkAdapterFactory: () => createMockAdapter({ countTokens: countTokensSpy }),
    });

    const total = await client.countTokens({
      modelId: 'gemini-3.1-flash-lite',
      contents: 'Page 1 notes',
      systemInstruction: 'System rules',
    });

    expect(total).toBe(75);
    expect(countTokensSpy).toHaveBeenCalledOnce();
    const arg = countTokensSpy.mock.calls[0][0];
    expect(arg.contents).toBe('System rules\n\nPage 1 notes');
    expect(arg.config).not.toHaveProperty('systemInstruction');
  });
});
