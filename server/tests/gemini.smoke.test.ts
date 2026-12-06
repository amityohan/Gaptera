import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { describe, expect, it } from 'vitest';
import { resolveStructuringProfile } from '../src/config/structuringProfiles.js';
import { GeminiClient } from '../src/services/ai/geminiClient.js';
import { GeminiStructuringProvider } from '../src/services/structuring/geminiStructuringProvider.js';
import { validateStructuredDraft } from '../src/services/structuring/structuring.validator.js';
import { Types } from 'mongoose';

dotenv.config({ path: resolve(process.cwd(), '.env') });

const RUN_LIVE =
  process.env.RUN_LIVE_GEMINI_SMOKE_TESTS === 'true' &&
  Boolean(process.env.GEMINI_API_KEY?.trim());

describe.skipIf(!RUN_LIVE)(
  'Opt-in Live Gemini API Smoke Test (synthetic input only)',
  () => {
    it(
      'structures a tiny synthetic 2-page study snippet under the economy profile',
      async () => {
        const client = new GeminiClient({
          apiKey: process.env.GEMINI_API_KEY,
        });
        const provider = new GeminiStructuringProvider(client);
        const pageIdMap = new Map([
          [1, new Types.ObjectId()],
          [2, new Types.ObjectId()],
        ]);

        const rawDraft = await provider.structurePages({
          materialId: String(new Types.ObjectId()),
          originalFileName: 'synthetic-smoke-fixture.pdf',
          pageCount: 2,
          pages: [
            {
              pageNumber: 1,
              text: 'Active Recall: Testing yourself improves memory retrieval compared with passive rereading.',
            },
            {
              pageNumber: 2,
              text: 'Spaced Repetition: Reviewing concepts over increasing intervals stabilizes long-term retention.',
            },
          ],
          profile: resolveStructuringProfile('economy'),
        });

        const validated = validateStructuredDraft(rawDraft, pageIdMap);
        expect(validated.topics.length).toBeGreaterThanOrEqual(1);
        expect(validated.concepts.length).toBeGreaterThanOrEqual(1);
      },
      45_000,
    );
  },
);
