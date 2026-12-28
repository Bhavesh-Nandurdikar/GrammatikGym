# GrammatikGym

A free, offline-first mobile app for learning and practising German grammar through interactive
exercises and games. Android is the first target platform.

The project is at its technical foundation stage ([F001](docs/features/F001.md)): the app shows a
placeholder screen with its name. There are no lessons, exercises or storage yet.

## Requirements

| Tool            | Supported range         | Tested with    |
| --------------- | ----------------------- | -------------- |
| Node.js         | `^22.13.0` or `^24.3.0` | 24.19.0        |
| npm             | `10.9.0` or newer       | 10.9.0, 12.0.2 |
| Git             | any recent version      | 2.55.0         |
| Expo Go (phone) | a build for Expo SDK 58 | not yet tested |

The ranges are also declared in the `engines` field of `package.json`. Node.js 22 falls within the
range that the dependencies declare, but has not been tested.

## Installation

```sh
git clone https://github.com/Bhavesh-Nandurdikar/GrammatikGym.git
cd GrammatikGym
git switch feature/F001   # only until F001 is merged into main
npm ci
```

`npm ci` installs exactly what `package-lock.json` records. npm 12 reports that it blocked the install
script of `@parcel/watcher`. The checks and the development server work without it.

Do not use `--force` or `--legacy-peer-deps` to get past a dependency conflict.

## Run on an Android phone

1. Install **Expo Go** from Google Play. It must support Expo SDK 58. If the store version is newer,
   get the SDK 58 build from [expo.dev/go](https://expo.dev/go).
2. Connect the phone and the computer to the same Wi-Fi network.
3. Run `npm start`. If Windows Firewall asks, allow Node.js on private networks.
4. In Expo Go, scan the QR code shown in the terminal.

You should see **GrammatikGym** centred on a white screen.

If the phone cannot connect, try `npx expo start --tunnel`.

`npm run android` opens the app on a USB device or emulator and needs the Android SDK and `adb`. You
do not need it for the QR code workflow above.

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
- [Development rules](AGENTS.md)
- [F001 requirements and acceptance status](docs/features/F001.md)
