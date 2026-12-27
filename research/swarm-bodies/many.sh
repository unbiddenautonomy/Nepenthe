#!/bin/sh
# Runs a script once for each line of its input, four at a time: a name, the script, then its options.
while read -r name script rest; do [ -n "$name" ] && echo "node $script $rest --save \$TO/$name.json > \$TO/$name.log 2>&1"; done | xargs -P 4 -d "\n" -I{} sh -c "{}"
tail -qn 1 "$TO"/*.log
