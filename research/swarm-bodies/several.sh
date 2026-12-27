#!/bin/sh
# Runs one script with several sets of options, four at a time: several.sh <script> <common options> -- <seed> <seed> ...
script=$1; shift; common=""
while [ "$1" != "--" ]; do common="$common $1"; shift; done; shift
printf '%s\n' "$@" | xargs -P 4 -I{} sh -c "node '$script' $common --seed {} > \"\$TO/$(basename "$script" .ts)-\$(echo '$common' | tr -cd 'a-z0-9.')-{}.log\" 2>&1"
tail -qn 1 "$TO"/*.log
