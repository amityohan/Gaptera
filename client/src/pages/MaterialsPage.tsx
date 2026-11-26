import { BookOpen } from 'lucide-react';
import { PlaceholderPageView } from '../components/ui/PlaceholderPageView';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function MaterialsPage() {
  useDocumentTitle('My Materials');

  return (
    <PlaceholderPageView
      title="My Materials"
      description="Organize study documents, lecture notes, and source materials."
      icon={BookOpen}
      accent="blue"
      highlights={[
        'PDF & Markdown ingestion',
        'Automatic concept extraction',
        'Subject tagging & search',
      ]}
    />
  );
}
