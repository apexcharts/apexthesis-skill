# Installing the ApexThesis Skill for GitHub Copilot

## VS Code + Copilot Chat

### Option 1: Add as Workspace Context

1. Clone this repository or download `SKILL.md` and `references/` into your project
2. In Copilot Chat: `@workspace #file:SKILL.md`
3. Ask your `<apex-thesis>` question

### Option 2: Custom Instructions

1. Open VS Code Settings (Cmd/Ctrl + ,)
2. Search for "Copilot Custom Instructions"
3. Paste the contents of `.cursorrules`

## Verification

Ask Copilot to load a saved ApexThesis project. It should pass the object `save()` returned (or its JSON text) to `load()`, set `data` itself (a project holds no rows; `data` and `load()` go in either order), and treat a `null` result as a refused project (the reason comes with `thesis-error`), otherwise read the result's `status`, rather than expect `load()` to reject.
