# Low Tide

A one-file app for moments of overstimulation: slow breathing paced by a rising and falling water level, tense-and-release, naming the feeling, writing things down, and an optional steady sound.

- `low-tide.html` is the whole app. It has no dependencies and stores nothing outside the browser.
- It is written as a page fragment (title, style, markup, script) because it is published as a Claude artifact, which adds the `<html>`, `<head>` and viewport tags at publish time. To host it anywhere else, wrap it in a normal HTML document with a `width=device-width` viewport meta tag.
- The research behind each design choice, with sources and how strong each one is, is inside the app under "Why it's built this way".

It is a calming tool, not treatment.
