# MyScoutee Components

Reusable Angular and React controls for forms, menus, popups, SmartLists, calendars,
media and loading indicators. Applications provide their own data, services,
translations and branding.

## Install

Angular requires Angular 22.2, RxJS 7.8 and compatible Material/CDK peers.
React requires React and React DOM 19.2.4 or compatible versions.
Use the Node version in `.nvmrc`.
Development uses Node.js 24 and npm 11.

Configure `@fssrepository:registry=https://npm.pkg.github.com` in `.npmrc`,
then authenticate with a GitHub token with `read:packages` in your user-level
configuration. Keep credentials out of Git.

This branch builds `-snapshot-angular` and `-snapshot-react` archives under
`build/packages/`. Run `npm ci`, `npm run build:matrix` and `npm run pack:matrix`.
Consumers pin the source commit and verify each tarball against the npm lock.
Only tagged releases can publish to the registry.

The `-angular` version and the `angular` tag select Angular. The `-react` version
and the `react` tag select the React ESM package. Each application needs only
one of them. React applications import the component styles once.

```jsx
import { SmartList, SingleRow } from '@fssrepository/myscoutee-components';
import '@fssrepository/myscoutee-components/style.css';
import '@fssrepository/myscoutee-components/styles/fonts.css';

export function Results({ loadPage }) {
  return <SmartList loadPage={loadPage} renderItem={row => <SingleRow card={row} />} />;
}
```

## Self-hosted fonts

To use the optional Roboto 300/400/500 and filled Material Icons fonts, add
`node_modules/@fssrepository/myscoutee-components/styles/fonts.css` to the
application's `angular.json` global `styles` array. Replace existing Roboto and
Material Icons stylesheet entries rather than loading both copies.

The package includes the original WOFF/WOFF2 files, character subsets and license
notices. Angular emits the fonts as separate local media files referenced by CSS;
the browser loads them from the application's own server without a font CDN.
Importing Angular components alone does not load these optional font styles.

## Documentation

| Document | Link |
| --- | --- |
| Component catalogue, setup, examples, styles and release workflow | [PDF](https://github.com/fssrepository/myscoutee-components/blob/master/guides/manuals/MyScoutee_Components_Guide_EN.pdf) |
| Editable guide and PDF regeneration | [HTML](guides/manuals/components-guide-en.html) · [Instructions](guides/manuals/README.md) |
| Public API | [Angular](packages/angular.ts) · [React](packages/react/src/index.ts) |
| Changes | [Changelog](CHANGELOG.md) · [1.4.6 release notes](releases/v1.4.6.md) |
| Complete application foundation | [MyScoutee Template](https://github.com/fssrepository/myscoutee-template) |

## Angular dialog modes

`DialogComponent` renders three configurations through its `dialog` input:

| `mode` | Input and behavior |
| --- | --- |
| `confirmation` (default) | Omit `dialog` on the single global `DialogStore` host. Bind a `DialogLocalConfig` for local confirmation and pass `null` while closed. |
| `tour` | `TourDialogConfig`: ready steps, sections and labels, surface/field resolution options, and navigation callbacks. Follows moving targets and popup transitions. |
| `explanation` | `ExplanationDialogConfig`: ready popup text and sections with HTML, icons and layout metadata, plus a close action. |

The tour and explanation renderers load when their mode is first requested.
The application owns content loading, translation, preferences and persistence.
Editor, version and audit DTOs stay in the application; the package exposes only
display contracts. `GUIDE_CONTEXT` optionally connects popup context registration
and SmartList coordination to the host's state, with an inert default.

Confirmation text is prepared by `DialogStore` through `DIALOG_TEXT` (identity
by default). An application can provide its existing translator there; signal
reads in that callback keep the prepared text current. The dialog renderers
receive ready text and do not invoke a translation service.

The PDF catalogue describes the earlier 1.4.0 API. The mode configuration above
and the current public exports describe the 1.5.0 dialog API; application-owned
`ExplanationGuideService` and editor DTOs are no longer package exports.

## Development

```sh
npm ci
npm run build:matrix
npm test
npm run pack:matrix
```

The two workspaces live in `packages/angular` and `packages/react`.
Both consume framework-independent TypeScript, tests and Sass from
`packages/common`. The Angular entry files sit directly inside `packages/`
so ng-packagr can compile the shared code inside the same source root.

The root npm lockfile covers both workspaces. Use `npm test -w packages/react` or
`npm test -w packages/angular` for one suite. The matrix writes checked archives to
`build/packages/{angular,react}`. Tagged releases publish both after both pass.
The root `build` and `prepare:release` scripts retain the Angular workflow.

For local checks, choose `test:ui` for one framework's components or
`test:shared` for the common TypeScript suite on that framework. For example,
run `npm run test:ui -w packages/angular` or
`npm run test:shared -w packages/react`. These commands print results to the
console and preserve the full Sonar reports.

React uses the shared TypeScript date, list and scheduling code and compiles
the shared Sass at build time. Its package includes the JavaScript, declarations,
CSS and fonts. It runs without Angular.

Keep generic specs in their workspace. Run one compiler per target and reuse a
running watcher. Each workspace writes its Sonar test report to
`test-results/sonar.xml` with repository-relative paths. For both workspaces' coverage reports run

```sh
npm run test:coverage
../myscoutee-sonarqube/run.sh . scan components
```

Both coverage reports include the code each renderer exercises in
`packages/common/src`. Sonar combines those hits by file. Execution totals
include each run of the shared specs. Keep cross-framework fixtures in
`packages/common/testing` so both integration suites can exercise identical
inputs, as in the SmartList paging tests.

See [Contributing](CONTRIBUTING.md) for focused changes.

## License and credit

Original code and documentation: [CC BY 4.0](LICENSE). When sharing, credit
**MyScoutee (fssrepository)**, link to the source and license, retain notices
and indicate changes. Copyright © 2026, fssrepository.
Use your own product name and logo; MyScoutee artwork follows [BRANDING.md](BRANDING.md).
