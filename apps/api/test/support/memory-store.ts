import type { Store } from '../../src/data/store';
import { memoryCatalogStore } from './memory-catalog';
import { memoryOrdersStore } from './memory-orders';
import { memoryAccountStore } from './memory-account';
import type { MemoryState } from './memory-state';

/** Complete in-memory Store used only by API tests. Mirrors the SQL function semantics. */
export function createMemoryStore(state: MemoryState): Store {
  return {
    ...memoryCatalogStore(state),
    ...memoryOrdersStore(state),
    ...memoryAccountStore(state),
  };
}
