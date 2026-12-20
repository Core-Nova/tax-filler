# DM07: owner feedback on the clickable demo

Status: **DM07 is still open.** It waits for the owner's own decision on the theme. This page separates three kinds of
statement, and marks each one:

- **Owner comment**: text the owner left in the comment thread of the published demo
  (https://claude.ai/artifact/BpW5325rBcHN5iFJYWLKBW, source file `danak-demo.html`, see [the demo README](README.md)). The
  two comments below are quoted as the earlier session recorded them; the thread was not re-read when this page was
  reviewed (no access in that run), so check the wording against the thread.
- **Done**: engineering work that answers a comment.
- **Assumption (session)**: a choice the session made on its own. It is not the owner's word and needs the owner's yes.

## The two owner comments

### 1. Sign out looked out of place

Owner comment on Account, "Profile and privacy": the sign out button looks very weird out of place, put it on the left with an
"are you sure" pop-up.

Done (in the demo earlier, and now in `apps/client`):

- `src/components/SignOutAction.tsx`: a left-aligned outlined button under a divider; it only asks. The dialog "Да
  излезеш ли?" / "Sign out?" (React Native `Modal`, role `alertdialog`) holds Cancel and Sign out. Cancel, Escape and a
  tap outside close it without signing out. On the web focus moves to Cancel when it opens and back to the button when it
  closes.
- Taxpayer: the Account screen (`AccountView`, `onSignOut`) shows it as the last item, after "Delete my account". The
  screen signs out, then goes home.
- Firm workspace: the More screen had the same problem (a full-width button with no question); `MoreView` now uses the
  same component with its own label.
- Copy: `signout.*` in `src/i18n/buttonMessages.ts`, Bulgarian and English.
- Tests: `test/signOutDialog.test.tsx` (opens, Cancel, backdrop and Escape do not sign out, confirm does, focus), and the
  firm More test in `test/firmScreens.test.tsx` (asks first, then calls logout).

The existing `ConfirmDialog` is an in-place red confirm for destructive actions and not a modal, so it was not used; signing
out is not destructive, and the comment asks for a pop-up.

### 2. The designs all look the same

Owner comment on the theme strip: do a few designs that are more different.

Done: five layout themes were added to the demo (below). They are the session's own proposals, not the owner's ideas.

## Theme status (not decided)

- **Owner**: has not said which theme the client should use. No owner comment picks one of the five layouts or says to
  keep or change today's look. The owner has not signed off the token change either.
- **Fact**: the firm workspace chose "Calm professional" (assumption A-AF-4 in the design document; an assumption
  there too, to be changed by the owner's edits).
- **Assumption (session)**: until the owner decides, `apps/client` keeps its current Indigo tokens
  (`apps/client/src/theme/tokens.ts`, theme 1 of the demo). This is the default of changing nothing, not a decision;
  no token value was changed.
- DM07's second half ("the chosen theme becomes the tokens of apps/client") cannot be built until the owner chooses.
  What it needs: the owner's pick among today's Indigo, Calm professional, or one of the five layouts (DM08).

## Today's client tokens against "Calm professional"

Calm professional is `.d-pro` in `docs/demo/firm-workspace.html`. Not applied; for the owner to judge. The comparison is the session's analysis.

| Token | Client today (light / dark) | Calm professional (light / dark) |
| --- | --- | --- |
| Brand / accent | indigo `#4338CA` / `#A5B4FC` | blue `#2B59C3` / `#7096FF` |
| Brand tint | `#EEF0FD` / `#272B52` | `#E8EEFB` / `#1C2745` |
| Page background | warm paper `#FAF9F6` / `#12131F` | cool grey `#F5F6F8` / `#0E1218` |
| Surface | `#FFFFFF` / `#1C1E2E` | `#FFFFFF` / `#151A22` (plus a second surface `#EEF0F4` / `#1B2230`) |
| Text | `#1B1F3B` / `#ECEDF7` | `#151A24` / `#E5E8EE` |
| Secondary text | `#585D70` / `#A3A6BD` | `#5B6475` / `#8E97A8` |
| Border | `#E3E5EC` / `#2E3150` | `#E1E4EA` / `#262E3C` |
| Success | `#15803D` / `#4ADE80` | `#1D7A46` / `#5FD193` |
| Warning | `#B45309` / `#FB923C` | `#9A5B00` / `#F0B552` |
| Error | `#B91C1C` / `#F87171` | `#B42318` / `#FF8A80` |
| Info | none | `#2B59C3` / `#7096FF` (same as the accent) |
| Good news, acting-as | gold `#F4B740`, plum `#6B21A8` | none |
| Brand contrast on white / on page dark | 7.9 : 1 / 9.3 : 1 | 6.3 : 1 / 6.7 : 1 (computed here; both pass AA for text) |
| Headings | Source Serif 4 bold, 24 to 30 | Inter, 1.35 rem (about 19 px) |
| Body text | Inter 17 px | Inter 14 px, IBM Plex Mono for numbers |
| Radius | card 16, input and tile 12, pill buttons | 8 (card), 6 (small) |

Reading: the two share a cool, quiet feel. The client is warmer, rounder and larger because it serves a taxpayer on a
phone; Calm professional is denser and squarer for staff who work in it all day. Moving the client to it would change
every colour, both fonts and the radii, and drop the gold and plum roles that the interview and "acting as" rely on.

## The five layout themes in the demo (session proposals, ideas for later)

These change the shape of the screens, not only the colours (`layout` in the `THEMES` list of the demo).

| Id | Name | Idea |
| --- | --- | --- |
| `chat` | Chat with Mara | The interview as a conversation: speech bubbles, reply chips, stages on a dashed timeline; teal, Bricolage Grotesque |
| `brutal` | Loud paper | Thick ink borders, hard offset shadows, tilted stage cards, mono numbers; acid yellow on cream |
| `glass` | Aurora glass | Frosted panels over a violet, pink and amber field; glowing main button, gradient refund amount |
| `edit` | Weekend paper | Magazine spread: no boxes, thin rules, large Fraunces headlines, stages as numbered chapters |
| `cards` | Colour blocks | Big tappable blocks: two-column answer grid, bento stage grid, sticky main button |

Proposed to-do (the session's suggestion; not ticked, not added to the design document):

`- [ ] DM08. Owner picks a layout direction for the taxpayer client from the five demo layouts (chat, brutal, glass, edit, cards) or keeps today's; the pick becomes a build item with its own tokens and tests.`
