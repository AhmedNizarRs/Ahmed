#!/usr/bin/env python3
"""Wrap low-tide.html (the artifact fragment) into a standalone, installable web app in app/."""
import pathlib, re

here = pathlib.Path(__file__).parent
src = (here / "low-tide.html").read_text()
# the fragment's own <title> and artifact-only meta move into the real <head>
body = re.sub(r"<title>.*?</title>\s*", "", src, count=1)
body = re.sub(r'<meta name="claude:viewport-fit-sides"[^>]*>\s*', "", body, count=1)

head = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Low Tide</title>
<meta name="description" content="Press Start and follow five calming steps. Nothing to decide.">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon-180.png">
<link rel="icon" href="icon-192.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Low Tide">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="theme-color" content="#0e1618" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#cfd6d2" media="(prefers-color-scheme: light)">
<style>
:root { padding-top: env(safe-area-inset-top, 0px); padding-bottom: env(safe-area-inset-bottom, 0px); }
html { box-sizing: border-box; }
body { margin: 0; }
</style>
</head>
<body>
"""
tail = """
<script>
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
}
</script>
</body>
</html>
"""
(here / "app" / "index.html").write_text(head + body + tail)
print("wrote app/index.html")
