#!/usr/bin/env bash
set -euo pipefail

root=${1:-.}
if [[ ! -d "$root" ]]; then
  printf 'Not a directory: %s\n' "$root" >&2
  exit 2
fi
failed=0
if [[ ! -f "$root/AGENTS.md" || -L "$root/AGENTS.md" ]]; then
  printf 'Expected a regular root AGENTS.md\n' >&2
  failed=1
fi

paths=$(mktemp)
trap 'rm -f "$paths"' EXIT
if prefix=$(git -C "$root" rev-parse --show-prefix 2>/dev/null) && [[ -z "$prefix" ]]; then
  git -C "$root" ls-files --cached -z > "$paths"
  if [[ -s "$paths" ]] || git -C "$root" rev-parse --verify -q HEAD >/dev/null; then
    entry=$(git -C "$root" ls-files --stage -- AGENTS.md)
    regular_index_entry=$'^100(644|755) [0-9a-f]+ 0\tAGENTS[.]md$'
    if [[ ! "$entry" =~ $regular_index_entry ]]; then
      printf '%s\n' 'Expected a regular root AGENTS.md' >&2
      failed=1
    fi
  fi
else
  (cd "$root" && find . \
    \( -type d \( -name .git -o -name node_modules -o -name vendor -o -name dist -o -name build -o -name .venv -o -name .scratch \) -prune \) -o \
    \( -type f -o -type l \) -print0) > "$paths"
fi

while IFS= read -r -d '' path; do
  path=${path#./}
  case "$path" in
    AGENTS.md) continue ;;
    CONTEXT.md|.cursor/rules|.cursor/rules/*|*/.cursor/rules|*/.cursor/rules/*|.clinerules/*|*/.clinerules/*)
      printf 'Competing instruction file: %s\n' "$path" >&2
      failed=1
      continue ;;
  esac
  case "${path##*/}" in
    AGENTS.md|AGENTS.override.md|CLAUDE.md|GEMINI.md|.cursorrules|.windsurfrules|.clinerules)
      printf 'Competing instruction file: %s\n' "$path" >&2
      failed=1 ;;
  esac
done < "$paths"
exit "$failed"
