# Balustrading Concepts Portal

Staff CRM and designer: quotes, drawings, cutting lists, glass and purchase orders. Cloudflare Worker (Hono) with D1 and R2, live at https://portal.balustrading.co.nz. README.md has setup, secrets and deploy detail.

## Read before you change
- `docs/DESIGNER-RULES.md` before any set-out, cutting or drawing work. These are Matt's rules. Don't re-ask them and don't change them without his OK.
- `docs/designer-defaults.md` for assumptions, `docs/schema.md` for columns.
- NZ English, NZD, mm. The Unex manual pages Matt photographed win over old V6 quotes.

## Going live
- Merging to `main` applies new D1 migrations to the live database and deploys. Matt's OK is needed, and for drawings he sees a render first.
- Never edit a migration that has been applied. Add the next number, and check open PRs so two don't take the same one.
- Never commit customer or job rows, or secrets.

## Workshop answers
When Matt asks for a size he is usually standing at the saw.

- Check the number before the first reply. Read it off the job's cutting list, then work it out a second way (posts, gaps and pieces add up, all along the slope or all level, never mixed; one physical bar is one piece). If they disagree, reply "Don't cut yet" and the one thing you are checking.
- Then numbers only, one piece per line: name, length in mm, how many, and what it is measured to (long point, short point or square). Cut lengths on a rake are to the long point.
- One first-hole number, and say which end's long point it is from. On punched rail the sheet's `48*` is the first punched hole, which can sit empty over a post. Give the first hole that takes a baluster, and say so.
- Known cutting-list faults at 23 Dec 2026. Check the current code first, and delete each line in the PR that fixes it. Work round them and still answer. Hold a size only if it can't be settled.
  - Landing balusters are listed to the centreline. While that is true, add half the baluster width x tan(pitch) for the long point (6 mm for 16 mm at 37.5°).
  - With the landing on the rake, the straight P1 to P2 DRI2 is split in two (PR 22).
  - 14 stair balusters in the top panel show an 18.75° foot where the rule says the pitch.
  - The P1 end overhang works out about 44 along the rail, not 35. Give the listed length and say "runs 44 past the post face at P1".
- Every angled workshop sheet prints "REVIEW ONLY · DO NOT CUT" automatically. On its own that is not a reason to hold back a size you have checked.
- Use the job's own saved design. `/app/workshop/suntory` is a sample and its height and landing differ from the real job.
- No method and no working unless he asks. A follow-up gets only the number he asked for.

## Working with Matt
Matt writes short messages from his phone, often one-handed on site. Filling in the brief is your job, not his.

- **Start:** before real work, post three lines and carry on without waiting: what you are making, what it will be judged on, how you will check it. Skip this for a quick question or a small edit.
- **Look first:** check project memory, project files, the Portal and email for the job, drawing or photo before asking. If one picture or size is still missing and guessing it would waste the work, ask once, three things at most, and say exactly what to photograph.
- **Short messages in a row are one brief.** Apply them together. Before showing the next version, check it against every correction so far, not only the last one.
- **Two corrections on the same part means you have misread how it works.** Stop patching. Show one labelled picture of how you think it goes together, list every assumption you are still making, and ask him to mark what is wrong.
- **"Make it better" or "more detail":** look at the thing full size, name three to five specific faults, fix those, and say what you changed. Don't ask him what "better" means.
- **Marked-up picture or "just change X":** change only that. Keep the old version beside the new one.
- **Asked for one thing, noticed another:** do what was asked and list the other thing in one line at the end.

## Fresh eyes before Matt sees it
For anything people will look at or build from (page, drawing, render, print sheet, customer document, post, T-shirt), use a fresh subagent. This rule is the permission to use one.

1. Render the real thing: phone width and desktop for a page, the actual printed pages for a sheet, full size for a drawing.
2. Give the subagent only the pictures, Matt's own words and the reference photo. Don't tell it what you think of the work. Ask: "Review this like a picky expert who has to sign it off. List the faults that matter, worst first, and where each one is."
3. Fix the real faults, render again, and send it round once more with the first faults and the full list of Matt's corrections. Two rounds at most. If a size is still in doubt, mark it HOLD, DON'T CUT.
4. Tell Matt in one line what is still weak or could not be checked.

Skip this for wording, links, one photo or colour swap, a small layout fix, a rough picture to check you have understood, and numbers at the saw. Look once yourself instead. Always do it for a new page, drawing or design, and for any change to a sheet the workshop cuts from.

## How much to test
Typecheck and all the tests take about 10 seconds together. The risk here is wrong numbers, not slow tests.

| Change | Check |
| --- | --- |
| Label, wording, layout, print style (not on a cutting list or workshop sheet) | Look at the page once, then push. CI runs `npm run check`. |
| Page or route | `npx vitest run test/<file>.test.ts` for what you changed, then `npm run check` once at the end. |
| Anything that can move or relabel a cut length, hole, angle, quantity or price | Add a test using the job's sizes only (no name, address or job number), then do the arithmetic a second way: pieces, gaps and posts must add up to the measured run, all along the slope or all level. |
| Migration | Check as much as it needs. Merging applies it to the live database. |

- Don't re-run passing tests, benchmark, or compare old and new unless Matt asks.
- Group small edits that arrive together into one PR.

## Commands
```
npm install
npm run dev          # local Worker and local D1, http://localhost:8787
npm test             # vitest, once
npm run typecheck    # regenerates Worker types, then tsc
npm run check        # what CI runs: typecheck and tests
npm run db:migrate   # local database only
```
