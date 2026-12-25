# Third-party notices

This distribution contains third-party components. Their licenses and notices remain applicable independently of this project's own licensing status. No third-party component has been relicensed by this project.

## @resvg/resvg-wasm 2.6.2

- Upstream: https://github.com/yisibl/resvg-js
- Exact npm source/distribution: https://registry.npmjs.org/@resvg/resvg-wasm/-/resvg-wasm-2.6.2.tgz
- Upstream source at the published version: https://github.com/yisibl/resvg-js/tree/v2.6.2
- License declared by the upstream package: Mozilla Public License 2.0.
- License text: `licenses/MPL-2.0.txt`.
- Redistributed components: the unchanged upstream `index_bg.wasm` file as `lib/resvg.wasm`, and its JavaScript wrapper incorporated into the isolated SVG worker bundle. Upstream source remains available at the exact version above, under MPL 2.0.
- Runtime modification, 2026-12-25: before instantiation, this project's `capWasmMemory` helper validates the module and changes its single linear-memory declaration to enforce a maximum of 2,048 pages (128 MiB). The distributed WASM file itself is unchanged. The complete modification logic is available as readable source in `visual-scoring.js`; the surrounding worker is in `svg-render-worker.js`. This bounds WASM linear memory separately from the worker's JavaScript heap, not total process RSS.

## @xmldom/xmldom 0.9.12

- Upstream: https://github.com/xmldom/xmldom
- Exact npm source: https://registry.npmjs.org/@xmldom/xmldom/-/xmldom-0.9.12.tgz
- License: MIT; original copyright and license text retained in `licenses/xmldom-LICENSE.txt`.
- Redistributed component: XML parser incorporated into the isolated SVG worker bundle.

## esbuild 0.28.2

- Upstream: https://github.com/evanw/esbuild
- License: MIT.
- Used only as a development/build tool; its executable is not part of the plugin distribution.

## Noto Sans CJK SC Regular

- Upstream: https://github.com/notofonts/noto-cjk
- Original font: `Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf`, downloaded unchanged from the upstream repository on 2026-12-25.
- SHA-256: `2C76254F6FC379FDDFCE0A7E84FB5385BB135D3E399294F6EEB6680D0365B74B`.
- Upstream URL: https://raw.githubusercontent.com/notofonts/noto-cjk/main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf
- License: SIL Open Font License 1.1; original upstream license text is retained in `licenses/OFL-1.1.txt`. Copyright and font naming metadata remain embedded in the unchanged OpenType font.
- Redistributed unchanged as `assets/visual-font.otf` (build source) and `lib/visual-font.otf` (runtime). No system font files are read or redistributed.
- This fixed font keeps SVG text visible across hosts. It does not guarantee exact browser typography, cover every script, or reproduce arbitrary requested fonts.

The build keeps upstream legal comments in generated JavaScript. Source files and pinned dependency versions are included in the repository so users can inspect and reproduce the build.
