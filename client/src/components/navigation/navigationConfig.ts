import {
  BookOpen,
  CalendarClock,
  Compass,
  Layers,
  LayoutDashboard,
  Settings,
  TrendingUp,
} from 'lucide-react';
import type { NavItem, RouteMeta } from '../../types/navigation';

export const NAV_ITEMS: NavItem[] = [
  {
    label: 'Dashboard',
    path: '/',
    icon: LayoutDashboard,
    description: 'Overview of your active recall and study progress',
    accent: 'violet',
  },
  {
    label: 'Subjects',
    path: '/subjects',
    icon: Layers,
    description: 'Academic subjects and connected 3D architectural palaces',
    accent: 'violet',
  },
  {
    label: 'My Materials',
    path: '/materials',
    icon: BookOpen,
    description: 'Study notes, textbooks, and uploaded sources',
    accent: 'blue',
  },
  {
    label: 'Revision',
    path: '/revision',
    icon: CalendarClock,
    description: 'Spaced repetition queue across all your study materials',
    accent: 'violet',
  },
  {
    label: 'Memory Palace',
    path: '/memory-palace',
    icon: Compass,
    description: 'Spatial memory rooms and concept landmarks',
    accent: 'mint',
  },
  {
    label: 'Progress',
    path: '/progress',
    icon: TrendingUp,
    description: 'Retention curves, recall scores, and closed gaps',
    accent: 'amber',
  },
  {
    label: 'Settings',
    path: '/settings',
    icon: Settings,
    description: 'Workspace preferences and study configuration',
    accent: 'coral',
  },
];

export function getRouteMeta(pathname: string): RouteMeta {
  if (pathname.startsWith('/learn/session/')) {
    return {
      title: 'Learning Session',
      subtitle: 'Explain concepts in your own words and uncover knowledge gaps',
      breadcrumb: 'Learn / Session',
      accent: 'violet',
    };
  }

  const match = NAV_ITEMS.find((item) =>
    item.path === '/' ? pathname === '/' : pathname.startsWith(item.path),
  );

  if (!match) {
    return {
      title: 'Page Not Found',
      subtitle: 'The requested workspace route does not exist.',
      breadcrumb: '404',
      accent: 'coral',
    };
  }

  if (pathname.startsWith('/subjects/')) {
    return {
      title: 'Subject Details',
      subtitle: 'Manage materials, track progress, and explore the connected 3D palace',
      breadcrumb: 'Subjects / Details',
      accent: 'violet',
    };
  }

  if (pathname.startsWith('/materials/')) {
    return {
      title: 'Material Details',
      subtitle: 'Inspect study metadata, extract text, and read extracted pages',
      breadcrumb: 'My Materials / Details',
      accent: 'blue',
    };
  }

  if (pathname.startsWith('/memory-palace/')) {
    return {
      title: 'Memory Palace Room',
      subtitle: 'Explore concept landmarks and practice spatial active recall',
      breadcrumb: 'Memory Palace / Room',
      accent: 'mint',
    };
  }

  return {
    title: match.label,
    subtitle: match.description,
    breadcrumb: match.label,
    accent: match.accent,
  };
}
