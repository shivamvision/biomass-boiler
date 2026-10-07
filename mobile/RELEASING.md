# Releasing the app (iOS TestFlight and Android)

Builds run on Expo's cloud machines (EAS Build), so neither a Mac nor Android
Studio is needed. From a Windows PC the flow is `eas build` → `eas submit`.

| Platform | Testers | What you need |
| --- | --- | --- |
| **Android APK** | Anyone with the link | Nothing but an Expo account — the quickest way to get the app on a phone |
| **Android, Play internal testing** | Up to 100, via Play Store | Google Play Console account, 25 USD once |
| **iOS TestFlight** | Up to 100 internal / 10,000 external | Apple Developer Program, 99 USD a year |

## Before the first build

1. **Expo account** (free): <https://expo.dev/signup>.
2. For iOS: **Apple Developer Program** membership, active (99 USD/year). The
   Apple ID you use must be the Account Holder, Admin or App Manager.
3. **The API must be on https** with a certificate from a real CA (Let's Encrypt
   is fine). iOS blocks plain `http`, and a self-signed certificate fails too, so
   a build pointing at `http://192.168.x.x:8000` cannot sign in. See
   [`../deploy/DEPLOY-aaPanel.md`](../deploy/DEPLOY-aaPanel.md).
4. **Set the API URL**: in [`eas.json`](eas.json) replace
   `https://api.example.com` with the real origin in the `preview` and
   `production` profiles (no trailing slash, no `/api/v1`).
5. **Commit everything.** EAS uploads what git tracks; uncommitted files are
   left out unless you let the CLI include them when it asks.

## Android: an APK to install directly

The fastest route, and it needs no store account at all.

```bash
cd mobile
npx eas-cli login                 # Expo account
npx eas-cli init                  # once: creates the EAS project, writes extra.eas.projectId
npx eas-cli build --platform android --profile preview
```

EAS generates a keystore the first time (keep it; it is tied to the app id) and
prints a download link plus a QR code. Testers open the link on an Android
phone, allow "install unknown apps" for the browser when prompted, and install.
Builds stay downloadable for 30 days.

## Android: Google Play internal testing

For a Play Store install instead of a raw APK:

1. Create a Google Play Console account (25 USD once) and a new app there.
2. Create a Google service account key for uploads
   (<https://expo.fyi/creating-google-service-account>), save the JSON outside
   the repo, and point `submit.production.android.serviceAccountKeyPath` in
   [`eas.json`](eas.json) at it.
3. Build and submit:

```bash
npx eas-cli build --platform android --profile production   # .aab for Play
npx eas-cli submit --platform android --latest
```

4. In Play Console: **Testing → Internal testing** → create a release with the
   uploaded bundle → add testers by email → share the opt-in link.

Google requires the first upload of a new app to pass identity checks, and
Play's data safety form must be filled in before a release goes live.

## iOS: TestFlight

```bash
cd mobile
npx eas-cli login                 # Expo account (skip if already done)
npx eas-cli init                  # once, same as above
npx eas-cli build --platform ios --profile production
```

During the first build the CLI asks to sign in to Apple and then handles the
rest itself: it registers the bundle identifier `com.biomassboiler.field`,
creates the Distribution Certificate and provisioning profile, and offers to
create the App Store Connect app record. Answer yes to each. The build takes
roughly 15-30 minutes, mostly queueing; the CLI prints a link to watch it.

```bash
npx eas-cli submit --platform ios --latest
```

This uploads the finished build to App Store Connect. Processing there takes
another 5-15 minutes, and Apple emails you when it is ready.

## Hand it to iOS testers (internal)

1. <https://appstoreconnect.apple.com> → **Apps** → HERZ Energia → **TestFlight**.
2. **Internal Testing** → create a group → add people. They must already be
   members of your App Store Connect team (Users and Access), up to 100 people.
   Internal builds skip Apple's review.
3. Testers install **TestFlight** from the App Store, accept the invitation
   email, and update the app from there.

Each tester also needs an account in the system: create them in the admin panel
(Users → Create user) and give them the temporary password; the app forces a
change at first sign-in.

**External testers** (up to 10,000, by email or a public link) need Beta App
Review on the first build, plus a privacy policy URL and "What to Test" notes.
Expect about a day for that review.

## Later builds

```bash
npx eas-cli build --platform all --profile production --auto-submit
```

Build numbers increment automatically (`appVersionSource: "remote"`). Raise
`expo.version` in [`app.json`](app.json) (for example to `1.0.1`) when you want
a new user-visible version. `--platform all` builds iOS and Android together.

## Notes and gotchas

- **Export compliance**: `ITSAppUsesNonExemptEncryption: false` is already set,
  because the app only uses standard https. Without it Apple asks on every build.
- **Camera**: the scan screen's usage text is in `app.json` under the
  `expo-camera` plugin. Apple rejects builds whose permission text does not
  explain the use.
- **App icon**: `assets/images/icon.png` is generated from the logo in the
  design exports. Replace it with a proper 1024x1024 icon from the designer
  before any public release — it must have no transparency and no rounded
  corners.
- **App name**: "HERZ Energia" and the logo belong to HERZ. If the app is
  published from an account that is not theirs, get written permission; both
  Apple and Google reject apps that appear to impersonate a brand.
- **Android cleartext**: the app talks https only, so no `usesCleartextTraffic`
  exception is needed. A plain-http API fails on Android 9+ as well as on iOS.
- **Keystore and certificates** live in your Expo account. `npx eas-cli
  credentials` shows them; back them up before changing machines or accounts.
