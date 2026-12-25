# Independent section datums — implementation plan

A continuous top-fixed stair can have different height-to-cap and fixing-surface offsets on adjacent sections. The stringer break, cap intersection, lower rail change, and nearest post are independent points in elevation.

This first increment adds a pure, tested elevation solver. It is not yet wired into the production designer, pricing or fabrication output.

Next:
1. Add optional height-to-cap, height datum and fixing-above-datum overrides to each section; blank fields inherit existing run defaults. Preserve existing stored designs.
2. Support measurements of the actual stringer (outer edges and bends) separately from explicit post centres, including plate-edge insets, wall setoffs, and a post offset from a bend.
3. Build rail and post reference geometry using section datums, and display separate elevation dimension marks for each section. For continuous top-fixed, align the measured fixing surfaces at each break rather than aligning the pitch line / FFL. Keep elevation, orbit view and interactive preview consistent.
4. Resolve profile long points, cap and rail mitres, bend allowances, post cut lengths/angles, baluster openings and hole schedules using the new geometry. Treat unsupported transitions as review-only and prevent manufacture from unverified cut outputs. Check fixing, substrate and span against the applicable system instructions.
5. Rebuild browser drawing bundle and run legacy and mixed-height regression tests. Verify the saved job design, drawings, bill of materials and cutting list end to end in a private environment before deploying to production.

The solver deliberately rejects parallel rail steps and intersections outside adjacent sections instead of inventing a joining detail.
