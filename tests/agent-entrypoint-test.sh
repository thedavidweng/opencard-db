#!/usr/bin/env bash
set -euo pipefail

checker="$(cd "$(dirname "$0")/.." && pwd)/scripts/check-agent-entrypoint.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

rejects() {
  local root=$1 diagnostic=$2 output
  if output=$(bash "$checker" "$root" 2>&1); then
    printf 'Expected failure containing %s\n' "$diagnostic" >&2
    return 1
  fi
  grep -Fq "$diagnostic" <<< "$output"
}

checkout="$tmp/checkout"
git init -q "$checkout"
rejects "$checkout" 'regular root AGENTS.md'
ln -s missing "$checkout/AGENTS.md"
rejects "$checkout" 'regular root AGENTS.md'
rm "$checkout/AGENTS.md"
touch "$checkout/AGENTS.md"
git -C "$checkout" add AGENTS.md
git -C "$checkout" -c user.name=Test -c user.email=test@example.invalid commit -qm fixture
git -C "$checkout" rm --cached -q AGENTS.md
rejects "$checkout" 'regular root AGENTS.md'
git -C "$checkout" add AGENTS.md
rm "$checkout/AGENTS.md"
ln -s missing "$checkout/AGENTS.md"
git -C "$checkout" add AGENTS.md
rm "$checkout/AGENTS.md"
touch "$checkout/AGENTS.md"
rejects "$checkout" 'regular root AGENTS.md'
git -C "$checkout" add AGENTS.md

for path in CONTEXT.md nested/AGENTS.md 'nested path/CLAUDE.md' sub/deep/.cursor/rules/scoped/policy.mdc sub/deep/.clinerules/style.md; do
  mkdir -p "$checkout/$(dirname "$path")"
  touch "$checkout/$path"
  bash "$checker" "$checkout"
  git -C "$checkout" add -f -- "$path"
  rejects "$checkout" "$path"
  git -C "$checkout" rm -q -f -- "$path"
done

exported="$tmp/export"
mkdir -p "$exported/docs/.cursor/rules" "$exported/node_modules/fixture"
touch "$exported/AGENTS.md" "$exported/node_modules/fixture/CLAUDE.md"
bash "$checker" "$exported"
touch "$exported/docs/.cursor/rules/data.mdc"
rejects "$exported" 'docs/.cursor/rules/data.mdc'

printf 'Agent entrypoint regression tests passed\n'
