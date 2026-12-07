import {
  AlertCircle,
  ArrowLeft,
  Brain,
  ChevronLeft,
  ChevronRight,
  Compass,
  Home,
  Loader2,
  MapPin,
  Pencil,
  RefreshCw,
  RotateCcw,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router';
import { ConceptLandmarkPanel } from '../components/palace/ConceptLandmarkPanel';
import { CustomizeObjectPanel } from '../components/palace/CustomizeObjectPanel';
import { useOnboarding } from '../components/onboarding/OnboardingContext';
import type { PalaceInteractionMode } from '../components/palace/LandmarkMeshes';
import { MemoryPalaceScene } from '../components/palace/MemoryPalaceScene';
import { RoomEnvironmentPicker } from '../components/palace/RoomEnvironmentPicker';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ApiError } from '../services/api';
import {
  createLearningSession,
  deleteMaterialPalaceAssignment,
  getMaterialLearningProgress,
  getMaterialStructure,
  listMaterialPalaceAssignments,
  setTopicPalaceRoomEnvironment,
  upsertMaterialPalaceAssignment,
} from '../services/learning.service';
import { getMaterial } from '../services/material.service';
import type {
  MaterialLearningProgressResponse,
  MaterialStructureResponse,
  PalaceEnvironmentId,
  PalaceObjectId,
  PublicPalaceAssignment,
  PublicPalaceRoomPreference,
} from '../types/learning';
import type { PublicMaterial } from '../types/material';
import {
  buildCustomPalaceTopics,
  isWebGLAvailable,
  LANDMARK_STATUS_META,
  PALACE_ENVIRONMENT_META_BY_ID,
  type LandmarkKnowledgeStatus,
  type RoomObjectState,
} from '../utils/memoryPalaceLayout';

const LEGEND_ORDER: readonly LandmarkKnowledgeStatus[] = [
  'covered',
  'partial',
  'incorrect',
  'missing',
  'not_assessed',
];

function readIsDarkTheme(): boolean {
  if (typeof document === 'undefined') return false;
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]',
  );
  if (meta?.content === 'dark') return true;
  if (meta?.content === 'light') return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

function useIsDarkTheme(): boolean {
  const [isDark, setIsDark] = useState<boolean>(readIsDarkTheme);

  useEffect(() => {
    const update = () => setIsDark(readIsDarkTheme());

    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="color-scheme"]',
    );
    const observer = new MutationObserver(update);
    if (meta) {
      observer.observe(meta, {
        attributes: true,
        attributeFilter: ['content'],
      });
    }
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    media?.addEventListener?.('change', update);
    return () => {
      observer.disconnect();
      media?.removeEventListener?.('change', update);
    };
  }, []);

  return isDark;
}

export function MemoryPalaceRoomPage() {
  const { notifyAction } = useOnboarding();
  const { materialId } = useParams<{ materialId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isDarkTheme = useIsDarkTheme();

  const [material, setMaterial] = useState<PublicMaterial | null>(null);
  const [structure, setStructure] = useState<MaterialStructureResponse | null>(
    null,
  );
  const [assignments, setAssignments] = useState<PublicPalaceAssignment[]>([]);
  const [roomPreferences, setRoomPreferences] = useState<
    PublicPalaceRoomPreference[]
  >([]);
  const [progress, setProgress] =
    useState<MaterialLearningProgressResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isRoomPickerOpen, setIsRoomPickerOpen] = useState(false);
  const [isSavingRoomEnv, setIsSavingRoomEnv] = useState(false);
  const [roomEnvError, setRoomEnvError] = useState<string | null>(null);

  const [mode, setMode] = useState<PalaceInteractionMode>(() => {
    const paramMode = searchParams.get('mode');
    if (paramMode === 'customize' || paramMode === 'practice') {
      return paramMode;
    }
    return 'customize';
  });
  const hasAutoSetInitialModeRef = useRef(
    searchParams.get('mode') === 'customize' ||
      searchParams.get('mode') === 'practice',
  );

  const [isSavingAssignment, setIsSavingAssignment] = useState(false);
  const [isRemovingAssignment, setIsRemovingAssignment] = useState(false);
  const [assignmentError, setAssignmentError] = useState<string | null>(null);

  const [isStartingRecall, setIsStartingRecall] = useState(false);
  const [recallError, setRecallError] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [zoomDeltaSignal, setZoomDeltaSignal] = useState({
    seq: 0,
    factor: 1,
  });

  const webglSupported = useMemo(() => isWebGLAvailable(), []);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadPalaceData = useCallback(async () => {
    if (!materialId) {
      setLoadError('No material ID was provided.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    try {
      const [{ material: mat }, struct, assignRes, prog] = await Promise.all([
        getMaterial(materialId),
        getMaterialStructure(materialId, true),
        listMaterialPalaceAssignments(materialId),
        getMaterialLearningProgress(materialId).catch(() => null),
      ]);
      if (!isMountedRef.current) return;
      setMaterial(mat);
      setStructure(struct);
      setAssignments(assignRes.assignments);
      setRoomPreferences(assignRes.roomPreferences ?? []);
      setProgress(prog);

      if (!hasAutoSetInitialModeRef.current) {
        hasAutoSetInitialModeRef.current = true;
        setMode(assignRes.assignments.length > 0 ? 'practice' : 'customize');
      }
    } catch (error) {
      if (!isMountedRef.current) return;
      setLoadError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to load this Memory Palace right now.',
      );
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [materialId]);

  useEffect(() => {
    void loadPalaceData();
  }, [loadPalaceData]);

  const topics = useMemo(
    () =>
      structure
        ? buildCustomPalaceTopics(
            structure,
            assignments,
            progress,
            roomPreferences,
          )
        : [],
    [structure, assignments, progress, roomPreferences],
  );

  // Resolve active topic, room section, and selected object from URL search params
  const requestedTopicId = searchParams.get('topicId');
  const requestedSectionId = searchParams.get('section') ?? 'section-0';
  const requestedObjectId = searchParams.get('objectId') as PalaceObjectId | null;

  const activeTopicIndex = useMemo(() => {
    if (topics.length === 0) return 0;
    if (requestedTopicId) {
      const idx = topics.findIndex((t) => t.topicId === requestedTopicId);
      if (idx >= 0) return idx;
    }
    return 0;
  }, [topics, requestedTopicId]);

  const activeTopic = topics[activeTopicIndex] ?? null;

  const activeSection = useMemo(() => {
    if (!activeTopic || activeTopic.sections.length === 0) return null;
    const found = activeTopic.sections.find(
      (s) => s.roomSectionId === requestedSectionId,
    );
    return found ?? activeTopic.sections[0];
  }, [activeTopic, requestedSectionId]);

  const selectedObject = useMemo(() => {
    if (!activeSection || !requestedObjectId) return null;
    const obj =
      activeSection.objects.find(
        (o) => o.objectDef.objectId === requestedObjectId,
      ) ?? null;
    if (!obj) return null;
    if (mode === 'practice' && !obj.assignment) {
      return null;
    }
    return obj;
  }, [activeSection, mode, requestedObjectId]);

  useDocumentTitle(
    material && activeTopic
      ? `${activeTopic.topicTitle} · ${material.originalFileName} · Memory Palace`
      : 'Memory Palace',
  );

  const updateUrlParams = useCallback(
    (next: {
      topicId: string;
      sectionId: string;
      mode: PalaceInteractionMode;
      objectId?: PalaceObjectId | null;
    }) => {
      const params: Record<string, string> = {
        topicId: next.topicId,
        section: next.sectionId,
        mode: next.mode,
      };
      if (next.objectId) {
        params.objectId = next.objectId;
      }
      setSearchParams(params, { replace: true });
    },
    [setSearchParams],
  );

  const handleModeChange = useCallback(
    (nextMode: PalaceInteractionMode) => {
      setMode(nextMode);
      setAssignmentError(null);
      setRecallError(null);
      if (activeTopic && activeSection) {
        const keepObject =
          nextMode === 'customize' ||
          Boolean(selectedObject?.assignment)
            ? requestedObjectId
            : null;
        updateUrlParams({
          topicId: activeTopic.topicId,
          sectionId: activeSection.roomSectionId,
          mode: nextMode,
          objectId: keepObject,
        });
      }
    },
    [
      activeSection,
      activeTopic,
      requestedObjectId,
      selectedObject?.assignment,
      updateUrlParams,
    ],
  );

  const selectTopic = useCallback(
    (index: number) => {
      const target = topics[index];
      if (!target) return;
      setAssignmentError(null);
      setRecallError(null);
      setIsRoomPickerOpen(false);
      setRoomEnvError(null);
      updateUrlParams({
        topicId: target.topicId,
        sectionId: 'section-0',
        mode,
        objectId: null,
      });
      setResetSignal((s) => s + 1);
    },
    [mode, topics, updateUrlParams],
  );

  const handleSelectRoomEnvironment = useCallback(
    async (params: {
      environmentId: PalaceEnvironmentId;
      confirmClearAssignments: boolean;
    }): Promise<boolean> => {
      if (!materialId || !activeTopic) return false;
      setIsSavingRoomEnv(true);
      setRoomEnvError(null);
      try {
        await setTopicPalaceRoomEnvironment(materialId, activeTopic.topicId, {
          environmentId: params.environmentId,
          confirmClearAssignments: params.confirmClearAssignments,
        });
        const refreshed = await listMaterialPalaceAssignments(materialId);
        if (!isMountedRef.current) return false;
        setAssignments(refreshed.assignments);
        notifyAction('palace_assigned');
        setRoomPreferences(refreshed.roomPreferences ?? []);
        setIsRoomPickerOpen(false);
        setResetSignal((s) => s + 1);
        updateUrlParams({
          topicId: activeTopic.topicId,
          sectionId: 'section-0',
          mode: 'customize',
          objectId: null,
        });
        setMode('customize');
        return true;
      } catch (error) {
        if (!isMountedRef.current) return false;
        setRoomEnvError(
          error instanceof ApiError || error instanceof Error
            ? error.message
            : 'Unable to update room environment right now.',
        );
        return false;
      } finally {
        if (isMountedRef.current) {
          setIsSavingRoomEnv(false);
        }
      }
    },
    [activeTopic, materialId, updateUrlParams],
  );

  const selectSection = useCallback(
    (sectionId: string) => {
      if (!activeTopic) return;
      setAssignmentError(null);
      setRecallError(null);
      updateUrlParams({
        topicId: activeTopic.topicId,
        sectionId,
        mode,
        objectId: null,
      });
      setResetSignal((s) => s + 1);
    },
    [activeTopic, mode, updateUrlParams],
  );

  const selectObject = useCallback(
    (objectId: PalaceObjectId | null) => {
      if (!activeTopic || !activeSection) return;
      setAssignmentError(null);
      setRecallError(null);
      updateUrlParams({
        topicId: activeTopic.topicId,
        sectionId: activeSection.roomSectionId,
        mode,
        objectId,
      });
    },
    [activeSection, activeTopic, mode, updateUrlParams],
  );

  const handleSaveAssignment = useCallback(
    async (params: {
      conceptId: string;
      personalMemoryAssociation: string;
      confirmReassign: boolean;
    }): Promise<boolean> => {
      if (!materialId || !activeTopic || !activeSection || !selectedObject) {
        return false;
      }
      setIsSavingAssignment(true);
      setAssignmentError(null);
      try {
        await upsertMaterialPalaceAssignment(materialId, {
          topicId: activeTopic.topicId,
          roomSectionId: activeSection.roomSectionId,
          objectId: selectedObject.objectDef.objectId,
          conceptId: params.conceptId,
          personalMemoryAssociation: params.personalMemoryAssociation,
          confirmReassign: params.confirmReassign,
        });
        const refreshed = await listMaterialPalaceAssignments(materialId);
        if (!isMountedRef.current) return false;
        setAssignments(refreshed.assignments);
        notifyAction('palace_assigned');
        return true;
      } catch (error) {
        if (!isMountedRef.current) return false;
        setAssignmentError(
          error instanceof ApiError || error instanceof Error
            ? error.message
            : 'Unable to save landmark assignment right now.',
        );
        return false;
      } finally {
        if (isMountedRef.current) {
          setIsSavingAssignment(false);
        }
      }
    },
    [activeSection, activeTopic, materialId, selectedObject],
  );

  const handleRemoveAssignment = useCallback(
    async (assignmentId: string) => {
      if (!materialId) return;
      setIsRemovingAssignment(true);
      setAssignmentError(null);
      try {
        await deleteMaterialPalaceAssignment(materialId, assignmentId);
        const refreshed = await listMaterialPalaceAssignments(materialId);
        if (!isMountedRef.current) return;
        setAssignments(refreshed.assignments);
        notifyAction('palace_assigned');
      } catch (error) {
        if (!isMountedRef.current) return;
        setAssignmentError(
          error instanceof ApiError || error instanceof Error
            ? error.message
            : 'Unable to remove landmark assignment right now.',
        );
      } finally {
        if (isMountedRef.current) {
          setIsRemovingAssignment(false);
        }
      }
    },
    [materialId],
  );

  const buildCurrentPalaceReturnUrl = useCallback(
    (objectId?: PalaceObjectId) => {
      if (!materialId || !activeTopic || !activeSection) {
        return '/memory-palace';
      }
      const params = new URLSearchParams({
        topicId: activeTopic.topicId,
        section: activeSection.roomSectionId,
        mode: 'practice',
      });
      if (objectId) {
        params.set('objectId', objectId);
      }
      return `/memory-palace/${encodeURIComponent(materialId)}?${params.toString()}`;
    },
    [activeSection, activeTopic, materialId],
  );

  const handleRecallConcept = useCallback(
    async (landmark: RoomObjectState) => {
      if (!materialId || !landmark.concept || isStartingRecall) return;
      setIsStartingRecall(true);
      setRecallError(null);
      try {
        const { session } = await createLearningSession(materialId, {
          conceptId: landmark.concept.id,
        });
        const returnTo = buildCurrentPalaceReturnUrl(
          landmark.objectDef.objectId,
        );
        navigate(
          `/learn/session/${encodeURIComponent(session.id)}?returnTo=${encodeURIComponent(returnTo)}`,
        );
      } catch (error) {
        if (!isMountedRef.current) return;
        setRecallError(
          error instanceof ApiError || error instanceof Error
            ? error.message
            : 'Unable to start a recall session right now.',
        );
      } finally {
        if (isMountedRef.current) {
          setIsStartingRecall(false);
        }
      }
    },
    [buildCurrentPalaceReturnUrl, isStartingRecall, materialId, navigate],
  );

  const handlePracticeWeakConcepts = useCallback(() => {
    if (!activeSection || activeSection.weakAssignedObjects.length === 0) return;
    const target = activeSection.weakAssignedObjects[0];
    selectObject(target.objectDef.objectId);
    void handleRecallConcept(target);
  }, [activeSection, handleRecallConcept, selectObject]);

  const handleViewSourcePage = useCallback(
    (pageNumber: number) => {
      if (!materialId) return;
      navigate(
        `/materials/${encodeURIComponent(materialId)}?tab=source&page=${pageNumber}`,
      );
    },
    [materialId, navigate],
  );

  const fallbackRoomView =
    activeTopic && activeSection ? (
      <div className="flex h-full min-h-[340px] flex-col justify-between bg-surface-elevated p-5">
        <div>
          <Badge tone="amber">2D Room Fallback (WebGL unavailable)</Badge>
          <h3 className="font-display mt-2 text-base font-bold text-text-primary">
            {activeTopic.topicTitle} · {activeSection.sectionLabel}
          </h3>
          <p className="mt-1 text-xs text-text-secondary">
            WebGL is unavailable on this device. Select any physical room object
            below to{' '}
            {mode === 'customize'
              ? 'assign or update a concept.'
              : 'practice assigned landmarks.'}
          </p>
          <div className="mt-4 grid max-h-[360px] gap-2 overflow-y-auto sm:grid-cols-2">
            {(mode === 'customize'
              ? activeSection.objects
              : activeSection.assignedObjects
            ).map((obj) => {
              const isSel =
                selectedObject?.objectDef.objectId === obj.objectDef.objectId;
              const statusMeta = obj.status
                ? LANDMARK_STATUS_META[obj.status]
                : null;
              return (
                <button
                  key={obj.objectDef.objectId}
                  type="button"
                  onClick={() => selectObject(obj.objectDef.objectId)}
                  className={`rounded-[var(--radius-sm)] border p-3 text-left transition-colors ${
                    isSel
                      ? 'border-violet bg-surface-violet'
                      : 'border-border-subtle bg-surface hover:border-border-strong'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-text-primary">
                      {obj.concept
                        ? obj.concept.title
                        : obj.objectDef.objectLabel}
                    </span>
                    <Badge tone={statusMeta ? statusMeta.badgeTone : 'neutral'}>
                      {statusMeta ? statusMeta.shortLabel : 'Unassigned'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-text-muted">
                    {obj.objectDef.objectLabel} · {obj.objectDef.areaLabel}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    ) : null;

  return (
    <div className="space-y-4">
      {/* Top breadcrumb & sync */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/memory-palace"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary transition-colors hover:text-text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>All Memory Palaces</span>
        </Link>

        {material ? (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/materials/${material.id}`}
              className="text-xs font-medium text-violet-ink hover:underline"
            >
              Open Material Details
            </Link>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void loadPalaceData()}
              disabled={isLoading}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Sync Progress</span>
            </Button>
          </div>
        ) : null}
      </div>

      {isLoading ? (
        <Card aria-busy="true" className="p-8 text-center">
          <Loader2
            className="mx-auto h-7 w-7 animate-spin text-violet-ink"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-medium text-text-secondary">
            Entering your 3D Memory Palace…
          </p>
        </Card>
      ) : loadError || !material || !structure ? (
        <Card
          role="alert"
          className="border-coral-border bg-surface-coral p-6 text-sm text-coral-ink"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-text-primary">
                  Could not open this Memory Palace
                </p>
                <p className="mt-0.5 text-xs">
                  {loadError ?? 'Structured content is not available yet.'}
                </p>
              </div>
            </div>
            <Link
              to="/memory-palace"
              className="inline-flex min-h-8 items-center rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-text-primary"
            >
              Back to Palaces
            </Link>
          </div>
        </Card>
      ) : !activeTopic || !activeSection ? (
        <Card className="p-6 text-center">
          <p className="text-sm font-semibold text-text-primary">
            This material has no structured topics yet.
          </p>
          <Link
            to={`/materials/${material.id}`}
            className="mt-3 inline-flex text-xs font-semibold text-violet-ink hover:underline"
          >
            Go to Material Details to structure content
          </Link>
        </Card>
      ) : (
        <>
          {/* Compact Palace, Mode Toggle & Room Navigation Bar */}
          <Card className="p-4 sm:p-5">
            <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
                  <Compass
                    className="h-3.5 w-3.5 text-mint-ink"
                    aria-hidden="true"
                  />
                  <span className="truncate font-semibold text-text-primary">
                    {material.originalFileName}
                  </span>
                  <Badge tone="mint">v{structure.version}</Badge>
                  <span>
                    Room {activeTopicIndex + 1} of {topics.length}
                  </span>
                </div>
                <h1 className="font-display mt-1 text-lg font-extrabold tracking-tight text-text-primary sm:text-xl">
                  {activeTopic.topicTitle}
                  {activeTopic.sections.length > 1
                    ? ` · ${activeSection.sectionLabel}`
                    : ''}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary">
                  {activeTopic.hasExplicitEnvironment ? (
                    <Badge
                      tone={
                        PALACE_ENVIRONMENT_META_BY_ID[activeTopic.environmentId]
                          .accentTone
                      }
                    >
                      {
                        PALACE_ENVIRONMENT_META_BY_ID[activeTopic.environmentId]
                          .name
                      }
                    </Badge>
                  ) : null}
                  <span>
                    {activeTopic.assignedConcepts.length} of{' '}
                    {activeTopic.concepts.length} concepts assigned
                  </span>
                  <span className="text-mint-ink">
                    {activeSection.counts.covered} covered
                  </span>
                  {activeSection.weakAssignedObjects.length > 0 ? (
                    <span className="text-amber-ink">
                      {activeSection.weakAssignedObjects.length} weak
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {/* Two-Mode Selector */}
                <div
                  role="group"
                  aria-label="Memory Palace mode"
                  className="inline-flex rounded-[var(--radius-sm)] border border-border-strong bg-surface-elevated p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={mode === 'customize'}
                    onClick={() => handleModeChange('customize')}
                    className={`inline-flex items-center gap-1.5 rounded-[calc(var(--radius-sm)-2px)] px-3 py-1.5 text-xs font-semibold transition-colors ${
                      mode === 'customize'
                        ? 'bg-violet text-white shadow-xs'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Customize Palace</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === 'practice'}
                    onClick={() => handleModeChange('practice')}
                    className={`inline-flex items-center gap-1.5 rounded-[calc(var(--radius-sm)-2px)] px-3 py-1.5 text-xs font-semibold transition-colors ${
                      mode === 'practice'
                        ? 'bg-violet text-white shadow-xs'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <Brain className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Practice Mode</span>
                  </button>
                </div>

                {mode === 'customize' && activeTopic.hasExplicitEnvironment ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setRoomEnvError(null);
                      setIsRoomPickerOpen((prev) => !prev);
                    }}
                  >
                    <Home className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Change Room</span>
                  </Button>
                ) : null}

                {mode === 'practice' &&
                activeSection.weakAssignedObjects.length > 0 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isStartingRecall}
                    onClick={handlePracticeWeakConcepts}
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      Practice Weak Concepts (
                      {activeSection.weakAssignedObjects.length})
                    </span>
                  </Button>
                ) : null}

                {/* Topic Room Selector */}
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={activeTopicIndex <= 0}
                    onClick={() => selectTopic(activeTopicIndex - 1)}
                    aria-label="Previous topic room"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Prev</span>
                  </Button>

                  <label className="sr-only" htmlFor="palace-room-select">
                    Select topic room
                  </label>
                  <select
                    id="palace-room-select"
                    value={activeTopicIndex}
                    onChange={(e) => selectTopic(Number(e.target.value))}
                    className="min-h-8 max-w-[190px] rounded-[var(--radius-sm)] border border-border-strong bg-surface px-2.5 py-1 text-xs font-medium text-text-primary focus:border-violet focus:outline-none"
                  >
                    {topics.map((topic, idx) => (
                      <option key={topic.topicId} value={idx}>
                        {idx + 1}. {topic.topicTitle} (
                        {topic.assignedConcepts.length}/{topic.concepts.length})
                      </option>
                    ))}
                  </select>

                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={activeTopicIndex >= topics.length - 1}
                    onClick={() => selectTopic(activeTopicIndex + 1)}
                    aria-label="Next topic room"
                  >
                    <span className="hidden sm:inline">Next</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>

            {/* Multi-section selector when a topic has more concepts than room objects */}
            {activeTopic.sections.length > 1 ? (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border-subtle pt-3">
                <span className="text-[11px] font-semibold text-text-muted">
                  Room sections:
                </span>
                {activeTopic.sections.map((sec) => {
                  const isActive =
                    sec.roomSectionId === activeSection.roomSectionId;
                  return (
                    <button
                      key={sec.roomSectionId}
                      type="button"
                      onClick={() => selectSection(sec.roomSectionId)}
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                        isActive
                          ? 'border-violet bg-surface-violet text-violet-ink'
                          : 'border-border-subtle bg-surface-elevated text-text-secondary hover:border-border-strong'
                      }`}
                    >
                      {sec.sectionLabel} ({sec.assignedObjects.length}/
                      {sec.objects.length})
                    </button>
                  );
                })}
              </div>
            ) : null}
          </Card>

          {/* First-time Room Environment Selection OR Change Room Panel */}
          {!activeTopic.hasExplicitEnvironment || isRoomPickerOpen ? (
            <RoomEnvironmentPicker
              topicTitle={activeTopic.topicTitle}
              currentEnvironmentId={
                activeTopic.hasExplicitEnvironment
                  ? activeTopic.environmentId
                  : null
              }
              existingAssignmentCount={activeTopic.assignedConcepts.length}
              isSaving={isSavingRoomEnv}
              errorMessage={roomEnvError}
              onSelectEnvironment={handleSelectRoomEnvironment}
              onCancel={
                activeTopic.hasExplicitEnvironment
                  ? () => setIsRoomPickerOpen(false)
                  : undefined
              }
            />
          ) : (
            /* Primary Workspace: Large 3D Viewport + Contextual Mode Panel */
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-8">
                <Card className="relative overflow-hidden border-border-strong p-0">
                  <div className="relative h-[420px] w-full sm:h-[520px] lg:h-[560px]">
                    {webglSupported ? (
                      <MemoryPalaceScene
                        environmentId={activeTopic.environmentId}
                        mode={mode}
                        roomObjects={activeSection.objects}
                        selectedObjectId={
                          selectedObject?.objectDef.objectId ?? null
                        }
                        onSelectObject={selectObject}
                        resetSignal={resetSignal}
                        zoomDeltaSignal={zoomDeltaSignal}
                        isDarkTheme={isDarkTheme}
                        fallback={fallbackRoomView}
                      />
                    ) : (
                      fallbackRoomView
                    )}

                  {/* Camera Controls Overlay */}
                  {webglSupported ? (
                    <>
                      <div className="pointer-events-auto absolute top-3 right-3 z-10 flex items-center gap-1 rounded-[var(--radius-sm)] border border-border-strong bg-surface/90 p-1 shadow-sm backdrop-blur-xs">
                        <button
                          type="button"
                          onClick={() =>
                            setZoomDeltaSignal((prev) => ({
                              seq: prev.seq + 1,
                              factor: 1.16,
                            }))
                          }
                          aria-label="Zoom in"
                          title="Zoom in"
                          className="rounded p-1.5 text-text-secondary transition-colors hover:bg-surface-elevated hover:text-text-primary"
                        >
                          <ZoomIn className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setZoomDeltaSignal((prev) => ({
                              seq: prev.seq + 1,
                              factor: 0.86,
                            }))
                          }
                          aria-label="Zoom out"
                          title="Zoom out"
                          className="rounded p-1.5 text-text-secondary transition-colors hover:bg-surface-elevated hover:text-text-primary"
                        >
                          <ZoomOut className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setResetSignal((s) => s + 1)}
                          aria-label="Reset camera view"
                          title="Reset camera view"
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-elevated hover:text-text-primary"
                        >
                          <RotateCcw
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span className="hidden sm:inline">Reset</span>
                        </button>
                      </div>

                      <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-[var(--radius-sm)] border border-border-subtle bg-surface/88 px-2.5 py-1 text-[11px] font-medium text-text-secondary shadow-xs backdrop-blur-xs">
                        {mode === 'customize'
                          ? 'Customize Mode · Hover and click any object in the room to assign a concept'
                          : 'Practice Mode · Drag to rotate · Click an assigned landmark to recall'}
                      </div>
                    </>
                  ) : null}
                </div>

                {/* Compact Knowledge-Status Legend */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle bg-surface-elevated/70 px-4 py-2.5 text-[11px]">
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
                    {LEGEND_ORDER.map((statusKey) => {
                      const meta = LANDMARK_STATUS_META[statusKey];
                      return (
                        <span
                          key={statusKey}
                          title={meta.description}
                          className="inline-flex items-center gap-1.5 text-text-secondary"
                        >
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: meta.hexColor }}
                            aria-hidden="true"
                          />
                          <span className="font-medium text-text-primary">
                            {meta.label}
                          </span>
                          <span className="text-text-muted">
                            ({activeSection.counts[statusKey]})
                          </span>
                        </span>
                      );
                    })}
                  </div>
                  <span className="text-[10px] text-text-muted">
                    Missing = omitted in a session · Not assessed = not yet
                    practiced
                  </span>
                </div>
              </Card>
            </div>

            {/* Right Column: Contextual Panel + Summary / Accessible List */}
            <div
              data-tour-id="palace-assignment-panel"
              className="space-y-4 lg:col-span-4"
            >
              {mode === 'customize' ? (
                <>
                  <CustomizeObjectPanel
                    selectedObject={selectedObject}
                    topicConcepts={activeTopic.concepts}
                    currentSectionId={activeSection.roomSectionId}
                    isSaving={isSavingAssignment}
                    isRemoving={isRemovingAssignment}
                    actionError={assignmentError}
                    onSaveAssignment={handleSaveAssignment}
                    onRemoveAssignment={handleRemoveAssignment}
                    onClose={
                      selectedObject ? () => selectObject(null) : undefined
                    }
                  />

                  {/* Customization Summary (kept separate from learning progress) */}
                  <Card className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-xs font-bold uppercase tracking-wider text-text-muted">
                        Customization Summary
                      </h2>
                      <Badge tone="violet">
                        {activeTopic.assignedConcepts.length}/
                        {activeTopic.concepts.length} placed
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated/50 p-2.5">
                        <p className="text-[11px] text-text-muted">
                          Assigned concepts
                        </p>
                        <p className="font-bold text-text-primary">
                          {activeTopic.assignedConcepts.length}
                        </p>
                      </div>
                      <div className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated/50 p-2.5">
                        <p className="text-[11px] text-text-muted">
                          Unassigned concepts
                        </p>
                        <p className="font-bold text-text-primary">
                          {activeTopic.unassignedConcepts.length}
                        </p>
                      </div>
                      <div className="col-span-2 rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated/50 p-2.5">
                        <p className="text-[11px] text-text-muted">
                          Available objects in {activeSection.sectionLabel}
                        </p>
                        <p className="font-bold text-text-primary">
                          {activeSection.objects.length -
                            activeSection.assignedObjects.length}{' '}
                          free of {activeSection.objects.length}
                        </p>
                      </div>
                    </div>

                    {activeTopic.unassignedConcepts.length > 0 ? (
                      <div>
                        <p className="text-[11px] font-semibold text-text-muted">
                          Unassigned concepts in this topic:
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {activeTopic.unassignedConcepts.map((entry) => (
                            <span
                              key={entry.concept.id}
                              className="rounded-full border border-border-subtle bg-surface-elevated px-2 py-0.5 text-[11px] text-text-secondary"
                            >
                              {entry.concept.title}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs font-medium text-mint-ink">
                        All concepts in this topic have a spatial landmark!
                      </p>
                    )}
                  </Card>

                  {/* Accessible Selectable Room Objects List */}
                  <Card className="p-4">
                    <div className="flex items-center gap-1.5">
                      <MapPin
                        className="h-3.5 w-3.5 text-violet-ink"
                        aria-hidden="true"
                      />
                      <h2 className="font-display text-xs font-bold uppercase tracking-wider text-text-muted">
                        Room Objects ({activeSection.objects.length})
                      </h2>
                    </div>
                    <ul className="mt-2.5 max-h-[220px] space-y-1.5 overflow-y-auto pr-1">
                      {activeSection.objects.map((obj) => {
                        const isSel =
                          selectedObject?.objectDef.objectId ===
                          obj.objectDef.objectId;
                        const statusMeta = obj.status
                          ? LANDMARK_STATUS_META[obj.status]
                          : null;
                        return (
                          <li key={obj.objectDef.objectId}>
                            <button
                              type="button"
                              onClick={() =>
                                selectObject(obj.objectDef.objectId)
                              }
                              aria-pressed={isSel}
                              className={`flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 py-2 text-left transition-colors ${
                                isSel
                                  ? 'border-violet bg-surface-violet'
                                  : 'border-border-subtle bg-surface-elevated/50 hover:border-border-strong'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-text-primary">
                                  {obj.objectDef.objectLabel}
                                </p>
                                <p className="truncate text-[11px] text-text-muted">
                                  {obj.concept
                                    ? obj.concept.title
                                    : `${obj.objectDef.areaLabel} · Unassigned`}
                                </p>
                              </div>
                              <Badge
                                tone={
                                  statusMeta ? statusMeta.badgeTone : 'neutral'
                                }
                              >
                                {statusMeta
                                  ? statusMeta.shortLabel
                                  : 'Available'}
                              </Badge>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </Card>
                </>
              ) : (
                <>
                  <ConceptLandmarkPanel
                    materialId={material.id}
                    landmark={selectedObject}
                    hasAnyAssignmentsInRoom={
                      activeSection.assignedObjects.length > 0
                    }
                    isStartingRecall={isStartingRecall}
                    recallError={recallError}
                    onRecallConcept={(lm) => void handleRecallConcept(lm)}
                    onViewSourcePage={handleViewSourcePage}
                    onSwitchToCustomize={() => handleModeChange('customize')}
                    onClose={
                      selectedObject ? () => selectObject(null) : undefined
                    }
                  />

                  {/* Synchronized Assigned Landmarks List (Practice Mode) */}
                  <Card className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <MapPin
                          className="h-3.5 w-3.5 text-mint-ink"
                          aria-hidden="true"
                        />
                        <h2 className="font-display text-xs font-bold uppercase tracking-wider text-text-muted">
                          Assigned Landmarks (
                          {activeSection.assignedObjects.length})
                        </h2>
                      </div>
                    </div>

                    {activeSection.assignedObjects.length === 0 ? (
                      <p className="mt-2.5 text-xs text-text-muted">
                        No landmarks assigned in this room yet. Switch to
                        Customize Palace to place concepts.
                      </p>
                    ) : (
                      <ul className="mt-2.5 max-h-[260px] space-y-1.5 overflow-y-auto pr-1">
                        {activeSection.assignedObjects.map((obj) => {
                          const meta = LANDMARK_STATUS_META[obj.status!];
                          const isSelected =
                            selectedObject?.objectDef.objectId ===
                            obj.objectDef.objectId;
                          return (
                            <li key={obj.objectDef.objectId}>
                              <button
                                type="button"
                                onClick={() =>
                                  selectObject(obj.objectDef.objectId)
                                }
                                aria-pressed={isSelected}
                                className={`flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 py-2 text-left transition-colors ${
                                  isSelected
                                    ? 'border-violet bg-surface-violet'
                                    : 'border-border-subtle bg-surface-elevated/50 hover:border-border-strong hover:bg-surface-elevated'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-semibold text-text-primary">
                                    {obj.concept!.title}
                                  </p>
                                  <p className="truncate text-[11px] text-text-muted">
                                    {obj.objectDef.objectLabel} ·{' '}
                                    {obj.objectDef.areaLabel}
                                  </p>
                                </div>
                                <Badge tone={meta.badgeTone}>
                                  {meta.shortLabel}
                                </Badge>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </Card>
                </>
              )}
            </div>
          </div>
          )}
        </>
      )}
    </div>
  );
}

export default MemoryPalaceRoomPage;
