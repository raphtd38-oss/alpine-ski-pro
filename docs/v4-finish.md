# V4 finish — integration draft

FIS ICR 17 November 2026 articles 611.3.1 and 615.1–2: electronic beam then immediate complete passage, speed finish >=15m, dyed line, fenced gentle runout and separate mixed zone. Timing Booklet v2.67 §16.5.1: two independent low beams, vertical separation <=20cm. Sources: https://assets.fis-ski.com/f/252177/x/aaa441df78/icr-17-11-2026.pdf and https://assets.fis-ski.com/f/252177/x/7e6bba2b44/timing_booklet_alpine_para_alpine.pdf .

Integration contract: course supplies finish station/centre (course.length, courseCenterX); finishGeometry supplies width and optical channels; athlete-physics/model should replace finishContacts' analytic collision proxies with fixed-step joint/gear coordinates, not render-frame transforms. No claim of homologation. Existing storage retained byte-for-byte; new profile key suffix :finish-v4. Career totals migrate, old ghosts remain on old key. New timing key is not a course change. Render camera override only after crossing or in TV mode.

Remaining: verify course runout on measured terrain, actual rig glove/beam alignment, full-body clearance and pole contact geometry, leaderboard reaction/closeups, realistic crowd LOD and complete stopping. Browser screenshots must come from CI artifacts, not illustrations. No main merge.
