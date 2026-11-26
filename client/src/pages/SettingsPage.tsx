import { Settings } from 'lucide-react';
import { PlaceholderPageView } from '../components/ui/PlaceholderPageView';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function SettingsPage() {
  useDocumentTitle('Settings');

  return (
    <PlaceholderPageView
      title="Settings"
      description="Configure study cadence, workspace preferences, and notifications."
      icon={Settings}
      accent="coral"
      highlights={[
        'Spaced repetition intervals',
        'Daily recall goal targets',
        'Workspace & display options',
      ]}
    />
  );
}
