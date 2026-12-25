// First run on a machine: creates apps/api/.env with a random secret, builds the contract, prepares the database.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const env = new URL('../apps/api/.env', import.meta.url);
if (existsSync(env)) {
  console.log('apps/api/.env already exists, left as it is.');
} else {
  const example = readFileSync(new URL('../apps/api/.env.example', import.meta.url), 'utf8');
  writeFileSync(env, example.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${randomBytes(48).toString('base64url')}`));
  console.log('Created apps/api/.env.');
}
for (const args of [['run', 'build', '-w', '@life/contract'], ['run', 'db:migrate']]) {
  const { status } = spawnSync('npm', args, { stdio: 'inherit', shell: process.platform === 'win32' });
  if (status !== 0) process.exit(status ?? 1);
}
console.log('\nReady. Start with: npm run dev');
