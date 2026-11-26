import { Compass } from 'lucide-react';
import { PlaceholderPageView } from '../components/ui/PlaceholderPageView';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function MemoryPalacePage() {
  useDocumentTitle('Memory Palace');

  return (
    <PlaceholderPageView
      title="Memory Palace"
      description="Navigate 3D spatial rooms and revisit concepts anchored to landmarks."
      icon={Compass}
      accent="mint"
      highlights={[
        'Interactive 3D spatial rooms',
        'Landmark-linked recall prompts',
        'Visual gap highlighting',
      ]}
    />
  );
}
