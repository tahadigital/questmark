import type { MiniExamType } from '../core/types';
import { BookStudioScreen } from '../features/books';
import { CaptureScreen } from '../features/capture';
import { ReviewSession, ReviewSetupScreen } from '../features/review';
import { MiniExamScreen } from '../features/review/MiniExamScreen';
import { ScannerScreen } from '../features/scanner';
import { SettingsScreen } from '../features/settings';
import { DenemeDetail, QuestionDetail, VaultScreen } from '../features/vault';
import { CurriculumMapView } from '../features/vault/CurriculumMapView';
import { GoldenRulesView } from '../features/vault/GoldenRulesView';
import { matchRoute, type RouteState } from './router';

export function isFullscreenRoute(path: string): boolean {
  return path === '/review/session';
}

function parseMiniExamType(raw: string | null): MiniExamType | undefined {
  if (raw === 'TYT' || raw === 'AYT' || raw === 'YDT' || raw === 'MIXED') {
    return raw;
  }
  return undefined;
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
    const mode = query.get('mode') === 'pdf' || (path === '/scanner' && query.get('mode') !== 'scan')
      ? 'pdf'
      : 'scan';
    return <ScannerScreen initialMode={mode} />;
  }
  const scanParams = matchRoute('/scan/:docId', path) ?? matchRoute('/scanner/:docId', path);
  if (scanParams) {
    return <ScannerScreen docId={scanParams.docId} />;
  }
  if (path === '/vault') {
    const view = query.get('view') === 'list' ? 'list' : 'grid';
    return <VaultScreen initialTab="questions" encodedFilter={query.get('f') ?? undefined} initialView={view} />;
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
    return <BookStudioScreen isNew encodedFilter={query.get('f') ?? undefined} preselectedIds={ids} />;
  }
  const bookParams = matchRoute('/books/:id', path);
  if (bookParams) {
    return <BookStudioScreen bookId={bookParams.id} />;
  }
  if (path === '/settings') {
    return <SettingsScreen />;
  }

  return <ReviewSetupScreen />;
}
