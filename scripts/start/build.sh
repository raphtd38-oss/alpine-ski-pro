#!/usr/bin/env bash
# Rebuilds the objects of the start house and the safety mats: scripts/start/build.sh <work folder> <work folder of scripts/racer>
# Needs the Python packages named in README.md (PYTHON to choose the interpreter) and about six minutes on four cores.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
work="${1:?work folder}"
racer="$(cd "${2:?work folder of scripts/racer}" && pwd)"
python="${PYTHON:-python3}"
mkdir -p "$work" "$root/public/assets/start"
cd "$work"
# The body that the jackets are cut on, from Microsoft Rocketbox (MIT licence).
body=Male_Adult_01
library="https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/0943055db6ec570bcef9f2c8b41c9e5467c808f9"
fbx="av/$body/${body}_facial.fbx"
[ -s "$fbx" ] || curl -sfL --retry 3 --max-time 300 --create-dirs -o "$fbx" "$library/Assets/Avatars/Adults/$body/Export/${body}_facial.fbx"
[ -s "av/$body.npz" ] || "$python" "$here/../people/rigs.py" -- av av "$body"
PEOPLE_WORK="$PWD" RACER_WORK="$racer" "$python" "$here/build.py" out
"$python" "$here/mats.py" out
cp out/hut.glb out/mats.glb "$root/public/assets/start/"
ls -l "$root/public/assets/start/hut.glb" "$root/public/assets/start/mats.glb"
