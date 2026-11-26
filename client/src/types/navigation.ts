import type { LucideIcon } from 'lucide-react';
import type { AccentKey } from './dashboard';

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  description: string;
  accent: AccentKey;
}

export interface RouteMeta {
  title: string;
  subtitle: string;
  breadcrumb: string;
  accent: AccentKey;
}
