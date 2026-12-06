import { env } from '../../config/env.js';
import { geminiClient } from '../ai/geminiClient.js';
import { modelRouter } from '../ai/modelRouter.js';
import { GeminiStructuringProvider } from './geminiStructuringProvider.js';
import type { ContentStructuringProvider } from './structuring.types.js';
import { UnconfiguredStructuringProvider } from './unconfiguredStructuringProvider.js';

/**
 * Selects the default structuring provider from verified server configuration.
 * Tests inject deterministic providers directly through `createApp()` DI rather
 * than via any runtime environment toggle.
 */
export function createDefaultStructuringProvider(): ContentStructuringProvider {
  if (env.geminiApiKey.length > 0 && geminiClient.isConfigured) {
    return new GeminiStructuringProvider(geminiClient, modelRouter);
  }
  return new UnconfiguredStructuringProvider();
}
