# CLAUDE.md

## Autonomous Build Rules

- Work through `tasks.md` from top to bottom, one item at a time, in order. Do not skip ahead or reorder.
- Do not pause for routine confirmation (which file to edit, whether to run tests, whether to move to the next item). Keep going until the list is done or you are truly blocked; stop and ask only for decisions the list cannot answer or for actions that are hard to undo.
- No mock data. Use real data sources and real API responses; never ship `mockData`, hard-coded sample values, placeholders, `TODO` or `FIXME` in place of a working implementation. If real data is unavailable, stop and say so rather than faking it.
- Use subagents for noisy work: codebase audits, wide searches, log and test-output digging. Keep only their conclusions in the main conversation.
- After each completed item: run the tests (`npm run test:e2e`, with the dev servers up), then commit that item on its own with a message naming it, and tick it off in `tasks.md`. Never push; that stays with the user.
- A Stop hook (`.claude/hooks/verify-before-stop.sh`) blocks finishing while changed lines contain `TODO`, `FIXME`, `mockData` or `placeholder`, or while the tests fail. Fix the cause; do not work around the hook.
