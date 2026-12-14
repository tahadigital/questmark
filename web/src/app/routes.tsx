import { useEffect } from 'react';
import type { CommunityCategory } from '../core/communityConfig';
import type { GameMode, MiniExamType } from '../core/types';
import {
  AccountScreen,
  ActivityScreen,
  PersonalizeScreen,
  SettingsHome,
  SettingsSection,
  type SettingsSectionId,
} from '../features/account';
import { BookStudioScreen } from '../features/books';
import { CaptureScreen } from '../features/capture';
import { CommunityScreen } from '../features/community/CommunityScreen';
import { CurriculumTrackerScreen } from '../features/curriculum';
import { HubScreen } from '../features/hub';
import { PlannerScreen, type PlannerTab } from '../features/planner';
import { PlayArcadeScreen } from '../features/play/PlayArcadeScreen';
import { ReviewSession, ReviewSetupScreen } from '../features/review';
import { MiniExamScreen } from '../features/review/MiniExamScreen';
import { ScannerScreen } from '../features/scanner';
import { YksToolsScreen, type YksToolsTab } from '../features/tools/YksToolsScreen';
import { DenemeDetail, QuestionDetail, VaultScreen } from '../features/vault';
import { CurriculumMapView } from '../features/vault/CurriculumMapView';
import { GoldenRulesView } from '../features/vault/GoldenRulesView';
import { matchRoute, navigate, type RouteState } from './router';

export type SectionId =
  | 'review'
  | 'vault'
  | 'add'
  | 'tools'
  | 'account'
  | 'personalize'
  | 'settings';

export function isFocusRoute(path: string): boolean {
  if (
    path === '/review/session' ||
    path === '/review/exam' ||
    path === '/capture' ||
    path === '/scan' ||
    path === '/scanner' ||
    path === '/books/new'
  ) {
    return true;
  }
  return Boolean(matchRoute('/scan/:docId', path) ?? matchRoute('/scanner/:docId', path));
}

export const isFullscreenRoute = isFocusRoute;

export function getSectionForPath(path: string): SectionId {
  if (path === '/account/personalize') return 'personalize';
  if (
    path === '/account/settings' ||
    path.startsWith('/account/settings/') ||
    path === '/settings'
  ) {
    return 'settings';
  }
  if (path === '/account' || path.startsWith('/account/')) return 'account';
  if (
    path === '/capture' ||
    path === '/scan' ||
    path.startsWith('/scan/') ||
    path === '/scanner' ||
    path.startsWith('/scanner/')
  ) {
    return 'add';
  }
  if (
    path === '/hub' ||
    path === '/curriculum' ||
    path === '/planner' ||
    path === '/play' ||
    path === '/tools' ||
    path === '/community' ||
    path === '/books' ||
    path.startsWith('/books/')
  ) {
    return 'tools';
  }
  if (path === '/vault' || path.startsWith('/vault/')) return 'vault';
  return 'review';
}

function parseSettingsSection(raw: string): SettingsSectionId | null {
  if (
    raw === 'general' ||
    raw === 'study' ||
    raw === 'ai' ||
    raw === 'backup' ||
    raw === 'about'
  ) {
    return raw;
  }
  return null;
}

function parseMiniExamType(raw: string | null): MiniExamType | undefined {
  if (raw === 'TYT' || raw === 'AYT' || raw === 'YDT' || raw === 'MIXED') {
    return raw;
  }
  return undefined;
}

function parseGameMode(raw: string | null): GameMode | undefined {
  if (
    raw === 'instants' ||
    raw === 'trap_blitz' ||
    raw === 'memory_match' ||
    raw === 'flash_hunt'
  ) {
    return raw;
  }
  return undefined;
}

function parseToolsTab(raw: string | null): YksToolsTab | undefined {
  if (raw === 'timer' || raw === 'calculator' || raw === 'checklist') {
    return raw;
  }
  return undefined;
}

function parseCommunityCategory(raw: string | null): CommunityCategory | 'all' | undefined {
  if (raw === 'all' || raw === 'blog' || raw === 'soru' || raw === 'pdf' || raw === 'strateji') {
    return raw;
  }
  return undefined;
}

function parseCurriculumStage(
  raw: string | null,
): 'tyt' | '11' | '12' | 'ydt' | 'missing' | undefined {
  if (raw === 'tyt' || raw === '11' || raw === '12' || raw === 'ydt' || raw === 'missing') {
    return raw;
  }
  return undefined;
}

function parsePlannerTab(raw: string | null): PlannerTab | undefined {
  if (raw === 'schedule' || raw === 'stopwatch') {
    return raw;
  }
  return undefined;
}

function SettingsRedirect() {
  useEffect(() => {
    navigate('#/account/settings', { replace: true });
  }, []);
  return <SettingsHome />;
}

export function RouteView({ route }: { route: RouteState }) {
  const { path, query } = route;

  if (path === '/' || path === '/review') {
    return <ReviewSetupScreen />;
  }
  if (path === '/review/session') {
    return <ReviewSession encodedOptions={query.get('o') ?? undefined} />;
  }
  if (path === '/review/exam') {
    const exam = parseMiniExamType(query.get('exam'));
    const countRaw = query.get('count');
    const count = countRaw != null ? Number(countRaw) : undefined;
    const ids = query.get('ids')?.split(',').filter(Boolean);
    return (
      <MiniExamScreen
        initialExam={exam}
        initialCount={count && Number.isFinite(count) ? count : undefined}
        preselectedIds={ids && ids.length > 0 ? ids : undefined}
      />
    );
  }
  if (path === '/capture') {
    const scanDocId = query.get('scanDoc') ?? undefined;
    const pageRaw = query.get('page');
    const page = pageRaw != null ? Number(pageRaw) : undefined;
    return <CaptureScreen scanDocId={scanDocId} page={Number.isFinite(page) ? page : undefined} />;
  }
  if (path === '/scan' || path === '/scanner') {
    const mode =
      query.get('mode') === 'pdf' || (path === '/scanner' && query.get('mode') !== 'scan')
        ? 'pdf'
        : 'scan';
    return <ScannerScreen initialMode={mode} />;
  }
  const scanParams = matchRoute('/scan/:docId', path) ?? matchRoute('/scanner/:docId', path);
  if (scanParams) {
    return <ScannerScreen docId={scanParams.docId} />;
  }
  if (path === '/hub') {
    return <HubScreen />;
  }
  if (path === '/account') {
    return <AccountScreen />;
  }
  if (path === '/account/activity') {
    return <ActivityScreen />;
  }
  if (path === '/account/personalize') {
    return <PersonalizeScreen />;
  }
  if (path === '/account/settings') {
    return <SettingsHome />;
  }
  const settingsSecParams = matchRoute('/account/settings/:section', path);
  if (settingsSecParams) {
    const parsed = parseSettingsSection(settingsSecParams.section);
    return parsed ? <SettingsSection section={parsed} /> : <SettingsHome />;
  }
  if (path === '/settings') {
    return <SettingsRedirect />;
  }
  if (path === '/curriculum') {
    return (
      <CurriculumTrackerScreen
        initialStage={parseCurriculumStage(query.get('stage'))}
        initialSubjectId={query.get('subject') ?? undefined}
      />
    );
  }
  if (path === '/planner') {
    return (
      <PlannerScreen
        initialTab={parsePlannerTab(query.get('tab'))}
        initialSubjectId={query.get('subject') ?? undefined}
      />
    );
  }
  if (path === '/vault') {
    const view = query.get('view') === 'list' ? 'list' : 'grid';
    return (
      <VaultScreen
        initialTab="questions"
        encodedFilter={query.get('f') ?? undefined}
        initialView={view}
      />
    );
  }
  if (path === '/vault/analytics') {
    return <VaultScreen initialTab="analytics" />;
  }
  if (path === '/vault/denemeler') {
    return <VaultScreen initialTab="denemeler" />;
  }
  if (path === '/vault/rules') {
    return <GoldenRulesView />;
  }
  if (path === '/vault/map') {
    return <CurriculumMapView />;
  }
  const qParams = matchRoute('/vault/q/:id', path);
  if (qParams) {
    return <QuestionDetail questionId={qParams.id} />;
  }
  const dParams = matchRoute('/vault/deneme/:id', path);
  if (dParams) {
    return <DenemeDetail denemeId={dParams.id} />;
  }
  if (path === '/books') {
    return <BookStudioScreen />;
  }
  if (path === '/books/new') {
    const ids = query.get('ids')?.split(',').filter(Boolean);
    return (
      <BookStudioScreen isNew encodedFilter={query.get('f') ?? undefined} preselectedIds={ids} />
    );
  }
  const bookParams = matchRoute('/books/:id', path);
  if (bookParams) {
    return <BookStudioScreen bookId={bookParams.id} />;
  }
  if (path === '/play') {
    return <PlayArcadeScreen initialMode={parseGameMode(query.get('mode'))} />;
  }
  if (path === '/tools') {
    return <YksToolsScreen initialTab={parseToolsTab(query.get('tab'))} />;
  }
  if (path === '/community') {
    return <CommunityScreen initialCategory={parseCommunityCategory(query.get('category'))} />;
  }

  return <ReviewSetupScreen />;
}
