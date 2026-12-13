#!/usr/bin/env bash
# Renders the share image and the Apple touch icon with headless Chrome.
# Usage: ./design/render.sh   (CHROME=/path/to/chrome to override)
set -euo pipefail

dir="$(cd "$(dirname "$0")" && pwd)"
public="$dir/../public"
chrome="${CHROME:-$(command -v google-chrome || command -v chromium || command -v chromium-browser)}"
shot() { "$chrome" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --virtual-time-budget=2000 --window-size="$1" --screenshot="$2" "$3" 2>/dev/null; }

shot 1200,630 "$public/og.png" "file://$dir/og.html"
shot 180,180 "$public/apple-touch-icon.png" "file://$dir/icon.html"
echo "$public/og.png $public/apple-touch-icon.png"
