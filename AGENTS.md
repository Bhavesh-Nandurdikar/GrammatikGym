# GrammatikGym development rules

Rules for everyone working in this repository, including coding agents.

## Architecture principles

- Offline-first: core features must work without a network connection.
- No backend or external API unless an approved feature requires one.
- Keep business logic out of presentation components.
- Keep UI components, learning content, storage and application state separate.
- Add a dependency, directory or abstraction only when a feature needs it.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for where code belongs.

## Privacy principles

- Keep user learning data on the device. Do not add accounts, analytics, telemetry, tracking,
  advertising SDKs, backends or cloud synchronisation.
- Do not log user learning data.
- Request permissions and legal consent only when a specific feature requires them.
- Store only data required by approved functionality.
- Keep production learning operations independent of network access.
- Review new dependencies for network, identity or telemetry behaviour.
- Local storage is not a claim of complete legal compliance. See [docs/PRIVACY.md](docs/PRIVACY.md).

## Performance and storage principles

- Keep database initialization small and asynchronous. Do not block the UI thread.
- Do not load complete datasets into memory unnecessarily.
- Do not duplicate learning content, add unused indexes or caches, or keep persistent debug logs.
- Do not store large binary media inside SQLite.
- Future data-management strategies must not silently delete useful learning data.
- Measure database size and initialization cost when storage behaviour changes.

## Versioning principles

- Keep application version, database schema version and learning-content version independent.
- Distribute future vocabulary, grammar and exercise updates through normal application updates.
- Do not reset or overwrite user learning progress when content or schema versions change.
- Use stable content identifiers. User progress must reference those identifiers.
- Keep content identifiers immutable, even when titles or other learning content are corrected.
- Apply content updates in a transaction.
- Support skipped schema and content versions when an installation jumps across app releases.
- Keep curriculum data separate from user-generated learning data.
- Increment the learning-content version for every bundled content change. Unchanged versions are
  not reimported.
- Validate the bundled catalogue with `npm test` before publishing a content update.

## Design principles

- Intentional minimalism is a core design principle.
- Do not use decorative card numbers, unnecessary badges, emojis, symbols or icons.
- Every visual element must serve a functional or educational purpose.
- Avoid redundant headings, explanatory text and labels.
- Use cards only when they meaningfully group related information.
- Prefer whitespace and typography over excessive borders, shadows and decorations.
- Preserve a neutral canvas so learning colours remain prominent.
- Colour must have consistent semantic meaning.
- Keep existing functional navigation icons. Do not add decorative icons.

## Coding standards

- TypeScript in strict mode. Do not use `any` or `@ts-ignore` to silence errors.
- Function components with named exports. `App.tsx` keeps a default export for the entry point.
- Define styles with `StyleSheet.create`.
- Prettier decides formatting. Files use LF line endings.
- Test behaviour that users can observe, such as visible text and roles.

## Dependencies

- Expo SDK 58. Read the [versioned documentation](https://docs.expo.dev/versions/v58.0.0/) before
  using an Expo API.
- Add runtime packages with `npx expo install` so that versions match the SDK.
- Never use `--force` or `--legacy-peer-deps`, or bypass a peer dependency conflict, without approval.
- Commit `package-lock.json` with every dependency change.
- After a dependency change, run `npx expo install --check` and `npx expo-doctor`.

## Workflow

- Work on a `feature/<ID>` branch. Do not commit feature work to `main`.
- Do not merge into `main` without the project owner's approval.
- Describe each feature in `docs/features/<ID>.md` with its acceptance criteria.
- Run `npm run check` before every commit.
- Never commit credentials, keys or `.env` files.

## Testing strategy

- During development, manual testing uses a physical iPhone with Expo Go.
- Android compatibility remains a product requirement.
- Physical Android testing is deferred until release preparation. Record it as deferred, not passed.
- Keep the automated Android bundle check. It does not replace device testing.

## Acceptance

- Automated checks and manual device testing are separate results. Report them separately.
- A passing test or a successful bundle does not show that a screen works on a device.
- Mark a manual criterion as passed only after the project owner has verified it on the platform named
  in the testing strategy.
- Do not mark physical Android testing as passed while it is deferred.
