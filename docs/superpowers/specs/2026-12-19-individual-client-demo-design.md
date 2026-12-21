# Individual client journey in the Firm Workspace v2 demo: design

Date: 2026-12-19. Status: approved in conversation (start: self sign-up).

## Intent

The v2 demo shows the firm and one client, a company owner who is already set up. It does not show what a
private person goes through when they become the firm's client. The owner wants that journey end to end, to
show a prospect or the team: the onboarding questionnaire, sending documents, notifications, "everything".

## Goals

- A third demo view, **Individual**, next to Firm and Client: Елена Маринова (made up), who has a salary,
  rents out a flat and holds foreign shares, and wants her 2026 annual return (чл. 50) done. She is new to
  the demo: the person already there as a website enquiry (Даря Тодорова) exists before any sign-up, so she
  could not show a journey that starts alone.
- She starts alone, from the firm's public page (self sign-up), not from an invite.
- Every step is clickable and works on a phone (375px) as well as on a desktop.
- The firm side stays in step: what she does shows up in Onboarding, her client page, Documents, Pipelines,
  Proposals, Billing and Updates.

## Non-goals

- No change to v1 (`firm-workspace.html`) and no change to the company owner's portal.
- Not the consumer do-it-yourself app (`danak-demo.html`): here the firm files for her.
- No real tax calculation; amounts are made up. Deadlines and legal references stay marked `[verify]`.
- No Bulgarian translation of the interface (the demo is in English with Bulgarian names, as v1 and v2).

## Anti-goals

- A journey that only works in one order or breaks when the viewer switches to the firm view and back.
- Notifications that show amounts or names on Viber or SMS (rule A-AF-3 of the design document).

## Constraints

- v2 is generated: `v2-build/make_v2.py` applies a layer to v1. New work goes in the layer, in its own files
  (`v2-individual.js`, `v2-individual.css`), so the build guard and v1 stay untouched.
- One self-contained HTML file, no libraries; made-up data only (no personal data).
- One primary action per area; firm and system steps are dashed "Demo" buttons, as elsewhere in v2.

## Approaches considered

1. **A third view inside v2, sharing its data (picked).** Her screens live under the portal's address space
   (`portal-me-…`), so the existing view switching, side sheets and top bar work unchanged, and her actions
   write to the same records the firm screens read. Costs: the layer must follow v1's record shapes.
2. **A separate demo file.** Simplest to build, but the firm side could not react, which is half the story.
3. **Build it into v1.** Would reach both demos, but v1 is frozen as the base and its four designs would
   all need the new screens.

## The journey (what she sees)

Home shows a stepper with the stage she is at, one "Do this next", and what the firm is doing meanwhile.

1. **Sign up** (public page of the firm): what the firm does for private people, the fee from, then name,
   e-mail, a password, consent to the terms and privacy notice, then a link by e-mail that confirms the
   address. (First built with an e-mailed code and no password; the owner chose a normal account on
   2026-12-21, the sign-in every portal contact already has.)
2. **Questionnaire**, five short sections, saved as she goes, each answer opening only its follow-ups:
   about you (ЕГН masked, address, phone), income in 2026 (employment, freelance, rent, sale of property or
   shares, dividends and interest, foreign income), social security as a self-insured person, reliefs
   (children, mortgage for a young family, donations, voluntary pension or life insurance, disability),
   refund bank account and identity (a photo of the ID card and a short politically-exposed question).
   A review page lists the answers before sending.
3. **Your documents**: a list built from the answers. Each item says why it is needed and where to get it;
   actions: upload or take a photo, "I don't have this", "Ask about this". Items that do not exist yet
   (the employer's certificate comes in January) are shown as "not yet available" with the date.
4. **Fee and signatures**: the firm's proposal (personal tax return, yearly) to sign, then the NRA power of
   attorney.
5. **Your return**: status line (documents in, being prepared, your approval, filed), a plain summary to
   approve (income by source, reliefs, tax due or refund), the NRA receipt, what to pay the NRA and by when
   `[verify]`, and the firm's invoice with payment.
6. **Messages and notifications**: one chat with her accountant; a notification centre listing every event
   with the channels it went by (in app, e-mail, push, Viber) and a preview of each text; settings per event
   and channel, with quiet hours. Viber and SMS previews carry a short prompt and a link only.

## The firm side

- Sign-up and the sent questionnaire write to her enquiry's history and client page; identity done ticks the
  first AML check.
- Uploads appear in Documents (recognised files sorted, the rest in To sort) and count on her document request.
- Steps the firm takes are "Demo" buttons on her Home (the firm reviews and sends the proposal; the firm
  asks about a document; the return is ready for approval; the firm files; the invoice is issued). Each does
  the same thing the firm screens do, so both views agree.
- Signing the proposal makes her an active client with a personal tax return job in Pipelines.

## As built (2026-12-19)

- Layer files `v2-build/v2-individual.js` and `.css`; `make_v2.py` adds every `v2-<feature>` file next to `v2.js`.
- Documents and the two signatures can be done in either order; the return starts when both are complete.
- She can change her answers until the return is sent for approval; the document list is rebuilt each time.
- No plan document was written: the build was small enough to run from this design and the check script
  `v2-build/individual-check.js` (two scenarios, run in the page).

## Left to the builder

Exact wording, the made-up amounts, which three or four demo files are offered for upload, and the layout
of the stepper on a phone.
