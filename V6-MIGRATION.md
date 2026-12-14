# V6 migration

**Status** — Planning. The README documents selected V6 comparisons. This plan records no completed production import.

1. Identify available read-only exports, source keys, job revisions, status values, attachments and financial fields. Keep originals in restricted storage.
2. Map customers first, then jobs, quotes and dependent items. Preserve source IDs and revision links. Decide how much closed history needs to be searchable before importing it.
3. Rehearse with sanitised examples in an isolated database. Include a revised quote, duplicate customer name, missing reference and closed job. Quarantine ambiguous matches.
4. Compare counts by status, missing relationships, net amounts, GST and gross totals. Run the same import twice and verify no new duplicates or changed totals.
5. Test restoration from a backup. Before cutover, agree on a final export window, who owns edits and what would trigger rollback. Keep V6 readable until the office has checked retrieval.

| Checkpoint | Evidence to record here | Status |
| --- | --- | --- |
| Inventory | Export formats and available entities | Open |
| Mapping | Field rules and unresolved cases | Open |
| Rehearsal | Aggregate results and exceptions | Open |
| Recovery | Restore test outcome | Open |
| Cutover | Approval and reconciliation result | Pending |

Keep identifiable records, raw exports and private financial figures outside GitHub.
