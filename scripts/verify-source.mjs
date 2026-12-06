import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(
  await readFile(resolve(root, 'docs/reconstruction/original-manifest.json'), 'utf8'),
);
const documentationExceptions = new Set(['README.md', 'docs/VALIDATION.md']);
const result = { originalFiles: 0, unchanged: [], reviewedDocumentationChanges: [], failures: [] };
for (const entry of manifest.archive_entries) {
  result.originalFiles++;
  try {
    const bytes = await readFile(resolve(root, entry.path));
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (digest === entry.sha256) result.unchanged.push(entry.path);
    else if (documentationExceptions.has(entry.path))
      result.reviewedDocumentationChanges.push(entry.path);
    else result.failures.push({ path: entry.path, reason: 'Original implementation differs' });
  } catch (error) {
    result.failures.push({ path: entry.path, reason: error.code ?? error.message });
  }
}
console.log(JSON.stringify(result, null, 2));
if (result.failures.length) process.exitCode = 1;
