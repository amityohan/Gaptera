import type {
  ConceptGapStatus,
  MaterialLearningProgressResponse,
  MaterialStructureResponse,
  PalaceEnvironmentId,
  PalaceObjectId,
  PublicConceptProgress,
  PublicPalaceAssignment,
  PublicPalaceRoomPreference,
  PublicStructuredConcept,
  PublicTopicHierarchy,
  PublicVisualInterpretation,
} from '../types/learning';

export type LandmarkKnowledgeStatus = ConceptGapStatus | 'not_assessed';

export type PropObjectId =
  | 'computer'
  | 'desk_lamp'
  | 'globe'
  | 'radio'
  | 'picture_frame'
  | 'clock'
  | 'vase'
  | 'books'
  | 'notebook'
  | 'storage_box'
  | 'sculpture'
  | 'plant';

export interface PalaceRoomObjectDefinition {
  objectId: PalaceObjectId;
  objectLabel: string;
  areaLabel: string;
  category: 'furniture' | 'prop';
  position: [number, number, number];
  rotationY: number;
  baseRadius: number;
  tooltipOffsetY: number;
  wallMounted?: boolean;
}

export interface PalaceEnvironmentMeta {
  id: PalaceEnvironmentId;
  name: string;
  tagline: string;
  description: string;
  objectCount: number;
  accentTone: 'mint' | 'blue' | 'amber';
}

export const LIVING_ROOM_OBJECTS: readonly PalaceRoomObjectDefinition[] = [
  { objectId: 'sofa', objectLabel: 'Plush Sofa', areaLabel: 'Lounge Area', category: 'furniture', position: [-1.92, 0, 0.52], rotationY: 0, baseRadius: 1.05, tooltipOffsetY: 1.25 },
  { objectId: 'coffee_table', objectLabel: 'Coffee Table', areaLabel: 'Lounge Area', category: 'furniture', position: [-0.1, 0, 0.65], rotationY: 0, baseRadius: 0.78, tooltipOffsetY: 0.85 },
  { objectId: 'bookshelf', objectLabel: 'Walnut Bookshelf', areaLabel: 'Back Wall', category: 'furniture', position: [-2.05, 0, -2.72], rotationY: 0, baseRadius: 0.78, tooltipOffsetY: 2.65 },
  { objectId: 'console_table', objectLabel: 'Mid-Century Console', areaLabel: 'Back Wall', category: 'furniture', position: [-0.16, 0, -2.62], rotationY: 0, baseRadius: 0.82, tooltipOffsetY: 1.15 },
  { objectId: 'study_desk', objectLabel: 'Study Desk', areaLabel: 'Study Corner', category: 'furniture', position: [1.56, 0, -2.44], rotationY: 0, baseRadius: 0.9, tooltipOffsetY: 1.25 },
  { objectId: 'study_chair', objectLabel: 'Study Chair', areaLabel: 'Study Corner', category: 'furniture', position: [1.34, 0, -1.68], rotationY: -0.22, baseRadius: 0.44, tooltipOffsetY: 1.2 },
  { objectId: 'floor_lamp', objectLabel: 'Standing Floor Lamp', areaLabel: 'Reading Corner', category: 'furniture', position: [-2.62, 0, -1.25], rotationY: 0, baseRadius: 0.36, tooltipOffsetY: 2.35 },
  { objectId: 'window', objectLabel: 'Sunlit Window & Curtains', areaLabel: 'Left Wall', category: 'furniture', position: [-3.16, 2.05, 0.2], rotationY: 0, baseRadius: 0.6, tooltipOffsetY: 1.18, wallMounted: true },
  { objectId: 'computer', objectLabel: 'Study Laptop', areaLabel: 'Study Desk', category: 'prop', position: [1.15, 0.94, -2.42], rotationY: 0.08, baseRadius: 0.42, tooltipOffsetY: 0.56 },
  { objectId: 'desk_lamp', objectLabel: 'Brass Desk Lamp', areaLabel: 'Study Desk', category: 'prop', position: [2.05, 0.94, -2.52], rotationY: -0.35, baseRadius: 0.28, tooltipOffsetY: 0.72 },
  { objectId: 'globe', objectLabel: 'World Globe', areaLabel: 'Console Table', category: 'prop', position: [-0.55, 0.88, -2.62], rotationY: 0.2, baseRadius: 0.28, tooltipOffsetY: 0.66 },
  { objectId: 'radio', objectLabel: 'Vintage Radio', areaLabel: 'Console Table', category: 'prop', position: [0.22, 0.88, -2.62], rotationY: -0.08, baseRadius: 0.3, tooltipOffsetY: 0.48 },
  { objectId: 'picture_frame', objectLabel: 'Framed Wall Art', areaLabel: 'Gallery Wall', category: 'prop', position: [-0.15, 2.25, -3.02], rotationY: 0, baseRadius: 0.38, tooltipOffsetY: 0.65, wallMounted: true },
  { objectId: 'clock', objectLabel: 'Mantle Clock', areaLabel: 'Bookshelf', category: 'prop', position: [-2.05, 2.38, -2.72], rotationY: 0.05, baseRadius: 0.28, tooltipOffsetY: 0.52 },
  { objectId: 'vase', objectLabel: 'Ceramic Vase', areaLabel: 'Bookshelf', category: 'prop', position: [-1.62, 1.38, -2.66], rotationY: 0.15, baseRadius: 0.24, tooltipOffsetY: 0.54 },
  { objectId: 'books', objectLabel: 'Book Stack', areaLabel: 'Coffee Table', category: 'prop', position: [-0.46, 0.54, 0.44], rotationY: 0.22, baseRadius: 0.32, tooltipOffsetY: 0.42 },
  { objectId: 'notebook', objectLabel: 'Study Notebook', areaLabel: 'Coffee Table', category: 'prop', position: [0.26, 0.54, 0.86], rotationY: -0.24, baseRadius: 0.32, tooltipOffsetY: 0.38 },
  { objectId: 'storage_box', objectLabel: 'Keepsake Chest', areaLabel: 'Reading Corner', category: 'prop', position: [-2.22, 0, 2.24], rotationY: 0.32, baseRadius: 0.46, tooltipOffsetY: 0.68 },
  { objectId: 'sculpture', objectLabel: 'Ceramic Sculpture', areaLabel: 'Side Pedestal', category: 'prop', position: [2.42, 0, -0.45], rotationY: -0.35, baseRadius: 0.4, tooltipOffsetY: 1.24 },
  { objectId: 'plant', objectLabel: 'Potted Monstera', areaLabel: 'Sunlit Corner', category: 'prop', position: [2.25, 0, 1.55], rotationY: -0.5, baseRadius: 0.46, tooltipOffsetY: 1.35 },
] as const;

export const BEDROOM_OBJECTS: readonly PalaceRoomObjectDefinition[] = [
  { objectId: 'bed', objectLabel: 'Cozy Bed', areaLabel: 'Sleeping Area', category: 'furniture', position: [-1.52, 0, -1.45], rotationY: 0, baseRadius: 1.28, tooltipOffsetY: 1.35 },
  { objectId: 'bedside_table', objectLabel: 'Bedside Table', areaLabel: 'Sleeping Area', category: 'furniture', position: [0.05, 0, -2.58], rotationY: 0, baseRadius: 0.46, tooltipOffsetY: 0.92 },
  { objectId: 'alarm_clock', objectLabel: 'Alarm Clock', areaLabel: 'Bedside Table', category: 'prop', position: [-0.15, 0.62, -2.48], rotationY: 0.18, baseRadius: 0.2, tooltipOffsetY: 0.42 },
  { objectId: 'bedside_lamp', objectLabel: 'Bedside Lamp', areaLabel: 'Bedside Table', category: 'prop', position: [0.22, 0.62, -2.62], rotationY: 0, baseRadius: 0.22, tooltipOffsetY: 0.68 },
  { objectId: 'wardrobe', objectLabel: 'Tall Wardrobe', areaLabel: 'Left Wall', category: 'furniture', position: [-2.56, 0, 1.48], rotationY: Math.PI / 2, baseRadius: 0.78, tooltipOffsetY: 2.65 },
  { objectId: 'mirror', objectLabel: 'Arched Floor Mirror', areaLabel: 'Dressing Corner', category: 'furniture', position: [-1.55, 0, 2.38], rotationY: 0.58, baseRadius: 0.42, tooltipOffsetY: 2.05 },
  { objectId: 'bedroom_desk', objectLabel: 'Study Desk', areaLabel: 'Study Corner', category: 'furniture', position: [1.72, 0, -2.42], rotationY: 0, baseRadius: 0.88, tooltipOffsetY: 1.22 },
  { objectId: 'bedroom_chair', objectLabel: 'Desk Chair', areaLabel: 'Study Corner', category: 'furniture', position: [1.62, 0, -1.58], rotationY: -0.22, baseRadius: 0.42, tooltipOffsetY: 1.18 },
  { objectId: 'bedroom_laptop', objectLabel: 'Study Laptop', areaLabel: 'Study Desk', category: 'prop', position: [1.45, 0.94, -2.42], rotationY: 0.08, baseRadius: 0.38, tooltipOffsetY: 0.56 },
  { objectId: 'bedroom_books', objectLabel: 'Desk Books', areaLabel: 'Study Desk', category: 'prop', position: [2.25, 0.94, -2.48], rotationY: -0.2, baseRadius: 0.28, tooltipOffsetY: 0.42 },
  { objectId: 'laundry_basket', objectLabel: 'Laundry Basket', areaLabel: 'Front Corner', category: 'prop', position: [2.35, 0, 1.45], rotationY: 0, baseRadius: 0.42, tooltipOffsetY: 0.95 },
  { objectId: 'bedroom_window', objectLabel: 'Bedroom Window & Curtains', areaLabel: 'Left Wall', category: 'furniture', position: [-3.16, 2.05, -0.35], rotationY: 0, baseRadius: 0.6, tooltipOffsetY: 1.18, wallMounted: true },
  { objectId: 'wall_posters', objectLabel: 'Wall Posters', areaLabel: 'Back Wall', category: 'prop', position: [1.18, 2.25, -3.02], rotationY: 0, baseRadius: 0.45, tooltipOffsetY: 0.65, wallMounted: true },
  { objectId: 'bedroom_plant', objectLabel: 'Potted Plant', areaLabel: 'Right Wall', category: 'prop', position: [2.42, 0, -0.28], rotationY: -0.3, baseRadius: 0.42, tooltipOffsetY: 1.3 },
] as const;

export const LIBRARY_OBJECTS: readonly PalaceRoomObjectDefinition[] = [
  { objectId: 'library_bookshelf_back', objectLabel: 'Grand Back Bookshelf', areaLabel: 'Back Wall', category: 'furniture', position: [-1.42, 0, -2.72], rotationY: 0, baseRadius: 1.15, tooltipOffsetY: 2.95 },
  { objectId: 'library_bookshelf_left', objectLabel: 'West Bookshelf', areaLabel: 'Left Wall', category: 'furniture', position: [-2.72, 0, 1.52], rotationY: Math.PI / 2, baseRadius: 0.85, tooltipOffsetY: 2.65 },
  { objectId: 'bookshelf_ladder', objectLabel: 'Bookshelf Ladder', areaLabel: 'Back Wall', category: 'prop', position: [-0.88, 0, -2.14], rotationY: 0, baseRadius: 0.42, tooltipOffsetY: 2.55 },
  { objectId: 'blackboard', objectLabel: 'Study Blackboard', areaLabel: 'Back Wall', category: 'furniture', position: [1.38, 2.1, -3.02], rotationY: 0, baseRadius: 0.55, tooltipOffsetY: 0.82, wallMounted: true },
  { objectId: 'library_window', objectLabel: 'Library Window', areaLabel: 'Left Wall', category: 'furniture', position: [-3.16, 2.05, -0.75], rotationY: 0, baseRadius: 0.6, tooltipOffsetY: 1.18, wallMounted: true },
  { objectId: 'vintage_clock', objectLabel: 'Vintage Mantle Clock', areaLabel: 'West Bookshelf', category: 'prop', position: [-2.72, 2.38, 1.52], rotationY: Math.PI / 2, baseRadius: 0.28, tooltipOffsetY: 0.52 },
  { objectId: 'reading_armchair', objectLabel: 'Reading Armchair', areaLabel: 'Reading Nook', category: 'furniture', position: [-1.18, 0, 1.25], rotationY: 0.55, baseRadius: 0.72, tooltipOffsetY: 1.25 },
  { objectId: 'writing_desk', objectLabel: 'Writing Desk', areaLabel: 'Study Center', category: 'furniture', position: [1.18, 0, -0.95], rotationY: -0.1, baseRadius: 0.96, tooltipOffsetY: 1.22 },
  { objectId: 'library_chair', objectLabel: 'Desk Chair', areaLabel: 'Study Center', category: 'furniture', position: [1.26, 0, -1.85], rotationY: Math.PI - 0.1, baseRadius: 0.44, tooltipOffsetY: 1.2 },
  { objectId: 'library_globe', objectLabel: 'Antique Globe', areaLabel: 'Writing Desk', category: 'prop', position: [0.55, 0.94, -1.04], rotationY: 0.25, baseRadius: 0.28, tooltipOffsetY: 0.66 },
  { objectId: 'library_desk_lamp', objectLabel: "Banker's Desk Lamp", areaLabel: 'Writing Desk', category: 'prop', position: [1.78, 0.94, -1.1], rotationY: -0.35, baseRadius: 0.26, tooltipOffsetY: 0.72 },
  { objectId: 'stacked_books', objectLabel: 'Stacked Volumes', areaLabel: 'Writing Desk', category: 'prop', position: [1.15, 0.94, -0.64], rotationY: 0.14, baseRadius: 0.3, tooltipOffsetY: 0.42 },
  { objectId: 'filing_cabinet', objectLabel: 'Filing Cabinet', areaLabel: 'Archive Corner', category: 'furniture', position: [2.52, 0, -2.42], rotationY: 0, baseRadius: 0.48, tooltipOffsetY: 1.48 },
  { objectId: 'library_plant', objectLabel: 'Library Fern', areaLabel: 'Sunlit Corner', category: 'prop', position: [2.28, 0, 1.48], rotationY: -0.4, baseRadius: 0.44, tooltipOffsetY: 1.32 },
] as const;

export const PALACE_OBJECTS_BY_ENVIRONMENT: Record<
  PalaceEnvironmentId,
  readonly PalaceRoomObjectDefinition[]
> = {
  living_room: LIVING_ROOM_OBJECTS,
  bedroom: BEDROOM_OBJECTS,
  library: LIBRARY_OBJECTS,
};

export const PALACE_ROOM_OBJECTS: readonly PalaceRoomObjectDefinition[] =
  LIVING_ROOM_OBJECTS;

export const PALACE_OBJECTS_BY_ID: Record<
  PalaceObjectId,
  PalaceRoomObjectDefinition
> = Object.fromEntries(
  [
    ...LIVING_ROOM_OBJECTS,
    ...BEDROOM_OBJECTS,
    ...LIBRARY_OBJECTS,
  ].map((obj) => [obj.objectId, obj]),
) as Record<PalaceObjectId, PalaceRoomObjectDefinition>;

export const PALACE_ENVIRONMENTS: readonly PalaceEnvironmentMeta[] = [
  {
    id: 'living_room',
    name: 'Living Room',
    tagline: 'Warm & Cozy',
    description:
      'Muted sage-teal walls, oak floorboards, plush sofa, bookshelf, study desk, and sunlit curtains.',
    objectCount: LIVING_ROOM_OBJECTS.length,
    accentTone: 'mint',
  },
  {
    id: 'bedroom',
    name: 'Bedroom',
    tagline: 'Calm & Personal',
    description:
      'Soft dusty-blue and lavender tones with a cozy bed, wardrobe, arched mirror, alarm clock, and study desk.',
    objectCount: BEDROOM_OBJECTS.length,
    accentTone: 'blue',
  },
  {
    id: 'library',
    name: 'Library',
    tagline: 'Focused & Classic',
    description:
      'Warm walnut bookcases, forest-green walls, rolling ladder, blackboard, leather armchair, and writing desk.',
    objectCount: LIBRARY_OBJECTS.length,
    accentTone: 'amber',
  },
] as const;

export const PALACE_ENVIRONMENT_META_BY_ID: Record<
  PalaceEnvironmentId,
  PalaceEnvironmentMeta
> = Object.fromEntries(
  PALACE_ENVIRONMENTS.map((env) => [env.id, env]),
) as Record<PalaceEnvironmentId, PalaceEnvironmentMeta>;

export const MAX_OBJECTS_PER_SECTION = LIVING_ROOM_OBJECTS.length;

export interface LandmarkStatusMeta {
  status: LandmarkKnowledgeStatus;
  label: string;
  shortLabel: string;
  description: string;
  hexColor: string;
  emissiveColor: string;
  badgeTone: 'mint' | 'amber' | 'coral' | 'blue' | 'neutral';
}

export const LANDMARK_STATUS_META: Record<
  LandmarkKnowledgeStatus,
  LandmarkStatusMeta
> = {
  covered: {
    status: 'covered',
    label: 'Covered',
    shortLabel: 'Covered',
    description: 'Latest explanation demonstrated solid understanding',
    hexColor: '#3cb396',
    emissiveColor: '#2a9d82',
    badgeTone: 'mint',
  },
  partial: {
    status: 'partial',
    label: 'Partial',
    shortLabel: 'Partial',
    description: 'Partially explained; some important details were missed',
    hexColor: '#e5a93b',
    emissiveColor: '#c98a1c',
    badgeTone: 'amber',
  },
  incorrect: {
    status: 'incorrect',
    label: 'Incorrect',
    shortLabel: 'Incorrect',
    description: 'Latest explanation contained a misconception',
    hexColor: '#e56f51',
    emissiveColor: '#c94c2e',
    badgeTone: 'coral',
  },
  missing: {
    status: 'missing',
    label: 'Missing',
    shortLabel: 'Missing',
    description: 'Assessed in a session, but omitted from your explanation',
    hexColor: '#5c8fd6',
    emissiveColor: '#3b6db8',
    badgeTone: 'blue',
  },
  not_assessed: {
    status: 'not_assessed',
    label: 'Not assessed',
    shortLabel: 'Not assessed',
    description: 'Not yet practiced in a completed learning session',
    hexColor: '#9894a3',
    emissiveColor: '#6d6978',
    badgeTone: 'neutral',
  },
};

export interface TopicConceptEntry {
  concept: PublicStructuredConcept;
  subtopicTitle: string | null;
  progress: PublicConceptProgress | null;
  status: LandmarkKnowledgeStatus;
  relatedVisuals: PublicVisualInterpretation[];
  assignment: PublicPalaceAssignment | null;
}

export interface RoomObjectState {
  objectDef: PalaceRoomObjectDefinition;
  assignment: PublicPalaceAssignment | null;
  concept: PublicStructuredConcept | null;
  subtopicTitle: string | null;
  status: LandmarkKnowledgeStatus | null;
  progress: PublicConceptProgress | null;
  relatedVisuals: PublicVisualInterpretation[];
}

export interface PalaceSectionState {
  roomSectionId: string;
  sectionIndex: number;
  sectionLabel: string;
  objects: RoomObjectState[];
  assignedObjects: RoomObjectState[];
  counts: Record<LandmarkKnowledgeStatus, number>;
  weakAssignedObjects: RoomObjectState[];
}

export interface PalaceTopicState {
  topicId: string;
  topicTitle: string;
  topicSummary: string;
  environmentId: PalaceEnvironmentId;
  hasExplicitEnvironment: boolean;
  concepts: TopicConceptEntry[];
  assignedConcepts: TopicConceptEntry[];
  unassignedConcepts: TopicConceptEntry[];
  sections: PalaceSectionState[];
}

const WEAK_PRIORITY: Record<Exclude<ConceptGapStatus, 'covered'>, number> = {
  incorrect: 0,
  partial: 1,
  missing: 2,
};

function collectOrderedTopicConcepts(topic: PublicTopicHierarchy): Array<{
  concept: PublicStructuredConcept;
  subtopicTitle: string | null;
}> {
  const ordered: Array<{
    concept: PublicStructuredConcept;
    subtopicTitle: string | null;
  }> = [];

  const direct = [...topic.directConcepts].sort(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id),
  );
  for (const concept of direct) {
    ordered.push({ concept, subtopicTitle: null });
  }

  const subtopics = [...topic.subtopics].sort(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id),
  );
  for (const subtopic of subtopics) {
    const subConcepts = [...subtopic.concepts].sort(
      (a, b) => a.order - b.order || a.id.localeCompare(b.id),
    );
    for (const concept of subConcepts) {
      ordered.push({ concept, subtopicTitle: subtopic.title });
    }
  }

  return ordered;
}

export function formatRoomSectionLabel(sectionId: string): string {
  const match = /^section-([0-9]+)$/.exec(sectionId);
  if (!match) return sectionId;
  return `Section ${Number(match[1]) + 1}`;
}

/**
 * Builds user-customizable topic rooms from the active structured material,
 * persisted user assignments, persisted room environment preferences, and
 * persisted ConceptProgress.
 */
export function buildCustomPalaceTopics(
  structure: MaterialStructureResponse,
  assignments: PublicPalaceAssignment[],
  progressResponse: MaterialLearningProgressResponse | null,
  roomPreferences: PublicPalaceRoomPreference[] = [],
): PalaceTopicState[] {
  const progressByConceptId = new Map<string, PublicConceptProgress>();
  if (progressResponse) {
    for (const item of progressResponse.conceptProgress) {
      progressByConceptId.set(item.conceptId, item);
    }
  }

  const visualsByConceptId = new Map<string, PublicVisualInterpretation[]>();
  for (const visual of structure.visuals ?? []) {
    for (const conceptId of visual.relatedConceptIds) {
      const list = visualsByConceptId.get(conceptId) ?? [];
      list.push(visual);
      visualsByConceptId.set(conceptId, list);
    }
  }

  const assignmentsByTopicId = new Map<string, PublicPalaceAssignment[]>();
  for (const a of assignments) {
    const list = assignmentsByTopicId.get(a.topicId) ?? [];
    list.push(a);
    assignmentsByTopicId.set(a.topicId, list);
  }

  const prefByTopicId = new Map<string, PalaceEnvironmentId>();
  for (const pref of roomPreferences) {
    prefByTopicId.set(pref.topicId, pref.environmentId);
  }

  const sortedTopics = [...structure.topics].sort(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id),
  );

  return sortedTopics.map((topic) => {
    const topicAssignments = assignmentsByTopicId.get(topic.id) ?? [];
    const savedEnv = prefByTopicId.get(topic.id);
    const environmentId: PalaceEnvironmentId = savedEnv ?? 'living_room';
    const hasExplicitEnvironment =
      savedEnv !== undefined || topicAssignments.length > 0;

    const envObjects = PALACE_OBJECTS_BY_ENVIRONMENT[environmentId];
    const assignmentByConceptId = new Map<string, PublicPalaceAssignment>();
    const assignmentBySectionObject = new Map<string, PublicPalaceAssignment>();
    let maxAssignedSectionIndex = 0;

    for (const a of topicAssignments) {
      assignmentByConceptId.set(a.conceptId, a);
      assignmentBySectionObject.set(`${a.roomSectionId}:${a.objectId}`, a);
      const secMatch = /^section-([0-9]+)$/.exec(a.roomSectionId);
      if (secMatch) {
        maxAssignedSectionIndex = Math.max(
          maxAssignedSectionIndex,
          Number(secMatch[1]),
        );
      }
    }

    const rawConcepts = collectOrderedTopicConcepts(topic);
    const conceptEntryById = new Map<string, TopicConceptEntry>();
    const concepts: TopicConceptEntry[] = rawConcepts.map(
      ({ concept, subtopicTitle }) => {
        const progress = progressByConceptId.get(concept.id) ?? null;
        const entry: TopicConceptEntry = {
          concept,
          subtopicTitle,
          progress,
          status: progress?.latestStatus ?? 'not_assessed',
          relatedVisuals: visualsByConceptId.get(concept.id) ?? [],
          assignment: assignmentByConceptId.get(concept.id) ?? null,
        };
        conceptEntryById.set(concept.id, entry);
        return entry;
      },
    );

    const assignedConcepts = concepts.filter((c) => c.assignment !== null);
    const unassignedConcepts = concepts.filter((c) => c.assignment === null);

    const minSectionsForCapacity = Math.max(
      1,
      Math.ceil(concepts.length / envObjects.length),
    );
    const totalSections = Math.max(
      minSectionsForCapacity,
      maxAssignedSectionIndex + 1,
    );

    const sections: PalaceSectionState[] = Array.from(
      { length: totalSections },
      (_, sectionIndex) => {
        const roomSectionId = `section-${sectionIndex}`;
        const counts: Record<LandmarkKnowledgeStatus, number> = {
          covered: 0,
          partial: 0,
          incorrect: 0,
          missing: 0,
          not_assessed: 0,
        };

        const objects: RoomObjectState[] = envObjects.map((objectDef) => {
          const assignment =
            assignmentBySectionObject.get(
              `${roomSectionId}:${objectDef.objectId}`,
            ) ?? null;
          const conceptEntry = assignment
            ? conceptEntryById.get(assignment.conceptId) ?? null
            : null;

          if (assignment && conceptEntry) {
            counts[conceptEntry.status] += 1;
            return {
              objectDef,
              assignment,
              concept: conceptEntry.concept,
              subtopicTitle: conceptEntry.subtopicTitle,
              status: conceptEntry.status,
              progress: conceptEntry.progress,
              relatedVisuals: conceptEntry.relatedVisuals,
            };
          }

          return {
            objectDef,
            assignment: null,
            concept: null,
            subtopicTitle: null,
            status: null,
            progress: null,
            relatedVisuals: [],
          };
        });

        const assignedObjects = objects.filter((o) => o.assignment !== null);
        const weakAssignedObjects = assignedObjects
          .filter(
            (o): o is RoomObjectState & {
              status: Exclude<ConceptGapStatus, 'covered'>;
            } =>
              o.status === 'incorrect' ||
              o.status === 'partial' ||
              o.status === 'missing',
          )
          .sort(
            (a, b) =>
              WEAK_PRIORITY[a.status] - WEAK_PRIORITY[b.status] ||
              a.objectDef.objectLabel.localeCompare(b.objectDef.objectLabel),
          );

        return {
          roomSectionId,
          sectionIndex,
          sectionLabel: `Section ${sectionIndex + 1}`,
          objects,
          assignedObjects,
          counts,
          weakAssignedObjects,
        };
      },
    );

    return {
      topicId: topic.id,
      topicTitle: topic.title,
      topicSummary: topic.summary,
      environmentId,
      hasExplicitEnvironment,
      concepts,
      assignedConcepts,
      unassignedConcepts,
      sections,
    };
  });
}

export function isWebGLAvailable(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}
