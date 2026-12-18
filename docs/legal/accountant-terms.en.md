# Terms of use for accountants and accounting firms

> **ЧЕРНОВА — изисква преглед от юрист / DRAFT — needs a lawyer's review**

Bulgarian version: [accountant-terms.bg.md](accountant-terms.bg.md). Related: [terms of service](terms-of-service.en.md), [data processing addendum](data-processing-addendum.en.md), [privacy notice](privacy-notice.en.md).

Version: [version number, recorded with each acceptance in identity-service `consent(kind, version, given_at)`]. In force from: [date].

Drafting notes for the lawyer: this is an engineering draft (V04), not legal advice. It describes what the platform does today, taken from the service contracts and the permissions catalogue in the repository. Items marked [verify] are legal choices, numbers or facts that must be checked. Square-bracket placeholders (`[...]`) are company details, prices and periods that are not in the repository and must not be invented. No personal data appears here.

## 1. Who we are and what these terms cover

1.1 The service is provided by [company name, legal form, UIC/EIK, registered address, e-mail, VAT number if any] ("we"). Contact for these terms: [e-mail].

1.2 These terms apply, in addition to the [terms of service](terms-of-service.en.md), to (a) an individual accountant who works in the accountant network for taxpayers by delegation ("accountant"), and (b) an accounting firm that uses the firm workspace and the client portal ("firm"). Where a term says "you", it means the accountant or the firm that accepted these terms. If the two documents conflict, these terms prevail for accountant mode [verify].

1.3 You accept these terms when you create the account or the firm. We record which version was accepted and when. A change that affects you is announced before it applies [verify: notice period; limits on unilateral changes in a business-to-business contract].

1.4 You act in a professional capacity. Consumer rules do not apply to you [verify: the position of a sole practitioner and of a very small firm].

## 2. What the service offers you

2.1 **Individual accountants** receive access to the cases of taxpayers who invited them, with the rights and for the time each taxpayer set. You can prepare a return for the taxpayer, see who else has looked at the data, and leave when access ends.

2.2 **Firms** receive a workspace with client groups, entities, contacts, engagements and proposals, powers of attorney and certificates register, jobs and tasks, conversations, anti-money-laundering files, invoices to clients, and a client portal where the firm's clients upload documents, approve, sign and pay [verify: keep the list in step with the features switched on for the firm].

2.3 Tax rules, calculations and documents are produced as described in section 2 and 3 of the terms of service. The service is an aid and not tax advice. You remain responsible for your professional work and for the return you prepare [verify].

2.4 We do not submit returns to the NRA for you or the taxpayer through the service [verify: keep in step with any future submission feature].

## 3. Accounts and verification

3.1 Every person who works in accountant mode has a personal account with a verified e-mail address and a second factor (authenticator app code or passkey). The service refuses firm roles to a session without a second factor. Accounts are personal and are not shared.

3.2 Before we open or keep an account for an accountant or a firm we may ask for proof that the person or firm is entitled to practise: [identity and business registration, professional membership or licence if any; verify which are legally required for the services offered, and who checks them]. We may refuse or suspend an account until the proof is given. Verification by us is not a certification of your qualifications to your clients or anyone else [verify].

3.3 You keep the information accurate and tell us of changes, including change of partner, firm name, address or a loss of entitlement to practise.

3.4 You protect credentials and devices, and tell us at once about suspected misuse. You are responsible for what is done with the account until you tell us [verify].

## 4. Firm members and roles

4.1 A person who creates a firm becomes its partner. The partner invites other members and gives each a role: partner, accountant, assistant or reception. A member sees and does only what the role permits (for example: the partner manages the firm, roles, billing and the audit trail; the accountant and the assistant work on the clients assigned to them; reception has a narrower view). The role catalogue is part of the product and can change with notice [verify: how roles are described to the firm in the contract].

4.2 The firm decides who is a member, which role each has, which clients are restricted and who works on which client. The firm removes members who leave or must no longer have access, on the day they leave. We are not responsible for access that the firm failed to remove [verify].

4.3 A person in the firm's client portal (a client's contact) is not a member of the firm. The firm decides which contacts receive portal access and with which rights (sign, pay, upload, approve).

4.4 Access of members to client data is recorded in the firm's access log, which the partner can read and which the taxpayer can see for their own data.

## 5. The firm's responsibility for its clients' data and instructions

5.1 The firm is the controller of the personal data of its clients that it enters, imports or collects in the workspace and the portal. We process these data on the firm's behalf under the [data processing addendum](data-processing-addendum.en.md). [verify: allocation of roles, including taxpayers who also keep their own account with us, for whom we are a controller under the privacy notice]

5.2 The firm is responsible for: having a lawful basis and any agreement, power of attorney or authorisation it needs to work on a client's tax matters and to enter the client's data; informing its clients and staff as the law requires; the accuracy of what its members enter; and for the instructions its members give in the service (for example inviting a contact, sending a message in the firm's name, issuing an invoice, sending a proposal for signature).

5.3 We act on the instructions that come through the service from authorised members and do not check whether the firm is entitled to give them, except where the service enforces it (for example the taxpayer's own grant of access) [verify].

5.4 The relationship between the firm and its client is a separate agreement. We are not a party to it and are not responsible for the firm's advice, fees or deadlines [verify].

5.5 The firm's anti-money-laundering files, powers of attorney, invoices and other records kept in the service are the firm's records. The firm decides how long to keep them, within the legal minimum for it [verify: retention periods under the anti-money-laundering, accounting and tax acts].

5.6 An accountant who works for a taxpayer by delegation acts under the grant the taxpayer made. The accountant does not go beyond it, does not export the taxpayer's data or delete the account (those the taxpayer does in person), and stops when the grant ends.

## 6. Plans, client slots and fees

6.1 Access is offered in plans. A plan may limit the number of clients an accountant or a firm may work on in a season (a "client slot": the right to work on one client for one season; all returns of that client in that season share one slot). [Plans, slot numbers, season dates, what is free, prices, VAT, billing period and invoicing terms: placeholders. The billing module for plans and checkout is not built in the repository; slot counting is behind a feature flag.]

6.2 If the plan has no free slot, the service tells you before you take a new client; work on clients already holding a slot continues [verify: behaviour at the limit and during the season].

6.3 Payments are made on the payment provider's page: [payment provider, placeholder]. We do not receive or store card numbers.

6.4 Payment terms, late payment, price changes, refunds and cancellation: [placeholders; verify]. Invoices that the firm issues to its own clients through the service are the firm's invoices; the firm is responsible for their content and tax treatment [verify].

## 7. Acceptable use

7.1 In addition to section 8 of the terms of service you may not: use the service for clients or purposes for which you are not entitled to act; enter or import another person's data without a lawful basis; give a member or contact more access than needed; share accounts; weaken or bypass the second factor, roles, restrictions or the access log; use data from one client for another or for your own marketing; send unsolicited messages through the conversation or e-mail functions; or scrape, resell or build a competing service from the service.

7.2 You use client portal invitations and messages only for matters of the client's tax and accounting affairs.

7.3 You keep your own copies of what you must keep by law. We offer export of the firm's data as described in the addendum and are not an archive for your statutory records [verify].

## 8. Confidentiality

8.1 Each party keeps the other's non-public information confidential and uses it only for these terms. This includes, for you, our non-public technical and security information.

8.2 You keep client data confidential, require the same of every member, and remain bound by your professional duty of confidentiality, which these terms do not replace [verify: statutory professional secrecy duties of accountants and tax advisers].

8.3 Disclosure that the law or an authority requires is allowed to the extent required; where lawful we tell the other party first. [verify]

8.4 Our staff reach client data only when needed for support or security, under confidentiality, and each access is recorded. [verify: wording against how support access is actually done]

## 9. Availability, support and changes

9.1 We aim to keep the service available, especially before filing deadlines, without promising uninterrupted operation. Service levels, support hours and response times: [placeholders; verify whether a service level agreement is offered].

9.2 We may change, add or remove features. Tax rules change each year; when a rule pack is updated, open cases continue with the latest rules for their year. You are responsible for checking results before you rely on them.

## 10. Suspension and ending

10.1 We may suspend an account, a member or the firm at once if needed for security, to protect clients' data, to comply with law or an authority's order, or on a serious or repeated breach of these terms (including loss of the entitlement to practise, non-payment [verify], misuse of client data); otherwise after a warning and a reasonable period. We tell you why, unless the law forbids. [verify: notice and cure periods, effect on fees]

10.2 You may end the agreement with [notice period]. A firm that leaves, or a client that leaves a firm, is handled by the offboarding process of the service: the client's data are handed back or deleted as the addendum and the client's instructions provide.

10.3 On ending we make the firm's data available for export for [period] and then delete them under section 10 of the addendum, except what the law makes us keep. [verify]

## 11. Liability

11.1 Nothing limits liability that cannot be limited by law, including for intent or gross negligence. [verify]

11.2 Subject to that, our liability for each year is limited to [cap: amount or the fees paid in the last 12 months; verify admissibility and exceptions, for example for breach of the data processing addendum]. We are not liable for lost profit, for tax, penalties or interest arising from wrong or incomplete input, late filing or not following warnings, or for the content of returns, advice and invoices you prepare. [verify]

11.3 You are liable to us and to your clients for your own professional work and for your members' acts and omissions, and you hold professional liability insurance as the law requires [verify: whether required and any minimum cover]. You indemnify us against claims of third parties that arise from your unlawful instructions or data [verify: whether to include and its limits].

## 12. Intellectual property

The service, its software, rule packs, texts and design belong to us or our licensors. You get a limited, non-exclusive, non-transferable right to use them under these terms during the agreement. Client data and the firm's own documents and templates stay with you or your clients. [verify]

## 13. Complaints, law and disputes

13.1 Send complaints to [complaints e-mail]. We answer within [period; verify].

13.2 Bulgarian law applies. Disputes go to the competent Bulgarian court [verify: venue clause, for example the court at our registered seat, and whether arbitration is wanted].

13.3 Information required for electronic commerce and company details: [verify: complete with the provider details and register entries].

## 14. General

If a provision is invalid, the rest remains. Changes of the terms and notices are given through the service or by e-mail to the firm's partner or the accountant. We may assign these terms to a successor of the business and tell you. [verify]
