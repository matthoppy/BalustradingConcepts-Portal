# Balustrading Concepts staff portal

For Claude, Codex and human contributors. Start with [README](README.md) for the running system, [Roadmap](ROADMAP.md) for priorities and [Tasks](TASKS.md) for the current handover.

- Check the intended base and open work before editing. The GitHub default branch can differ from main. README identifies main as the deployment branch. Keep experiments on topic branches.
- Keep quoting and office handover simple. Use familiar trade terms, explicit units and a clear next action. Preserve staff permissions on screens, APIs and printouts.
- Use local D1 and synthetic jobs for tests. Keep customer records, exports, confidential prices and credentials out of this public repository. Never trigger real orders or invoices during testing.
- For calculation changes, record inputs, units, expected results and evidence. Add regression tests for the changed case and adjacent boundaries. Flag missing costs and unverified assumptions. A historical V6 value alone cannot establish a fabrication rule.
- Run npm run check for code changes and report any skipped checks. For UI work, walk through the affected job and inspect printed output.
- Update [Tasks](TASKS.md) with evidence and next steps. Log confirmed choices in [Decisions](DECISIONS.md). Follow [V6 migration](V6-MIGRATION.md) for data work.
