# Only needed for previewing locally (GitHub Pages builds the site itself).
#   scripts/setup_jekyll_env.sh   # once: conda env with Ruby + these gems
#   scripts/serve.sh              # http://localhost:4000
source "https://rubygems.org"

gem "jekyll", "~> 3.10"
gem "kramdown-parser-gfm"
gem "webrick"
# no longer bundled with Ruby 3.4+; listed so Jekyll 3.10 loads them quietly
gem "base64"
gem "bigdecimal"
gem "csv"
gem "logger"

group :jekyll_plugins do
  gem "jekyll-feed"
  gem "jekyll-seo-tag"
  gem "jekyll-sitemap"
end
