// Validates every project and scene under projects/ (spec §6), plus the
// checks across scenes in scripts/lib/checks.ts. Errors fail; warnings are
// only printed.
// Run: npm run validate                   (also runs before npm run build)
//      npm run validate -- --with-drafts   also checks drafts/ against everything
import { join } from 'node:path';
import { loadDrafts, loadProjects } from './lib/projects.ts';
import { checkAll, collectScenes } from './lib/checks.ts';

const root = join(import.meta.dirname, '..');
const withDrafts = process.argv.includes('--with-drafts');

const { projects, errors } = loadProjects(root);
const { drafts, errors: draftErrors } = withDrafts ? loadDrafts(root) : { drafts: [], errors: [] };
errors.push(...draftErrors);
const checked = checkAll(collectScenes(projects, drafts));
errors.push(...checked.errors);

if (checked.warnings.length > 0) {
  console.warn(`Warnings (${checked.warnings.length}, these don't fail validation):`);
  for (const w of checked.warnings) console.warn(`  - ${w}`);
}
if (errors.length > 0) {
  console.error(`Validation failed (${errors.length} problem${errors.length === 1 ? '' : 's'}):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
const total = projects.reduce((n, p) => n + p.scenes.length, 0);
console.log(`Validation passed: ${projects.length} projects, ${total} scenes${withDrafts ? `, ${drafts.length} drafts` : ''}`);
for (const p of projects) console.log(`  ${p.id}  ${p.meta.title_en} (${p.scenes.length} scenes)`);
