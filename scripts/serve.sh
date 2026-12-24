#!/usr/bin/env bash
# Preview the site locally, built the way GitHub Pages builds it (Jekyll 3.10).
#
#   scripts/serve.sh              # http://localhost:4000, rebuilds + reloads on save
#   scripts/serve.sh --drafts     # any extra flags go to `jekyll serve`
#
# Uses the conda env made by scripts/setup_jekyll_env.sh. Missing pages show
# 404.html, like the live site. The built site goes to a temp folder, not the
# repo, so OneDrive doesn't sync it. Stop with Ctrl-C.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV="${JEKYLL_ENV_PATH:-$HOME/.conda/envs/jekyll}"
if [ ! -x "$ENV/bin/ruby" ]; then
  echo "No Jekyll env at $ENV. Make it once with: scripts/setup_jekyll_env.sh" >&2
  exit 1
fi
export PATH="$ENV/bin:$PATH"
export BUNDLE_PATH="$ENV/bundle"
export BUNDLE_GEMFILE="$PWD/Gemfile"

TMP="${TMPDIR:-/tmp}"
OUT="${TMP%/}/chenbinhuang-site-preview"
exec bundle exec jekyll serve --livereload --destination "$OUT" "$@"
