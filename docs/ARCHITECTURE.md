# Architecture

## Stack

React Native 0.88 on Expo SDK 58, TypeScript 6 in strict mode, ESLint, Prettier and Jest. Navigation
uses React Navigation. Android is the first target platform. There is no backend.

## Current structure

```text
App.tsx                 root component
index.ts                registers App with Expo
app.json                Expo configuration
assets/                 app icons and the bundled Ionicons font
src/navigation/         React Navigation stacks and tabs
src/screens/            one component per screen
src/components/         shared header, screen layout, sliders, grammar groups and database error state
src/domain/             preference and curriculum types, validation and training-plan allocation
src/content/            bundled learning-content catalogue, loader and validation
src/storage/            local SQLite connection, inspection, migrations, content import, curriculum
                        and preferences
src/theme/              application, learning and feedback colours, spacing and typography
__tests__/              tests for the root component, theme, content, storage and preferences
docs/                   architecture, privacy and feature documents
```

`App.tsx` loads the local icon font, initializes the local SQLite database and renders the root
navigator after both have settled. Font loading and database initialization start concurrently.
Navigation configuration stays in `src/navigation/`. Home, Practice and Progress remain placeholders.
Learn is the curriculum browser. Settings is the preferences screen. Screens do not contain
navigation setup or SQL.

## Navigation

The root navigator is a native stack:

- `Main` renders the bottom tab navigator and is the initial route.
- `Settings` is pushed above the tabs, so the tab bar is hidden while Settings is open.

The tab navigator contains Home, Learn, Practice and Progress, in that order. Home is the default tab.
Re-selecting the active tab does not push another screen. Returning from Settings pops the stack and
restores the previously selected tab because the tab navigator stays mounted.

Android system back is configured explicitly:

- On Settings, the root stack pops back to the previous tab.
- On Learn, Practice or Progress, the tab navigator `backBehavior` is `firstRoute`, so back returns to
  Home.
- Predictive back stays disabled in `app.json`, which React Navigation currently requires.

Shared layout lives in `AppScreen` and `AppHeader`. Tab screens show the GrammatikGym header and a
Settings button. Settings shows the same header with a Back button. Safe-area insets keep content
clear of the status bar, notches and system navigation areas.

Navigation icons use Ionicons. The `Ionicons.ttf` file is stored in `assets/fonts/` and loaded from
the app bundle. Icon rendering does not fetch fonts from the network. The font is Ionicons 8.0.13,
licensed under MIT; the notice is in `assets/fonts/Ionicons.LICENSE.txt`. These icons are functional
navigation controls. The design system does not add decorative icons.

## Design system

Visual constants live in `src/theme/` and depend on nothing else in `src/`.

Application colours are defined once in `src/theme/colors.ts`: white canvas, warm beige, light sage,
walnut brown, primary text, secondary text and a subtle border. Beige and sage are selective surface
colours. The current screens stay on the white canvas. Walnut is used for primary interactive
elements such as header actions and the active tab.

Educational colours are separate in `src/theme/learningColors.ts`. Masculine, feminine, neuter and
plural each have a background and foreground. Those tokens represent gender and number, not article
words, and they remain provisional until the relevant learning feature is implemented. Success, error
and warning tokens live in `src/theme/feedbackColors.ts` and are not grammatical colours. Colour is
never the only way information is communicated.

Typography tokens cover headings, body text, labels and captions, plus the existing app title and tab
label. The app uses native system fonts and leaves system font scaling enabled. Spacing, radius,
border-width and the 48×48 touch-target minimum are also theme tokens. Enabling font scaling does not
by itself prove that a layout remains readable at larger accessibility text sizes; that remains a
manual device check.

## Local database

`src/storage/` owns persistence. Screens and navigation do not open SQLite. The production file is
`grammatikgym.db` in Expo’s default private sandbox directory.

Initialization opens one connection, inspects schema and installed content with read-only queries,
and only then enables WAL and foreign keys. Concurrent initialization calls share one promise. The
connection is published to the rest of the app only after every pending migration and any required
content import succeed. A failed initialization closes the connection, clears cached state and keeps
the database file. Retry can open it again. The app does not delete or reset the database to recover
from an error.

`schema_migrations` is the canonical schema history. Each migration runs in a transaction that also
records `version`, `name` and `applied_at`. Completed migrations are not executed again. An
unrecognised, inconsistent or newer database fails safely and is left unchanged. `PRAGMA user_version`
is not used.

Schema version 2 adds a singleton `user_preferences` row for CEFR level, nullable daily training
duration and the three learning-focus weights, stored as percentages that total 100 after
normalisation. Schema version 3 rebuilds that table so duration and focus weights must be SQLite
integers. Preference reads and writes use parameterised SQL. Invalid or
missing preference data is not replaced with defaults.

Schema version 4 permanently introduces empty `content_state` and `content_items` tables. That
introduction version is independent of the minimum schema required by a later bundled content
release. A schema-4 database can therefore migrate to a newer schema when incoming content requires
it. Migration 004 does not seed curriculum rows. `content_items` is the permanent identity registry for learning content: stable identifiers,
area, catalogue title, active or retired status, and the content version that last changed the
record. Later typed curriculum tables must reference these identifiers and store only type-specific
fields. They must not copy identity, area or status, and they must not introduce a second curriculum
store.

Schema version 5 adds the typed grammar tables `grammar_groups`, `grammar_skills` and
`grammar_skill_prerequisites`. Groups and skills are both `content_items` records, and the typed
tables hold only order, group, CEFR level, objective and prerequisites. Two permanent constants record
this history and never increase: `GRAMMAR_TABLES_SCHEMA_VERSION` (5) and
`GRAMMAR_DETAILS_CONTENT_VERSION` (2), the first content release that fills the tables. Both are
independent of the minimum schema that a later content release requires. The rule that each grammar
record is a group or a skill belongs to the catalogue validator, not the schema, so a later grammar
type can add its own table.

Installed grammar data is checked with read-only SQL and without loading the catalogue. The grammar
tables must be empty until content version 2 is imported, and complete and consistent from then on.
Inconsistent data fails as unsupported before WAL or migrations and is not repaired automatically. The
same check runs before an import commits. It cannot detect a skill whose registry and typed rows were
both removed, a single missing prerequisite link or altered text.

Learning content is imported from `src/content/catalog.json` after schema migrations and
before the connection is published. The catalogue is loaded lazily, and only when an import is required. Import is transactional and skipped when the installed content version already
matches the bundled version. The import transaction rechecks the installed version, rejects
downgrades and leaves timestamps unchanged for same-version imports. Unchanged-version startup does
not load the catalogue. A content upgrade applies the current snapshot, including skipped versions.
The catalogue is validated before any content write. Migrations and import are separate transactions, so
a completed migration can remain after a failed import, and Retry finishes the import. An import cannot
drop installed grammar details or turn one grammar type into another.
Corrections keep the same identifier. Retirement marks a record retired and does not delete it.
Read-only inspection rejects unsupported newer content and inconsistent schema history versus
content-table presence before WAL or migrations. Curriculum rows without content state fail safely
and are not silently reimported. The initialization generation is rechecked immediately before the
connection is published.

Learn reads the CEFR level from preferences and then the active skills for that level in one ordered
query. Expanded groups are component state, so they survive tab changes and are not stored. The
recommended sequence and prerequisites are stored but not shown. They never restrict access.

Settings loads preferences after the database is ready. Duration changes and Reset to balanced persist
immediately. Focus sliders show training percentages that total 100 and persist when sliding
completes. Existing stored weights are normalised to those percentages on read. Writes
are serialised so rapid changes keep their order. Leaving Settings uses `usePreventRemove` and saves
the latest local values first. Pending writes are waited for before Settings loads again. A failed
save offers Retry and Discard unsaved changes so the user is not trapped on Settings. Discard
restores the latest successfully persisted values.

Application version, database schema version and learning-content version are independent. Content
updates use stable identifiers, transactional import and skipped-version upgrades, and must not
overwrite user preferences or later progress. Every bundled content change requires a content-version
increment.

## Planned structure

`src/domain/`, `src/storage/` and `src/content/` now exist. Create each remaining directory under
`src/` when the first feature needs it.

| Directory     | Contents                                                           | May depend on         |
| ------------- | ------------------------------------------------------------------ | --------------------- |
| `screens/`    | Screen composition                                                 | everything below      |
| `components/` | Reusable presentation components                                   | `domain/` types       |
| `navigation/` | Route configuration and navigators                                 | `screens/`            |
| `theme/`      | Application, learning and feedback colours, spacing and typography | nothing               |
| `state/`      | Application state (Zustand, when needed)                           | `domain/`, `storage/` |
| `storage/`    | Device persistence (SQLite)                                        | `domain/`             |
| `content/`    | Bundled JSON learning content and loaders                          | `domain/`             |
| `domain/`     | Business logic and types, no React or Expo                         | nothing               |

React Native Reanimated and Zustand are added only when a feature requires them.

## Offline-first

Learning content ships inside the app and progress is stored on the device. A new feature must not
assume a network connection. The development server used with Expo Go does need one, which is a
property of the development workflow and not of the app. Navigation, including icons and fonts, and
local database initialization work offline.

Privacy principles and outstanding release tasks are in [PRIVACY.md](PRIVACY.md). Local storage is
not a claim of complete legal compliance. Operating-system backup may include the sandbox database;
native backup configuration remains a pre-release task.

## Known limitations

### ESLint is held at version 9

- ESLint 9 [reached end of life](https://eslint.org/version-support/) on 6 August 2026 and receives no
  further fixes. npm prints a deprecation warning when installing it.
- `eslint-config-expo` 58 bundles `eslint-plugin-react` 7.37.5 and `eslint-plugin-import` 2.32.0,
  which do not support ESLint 10. With ESLint 10, linting crashes while loading
  `react/display-name` ([expo/expo#46717](https://github.com/expo/expo/issues/46717)).
- ESLint is a development tool and is not part of the app bundle.

**Upgrade when:** both plugins and `eslint-config-expo` declare ESLint 10 support. Check this at each
Expo SDK upgrade. Then upgrade `eslint`, confirm that `npm run lint` passes and remove this section.

### TypeScript is held at version 6

`typescript-eslint`, which the Expo lint configuration uses, supports TypeScript below 6.1. The Expo
SDK 58 template also pins TypeScript 6.0.

### Dependency audit findings

As of 28 December 2026, `npm audit` reports 24 findings (20 moderate, 4 high) in transitive packages.
`npm audit --omit=dev` reports 3 moderate findings, from `minimatch` under `expo`. The only fix npm
offers for those is a breaking downgrade to Expo 52, so it has not been applied. Review the findings at
each Expo SDK upgrade.

### Expo Go supports one SDK version per build

This project uses SDK 58 and SDK 59 is in beta. After SDK 59 is released, the Google Play version of
Expo Go is expected to stop opening this project. Install the SDK 58 build from
[expo.dev/go](https://expo.dev/go), or upgrade the SDK as separate work.

### Release settings are not defined

`app.json` has no Android application ID. Choose it before the first native or store build, because it
cannot change after publication.
