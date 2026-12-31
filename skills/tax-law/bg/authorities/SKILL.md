---
name: bg-authorities
description: Powers of attorney for the NRA (НАП) and the NSSI (НОИ), KEP certificates, the expiry alerts and "who may file for an entity" in practice-service (AF33), and the options for e-signature (phase 2). Use when changing the authorities register, its alerts, the filing check or e-signing of letters and contracts.
---

# Authorities: powers of attorney, KEP, who may file

Engineering reference, not legal advice. Items marked `[verify]` must be checked against the authority's own pages before
a rule depends on them. The service records what the firm did and when; it decides no legal question.

## What the register holds (practice-service, flag `firm.authorities` for the view and the alerts)

- **Power of attorney** (`poa`, `poa.write`): entity, `scope` (`tax_authority` and `vat` = NRA, `social_security` =
  NSSI, `general` = both), holder (`holderKind` `member` with `holderId`, an active member; or `firm`, the default),
  `capabilities` (`filing`, `eservices`, `representation`; none listed = it permits no filing), `signedOn`,
  `registeredOn`, `expiresOn`, `documentId` (the scanned original in document-service; id only). Lifecycle: draft,
  signing, signed, active (registered with the authority), renewing, revoked.
- **KEP certificate** (`kep`): holder (member or contact), `issuer` (`b_trust`, `infonotary`, `evrotrust`, `stampit`,
  `other`; `[verify]` the list against the Communications Regulation Commission's trusted list of qualified providers),
  `serial` (serial number or fingerprint to tell certificates apart), `expiresOn`. Never the private key, the PIN or the
  certificate file.

## What an authority wants (research 2026-12, secondary sources, `[verify]` all of it)

- **NRA.** A power of attorney for the NRA's e-services and procedures must be special, naming what the representative
  may do (general powers are not enough; ДОПК чл. 10, as read by a tax adviser's page). Whether a notarised one is needed
  depends on the act: the NRA states that a notarised power of attorney sent electronically is taken as notarised only when
  the original reaches the NRA by post or at an office; until then a scan signed with the principal's or the attorney's KEP
  can give access to services where a plain power of attorney is enough. Authorisation is registered with the NRA
  (a notice of authorisation, withdrawal or change of e-mail address). Sources:
  [NRA information on authorising electronically, as reprinted](https://kik-info.com/novini/novini-i-akcenti/NAP-publikuva-informatsiya-za-upalnomoshtavane-i-preupalnomoshtavane-iztsyalo.156803.php),
  [NRA opinion on form and authority under ДОПК чл. 77](https://kik-info.com/stanovishta-na-nap/7b325a044e88883a455759e3228a05ae),
  [representation before the NRA](https://www.innovires.com/tax/predstavitelstvo-nap.html), the NRA information centre
  (nra.bg). Primary pages on nra.bg were not reachable by the search used: `[verify]` there.
- **NSSI.** Access to the insurers' e-services needs a KEP; authorising another person is done with an application on the
  form approved by the NSSI's governor, and a notarised or an advocate's power of attorney is named for some services
  (for example the insurance record). Source: [NSSI guide for insurers](https://nssi.bg/wp-content/uploads/OSIGURITELI_2023.pdf).
  Whether a scan with KEP is accepted instead of the original at the NSSI is `[verify]` (the NRA rule above is not the
  NSSI's).
- A power of attorney held by an accountant working as a sole trader must name that capacity (NRA opinion above) `[verify]`.
- Validity: the register keeps the date the principal wrote (`expiresOn`); a power with no date has no alert.

## Expiry alerts (AF33)

Daily at 07:00 Europe/Sofia (`AuthoritySweepScheduler`), for firms with `firm.authorities` on. A power of attorney
(`active`, `renewing`) or KEP (`valid`, `ordered`) reaching 30 days, 7 days and the expiry day (or later, once) sends
`notify.requested` to the entity's lead and the holder, who must be an active member (a firm's power or a contact's
certificate: the lead only; a member's KEP: the holder). Keys in the notification catalogue: `practice.poa.expiring_30`,
`_7`, `_expired`, `practice.kep.expiring_*`. Payload: ids only (`poaId` or `kepId`, `clientId`). `authority_alert` makes a
repeat run send nothing; a renewal with a later date starts again; a run that finds an item already near its end sends the
sharpest threshold only. An item with nobody to tell is not marked, so the next run tries again. The older design events
`practice.poa.expiring.v1` / `practice.kep.expiring.v1` are not published (decision: the notices go through
`notify.requested`; insights-service keeps its consumers until it needs them).

## Who may file for an entity

`GET /v1/entities/{id}/filing-authority?authority=nra|nssi` (BFF `/api/firm/v1/entities/{id}/filing-authority`), derived,
never stored: a power counts when it is of the entity, `active` or `renewing`, not past its expiry, covers the authority
and lists `filing`. A member's power counts for that member while they are active; the firm's power counts for the members
assigned to the client group (lead, backup, team). The view does not know firm roles: the filing step must still check the
caller's own permission. Not wired into filing yet. To use it, work-service or submission-service calls the BFF/practice
route with the member's token before a filing task is started and treats an answer without the member as "no authority"
(a warning first, a block later, behind its own flag); a 404 (flag off) means "not checked".

## E-signature (phase 2, nothing integrated)

Letters, approvals and contracts today: proposals sign through the `SignatureProvider` port (`SimpleSignatureProvider`);
approvals by e-mail link (AC07 approval links) stay the way to "approve".
A power of attorney approved in the portal (V45) is an approval of its full text, not a signature: the firm still takes the
signature the authority wants and records it. For a qualified signature the options are
`[verify]` against the CRC trusted list and each provider's API terms: Evrotrust (remote QES, mobile app, API), B-Trust
(BORICA; remote QES `B-Trust Remote QES` and smart card), InfoNotary (remote QES and card), StampIT (Information Services;
card and remote). In eIDAS terms (Regulation 910/2014) a qualified electronic signature equals a handwritten one; an
advanced or simple signature is enough for engagement letters between the firm and a client, but a power of attorney that
an authority wants notarised is not replaced by any of them. Plan: implement one more `SignatureProvider` (callback with
HMAC as today), keep signed PDFs in document-service, store only the request id and the result in practice-service.
