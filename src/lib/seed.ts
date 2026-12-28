import { syncEventLifecycles } from '../db/database';
import { ensureDatabaseIntegrity } from '../db/migrations';

export async function ensureInitialData(): Promise<void> {
  // Run non-destructive forward migrations & backfill defaults before syncing lifecycles.
  await ensureDatabaseIntegrity();
  await syncEventLifecycles();
}
