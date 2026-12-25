#!/usr/bin/env bash
# Rebuilds the people of the game: scripts/people/build.sh [work folder]
# Needs the Python packages named in README.md (PYTHON to choose the interpreter),
# 6 GB of disk, 12 GB of memory and about half an hour on four cores.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
work="${1:-$(mktemp -d)}"
python="${PYTHON:-python3}"
mkdir -p "$work/out" "$root/public/assets/people"
"$here/fetch.sh" "$work"
cd "$work"
export PEOPLE_WORK="$work"
"$python" "$here/rigs.py" -- av av $(ls -d av/*/ | xargs -n 1 basename)
"$python" "$here/clips.py" -- clips clips $(ls clips/*.fbx | xargs -n 1 basename | sed 's/\.fbx$//')
"$python" "$here/make.py" coach bell fists girl worker operator & a=$!
"$python" "$here/make.py" assistant clap elder boy judge flag & b=$!
"$python" "$here/make.py" starter physio arms film wave photo & c=$!
wait $a && wait $b && wait $c
"$python" "$here/gestures.py"
"$python" "$here/pack.py" "$root/public/assets/people"
echo "Look at $work/atlas_crowd.jpg and $work/atlas_staff.jpg"
