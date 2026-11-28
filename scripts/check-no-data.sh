#!/bin/sh
# Fails if licensed hackathon data (or an extract of it) is tracked by git.
found=$(git ls-files | grep -Ei '\.(zst|jsonl|parquet|sqlite|duckdb)$|stl-hackathon-2026-grid-starter|^data/derived/|(^|/)lol-drafts[^/]*\.json$')
if [ -n "$found" ]; then
  echo "Licensed data is tracked by git:" >&2
  echo "$found" >&2
  exit 1
fi
# The built demo must only contain the invented demo teams.
if [ -d dist ] && [ -f data/derived/lol-drafts.json ]; then
  ids=$(node -e 'const r=require("./data/derived/lol-drafts.json");const s=new Set();for(const x of r)for(const t of x.teams||[])if(t&&t.name&&t.name.length>3)s.add(t.name);console.log([...s].join("\n"))')
  leak=$(printf '%s\n' "$ids" | while IFS= read -r n; do [ -n "$n" ] && grep -rlF -- "$n" dist >/dev/null 2>&1 && echo "$n"; done | head -3)
  if [ -n "$leak" ]; then
    echo "dist/ contains team names from the licensed extract" >&2
    exit 1
  fi
fi
echo "ok: no licensed data tracked"
