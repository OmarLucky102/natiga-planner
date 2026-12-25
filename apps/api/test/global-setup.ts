import { mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Windows keeps a database file locked until its process ends, so files are cleared around the run, not in it. */
export const TEST_DATA = fileURLToPath(new URL(`../data/test-${process.pid}/`, import.meta.url));

export default function setup() {
  process.env.LIFE_TEST_DATA = TEST_DATA;
  mkdirSync(TEST_DATA, { recursive: true });
  return () => {
    try {
      rmSync(TEST_DATA, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    } catch (error) {
      console.warn(`Could not remove ${TEST_DATA}: ${String(error)}`);
    }
  };
}
