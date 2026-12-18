#!/bin/bash
# render the frames that need no salvo footage: 0-270, 465-987, 1082-1177, 1272-1366, 1461-1965
cd /tmp/claude-0/s/414168006950/scratchpad/teaser/comp
for r in "0 270" "465 987" "1082 1177" "1272 1366" "1461 1965"; do node render.cjs frames $r; done
