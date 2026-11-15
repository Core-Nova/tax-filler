---
name: design-business-impact
description: Business context for design decisions — Bulgarian market facts, segments, pricing hypotheses, seasonality and the metrics each technical choice moves. Use when prioritising features, arguing a trade-off, or judging whether an engineering cost is worth it.
---

# Business impact of the design

Sourced facts are marked with their source. Everything else is a hypothesis to
test, and must be presented as one.

## Market facts

- Over 520 000 people had filed two weeks before the 2026 deadline; over 86% of
  returns were electronic; over 450 000 used the NRA's pre-filled return; over
  280 000 claimed a relief; 185 000 claimed child relief, returning about
  15.4 million leva. (NRA figures reported by kik-info.com, 16 Apr 2026.)
- That is roughly 83 лв (about €42) per child-relief claimant through the
  return. A Taxfix-style €40 fee does not fit this segment.
- The state portal is free, pre-filled and trusted. We do not win on
  "electronic" or "automatic"; we win on guidance, reliefs found, hard cases
  made easy, and accountant productivity.
- Local competitors: Effortless Tax (freelancers, €15/month, web only);
  accounting firms such as 1tax.bg (from €150/month, documents by email).

## Segments and what they would pay for

| Segment | Pain | Willingness to pay (hypothesis) | Design consequence |
| --- | --- | --- | --- |
| Employees with reliefs | Don't know they can claim; small refunds | Low: free or a few euro | Free tier for acquisition; must be cheap to serve — text-layer extraction, no human support |
| Freelancers / civil contracts | Equalisation of contributions, quarterly declarations | Medium, recurring | Engine depth in the freelance appendix; later quarterly features drive retention |
| Landlords | Advance tax, annual declaration | Medium | Simple flow, reminders quarterly |
| Retail investors (foreign brokers) | Per-trade and per-holding reporting, foreign dividends | High — hours of manual work today | Broker CSV import is a headline feature, not a nice-to-have |
| Bulgarians with foreign income / foreigners in BG | Treaties, credits, language | High | English UI from day one; accountant hand-off |
| Accountants | Collecting documents, chasing clients, retyping | Subscription per seat/client | The accountant console, document requests and client approval are the B2B product |

Working pricing hypothesis: free estimate and free simple employee return;
paid per return for complex cases; monthly plan for accountants priced per
active client. Validate with real users before building billing complexity.

## Which metric each design choice moves

| Design choice | Metric | Why |
| --- | --- | --- |
| Estimate before sign-up | Visitor → sign-up | Value shown before any ask |
| Pay after result | Sign-up → paid | Users pay for a number they have seen |
| Document capture with confirmation | Completion rate, time to complete | Less typing; trust kept by showing the source |
| Asking every relief of everyone | Average benefit found | The product's proof of value |
| Accountant network | Customer acquisition cost | Each accountant brings their client base |
| Server-driven interview, rule packs as data | Time to react to legal change | Hours, not an app-store cycle |
| No cloud ML on documents | Trust, compliance cost | A clear privacy promise; no cross-border transfer questions |
| Guided filing instead of direct submit | Completion at the last step (risk) | The weakest point of the funnel — measure drop-off here first |
| Scale-to-zero-ish off season | Infrastructure cost | Revenue arrives in 4 months; cost should follow |

## Seasonality

- January–April carries almost all annual-return revenue; peaks in the last days
  of March (discount) and April (deadline).
- Feature freeze by mid-December; rule pack for the new year ready when the NRA
  publishes the form in January.
- Off-season work: quarterly declarations for freelancers and landlords (keeps
  users active), accountant tooling, next year's templates.

## Costs to watch

- Support per return: every confusing question costs more than its screen saved.
- Accountant sign-off of golden cases and legal review: a fixed yearly cost that
  cannot be skipped.
- Liability: a wrong return costs the user fines and us trust. Budget for
  professional indemnity insurance and state the liability terms plainly.

## Funnel to instrument from day one

visit → estimate done → sign-up → first document or income entered → review
reached → paid → approved → filing guide opened → NRA number entered.
No personal or tax data in analytics events; step names and durations only.

## Unknowns that change the business case

1. Whether the NRA will permit or offer third-party electronic submission.
2. Real willingness to pay per segment in Bulgaria.
3. Whether paid tax-return preparation needs any professional registration.
