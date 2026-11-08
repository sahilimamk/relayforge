import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
let template = await readFile('.env.example', 'utf8');
for (const name of ['MASTER_KEY', 'DEMO_API_KEY', 'SECOND_API_KEY', 'DEMO_SIGNING_SECRET']) {
  template = template.replace(
    `${name}=GENERATE_WITH_SETUP`,
    `${name}=${name === 'MASTER_KEY' ? '' : name === 'DEMO_SIGNING_SECRET' ? 'whsec_' : 'rf_'}${randomBytes(32).toString('hex')}`,
  );
}
try {
  await writeFile('.env', template, { flag: 'wx', mode: 0o600 });
  console.log(
    'Created .env with random keys. Next: start Postgres, npm run migrate, npm run seed.',
  );
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('.env already exists; preserved it.');
}
