#!/usr/bin/env node
/**
 * Builds this skill from the files the published `apex-thesis` tarball ships:
 * README.md, REFERENCE.md and custom-elements.json.
 *
 * Those files are the product's one docs source (ApexThesis plan D5 rule 6),
 * so nothing here rewrites their words. The generator only:
 *   - copies README.md into SKILL.md and .cursorrules,
 *   - splits REFERENCE.md by its `##` sections into the topic files GROUPS
 *     names, keeping every line, and repoints `#anchor` links that now cross
 *     files,
 *   - renders custom-elements.json as references/element-manifest.md and ships
 *     the manifest itself as manifest/custom-elements.json,
 *   - writes the version it read into SKILL.md's frontmatter.
 *
 * Usage:
 *   node scripts/generate.mjs              # latest apex-thesis on npm
 *   node scripts/generate.mjs 0.2.0        # a given version
 *   node scripts/generate.mjs --check      # rebuild the pinned version in memory;
 *                                          # exit 1 if any generated file differs
 *
 * When a release adds or renames a REFERENCE.md section, the run stops and
 * names it: add it to GROUPS below (the one manual step), then run again.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE = 'apex-thesis';

/**
 * Which REFERENCE.md sections go in which file, in REFERENCE.md's order. Every
 * `##` section must appear exactly once. File names are part of this package's
 * API (the MCP server indexes them), so rename one only in a major release.
 */
export const GROUPS = [
  {
    file: 'usage.md',
    title: 'Using the component: inputs, Analyst mode, charts and the findings board',
    sections: ['Use', 'Analyst mode', 'Charts', 'Findings board'],
    preamble: true,
  },
  {
    file: 'projects-and-exports.md',
    title: 'Saving and loading projects, Markdown export and print',
    sections: ['Saving and loading', 'Markdown and print'],
  },
  {
    file: 'engine-and-data.md',
    title: 'Where the engine runs, how many rows, security and data handling',
    sections: ['Where the engine runs', 'How many rows', 'Security and data handling'],
  },
  {
    file: 'api.md',
    title: 'Properties, methods, events, styling, language and entry points',
    sections: ['Properties', 'Methods', 'Events', 'Styling', 'Language', 'Entry points and exports'],
  },
  {
    file: 'frameworks.md',
    title: 'React, Vue, Angular and Next.js without a wrapper',
    sections: ['Without a wrapper', 'Next.js and server rendering'],
  },
  {
    file: 'troubleshooting-and-limits.md',
    title: 'Troubleshooting, browsers and known limits',
    sections: ['Troubleshooting', 'Browsers', 'Known limits'],
  },
  {
    file: 'licence.md',
    title: 'Licence',
    sections: ['Licence'],
  },
];

export const MANIFEST_DOC = 'element-manifest.md';

/** SKILL.md frontmatter that is not derived from the tarball. */
const SKILL_META = {
  name: 'apexthesis',
  description: [
    'AI skill for ApexThesis, the `<apex-thesis>` web component (npm `apex-thesis`):',
    'an analysis workflow that tests what tabular data supports before anything is',
    'charted, then shows the verdict, the change with its interval, the findings that',
    'survived the Skeptic and every check behind them. Use whenever the user asks to',
    'add, configure, style, localise or troubleshoot `<apex-thesis>`: the `roles`,',
    '`data` and `question` properties, Answers and Analyst modes, preset questions,',
    'the findings board, saving and loading projects, Markdown export and print, the',
    'engine Web Worker per bundler, row limits, Content Security Policy and data',
    'handling, events, `--at-*` tokens and parts, React, Vue, Angular and Next.js',
    'without a wrapper, console messages, and the licence (Premium, no free tier).',
    'Not for drawing charts or the apex-analyst chart toolbar: use apexcharts-skill.',
  ],
  category: 'data-analysis',
  tags: ['analysis', 'statistics', 'hypothesis-testing', 'web-component', 'apexthesis', 'apex-thesis'],
  docs: 'https://apexcharts.com/apexthesis/docs/install/',
  // The public tracker; the source repository is private.
  github: 'https://github.com/apexcharts/apexthesis',
  // This skill's own repository.
  repo: 'https://github.com/apexcharts/apexthesis-skill',
};

// ---------------------------------------------------------------------------
// Markdown helpers (exported for the tests)

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

/**
 * GitHub's heading slug, taken from the text the heading renders as: code spans
 * keep their contents, links and images become their text, HTML tags and
 * emphasis markers go, entities decode. Then lower case, punctuation dropped,
 * each whitespace character to a hyphen.
 */
export function slug(heading) {
  const spans = [];
  const rendered = heading
    .trim()
    .replace(/(`+)([\s\S]*?)\1/g, (_, __, inner) => `\u0000${spans.push(inner.trim()) - 1}\u0000`)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/(\*{1,3})(?=\S)([\s\S]*?\S)\1/g, '$2')
    // Underscores are emphasis only at word edges: snake_case keeps them.
    .replace(/(^|[^\p{L}\p{N}_])(_{1,3})(?=\S)([\s\S]*?\S)\2(?![\p{L}\p{N}_])/gu, '$1$3')
    .replace(/&(amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e])
    .replace(/\u0000(\d+)\u0000/g, (_, i) => spans[Number(i)]);
  return rendered
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

/**
 * Lines with whether each sits inside a fenced code block, by CommonMark's
 * rules: a fence closes only on a bare run of the same character at least as
 * long as the one that opened it, and a backtick run whose info string holds a
 * backtick is inline code, not a fence.
 */
function scan(text) {
  let fence = null;
  return text.split('\n').map((line) => {
    if (fence == null) {
      const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (m && !(m[1][0] === '`' && m[2].includes('`'))) {
        fence = { ch: m[1][0], len: m[1].length };
        return { line, code: true };
      }
      return { line, code: false };
    }
    const close = /^ {0,3}(`+|~+)[ \t]*$/.exec(line);
    if (close && close[1][0] === fence.ch && close[1].length >= fence.len) fence = null;
    return { line, code: true };
  });
}

/** Headings outside code blocks: { level, text, slug }, slugs deduplicated as github-slugger does. */
export function headings(text) {
  const taken = new Map();
  const out = [];
  for (const { line, code } of scan(text)) {
    if (code) continue;
    const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const base = slug(m[2]);
    let result = base;
    while (taken.has(result)) {
      const n = taken.get(base) + 1;
      taken.set(base, n);
      result = `${base}-${n}`;
    }
    taken.set(result, 0);
    out.push({ level: m[1].length, text: m[2], slug: result });
  }
  return out;
}

/**
 * Splits a document at its `##` headings (never inside code). Returns the text
 * before the first one and each section with its title. Joining them gives the
 * input back exactly.
 */
export function splitSections(text) {
  const lines = scan(text);
  const sections = [];
  let pre = [];
  let current = null;
  for (const { line, code } of lines) {
    const m = !code && /^##\s+(.*?)\s*#*\s*$/.exec(line);
    if (m) {
      current = { title: m[1], lines: [line] };
      sections.push(current);
    } else if (current) current.lines.push(line);
    else pre.push(line);
  }
  const preamble = pre.join('\n');
  const out = sections.map((s) => ({ title: s.title, text: s.lines.join('\n') }));
  // Rejoin exactly: the split removed the '\n' before each section heading.
  const rejoined = [preamble, ...out.map((s) => s.text)].join('\n');
  if (rejoined !== text) throw new Error('splitSections lost text; refusing to continue');
  return { preamble, sections: out };
}

/** Rewrites `](#anchor)` links outside code; `resolve(anchor)` returns the new target. */
export function rewriteAnchors(text, resolve) {
  return scan(text)
    .map(({ line, code }) => (code ? line : line.replace(/\]\(#([^)\s]+)\)/g, (_, a) => `](${resolve(a)})`)))
    .join('\n');
}

/**
 * Appends the file to each `REFERENCE.md, "Section"` mention, so an agent
 * reading README text knows where that section now lives.
 */
export function pointAtFiles(text, sectionFile, prefix) {
  return text.replace(/REFERENCE\.md, "([^"]+)"/g, (whole, title) => {
    const file = sectionFile.get(title);
    if (!file) throw new Error(`README.md points at REFERENCE.md section "${title}", which REFERENCE.md does not have`);
    return `${whole} (\`${prefix}${file}\`)`;
  });
}

// ---------------------------------------------------------------------------
// custom-elements.json → markdown

const cell = (s) => String(s ?? '').replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|').trim();
const code = (s) => (s ? `\`${String(s).replace(/\s*\n\s*/g, ' ')}\`` : '');

/** Unwraps the manifest's hard-wrapped descriptions, keeping paragraph breaks. */
function prose(s) {
  return String(s ?? '')
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');
}

function signature(m, className) {
  const params = (m.parameters ?? []).map((p) => `${p.name}${p.optional ? '?' : ''}: ${p.type?.text ?? 'unknown'}`);
  return `${m.static ? `${className}.` : ''}${m.name}(${params.join(', ')}): ${m.return?.type?.text ?? 'void'}`;
}

export function renderManifest(manifest, version) {
  const elements = manifest.modules.flatMap((mod) =>
    (mod.declarations ?? []).filter((d) => d.customElement || d.tagName).map((d) => ({ ...d, module: mod.path })),
  );
  if (elements.length === 0) throw new Error('custom-elements.json declares no custom element');
  const out = [];
  for (const el of elements) {
    const isPublic = (m) => !m.privacy || m.privacy === 'public';
    const attrByField = new Map((el.attributes ?? []).filter((a) => a.fieldName).map((a) => [a.fieldName, a]));
    const statics = (el.members ?? []).filter((m) => m.kind === 'method' && m.static && isPublic(m));
    const fields = (el.members ?? []).filter((m) => m.kind === 'field' && !m.static && isPublic(m));
    const methods = (el.members ?? []).filter((m) => m.kind === 'method' && !m.static && isPublic(m));

    // Shapes this page has no place for yet: stop rather than drop them.
    const orphanAttrs = (el.attributes ?? []).filter((a) => !a.fieldName || !fields.some((f) => f.name === a.fieldName));
    const staticFields = (el.members ?? []).filter((m) => m.kind === 'field' && m.static && isPublic(m));
    if (orphanAttrs.length || staticFields.length) {
      throw new Error(
        `custom-elements.json has members renderManifest does not show: ` +
          [...orphanAttrs.map((a) => `attribute ${a.name}`), ...staticFields.map((f) => `static field ${f.name}`)].join(', ') +
          '. Teach renderManifest in scripts/generate.mjs to list them.',
      );
    }

    out.push(`## \`<${el.tagName}>\` (class \`${el.name}\`)`, '');
    if (el.description) out.push(prose(el.description), '');
    out.push(
      `Every public member of the element as \`custom-elements.json\` in ${PACKAGE} ${version} declares it. ` +
        'Set `roles`, `data`, `question` and the other object inputs as properties; a property with a value in the Attribute column also takes that attribute. ' +
        'A property marked (read only) has only a getter: it reports state and is never set.',
      '',
    );

    out.push('### Static methods', '');
    for (const m of statics) out.push(`#### \`${m.name}\``, '', code(signature(m, el.name)), '', prose(m.description), '', ...params(m));

    const ro = (f) => (f.readonly ? ' (read only)' : '');
    out.push('### Properties', '');
    out.push('| Property | Type | Attribute | Default |', '|---|---|---|---|');
    for (const f of fields) {
      const a = attrByField.get(f.name);
      out.push(`| \`${f.name}\`${ro(f)} | ${code(cell(f.type?.text))} | ${a ? code(a.name) : ''} | ${cell(f.default ?? a?.default ?? '')} |`);
    }
    out.push('');
    for (const f of fields) {
      out.push(`#### \`${f.name}\`${ro(f)}`, '', prose(f.description) || '(no description)', '');
    }

    out.push('### Methods', '');
    for (const m of methods) out.push(`#### \`${m.name}\``, '', code(signature(m, el.name)), '', prose(m.description), '', ...params(m));

    out.push('### Events', '', '| Event | Type | Meaning |', '|---|---|---|');
    for (const e of el.events ?? []) out.push(`| \`${e.name}\` | ${code(cell(e.type?.text))} | ${cell(e.description)} |`);
    out.push('');

    out.push('### CSS custom properties', '', '| Property | Meaning |', '|---|---|');
    for (const c of el.cssProperties ?? []) out.push(`| \`${c.name}\` | ${cell(c.description)} |`);
    out.push('');

    out.push('### CSS parts', '', '| Part | Meaning |', '|---|---|');
    for (const p of el.cssParts ?? []) out.push(`| \`${p.name}\` | ${cell(p.description)} |`);
    out.push('');

    if ((el.slots ?? []).length) {
      out.push('### Slots', '', '| Slot | Meaning |', '|---|---|');
      for (const s of el.slots) out.push(`| \`${s.name || '(default)'}\` | ${cell(s.description)} |`);
      out.push('');
    }
  }
  const exportsByModule = manifest.modules
    .filter((m) => (m.exports ?? []).length)
    .map((m) => `| \`${m.path}\` | ${m.exports.map((e) => code(e.name)).join(', ')} |`);
  out.push('## Exports by module', '', '| Module | Exports |', '|---|---|', ...exportsByModule, '');
  return out.join('\n');

  function params(m) {
    const ps = (m.parameters ?? []).filter((p) => p.description);
    if (!ps.length) return [];
    return [...ps.map((p) => `- \`${p.name}\`${p.optional ? ' (optional)' : ''}: ${prose(p.description)}`), ''];
  }
}

// ---------------------------------------------------------------------------
// Build

const notice = (version, from) =>
  `<!-- Generated by scripts/generate.mjs from ${from} in ${PACKAGE} ${version}. Do not edit: run \`npm run generate\`. -->`;

/** Every generated file, as { path: content }, from the three source texts. */
export function build({ version, readme, reference, manifestText, skillVersion }) {
  const manifest = JSON.parse(manifestText);
  const { preamble, sections } = splitSections(reference);

  // Every section must be placed exactly once, and every placed section must exist.
  const placed = new Map();
  for (const g of GROUPS) for (const s of g.sections) {
    if (placed.has(s)) throw new Error(`GROUPS lists "${s}" twice`);
    placed.set(s, g.file);
  }
  const titles = sections.map((s) => s.title);
  const unplaced = titles.filter((t) => !placed.has(t));
  const missing = [...placed.keys()].filter((t) => !titles.includes(t));
  if (unplaced.length || missing.length) {
    throw new Error(
      [
        unplaced.length && `REFERENCE.md sections not in GROUPS: ${unplaced.map((t) => `"${t}"`).join(', ')}. Add each to a group in scripts/generate.mjs.`,
        missing.length && `GROUPS names sections REFERENCE.md no longer has: ${missing.map((t) => `"${t}"`).join(', ')}. Remove or rename them.`,
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }
  // REFERENCE.md's own order, so each file reads as the source does.
  const order = GROUPS.flatMap((g) => g.sections);
  if (titles.join('\n') !== order.join('\n')) {
    throw new Error(`GROUPS must follow REFERENCE.md's section order:\n  ${titles.join('\n  ')}`);
  }

  // REFERENCE.md's own title is replaced by each file's generated title, so it
  // is no link target; the rest of the preamble goes to the preamble group.
  const titleLine = /^# .*\n+/.exec(preamble)?.[0] ?? '';
  const introText = preamble.slice(titleLine.length).replace(/\n+$/, '');
  const docHeadings = headings(reference);
  const docTitle = titleLine ? docHeadings[0] : null;
  const preambleGroup = GROUPS.find((g) => g.preamble) ?? GROUPS[0];

  // Anchor → file, from every heading that survives into a file (slugs as in the whole document).
  const anchorFile = new Map();
  {
    let file = preambleGroup.file;
    for (const h of docHeadings) {
      if (h.level === 2) file = placed.get(h.text);
      if (h !== docTitle) anchorFile.set(h.slug, file);
    }
  }

  const groupBody = (g) =>
    sections.filter((s) => g.sections.includes(s.title)).map((s) => s.text.replace(/\n+$/, '')).join('\n\n');
  const emitted = (g) => (g === preambleGroup && introText ? `${introText}\n\n` : '') + groupBody(g);

  // Within one file the slugs must stay what they were in the whole document,
  // or a link carried over unchanged would land on the wrong heading.
  for (const g of GROUPS) {
    const local = headings(emitted(g)).map((h) => h.slug);
    const global = docHeadings.filter((h) => h !== docTitle && anchorFile.get(h.slug) === g.file).map((h) => h.slug);
    if (local.join() !== global.join()) {
      throw new Error(`heading slugs in ${g.file} would change when split out:\n  file:     ${local.join(' ')}\n  document: ${global.join(' ')}`);
    }
  }

  const resolverFor = (file) => (a) => {
    const f = anchorFile.get(a);
    if (!f) throw new Error(`${file}: link to #${a}, which no heading in the generated files has`);
    return f === file ? `#${a}` : `${f}#${a}`;
  };

  const files = {};
  const sectionFile = new Map(placed);
  for (const h of docHeadings.filter((x) => x.level === 3)) {
    // README also names subsections; map them to their file.
    if (!sectionFile.has(h.text)) sectionFile.set(h.text, anchorFile.get(h.slug));
  }

  const quoted = (xs) => xs.map((s) => `"${s}"`).join(', ');
  const bodies = new Map();
  for (const g of GROUPS) {
    const body = rewriteAnchors(emitted(g), resolverFor(g.file));
    bodies.set(g.file, body);
    const what =
      (g === preambleGroup && introText ? 'The introduction and the ' : 'The ') +
      `${quoted(g.sections)} section${g.sections.length > 1 ? 's' : ''}`;
    files[`references/${g.file}`] = [
      notice(version, 'REFERENCE.md'),
      '',
      `# apex-thesis reference: ${g.title}`,
      '',
      `${what} of \`REFERENCE.md\`, the full reference shipped in ${PACKAGE} ${version}, word for word ` +
        'apart from links repointed to the file that now holds their target. SKILL.md lists where the other sections are.',
      '',
      body,
      '',
    ].join('\n');
  }

  // Lossless: put the links back and every non-blank line of REFERENCE.md but
  // its title must come out, once, in order.
  {
    const unpoint = new RegExp(`\\]\\((?:${GROUPS.map((g) => g.file.replace(/\./g, '\\.')).join('|')})#`, 'g');
    const got = GROUPS.map((g) => bodies.get(g.file).replace(unpoint, '](#')).join('\n').split('\n').filter((l) => l.trim());
    const want = reference.slice(titleLine.length).split('\n').filter((l) => l.trim());
    const at = want.findIndex((l, i) => got[i] !== l);
    if (at !== -1 || got.length !== want.length) {
      const i = at === -1 ? Math.min(got.length, want.length) : at;
      throw new Error(`generated references differ from REFERENCE.md at non-blank line ${i + 1}:\n  want: ${want[i]}\n  got:  ${got[i]}`);
    }
  }

  files[`references/${MANIFEST_DOC}`] = [
    notice(version, 'custom-elements.json'),
    '',
    `# apex-thesis element manifest`,
    '',
    renderManifest(manifest, version),
  ].join('\n');
  files['manifest/custom-elements.json'] = manifestText.endsWith('\n') ? manifestText : manifestText + '\n';

  const readmeBody = pointAtFiles(readme.replace(/^# .*\n+/, ''), sectionFile, 'references/');
  const table = [
    '| File | Holds |',
    '|---|---|',
    ...GROUPS.map((g) => `| \`references/${g.file}\` | REFERENCE.md: ${g.sections.map((s) => `"${s}"`).join(', ')} |`),
    `| \`references/${MANIFEST_DOC}\` | Every public property, attribute, method, event, CSS custom property and part, from \`custom-elements.json\` |`,
    '| `manifest/custom-elements.json` | The custom elements manifest itself, for tools |',
  ];

  const yamlList = (xs) => `[${xs.join(', ')}]`;
  files['SKILL.md'] = [
    '---',
    `name: ${SKILL_META.name}`,
    'description: >',
    ...SKILL_META.description.map((l) => `  ${l}`),
    'metadata:',
    '  author: ApexCharts',
    `  version: "${skillVersion}"`,
    `  library_version: "${version}"`,
    `  category: ${SKILL_META.category}`,
    `  tags: ${yamlList(SKILL_META.tags)}`,
    `  docs: ${SKILL_META.docs}`,
    `  npm: ${PACKAGE}`,
    `  github: ${SKILL_META.github}`,
    '---',
    '',
    notice(version, 'README.md, REFERENCE.md and custom-elements.json'),
    '',
    '# ApexThesis AI Skill',
    '',
    `> Generated from the \`README.md\`, \`REFERENCE.md\` and \`custom-elements.json\` that ship in ${PACKAGE} ${version}. ` +
      'Those files are the product\'s own docs, and this skill keeps their words: it splits REFERENCE.md by topic, ' +
      'repoints links between sections to the file that now holds them, and after each README mention of a REFERENCE.md section adds that file in brackets. ' +
      'Read the reference file for a topic before writing code for it.',
    '',
    `In the README and references below, "this package" is ${PACKAGE}: its \`REFERENCE.md\` is \`node_modules/${PACKAGE}/REFERENCE.md\`, ` +
      `split into the files in the table below, and its licence terms (\`LICENSE.md\`) and \`CHANGELOG.md\` are in \`node_modules/${PACKAGE}/\`.`,
    '',
    '## Where each part of REFERENCE.md is',
    '',
    ...table,
    '',
    `The rest of this file is the package README (${PACKAGE} ${version}). Where it names a REFERENCE.md section, the file holding it follows in brackets.`,
    '',
    readmeBody.replace(/\n+$/, ''),
    '',
  ].join('\n');

  const referenceFiles = [...GROUPS.map((g) => g.file), MANIFEST_DOC];
  files['index.js'] = `// Generated by scripts/generate.mjs. Do not edit: run \`npm run generate\`.
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const packageRoot = dirname(fileURLToPath(import.meta.url));

/** Absolute path to the package root (where SKILL.md lives). */
export const packageDir = packageRoot;

/** Absolute path to SKILL.md (the top-level skill index). */
export const skillFile = join(packageRoot, 'SKILL.md');

/** Absolute path to the references/ directory containing per-topic markdown docs. */
export const referencesDir = join(packageRoot, 'references');

/** Absolute path to the custom elements manifest of the ${PACKAGE} version these docs come from. */
export const manifestFile = join(packageRoot, 'manifest', 'custom-elements.json');

/** The ${PACKAGE} version these docs were generated from. */
export const libraryVersion = ${JSON.stringify(version)};

export const referenceFiles = ${JSON.stringify(referenceFiles, null, 2).replace(/"/g, "'").replace(/\n]/, ',\n]')};

/** Resolve a reference file by its filename. Throws if not in the known list. */
export function referencePath(filename) {
  if (!referenceFiles.includes(filename)) {
    throw new Error(
      \`Unknown reference file "\${filename}". Known files: \${referenceFiles.join(', ')}\`,
    );
  }
  return join(referencesDir, filename);
}

export default {
  packageDir,
  skillFile,
  referencesDir,
  manifestFile,
  libraryVersion,
  referenceFiles,
  referencePath,
};
`;

  files['.cursorrules'] = [
    `# ApexThesis (\`<apex-thesis>\`): AI coding rules`,
    '',
    notice(version, 'README.md'),
    '',
    `You are working with \`<apex-thesis>\`, the ApexThesis web component (npm \`${PACKAGE}\` ${version}).`,
    `Documentation: ${SKILL_META.docs}`,
    `Full reference: \`REFERENCE.md\` in the ${PACKAGE} package (node_modules/${PACKAGE}/REFERENCE.md); the same text split by topic: ${SKILL_META.repo}/tree/main/references`,
    '',
    readme.replace(/^# .*\n+/, '').replace(/\n+$/, ''),
    '',
  ].join('\n');

  return files;
}

// ---------------------------------------------------------------------------
// CLI

function readSkillPin() {
  const skill = readFileSync(join(ROOT, 'SKILL.md'), 'utf8');
  const m = /^\s+library_version:\s*"?([^"\n]+)"?/m.exec(skill);
  if (!m) throw new Error('SKILL.md has no metadata.library_version to check against');
  return m[1].trim();
}

/**
 * Runs npm. Under `npm run`, npm_execpath points at npm's own CLI script, which
 * runs with this Node and no shell. Started directly on Windows, npm is a .cmd
 * file, which Node spawns only through a shell (since the CVE-2024-27980 fix).
 */
function runNpm(args, cwd) {
  const cli = process.env.npm_execpath;
  if (cli && /npm-cli\.c?js$/.test(cli)) return execFileSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
  return execFileSync('npm', args, { cwd, encoding: 'utf8', shell: process.platform === 'win32' });
}

function fetchTarball(spec) {
  if (!/^[\w.^~<>=*-]+$/.test(spec)) throw new Error(`not a version or tag: ${spec}`);
  const dir = mkdtempSync(join(tmpdir(), 'apexthesis-skill-'));
  try {
    // Packed into the temp dir as cwd, so no path has to survive a Windows shell.
    const packed = JSON.parse(runNpm(['pack', `${PACKAGE}@${spec}`, '--json'], dir))[0];
    execFileSync('tar', ['xzf', packed.filename], { cwd: dir });
    const pkg = join(dir, 'package');
    const read = (f) => {
      const p = join(pkg, f);
      if (!existsSync(p)) throw new Error(`${PACKAGE}@${packed.version} does not ship ${f}`);
      return readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
    };
    return {
      version: packed.version,
      readme: read('README.md'),
      reference: read('REFERENCE.md'),
      manifestText: read('custom-elements.json'),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const spec = check ? readSkillPin() : args.find((a) => !a.startsWith('-')) ?? 'latest';
  const skillVersion = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
  const src = fetchTarball(spec);
  const files = build({ ...src, skillVersion });

  // Files under references/ that the build does not produce are stale.
  const produced = new Set(Object.keys(files));
  const stale = existsSync(join(ROOT, 'references'))
    ? readdirSync(join(ROOT, 'references')).map((f) => `references/${f}`).filter((f) => !produced.has(f))
    : [];

  if (check) {
    const differ = Object.entries(files).filter(([p, c]) => !existsSync(join(ROOT, p)) || readFileSync(join(ROOT, p), 'utf8') !== c);
    const problems = [...differ.map(([p]) => `${p} differs from a fresh build`), ...stale.map((p) => `${p} is not generated`)];
    if (problems.length) {
      console.error(`Generated files are out of date with ${PACKAGE}@${src.version}:\n  ${problems.join('\n  ')}\nRun npm run generate -- ${src.version}`);
      process.exit(1);
    }
    console.log(`All ${produced.size} generated files match ${PACKAGE}@${src.version}.`);
    return;
  }

  for (const p of stale) rmSync(join(ROOT, p));
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(dirname(join(ROOT, p)), { recursive: true });
    writeFileSync(join(ROOT, p), c);
  }
  console.log(`Generated ${produced.size} files from ${PACKAGE}@${src.version}${stale.length ? `; removed ${stale.join(', ')}` : ''}.`);
  console.log('Then: bump package.json, run npm run generate again so SKILL.md carries the new version, and npm test.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
