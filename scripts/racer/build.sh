#!/bin/bash
# Rebuilds public/assets/racer/racer.glb from its sources, in an empty folder:
#   scripts/racer/build.sh <folder> <python> [<python that has torch and mhr>]
# The folder must hold mhr/assets/{rig,lod1}.npz, and src/human_male.oxb with
# FIT=1. What each python needs: docs/SKIEUR.md, « Refaire le fichier 3D ».
# It does not run in the CI.
set -e
here=$(cd "$(dirname "$0")" && pwd); work=$1; python=${2:-python3}; body=${3:-$python}
export RACER_FONTS=${RACER_FONTS:-$here/../../node_modules/@fontsource/barlow-condensed/files}
cp "$here"/*.py "$work"/; cd "$work"; mkdir -p tex
run() {
  local with=$python; grep -qE "torch|from lib import" "$1" && with=$body
  echo "== $*"; "$with" "$@" > "log-${1%.py}.txt" 2>&1 || { tail -5 "log-${1%.py}.txt"; exit 1; }
}
# The body model fitted to the free base. The fit is a search that never ends
# twice on the same figures: body.npz keeps those of the racer, FIT=1 looks for
# new ones.
if [ -n "$FIT" ]; then run basemesh.py; run fit.py; run fit2.py; else cp "$here/body.npz" fit2.npz; fi
# Its build, the lengths of its limbs, its postures, its weights.
run rest.py; run dims.py; run sculpt.py; run samples.py; run keyposes.py; run head.py; run skin.py
# What the suit goes over, the suit and its folds, then the rest of the gear.
run fist.py; run glove.py; run boot.py; run binding.py
run suit.py; run suituv.py; run folds.py
run helmet.py; run face.py; run extras.py
# Meshes and pictures of the game.
run gear.py; run gearpaint.py; run suitmap.py; run suitpaint.py; run bibtex.py; run bib.py; run skipaint.py
run glb.py racer.glb; run skeleton.py skeleton.json
ls -l racer.glb skeleton.json
