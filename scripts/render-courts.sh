#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../assets"

# Keep the court, ball and flight path identical on both cards. Only the
# banner needs the surrounding green panels and the fade behind its title.
render_court() {
  ffmpeg -v error -y -c:v librsvg -i "$1" -vf "${3:-null}" -frames:v 1 -update 1 "$2"
}

render_court court-banner.svg court-banner.png
watermark=$(mktemp --suffix=.svg)
trap 'rm -f "$watermark"' EXIT
sed 's/class="banner-only"/display="none"/g' court-banner.svg > "$watermark"
# The SVG renders at 3×. Keep 110 × 70 units either side of the net (153, 160).
render_court "$watermark" court-watermark.png 'crop=660:420:129:270'
