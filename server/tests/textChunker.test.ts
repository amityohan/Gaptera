import { describe, expect, it, vi } from 'vitest';
import {
  buildTextChunks,
  extractPageStructuralSignals,
} from '../src/services/structuring/textChunker.service.js';

// Deterministic word-based mock token counter (1 token per whitespace-separated word)
async function wordTokenCounter(text: string): Promise<number> {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words.length;
}

describe('TextChunker (Phase 5C.3 text-first chunking)', () => {
  it('extracts headings and figure/table captions cleanly', () => {
    const signals = extractPageStructuralSignals(
      [
        '# Chapter 1: Memory Consolidation',
        'Active recall strengthens synaptic pathways.',
        'Figure 1: Hippocampal-neocortical dialogue during sleep',
        'Table 2: Comparison of spaced vs massed practice',
      ].join('\n'),
    );

    expect(signals.headings).toContain('Chapter 1: Memory Consolidation');
    expect(signals.captions).toEqual([
      'Figure 1: Hippocampal-neocortical dialogue during sleep',
      'Table 2: Comparison of spaced vs massed practice',
    ]);
  });

  it('groups pages with exact MaterialPage IDs, skips empty pages, and applies prompt/schema overhead', async () => {
    const countSpy = vi.fn(wordTokenCounter);
    const result = await buildTextChunks(
      [
        {
          pageNumber: 1,
          materialPageId: 'page-id-1',
          text: 'Chapter 1 Retrieval\nActive recall improves long-term retention.',
        },
        {
          pageNumber: 2,
          materialPageId: 'page-id-2',
          text: '   \n\t  ',
        },
        {
          pageNumber: 3,
          materialPageId: 'page-id-3',
          text: 'Spacing distributes study sessions.\nFigure 2: Forgetting curve',
        },
      ],
      {
        maxChunkTokens: 800,
        promptSchemaOverheadTokens: 200,
        overlapTokens: 20,
        maxChunks: 10,
        countTokens: countSpy,
      },
    );

    expect(result.effectiveChunkTokenBudget).toBe(600);
    expect(result.emptyPageNumbers).toEqual([2]);
    expect(result.eligiblePageNumbers).toEqual([1, 3]);
    expect(result.coveredPageNumbers).toEqual([1, 3]);
    expect(result.uncoveredPageNumbers).toEqual([]);
    expect(result.incompleteCoverage).toBe(false);
    expect(result.chunks).toHaveLength(1);
    expect(result.chunks[0].pageNumbers).toEqual([1, 3]);
    expect(result.chunks[0].materialPageIds).toEqual(['page-id-1', 'page-id-3']);
    expect(result.chunks[0].captions).toContain('Figure 2: Forgetting curve');
    expect(result.chunks[0].contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(countSpy).toHaveBeenCalled();
  });

  it('splits very long single pages on sentence boundaries and preserves overlap without cutting sentences', async () => {
    const sentences = Array.from(
      { length: 24 },
      (_, i) =>
        `Sentence number ${i + 1} explains how retrieval practice builds durable conceptual knowledge across study intervals.`,
    );
    const longPageText = sentences.join(' ');

    const result = await buildTextChunks(
      [{ pageNumber: 1, materialPageId: 'long-page-1', text: longPageText }],
      {
        maxChunkTokens: 512,
        promptSchemaOverheadTokens: 256, // effective budget = 256 tokens
        overlapTokens: 30,
        maxChunks: 10,
        countTokens: wordTokenCounter,
      },
    );

    expect(result.chunks.length).toBeGreaterThan(1);
    expect(result.incompleteCoverage).toBe(false);
    for (const chunk of result.chunks) {
      expect(chunk.pageNumbers).toEqual([1]);
      expect(chunk.materialPageIds).toEqual(['long-page-1']);
      expect(chunk.estimatedTokens).toBeLessThanOrEqual(256);
    }
    expect(result.chunks[1].hasOverlapPrefix).toBe(true);
    expect(result.chunks[1].text).toContain('Context Overlap');
  });

  it('reports incomplete coverage explicitly when chunks exceed maxChunks instead of silently dropping pages', async () => {
    const pages = Array.from({ length: 6 }, (_, i) => ({
      pageNumber: i + 1,
      materialPageId: `p-${i + 1}`,
      text: Array.from(
        { length: 20 },
        (_, j) => `Page ${i + 1} fact ${j + 1} explains a distinct testable mechanism in cognitive science.`,
      ).join(' '),
    }));

    const result = await buildTextChunks(pages, {
      maxChunkTokens: 512,
      promptSchemaOverheadTokens: 256, // effective budget = 256 tokens -> 1 page per chunk
      overlapTokens: 0,
      maxChunks: 3,
      countTokens: wordTokenCounter,
    });

    expect(result.chunks).toHaveLength(3);
    expect(result.incompleteCoverage).toBe(true);
    expect(result.coveredPageNumbers).toEqual([1, 2, 3]);
    expect(result.uncoveredPageNumbers).toEqual([4, 5, 6]);
    expect(result.coverageReason).toContain('exceeding the configured limit of 3 chunks');
  });
});
