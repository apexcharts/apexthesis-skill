# Installing the ApexThesis Skill for Cursor

```bash
curl -o .cursorrules https://raw.githubusercontent.com/apexcharts/apexthesis-skill/main/.cursorrules
```

Restart Cursor or open a new window. Cursor reads a `.cursorrules` file in the project root as context.

`.cursorrules` holds the package README. For the full reference, point Cursor at `node_modules/apex-thesis/REFERENCE.md`, which ships in the package, or at this repo's `references/` folder, which holds the same text split by topic.

## For Windsurf

The same: Windsurf also reads `.cursorrules`.

## Verification

Ask Cursor to add `<apex-thesis>` in a client-rendered React 19 TypeScript component. It should set `roles`, `data` and `question` as properties from JSX and add `import type {} from 'apex-thesis/react';` once for the typings.
