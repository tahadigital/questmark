// Minimal Phase 0 compiling stub — owned and replaced by `platform` worker in Phase 1.
import type { PlatformAdapter } from './index';
import { createWebPlatform } from './web';

export function createNativePlatform(kind: 'android' | 'desktop'): PlatformAdapter {
  return createWebPlatform(kind);
}
