import {
  ArrowUpRight,
  Calendar,
  Download,
  FileText,
  HardDrive,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router';
import type { AccentKey } from '../../types/dashboard';
import type { MaterialStatus, PublicMaterial } from '../../types/material';
import { ACCENT_STYLES } from '../../utils/accentStyles';
import {
  formatFileSize,
  formatMaterialDate,
  getProcessingErrorMessage,
} from '../../utils/materialFormatters';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { MaterialStatusBadge } from './MaterialStatusBadge';

const STATUS_ACCENT: Record<MaterialStatus, AccentKey> = {
  uploaded: 'blue',
  processing: 'amber',
  ready: 'mint',
  failed: 'coral',
};

interface MaterialCardProps {
  material: PublicMaterial;
  isDownloading: boolean;
  onDownload: (material: PublicMaterial) => void;
  onRequestDelete: (material: PublicMaterial) => void;
}

export function MaterialCard({
  material,
  isDownloading,
  onDownload,
  onRequestDelete,
}: MaterialCardProps) {
  const accent = ACCENT_STYLES[STATUS_ACCENT[material.status]];
  const detailPath = `/materials/${encodeURIComponent(material.id)}`;

  return (
    <Card
      interactive
      className="flex h-full flex-col justify-between overflow-hidden p-5"
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border ${accent.border} ${accent.softBg} ${accent.inkText}`}
            >
              <FileText className="h-5 w-5" aria-hidden="true" />
            </div>
            <Badge tone="neutral">PDF</Badge>
          </div>

          <MaterialStatusBadge status={material.status} />
        </div>

        <h2
          title={material.originalFileName}
          className="font-display mt-4 line-clamp-2 text-base font-bold tracking-tight text-text-primary break-words"
        >
          <Link
            to={detailPath}
            className="transition-colors hover:text-violet-ink hover:underline focus-visible:underline"
          >
            {material.originalFileName}
          </Link>
        </h2>

        <dl className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-text-secondary">
          <div className="inline-flex items-center gap-1.5">
            <HardDrive className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />
            <dt className="sr-only">File size</dt>
            <dd>{formatFileSize(material.sizeBytes)}</dd>
          </div>
          <div className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />
            <dt className="sr-only">Uploaded date</dt>
            <dd>{formatMaterialDate(material.createdAt)}</dd>
          </div>
        </dl>

        {material.status === 'ready' && material.pageCount !== null ? (
          <p className="mt-3 rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint px-3 py-2 text-xs font-medium text-mint-ink">
            {material.hasExtractableText === false
              ? `${material.pageCount} ${material.pageCount === 1 ? 'page' : 'pages'} · No selectable text detected`
              : `${material.pageCount} ${material.pageCount === 1 ? 'page' : 'pages'} ready for study`}
          </p>
        ) : null}

        {material.status === 'failed' ? (
          <p className="mt-3 rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-3 py-2 text-xs leading-relaxed text-coral-ink">
            {getProcessingErrorMessage(material.processingErrorCode)}
          </p>
        ) : null}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={detailPath}
            aria-label={`Open ${material.originalFileName}`}
            className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-violet-border bg-violet-soft px-3 py-1.5 text-xs font-medium text-violet-ink transition-all duration-150 hover:-translate-y-0.5 hover:bg-surface-violet"
          >
            <span>Open</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>

          <Button
            variant="secondary"
            size="sm"
            disabled={isDownloading}
            onClick={() => onDownload(material)}
            aria-label={`Download ${material.originalFileName}`}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isDownloading ? 'Downloading…' : 'Download'}</span>
          </Button>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => onRequestDelete(material)}
          aria-label={`Delete ${material.originalFileName}`}
          className="text-text-secondary hover:bg-surface-coral hover:text-coral-ink"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Delete</span>
        </Button>
      </div>
    </Card>
  );
}
