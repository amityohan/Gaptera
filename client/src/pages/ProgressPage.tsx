import { TrendingUp } from 'lucide-react';
import { PlaceholderPageView } from '../components/ui/PlaceholderPageView';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function ProgressPage() {
  useDocumentTitle('Progress');

  return (
    <PlaceholderPageView
      title="Progress"
      description="Track recall accuracy, retention trends, and resolved knowledge gaps."
      icon={TrendingUp}
      accent="amber"
      highlights={[
        'Recall accuracy over time',
        'Feynman clarity breakdown',
        'Streak & mastery milestones',
      ]}
    />
  );
}
