# Changelog

## Unreleased

Angular and React now have separate workspaces, public entry points and test
suites. Both packages retain the same npm name. Pin the version with an
`-angular` suffix for Angular 22 or `-react` for React 19. The React package exposes native controls,
dialogs, forms, media, cards and SmartList with calendar views. See the
[installation and build instructions](README.md).

Menu buttons share the same trigger presentation for local and outlet
panels. Supply a drag position to enable dragging a floating launcher.
Long press activates dragging after 350 ms. Remove `draggable` and
`dragActivationDelayMs`.

Use `badge` and `statusBadge` objects on text cards. Each has a label
and optional icon, tone, accessible label and guide field. The primary
badge also supports position and interaction. Use `selection` for the
selected, read-only and disabled states. For rating cards choose one
badge action (`click`, `menu` or `none`). Omit payment menu actions to
show a payment card without a menu.

Tour visibility is reported by `visibleChange` once the card is ready.
Remove the `visible` input from the tour model. Pass a null prompt model
to hide a prompt. Set `icon.kind` to `image` or `material`.

Bind a local confirmation directly to `dialog`, using `onCancel` and
`onConfirm` for its callbacks. Render it while open or pass `null`.
Omit `dialog` on the single global host. Remove `visible` and `useStore`.

Progress uses a normalized SVG path length of 100. Remove `ringPerimeter`,
`perimeter`, `surfaceRadiusPx` and `autoProgress`. Loading bars and rings
animate when `position` is absent. Pass a number, including zero, for
controlled progress. Only the displayed copy value receives copy feedback.

Provide the live deployment name and logo once with `UI_BRANDING`. Remove
`[branding]` from the logo component and headers. The optional accessible
label remains separate from the deployment name.

Pass accordion badges through `item.badges`, set `labelSize` on the model
and control expanded items with `item.open`. Remove the unused `multi`
flag. Action menus use the containing list's `menuItemSelect` or the
surrounding menu outlet's `itemSelect`. Put row context on each action.

Use `presentation="compact"` for compact slots. A single compact slot sizes
itself to its container. Omit the old `compact` and `autoSize` inputs.

Use `presentation` for image carousels. The default is `slots`. Use `editor`
for a selected image preview, `slideshow` for viewing, and `cover` for the
gallery launcher. Supply the entire image array and its capacity in
`slotCount`. The cover displays one image and counts the entire gallery.
Remove `expandable`, `galleryCapacity`, `galleryImageCount`, `previewMode`
and `slideshow` bindings. FormFlow also uses `presentation` for gallery
covers and editors.

Calendar and timeline pages share the `app-smart-list-page-card` selector.

SmartList accepts one `loadPage` callback. Use `query.view` inside it for
view-dependent loading. Pass live view, sort, direction, filters and grouping
through `[query]`. Static defaults remain in the list configuration.

Set `[presentation]` on SmartList to switch between list and fullscreen.
Use `defaultView` for the initial view. Replace `views` with a single
`pageSize` or sizes by mode such as `{ list: 20, week: 14, month: 42 }`.
The first request can still use `initialPageSize`. Each list starts with
one request, so remove `initialPageCount`.

Image cards take one `[card]` with the image, text, label, media actions and
optional menu. Use `card.menu` on image cards and `[menu]` on text cards.
Both accept `items`, `id`, `title`, `trigger` and `context`. An image card
can also set `menu.position`. Move the text card palette and counter into
`menu.trigger`. A menu without items shows no trigger.

Use `@include ui.mobile` from the styles entry and `isMobileViewport()` or
`MOBILE_VIEWPORT_QUERY` from foundation. Mobile applies through 760 CSS pixels.
Menus no longer take `mobileBreakpointPx`. Multi-image pages show one slot on
mobile and four on desktop. Slideshows still show one image per page.

Single rows emit `menuRequest` with `context.card` on each action. Text cards
use `menuId` and the nearest outlet. Handle selection once per list or popup.
Remove the former shared-menu switches and per-card selection handlers.

FormFlow date controls read metadata from `config.model.meta`. Use
`precision: 'minute'` for a date with time and `mode: 'time'` for a clock
field. Remove the former `time` flag and `time.enabled`. Set
`timeOpenOnClick: false` to keep click-to-open disabled.
Open menus retain their animation when switching between desktop and mobile.

Send InfoCard and PaymentCard actions to the owning list with
`(menuRequest)="openMenu($event)"` and handle `menuItemSelect` on SmartList.
Use `event.context.item` for the payment card. InfoCard's `menuAction` still
handles overlay and footer buttons. Pass the live `triggerElement` on menu
requests so scrolling can update the anchor. The outlet reads its `menu`
and `items` inputs as signals and shares one measurement across the panel
and host bindings.

Use `model.groups` for grouped menu items, including branches, popup controls
and detached triggers. Move `model.nodes`, top-level `groups` and Angular
`[groups]` bindings to this field. Direct `items` still supplies flat actions.
The summary, counter and guide helpers no longer accept separate fallback
groups. Pass the selected value to `appMenuModelSummary(model, { value })`
and define the identity key once on the model.

FormFlow now uses the same item identity and traversal as the menu. Object
selections resolve to the same live labels in the trigger and the form summary.
Guide inventory includes children of distinct branches sharing a guide ID.

## 1.5.0 — 2026-10-24

Keep the tour highlight's base glow continuously visible and pulse only an
additional glow layer. Preserve its 1.8-second rhythm, target geometry and
reduced motion without animating box-shadow. Three uninterrupted cycles retain
the base glow and animation timeline, with no jump at the cycle boundary or
ongoing paint events in the compiled-CSS browser fixture.

Share menu palette styles between full menus and detached triggers, preserving
their selector specificity and keeping the styles available while either
renderer remains mounted. Remove overwritten declarations, merge identical
mobile panel rules and exclude panel-only styles from detached triggers.
Release preparation checks that the packaged startup graph includes the palette
stylesheet once when both renderers are used.

Hide InfoCard and ImageCard image loaders outside the loading state so their
invisible spinners stop animating after success or failure. This is an explicitly
requested reissue of 1.5.0; consumers refresh their locked artifact integrity.

Package the existing Roboto 300/400/500 and filled Material Icons WOFF/WOFF2
assets with their original license notices. Expose an optional
`styles/fonts.css` entry so applications can serve the fonts locally as separate
media files without embedding their bytes in JavaScript or CSS bundles.

Unify confirmation, tour and explanation under the configured DialogComponent.
Keep tracking and section rendering generic, with lazy tour/explanation renderers.
Prepare confirmation text in DialogStore; applications own translation, content
loading, preferences, persistence and editor DTOs. Replace the package's guide
service with the minimal optional popup/list context binding. Preserve target
tracking, popup continuation and navigation through focused component tests.

Declare foundation runtime exports explicitly in the root and core entry points
so standalone esbuild consumers initialize the same public values as native ESM
consumers. Release preparation now checks both packaged entry points with the
standalone bundler before publication. Angular 22.2 peers remain required.

## 1.4.6 — MSC-127

Publish secondary entry points for foundation, core, cards, date and forms while
retaining root exports. Keep menu-trigger styling independent of panel styles and
skip redundant observation of already loaded retained images. Consolidate shared
menu, popup, card, route and indicator implementations; rating frame bindings use
the existing article element without adding DOM nodes. Associate native form and
upload controls with accessible labels, preserve index-aware list predicates and
correct counter typography overwritten by a font shorthand. Add focused LCOV
reporting and source-owned Sonar configuration. Applications consume this release
as an exact npm dependency instead of building a source submodule.

## 1.4.5 — MSC-126

Use semantic keys for shared date/accordion captions, preserve content identities,
correct landing wordmark/heading accessibility and prioritize the selected image
through the existing image loader. Consumer application catalogs provide the keys.

## 1.4.1 — 2026-10-17

Keep FormFlow labels and actions aligned with field navigation, preserve shared
rate labels, constrain image-editor widths and reposition avatar edit/completion
controls so the profile image remains visible. Existing focused regressions cover
form navigation and rate-label fallback.

## 1.4.0 — 2026-10-12

Retain the qualified deployment-brand font styling and configurable header text
spacing used by the applications. Move the complete component catalogue to the
branded PDF guide and shorten the README. No public API changes.

## 0.1.1 — 2026-10-10

Fix built-in route controls missing from FormFlow when a consumer registers its
own controls. Preserve consumer overrides and route value propagation.

## 0.1.0 — 2026-10-10

First extracted Angular UI release. Includes configurable menus, forms and inputs,
list/card/calendar views, media components, overlays, guide and translation contracts,
shared helpers and Sass modules. Distributed through GitHub Packages and a versioned
Git submodule. See [release notes](https://github.com/fssrepository/myscoutee-components/releases/tag/v0.1.0) for artifacts and verification.
