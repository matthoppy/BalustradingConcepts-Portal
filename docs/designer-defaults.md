# Designer defaults

These are the starting values in the system catalogue. They are data: change them under Systems, or in Settings for kerf, offcuts and markups. They are not a copy of a supplier manual.

## Heights

Barrier height is the vertical distance from finished floor, or from the pitch line on a stair. It is not the length of a raked post.

| Style | Rule | Starting value |
| --- | --- | --- |
| Finline fin, face fix | height + addition | +173 mm |
| Topline fin | height − drop | 8 mm |
| Avon glass | depends on the top rail | PRR −86, VRE −105, VRR −119 |
| Panorama glass | height + addition | +93 mm |
| Spectra glass | height − drop | 196 mm |
| Siena glass | height − drop | 86 mm |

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

Warnings do not remove lines from the bill. Housing decks warn under 1000 mm, housing stairs under 900 mm, other buildings under 1100 mm (stairs still 900 mm), pools under 1200 mm. The 100 mm sphere, the stair 150 mm sphere, post spacing and glass thickness are warnings too.

## Pricing

Aluminium and hardware sell at twice cost, glass at 2.5 times, labour at twice. A manual discount replaces the customer-class discount and stops at 35%. GST is 15% on the nett. Extrusion cost defaults to the cut length. Switch it to full bars in Settings to cost the stock the optimiser opens. Edge polish is shown in metres and priced at $0 until a rate is entered. Labour rates are placeholders: $60/h workshop, $80/h install, $90/h delivery and outwork.
