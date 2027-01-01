# Changelog

## v3.6.1

This version has no changes of its own. It is released so every Qodalis package keeps one version, together with the other Qodalis packages at 3.6.1. The ten themes are published at 3.6.1 too.

## v3.6.0

This version has no changes of its own. It is released so every Qodalis package keeps one version, together with the other Qodalis packages at 3.6.0. The ten themes are published at 3.6.0 too.

## v3.5.0

This version has no changes of its own. It is released so every Qodalis package keeps one version, together with the other Qodalis packages at 3.5.0. The ten themes are published at 3.5.0 too.

## v3.4.0

First release of the Qodalis site engine as its own package, `@qodalis/site-engine`.

- Renders a site bundle (pages made of blocks, parts, a theme and site scripts) to static HTML and CSS, with the same output on every port of the engine.
- Validates block documents, templates, CSS, SVG and site scripts, and reports what is wrong with a path and a code.
- Reads and checks theme packages, from a folder or a zip file, with the limits a server applies to an uploaded package.
- Command line `site-engine`: `build`, `theme check`, `theme preview`, and `publish`, which builds a site and uploads it to a Qodalis server.
- Ten ready-made themes: atlas, ember, folio, harbor, lumen, manual, market, quill, summit and verde, each with its own fonts and licences.
- The ten themes are published to npm as `@qodalis/site-theme-<id>` together with the engine, each checked and packed by `tools/publish-themes.js` first.
- Test vectors for ports of the engine in other languages.
