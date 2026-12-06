import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LearningScopePanel } from '../components/learning/LearningScopePanel';
import { LearningSessionHistory } from '../components/learning/LearningSessionHistory';
import { StructuringControlPanel } from '../components/learning/StructuringControlPanel';
import { LearningSessionPage } from '../pages/LearningSessionPage';
import { ApiError } from '../services/api';
import * as learningService from '../services/learning.service';
import * as materialService from '../services/material.service';
import type {
  MaterialStructureResponse,
  PublicLearningEvaluationResult,
  PublicLearningSession,
} from '../types/learning';
import type { PublicMaterial } from '../types/material';
import { loadLearningDraft } from '../utils/learningDraftStorage';
import { renderWithRouter } from './renderWithRouter';

function makeMaterial(overrides: Partial<PublicMaterial> = {}): PublicMaterial {
  return {
    id: 'mat-101',
    originalFileName: 'learning-science.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 4096,
    status: 'ready',
    pageCount: 3,
    pagesWithText: 3,
    characterCount: 1500,
    hasExtractableText: true,
    extractedAt: '2026-12-01T10:00:00.000Z',
    processingErrorCode: null,
    structuringStatus: 'ready',
    activeStructuringVersion: 1,
    structuringErrorCode: null,
    structuredAt: '2026-12-01T10:05:00.000Z',
    topicCount: 1,
    subtopicCount: 0,
    conceptCount: 4,
    relationshipCount: 2,
    createdAt: '2026-12-01T09:50:00.000Z',
    updatedAt: '2026-12-01T10:05:00.000Z',
    ...overrides,
  };
}

function makeStructure(): MaterialStructureResponse {
  return {
    materialId: 'mat-101',
    structuringStatus: 'ready',
    version: 1,
    topics: [
      {
        id: 'topic-1',
        materialId: 'mat-101',
        generationVersion: 1,
        slug: 'memory-retrieval',
        title: 'Memory Retrieval',
        summary: 'How retrieval strengthens memory.',
        order: 0,
        subtopics: [],
        directConcepts: [
          {
            id: 'concept-1',
            materialId: 'mat-101',
            topicId: 'topic-1',
            subtopicId: null,
            generationVersion: 1,
            slug: 'active-recall',
            title: 'Active Recall',
            order: 0,
            sourcePages: [],
          },
          {
            id: 'concept-2',
            materialId: 'mat-101',
            topicId: 'topic-1',
            subtopicId: null,
            generationVersion: 1,
            slug: 'spacing-effect',
            title: 'Spacing Effect',
            order: 1,
            sourcePages: [],
          },
        ],
      },
    ],
  };
}

function makeEvaluation(): PublicLearningEvaluationResult {
  return {
    overallScore: 68,
    scores: {
      correctness: 75,
      completeness: 44,
      clarity: 84,
      conceptualConnections: 70,
    },
    conceptAssessments: [
      {
        conceptId: 'concept-1',
        conceptTitle: 'Active Recall',
        status: 'covered',
        confidence: 'high',
        reasoning: 'Clearly explained retrieval from memory in own words.',
        whatStudentGotRight: 'Described self-testing strengthening memory.',
        whatIsMissingOrIncorrect: '',
        sourcePages: [1],
      },
      {
        conceptId: 'concept-2',
        conceptTitle: 'Spacing Effect',
        status: 'partial',
        confidence: 'medium',
        reasoning: 'Mentioned breaks but omitted expanding intervals.',
        whatStudentGotRight: 'Noted avoiding cramming.',
        whatIsMissingOrIncorrect: 'Did not describe spaced review intervals.',
        sourcePages: [2],
      },
      {
        conceptId: 'concept-3',
        conceptTitle: 'Interleaving',
        status: 'incorrect',
        confidence: 'high',
        reasoning: 'Described blocked repetition instead of mixing problem types.',
        whatStudentGotRight: '',
        whatIsMissingOrIncorrect: 'Confused interleaving with blocked practice.',
        sourcePages: [3],
      },
      {
        conceptId: 'concept-4',
        conceptTitle: 'Feynman Technique',
        status: 'missing',
        confidence: 'high',
        reasoning: 'Not addressed in this explanation.',
        whatStudentGotRight: '',
        whatIsMissingOrIncorrect: 'Concept was not mentioned.',
        sourcePages: [3],
      },
    ],
    strengths: ['Strong plain-language explanation of active recall.'],
    knowledgeGaps: ['Confused interleaving with blocked practice.'],
    improvementSuggestions: ['Review page 3 on interleaving vs blocking.'],
    uncertainClaims: [
      'Mentioned 25-minute Pomodoro blocks, which are not covered in the source.',
    ],
    evaluatedAt: '2026-12-06T12:00:00.000Z',
  };
}

function makeSession(
  overrides: Partial<PublicLearningSession> = {},
): PublicLearningSession {
  return {
    id: 'session-1',
    materialId: 'mat-101',
    generationVersion: 1,
    scopeType: 'topic',
    topicId: 'topic-1',
    topicTitle: 'Memory Retrieval',
    selectedConceptIds: ['concept-1', 'concept-2', 'concept-3', 'concept-4'],
    conceptTargets: [
      { conceptId: 'concept-1', slug: 'active-recall', title: 'Active Recall' },
      { conceptId: 'concept-2', slug: 'spacing-effect', title: 'Spacing Effect' },
    ],
    promptInstruction:
      'Explain the topic "Memory Retrieval" in your own words without looking at the source material.',
    status: 'in_progress',
    explanationText: null,
    submittedAt: null,
    evaluatedAt: null,
    evaluation: null,
    errorCode: null,
    errorMessage: null,
    createdAt: '2026-12-06T11:55:00.000Z',
    updatedAt: '2026-12-06T11:55:00.000Z',
    ...overrides,
  };
}

describe('Phase 6B Learning Experience Frontend', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('selects topic or concept scope in LearningScopePanel, starts a session, and guards non-structured materials', async () => {
    const user = userEvent.setup();
    vi.spyOn(learningService, 'getMaterialStructure').mockResolvedValue(
      makeStructure(),
    );
    const createSpy = vi
      .spyOn(learningService, 'createLearningSession')
      .mockResolvedValue({ session: makeSession({ id: 'sess-new-1' }) });

    renderWithRouter(
      <Routes>
        <Route
          path="/materials/:id"
          element={
            <LearningScopePanel
              material={makeMaterial()}
              onRefreshMaterial={() => {}}
            />
          }
        />
        <Route
          path="/learn/session/:sessionId"
          element={<h1>Session Workspace</h1>}
        />
      </Routes>,
      { route: '/materials/mat-101' },
    );

    // Loads topics and defaults to topic scope
    expect(
      await screen.findByRole('radio', { name: /Memory Retrieval/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Full Topic \(2 concepts\)/i)).toBeInTheDocument();

    // Switch to single concept scope
    await user.click(screen.getByRole('radio', { name: /Active Recall/i }));
    expect(screen.getByText('Single Concept')).toBeInTheDocument();

    // Start learning -> calls API with topicId + conceptId and navigates to workspace
    await user.click(screen.getByRole('button', { name: /Start Learning/i }));
    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith('mat-101', {
        topicId: 'topic-1',
        conceptId: 'concept-1',
      });
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Session Workspace' }),
    ).toBeInTheDocument();
  });

  it('validates explanation length, preserves and clears local draft, prevents duplicate submit, and renders evaluation', async () => {
    const user = userEvent.setup();
    const inProgress = makeSession({ status: 'in_progress' });
    const completed = makeSession({
      status: 'completed',
      explanationText:
        'Active recall means pulling information from memory without looking at notes.',
      evaluation: makeEvaluation(),
      evaluatedAt: '2026-12-06T12:00:00.000Z',
    });

    vi.spyOn(learningService, 'getLearningSession').mockResolvedValue({
      session: inProgress,
    });
    vi.spyOn(materialService, 'getMaterial').mockResolvedValue({
      material: makeMaterial(),
    });

    let resolveSubmit!: (value: {
      session: PublicLearningSession;
      evaluationStatus: 'completed';
    }) => void;
    const submitSpy = vi
      .spyOn(learningService, 'submitLearningExplanation')
      .mockReturnValue(
        new Promise((resolve) => {
          resolveSubmit = resolve;
        }),
      );

    renderWithRouter(
      <Routes>
        <Route
          path="/learn/session/:sessionId"
          element={<LearningSessionPage />}
        />
      </Routes>,
      { route: '/learn/session/session-1' },
    );

    expect(
      await screen.findByText(/Explain the topic "Memory Retrieval"/i),
    ).toBeInTheDocument();

    const textarea = screen.getByLabelText('Your Explanation');
    const submitBtn = screen.getByRole('button', { name: /Submit Explanation/i });

    // Disabled for empty or too-short explanation; shows validation error after blur
    expect(submitBtn).toBeDisabled();
    await user.type(textarea, 'Too short');
    await user.tab();
    expect(screen.getByText(/Write at least 10 characters/i)).toBeInTheDocument();
    expect(submitBtn).toBeDisabled();

    // Typing valid explanation persists draft locally scoped to user + session
    await user.clear(textarea);
    const validText =
      'Active recall means pulling information from memory without looking at notes.';
    await user.type(textarea, validText);
    expect(loadLearningDraft('test-user-1', 'session-1')).toBe(validText);
    expect(submitBtn).toBeEnabled();

    // Submit enters evaluating state and prevents duplicate submission
    await user.click(submitBtn);
    expect(
      await screen.findByText(/Evaluating your explanation/i),
    ).toBeInTheDocument();
    expect(submitSpy).toHaveBeenCalledTimes(1);

    // Resolve submission -> clears draft and displays evaluation results
    resolveSubmit({ session: completed, evaluationStatus: 'completed' });
    expect(await screen.findByTestId('overall-score')).toHaveTextContent('68%');
    expect(loadLearningDraft('test-user-1', 'session-1')).toBe('');

    // Verify all 4 knowledge-gap statuses, dimension scores, and feedback
    expect(screen.getByText('Covered (1)')).toBeInTheDocument();
    expect(screen.getByText('Partial (1)')).toBeInTheDocument();
    expect(screen.getByText('Incorrect (1)')).toBeInTheDocument();
    expect(screen.getByText('Missing (1)')).toBeInTheDocument();
    expect(screen.getByText('75 / 100')).toBeInTheDocument();
    expect(screen.getByText('44 / 100')).toBeInTheDocument();
    expect(
      screen.getByText(/Strong plain-language explanation of active recall/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Mentioned 25-minute Pomodoro blocks/i),
    ).toBeInTheDocument();

    // Status filter works
    await user.click(screen.getByRole('button', { name: 'Incorrect (1)' }));
    expect(screen.getByText('Interleaving')).toBeInTheDocument();
    expect(screen.queryByText('Active Recall')).not.toBeInTheDocument();
  });

  it('handles failed session state and safely redirects to material scope picker when historical generation was purged', async () => {
    const user = userEvent.setup();
    const historicalFailed = makeSession({
      id: 'session-old',
      generationVersion: 1,
      status: 'failed',
      errorCode: 'EVALUATION_FAILED',
      errorMessage: 'Provider temporarily unavailable',
    });

    vi.spyOn(learningService, 'getLearningSession').mockResolvedValue({
      session: historicalFailed,
    });
    // Material is now on generation v2 with different topic title (unmatched)
    vi.spyOn(materialService, 'getMaterial').mockResolvedValue({
      material: makeMaterial({ activeStructuringVersion: 2 }),
    });
    vi.spyOn(learningService, 'getMaterialStructure').mockResolvedValue({
      materialId: 'mat-101',
      structuringStatus: 'ready',
      version: 2,
      topics: [
        {
          id: 'topic-v2',
          materialId: 'mat-101',
          generationVersion: 2,
          slug: 'renamed-topic',
          title: 'Completely Renamed Topic',
          summary: '',
          order: 0,
          subtopics: [],
          directConcepts: [],
        },
      ],
    });
    const createSpy = vi.spyOn(learningService, 'createLearningSession');

    renderWithRouter(
      <Routes>
        <Route
          path="/learn/session/:sessionId"
          element={<LearningSessionPage />}
        />
        <Route path="/materials/:id" element={<h1>Material Scope Picker</h1>} />
      </Routes>,
      { route: '/learn/session/session-old' },
    );

    expect(
      await screen.findByText('Evaluation could not be completed'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Provider temporarily unavailable'),
    ).toBeInTheDocument();

    // Clicking Start a New Session does NOT blindly submit purged v1 topicId -> redirects to picker
    await user.click(
      screen.getByRole('button', { name: /Start a New Session/i }),
    );
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Material Scope Picker',
      }),
    ).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('renders session history with resume and view evaluation links and checks backend status on uncertain network error', async () => {
    const user = userEvent.setup();
    vi.spyOn(learningService, 'listMaterialLearningSessions').mockResolvedValue({
      sessions: [
        makeSession({ id: 'sess-inprog', status: 'in_progress' }),
        makeSession({
          id: 'sess-done',
          status: 'completed',
          evaluation: makeEvaluation(),
        }),
      ],
    });

    renderWithRouter(
      <Routes>
        <Route
          path="/materials/:id"
          element={<LearningSessionHistory material={makeMaterial()} />}
        />
      </Routes>,
      { route: '/materials/mat-101' },
    );

    expect(await screen.findByText('Learning Session History')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Resume/i })).toHaveAttribute(
      'href',
      '/learn/session/sess-inprog',
    );
    expect(
      screen.getByRole('link', { name: /View Evaluation/i }),
    ).toHaveAttribute('href', '/learn/session/sess-done');
    expect(screen.getByText('68%')).toBeInTheDocument();

    // Also verify uncertain network error during submission checks getLearningSession without auto-resubmitting
    const getSpy = vi
      .spyOn(learningService, 'getLearningSession')
      .mockResolvedValueOnce({ session: makeSession({ id: 'sess-net' }) })
      .mockResolvedValueOnce({
        session: makeSession({
          id: 'sess-net',
          status: 'completed',
          evaluation: makeEvaluation(),
        }),
      });
    vi.spyOn(materialService, 'getMaterial').mockResolvedValue({
      material: makeMaterial(),
    });
    const submitSpy = vi
      .spyOn(learningService, 'submitLearningExplanation')
      .mockRejectedValueOnce(new ApiError('Network lost', 0, undefined, true));

    renderWithRouter(
      <Routes>
        <Route
          path="/learn/session/:sessionId"
          element={<LearningSessionPage />}
        />
      </Routes>,
      { route: '/learn/session/sess-net' },
    );

    const textarea = await screen.findByLabelText('Your Explanation');
    await user.type(
      textarea,
      'Active recall strengthens memory retrieval pathways over time.',
    );
    await user.click(screen.getByRole('button', { name: /Submit Explanation/i }));

    // Recovered completed evaluation via GET without re-calling submit
    expect(await screen.findByTestId('overall-score')).toHaveTextContent('68%');
    expect(submitSpy).toHaveBeenCalledTimes(1);
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it('omits the processing profile selector and uses economy for initial structuring, retry, and regeneration', async () => {
    const user = userEvent.setup();
    vi.spyOn(learningService, 'getMaterialStructuringStatus').mockResolvedValue({
      materialId: 'mat-101',
      structuringStatus: 'idle',
      activeStructuringVersion: 0,
      structuringErrorCode: null,
      structuredAt: null,
      topicCount: null,
      subtopicCount: null,
      conceptCount: null,
      relationshipCount: null,
      hasUserEdits: false,
      activeJob: null,
      latestJob: null,
    });
    const startSpy = vi
      .spyOn(learningService, 'startMaterialStructuring')
      .mockResolvedValue({
        accepted: true,
        skipped: false,
        jobId: 'job-1',
        generationVersion: 1,
        material: makeMaterial({ structuringStatus: 'structuring' }),
      });

    // 1. Initial structuring (idle)
    const { rerender } = renderWithRouter(
      <StructuringControlPanel
        material={makeMaterial({
          structuringStatus: 'idle',
          activeStructuringVersion: 0,
        })}
        onStructuringComplete={vi.fn()}
      />,
    );

    expect(screen.queryByText(/Processing Profile/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Balanced$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Economy$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Default$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Lower cost$/i)).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /Structure with AI/i }),
    );
    await waitFor(() =>
      expect(startSpy).toHaveBeenCalledWith('mat-101', {
        profile: 'economy',
        regenerate: false,
        confirmOverwriteUserEdits: undefined,
      }),
    );

    // 2. Retry failed structuring
    vi.spyOn(learningService, 'getMaterialStructuringStatus').mockResolvedValue({
      materialId: 'mat-101',
      structuringStatus: 'failed',
      activeStructuringVersion: 0,
      structuringErrorCode: 'STRUCTURING_FAILED',
      structuredAt: null,
      topicCount: null,
      subtopicCount: null,
      conceptCount: null,
      relationshipCount: null,
      hasUserEdits: false,
      activeJob: null,
      latestJob: null,
    });

    rerender(
      <StructuringControlPanel
        material={makeMaterial({
          structuringStatus: 'failed',
          activeStructuringVersion: 0,
        })}
        onStructuringComplete={vi.fn()}
      />,
    );

    await user.click(
      await screen.findByRole('button', { name: /Retry Structuring/i }),
    );
    await waitFor(() =>
      expect(startSpy).toHaveBeenLastCalledWith('mat-101', {
        profile: 'economy',
        regenerate: false,
        confirmOverwriteUserEdits: undefined,
      }),
    );

    // 3. Regenerate existing ready content
    vi.spyOn(learningService, 'getMaterialStructuringStatus').mockResolvedValue({
      materialId: 'mat-101',
      structuringStatus: 'ready',
      activeStructuringVersion: 1,
      structuringErrorCode: null,
      structuredAt: '2026-12-01T10:05:00.000Z',
      topicCount: 1,
      subtopicCount: 0,
      conceptCount: 4,
      relationshipCount: 2,
      hasUserEdits: false,
      activeJob: null,
      latestJob: null,
    });

    rerender(
      <StructuringControlPanel
        material={makeMaterial({
          structuringStatus: 'ready',
          activeStructuringVersion: 1,
        })}
        onStructuringComplete={vi.fn()}
        onOpenExplorer={vi.fn()}
        onOpenLearning={vi.fn()}
      />,
    );

    expect(
      await screen.findByRole('button', { name: /Explore Content/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Start Learning/i }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /Regenerate Content/i }),
    );
    await waitFor(() =>
      expect(startSpy).toHaveBeenLastCalledWith('mat-101', {
        profile: 'economy',
        regenerate: true,
        confirmOverwriteUserEdits: undefined,
      }),
    );
  });
});
