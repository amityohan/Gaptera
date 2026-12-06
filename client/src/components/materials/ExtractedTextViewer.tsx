import {
  AlertCircle,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileWarning,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../services/api';
import { getMaterialPages } from '../../services/material.service';
import type { MaterialPagesResponse, PublicMaterial } from '../../types/material';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface ExtractedTextViewerProps {
  material: PublicMaterial;
  initialPage?: number;
}

export function ExtractedTextViewer({
  material,
  initialPage,
}: ExtractedTextViewerProps) {
  const safeInitialPage =
    initialPage && Number.isInteger(initialPage) && initialPage >= 1
      ? initialPage
      : 1;
  const [currentPage, setCurrentPage] = useState(safeInitialPage);
  const [pageResponse, setPageResponse] =
    useState<MaterialPagesResponse | null>(null);
  const [isLoadingPage, setIsLoadingPage] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const isMountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setCurrentPage(safeInitialPage);
    setPageResponse(null);
    setPageError(null);
  }, [material.id, safeInitialPage]);

  useEffect(() => {
    if (material.status !== 'ready' || material.hasExtractableText === false) {
      return;
    }

    const requestSeq = ++requestSeqRef.current;
    // Clear stale page text immediately so old content never masquerades as the new page.
    setPageResponse(null);
    setPageError(null);
    setIsLoadingPage(true);

    void getMaterialPages(material.id, currentPage, 1)
      .then((response) => {
        if (!isMountedRef.current || requestSeq !== requestSeqRef.current) {
          return;
        }
        setPageResponse(response);
      })
      .catch((error: unknown) => {
        if (!isMountedRef.current || requestSeq !== requestSeqRef.current) {
          return;
        }
        const message =
          error instanceof ApiError || error instanceof Error
            ? error.message
            : 'Unable to load extracted page content right now.';
        setPageError(message);
      })
      .finally(() => {
        if (isMountedRef.current && requestSeq === requestSeqRef.current) {
          setIsLoadingPage(false);
        }
      });
  }, [material.id, material.status, material.hasExtractableText, currentPage, retryToken]);

  if (material.status !== 'ready') {
    return null;
  }

  if (material.hasExtractableText === false) {
    const pageTotal = material.pageCount ?? 0;
    return (
      <Card className="border-amber-border bg-surface-amber p-6 sm:p-8">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-border bg-surface text-amber-ink">
            <FileWarning className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="max-w-[65ch]">
            <h2 className="font-display text-lg font-bold text-text-primary">
              No selectable text found in this PDF
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-text-secondary">
              Extraction completed across {pageTotal}{' '}
              {pageTotal === 1 ? 'page' : 'pages'}, but no embedded text layer
              was detected. This PDF appears to be scanned or image-based.
            </p>
            <p className="mt-2 text-xs text-text-muted">
              Optical character recognition (OCR) is not supported yet. You can
              still download the original PDF above.
            </p>
          </div>
        </div>
      </Card>
    );
  }

  const activePage = pageResponse?.pages[0] ?? null;
  const pagination = pageResponse?.pagination ?? null;
  const totalPages = Math.max(
    1,
    pagination?.totalPages ?? material.pageCount ?? 1,
  );
  const displayPage = pagination?.page ?? currentPage;
  const disablePrevious = pagination
    ? !pagination.hasPreviousPage
    : currentPage <= 1;
  const disableNext = pagination
    ? !pagination.hasNextPage
    : currentPage >= totalPages;

  return (
    <Card className="overflow-hidden">
      {/* Reader Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle bg-surface-elevated px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint text-mint-ink">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-text-primary">
              Extracted Study Reader
            </h2>
            <p className="text-xs text-text-secondary">
              Page {displayPage} of {totalPages}
              {activePage
                ? ` · ${activePage.characterCount.toLocaleString()} characters`
                : ''}
            </p>
          </div>
        </div>

        <nav
          aria-label="Page navigation"
          className="flex items-center gap-2"
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={disablePrevious}
            onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span>Previous</span>
          </Button>

          <Badge tone="neutral" className="px-3 py-1">
            Page {displayPage} / {totalPages}
          </Badge>

          <Button
            variant="secondary"
            size="sm"
            disabled={disableNext}
            onClick={() =>
              setCurrentPage((prev) => Math.min(totalPages, prev + 1))
            }
          >
            <span>Next</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </nav>
      </div>

      {/* Page Body */}
      <div className="p-5 sm:p-8">
        {isLoadingPage ? (
          <div aria-busy="true" className="space-y-3 py-4">
            <p className="text-sm font-medium text-text-secondary">
              Loading page {currentPage}…
            </p>
            <div className="h-4 w-11/12 animate-pulse rounded bg-surface-subtle" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-surface-subtle" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-surface-subtle" />
          </div>
        ) : pageError ? (
          <div
            role="alert"
            className="flex flex-col items-start justify-between gap-4 rounded-[var(--radius-md)] border border-coral-border bg-surface-coral p-5 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-coral-ink"
                aria-hidden="true"
              />
              <div>
                <h3 className="font-display text-sm font-bold text-text-primary">
                  Could not load page {currentPage}
                </h3>
                <p className="mt-1 text-sm text-coral-ink">{pageError}</p>
              </div>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setRetryToken((prev) => prev + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry Page</span>
            </Button>
          </div>
        ) : !activePage || activePage.text.trim().length === 0 ? (
          <div className="rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated p-6 text-center">
            <p className="font-display text-sm font-bold text-text-primary">
              Page {displayPage} has no extractable text
            </p>
            <p className="mt-1 text-sm text-text-secondary">
              This page appears blank or contains only visual elements. Use
              Previous or Next to read other pages.
            </p>
          </div>
        ) : (
          <article aria-label={`Extracted text for page ${activePage.pageNumber}`}>
            <div className="max-h-[60vh] overflow-y-auto pr-2">
              <div className="mx-auto max-w-[70ch] whitespace-pre-wrap font-sans text-[15px] leading-7 text-text-primary break-words">
                {activePage.text}
              </div>
            </div>
          </article>
        )}
      </div>
    </Card>
  );
}
