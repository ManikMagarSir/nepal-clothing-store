import type { AuthService, StorageService, Store } from './data/store';
import type { PaymentProviderRegistry } from './payments';
import type { RateLimiter } from './lib/http';

export interface RateLimiters {
  track: RateLimiter;
  checkout: RateLimiter;
  payments: RateLimiter;
  reviews: RateLimiter;
  auth: RateLimiter;
}

export interface AppDependencies {
  store: Store;
  auth: AuthService;
  storage: StorageService;
  providers: PaymentProviderRegistry;
  allowedOrigins: string[];
  jwtSecret: string;
  limiters?: Partial<RateLimiters>;
}

export interface ResolvedDependencies extends AppDependencies {
  limiters: RateLimiters;
}
