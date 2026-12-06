import type {
  ConceptGapStatus,
  ILearningEvaluationScores,
} from '../../models/learningSession.model.js';

export const EVALUATION_SCORE_WEIGHTS = {
  correctness: 0.35,
  completeness: 0.3,
  clarity: 0.2,
  conceptualConnections: 0.15,
} as const;

const COMPLETENESS_CREDIT: Record<ConceptGapStatus, number> = {
  covered: 1.0,
  partial: 0.5,
  incorrect: 0.25,
  missing: 0.0,
};

const CORRECTNESS_CREDIT: Record<Exclude<ConceptGapStatus, 'missing'>, number> = {
  covered: 1.0,
  partial: 0.65,
  incorrect: 0.0,
};

function clampScore(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(value)));
}

export interface RawDimensionScores {
  correctness: number;
  completeness: number;
  clarity: number;
  conceptualConnections: number;
}

export interface GroundedScoreComputationResult {
  overallScore: number;
  scores: ILearningEvaluationScores;
}

/**
 * Computes transparent, assessment-grounded evaluation scores so the AI model
 * cannot emit arbitrary scores disconnected from concept-level assessments.
 *
 * Methodology:
 * - Completeness (30% weight): strictly derived from concept coverage across
 *   all target concepts (`covered=1.0`, `partial=0.5`, `incorrect=0.25`, `missing=0.0`).
 * - Correctness (35% weight): evaluated strictly over *addressed* concepts
 *   (`status !== 'missing'`), so missing concepts penalize completeness without
 *   automatically being treated as factual errors. Model correctness is bounded
 *   within +/-15 points of the addressed-concept anchor (0 when all missing).
 * - Clarity (20% weight): model clarity score, capped at 25 when 0 concepts
 *   were addressed.
 * - Conceptual Connections (15% weight): model connections score, capped at 0
 *   when 0 concepts were addressed and capped at 65 when fewer than half of
 *   multi-concept targets were addressed.
 * - Overall Score: deterministic weighted sum of the four dimension scores.
 */
export function computeGroundedEvaluationScores(params: {
  conceptStatuses: ConceptGapStatus[];
  modelScores: RawDimensionScores;
}): GroundedScoreComputationResult {
  const { conceptStatuses, modelScores } = params;
  const total = conceptStatuses.length;

  if (total === 0) {
    return {
      overallScore: 0,
      scores: {
        correctness: 0,
        completeness: 0,
        clarity: 0,
        conceptualConnections: 0,
      },
    };
  }

  let completenessSum = 0;
  let addressedCount = 0;
  let addressedCorrectnessSum = 0;

  for (const status of conceptStatuses) {
    completenessSum += COMPLETENESS_CREDIT[status];
    if (status !== 'missing') {
      addressedCount += 1;
      addressedCorrectnessSum += CORRECTNESS_CREDIT[status];
    }
  }

  const completeness = clampScore((completenessSum / total) * 100);

  let correctness: number;
  if (addressedCount === 0) {
    correctness = 0;
  } else {
    const anchorCorrectness = Math.round(
      (addressedCorrectnessSum / addressedCount) * 100,
    );
    const boundedModelCorrectness = Math.max(
      Math.max(0, anchorCorrectness - 15),
      Math.min(Math.min(100, anchorCorrectness + 15), clampScore(modelScores.correctness)),
    );
    correctness = clampScore(boundedModelCorrectness);
  }

  const rawClarity = clampScore(modelScores.clarity);
  const clarity = addressedCount === 0 ? Math.min(25, rawClarity) : rawClarity;

  const rawConnections = clampScore(modelScores.conceptualConnections);
  let conceptualConnections: number;
  if (addressedCount === 0) {
    conceptualConnections = 0;
  } else if (total >= 2 && addressedCount < Math.ceil(total / 2)) {
    conceptualConnections = Math.min(65, rawConnections);
  } else {
    conceptualConnections = rawConnections;
  }

  const overallScore = clampScore(
    correctness * EVALUATION_SCORE_WEIGHTS.correctness +
      completeness * EVALUATION_SCORE_WEIGHTS.completeness +
      clarity * EVALUATION_SCORE_WEIGHTS.clarity +
      conceptualConnections * EVALUATION_SCORE_WEIGHTS.conceptualConnections,
  );

  return {
    overallScore,
    scores: {
      correctness,
      completeness,
      clarity,
      conceptualConnections,
    },
  };
}
