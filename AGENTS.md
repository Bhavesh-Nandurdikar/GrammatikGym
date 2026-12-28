# GrammatikGym development rules

Rules for everyone working in this repository, including coding agents.

## Architecture principles

- Offline-first: core features must work without a network connection.
- No backend or external API unless an approved feature requires one.
- Keep business logic out of presentation components.
- Keep UI components, learning content, storage and application state separate.
- Add a dependency, directory or abstraction only when a feature needs it.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for where code belongs.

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

## Acceptance

- Automated checks and manual device testing are separate results. Report them separately.
- A passing test or a successful bundle does not show that a screen works on a device.
- Mark a manual criterion as passed only after the project owner has verified it on a physical device.
