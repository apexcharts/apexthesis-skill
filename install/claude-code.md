# Installing the ApexThesis Skill for Claude Code

```bash
mkdir -p .claude/skills
cd .claude/skills
git clone https://github.com/apexcharts/apexthesis-skill.git
```

Claude Code detects `SKILL.md` and loads it when you work on `<apex-thesis>` code.

## Verification

> Add `<apex-thesis>` to a page that has an array of order rows with `date`, `revenue`, `segment` and `customer_id`, asking whether the sales plan should change.

Claude should:
- Import `apex-thesis/define` and set `roles`, `data` and `question` as properties, never as attributes
- Declare `date` as the time role, `revenue` as a measure and `segment` as a dimension
- Set the licence with `ApexThesis.setLicense(...)` from configuration, not a hard-coded string
