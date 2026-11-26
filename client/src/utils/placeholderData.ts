import type {
  ActivityItem,
  LearningMaterial,
  LearningStat,
  PalaceLandmark,
} from '../types/dashboard';

export const LEARNING_STATS: LearningStat[] = [
  {
    id: 'materials',
    label: 'Materials uploaded',
    value: '14',
    detail: '+2 added this week',
    accent: 'blue',
  },
  {
    id: 'concepts',
    label: 'Concepts reviewed',
    value: '128',
    detail: '84% recall accuracy',
    accent: 'mint',
  },
  {
    id: 'gaps',
    label: 'Knowledge gaps identified',
    value: '9',
    detail: '3 high priority to close',
    accent: 'coral',
  },
  {
    id: 'streak',
    label: 'Current learning streak',
    value: '12 days',
    detail: 'Personal best: 19 days',
    accent: 'amber',
    streakDays: [true, true, true, true, true, true, false],
  },
];

export const CONTINUE_MATERIALS: LearningMaterial[] = [
  {
    id: 'raft-consensus',
    title: 'Distributed Systems: Consensus & Raft',
    subject: 'Computer Science',
    lastStudied: 'Today, 09:40',
    progress: 72,
    conceptsCount: 24,
    accent: 'violet',
    masteryLabel: 'Partially understood',
    masteryAccent: 'amber',
  },
  {
    id: 'synaptic-plasticity',
    title: 'Cognitive Neuroscience: Synaptic Plasticity',
    subject: 'Neuroscience',
    lastStudied: 'Yesterday',
    progress: 48,
    conceptsCount: 18,
    accent: 'coral',
    masteryLabel: '2 gaps flagged',
    masteryAccent: 'coral',
  },
  {
    id: 'monetary-transmission',
    title: 'Macroeconomics: Monetary Transmission',
    subject: 'Economics',
    lastStudied: 'Nov 24',
    progress: 86,
    conceptsCount: 15,
    accent: 'mint',
    masteryLabel: 'Strong recall',
    masteryAccent: 'mint',
  },
  {
    id: 'eigenvalues-svd',
    title: 'Linear Algebra: Eigenvalues & SVD',
    subject: 'Mathematics',
    lastStudied: 'Nov 22',
    progress: 35,
    conceptsCount: 21,
    accent: 'blue',
    masteryLabel: 'Partially understood',
    masteryAccent: 'amber',
  },
];

export const RECENT_ACTIVITIES: ActivityItem[] = [
  {
    id: 'act-1',
    type: 'recall',
    title: 'Completed a recall session',
    detail: 'Scored 9/10 on Raft leader election invariants',
    timestamp: '2h ago',
    accent: 'mint',
  },
  {
    id: 'act-2',
    type: 'gap',
    title: 'Identified knowledge gaps',
    detail: '2 gaps flagged during Feynman explanation of LTP',
    timestamp: 'Yesterday',
    accent: 'coral',
  },
  {
    id: 'act-3',
    type: 'palace',
    title: 'Reviewed a Memory Palace landmark',
    detail: 'Revisited West Wing · Central Bank Policy Room',
    timestamp: '2 days ago',
    accent: 'blue',
  },
  {
    id: 'act-4',
    type: 'review',
    title: 'Strengthened weak concept link',
    detail: 'Clarified singular value geometric interpretation',
    timestamp: '4 days ago',
    accent: 'amber',
  },
];

export const PALACE_LANDMARKS: PalaceLandmark[] = [
  {
    id: 'atrium',
    name: 'Atrium · Core Models',
    wing: '42 spatial anchors',
    concepts: 42,
    status: 'Needs review',
    accent: 'amber',
  },
  {
    id: 'west-wing',
    name: 'West Wing · Active Gaps',
    wing: '9 spatial anchors',
    concepts: 9,
    status: 'Active gaps',
    accent: 'coral',
  },
  {
    id: 'observatory',
    name: 'Observatory · Mastered',
    wing: '77 spatial anchors',
    concepts: 77,
    status: 'Mastered',
    accent: 'mint',
  },
];
