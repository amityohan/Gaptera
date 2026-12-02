import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  type LucideIcon,
} from 'lucide-react';
import type { AccentKey } from '../../types/dashboard';
import type { MaterialStatus } from '../../types/material';
import { Badge } from '../ui/Badge';

interface StatusPresentation {
  label: string;
  tone: AccentKey;
  icon: LucideIcon;
  spin?: boolean;
}

const STATUS_CONFIG: Record<MaterialStatus, StatusPresentation> = {
  uploaded: {
    label: 'Uploaded',
    tone: 'blue',
    icon: Clock,
  },
  processing: {
    label: 'Processing',
    tone: 'amber',
    icon: Loader2,
    spin: true,
  },
  ready: {
    label: 'Ready',
    tone: 'mint',
    icon: CheckCircle2,
  },
  failed: {
    label: 'Failed',
    tone: 'coral',
    icon: AlertCircle,
  },
};

interface MaterialStatusBadgeProps {
  status: MaterialStatus;
}

export function MaterialStatusBadge({ status }: MaterialStatusBadgeProps) {
  const config = STATUS_CONFIG[status];
  const Icon = config.icon;

  return (
    <Badge tone={config.tone}>
      <Icon
        className={`h-3 w-3 shrink-0 ${config.spin ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span>{config.label}</span>
    </Badge>
  );
}
