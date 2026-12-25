import { esc, statusLabel } from "./html";
import { many } from "./db";

export type Candidate = {id:number; number:string; title:string; customer:string; status:string};
const key = (s:string) => " "+s.toLowerCase().replace(/\broad\b/g,"rd").replace(/\bstreet\b/g,"st").replace(/[^a-z0-9]+/g," ").trim()+" ";
export function matches(summary:string, jobs:Candidate[]) {
  const s=key(summary);
  const exact=jobs.filter(j=>s.includes(key(j.number)) || (j.number.startsWith("V6-") && s.includes(key(j.number.slice(3)))));
  if(exact.length) return exact;
  return jobs.filter(j=>[j.title,j.customer].some(v=>v && v.trim().length>=5 && s.includes(key(v))));
}
export function suggestion(summary:string, status:string) {
  const s=summary.toLowerCase();
  if (/\?|\b(not|no|never|cancelled|pending|if|dispute|damage|variation|delay|proposed|deduct|awaiting|declined)\b/.test(s)) return "";
  if (["accepted","deposit_paid","in_production"].includes(status) && /thank you for installing|installation complete\b|installed yesterday/.test(s)) return "installed";
  if (["accepted","deposit_paid"].includes(status) && /manufacturing started|in production|order acknowledged|materials ordered|glass ordered/.test(s)) return "in_production";
  if(status==="quote_sent" && /quote accepted|option \d+ accepted|please proceed with (the )?quote/.test(s)) return "accepted";
  return "";
}
export async function candidates(db:D1Database) {
  return many<Candidate>(db,"SELECT j.id,j.number,j.title,j.status,c.name customer FROM jobs j JOIN customers c ON c.id=j.customer_id WHERE j.is_demo=0 ORDER BY j.updated_at DESC");
}
type Review = {id:number;job_id:number|null;original_status:string;summary:string;follow_up:string;due:string|null;number:string;title:string;status:string;submitted_by:string};
const url="/app/email-review";
export async function queue(db:D1Database, today:string) {
  const rows=await many<Review>(db,"SELECT r.*,j.number,j.title,j.status FROM mail_reviews r LEFT JOIN jobs j ON j.id=r.job_id WHERE r.decision IS NULL ORDER BY r.due IS NULL,r.due,r.id DESC");
  return `<h1>Email review</h1><p>Review the latest Outlook message for each job. Leave out signatures, quoted replies and private details. Mailbox sync is off.</p>
  <form method="post" action="${url}/match"><label>Job number, site or customer and a short email summary<textarea name="summary" required maxlength="700" rows="3"></textarea></label>
  <button>Find matching jobs</button></form>
  <h2>Needs review · ${rows.length}</h2>${rows.length?"":"<p>No pending items. New reviews appear here.</p>"}
  ${rows.map(r=>{
    const changed=r.job_id && r.status!==r.original_status;
    const stage=r.job_id && !changed ? suggestion(r.summary,r.status):"";
    return `<section class="card"><h3>${r.job_id?`<a href="/app/jobs/${r.job_id}">${esc(r.number)} · ${esc(r.title)}</a> — ${esc(statusLabel(r.status))}`:"Unmatched enquiry"}</h3>
    <p>${esc(r.summary)}</p><p><strong>${esc(r.follow_up)}</strong> ${r.due?(r.due<today?"Overdue · ":"Due ")+esc(r.due):""}</p>
    <small>Added by ${esc(r.submitted_by)}</small>
    ${changed?"<p>Job stage has changed. Check the job before adding a note.</p>":""}
    <form method="post" action="${url}/${r.id}/decide" class="row">
    ${stage?`<button name="decision" value="${stage}">Approve move to ${esc(statusLabel(stage))} and add note</button>`:""}
    ${r.job_id?'<button name="decision" value="note">Add job note only</button>':'<a href="/app/jobs/new">Open new job form</a>'}
    <button name="decision" value="dismiss">Dismiss</button></form></section>`;
  }).join("")}`;
}
export function choose(summary:string,jobs:Candidate[]) {
  const found=matches(summary,jobs);
  return `<h1>Check the match</h1><p>${esc(summary)}</p>
  <p>${found.length} possible matches. Check the job and customer before adding to the shared queue.</p>
  <form method="post" action="${url}/add"><input type="hidden" name="summary" value="${esc(summary)}">
  <label>Job<select name="job" required><option value="">Choose a job</option>
  ${found.map(j=>`<option value="${j.id}">${esc(j.number+" · "+j.title+" · "+j.customer+" · "+statusLabel(j.status))}</option>`).join("")}
  <option value="0">Unmatched enquiry</option></select></label>
  <label>Next action<input name="action" required maxlength="240"></label><label>Due date, if known<input type="date" name="due"></label>
  <button>Add for review</button> <a href="${url}">Cancel</a></form>`;
}
