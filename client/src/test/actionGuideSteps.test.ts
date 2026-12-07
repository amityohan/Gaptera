import { describe, expect, it } from 'vitest';
import { resolveActiveGuideStep } from '../components/onboarding/actionGuideSteps';

describe('actionGuideSteps (action-driven contextual guide)', () => {
  it('starts a brand-new user on My Materials -> Upload PDF', () => {
    const onDashboard = resolveActiveGuideStep({
      completedMilestones: [],
      pathname: '/',
      showEvaluationFeedback: false,
      showCompletionCard: false,
      replayActive: false,
      replayCompletedStages: [],
    });
    expect(onDashboard?.id).toBe('go-materials-upload');
    expect(onDashboard?.stageNumber).toBe(1);

    const onMaterials = resolveActiveGuideStep({
      completedMilestones: [],
      pathname: '/materials',
      showEvaluationFeedback: false,
      showCompletionCard: false,
      replayActive: false,
      replayCompletedStages: [],
    });
    expect(onMaterials?.id).toBe('upload-pdf');
    expect(onMaterials?.targetSelectors).toContain(
      '[data-tour-id="materials-upload-btn"]',
    );
  });

  it('skips already-completed milestones for partially progressed accounts (upload + structure + palace -> Feynman)', () => {
    const step = resolveActiveGuideStep({
      completedMilestones: [
        'upload_material',
        'generate_structure',
        'assign_palace_concept',
      ],
      pathname: '/',
      showEvaluationFeedback: false,
      showCompletionCard: false,
      replayActive: false,
      replayCompletedStages: [],
    });

    expect(step?.id).toBe('go-materials-feynman');
    expect(step?.stageNumber).toBe(3);

    // Once Feynman is also completed, skips Memory Palace (already done!) straight to Revision
    const afterFeynman = resolveActiveGuideStep({
      completedMilestones: [
        'upload_material',
        'generate_structure',
        'complete_feynman_session',
        'assign_palace_concept',
      ],
      pathname: '/',
      showEvaluationFeedback: false,
      showCompletionCard: false,
      replayActive: false,
      replayCompletedStages: [],
    });

    expect(afterFeynman?.id).toBe('go-revision');
    expect(afterFeynman?.stageNumber).toBe(5);
  });

  it('shows Evaluation & Knowledge Gaps informational step with Continue action right after Feynman evaluation', () => {
    const step = resolveActiveGuideStep({
      completedMilestones: [
        'upload_material',
        'generate_structure',
        'complete_feynman_session',
      ],
      pathname: '/learn/session/s1',
      showEvaluationFeedback: true,
      showCompletionCard: false,
      replayActive: false,
      replayCompletedStages: [],
    });

    expect(step?.id).toBe('evaluation-feedback');
    expect(step?.primaryAction).toEqual({
      label: 'Continue',
      kind: 'continue_feedback',
    });
    expect(step?.highlights?.map((h) => h.label)).toEqual([
      'Covered',
      'Partial',
      'Incorrect',
      'Missing',
    ]);
  });

  it('allows finishing on Revision page even when no revisions are currently due', () => {
    const step = resolveActiveGuideStep({
      completedMilestones: [
        'upload_material',
        'generate_structure',
        'complete_feynman_session',
        'assign_palace_concept',
      ],
      pathname: '/revision',
      showEvaluationFeedback: false,
      showCompletionCard: false,
      replayActive: false,
      replayCompletedStages: [],
    });

    expect(step?.id).toBe('revision-page-guide');
    expect(step?.primaryAction).toEqual({
      label: 'Finish guide',
      kind: 'finish_guide',
    });
  });

  it('supports replaying from Stage 1 without erasing existing completedMilestones', () => {
    const step = resolveActiveGuideStep({
      completedMilestones: [
        'upload_material',
        'generate_structure',
        'complete_feynman_session',
        'assign_palace_concept',
        'complete_revision_session',
      ],
      pathname: '/',
      showEvaluationFeedback: false,
      showCompletionCard: false,
      replayActive: true,
      replayCompletedStages: [],
    });

    expect(step?.id).toBe('go-materials-upload');
    expect(step?.stageNumber).toBe(1);
  });
});
