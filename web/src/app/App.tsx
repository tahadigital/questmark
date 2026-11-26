import { useEffect, useState } from 'react';
import { requestPersistentStorage } from '../core/db/db';
import { isOnboardingDone, useSettings } from '../core/settings';
import { loadCustomTopics } from '../core/taxonomy/topics';
import { OnboardingModal } from '../features/settings';
import { useRoute } from './router';
import { isFullscreenRoute, RouteView } from './routes';
import { Shell } from './Shell';
import { useThemeSync } from './theme';

export function App() {
  const route = useRoute();
  const settings = useSettings();
  const [showOnboarding, setShowOnboarding] = useState(false);

  useThemeSync(settings);

  useEffect(() => {
    void requestPersistentStorage();
    void loadCustomTopics();
    isOnboardingDone()
      .then((done) => {
        if (!done) setShowOnboarding(true);
      })
      .catch(() => {});

    const onOpenOnboarding = () => setShowOnboarding(true);
    window.addEventListener('qm-open-onboarding', onOpenOnboarding);
    return () => window.removeEventListener('qm-open-onboarding', onOpenOnboarding);
  }, []);

  const fullscreen = isFullscreenRoute(route.path);

  return (
    <>
      <Shell route={route} fullscreen={fullscreen}>
        <RouteView route={route} />
      </Shell>
      <OnboardingModal open={showOnboarding} onClose={() => setShowOnboarding(false)} />
    </>
  );
}

export default App;
