# GrammatikGym

A free, offline-first mobile app for learning and practising German grammar through interactive
exercises and games. Android compatibility is a product requirement. During development, manual
testing is done on a physical iPhone.

The project now has its navigation foundation ([F002](docs/features/F002.md)), design tokens
([F003](docs/features/F003.md)), local SQLite storage ([F004](docs/features/F004.md)), user
preferences ([F005](docs/features/F005.md)), versioned offline learning-content import
([F006](docs/features/F006.md)) and an A1 grammar curriculum ([F007](docs/features/F007.md)): Home,
Learn, Practice and Progress tabs, plus Settings for learning level, daily training duration and
learning focus. Learn lists the A1 grammar skills by group with their learning objectives. The app
imports its bundled content catalogue on first launch and after content-version updates. There are no
lessons or exercises yet.
[F001](docs/features/F001.md) remains the historical record of the technical foundation.

## Requirements

| Tool             | Supported range         | Tested with                       |
| ---------------- | ----------------------- | --------------------------------- |
| Node.js          | `^22.13.0` or `^24.3.0` | 24.19.0                           |
| npm              | `10.9.0` or newer       | 10.9.0, 12.0.2                    |
| Git              | any recent version      | 2.55.0                            |
| Expo Go (iPhone) | a build for Expo SDK 58 | physical iPhone, 28 December 2026 |

The ranges are also declared in the `engines` field of `package.json`. Node.js 22 falls within the
range that the dependencies declare, but has not been tested.

Physical Android testing with Expo Go is deferred until release preparation.

## Installation

```sh
git clone https://github.com/Bhavesh-Nandurdikar/GrammatikGym.git
cd GrammatikGym
npm ci
```

`npm ci` installs exactly what `package-lock.json` records. npm 12 reports that it blocked the install
script of `@parcel/watcher`. The checks and the development server work without it.

Do not use `--force` or `--legacy-peer-deps` to get past a dependency conflict.

## Run on an iPhone

This is the development testing path.

1. Install **Expo Go** from the App Store. It must support Expo SDK 58. If the store version is newer,
   get the SDK 58 build from [expo.dev/go](https://expo.dev/go).
2. Sign in to the same Expo account in Expo Go and in the terminal with `npx expo login`. A physical
   iPhone requires this.
3. Run `npm start`. If Windows Firewall asks, allow Node.js on private networks.
4. In Expo Go, scan the QR code shown in the terminal.

You should see the **GrammatikGym** header, the **Home** placeholder, and bottom tabs for Home, Learn,
Practice and Progress. Learn shows the current level and 12 collapsed grammar groups that expand to
their skills. The Settings icon is in the header. Settings shows the current learning level
and lets you change daily training duration and learning focus. The app opens a local SQLite database
on launch and imports bundled learning content when the installed content version is behind. If that
initialization fails, a Retry screen appears instead of navigation.

If the phone cannot connect, try `npx expo start --tunnel`.

## Android

Android remains a target platform. Physical Android testing is deferred until release preparation.
Do not treat a successful iPhone check, or a successful Android bundle export, as Android device
acceptance.

When that testing starts, install Expo Go for SDK 58 and use the same QR code workflow. `npm run android`
opens the app on a USB device or emulator and needs the Android SDK and `adb`.

## Commands

| Command                | Purpose                                        |
| ---------------------- | ---------------------------------------------- |
| `npm start`            | Start the Expo development server              |
| `npm run android`      | Start the server and open on an Android device |
| `npm run check`        | Type check, lint, format check and tests       |
| `npm run typecheck`    | Type check with TypeScript                     |
| `npm run lint`         | Lint with ESLint (warnings fail)               |
| `npm run format`       | Format files with Prettier                     |
| `npm run format:check` | Check formatting without changing files        |
| `npm test`             | Run Jest tests                                 |

To check dependencies against the Expo SDK:

```sh
npx expo install --check
npx expo-doctor
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md), including known limitations
- [Privacy](docs/PRIVACY.md)
- [Development rules](AGENTS.md)
- [F001 requirements and acceptance status](docs/features/F001.md)
- [F002 requirements and acceptance status](docs/features/F002.md)
- [F003 requirements and acceptance status](docs/features/F003.md)
- [F004 requirements and acceptance status](docs/features/F004.md)
- [F005 requirements and acceptance status](docs/features/F005.md)
- [F006 requirements and acceptance status](docs/features/F006.md)
- [F007 requirements and acceptance status](docs/features/F007.md)
