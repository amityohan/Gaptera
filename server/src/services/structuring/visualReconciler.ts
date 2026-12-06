import { Types } from 'mongoose';
import type { IVisualReferenceCandidate } from '../../models/materialStructuringJob.model.js';
import type { ISourcePageRef } from '../../models/sourcePageRef.schema.js';
import {
  ContentStructuringError,
  type PageIdByNumberMap,
  type RawVisualInterpretationDraft,
  type StructuringVisualAssetInput,
  type ValidatedConceptDraft,
  type ValidatedConceptVisualContextDraft,
  type ValidatedTopicDraft,
  type ValidatedVisualInterpretationDraft,
} from './structuring.types.js';

export interface ReconcileVisualsInput {
  topics: ValidatedTopicDraft[];
  concepts: ValidatedConceptDraft[];
  rawVisualInterpretations: RawVisualInterpretationDraft[];
  visualReferences: IVisualReferenceCandidate[];
  storedVisualAssets: StructuringVisualAssetInput[];
  pageIdByNumber: PageIdByNumberMap;
}

export interface ReconcileVisualsResult {
  concepts: ValidatedConceptDraft[];
  visualInterpretations: ValidatedVisualInterpretationDraft[];
}

function tokenizeForMatching(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter((w) => w.length >= 4);
  return new Set(words);
}

function hasLexicalOverlap(a: Set<string>, b: Set<string>): boolean {
  let overlap = 0;
  for (const token of a) {
    if (b.has(token)) {
      overlap += 1;
      if (overlap >= 1) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Reconciles multimodal visual interpretations with text-derived topics and
 * concepts:
 * - Validates every visual asset and occurrence reference against actual stored
 *   records for the material.
 * - Associates visuals with existing topics/concepts only when supported by
 *   page overlap, lexical/label evidence, or explicit text visual references.
 * - Never invents duplicate concepts or forces unrelated same-page links.
 * - Enriches matched concepts with `visualContext` while preserving all
 *   original text-derived explanations, key points, key terms, and sourcePages.
 */
export function reconcileVisualInterpretations(
  input: ReconcileVisualsInput,
): ReconcileVisualsResult {
  if (
    !input.rawVisualInterpretations ||
    input.rawVisualInterpretations.length === 0
  ) {
    return {
      concepts: input.concepts,
      visualInterpretations: [],
    };
  }

  // Index stored assets and occurrences for strict reference validation
  const storedAssetById = new Map<string, StructuringVisualAssetInput>();
  const storedOccurrenceById = new Map<
    string,
    { assetId: string; pageNumber: number }
  >();
  for (const asset of input.storedVisualAssets) {
    storedAssetById.set(asset.id, asset);
    for (const occ of asset.occurrences) {
      storedOccurrenceById.set(occ.id, {
        assetId: asset.id,
        pageNumber: occ.pageNumber,
      });
    }
  }

  const topicBySlug = new Map<string, ValidatedTopicDraft>();
  for (const t of input.topics) {
    topicBySlug.set(t.slug, t);
  }

  const conceptBySlug = new Map<string, ValidatedConceptDraft>();
  const conceptTokensBySlug = new Map<string, Set<string>>();
  for (const c of input.concepts) {
    conceptBySlug.set(c.slug, c);
    const tokenText = [
      c.title,
      c.slug,
      ...c.keyTerms.map((kt) => kt.term),
    ].join(' ');
    conceptTokensBySlug.set(c.slug, tokenizeForMatching(tokenText));
  }

  // Index explicit text-stage visual references by pageNumber -> conceptSlugs
  const textRefConceptsByPage = new Map<number, Set<string>>();
  for (const ref of input.visualReferences) {
    const set = textRefConceptsByPage.get(ref.pageNumber) ?? new Set<string>();
    for (const slug of ref.conceptSlugs ?? []) {
      set.add(slug.toLowerCase());
    }
    textRefConceptsByPage.set(ref.pageNumber, set);
  }

  const visualContextByConceptSlug = new Map<
    string,
    ValidatedConceptVisualContextDraft[]
  >();
  const seenAssetIds = new Set<string>();
  const validatedVisuals: ValidatedVisualInterpretationDraft[] = [];

  for (const raw of input.rawVisualInterpretations) {
    const storedAsset = storedAssetById.get(raw.materialVisualAssetId);
    if (!storedAsset || !Types.ObjectId.isValid(raw.materialVisualAssetId)) {
      throw new ContentStructuringError(
        'INVALID_STRUCTURED_OUTPUT',
        422,
        `Visual interpretation references unknown materialVisualAssetId "${raw.materialVisualAssetId}"`,
      );
    }

    if (seenAssetIds.has(raw.materialVisualAssetId)) {
      continue;
    }
    seenAssetIds.add(raw.materialVisualAssetId);

    // Validate primaryOccurrenceId and every occurrenceId against stored occurrences for this asset
    const primaryStored = storedOccurrenceById.get(raw.primaryOccurrenceId);
    if (
      !primaryStored ||
      primaryStored.assetId !== raw.materialVisualAssetId ||
      !Types.ObjectId.isValid(raw.primaryOccurrenceId)
    ) {
      throw new ContentStructuringError(
        'INVALID_STRUCTURED_OUTPUT',
        422,
        `Visual interpretation references invalid primaryOccurrenceId "${raw.primaryOccurrenceId}"`,
      );
    }

    const validatedOccurrenceIds: Types.ObjectId[] = [];
    const occIdSet = new Set<string>();
    const validOccurrencePages = new Set<number>([primaryStored.pageNumber]);

    for (const occId of raw.occurrenceIds) {
      const occ = storedOccurrenceById.get(occId);
      if (
        !occ ||
        occ.assetId !== raw.materialVisualAssetId ||
        !Types.ObjectId.isValid(occId)
      ) {
        throw new ContentStructuringError(
          'INVALID_STRUCTURED_OUTPUT',
          422,
          `Visual interpretation references invalid occurrenceId "${occId}"`,
        );
      }
      if (!occIdSet.has(occId)) {
        occIdSet.add(occId);
        validatedOccurrenceIds.push(new Types.ObjectId(occId));
        validOccurrencePages.add(occ.pageNumber);
      }
    }
    if (!occIdSet.has(raw.primaryOccurrenceId)) {
      validatedOccurrenceIds.unshift(new Types.ObjectId(raw.primaryOccurrenceId));
    }

    // Build validated sourcePages restricted to existing material pages
    const sourcePages: ISourcePageRef[] = [];
    const seenPages = new Set<number>();
    const candidatePageRefs: Array<{
      pageNumber: number;
      excerpt?: string;
      confidence?: ISourcePageRef['confidence'];
    }> =
      raw.sourcePages.length > 0
        ? raw.sourcePages
        : [...validOccurrencePages].map((p) => ({
            pageNumber: p,
            excerpt: '',
            confidence: raw.confidence,
          }));

    for (const ref of candidatePageRefs) {
      const pageId = input.pageIdByNumber.get(ref.pageNumber);
      if (!pageId || seenPages.has(ref.pageNumber)) {
        continue;
      }
      seenPages.add(ref.pageNumber);
      sourcePages.push({
        pageNumber: ref.pageNumber,
        materialPageId: pageId,
        excerpt: ref.excerpt?.trim() ? ref.excerpt.trim().slice(0, 300) : '',
        confidence: ref.confidence ?? raw.confidence,
      });
    }
    // Guarantee at least the primary occurrence page is attributed when valid
    for (const occPage of validOccurrencePages) {
      const pageId = input.pageIdByNumber.get(occPage);
      if (pageId && !seenPages.has(occPage)) {
        seenPages.add(occPage);
        sourcePages.push({
          pageNumber: occPage,
          materialPageId: pageId,
          excerpt: '',
          confidence: raw.confidence,
        });
      }
    }
    sourcePages.sort((a, b) => a.pageNumber - b.pageNumber);

    const visualTextForMatching = [
      raw.title,
      raw.educationalTakeaway,
      raw.inferredMeaning,
      ...raw.labelsAndComponents,
    ].join(' ');
    const visualTokens = tokenizeForMatching(visualTextForMatching);

    // Filter relatedConceptSlugs: only accept concepts that exist AND have
    // supporting evidence (page overlap, lexical overlap, or text-ref link).
    // Never invent a relationship solely because two items share a page if
    // the visual analysis did not propose it.
    const verifiedConceptSlugs: string[] = [];
    const verifiedTopicSet = new Set<string>();

    for (const rawSlug of raw.relatedConceptSlugs) {
      const slug = rawSlug.trim().toLowerCase();
      const concept = conceptBySlug.get(slug);
      if (!concept || verifiedConceptSlugs.includes(slug)) {
        continue;
      }

      const sharesPage = concept.sourcePages.some((sp) =>
        seenPages.has(sp.pageNumber),
      );
      const conceptTokens = conceptTokensBySlug.get(slug) ?? new Set<string>();
      const lexicalSupport = hasLexicalOverlap(visualTokens, conceptTokens);
      const textRefSupport = [...seenPages].some((p) =>
        textRefConceptsByPage.get(p)?.has(slug),
      );

      // Require evidence beyond an unsupported guess:
      // - text reference on the same page, OR
      // - lexical/label overlap with the concept, OR
      // - same-page overlap with non-low confidence analyzed visual
      const supported =
        textRefSupport ||
        lexicalSupport ||
        (sharesPage &&
          raw.analysisStatus === 'analyzed' &&
          raw.confidence !== 'low');

      if (supported) {
        verifiedConceptSlugs.push(slug);
        verifiedTopicSet.add(concept.topicSlug);
      }
    }

    for (const rawTopicSlug of raw.relatedTopicSlugs) {
      const slug = rawTopicSlug.trim().toLowerCase();
      const topic = topicBySlug.get(slug);
      if (!topic) {
        continue;
      }
      const topicSharesPage = topic.sourcePages.some((sp) =>
        seenPages.has(sp.pageNumber),
      );
      const topicTokens = tokenizeForMatching(`${topic.title} ${topic.summary}`);
      if (topicSharesPage || hasLexicalOverlap(visualTokens, topicTokens)) {
        verifiedTopicSet.add(slug);
      }
    }

    const validatedVisual: ValidatedVisualInterpretationDraft = {
      materialVisualAssetId: new Types.ObjectId(raw.materialVisualAssetId),
      occurrenceIds: validatedOccurrenceIds,
      primaryOccurrenceId: new Types.ObjectId(raw.primaryOccurrenceId),
      analysisStatus: raw.analysisStatus,
      classification: raw.classification,
      resolutionTier: raw.resolutionTier,
      title: raw.title.trim().slice(0, 250),
      visualType: raw.visualType,
      visibleDescription: raw.visibleDescription.trim().slice(0, 3000),
      inferredMeaning: raw.inferredMeaning.trim().slice(0, 2000),
      undeterminedAspects: raw.undeterminedAspects
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
        .slice(0, 10),
      labelsAndComponents: raw.labelsAndComponents
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
        .slice(0, 25),
      componentRelationships: raw.componentRelationships
        .filter((r) => r.from.trim() && r.to.trim() && r.relation.trim())
        .slice(0, 20),
      educationalTakeaway: raw.educationalTakeaway.trim().slice(0, 2000),
      confidence: raw.confidence,
      relatedTopicSlugs: [...verifiedTopicSet],
      relatedConceptSlugs: verifiedConceptSlugs,
      sourcePages,
    };

    validatedVisuals.push(validatedVisual);

    // Attach visualContext to matched concepts ONLY for analyzed non-decorative visuals
    if (
      validatedVisual.analysisStatus === 'analyzed' &&
      validatedVisual.classification !== 'decorative' &&
      validatedVisual.educationalTakeaway.length > 0
    ) {
      const pageNums = validatedVisual.sourcePages.map((sp) => sp.pageNumber);
      for (const conceptSlug of verifiedConceptSlugs) {
        const list = visualContextByConceptSlug.get(conceptSlug) ?? [];
        list.push({
          materialVisualAssetId: validatedVisual.materialVisualAssetId,
          occurrenceId: validatedVisual.primaryOccurrenceId,
          title: validatedVisual.title,
          visualType: validatedVisual.visualType,
          takeaway: validatedVisual.educationalTakeaway.slice(0, 1000),
          pageNumbers: pageNums,
        });
        visualContextByConceptSlug.set(conceptSlug, list);
      }
    }
  }

  const enrichedConcepts: ValidatedConceptDraft[] = input.concepts.map(
    (concept) => {
      const visualContext = visualContextByConceptSlug.get(concept.slug);
      if (!visualContext || visualContext.length === 0) {
        return concept;
      }
      return {
        ...concept,
        visualContext,
      };
    },
  );

  return {
    concepts: enrichedConcepts,
    visualInterpretations: validatedVisuals,
  };
}
