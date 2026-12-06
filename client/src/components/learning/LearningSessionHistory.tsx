import {
  AlertCircle,
  ArrowRight,
  Clock,
  History,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../../services/api';
import { listMaterialLearningSessions } from '../../services/learning.service';
import type {
  LearningSessionStatus,
  PublicLearningSession,
} from '../../types/learning';
import type { PublicMaterial } from '../../types/material';
import { formatMaterialDate } from '../../utils/materialFormatters';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface LearningSessionHistoryProps {
  material: PublicMaterial;
}

function getStatusBadgeProps(status: LearningSessionStatus): {
  label: string;
  tone: 'mint' | 'amber' | 'coral' | 'blue';
} {
  switch (status) {
    case 'completed':
      return { label: 'Completed', tone: 'mint' };
    case 'evaluating':
      return { label: 'Evaluating', tone: 'blue' };
    case 'failed':
      return { label: 'Failed', tone: 'coral' };
    case 'in_progress':
      return { label: 'In progress', tone: 'amber' };
  }
}

function getSessionDisplayTitle(session: PublicLearningSession): string {
  if (session.scopeType === 'concept' && session.conceptTargets.length > 0) {
    return session.conceptTargets[0].title;
  }
  return session.topicTitle;
}

export function LearningSessionHistory({
  material,
}: LearningSessionHistoryProps) {
  const [sessions, setSessions] = useState<PublicLearningSession[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const shouldLoad =
    material.status === 'ready' &&
    (material.structuringStatus === 'ready' ||
      (material.activeStructuringVersion ?? 0) > 0);

  const loadSessions = useCallback(async () => {
    if (!shouldLoad) {
      setSessions([]);
      setLoadError(null);
      return;
    }

    const reqSeq = ++requestSeqRef.current;
    setIsLoading(true);
    setLoadError(null);

    try {
      const response = await listMaterialLearningSessions(material.id);
      if (!isMountedRef.current || reqSeq !== requestSeqRef.current) {
        return;
      }
      setSessions(response.sessions);
    } catch (error) {
      if (!isMountedRef.current || reqSeq !== requestSeqRef.current) {
        return;
      }
      setLoadError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to load learning session history.',
      );
    } finally {
      if (isMountedRef.current && reqSeq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [material.id, shouldLoad]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  if (!shouldLoad) {
    return null;
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle bg-surface-elevated px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border border-border-strong bg-surface text-text-secondary">
            <History className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-text-primary">
              Learning Session History
            </h2>
            <p className="text-xs text-text-secondary">
              Resume unfinished explanations or revisit past knowledge-gap
              evaluations.
            </p>
          </div>
        </div>
        {sessions.length > 0 ? (
          <Badge tone="neutral">
            {sessions.length} {sessions.length === 1 ? 'session' : 'sessions'}
          </Badge>
        ) : null}
      </div>

      <div className="p-5 sm:p-6">
        {isLoading ? (
          <div aria-busy="true" className="space-y-3">
            <p className="text-sm text-text-secondary">
              Loading learning sessions…
            </p>
            <div className="h-14 w-full animate-pulse rounded-[var(--radius-md)] bg-surface-subtle" />
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-coral-border bg-surface-coral p-4"
          >
            <div className="flex items-center gap-2 text-sm text-coral-ink">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{loadError}</span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadSessions()}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </Button>
          </div>
        ) : sessions.length === 0 ? (
          <div className="rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated p-5 text-center">
            <p className="text-sm font-medium text-text-primary">
              No learning sessions yet
            </p>
            <p className="mt-1 text-xs text-text-secondary">
              Select a topic or concept above and click Start Learning to record
              your first explanation.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border-subtle">
            {sessions.map((session) => {
              const statusMeta = getStatusBadgeProps(session.status);
              const displayTitle = getSessionDisplayTitle(session);
              const actionLabel =
                session.status === 'in_progress'
                  ? 'Resume'
                  : session.status === 'completed'
                    ? 'View Evaluation'
                    : 'Open Session';

              return (
                <li
                  key={session.id}
                  className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-text-primary">
                        {displayTitle}
                      </span>
                      <Badge
                        tone={
                          session.scopeType === 'concept' ? 'blue' : 'violet'
                        }
                      >
                        {session.scopeType === 'concept' ? 'Concept' : 'Topic'}
                      </Badge>
                      <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                      <Badge tone="neutral">v{session.generationVersion}</Badge>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
                      {session.scopeType === 'concept' ? (
                        <span>Topic: {session.topicTitle}</span>
                      ) : null}
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {formatMaterialDate(
                            session.evaluatedAt ?? session.createdAt,
                          )}
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    {session.status === 'completed' && session.evaluation ? (
                      <div className="text-right">
                        <span className="block font-display text-base font-extrabold tabular-nums text-text-primary">
                          {session.evaluation.overallScore}%
                        </span>
                        <span className="block text-[11px] text-text-muted">
                          Score
                        </span>
                      </div>
                    ) : null}

                    <Link
                      to={`/learn/session/${encodeURIComponent(session.id)}`}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-text-primary transition-colors hover:border-violet-border hover:bg-surface-violet hover:text-violet-ink"
                    >
                      <span>{actionLabel}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}
