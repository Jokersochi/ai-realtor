import type { ListingPlatform } from '@ai-realtor/shared';
import type { PlatformAdapter } from './types.js';
import { AvitoAdapter } from './avito/index.js';

const registry = new Map<ListingPlatform, PlatformAdapter>();

export function registerAdapter(adapter: PlatformAdapter): void {
  registry.set(adapter.platform, adapter);
}

export function getAdapter(platform: ListingPlatform): PlatformAdapter {
  const adapter = registry.get(platform);
  if (!adapter) throw new Error(`Нет зарегистрированного адаптера для ${platform}`);
  return adapter;
}

// По умолчанию регистрируем Avito — остальные добавятся в Phase 1.
registerAdapter(new AvitoAdapter());
