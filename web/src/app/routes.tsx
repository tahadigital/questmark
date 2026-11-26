import { BookStudioScreen } from '../features/books';
import { CaptureScreen } from '../features/capture';
import { ReviewSession, ReviewSetupScreen } from '../features/review';
import { ScannerScreen } from '../features/scanner';
import { SettingsScreen } from '../features/settings';
import { DenemeDetail, QuestionDetail, VaultScreen } from '../features/vault';
import { matchRoute, type RouteState } from './router';

export function isFullscreenRoute(path: string): boolean {
  return path === '/review/session';
}

export function RouteView({ route }: { route: RouteState }) {
  const { path, query } = route;

  if (path === '/' || path === '/review') {
    return <ReviewSetupScreen />;
  }
  if (path === '/review/session') {
    return <ReviewSession encodedOptions={query.get('o') ?? undefined} />;
  }
  if (path === '/capture') {
    const scanDocId = query.get('scanDoc') ?? undefined;
    const pageRaw = query.get('page');
    const page = pageRaw != null ? Number(pageRaw) : undefined;
    return <CaptureScreen scanDocId={scanDocId} page={Number.isFinite(page) ? page : undefined} />;
  }
  if (path === '/scan') {
    return <ScannerScreen initialMode={query.get('mode') === 'pdf' ? 'pdf' : 'scan'} />;
  }
  const scanParams = matchRoute('/scan/:docId', path);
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
