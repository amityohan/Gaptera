import { env } from '../../config/env.js';
import type { StructuringProfileConfig } from '../../config/structuringProfiles.js';
import type { IVisualReferenceCandidate } from '../../models/materialStructuringJob.model.js';
import type {
  VisualClassification,
  VisualResolutionTier,
} from '../../models/visualInterpretation.model.js';
import type {
  RawConceptDraft,
  RawTopicDraft,
  StructuringVisualAssetInput,
  StructuringVisualOccurrenceInput,
} from './structuring.types.js';

export interface VisualSelectionInput {
  visualAssets: StructuringVisualAssetInput[];
  pages: Array<{ pageNumber: number; text: string }>;
  visualReferences: IVisualReferenceCandidate[];
  topics: RawTopicDraft[];
  concepts: RawConceptDraft[];
  profile: StructuringProfileConfig;
  maxVisualsOverride?: number;
}

export interface VisualCandidateEvaluation {
  asset: StructuringVisualAssetInput;
  primaryOccurrence: StructuringVisualOccurrenceInput;
  pageNumbers: number[];
  classification: VisualClassification;
  priorityScore: number;
  selectedForAnalysis: boolean;
  resolutionTier: VisualResolutionTier | null;
  matchedTextReferences: IVisualReferenceCandidate[];
  captions: string[];
  surroundingText: string;
  candidateTopicSlugs: string[];
  candidateConceptSlugs: string[];
  reasons: string[];
}

export interface VisualSelectionResult {
  evaluations: VisualCandidateEvaluation[];
  selected: VisualCandidateEvaluation[];
  excluded: VisualCandidateEvaluation[];
}

const EDUCATIONAL_CUE_REGEX =
  /\b(fig(?:ure)?\.?\s*\d+|diagram|flowchart|chart|graph|plot|schema|architecture|cycle|pathway|table\s*\d+|circuit|anatomy|mechanism)\b/i;

const DECORATIVE_CAPTION_REGEX =
  /\b(logo|watermark|banner|header|footer|divider|icon|decoration|copyright|brand)\b/i;

function isExtremeBannerAspectRatio(width: number, height: number): boolean {
  const ratio = width / Math.max(1, height);
  return ratio >= 6.5 || ratio <= 1 / 6.5;
}

function isTinyVisual(width: number, height: number): boolean {
  return (width < 110 && height < 110) || width * height < 10_000;
}

function pickPrimaryOccurrence(
  occurrences: StructuringVisualOccurrenceInput[],
): StructuringVisualOccurrenceInput {
  return [...occurrences].sort((a, b) => {
    const captionDiff = (b.nearbyCaption ? 1 : 0) - (a.nearbyCaption ? 1 : 0);
    if (captionDiff !== 0) return captionDiff;
    return a.pageNumber - b.pageNumber;
  })[0];
}

function resolveResolutionTier(
  profile: StructuringProfileConfig,
  classification: VisualClassification,
  asset: StructuringVisualAssetInput,
  primaryOccurrence: StructuringVisualOccurrenceInput,
  matchedRefs: IVisualReferenceCandidate[],
  captions: string[],
): VisualResolutionTier {
  const maxDim = Math.max(asset.width, asset.height);
  const isDenseType =
    primaryOccurrence.assetType === 'full_page_fallback' ||
    matchedRefs.some((r) =>
      r.kind === 'chart' || r.kind === 'table' || r.kind === 'diagram',
    ) ||
    captions.some((c) => /\b(chart|table|graph|flowchart|diagram|circuit)\b/i.test(c));

  if (profile.name === 'economy') {
    // Economy uses low resolution by default, escalating to medium only for
    // large essential dense visuals where fine labels matter.
    if (classification === 'essential' && isDenseType && maxDim >= 900) {
      return 'medium';
    }
    return 'low';
  }

  // Balanced uses adaptive resolution based on visual importance and detail density.
  if (classification === 'essential') {
    if (isDenseType && maxDim >= 1000) {
      return 'high';
    }
    return maxDim >= 500 ? 'medium' : 'low';
  }

  if (classification === 'uncertain') {
    return maxDim >= 700 ? 'medium' : 'low';
  }

  // Supporting visuals
  if (isDenseType && maxDim >= 800) {
    return 'medium';
  }
  return 'low';
}

/**
 * Deterministically evaluates extracted visual assets against text-analysis
 * outputs, captions, dimensions, and page context, then selects candidates
 * and resolution tiers according to the active profile (Economy or Balanced).
 */
export function selectVisualCandidates(
  input: VisualSelectionInput,
): VisualSelectionResult {
  if (!input.visualAssets || input.visualAssets.length === 0) {
    return { evaluations: [], selected: [], excluded: [] };
  }

  const pageTextByNumber = new Map<number, string>();
  for (const page of input.pages) {
    pageTextByNumber.set(page.pageNumber, page.text ?? '');
  }

  const refsByPage = new Map<number, IVisualReferenceCandidate[]>();
  for (const ref of input.visualReferences) {
    const list = refsByPage.get(ref.pageNumber) ?? [];
    list.push(ref);
    refsByPage.set(ref.pageNumber, list);
  }

  const topicsByPage = new Map<number, string[]>();
  for (const topic of input.topics) {
    for (const sp of topic.sourcePages ?? []) {
      const list = topicsByPage.get(sp.pageNumber) ?? [];
      if (!list.includes(topic.slug)) list.push(topic.slug);
      topicsByPage.set(sp.pageNumber, list);
    }
  }

  const conceptsByPage = new Map<number, string[]>();
  for (const concept of input.concepts) {
    for (const sp of concept.sourcePages ?? []) {
      const list = conceptsByPage.get(sp.pageNumber) ?? [];
      if (!list.includes(concept.slug)) list.push(concept.slug);
      conceptsByPage.set(sp.pageNumber, list);
    }
  }

  const evaluations: VisualCandidateEvaluation[] = [];

  for (const asset of input.visualAssets) {
    if (!asset.occurrences || asset.occurrences.length === 0) {
      continue;
    }

    const primaryOccurrence = pickPrimaryOccurrence(asset.occurrences);
    const pageNumbers = [...new Set(asset.occurrences.map((o) => o.pageNumber))].sort(
      (a, b) => a - b,
    );
    const captions = [
      ...new Set(
        asset.occurrences
          .map((o) => o.nearbyCaption?.trim() ?? '')
          .filter((c) => c.length > 0),
      ),
    ];

    const matchedTextReferences: IVisualReferenceCandidate[] = [];
    for (const p of pageNumbers) {
      for (const ref of refsByPage.get(p) ?? []) {
        matchedTextReferences.push(ref);
      }
    }

    const candidateTopicSet = new Set<string>();
    const candidateConceptSet = new Set<string>();
    for (const p of pageNumbers) {
      for (const slug of topicsByPage.get(p) ?? []) {
        candidateTopicSet.add(slug);
      }
      for (const slug of conceptsByPage.get(p) ?? []) {
        candidateConceptSet.add(slug);
      }
    }
    for (const ref of matchedTextReferences) {
      for (const slug of ref.conceptSlugs ?? []) {
        candidateConceptSet.add(slug);
      }
    }

    const surroundingParts: string[] = [];
    let minPageTextLength = Number.POSITIVE_INFINITY;
    let hasPageEducationalCue = false;
    for (const p of pageNumbers) {
      const text = (pageTextByNumber.get(p) ?? '').trim();
      minPageTextLength = Math.min(minPageTextLength, text.length);
      if (EDUCATIONAL_CUE_REGEX.test(text)) {
        hasPageEducationalCue = true;
      }
      if (text.length > 0) {
        surroundingParts.push(`[Page ${p}] ${text.slice(0, 700)}`);
      }
    }
    if (!Number.isFinite(minPageTextLength)) {
      minPageTextLength = 0;
    }
    const surroundingText = surroundingParts.join('\n\n').slice(0, 1800);

    const reasons: string[] = [];
    const hasCaptionCue = captions.some((c) => EDUCATIONAL_CUE_REGEX.test(c));
    const hasDecorativeCaption = captions.some((c) =>
      DECORATIVE_CAPTION_REGEX.test(c),
    );
    const isTiny = isTinyVisual(asset.width, asset.height);
    const isBanner = isExtremeBannerAspectRatio(asset.width, asset.height);
    const isRepeatedLogo =
      pageNumbers.length >= 3 &&
      !hasCaptionCue &&
      matchedTextReferences.length === 0 &&
      Math.max(asset.width, asset.height) <= 400;
    const isSubstantialSize = asset.width >= 200 && asset.height >= 150;
    const isLowTextPage = minPageTextLength < 160;
    const isVectorOrRegion =
      primaryOccurrence.assetType === 'vector_region' ||
      primaryOccurrence.assetType === 'rendered_region';

    let classification: VisualClassification;
    let score = 0;

    if (
      (isTiny || isBanner || hasDecorativeCaption) &&
      !hasCaptionCue
    ) {
      classification = 'decorative';
      score = 5;
      if (isTiny) reasons.push('small icon/thumbnail dimensions');
      if (isBanner) reasons.push('extreme banner/divider aspect ratio');
      if (hasDecorativeCaption) reasons.push('decorative caption cue');
    } else if (isRepeatedLogo && !hasCaptionCue && matchedTextReferences.length === 0) {
      classification = 'decorative';
      score = 5;
      reasons.push('repeated across >=3 pages without figure reference');
    } else {
      const strongRefMatch =
        matchedTextReferences.length > 0 &&
        (hasCaptionCue || isVectorOrRegion || Math.max(asset.width, asset.height) >= 600);

      if (strongRefMatch) {
        score += 40;
        reasons.push(
          `referenced by ${matchedTextReferences.length} text-analysis visual reference(s)`,
        );
      } else if (matchedTextReferences.length > 0) {
        score += 12;
        reasons.push('co-occurs on page with text visual reference');
      }
      if (hasCaptionCue) {
        score += 30;
        reasons.push('educational figure/diagram/chart caption detected');
      } else if (captions.length > 0) {
        score += 15;
        reasons.push('nearby caption present');
      }
      if (hasPageEducationalCue && matchedTextReferences.length === 0) {
        score += 12;
        reasons.push('page text explicitly references a figure or diagram');
      }
      if (isVectorOrRegion) {
        score += 18;
        reasons.push(`extracted as structured ${primaryOccurrence.assetType}`);
      } else if (primaryOccurrence.assetType === 'full_page_fallback') {
        score += 15;
        reasons.push('full-page visual fallback');
      }
      if (isSubstantialSize) {
        score += 12;
        reasons.push(`substantial dimensions (${asset.width}x${asset.height})`);
      }
      if (candidateConceptSet.size > 0 || candidateTopicSet.size > 0) {
        score += 10;
        reasons.push('appears on pages with structured topics/concepts');
      }
      if (isLowTextPage && isSubstantialSize) {
        // Low-text visual protection: diagrams on sparse pages often carry core meaning
        score += 22;
        reasons.push('substantial visual on low-text page (information gap likely)');
      }

      score = Math.min(100, score);

      if (score >= 60) {
        classification = 'essential';
      } else if (score >= 30) {
        classification = isLowTextPage && !hasCaptionCue && matchedTextReferences.length === 0
          ? 'uncertain'
          : 'supporting';
      } else if (isSubstantialSize) {
        classification = 'uncertain';
        reasons.push('insufficient textual evidence to classify confidently');
      } else {
        classification = 'decorative';
        reasons.push('low visual/textual relevance signal');
      }
    }

    evaluations.push({
      asset,
      primaryOccurrence,
      pageNumbers,
      classification,
      priorityScore: score,
      selectedForAnalysis: false,
      resolutionTier: null,
      matchedTextReferences,
      captions,
      surroundingText,
      candidateTopicSlugs: [...candidateTopicSet],
      candidateConceptSlugs: [...candidateConceptSet],
      reasons,
    });
  }

  // Sort highest-priority first, deterministic tie-breaker by first pageNumber then asset id
  evaluations.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
    const pageDiff = (a.pageNumbers[0] ?? 0) - (b.pageNumbers[0] ?? 0);
    if (pageDiff !== 0) return pageDiff;
    return a.asset.id.localeCompare(b.asset.id);
  });

  const maxVisuals =
    input.maxVisualsOverride ??
    (input.profile.name === 'economy'
      ? env.structuringMaxVisualsEconomy
      : env.structuringMaxVisualsBalanced);

  const selected: VisualCandidateEvaluation[] = [];
  const excluded: VisualCandidateEvaluation[] = [];

  for (const ev of evaluations) {
    const eligibleByProfile =
      input.profile.name === 'economy'
        ? ev.classification === 'essential'
        : ev.classification === 'essential' ||
          ev.classification === 'supporting' ||
          (ev.classification === 'uncertain' && ev.priorityScore >= 25);

    if (eligibleByProfile && selected.length < maxVisuals) {
      ev.selectedForAnalysis = true;
      ev.resolutionTier = resolveResolutionTier(
        input.profile,
        ev.classification,
        ev.asset,
        ev.primaryOccurrence,
        ev.matchedTextReferences,
        ev.captions,
      );
      selected.push(ev);
    } else {
      ev.selectedForAnalysis = false;
      ev.resolutionTier = null;
      excluded.push(ev);
    }
  }

  return { evaluations, selected, excluded };
}
