#!/usr/bin/env bash
# Rebuilds everything that stands round the finish: scripts/finish/build.sh <work folder>
# Needs the Python packages named in README.md, Blender's among them (PYTHON to choose the interpreter), and about
# ten minutes on four cores. SPP=48 asks Cycles for fewer rays, for a trial.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
work="${1:?work folder}"
python="${PYTHON:-python3}"
mkdir -p "$work" "$root/public/assets/finish"
cd "$work"
SPP="${SPP:-160}" TIGHT="${TIGHT:-1.35,1.25,1.15,1.05}" "$python" "$here/build.py" out
cp out/arena.glb "$root/public/assets/finish/"
ls -l "$root/public/assets/finish/arena.glb"
