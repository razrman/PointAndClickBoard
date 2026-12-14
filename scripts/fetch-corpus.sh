#!/bin/sh
# Downloads the public-domain Project Gutenberg books that scripts/build-lexicon.js counts words in.
# Only the resulting counts (src/lexiconData.js) are committed and shipped; the books are not.
# Usage: sh scripts/fetch-corpus.sh [folder]   (default ~/Projects/osk-corpus), then: node scripts/build-lexicon.js
DIR="${1:-$HOME/Projects/osk-corpus}"
mkdir -p "$DIR" && cd "$DIR" || exit 1
for i in 64317 1342 1661 2852 215 910 74 76 514 11 84 345 120 2701 55 45 113 16 236 36 35 43 46 1400 98 158 145 5200 219 174 33 1260 768 1184 1156 543 242 24 541 140 416 558 1695 863 1155 62 78 108 2097 829 521 20203 2376 205 1232 4300 2814 3207 1952 2591 1080 5230 15399 30254 996 844 1250 2600; do
  [ -s "pg$i.txt" ] || curl -sfL --max-time 60 -o "pg$i.txt" "https://www.gutenberg.org/cache/epub/$i/pg$i.txt"
  sleep 0.5
done
ls pg*.txt | wc -l
