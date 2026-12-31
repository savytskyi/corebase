# Third-party notices

| Component | Material in Corebase | License |
|---|---|---|
| Bootstrap 5.2.3 | CSS and JavaScript in `frontend/vendor/bootstrap/`, with source map references removed | [MIT](frontend/public/third-party-licenses/bootstrap.txt) |
| Popper 2.11.6 | Included in the Bootstrap JavaScript bundle | [MIT](frontend/public/third-party-licenses/popper.txt) |
| SimpleBar 5.3.0 | CSS and JavaScript in `frontend/vendor/simplebar/` | [MIT](frontend/public/third-party-licenses/simplebar.txt) |
| core-js 3.2.1, Lodash utilities, can-use-dom and ResizeObserver polyfill | Dependencies of the vendored SimpleBar build | MIT ([core-js](frontend/public/third-party-licenses/core-js.txt), [Lodash](frontend/public/third-party-licenses/lodash.txt), [can-use-dom](frontend/public/third-party-licenses/can-use-dom.txt), [ResizeObserver polyfill](frontend/public/third-party-licenses/resize-observer-polyfill.txt)) |
| Floating UI Core 1.0.4 and DOM 1.0.10 | JavaScript in `frontend/vendor/floating_ui/` | MIT ([Core](frontend/public/third-party-licenses/floating-ui-core.txt), [DOM](frontend/public/third-party-licenses/floating-ui-dom.txt)) |
| intl-tel-input 17.0.19 | CSS, JavaScript and flag images in `frontend/vendor/intl_tel_input/` and `frontend/public/assets/` | [MIT](frontend/public/third-party-licenses/intl-tel-input.txt) |
| libphonenumber and Closure Library | Included in the intl-tel-input utilities build at `frontend/public/assets/js/intl_tel_input_utils.js` | [Apache-2.0](frontend/public/third-party-licenses/Apache-2.0.txt) |
| Montserrat | Web and mobile font files | SIL OFL 1.1 ([web](frontend/public/assets/fonts/Montserrat/OFL.txt), [mobile](mobile/assets/fonts/Montserrat/OFL.txt)) |
| Font Awesome Free 6.4.2 solid icons | SVG paths rendered by the web client. Artwork © Fonticons, Inc. Corebase selects and renders the icons without changing the icon paths. | [Upstream notice](frontend/public/third-party-licenses/font-awesome-free.txt), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Font Awesome JavaScript and Ember adapter | SVG rendering code in the web build | MIT ([Font Awesome notices](frontend/public/third-party-licenses/font-awesome-free.txt), [Ember adapter](frontend/public/third-party-licenses/ember-fontawesome.txt)) |
| Font Awesome Free 7 via `font_awesome_flutter` 11.0.0 | Icon glyphs visible in the mobile demonstration screenshots. Artwork © Fonticons, Inc. | [Upstream Font Awesome Free terms](https://fontawesome.com/license/free) |
| Flutter project scaffolding | iOS and Android project files | [BSD-3-Clause](mobile/LICENSE.flutter) |

The web build copies the files in `frontend/public/third-party-licenses/` to
the output directory. Packages resolved by Yarn, Dart, CocoaPods, Swift Package
Manager, Gradle and Bundler carry their own terms and notices. The container
images include those of their npm packages. For what else applies when you
redistribute images, see [self-hosting](docs/self-hosting.md#if-you-pass-on-images).
Include the applicable notices when redistributing built apps.

The frontend toolchain resolves `caniuse-lite` 1.0.30001835, based on the
Can I Use data by Alexis Deveria and contributors, under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It also resolves
`spdx-exceptions` 2.3.0, © 2010–2015 Linux Foundation and its contributors,
under [CC BY 3.0 Unported](https://creativecommons.org/licenses/by/3.0/).
Preserve the upstream credits and identify modifications if redistributing
these datasets with the toolchain.
