# ApexThesis AI Skill

AI coding skill for [ApexThesis](https://apexcharts.com/apexthesis/docs/install/), the `<apex-thesis>` web component (npm `apex-thesis`). Works with Claude Code, Cursor, GitHub Copilot and any AI coding assistant.

> **One of the ApexCharts ecosystem skills.** Each product has its own library and skill; use the one that matches yours:
>
> | Product | npm library | Skill package and repo |
> |---|---|---|
> | ApexCharts: charts, and the apex-analyst chart toolbar | `apexcharts` | [`apexcharts-skill`](https://github.com/apexcharts/apexcharts-skill) |
> | ApexGantt: Gantt / timeline | `apexgantt` | [`apexgantt-skill`](https://github.com/apexcharts/apexgantt-skill) |
> | ApexTree: hierarchy / org charts | `apextree` | [`apextree-skill`](https://github.com/apexcharts/apextree-skill) |
> | ApexSankey: flow / Sankey | `apexsankey` | [`apexsankey-skill`](https://github.com/apexcharts/apexsankey-skill) |
> | Apex Grid: data grid | `apex-grid` | [`apexgrid-skill`](https://github.com/apexcharts/apexgrid-skill) |
> | ApexStock: stock charts | `apexstock` | [`apexstock-skill`](https://github.com/apexcharts/apexstock-skill) |
> | ApexMaps: maps | `apexmaps` | [`apexmaps-skill`](https://github.com/apexcharts/apexmaps-skill) |
> | **ApexThesis**: analysis workflow · *this skill* | `apex-thesis` | `apexthesis-skill` |

## What this is

ApexThesis ships its own docs in the package: `README.md` (the short start), `REFERENCE.md` (every property, method, event, styling token and message, where the engine runs, security and data handling, the known limits) and `custom-elements.json`. They are the product's one docs source, so this skill does not rewrite them. It is **generated** from them:

- `SKILL.md` is the package README, with a table of where each REFERENCE.md section lives, and each "REFERENCE.md, "Section"" mention followed by the file that holds it.
- `references/` is REFERENCE.md split by topic, every line kept except its title, with links between sections repointed to the right file. Each run checks this and stops if a line would be lost.
- `references/element-manifest.md` lists every public member of `<apex-thesis>` from `custom-elements.json`, which also ships as `manifest/custom-elements.json` for tools.

The version the docs came from is `metadata.library_version` in `SKILL.md`.

## Installation

### Claude Code

```bash
mkdir -p .claude/skills
cd .claude/skills
git clone https://github.com/apexcharts/apexthesis-skill.git
```

### Cursor / Windsurf

```bash
curl -o .cursorrules https://raw.githubusercontent.com/apexcharts/apexthesis-skill/main/.cursorrules
```

### GitHub Copilot

Reference `SKILL.md` in Copilot Chat: `@workspace #file:SKILL.md`, or paste the contents of `.cursorrules` into Copilot's custom instructions.

### As an npm dependency

```bash
npm install apexthesis-skill
```

```js
import { skillFile, referencePath, manifestFile } from 'apexthesis-skill';
import { readFile } from 'node:fs/promises';

const skill = await readFile(skillFile, 'utf8');
const engine = await readFile(referencePath('engine-and-data.md'), 'utf8');
const manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
```

## Repository structure

```
├── SKILL.md                              # Generated: README + where each REFERENCE section is
├── .cursorrules                          # Generated: README, for Cursor / Windsurf
├── index.js                              # Generated: paths and the reference list
├── references/                           # Generated from REFERENCE.md and custom-elements.json
│   ├── usage.md                          # Use, Analyst mode, Charts, Findings board
│   ├── projects-and-exports.md           # Saving and loading, Markdown and print
│   ├── engine-and-data.md                # Where the engine runs, How many rows, Security
│   ├── api.md                            # Properties, Methods, Events, Styling, Language, Entry points
│   ├── frameworks.md                     # Without a wrapper, Next.js and server rendering
│   ├── troubleshooting-and-limits.md     # Troubleshooting, Browsers, Known limits
│   ├── licence.md                        # Licence
│   └── element-manifest.md               # every public member, from custom-elements.json
├── manifest/custom-elements.json         # Copied from the package
├── install/                              # Per-assistant install notes (hand-written)
├── scripts/generate.mjs                  # The generator
└── tests/                                # Generator and package tests
```

## Updating to a new apex-thesis release

```bash
npm version minor --no-git-tag-version   # or patch / major for this skill
npm run generate                          # latest apex-thesis; or: npm run generate -- 0.2.0
npm test
git add -A && git commit -m "release: X.Y.Z" -m "Generated from apex-thesis 0.2.0."
```

If the release added, renamed or reordered a REFERENCE.md section, `npm run generate` stops and names it: add it to `GROUPS` in `scripts/generate.mjs` and run again. Never edit a generated file: CI rebuilds them from the pinned version (`npm run check`) and refuses to publish when they differ.

A commit titled `release: X.Y.Z` pushed to `main` publishes to npm; `package.json` must already hold that version.

## Links

- [ApexThesis documentation](https://apexcharts.com/apexthesis/docs/install/)
- [npm: apex-thesis](https://www.npmjs.com/package/apex-thesis)
- [Issues and discussions](https://github.com/apexcharts/apexthesis) (the public tracker; the source repository is private)

## License

MIT
