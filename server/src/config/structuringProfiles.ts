import { ContentStructuringError } from '../services/structuring/structuring.types.js';
import { AppError } from '../utils/appError.js';
import { env } from './env.js';

export type AvailableStructuringProfile = 'economy' | 'balanced';
export type ReservedStructuringProfile = 'visual_rich';
export type ThinkingLevelSetting = 'minimal' | 'low' | 'medium' | 'high';

export interface StructuringProfileConfig {
  readonly name: AvailableStructuringProfile;
  readonly maxCostUsd: number;
  readonly maxInputTokens: number;
  readonly maxOutputTokens: number;
  readonly maxOutputTokensPerCall: number;
  readonly maxRequests: number;
  readonly thinkingLevel: ThinkingLevelSetting;
  readonly conciseMode: boolean;
}

export interface ProfileBudgetOverrides {
  economyMaxCostUsd?: number;
  balancedMaxCostUsd?: number;
  defaultProfile?: AvailableStructuringProfile;
}

export function buildProfileRegistry(
  overrides: ProfileBudgetOverrides = {},
): Record<AvailableStructuringProfile, StructuringProfileConfig> {
  return {
    economy: {
      name: 'economy',
      maxCostUsd:
        overrides.economyMaxCostUsd ?? env.structuringMaxCostUsdEconomy,
      maxInputTokens: 120_000,
      maxOutputTokens: 20_000,
      maxOutputTokensPerCall: 4096,
      maxRequests: 10,
      thinkingLevel: 'minimal',
      conciseMode: true,
    },
    balanced: {
      name: 'balanced',
      maxCostUsd:
        overrides.balancedMaxCostUsd ?? env.structuringMaxCostUsdBalanced,
      maxInputTokens: 400_000,
      maxOutputTokens: 60_000,
      maxOutputTokensPerCall: 6144,
      maxRequests: 25,
      thinkingLevel: 'low',
      conciseMode: false,
    },
  };
}

/**
 * Resolves an incoming profile name into a server-validated configuration.
 * Unknown profile names return HTTP 400; `visual_rich` is reserved for future
 * premium access and is always rejected with HTTP 403 in Phase 5C.1.
 */
export function resolveStructuringProfile(
  rawProfile?: unknown,
  overrides: ProfileBudgetOverrides = {},
): StructuringProfileConfig {
  const registry = buildProfileRegistry(overrides);
  const defaultName = overrides.defaultProfile ?? env.structuringDefaultProfile;

  if (rawProfile === undefined || rawProfile === null) {
    return registry[defaultName];
  }

  if (typeof rawProfile !== 'string') {
    throw new AppError(400, 'Processing profile must be a string');
  }

  const normalized = rawProfile.trim().toLowerCase();
  if (!normalized) {
    return registry[defaultName];
  }

  if (normalized === 'visual_rich') {
    throw new ContentStructuringError(
      'PROFILE_NOT_AVAILABLE',
      403,
      'The "visual_rich" processing profile is reserved for a future premium release and is not available',
    );
  }

  if (normalized === 'economy' || normalized === 'balanced') {
    return registry[normalized];
  }

  throw new AppError(
    400,
    'Unsupported processing profile. Supported profiles: economy, balanced',
  );
}

/**
 * Resolves a user-initiated structuring profile request for the current MVP.
 * Defaults to `economy` and blocks `balanced` and `visual_rich` with HTTP 403
 * while preserving the internal `balanced` profile configuration for future use.
 */
export function resolveUserStructuringProfile(
  rawProfile?: unknown,
  overrides: ProfileBudgetOverrides = {},
): StructuringProfileConfig {
  const registry = buildProfileRegistry(overrides);

  if (rawProfile === undefined || rawProfile === null) {
    return registry.economy;
  }

  if (typeof rawProfile !== 'string') {
    throw new AppError(400, 'Processing profile must be a string');
  }

  const normalized = rawProfile.trim().toLowerCase();
  if (!normalized || normalized === 'economy') {
    return registry.economy;
  }

  if (normalized === 'balanced' || normalized === 'visual_rich') {
    throw new ContentStructuringError(
      'PROFILE_NOT_AVAILABLE',
      403,
      `The "${normalized}" processing profile is not available for user-initiated structuring`,
    );
  }

  throw new AppError(
    400,
    'Unsupported processing profile. Supported profile: economy',
  );
}
