export interface PreprocessPageInput {
  pageNumber: number;
  materialPageId?: string;
  text: string;
}

export interface TextPreprocessingStats {
  originalChars: number;
  processedChars: number;
  removedChars: number;
  removedLines: number;
  repeatedHeadersRemoved: number;
  repeatedFootersRemoved: number;
}

export interface TextPreprocessingResult {
  pages: PreprocessPageInput[];
  stats: TextPreprocessingStats;
}

const STANDALONE_PAGE_NUMBER_RE =
  /^(?:page\s*\d+(?:\s*(?:of|\/)\s*\d+)?|[-–—•|]\s*\d+\s*[-–—•|]|\d+\s*\/\s*\d+|\d{1,4})$/i;

const FORMULA_OR_CODE_RE =
  /[=<>∑∫√±×÷≤≥≠≈→←⇒⇔{}[\];]|^\s*(?:def |function |class |const |let |var |import |return |for\s*\(|if\s*\()/;

const TABLE_LINE_RE = /\|.*\|/;

/**
 * Normalizes a header/footer candidate line by collapsing digits and extra spaces
 * so running headers/footers like "CS101 Operating Systems — Page 3 of 24" match
 * across pages.
 */
function toHeaderFooterTemplate(line: string): string {
  return line
    .trim()
    .toLowerCase()
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ');
}

function isProtectedEducationalLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (FORMULA_OR_CODE_RE.test(trimmed)) return true;
  if (TABLE_LINE_RE.test(trimmed)) return true;
  // Never strip long content lines or definition sentences
  if (trimmed.length > 110) return true;
  return false;
}

/**
 * Deterministic local token estimator used for chunk boundary planning so chunking
 * never invokes remote Gemini `countTokens` API calls (eliminating 10-30+ network
 * calls per PDF and guaranteeing 0 provider calls on cache hits).
 * Uses a conservative 3.6 chars/token factor so chunks stay safely within budget.
 */
export function estimateTokensConservatively(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 3.6));
}

/**
 * Deterministically cleans extracted PDF pages before chunking to reduce wasted
 * input tokens without dropping definitions, formulas, code, tables, or page
 * attribution:
 * 1. Identifies repeated running headers (top 2 lines) and footers (bottom 2 lines)
 *    appearing across >= 60% of multi-page documents (>= 3 non-empty pages).
 * 2. Strips standalone page-number-only lines (already represented by `[Page N]`).
 * 3. Collapses consecutive identical duplicate lines and redundant whitespace.
 */
export function preprocessPagesForStructuring(
  pages: readonly PreprocessPageInput[],
): TextPreprocessingResult {
  const originalChars = pages.reduce((sum, p) => sum + p.text.length, 0);

  const pageLines = pages.map((page) =>
    page.text
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((line) => line.replace(/[\t \u00A0]+/g, ' ').trim()),
  );

  const nonEmptyPageCount = pageLines.filter((lines) =>
    lines.some((l) => l.length > 0),
  ).length;

  const repeatedHeaders = new Set<string>();
  const repeatedFooters = new Set<string>();

  if (nonEmptyPageCount >= 3) {
    const headerCounts = new Map<string, number>();
    const footerCounts = new Map<string, number>();
    const threshold = Math.ceil(nonEmptyPageCount * 0.6);

    for (const lines of pageLines) {
      const nonEmpty = lines.filter((l) => l.length > 0);
      if (nonEmpty.length === 0) continue;

      const topSeen = new Set<string>();
      for (const line of nonEmpty.slice(0, 2)) {
        if (isProtectedEducationalLine(line)) continue;
        const tpl = toHeaderFooterTemplate(line);
        if (tpl.length >= 3 && !topSeen.has(tpl)) {
          topSeen.add(tpl);
          headerCounts.set(tpl, (headerCounts.get(tpl) ?? 0) + 1);
        }
      }

      const bottomSeen = new Set<string>();
      for (const line of nonEmpty.slice(-2)) {
        if (isProtectedEducationalLine(line)) continue;
        const tpl = toHeaderFooterTemplate(line);
        if (tpl.length >= 3 && !bottomSeen.has(tpl)) {
          bottomSeen.add(tpl);
          footerCounts.set(tpl, (footerCounts.get(tpl) ?? 0) + 1);
        }
      }
    }

    for (const [tpl, count] of headerCounts) {
      if (count >= threshold) repeatedHeaders.add(tpl);
    }
    for (const [tpl, count] of footerCounts) {
      if (count >= threshold) repeatedFooters.add(tpl);
    }
  }

  let removedLines = 0;
  let repeatedHeadersRemoved = 0;
  let repeatedFootersRemoved = 0;

  const cleanedPages: PreprocessPageInput[] = pages.map((page, pageIdx) => {
    const lines = pageLines[pageIdx];
    const nonEmptyIndices: number[] = [];
    lines.forEach((l, idx) => {
      if (l.length > 0) nonEmptyIndices.push(idx);
    });

    const topIndexSet = new Set(nonEmptyIndices.slice(0, 2));
    const bottomIndexSet = new Set(nonEmptyIndices.slice(-2));

    const kept: string[] = [];
    let prevNonEmpty = '';

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) {
        if (kept.length > 0 && kept[kept.length - 1] !== '') {
          kept.push('');
        }
        continue;
      }

      if (STANDALONE_PAGE_NUMBER_RE.test(line)) {
        removedLines++;
        continue;
      }

      if (!isProtectedEducationalLine(line)) {
        const tpl = toHeaderFooterTemplate(line);
        if (topIndexSet.has(i) && repeatedHeaders.has(tpl)) {
          removedLines++;
          repeatedHeadersRemoved++;
          continue;
        }
        if (bottomIndexSet.has(i) && repeatedFooters.has(tpl)) {
          removedLines++;
          repeatedFootersRemoved++;
          continue;
        }
      }

      // Deduplicate consecutive identical non-table/non-code lines
      if (
        line === prevNonEmpty &&
        !TABLE_LINE_RE.test(line) &&
        !FORMULA_OR_CODE_RE.test(line)
      ) {
        removedLines++;
        continue;
      }

      kept.push(line);
      prevNonEmpty = line;
    }

    const cleanedText = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    return {
      pageNumber: page.pageNumber,
      materialPageId: page.materialPageId,
      text: cleanedText,
    };
  });

  const processedChars = cleanedPages.reduce((sum, p) => sum + p.text.length, 0);

  return {
    pages: cleanedPages,
    stats: {
      originalChars,
      processedChars,
      removedChars: Math.max(0, originalChars - processedChars),
      removedLines,
      repeatedHeadersRemoved,
      repeatedFootersRemoved,
    },
  };
}
