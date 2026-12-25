#!/usr/bin/env bash
# Brings the avatars and the recorded motions named in cast.py from Microsoft Rocketbox (MIT licence):
# scripts/people/fetch.sh <work folder>
# The files of the library go to <work folder>/av and <work folder>/clips.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
work="${1:?work folder}"
commit=0943055db6ec570bcef9f2c8b41c9e5467c808f9
url="https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/$commit"
mkdir -p "$work/av" "$work/clips"
cd "$work"
if [ ! -s files.txt ]; then
  git clone -q --filter=blob:none --no-checkout https://github.com/microsoft/Microsoft-Rocketbox library
  git -C library ls-tree -r --name-only "$commit" | grep '^Assets/' > files.txt
fi
bring() { [ -s "$2" ] || curl -sfL --retry 3 --max-time 300 --create-dirs -o "$2" "$url/$1"; }
export -f bring; export url
{
  grep -oE "'[A-Z][A-Za-z]+_[A-Za-z_]*[0-9]{2}'" "$here/cast.py" | tr -d "'" | sort -u |
    while read -r name; do
      grep "/$name/" files.txt | grep -E '_facial\.fbx$|_(head|body|opacity)_(color|normal)\.tga$' | while read -r f; do echo "$f av/$name/$(basename "$f")"; done
    done
  grep -ohE "'[mf]_[a-z0-9_-]+'" "$here/cast.py" "$here/props.py" | tr -d "'" | sort -u |
    while read -r name; do echo "$(grep "/$name\.max\.fbx$" files.txt | head -1) clips/$name.fbx"; done
} | xargs -P 6 -L 1 bash -c 'bring "$0" "$1"'
echo "avatars: $(ls -d av/*/ | wc -l), motions: $(ls clips/*.fbx | wc -l)"
