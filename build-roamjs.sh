#!/bin/sh
# Builds roam-js.js (paste into a {{[[roam/js]]}} code block) from extension.js
cd "$(dirname "$0")"
{
  echo "// Blackboard — roam/js version (generated from extension.js; edit that file instead)"
  echo "(() => {"
  echo "if (window.__workbenchExt) window.__workbenchExt.onunload();"
  sed 's/^export default { onload, onunload };$/window.__workbenchExt = { onload, onunload };\nonload();/' extension.js
  echo "})();"
} > roam-js.js
