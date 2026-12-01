# Low Tide

A one-file app for moments of overstimulation. You press Start and it runs one fixed sequence of five steps (get somewhere quieter, easy breaths, squeeze and release, slow breaths, eyes closed), deciding every count and pace for you.

- `low-tide.html` is the whole app. It has no dependencies and stores nothing outside the browser.
- It is written as a page fragment (title, style, markup, script) because it is published as a Claude artifact, which adds the `<html>`, `<head>` and viewport tags at publish time. To host it anywhere else, wrap it in a normal HTML document with a `width=device-width` viewport meta tag.
- The research behind each design choice, with sources and how strong each one is, is inside the app under "Why it's built this way".
- `app/` is the installable version for a phone home screen: the same page wrapped in a full HTML document, with a manifest, icons and a service worker so it opens full screen and works offline. Run `python3 build.py` after changing `low-tide.html` to regenerate `app/index.html`, and bump `VERSION` in `app/sw.js`.
- `ios/` builds an unsigned iPhone app (`LowTide.ipa`): a full-screen web view around the same page, compiled on Linux with clang and lld against hand-written stubs, no Xcode. Run `ios/build-ipa.sh`. It is not signed by Apple, so it installs only through a sideloading tool that re-signs it, and it has not been run on a real iPhone from this environment.

It is a calming tool, not treatment.
