#!/bin/sh
# Runs jump.ts once for each line of its input, four at a time: a name, then the options.
while read -r name rest; do [ -n "$name" ] && echo "node jump.ts $rest --save \$TO/$name.json > \$TO/$name.log 2>&1"; done | xargs -P 4 -d '\n' -I{} sh -c '{}'
tail -qn 1 "$TO"/*.log
