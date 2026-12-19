# ADR 0006: No certificate pinning in the phone app

- **Status:** Accepted
- **Date:** 2026-12-18
- **Deciders:** project owner (proposed by the build of MB11; the owner may reverse it)
- **Design doc:** items MB11 and R02 ("UI · To-do"), assumption A-MB11

## Context

The phone app (`apps/client`, one Expo codebase, [ADR 0001](0001-one-react-native-codebase.md)) talks only to the BFF
through Kong over HTTPS. Certificate (or public-key) pinning would make the app refuse a server whose certificate does
not match one baked into the build, so an attacker with a certificate from a trusted authority, or a certificate
installed on the device, could not read the traffic. The question for MB11 is whether to pin.

What the phone already has: TLS to the BFF with the platform's trust store; sign-in by OAuth 2.0 authorization code with
PKCE in the system browser (G10), so the password never passes through the app; an access token that lives ten minutes
and only in memory; a rotating refresh token in the keystore (Keychain, Keystore) that identity ends for the whole
session when a spent one is replayed (D10); tokens never written to AsyncStorage (a test fails if they are); screenshots
blocked and an app-switcher cover on screens with tax data (MB11, R02); no personal data in the device log.

What pinning costs here:

- **Expo has no pinning in the managed workflow.** It needs a native module (a config plugin and a development build, or
  `react-native-ssl-pinning`/TrustKit), written for fetch only. The app also calls the system browser (not pinned) and
  the Expo push service (not ours to pin), and the web build cannot pin at all.
- **Certificates rotate.** Pinned leaf certificates break every app in the field at the rotation; pinning the public key
  or an intermediate lowers that risk but needs a backup pin and a calendar. An app that is out of date and pinned cannot
  even reach the update check (PV16): the 426 answer comes over the same connection.
- **Environments differ.** Local development and the local-VM cluster use a local certificate authority
  (`deploy/k8s/local-ca.crt`); staging and prod will use another. Pins would be per build profile (R01) and an easy
  source of "works on my phone only" faults.
- **What it protects against is narrow.** It matters when the device trusts a hostile authority, which needs the person
  to install one (a managed device, or malware with that right). Such a device can also read the screen and the keystore
  of a running app, so pinning does not make that case safe.

## Decision

**No certificate pinning in the phone app for now.** Protection rests on:

1. TLS 1.2 or later with the platform trust store, HSTS at Kong, and no cleartext traffic in release builds (to be checked
   in the build profiles of R01/MB10).
2. Short-lived access tokens in memory, a rotating refresh token in the keystore, replay detection that ends the session.
3. Nothing in the app that a network observer could use alone: no password in the app, no long-lived secret in a request.
4. The device-side measures of MB11 and R02 (secure store only, capture blocking, privacy cover, scrubbed device log,
   optional biometric lock).

## Revisit when any of these happens

- The app is used for something where a network attacker with a rogue authority is a realistic threat, for example
  a regulator or a bank integration requiring it, or payment data in the app.
- Expo's managed workflow offers pinning without a custom native module, or a native module is added for another
  reason (then pinning the public key of the issuing CA, with a backup pin, costs little).
- A security review or penetration test (phase Q) shows a path where a user-installed authority is part of a real attack.

If pinned later: pin the public key hash of two keys (the current and the next), never the leaf certificate; read the
pins from the build profile; let the update check (426) use a path that survives a failed pin; and keep the pin list in
one file with a test that fails thirty days before the earliest expiry.

## Consequences

- A person who installs a hostile certificate authority on their own phone can be read by whoever controls it; the
  tokens they would see expire in ten minutes, and the refresh token cannot be used twice without ending the session.
- No native module, no extra build profile and no rotation calendar to keep.
- The decision is cheap to reverse: the HTTP client is one class (`Api`), and pinning would sit behind it.

## Alternatives considered

| Alternative                                         | Why not now                                                                                         |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Pin the leaf certificate                            | Breaks every installed app at each rotation; needs a forced update that the pinned app cannot fetch |
| Pin the public key of the issuing CA, with a backup | Better, but needs a native module and a development build, and covers fetch only                    |
| Trust-on-first-use of the server key                | Weak against the attacker pinning is meant to stop (the first connection), and complex to recover   |
| Network security config on Android only             | Does not cover iOS; the two platforms would differ in what they protect                             |
