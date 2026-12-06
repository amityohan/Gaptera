import crypto from 'node:crypto';
import { env } from '../../config/env.js';

export interface ChunkerPageInput {
  pageNumber: number;
  materialPageId?: string;
  text: string;
}

export interface TextChunkingOptions {
  maxChunkTokens?: number;
  overlapTokens?: number;
  maxChunks?: number;
  promptSchemaOverheadTokens?: number;
  countTokens: (text: string) => Promise<number>;
}

export interface TextChunk {
  chunkId: string;
  index: number;
  text: string;
  pageNumbers: number[];
  materialPageIds: string[];
  headings: string[];
  captions: string[];
  estimatedTokens: number;
  contentHash: string;
  hasOverlapPrefix: boolean;
}

export interface TextChunkingResult {
  chunks: TextChunk[];
  totalPages: number;
  eligiblePageNumbers: number[];
  emptyPageNumbers: number[];
  coveredPageNumbers: number[];
  uncoveredPageNumbers: number[];
  incompleteCoverage: boolean;
  coverageReason: string | null;
  effectiveChunkTokenBudget: number;
}

interface PageSegment {
  pageNumber: number;
  materialPageId?: string;
  text: string;
  headings: string[];
  captions: string[];
  startsWithHeading: boolean;
}

const HEADING_PATTERNS: RegExp[] = [
  /^#{1,6}\s+\S+/,
  /^(chapter|section|unit|module|part)\s+\d+/i,
  /^\d+(?:\.\d+)*\s+[A-Z][^\n]{2,110}$/,
  /^[A-Z][A-Z0-9\s:&,\-()]{4,80}$/,
];

const CAPTION_PATTERN =
  /^(figure|fig\.?|table|diagram|chart|exhibit|graph|image)\s*\d*[\s:.\-–—]/i;

export function extractPageStructuralSignals(text: string): {
  headings: string[];
  captions: string[];
} {
  const headings: string[] = [];
  const captions: string[] = [];
  const lines = text.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.length > 160) {
      continue;
    }

    if (CAPTION_PATTERN.test(line)) {
      captions.push(line);
      continue;
    }

    if (
      line.length <= 120 &&
      !line.endsWith('.') &&
      HEADING_PATTERNS.some((pattern) => pattern.test(line))
    ) {
      headings.push(line.replace(/^#{1,6}\s+/, '').trim());
    }
  }

  return {
    headings: [...new Set(headings)],
    captions: [...new Set(captions)],
  };
}

function splitIntoSentences(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return [];
  }

  // Split on sentence boundaries while keeping paragraphs separated cleanly.
  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const units: string[] = [];

  for (const para of paragraphs) {
    const sentences = para
      .split(/(?<=[.!?])\s+(?=[A-Z0-9(\["'])/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length === 0) {
      units.push(para);
    } else {
      units.push(...sentences);
    }
  }

  return units;
}

function formatPageBlock(pageNumber: number, body: string): string {
  return `[Page ${pageNumber}]\n${body.trim()}`;
}

function hashChunkPayload(chunk: {
  pageNumbers: number[];
  headings: string[];
  captions: string[];
  text: string;
}): string {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        pageNumbers: chunk.pageNumbers,
        headings: chunk.headings,
        captions: chunk.captions,
        text: chunk.text,
      }),
    )
    .digest('hex');
}

async function splitLongTextByTokenBudget(
  pageNumber: number,
  text: string,
  budgetTokens: number,
  countTokens: (text: string) => Promise<number>,
): Promise<string[]> {
  const sentences = splitIntoSentences(text);
  if (sentences.length <= 1) {
    // Fallback: single massive sentence without punctuation -> split on word boundaries
    const words = text.trim().split(/\s+/).filter(Boolean);
    const parts: string[] = [];
    let currentWords: string[] = [];

    for (const word of words) {
      const candidate = [...currentWords, word].join(' ');
      const tokens = await countTokens(formatPageBlock(pageNumber, candidate));
      if (tokens <= budgetTokens || currentWords.length === 0) {
        currentWords.push(word);
      } else {
        parts.push(currentWords.join(' '));
        currentWords = [word];
      }
    }
    if (currentWords.length > 0) {
      parts.push(currentWords.join(' '));
    }
    return parts.length > 0 ? parts : [text.trim()];
  }

  const parts: string[] = [];
  let currentSentences: string[] = [];

  for (const sentence of sentences) {
    const candidate = [...currentSentences, sentence].join(' ');
    const tokens = await countTokens(formatPageBlock(pageNumber, candidate));
    if (tokens <= budgetTokens) {
      currentSentences.push(sentence);
      continue;
    }

    if (currentSentences.length > 0) {
      parts.push(currentSentences.join(' '));
      currentSentences = [];
    }

    const singleTokens = await countTokens(formatPageBlock(pageNumber, sentence));
    if (singleTokens <= budgetTokens) {
      currentSentences = [sentence];
    } else {
      // Single sentence exceeds budget -> split on word boundaries
      const words = sentence.split(/\s+/).filter(Boolean);
      let wordBuf: string[] = [];
      for (const w of words) {
        const cand = [...wordBuf, w].join(' ');
        const t = await countTokens(formatPageBlock(pageNumber, cand));
        if (t <= budgetTokens || wordBuf.length === 0) {
          wordBuf.push(w);
        } else {
          parts.push(wordBuf.join(' '));
          wordBuf = [w];
        }
      }
      if (wordBuf.length > 0) {
        currentSentences = [wordBuf.join(' ')];
      }
    }
  }

  if (currentSentences.length > 0) {
    parts.push(currentSentences.join(' '));
  }

  return parts;
}

async function selectOverlapSuffix(
  sourceText: string,
  maxOverlapTokens: number,
  countTokens: (text: string) => Promise<number>,
): Promise<string> {
  if (maxOverlapTokens <= 0) {
    return '';
  }

  const sentences = splitIntoSentences(sourceText);
  if (sentences.length === 0) {
    return '';
  }

  const chosen: string[] = [];
  for (let i = sentences.length - 1; i >= 0; i--) {
    const candidate = [sentences[i], ...chosen].join(' ');
    const tokens = await countTokens(candidate);
    if (tokens <= maxOverlapTokens) {
      chosen.unshift(sentences[i]);
    } else {
      break;
    }
  }

  return chosen.join(' ').trim();
}

/**
 * Deterministic token-counted chunker for Phase 5C.3 text-first structuring.
 *
 * - Skips empty pages explicitly without failing.
 * - Preserves exact `pageNumber` and `materialPageId` attribution per chunk.
 * - Prefers page and heading boundaries; splits oversized pages on paragraph/sentence
 *   boundaries rather than mid-sentence.
 * - Uses `countTokens` (Gemini preflight token counting) with a conservative
 *   prompt/schema overhead allowance rather than relying on character-count heuristics.
 * - Never silently drops pages when `maxChunks` is exceeded: reports incomplete coverage explicitly.
 */
export async function buildTextChunks(
  rawPages: ChunkerPageInput[],
  options: TextChunkingOptions,
): Promise<TextChunkingResult> {
  const maxChunkTokens = Math.max(
    512,
    options.maxChunkTokens ?? env.structuringChunkMaxTokens,
  );
  const promptSchemaOverheadTokens = Math.max(
    0,
    options.promptSchemaOverheadTokens ??
      env.structuringPromptSchemaOverheadTokens,
  );
  const overlapTokens = Math.max(
    0,
    options.overlapTokens ?? env.structuringChunkOverlapTokens,
  );
  const maxChunks = Math.max(
    1,
    options.maxChunks ?? env.structuringMaxChunksPerMaterial,
  );

  const effectiveChunkTokenBudget = Math.max(
    256,
    maxChunkTokens - promptSchemaOverheadTokens,
  );

  const sortedPages = [...rawPages].sort((a, b) => a.pageNumber - b.pageNumber);
  const eligiblePageNumbers: number[] = [];
  const emptyPageNumbers: number[] = [];
  const segments: PageSegment[] = [];

  for (const page of sortedPages) {
    const trimmed = page.text.replace(/\r\n/g, '\n').trim();
    if (!trimmed) {
      emptyPageNumbers.push(page.pageNumber);
      continue;
    }

    eligiblePageNumbers.push(page.pageNumber);
    const signals = extractPageStructuralSignals(trimmed);
    const firstNonEmptyLine =
      trimmed
        .split('\n')
        .map((l) => l.trim())
        .find(Boolean) ?? '';
    const startsWithHeading =
      firstNonEmptyLine.length > 0 &&
      HEADING_PATTERNS.some((p) => p.test(firstNonEmptyLine));

    const formattedFull = formatPageBlock(page.pageNumber, trimmed);
    const pageTokens = await options.countTokens(formattedFull);

    if (pageTokens <= effectiveChunkTokenBudget) {
      segments.push({
        pageNumber: page.pageNumber,
        materialPageId: page.materialPageId,
        text: trimmed,
        headings: signals.headings,
        captions: signals.captions,
        startsWithHeading,
      });
    } else {
      const splitParts = await splitLongTextByTokenBudget(
        page.pageNumber,
        trimmed,
        effectiveChunkTokenBudget,
        options.countTokens,
      );
      for (let i = 0; i < splitParts.length; i++) {
        const partSignals = extractPageStructuralSignals(splitParts[i]);
        segments.push({
          pageNumber: page.pageNumber,
          materialPageId: page.materialPageId,
          text: splitParts[i],
          headings: partSignals.headings,
          captions: partSignals.captions,
          startsWithHeading: i === 0 ? startsWithHeading : false,
        });
      }
    }
  }

  if (segments.length === 0) {
    return {
      chunks: [],
      totalPages: sortedPages.length,
      eligiblePageNumbers,
      emptyPageNumbers,
      coveredPageNumbers: [],
      uncoveredPageNumbers: [],
      incompleteCoverage: false,
      coverageReason: null,
      effectiveChunkTokenBudget,
    };
  }

  const rawChunkGroups: PageSegment[][] = [];
  let currentGroup: PageSegment[] = [];

  const renderGroupText = (group: PageSegment[], overlapPrefix: string): string => {
    const blocks = group.map((seg) => formatPageBlock(seg.pageNumber, seg.text));
    if (!overlapPrefix) {
      return blocks.join('\n\n');
    }
    return `[Context Overlap From Preceding Section — Do Not Re-Extract Duplicate Topics]\n${overlapPrefix}\n\n${blocks.join('\n\n')}`;
  };

  for (const seg of segments) {
    if (currentGroup.length === 0) {
      currentGroup.push(seg);
      continue;
    }

    const candidateGroup = [...currentGroup, seg];
    const candidateText = renderGroupText(candidateGroup, '');
    const candidateTokens = await options.countTokens(candidateText);

    // Prefer breaking cleanly at a new heading if the current chunk is already >= 65% full
    const currentTokens = await options.countTokens(
      renderGroupText(currentGroup, ''),
    );
    const preferHeadingBreak =
      seg.startsWithHeading &&
      currentTokens >= Math.floor(effectiveChunkTokenBudget * 0.65);

    if (candidateTokens <= effectiveChunkTokenBudget && !preferHeadingBreak) {
      currentGroup = candidateGroup;
    } else {
      rawChunkGroups.push(currentGroup);
      currentGroup = [seg];
    }
  }
  if (currentGroup.length > 0) {
    rawChunkGroups.push(currentGroup);
  }

  const truncated = rawChunkGroups.length > maxChunks;
  const keptGroups = truncated
    ? rawChunkGroups.slice(0, maxChunks)
    : rawChunkGroups;

  const chunks: TextChunk[] = [];
  let previousTailText = '';

  for (let idx = 0; idx < keptGroups.length; idx++) {
    const group = keptGroups[idx];
    let overlapPrefix = '';
    if (idx > 0 && overlapTokens > 0 && previousTailText) {
      const candidateOverlap = await selectOverlapSuffix(
        previousTailText,
        overlapTokens,
        options.countTokens,
      );
      if (candidateOverlap) {
        const textWithOverlap = renderGroupText(group, candidateOverlap);
        const tokensWithOverlap = await options.countTokens(textWithOverlap);
        if (tokensWithOverlap <= effectiveChunkTokenBudget) {
          overlapPrefix = candidateOverlap;
        }
      }
    }

    const finalText = renderGroupText(group, overlapPrefix);
    const estimatedTokens = await options.countTokens(finalText);
    const pageNumbers = [...new Set(group.map((s) => s.pageNumber))].sort(
      (a, b) => a - b,
    );
    const materialPageIds = [
      ...new Set(
        group
          .map((s) => s.materialPageId)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      ),
    ];
    const headings = [...new Set(group.flatMap((s) => s.headings))];
    const captions = [...new Set(group.flatMap((s) => s.captions))];

    chunks.push({
      chunkId: `chunk-${idx + 1}`,
      index: idx,
      text: finalText,
      pageNumbers,
      materialPageIds,
      headings,
      captions,
      estimatedTokens,
      contentHash: hashChunkPayload({
        pageNumbers,
        headings,
        captions,
        text: finalText,
      }),
      hasOverlapPrefix: overlapPrefix.length > 0,
    });

    previousTailText = group[group.length - 1]?.text ?? '';
  }

  const coveredSet = new Set<number>(chunks.flatMap((c) => c.pageNumbers));
  const coveredPageNumbers = eligiblePageNumbers.filter((p) => coveredSet.has(p));
  const uncoveredPageNumbers = eligiblePageNumbers.filter(
    (p) => !coveredSet.has(p),
  );
  const incompleteCoverage = truncated || uncoveredPageNumbers.length > 0;
  const coverageReason = incompleteCoverage
    ? `Document required ${rawChunkGroups.length} chunks, exceeding the configured limit of ${maxChunks} chunks (${uncoveredPageNumbers.length} page(s) uncovered)`
    : null;

  return {
    chunks,
    totalPages: sortedPages.length,
    eligiblePageNumbers,
    emptyPageNumbers,
    coveredPageNumbers,
    uncoveredPageNumbers,
    incompleteCoverage,
    coverageReason,
    effectiveChunkTokenBudget,
  };
}
