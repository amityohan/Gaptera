import {
  ContentStructuringError,
  type ContentStructuringProvider,
  type RawStructuredMaterialDraft,
} from './structuring.types.js';

/**
 * Default production placeholder until an external AI structuring provider
 * (e.g. Gemini in Phase 5C) is explicitly configured.
 */
export class UnconfiguredStructuringProvider
  implements ContentStructuringProvider
{
  readonly isConfigured = false;

  async structurePages(): Promise<RawStructuredMaterialDraft> {
    throw new ContentStructuringError(
      'PROVIDER_NOT_CONFIGURED',
      503,
      'Content structuring provider is not configured',
    );
  }
}
