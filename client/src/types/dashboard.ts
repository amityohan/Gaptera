export type AccentKey = 'violet' | 'coral' | 'amber' | 'mint' | 'blue';

export interface LearningStat {
  id: string;
  label: string;
  value: string;
  detail: string;
  accent: AccentKey;
  streakDays?: boolean[];
}

export interface LearningMaterial {
  id: string;
  title: string;
  subject: string;
  lastStudied: string;
  progress: number;
  conceptsCount: number;
  accent: AccentKey;
  masteryLabel: string;
  masteryAccent: 'mint' | 'amber' | 'coral';
}

export type ActivityType = 'recall' | 'gap' | 'palace' | 'review';

export interface ActivityItem {
  id: string;
  type: ActivityType;
  title: string;
  detail: string;
  timestamp: string;
  accent: AccentKey;
}

export interface PalaceLandmark {
  id: string;
  name: string;
  wing: string;
  concepts: number;
  status: 'Active gaps' | 'Needs review' | 'Mastered';
  accent: AccentKey;
}
