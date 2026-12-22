# App Store and Play Store packaging

Blossom Payroll can be wrapped with Capacitor for iOS and Android. The production web app stays the source of truth. B2B Stripe billing remains on the web; do not add in-app purchase for employer subscriptions.

## Prerequisites

- Apple Developer and Google Play accounts
- Xcode and Android Studio
- `SESSION_SECRET`, `BANK_ENCRYPTION_KEY`, and `DATABASE_URL` on the hosted web app

## Setup

```bash
npm install
npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android @capacitor/geolocation
npx cap add ios
npx cap add android
```

Set `CAPACITOR_SERVER_URL` to the hosted HTTPS origin, then:

```bash
npx cap sync
npx cap open ios
npx cap open android
```

## Native permission copy

iOS `Info.plist`:

- `NSLocationWhenInUseUsageDescription`: Blossom Payroll uses your location only when you clock in or clock out, to confirm you are at the worksite. Pay stubs, the handbook, schedule, and policies stay available if you deny location.
- `NSFaceIDUsageDescription`: Blossom Payroll can use Face ID to unlock the app after you sign in.

Android:

- `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` with the same explanation in the permission rationale.
- Keep non-location screens usable when permission is denied.

## Push and biometrics

The wrapper is ready for `@capacitor/push-notifications` and `@capacitor/local-notifications`. Biometric unlock can be added with a native plugin after the first store build. Neither is required for the first submission.

## Store review checklist

- Privacy Policy: `/privacy`
- Terms of Service: `/terms`
- Location is requested only for clock punches
- Banking and payroll data stay encrypted and tenant-scoped
- Account deletion / company offboarding is handled by the employer or Super Admin retention flow
- Screenshots should show clock-in, pay stubs, and the location explanation
