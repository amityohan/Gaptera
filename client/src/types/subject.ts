import {
  Atom,
  BookOpen,
  Brain,
  Code2,
  Compass,
  FlaskConical,
  Globe,
  Landmark,
  Layers,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import type {
  ConceptGapStatus,
  PalaceEnvironmentId,
  PublicPalaceAssignment,
  RevisionCategory,
} from './learning';
import type { PublicMaterial } from './material';

export type SubjectColorId = 'violet' | 'blue' | 'mint' | 'amber' | 'coral';

export type SubjectIconId =
  | 'book'
  | 'atom'
  | 'brain'
  | 'code'
  | 'compass'
  | 'flask'
  | 'globe'
  | 'landmark'
  | 'layers'
  | 'sparkles';

export interface PublicSubject {
  id: string;
  name: string;
  description: string;
  color: SubjectColorId;
  icon: SubjectIconId;
  createdAt: string;
  updatedAt: string;
}

export interface SubjectLearningStats {
  totalMaterials: number;
  structuredMaterials: number;
  totalActiveConcepts: number;
  assessedConcepts: number;
  coveredCount: number;
  partialCount: number;
  incorrectCount: number;
  missingCount: number;
  notAssessedCount: number;
  coveredPercent: number;
  completedSessionsCount: number;
  dueForRevisionCount: number;
  overdueCount: number;
  dueTodayCount: number;
}

export interface SubjectListItem {
  subject: PublicSubject;
  stats: SubjectLearningStats;
}

export interface SubjectListResponse {
  subjects: SubjectListItem[];
  unassignedMaterialsCount: number;
}

export interface SubjectMaterialSummary {
  material: PublicMaterial;
  totalConcepts: number;
  coveredCount: number;
  partialCount: number;
  incorrectCount: number;
  missingCount: number;
  notAssessedCount: number;
  coveredPercent: number;
  dueForRevisionCount: number;
}

export interface SubjectPalaceTopicSummary {
  topicId: string;
  title: string;
  summary: string;
  order: number;
  environmentId: PalaceEnvironmentId;
  hasExplicitEnvironment: boolean;
  totalConcepts: number;
  coveredCount: number;
  assignedCount: number;
  assignments: PublicPalaceAssignment[];
}

export interface SubjectPalaceWing {
  materialId: string;
  materialTitle: string;
  isStructured: boolean;
  structuringStatus: PublicMaterial['structuringStatus'];
  activeGenerationVersion: number;
  totalConcepts: number;
  coveredCount: number;
  assignedCount: number;
  representativeTopicId?: string | null;
  representativeEnvironmentId?: PalaceEnvironmentId;
  topics: SubjectPalaceTopicSummary[];
}

export interface SubjectRevisionItem {
  conceptId: string;
  conceptTitle: string;
  materialId: string;
  materialTitle: string;
  topicId: string;
  topicTitle: string;
  latestStatus: ConceptGapStatus;
  attemptCount: number;
  lastAssessedAt: string;
  nextRevisionAt: string;
  revisionIntervalMinutes: number;
  consecutiveCoveredCount: number;
  category: RevisionCategory;
  sourcePages: number[];
}

export interface SubjectUnassessedItem {
  conceptId: string;
  conceptTitle: string;
  materialId: string;
  materialTitle: string;
  topicId: string;
  topicTitle: string;
  sourcePages: number[];
}

export interface SubjectDetailResponse {
  subject: PublicSubject;
  stats: SubjectLearningStats;
  materials: SubjectMaterialSummary[];
  unassignedMaterials: PublicMaterial[];
  otherSubjects: PublicSubject[];
  palaceWings: SubjectPalaceWing[];
  revision: {
    summary: {
      overdueCount: number;
      dueTodayCount: number;
      upcomingCount: number;
      notAssessedCount: number;
      totalDueNow: number;
    };
    overdue: SubjectRevisionItem[];
    dueToday: SubjectRevisionItem[];
    upcoming: SubjectRevisionItem[];
    notAssessed: SubjectUnassessedItem[];
  };
}

export const SUBJECT_COLOR_OPTIONS: Array<{
  id: SubjectColorId;
  label: string;
  hex: string;
  softBg: string;
  border: string;
  ink: string;
  dot: string;
}> = [
  {
    id: 'violet',
    label: 'Lavender',
    hex: '#7464e8',
    softBg: 'bg-surface-violet',
    border: 'border-violet-border',
    ink: 'text-violet-ink',
    dot: 'bg-violet',
  },
  {
    id: 'blue',
    label: 'Sky Blue',
    hex: '#5f94e6',
    softBg: 'bg-surface-blue',
    border: 'border-blue-border',
    ink: 'text-blue-ink',
    dot: 'bg-blue',
  },
  {
    id: 'mint',
    label: 'Sage Mint',
    hex: '#4db39a',
    softBg: 'bg-surface-mint',
    border: 'border-mint-border',
    ink: 'text-mint-ink',
    dot: 'bg-mint',
  },
  {
    id: 'amber',
    label: 'Warm Amber',
    hex: '#e2ae46',
    softBg: 'bg-surface-amber',
    border: 'border-amber-border',
    ink: 'text-amber-ink',
    dot: 'bg-amber',
  },
  {
    id: 'coral',
    label: 'Terracotta',
    hex: '#e88262',
    softBg: 'bg-surface-coral',
    border: 'border-coral-border',
    ink: 'text-coral-ink',
    dot: 'bg-coral',
  },
];

export function getSubjectColorMeta(color: SubjectColorId) {
  return (
    SUBJECT_COLOR_OPTIONS.find((c) => c.id === color) ??
    SUBJECT_COLOR_OPTIONS[0]
  );
}

export const SUBJECT_ICON_OPTIONS: Array<{
  id: SubjectIconId;
  label: string;
  icon: LucideIcon;
}> = [
  { id: 'book', label: 'Literature & Notes', icon: BookOpen },
  { id: 'atom', label: 'Physics & Chemistry', icon: Atom },
  { id: 'brain', label: 'Psychology & Bio', icon: Brain },
  { id: 'code', label: 'Computer Science', icon: Code2 },
  { id: 'flask', label: 'Lab Sciences', icon: FlaskConical },
  { id: 'globe', label: 'Geography & History', icon: Globe },
  { id: 'landmark', label: 'Law & Economics', icon: Landmark },
  { id: 'compass', label: 'Architecture & Design', icon: Compass },
  { id: 'layers', label: 'Systems & Math', icon: Layers },
  { id: 'sparkles', label: 'General Studies', icon: Sparkles },
];

export function getSubjectIcon(icon: SubjectIconId): LucideIcon {
  return (
    SUBJECT_ICON_OPTIONS.find((i) => i.id === icon)?.icon ?? BookOpen
  );
}
