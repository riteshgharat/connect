import { syncEventLifecycles } from '../db/database';

export async function ensureInitialData(): Promise<void> {
  // Start completely empty for first-time users (zero fake profile/events/connections).
  await syncEventLifecycles();
}
