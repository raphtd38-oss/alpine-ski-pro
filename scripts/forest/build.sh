#!/usr/bin/env bash
# Rebuilds the trees of the game: scripts/forest/build.sh [work folder]
# Needs Python 3 with numpy, scipy, pillow and bpy, Blender's module (PYTHON to choose another one).
# The mountains (scripts/mountains) are painted with these trees: paint them again when a tree or the order of their names changes.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
work="${1:-$(mktemp -d)}"
python="${PYTHON:-python3}"
mkdir -p "$work" "$root/public/assets/forest"
"$python" "$here/branch.py" "$work"
"$python" "$here/tree.py" "$work" "$root/public/assets/forest/forest.glb" "$root/src/render/forest/trees.json"
echo "Look at $work/branches.jpg and $work/atlas.jpg"
