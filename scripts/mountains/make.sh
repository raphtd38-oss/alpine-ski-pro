#!/bin/bash
# make.sh <site ...>: from the open surveys and pictures to the mountains of the game. PYTHON: with numpy, scipy, numba, rasterio, pyproj, pillow, pyarrow, shapely and
# bpy (Blender 5.3). The big files go to MOUNTAINS_WORK (about 1.5 GB a site). About an hour a site on four cores, mostly for the painting.
set -e
here=$(cd "$(dirname "$0")" && pwd)
export MOUNTAINS_WORK=${MOUNTAINS_WORK:-$here/../../.cache/mountains}
[ $# -gt 0 ] || set -- cortina adelboden planai wengen
for site in "$@"; do
  work=$MOUNTAINS_WORK/$site
  mkdir -p "$work/parts"
  [ -f "$work/heights.npy" ] || $PYTHON "$here/heights.py" "$site"
  [ -f "$work/cover.npz" ] || $PYTHON "$here/picture.py" "$site"
  [ -f "$work/houses.npz" ] || $PYTHON "$here/houses.py" "$site"
  [ -f "$work/seen.npy" ] || $PYTHON "$here/seen.py" "$site"
  [ -f "$work/trees.f64" ] || (cd "$here/../.." && node "$here/trees.mjs" "$MOUNTAINS_WORK" "$site")
  [ -f "$work/close.npy" ] || $PYTHON "$here/close.py" "$site"
  [ -f "$work/scene.npz" ] || $PYTHON "$here/prepare.py" "$site"
  read -r low high < <($PYTHON -c "import numpy as np; print(*np.load('$work/scene.npz')['limits'])")
  for from in 0 45 90 135 180 225 270 315; do
    [ -f "$work/parts/$from-sky.npy" ] || $PYTHON "$here/paint.py" "$site" $from $((from + 45)) "$low" "$high" ${TURN:-8192} ${SAMPLES:-16} "$work/parts/$from" | grep -E "^(sun|sky) " | sed "s/^/$site $from /"
  done
  [ -f "$work/standing.npy" ] || $PYTHON "$here/standing.py" "$site"
  [ -n "$ONLY_PAINT" ] || $PYTHON "$here/pack.py" "$site"
done
