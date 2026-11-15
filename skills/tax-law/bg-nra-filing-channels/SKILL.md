---
name: bg-nra-filing-channels
description: How a Bulgarian personal tax return reaches the NRA (НАП) — portal with ПИК or КЕП, authorised persons, paper — and what that means for our submission service. Use when designing or changing submission, accountant filing, or post-filing status.
---

# NRA filing channels

## Channels that exist

| Channel | Who | Authentication | Notes |
| --- | --- | --- | --- |
| NRA e-services portal (portal.nra.bg) | The taxpayer | ПИК (personal identification code, free, issued by the NRA) or КЕП (qualified electronic signature) or the state e-authentication system | The return is filled in an online form, pre-filled from March. Over 86% of 2026 returns came this way. |
| Portal, as authorised person | Accountant or other proxy | The proxy's own КЕП, after the taxpayer authorises them with the NRA (application + notification; may need confirmation at an NRA office) | The legal basis for an accountant to file for clients. The authorisation lives at the NRA, not in our system. |
| Paper | Taxpayer or proxy with notarised power of attorney | Signature | At an NRA office or by post with return receipt. No 5% discount. |

## What is not known to exist

**No public API for third-party software to submit an Art. 50 return was found
(Nov 2026).** Treat this as an open question to settle with the NRA directly.
Until then our system cannot "press submit" for a user. Never store or ask for a
user's ПИК: it is a credential to a state system, and entering it for them would
be impersonation.

## Consequences for the submission service

Model submission as a port with adapters, so a future API is a new adapter and
nothing else changes:

1. **Guided self-filing (launch).** Generate a filing pack: values grouped exactly
   as the portal's screens and rows, with copy buttons, plus a PDF of the completed
   form for the user's records. The user files with their own ПИК and types the
   incoming number (входящ номер) back into the app.
2. **Accountant filing (launch).** The same pack, optimised for speed, for an
   accountant holding an NRA authorisation and a КЕП. Our system records that the
   accountant asserted a valid authorisation, plus the client's in-app approval.
3. **Print and sign (fallback).** Print-ready PDF of form 2001 and appendices.
4. **Direct electronic submission (future).** Only if the NRA offers a
   file-upload format or API. Design the adapter boundary now; build nothing.

## Getting a ПИК (support content)

Request online through the e-government secure delivery system or at any NRA
office with an ID card. Issued free. The app should explain this at the start of
the season, not at the filing step.

## Status after filing

The NRA returns an incoming number and date on acceptance. Later states (assessed,
refund paid, query raised) are visible only in the portal. The app tracks:
`pack_generated → user_reports_filed (number, date) → payment_or_refund_expected
→ closed`, all user-reported. Label them as such in the UI.

## Things to verify with the NRA before launch

- Whether the portal accepts an uploaded file for form 2001 (historically,
  barcoded PDF forms and offline client software existed).
- Current procedure and forms for authorised-person access.
- Terms of use of the portal regarding assisted filing by commercial software.
