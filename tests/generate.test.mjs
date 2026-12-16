// Unit tests for scripts/generate.mjs on a small REFERENCE.md built to hit
// every rule: sections in order, a `##` inside a code fence, anchors that cross
// files, README pointers, and the errors that stop a run.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { GROUPS, MANIFEST_DOC, build, headings, slug, splitSections } from '../scripts/generate.mjs';

const MANIFEST = JSON.stringify({
  schemaVersion: '1.0.0',
  modules: [
    {
      path: 'dist/apex-thesis.js',
      declarations: [
        {
          kind: 'class',
          name: 'ApexThesis',
          tagName: 'apex-thesis',
          customElement: true,
          description: 'The workflow.',
          members: [
            { kind: 'method', name: 'setLicense', static: true, parameters: [{ name: 'key', type: { text: 'string' }, description: 'A key.' }], description: 'Sets the key.' },
            { kind: 'field', name: 'mode', type: { text: "'answers' | 'analyst'" }, description: 'Which mode.\nWrapped line.' },
            { kind: 'field', name: 'secret', privacy: 'private' },
            { kind: 'method', name: 'run', return: { type: { text: 'Promise<Analysis | null>' } }, description: 'Runs.' },
          ],
          attributes: [{ name: 'mode', fieldName: 'mode', default: "'answers'" }],
          events: [{ name: 'thesis-run-start', type: { text: 'CustomEvent' }, description: 'Starts.' }],
          cssProperties: [{ name: '--at-fore', description: 'Text colour.' }],
          cssParts: [{ name: 'root', description: 'The whole component.' }],
        },
      ],
      exports: [{ kind: 'js', name: 'ApexThesis' }],
    },
  ],
});

/** A REFERENCE.md with every section GROUPS names, in order. */
function reference({ extra = '', drop = null, swap = false } = {}) {
  let titles = GROUPS.flatMap((g) => g.sections).filter((t) => t !== drop);
  if (swap) titles = [titles[1], titles[0], ...titles.slice(2)];
  const body = titles.map((t) => {
    if (t === 'Use') return '## Use\n\nSee the [board](#findings-board) and the [worker](#where-the-engine-runs).\n\n```md\n## Not a section\n[not a link](#nowhere)\n```\n';
    if (t === 'Troubleshooting') return '## Troubleshooting\n\n### Key expiry\n\nRead [Licence](#licence) and [expiry](#key-expiry).\n';
    return `## ${t}\n\nText of ${t}.\n`;
  });
  return `# apex-thesis: reference\n\nIntro, see [Charts](#charts).\n\n${body.join('\n')}${extra}`;
}

const README = '# apex-thesis\n\nStart.\n\n## Install\n\nREFERENCE.md, "Where the engine runs", and REFERENCE.md, "Key expiry".\n';
const args = (over = {}) => ({ version: '9.9.9', readme: README, reference: reference(), manifestText: MANIFEST, skillVersion: '1.2.3', ...over });

test('slug follows GitHub', () => {
  assert.equal(slug('Next.js and server rendering'), 'nextjs-and-server-rendering');
  assert.equal(slug('Entry points and exports'), 'entry-points-and-exports');
  assert.equal(slug('The `<apex-thesis>` tag'), 'the-apex-thesis-tag');
  assert.equal(slug('Set `a < b` and `c > d`'), 'set-a--b-and-c--d');
  assert.equal(slug('See [docs](https://x.y)'), 'see-docs');
  assert.equal(slug('*Bold* and _em_ but snake_case_name'), 'bold-and-em-but-snake_case_name');
  assert.equal(slug('Tom &amp; Jerry'), 'tom--jerry');
  assert.deepEqual(headings('## A\n## A\n```\n## B\n```').map((h) => h.slug), ['a', 'a-1']);
  assert.deepEqual(headings('## A\n## A\n## A-1').map((h) => h.slug), ['a', 'a-1', 'a-1-1']);
});

test('fences close only on a bare run at least as long as the opener', () => {
  const text = '````md\n```js\n## Inside\n```\n## Still inside\n````\n## Outside\n```x``` is inline\n## After inline';
  assert.deepEqual(headings(text).map((h) => h.text), ['Outside', 'After inline']);
});

test('splitSections keeps every character and ignores headings inside code', () => {
  const text = reference();
  const { preamble, sections } = splitSections(text);
  assert.equal([preamble, ...sections.map((s) => s.text)].join('\n'), text);
  assert.ok(!sections.some((s) => s.title === 'Not a section'));
  assert.equal(sections.length, GROUPS.flatMap((g) => g.sections).length);
});

test('build places each section once and keeps its text', () => {
  const files = build(args());
  for (const g of GROUPS) {
    const f = files[`references/${g.file}`];
    for (const s of g.sections) {
      assert.equal(f.split(`\n## ${s}\n`).length, 2, `${g.file} holds "${s}" once`);
      if (s !== 'Use' && s !== 'Troubleshooting') assert.ok(f.includes(`Text of ${s}.`));
    }
  }
  assert.ok(files['references/usage.md'].includes('Intro, see [Charts](#charts).'), 'preamble goes in the first file');
});

test('anchors that cross files point at the file; others and code stay', () => {
  const files = build(args());
  const usage = files['references/usage.md'];
  assert.ok(usage.includes('[board](#findings-board)'));
  assert.ok(usage.includes('[worker](engine-and-data.md#where-the-engine-runs)'));
  assert.ok(usage.includes('[not a link](#nowhere)'), 'links in code blocks are left alone');
  const trouble = files['references/troubleshooting-and-limits.md'];
  assert.ok(trouble.includes('[Licence](licence.md#licence)'));
  assert.ok(trouble.includes('[expiry](#key-expiry)'));
});

test('README pointers name the file, subsections included', () => {
  const skill = build(args())['SKILL.md'];
  assert.ok(skill.includes('REFERENCE.md, "Where the engine runs" (`references/engine-and-data.md`)'));
  assert.ok(skill.includes('REFERENCE.md, "Key expiry" (`references/troubleshooting-and-limits.md`)'));
  assert.match(skill, /\n {2}version: "1\.2\.3"\n {2}library_version: "9\.9\.9"\n/);
  assert.match(skill, /\n {2}npm: apex-thesis\n/);
});

test('index.js lists exactly the generated reference files', () => {
  const files = build(args());
  const listed = [...files['index.js'].matchAll(/^\s+'([^']+\.md)',$/gm)].map((m) => m[1]);
  const generated = Object.keys(files).filter((p) => p.startsWith('references/')).map((p) => p.slice('references/'.length));
  assert.deepEqual([...listed].sort(), [...generated].sort());
  assert.ok(listed.includes(MANIFEST_DOC));
  assert.ok(files['index.js'].includes('export const libraryVersion = "9.9.9";'));
});

test('the manifest page lists public members only, unwrapped and escaped', () => {
  const page = build(args())[`references/${MANIFEST_DOC}`];
  assert.ok(page.includes('`ApexThesis.setLicense(key: string): void`'));
  assert.ok(page.includes("| `mode` | `'answers' \\| 'analyst'` | `mode` | 'answers' |"));
  assert.ok(page.includes('Which mode. Wrapped line.'));
  assert.ok(!page.includes('secret'));
  assert.ok(page.includes('`run(): Promise<Analysis | null>`'));
  assert.ok(page.includes('| `thesis-run-start` |'));
  assert.ok(page.includes('| `--at-fore` | Text colour. |'));
});

test('a new section stops the run and names it', () => {
  assert.throws(() => build(args({ reference: reference({ extra: '\n## Plugins\n\nNew.\n' }) })), /not in GROUPS: "Plugins"/);
});

test('a removed section stops the run and names it', () => {
  assert.throws(() => build(args({ reference: reference({ drop: 'Browsers' }) })), /no longer has: "Browsers"/);
});

test('sections out of order stop the run', () => {
  assert.throws(() => build(args({ reference: reference({ swap: true }) })), /section order/);
});

test('a link to a heading that does not exist stops the run', () => {
  const bad = reference().replace('Text of Charts.', 'See [gone](#gone).');
  assert.throws(() => build(args({ reference: bad })), /#gone/);
});

test('a link in the introduction to a missing heading stops the run', () => {
  const bad = reference().replace('Intro, see [Charts](#charts).', 'Intro, see [gone](#gone).');
  assert.throws(() => build(args({ reference: bad })), /#gone/);
});

test('the document title is no link target, since no file keeps it', () => {
  const bad = reference().replace('Text of Charts.', 'See [top](#apex-thesis-reference).');
  assert.throws(() => build(args({ reference: bad })), /#apex-thesis-reference/);
});

test('headings in the introduction and nested fences in a section build', () => {
  const ref = reference()
    .replace('Intro, see [Charts](#charts).', 'Intro.\n\n### Contents\n\nSee [Charts](#charts) and [Contents](#contents).')
    .replace('Text of Charts.', '````md\n```js\n## Not a section\n[x](#licence)\n```\n````');
  const files = build(args({ reference: ref }));
  const usage = files['references/usage.md'];
  assert.ok(usage.includes('### Contents') && usage.includes('[Contents](#contents)'));
  assert.ok(usage.includes('[x](#licence)'), 'links inside a nested code example are left alone');
  assert.ok(files['references/troubleshooting-and-limits.md'].includes('[Licence](licence.md#licence)'));
});

test('read-only fields are marked; members the page cannot show stop the run', () => {
  const m = JSON.parse(MANIFEST);
  m.modules[0].declarations[0].members.push({ kind: 'field', name: 'analysis', readonly: true, type: { text: 'Analysis | null' } });
  const page = build(args({ manifestText: JSON.stringify(m) }))[`references/${MANIFEST_DOC}`];
  assert.ok(page.includes('| `analysis` (read only) |'));
  assert.ok(page.includes('#### `analysis` (read only)'));
  assert.ok(!page.includes('`mode` (read only)'));

  const orphan = JSON.parse(MANIFEST);
  orphan.modules[0].declarations[0].attributes.push({ name: 'legacy' });
  assert.throws(() => build(args({ manifestText: JSON.stringify(orphan) })), /attribute legacy/);
});

test('a README pointer to a missing section stops the run', () => {
  assert.throws(() => build(args({ readme: '# x\n\nREFERENCE.md, "Plugins".\n' })), /"Plugins"/);
});
