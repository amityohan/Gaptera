import { ContinueLearningSection } from '../components/dashboard/ContinueLearningSection';
import { LearningOverview } from '../components/dashboard/LearningOverview';
import { MemoryPalacePreview } from '../components/dashboard/MemoryPalacePreview';
import { RecentActivitySection } from '../components/dashboard/RecentActivitySection';
import { WelcomeSection } from '../components/dashboard/WelcomeSection';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function DashboardPage() {
  useDocumentTitle('Dashboard');

  return (
    <div className="space-y-8">
      <WelcomeSection />
      <LearningOverview />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-7">
          <ContinueLearningSection />
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <MemoryPalacePreview />
          <RecentActivitySection />
        </div>
      </div>
    </div>
  );
}
