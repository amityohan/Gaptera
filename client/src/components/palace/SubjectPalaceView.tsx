import {
  ArrowLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Home,
  Layers,
  ListTree,
  Loader2,
  Pencil,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ApiError } from '../../services/api';
import {
  createLearningSession,
  deleteMaterialPalaceAssignment,
  getMaterialLearningProgress,
  getMaterialStructure,
  listMaterialPalaceAssignments,
  setTopicPalaceRoomEnvironment,
  upsertMaterialPalaceAssignment,
} from '../../services/learning.service';
import { setMaterialRepresentativePalaceTopic } from '../../services/subject.service';
import type {
  MaterialLearningProgressResponse,
  MaterialStructureResponse,
  PalaceEnvironmentId,
  PalaceObjectId,
  PublicPalaceAssignment,
  PublicPalaceRoomPreference,
} from '../../types/learning';
import type { SubjectDetailResponse } from '../../types/subject';
import {
  buildCustomPalaceTopics,
  formatRoomSectionLabel,
  isWebGLAvailable,
  LANDMARK_STATUS_META,
  type RoomObjectState,
} from '../../utils/memoryPalaceLayout';
import { buildSubjectPalaceLayout } from '../../utils/subjectPalaceLayout';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ProgressBar } from '../ui/ProgressBar';
import { ConceptLandmarkPanel } from './ConceptLandmarkPanel';
import { CustomizeObjectPanel } from './CustomizeObjectPanel';
import type { PalaceInteractionMode } from './LandmarkMeshes';
import { RoomEnvironmentPicker } from './RoomEnvironmentPicker';
import type {
  SubjectPalaceHoverInfo,
  SubjectPalaceNavLevel,
} from './SubjectPalaceScene3D';

const LazySubjectPalaceScene3D = lazy(() => import('./SubjectPalaceScene3D'));

const ENV_BADGE_LABELS: Record<PalaceEnvironmentId, string> = {
  living_room: 'Living Room',
  bedroom: 'Bedroom',
  library: 'Library',
};

class PalaceErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode; fallback: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  componentDidCatch(_err: Error, _info: ErrorInfo) {
    // Fall back gracefully to the accessible outline
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

function readIsDarkTheme(): boolean {
  if (typeof window === 'undefined') return false;
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]',
  );
  const c = meta?.content?.trim();
  if (c === 'dark') return true;
  if (c === 'light') return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

interface SubjectPalaceViewProps {
  detail: SubjectDetailResponse;
  onRefreshSubject: () => Promise<void>;
}

export function SubjectPalaceView({
  detail,
  onRefreshSubject,
}: SubjectPalaceViewProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const layout = useMemo(
    () => buildSubjectPalaceLayout(detail.palaceWings),
    [detail.palaceWings],
  );

  const selectedMaterialId = searchParams.get('materialId');
  const requestedTopicId = searchParams.get('topicId');
  const requestedSectionId = searchParams.get('section');
  const requestedObjectId = searchParams.get('objectId') as PalaceObjectId | null;

  const selectedRoom = useMemo(
    () => layout.rooms.find((r) => r.materialId === selectedMaterialId) ?? null,
    [layout.rooms, selectedMaterialId],
  );

  // Active topic inside the focused PDF room defaults to its persisted representative topic
  const activeTopicId =
    selectedRoom && requestedTopicId
      ? selectedRoom.topics.some((t) => t.topicId === requestedTopicId)
        ? requestedTopicId
        : selectedRoom.representativeTopicId
      : selectedRoom?.representativeTopicId ?? null;

  const level: SubjectPalaceNavLevel = selectedRoom ? 'room' : 'subject';

  const [mode, setMode] = useState<PalaceInteractionMode>('customize');
  const [accessibleMode, setAccessibleMode] = useState(
    () => !isWebGLAvailable(),
  );
  const [isDarkTheme, setIsDarkTheme] = useState(() => readIsDarkTheme());
  const [reducedMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  );
  const [resetSignal, setResetSignal] = useState(0);
  const [hoverInfo, setHoverInfo] = useState<SubjectPalaceHoverInfo | null>(
    null,
  );
  const [isRoomPickerOpen, setIsRoomPickerOpen] = useState(false);
  const [isSavingRepresentative, setIsSavingRepresentative] = useState(false);

  // Live individual material palace data for the currently focused room
  const [loadedMaterialId, setLoadedMaterialId] = useState<string | null>(null);
  const [isLoadingRoomData, setIsLoadingRoomData] = useState(false);
  const [roomStructure, setRoomStructure] =
    useState<MaterialStructureResponse | null>(null);
  const [roomProgress, setRoomProgress] =
    useState<MaterialLearningProgressResponse | null>(null);
  const [roomAssignments, setRoomAssignments] = useState<
    PublicPalaceAssignment[]
  >([]);
  const [roomPrefs, setRoomPrefs] = useState<PublicPalaceRoomPreference[]>([]);

  const [isSavingAssignment, setIsSavingAssignment] = useState(false);
  const [isRemovingAssignment, setIsRemovingAssignment] = useState(false);
  const [isSavingEnv, setIsSavingEnv] = useState(false);
  const [assignmentError, setAssignmentError] = useState<string | null>(null);
  const [isStartingRecall, setIsStartingRecall] = useState(false);
  const [recallError, setRecallError] = useState<string | null>(null);

  // Sync theme changes live
  useEffect(() => {
    const sync = () => setIsDarkTheme(readIsDarkTheme());
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="color-scheme"]',
    );
    const observer = meta ? new MutationObserver(sync) : null;
    if (meta && observer) {
      observer.observe(meta, { attributes: true, attributeFilter: ['content'] });
    }
    return () => observer?.disconnect();
  }, []);

  const updateNavParams = useCallback(
    (next: {
      materialId?: string | null;
      topicId?: string | null;
      section?: string | null;
      objectId?: PalaceObjectId | null;
    }) => {
      const params = new URLSearchParams(searchParams);
      params.set('tab', 'palace');
      if (next.materialId) params.set('materialId', next.materialId);
      else params.delete('materialId');

      if (next.topicId) params.set('topicId', next.topicId);
      else params.delete('topicId');

      if (next.section) params.set('section', next.section);
      else params.delete('section');

      if (next.objectId) params.set('objectId', next.objectId);
      else params.delete('objectId');

      setSearchParams(params, { replace: false });
    },
    [searchParams, setSearchParams],
  );

  // Load full interactive material palace data when focusing a room
  const loadMaterialRoomData = useCallback(async (matId: string) => {
    setIsLoadingRoomData(true);
    try {
      const [struct, prog, assignRes] = await Promise.all([
        getMaterialStructure(matId, true),
        getMaterialLearningProgress(matId),
        listMaterialPalaceAssignments(matId),
      ]);
      setRoomStructure(struct);
      setRoomProgress(prog);
      setRoomAssignments(assignRes.assignments);
      setRoomPrefs(assignRes.roomPreferences ?? []);
      setLoadedMaterialId(matId);
      setMode(assignRes.assignments.length > 0 ? 'practice' : 'customize');
    } catch {
      // Errors surface gracefully without crashing the combined scene
    } finally {
      setIsLoadingRoomData(false);
    }
  }, []);

  useEffect(() => {
    if (
      level === 'room' &&
      selectedMaterialId &&
      loadedMaterialId !== selectedMaterialId
    ) {
      void loadMaterialRoomData(selectedMaterialId);
    }
  }, [level, selectedMaterialId, loadedMaterialId, loadMaterialRoomData]);

  const activeMaterialPalaceTopics = useMemo(() => {
    if (!roomStructure || loadedMaterialId !== selectedMaterialId) return null;
    return buildCustomPalaceTopics(
      roomStructure,
      roomAssignments,
      roomProgress,
      roomPrefs,
    );
  }, [
    roomStructure,
    roomProgress,
    roomAssignments,
    roomPrefs,
    loadedMaterialId,
    selectedMaterialId,
  ]);

  const activeTopicView = useMemo(() => {
    if (!activeMaterialPalaceTopics || !activeTopicId) return null;
    return (
      activeMaterialPalaceTopics.find((t) => t.topicId === activeTopicId) ??
      activeMaterialPalaceTopics[0] ??
      null
    );
  }, [activeMaterialPalaceTopics, activeTopicId]);

  const activeSection = useMemo(() => {
    if (!activeTopicView) return null;
    return (
      activeTopicView.sections.find(
        (s) => s.roomSectionId === requestedSectionId,
      ) ??
      activeTopicView.sections[0] ??
      null
    );
  }, [activeTopicView, requestedSectionId]);

  const selectedObject = useMemo(() => {
    if (!activeSection || !requestedObjectId) return null;
    return (
      activeSection.objects.find(
        (o) => o.objectDef.objectId === requestedObjectId,
      ) ?? null
    );
  }, [activeSection, requestedObjectId]);

  const handleSaveAssignment = async (params: {
    conceptId: string;
    personalMemoryAssociation: string;
    confirmReassign: boolean;
  }): Promise<boolean> => {
    if (
      !selectedMaterialId ||
      !activeTopicView ||
      !activeSection ||
      !selectedObject
    ) {
      return false;
    }
    setIsSavingAssignment(true);
    setAssignmentError(null);
    try {
      await upsertMaterialPalaceAssignment(selectedMaterialId, {
        topicId: activeTopicView.topicId,
        roomSectionId: activeSection.roomSectionId,
        objectId: selectedObject.objectDef.objectId,
        conceptId: params.conceptId,
        personalMemoryAssociation: params.personalMemoryAssociation,
        confirmReassign: params.confirmReassign,
      });
      const refreshed = await listMaterialPalaceAssignments(selectedMaterialId);
      setRoomAssignments(refreshed.assignments);
      setRoomPrefs(refreshed.roomPreferences ?? []);
      void onRefreshSubject();
      return true;
    } catch (error) {
      setAssignmentError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to save landmark assignment.',
      );
      return false;
    } finally {
      setIsSavingAssignment(false);
    }
  };

  const handleRemoveAssignment = async (assignmentId: string) => {
    if (!selectedMaterialId) return;
    setIsRemovingAssignment(true);
    setAssignmentError(null);
    try {
      await deleteMaterialPalaceAssignment(selectedMaterialId, assignmentId);
      const refreshed = await listMaterialPalaceAssignments(selectedMaterialId);
      setRoomAssignments(refreshed.assignments);
      void onRefreshSubject();
    } catch (error) {
      setAssignmentError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to remove landmark assignment.',
      );
    } finally {
      setIsRemovingAssignment(false);
    }
  };

  const handleChangeRoomEnv = async (params: {
    environmentId: PalaceEnvironmentId;
    confirmClearAssignments: boolean;
  }): Promise<boolean> => {
    if (!selectedMaterialId || !activeTopicView) return false;
    setIsSavingEnv(true);
    try {
      await setTopicPalaceRoomEnvironment(
        selectedMaterialId,
        activeTopicView.topicId,
        params,
      );
      const refreshed = await listMaterialPalaceAssignments(selectedMaterialId);
      setRoomAssignments(refreshed.assignments);
      setRoomPrefs(refreshed.roomPreferences ?? []);
      setIsRoomPickerOpen(false);
      updateNavParams({
        materialId: selectedMaterialId,
        topicId: activeTopicView.topicId,
        section: 'section-0',
        objectId: null,
      });
      void onRefreshSubject();
      return true;
    } catch {
      return false;
    } finally {
      setIsSavingEnv(false);
    }
  };

  const handleChangeRepresentativeTopic = async (newTopicId: string) => {
    if (!selectedRoom || !newTopicId) return;
    setIsSavingRepresentative(true);
    try {
      await setMaterialRepresentativePalaceTopic(
        selectedRoom.materialId,
        newTopicId,
      );
      updateNavParams({
        materialId: selectedRoom.materialId,
        topicId: newTopicId,
        section: 'section-0',
        objectId: null,
      });
      await onRefreshSubject();
    } catch {
      // Non-fatal; keep existing selection
    } finally {
      setIsSavingRepresentative(false);
    }
  };

  const handleRecallConcept = async (landmark: RoomObjectState) => {
    if (!selectedMaterialId || !landmark.concept || isStartingRecall) return;
    setIsStartingRecall(true);
    setRecallError(null);
    try {
      const { session } = await createLearningSession(selectedMaterialId, {
        conceptId: landmark.concept.id,
      });
      const returnPath = `/subjects/${encodeURIComponent(detail.subject.id)}?tab=palace&materialId=${encodeURIComponent(selectedMaterialId)}&topicId=${encodeURIComponent(activeTopicView?.topicId ?? '')}&section=${encodeURIComponent(activeSection?.roomSectionId ?? 'section-0')}`;
      navigate(
        `/learn/session/${encodeURIComponent(session.id)}?returnTo=${encodeURIComponent(returnPath)}`,
      );
    } catch (error) {
      setRecallError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to start recall session.',
      );
    } finally {
      setIsStartingRecall(false);
    }
  };

  if (layout.rooms.length === 0) {
    return (
      <Card className="border-violet-border bg-surface-violet p-8 text-center">
        <div className="mx-auto max-w-md">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-border bg-surface text-violet-ink">
            <Compass className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="font-display mt-3 text-base font-bold text-text-primary">
            No structured rooms in this subject palace yet
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
            {layout.pendingMaterials.length > 0
              ? `You have ${layout.pendingMaterials.length} uploaded ${layout.pendingMaterials.length === 1 ? 'material' : 'materials'} awaiting structuring. Structure a PDF in the Materials tab to add its room to this connected palace.`
              : 'Upload or add structured study PDFs to this subject to assemble a connected 3D Memory Palace.'}
          </p>
        </div>
      </Card>
    );
  }

  const standalonePalaceUrl = selectedRoom
    ? `/memory-palace/${encodeURIComponent(selectedRoom.materialId)}${
        activeTopicId
          ? `?topicId=${encodeURIComponent(activeTopicId)}&section=${encodeURIComponent(activeSection?.roomSectionId ?? 'section-0')}`
          : ''
      }`
    : null;

  const accessibleTreeFallback = (
    <div className="space-y-4 rounded-[var(--radius-md)] border border-border-subtle bg-canvas p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-sm font-bold text-text-primary">
          Accessible Architectural Outline
        </h3>
        <Badge tone="violet">
          {layout.totalRooms} {layout.totalRooms === 1 ? 'room' : 'rooms'}
        </Badge>
      </div>
      <div className="space-y-3">
        {layout.rooms.map((room) => (
          <div
            key={room.materialId}
            className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-display text-sm font-bold text-text-primary">
                  {room.materialTitle}
                </p>
                <p className="text-[11px] text-text-muted">
                  Representative room: {ENV_BADGE_LABELS[room.environmentId]} ·{' '}
                  {room.representativeTopicTitle}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAccessibleMode(false);
                    updateNavParams({
                      materialId: room.materialId,
                      topicId: room.representativeTopicId,
                      section: 'section-0',
                      objectId: null,
                    });
                  }}
                  className="text-xs font-semibold text-violet-ink hover:underline cursor-pointer"
                >
                  Focus Room
                </button>
                <Link
                  to={`/memory-palace/${encodeURIComponent(room.materialId)}`}
                  className="text-xs font-semibold text-text-secondary hover:text-text-primary hover:underline"
                >
                  Open Individual Palace
                </Link>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Breadcrumb & Level Controls Bar */}
      <Card className="border-border-subtle bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label="Subject Memory Palace hierarchy"
            className="flex flex-wrap items-center gap-1.5 text-xs"
          >
            <button
              type="button"
              onClick={() => {
                setIsRoomPickerOpen(false);
                updateNavParams({
                  materialId: null,
                  topicId: null,
                  section: null,
                  objectId: null,
                });
              }}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 font-semibold transition-colors cursor-pointer ${
                level === 'subject'
                  ? 'bg-surface-violet text-violet-ink'
                  : 'text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
              }`}
            >
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{detail.subject.name}</span>
            </button>

            {selectedRoom && (
              <>
                <ChevronRight
                  className="h-3.5 w-3.5 text-text-muted"
                  aria-hidden="true"
                />
                <span className="max-w-[240px] truncate rounded bg-surface-violet px-2 py-1 font-semibold text-violet-ink">
                  {selectedRoom.materialTitle}
                </span>
              </>
            )}
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            {level === 'room' && (
              <div className="inline-flex rounded-[var(--radius-sm)] border border-border-subtle bg-canvas p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setMode('customize')}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-semibold cursor-pointer ${
                    mode === 'customize'
                      ? 'bg-violet text-white'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  <span>Customize</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('practice')}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-semibold cursor-pointer ${
                    mode === 'practice'
                      ? 'bg-violet text-white'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <Play className="h-3 w-3" aria-hidden="true" />
                  <span>Practice</span>
                </button>
              </div>
            )}

            {standalonePalaceUrl && (
              <Link
                to={standalonePalaceUrl}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-strong bg-surface-elevated px-2.5 py-1 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-subtle"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open Individual Palace</span>
              </Link>
            )}

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setResetSignal((n) => n + 1)}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset View</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setAccessibleMode((v) => !v)}
            >
              <ListTree className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{accessibleMode ? '3D View' : 'Outline'}</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* Optional Room Environment Picker when changing room inside focused PDF */}
      {level === 'room' && isRoomPickerOpen && activeTopicView && (
        <RoomEnvironmentPicker
          topicTitle={activeTopicView.topicTitle}
          currentEnvironmentId={activeTopicView.environmentId}
          existingAssignmentCount={activeTopicView.assignedConcepts.length}
          isSaving={isSavingEnv}
          errorMessage={null}
          onSelectEnvironment={handleChangeRoomEnv}
          onCancel={() => setIsRoomPickerOpen(false)}
        />
      )}

      {/* Main Spatial Canvas + Context Sidebar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Shared 3D Architectural Canvas (8 cols) */}
        <div className="lg:col-span-8">
          {accessibleMode ? (
            accessibleTreeFallback
          ) : (
            <Card className="relative h-[460px] overflow-hidden border-border-subtle bg-surface-violet/50 sm:h-[540px]">
              {/* Hover Status Pill (pure HTML overlay, zero WebGL portals) */}
              {hoverInfo && level === 'subject' && (
                <div className="pointer-events-none absolute top-3 left-3 z-20 max-w-xs rounded-[var(--radius-sm)] border border-violet-border bg-surface/95 px-3 py-2 text-xs shadow-sm backdrop-blur-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display font-bold text-text-primary truncate">
                      {hoverInfo.materialTitle}
                    </p>
                    <span className="shrink-0 rounded bg-surface-violet px-1.5 py-0.5 text-[10px] font-semibold text-violet-ink">
                      {hoverInfo.environmentLabel}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-text-secondary">
                    {hoverInfo.subtitle}
                  </p>
                </div>
              )}

              {/* Bottom Camera Hint */}
              <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-full border border-border-subtle bg-surface/85 px-3 py-1 text-[11px] font-medium text-text-secondary backdrop-blur-xs">
                {level === 'subject'
                  ? 'Drag to orbit · Scroll to zoom · Click any room to focus its PDF palace'
                  : 'Click objects to assign or recall concepts · Drag to orbit · Reset View to recenter'}
              </div>

              <PalaceErrorBoundary fallback={accessibleTreeFallback}>
                <Suspense
                  fallback={
                    <div className="flex h-full items-center justify-center text-sm text-text-secondary">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin text-violet-ink" />
                      Loading connected Memory Palace…
                    </div>
                  }
                >
                  <LazySubjectPalaceScene3D
                    layout={layout}
                    subjectColor={detail.subject.color}
                    level={level}
                    selectedMaterialId={selectedMaterialId}
                    activeTopicSection={activeSection}
                    activeTopicEnvironment={
                      activeTopicView?.environmentId ??
                      selectedRoom?.environmentId ??
                      'living_room'
                    }
                    activeRoomMode={mode}
                    selectedObjectId={requestedObjectId}
                    isDarkTheme={isDarkTheme}
                    reducedMotion={reducedMotion}
                    resetSignal={resetSignal}
                    onSelectRoom={(matId, repTopicId) =>
                      updateNavParams({
                        materialId: matId,
                        topicId: repTopicId,
                        section: 'section-0',
                        objectId: null,
                      })
                    }
                    onSelectObject={(objId) =>
                      updateNavParams({
                        materialId: selectedMaterialId,
                        topicId: activeTopicId,
                        section: activeSection?.roomSectionId ?? 'section-0',
                        objectId: objId,
                      })
                    }
                    onHoverInfoChange={setHoverInfo}
                  />
                </Suspense>
              </PalaceErrorBoundary>
            </Card>
          )}
        </div>

        {/* Right Context Panel (4 cols) */}
        <div className="space-y-4 lg:col-span-4">
          {level === 'subject' && (
            <Card className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-text-primary">
                  Connected Rooms ({layout.totalRooms})
                </h3>
                <Badge tone="violet">1 room / PDF</Badge>
              </div>
              <p className="text-xs text-text-secondary">
                Each structured PDF contributes one representative room to this
                connected palace. Click any room to focus or open its complete
                individual palace.
              </p>

              <div className="space-y-2">
                {layout.rooms.map((room) => {
                  const pct =
                    room.totalConcepts > 0
                      ? Math.round(
                          (room.coveredCount / room.totalConcepts) * 100,
                        )
                      : 0;
                  return (
                    <button
                      key={room.materialId}
                      type="button"
                      onClick={() =>
                        updateNavParams({
                          materialId: room.materialId,
                          topicId: room.representativeTopicId,
                          section: 'section-0',
                          objectId: null,
                        })
                      }
                      className="w-full rounded-[var(--radius-sm)] border border-border-subtle bg-canvas p-3 text-left transition-colors hover:border-violet cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-text-primary">
                          {room.materialTitle}
                        </span>
                        <Badge tone="neutral">
                          {ENV_BADGE_LABELS[room.environmentId]}
                        </Badge>
                      </div>
                      <p className="mt-1 truncate text-[11px] text-text-muted">
                        {room.representativeTopicTitle} · {room.assignedCount}/
                        {room.totalConcepts} anchored · {pct}% covered
                      </p>
                      <div className="mt-2">
                        <ProgressBar
                          value={pct}
                          accent={detail.subject.color}
                          label={`Progress for ${room.materialTitle}`}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              {layout.pendingMaterials.length > 0 && (
                <div className="border-t border-border-subtle pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                    Pending Structuring ({layout.pendingMaterials.length})
                  </p>
                  <ul className="mt-1.5 space-y-1.5">
                    {layout.pendingMaterials.map((pm) => (
                      <li
                        key={pm.materialId}
                        className="flex items-center justify-between gap-2 rounded bg-surface-elevated px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate text-text-secondary">
                          {pm.materialTitle}
                        </span>
                        <Link
                          to={`/materials/${encodeURIComponent(pm.materialId)}`}
                          className="shrink-0 font-semibold text-violet-ink hover:underline"
                        >
                          Structure
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          )}

          {level === 'room' && selectedRoom && (
            <div className="space-y-3">
              <Card className="space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsRoomPickerOpen(false);
                      updateNavParams({
                        materialId: null,
                        topicId: null,
                        section: null,
                        objectId: null,
                      });
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-violet-ink hover:underline cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>All Subject Rooms</span>
                  </button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setIsRoomPickerOpen((v) => !v)}
                  >
                    Change Room
                  </Button>
                </div>

                <div>
                  <h3 className="font-display text-sm font-bold text-text-primary">
                    {selectedRoom.materialTitle}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-text-secondary">
                    {ENV_BADGE_LABELS[
                      activeTopicView?.environmentId ?? selectedRoom.environmentId
                    ]}{' '}
                    · {selectedRoom.topicCount}{' '}
                    {selectedRoom.topicCount === 1 ? 'topic' : 'topics'} in full
                    palace
                  </p>
                </div>

                {/* Compact Representative Topic Selector (persists per material without overwriting topic environments) */}
                {selectedRoom.topics.length > 1 && (
                  <div className="space-y-1">
                    <label
                      htmlFor="representative-topic-select"
                      className="block text-[11px] font-semibold uppercase tracking-wide text-text-muted"
                    >
                      Representative Subject Room Topic
                    </label>
                    <select
                      id="representative-topic-select"
                      value={selectedRoom.representativeTopicId}
                      disabled={isSavingRepresentative}
                      onChange={(e) =>
                        void handleChangeRepresentativeTopic(e.target.value)
                      }
                      className="w-full rounded-[var(--radius-sm)] border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs text-text-primary focus:border-violet focus:outline-none"
                    >
                      {selectedRoom.topics.map((t) => (
                        <option key={t.topicId} value={t.topicId}>
                          {t.title} ({ENV_BADGE_LABELS[t.environmentId]})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {activeTopicView && activeTopicView.sections.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {activeTopicView.sections.map((sec) => (
                      <button
                        key={sec.roomSectionId}
                        type="button"
                        onClick={() =>
                          updateNavParams({
                            materialId: selectedRoom.materialId,
                            topicId: activeTopicView.topicId,
                            section: sec.roomSectionId,
                            objectId: null,
                          })
                        }
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer ${
                          activeSection?.roomSectionId === sec.roomSectionId
                            ? 'bg-violet text-white'
                            : 'border border-border-subtle bg-canvas text-text-secondary hover:border-violet'
                        }`}
                      >
                        {formatRoomSectionLabel(sec.roomSectionId)}
                      </button>
                    ))}
                  </div>
                )}
              </Card>

              {isLoadingRoomData ? (
                <Card className="flex items-center justify-center p-6 text-xs text-text-secondary">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-violet-ink" />
                  Loading interactive landmarks…
                </Card>
              ) : activeTopicView && activeSection ? (
                mode === 'customize' ? (
                  <CustomizeObjectPanel
                    selectedObject={selectedObject}
                    topicConcepts={activeTopicView.concepts}
                    currentSectionId={activeSection.roomSectionId}
                    isSaving={isSavingAssignment}
                    isRemoving={isRemovingAssignment}
                    actionError={assignmentError}
                    onSaveAssignment={handleSaveAssignment}
                    onRemoveAssignment={handleRemoveAssignment}
                    onClose={() =>
                      updateNavParams({
                        materialId: selectedRoom.materialId,
                        topicId: activeTopicView.topicId,
                        section: activeSection.roomSectionId,
                        objectId: null,
                      })
                    }
                  />
                ) : (
                  <ConceptLandmarkPanel
                    landmark={selectedObject}
                    materialId={selectedRoom.materialId}
                    hasAnyAssignmentsInRoom={
                      activeTopicView.assignedConcepts.length > 0
                    }
                    isStartingRecall={isStartingRecall}
                    recallError={recallError}
                    onRecallConcept={handleRecallConcept}
                    onViewSourcePage={(page) =>
                      navigate(
                        `/materials/${encodeURIComponent(selectedRoom.materialId)}?tab=explore&page=${page}`,
                      )
                    }
                    onSwitchToCustomize={() => setMode('customize')}
                    onClose={() =>
                      updateNavParams({
                        materialId: selectedRoom.materialId,
                        topicId: activeTopicView.topicId,
                        section: activeSection.roomSectionId,
                        objectId: null,
                      })
                    }
                  />
                )
              ) : null}

              {/* Quick summary of assigned landmarks in this room */}
              {activeTopicView &&
                activeTopicView.assignedConcepts.length > 0 && (
                  <Card className="space-y-2 p-3.5">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                      <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                      Anchored in this room (
                      {activeTopicView.assignedConcepts.length})
                    </p>
                    <div className="space-y-1">
                      {activeSection?.objects
                        .filter((o) => Boolean(o.assignment && o.concept))
                        .map((o) => {
                          const meta = o.status
                            ? LANDMARK_STATUS_META[o.status]
                            : null;
                          return (
                            <button
                              key={o.objectDef.objectId}
                              type="button"
                              onClick={() =>
                                updateNavParams({
                                  materialId: selectedRoom.materialId,
                                  topicId: activeTopicView.topicId,
                                  section: activeSection.roomSectionId,
                                  objectId: o.objectDef.objectId,
                                })
                              }
                              className="flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-xs hover:bg-surface-subtle cursor-pointer"
                            >
                              <span className="truncate font-medium text-text-primary">
                                {o.concept?.title}
                              </span>
                              {meta && (
                                <span
                                  className="h-2 w-2 shrink-0 rounded-full"
                                  style={{ backgroundColor: meta.hexColor }}
                                  title={meta.label}
                                />
                              )}
                            </button>
                          );
                        })}
                    </div>
                  </Card>
                )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
