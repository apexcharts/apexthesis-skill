// What the published package must hold, checked on the committed files. The
// MCP server reads them through index.js, so these mirror its invariants.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

import skill, { referenceFiles, referencePath, skillFile, manifestFile, libraryVersion } from '../index.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const skillMd = readFileSync(skillFile, 'utf8');
const field = (name) => new RegExp(`^\\s+${name}:\\s*"?([^"\\n]+)"?`, 'm').exec(skillMd)?.[1];

test('every listed reference exists and has content', () => {
  for (const f of referenceFiles) assert.ok(readFileSync(referencePath(f), 'utf8').length > 200, f);
});

test('every file in references/ is listed', () => {
  assert.deepEqual(readdirSync(skill.referencesDir).sort(), [...referenceFiles].sort());
});

test('unknown files are refused', () => {
  assert.throws(() => referencePath('../package.json'), /Unknown reference file/);
});

test('SKILL.md frontmatter agrees with package.json and index.js', () => {
  assert.ok(skillMd.startsWith('---\nname: apexthesis\n'));
  assert.equal(field('version'), pkg.version, 'run npm run generate after bumping package.json');
  assert.equal(field('library_version'), libraryVersion);
  assert.equal(field('npm'), 'apex-thesis');
});

test('the shipped manifest is the one the docs came from', () => {
  assert.ok(existsSync(manifestFile));
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  assert.ok(manifest.modules.some((m) => (m.declarations ?? []).some((d) => d.tagName === 'apex-thesis')));
});

test('every file the package ships is in package.json files', () => {
  for (const f of ['index.js', 'SKILL.md', 'references', 'manifest', 'install', '.cursorrules']) {
    assert.ok(pkg.files.includes(f), f);
    assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f);
  }
});
