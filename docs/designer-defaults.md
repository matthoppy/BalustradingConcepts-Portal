# Designer defaults

These are the starting values in the system catalogue. They are data: change them under Systems, or in Settings for kerf, offcuts and markups. They are not a copy of a supplier manual.

## Heights

Barrier height is the vertical distance from finished floor, or from the pitch line on a stair. It is not the length of a raked post.

| Style | Rule | Starting value |
| --- | --- | --- |
| Finline fin, face fix | height + addition | +173 mm |
| Topline fin | height − drop | 38 mm (Unex VD.74.15T; V6 used 8) |
| Avon glass | depends on the top rail | PRR −86, VRE −105, VRR −119 |
| Panorama glass (Unex VD.61) | height + 98 into the channel, less the rail | no rail +98, VRE top rail +86 |
| Spectra glass | height − 88 underspace − 90 top space − 2 clearance | 820 at 1000 |
| Spectra inner top rail | joins over the post centres, 3 gap, stops 11.5 short of each end of the top rail | Unex AS.40.06T, p173 |
| Siena glass | height − drop | 86 mm |
| Extreme post (X1500 / X3000) | overall height − drop, on the base plate | 58 / 66 mm (Unex EX-BA.01 p46-50) |
| Extreme baluster (X1500 / X3000) | overall height − bottom gap − drop | 72 / 78 mm |
| Extreme 4 edge glass (X1500 / X3000) | overall height − bottom gap − drop | 54 / 60 mm, 20 into each post |

Panorama is built from Unex NZBAL-D13.0. Height is overall, to the top of the glass or the top rail. Clamps go 200 in from each end of a pane, then even, inside the Unex centres for the height and wind (300, the closest, until the wind is typed). Panes have an open 20 gap, along the run and at a corner (Matt, 27 Dec 2026). At a square outside corner one pane runs flush with the outside of the other. Unex guide 4.2 wants Panorama corners silicone filled, so corner jobs print a note. Glass is measured from FFL to the top of the channel, then 98 in the channel plus what is above it (Matt). FFL to the channel is 0, flush, unless typed. On dry timber Unex p90 draws it 4 above, and the glass order says to check. Assumed, not from Unex: glass 3 short of a wall or free end, one EPDM washer a coach screw when washers are picked on wet timber, mitre long points 36 out from the back of the channel for ABS150-13R and 70 for AVS150-13 (Unex pp21-22), outside corners only, 20 minutes a pane to make, 10 a clamp and 20 a pane to install. The link rail Matt usually uses is the Opus S25 (Section 2, p17): 25 x 21, 5800 lengths, 12 to 13.5 glass. Panes 1900 at most is off Metro's sheet for the same size rail, because Opus gives no limit. Its glass height is on HOLD: 8 from the rail top to the glass is a guess from other sellers' 14 deep slot. On HOLD: S25 lengths, rail lengths at corners, corners that are not square, slopes, the glass height with a side rail, ART or PRR.

Extreme heights are to the top of the rail, not the top of the post. On a slope the balusters, glass and the AIA under the glass are on HOLD, because the Unex height pages are for level runs. Assumed, not from Unex: 25 mm end overhang as on the framed styles, workshop minutes about 15% over Ascot and Avon (Matt: a bit more cutting and assembly, but not too bad), install at the Ascot and Avon rates, and a full-height AIA in a recess post under balusters.

Topline rails are ordered drilled (CRHP, CBBN75, CBBN90) because Matt buys them punched. Workshop is 3 minutes a fin, about half Ascot a metre. The hole centres are not confirmed yet, and the fins are still spaced evenly.

Finline's supplier figure is +164 mm. The +173 mm figure is the one that matched the stored job. Set `finAddFace` to 164 on the Finline system if Matt wants the supplier figure.

## Plates

Face fix has no plate, except Vetro on a double joist, which uses BEMF. Top fix uses BSLR on concrete, steel or masonry; BSMB inline and BSQB at corners on a double joist; BSQB on timber or a single joist; BSRB on a triple joist. A run with any pitched segment uses BSORG inline and BEORG at corners on concrete or masonry.

## Stairs

A step run takes its pitch from atan(riser / tread). Six steps at 180 mm rise and 240 mm going are a 3-4-5 stair: 36.87°, 300 mm along the slope per step.

The default joint is a plumb post. Rails, channels and infill are cut so the end is plumb, which means the saw angle is the pitch of that segment. A mitre joint, chosen on the segment, gives each rail half of the pitch change.

Glass is a parallelogram at that pitch, not a mitre. Width is along the slope after the usual deduction. Height is the vertical glass height. A flat segment stays a rectangle.

Baluster, fin and post cut lengths stay on the vertical formula. The ends are cut at the pitch. Posts stay plumb. With `stairPostTopFollowsPitch` at 1, the top of a post is cut to the steeper bay beside it. The bottom stays square.

On a run of several segments the top-rail deduction is split across the two outer ends only (20 mm each when the deduction is 40 mm). A single straight run is unchanged: length minus 40 mm. That split is an assumption.

One plate type is chosen for the whole run. If any segment is pitched, a concrete or masonry stair uses the stair plates.

The stair triangle uses the vertical underspace (default 68 mm) times cos(pitch). A warning is raised when that perpendicular gap is over 150 mm. It does not stop the quote.

## Offcuts and stock

Reusable offcuts start at 500 mm. The store is used before a new bar is opened. Standard bars are 6000 mm, with 5300 mm for balusters and posts, 5100 mm for AZS, 5000 mm for E927 and 5300 mm for AVS150-13. Lengths 4600 and 5200 are ignored. 1300 and 1500 are offcut sizes, not the standard bar.

## Compliance warnings

Warnings do not remove lines from the bill. The job type sets the check: Residential is housing F4 (1000 mm level, 900 mm on stairs, clear gaps 98 mm or less), Commercial is the other-building F4 (1100 mm level, stairs still 900 mm, 98 mm gaps), Pool fence warns under F9 (1200 mm even on stairs, a 100 mm sphere), and Heat pump cover skips the barrier checks. Full F9, including the 900 mm non-climbable zone and a self-closing gate, is not modelled. The stair 150 mm sphere, post spacing and glass thickness are warnings too.

## Safa-Slat

Matt confirmed BCL still sells Unex Safa-Slat. The public brochure and product notes give the slat sizes, the infill, the fixings and the limits below. They do not publish the post-centre table (that sits in the fabricators’ manual), so the span bands are a placeholder. Edit `sMaxMm` on the Safa-Slat system when the real figures are to hand. A bay over the placeholder warns, and the warning says the number is not Unex’s.

| Item | Assumption |
| --- | --- |
| SAF | 50 × 16 mm, stock 10 m in the price book |
| STH Structa-Slat | 70 × 19 mm, stock 6 m, longer placeholder spans |
| Default gap | 98 mm on a barrier, equal gaps including both ends |
| Screen | A larger gap is allowed and flagged. It is not a barrier |
| Unex brochure | F4 slat gap 14 mm, and the AIAP infill is predrilled at 13 mm. A quote gap above 14 mm is milled and noted, not blocked |
| Bottom clear | 80 mm under the first slat. The brochure wants this under 100 mm |
| Top clear | 40 mm under the top rail |
| Slat cut | Bay width minus 20 mm (horizontal). Vertical slats use height minus the two clears |
| Posts | Worked out from the placeholder span when the post count is 0. Face-fix length is height + PLA − 25 mm |
| Post extrusion | VPH2 until a SAFA SLAT POSTS component code is in the price book. V6 stored that family |
| Hole pitch | 100 mm, a setting on the system. Independent of the slat gap |
| Screws | 2 per SAF slat, 4 per STH, code SSTHG12050T17 |
| Face fix | 4 × BCSM608165 and washers per post. Top fix uses the same rod and dome nut as Avon |
| Height | Published statements cover up to 1200 mm. Not for occupancy C5 or F/G loads |
| Kerf | The company 3.5 mm kerf is between pieces on the bar. It is not added to the finished length |

Placeholder spans, millimetres of bay, by slat and height: SAF 1000 → 1200, 1100 → 1050, 1200 → 900. STH 1000 → 1600, 1100 → 1400, 1200 → 1200.

A 1000 mm high, 2400 mm run at a 98 mm target with SAF gives two 1200 mm bays, three posts, six slats per bay and an equal gap of 82.9 mm. Each slat is cut at 1180 mm.

## Pricing

Aluminium and hardware sell at twice cost, glass at 2.5 times, labour at twice. A manual discount replaces the customer-class discount and stops at 35%. GST is 15% on the nett. Extrusion cost defaults to the cut length. Switch it to full bars in Settings to cost the stock the optimiser opens. Edge polish is shown in metres and priced at $0 until a rate is entered. Labour rates are placeholders: $60/h workshop, $80/h install, $90/h delivery and outwork.
