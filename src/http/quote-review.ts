// SQL fragments use j for the outer job. Choose a single revision for all job-level displays.
export const reportVersion = `(
  SELECT rv.id FROM quotes rq JOIN quote_versions rv ON rv.quote_id = rq.id
  WHERE rq.job_id = j.id AND rv.status <> 'superseded'
  ORDER BY (rv.status = 'accepted') DESC, (rv.status = 'sent') DESC, rv.id DESC LIMIT 1
)`;

// Keep untriaged imports searchable. A follow-up date or a newly sent portal quote
// returns the job to the working list without rewriting the source status.
export const needsReview = `(j.status = 'quote_sent' AND j.number LIKE 'V6-%'
  AND NULLIF(j.quote_due, '') IS NULL
  AND NOT EXISTS (SELECT 1 FROM quotes pq JOIN quote_versions pv ON pv.quote_id = pq.id
    WHERE pq.job_id = j.id AND pq.number NOT LIKE 'V6-%' AND pv.status = 'sent'))`;

export function followUp(date: string | null, today: string): string {
  if (!date) return "No date set";
  const day = date.slice(0, 10);
  if (day < today) return "Overdue";
  if (day === today) return "Due today";
  return day;
}

export function measureAction(done: boolean, booked: boolean, imported: boolean): string {
  if (done) return "Site measure complete";
  if (booked) return "Site measure booked";
  return imported ? "Check previous site measure" : "Book site measure";
}

export const missingDesign = "This revision has no complete portal design. Check the original paperwork before manufacturing. A separate draft does not replace the accepted design.";
export const designCheck = `SELECT COUNT(*) AS runs,
  COUNT(CASE WHEN json_valid(result_json) THEN
    CASE WHEN json_type(result_json, '$.lines') = 'array' AND json_array_length(result_json, '$.lines') > 0 THEN 1 END
  END) AS ready FROM quote_items WHERE version_id = ?`;
