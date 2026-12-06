import { env } from '../../config/env.js';
import type {
  StructuringProfileConfig,
  ThinkingLevelSetting,
} from '../../config/structuringProfiles.js';
import { ContentStructuringError } from '../structuring/structuring.types.js';

export type StructuringStageName =
  | 'text_structuring'
  | 'visual_analysis'
  | 'learning_evaluation';

export interface ModelRoutingConfig {
  fastModelId: string;
  standardModelId: string;
}

export interface ModelRouteSelection {
  stage: StructuringStageName;
  modelId: string;
  maxOutputTokens: number;
  thinkingLevel: ThinkingLevelSetting;
  escalated: boolean;
}

/**
 * Maps processing stage and profile to configured Gemini model identifiers.
 * Escalation to the standard model is disabled in Phase 5C.1 until benchmarks
 * justify it.
 */
export class ModelRouter {
  private readonly configProvider: () => ModelRoutingConfig;

  constructor(
    configOrProvider:
      | ModelRoutingConfig
      | (() => ModelRoutingConfig) = () => ({
      fastModelId: env.geminiModelFast,
      standardModelId: env.geminiModelStandard,
    }),
  ) {
    this.configProvider =
      typeof configOrProvider === 'function'
        ? configOrProvider
        : () => configOrProvider;
  }

  selectRoute(
    stage: StructuringStageName,
    profile: StructuringProfileConfig,
  ): ModelRouteSelection {
    const config = this.configProvider();
    const modelId = config.fastModelId.trim();

    if (!modelId) {
      throw new ContentStructuringError(
        'MODEL_UNSUPPORTED',
        422,
        'No primary Gemini model is configured for text structuring',
      );
    }

    const maxOutputTokens =
      stage === 'visual_analysis' || stage === 'learning_evaluation'
        ? Math.min(profile.maxOutputTokensPerCall, 2048)
        : profile.maxOutputTokensPerCall;

    return {
      stage,
      modelId,
      maxOutputTokens,
      thinkingLevel: profile.thinkingLevel,
      escalated: false,
    };
  }
}

export const modelRouter = new ModelRouter();
