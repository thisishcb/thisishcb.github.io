#!/usr/bin/env bash
# One-time setup (or repair) of the local Jekyll test env used by scripts/serve.sh.
# Makes a conda env with Ruby 3.3 at ~/.conda/envs/jekyll and installs the gems in
# Gemfile into it (Jekyll 3.10, as on GitHub Pages). Safe to run again: it only
# adds what's missing. Run it again after editing Gemfile.
#
# To remove everything later:  rm -rf ~/.conda/envs/jekyll
set -euo pipefail
cd "$(dirname "$0")/.."

ENV="${JEKYLL_ENV_PATH:-$HOME/.conda/envs/jekyll}"
MAMBA="$(command -v mamba || command -v conda || true)"
[ -n "$MAMBA" ] || { [ -x /opt/miniforge3/bin/mamba ] && MAMBA=/opt/miniforge3/bin/mamba; }
[ -n "$MAMBA" ] || { echo "Needs conda or mamba (e.g. Miniforge)." >&2; exit 1; }

if [ ! -x "$ENV/bin/ruby" ]; then
  echo "Creating $ENV (Ruby 3.3 + compilers, a few hundred MB)..."
  "$MAMBA" create -y -q -p "$ENV" -c conda-forge ruby=3.3 compilers make
fi

"$MAMBA" run -p "$ENV" bash -c '
  set -e
  gem list -i bundler >/dev/null || gem install bundler --no-document -q
  BUNDLE_PATH="$CONDA_PREFIX/bundle" BUNDLE_GEMFILE="$PWD/Gemfile" bundle install --jobs 4
'
echo "Done. Preview with: scripts/serve.sh"
