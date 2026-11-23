#!/bin/sh
# Fails if licensed hackathon data (or an extract of it) is tracked by git.
found=$(git ls-files | grep -Ei '\.(zst|jsonl|parquet|sqlite|duckdb)$|stl-hackathon-2026-grid-starter|^data/derived/')
if [ -n "$found" ]; then
  echo "Licensed data is tracked by git:" >&2
  echo "$found" >&2
  exit 1
fi
echo "ok: no licensed data tracked"
