import { useEffect, useState } from 'react';
import { requestPersistentStorage } from '../core/db/db';
import { isOnboardingDone, useSettings } from '../core/settings';
import {
  getStreakState,
  stopWebStreakReminderTimer,
  syncStreakReminderSchedule,
} from '../core/streak';
import { loadCustomTopics } from '../core/taxonomy/topics';
import { OnboardingModal } from '../features/settings';
import { BadgeUpgradeModal } from '../features/streak';
import { AppTour } from '../features/tour';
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

  // Sync opt-in daily streak reminders whenever reminder preferences change
  const reminderEnabled = settings.streakReminders?.enabled ?? false;
  const reminderTime = settings.streakReminders?.reminderTime ?? '19:30';
  const reminderTone = settings.streakReminders?.motivationalTone ?? 'calm';
  const reminderLastNotified = settings.streakReminders?.lastNotifiedDate ?? null;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const streakState = await getStreakState();
        if (!cancelled) {
          await syncStreakReminderSchedule(settings, streakState);
        }
      } catch {
        // ignore notification sync failures on unsupported platforms
      }
    })();
    return () => {
      cancelled = true;
      stopWebStreakReminderTimer();
    };
  }, [reminderEnabled, reminderTime, reminderTone, reminderLastNotified]);

  const fullscreen = isFullscreenRoute(route.path);

  return (
    <>
      <Shell route={route} fullscreen={fullscreen}>
        <RouteView route={route} />
      </Shell>
      <OnboardingModal open={showOnboarding} onClose={() => setShowOnboarding(false)} />
      <BadgeUpgradeModal />
      <AppTour />
    </>
  );
}

export default App;
