# Terms of service

> **ЧЕРНОВА — вътрешен правен преглед на 2026-12-20 като подготовка за V12; преди реални потребители е нужен преглед от правоспособен български юрист / DRAFT — internal legal review of 2026-12-20 as preparation for V12; review by a qualified Bulgarian lawyer is still required before real users**

Bulgarian version: [terms-of-service.bg.md](terms-of-service.bg.md). Related: [privacy notice](privacy-notice.en.md), [cookie notice](cookie-notice.en.md).

Version: [version number, recorded with each acceptance in identity-service `consent(kind, version, given_at)`]. In force from: [date].

Drafting notes: everything below describes what the platform does today, taken from the service contracts in the repository. The internal review of 2026-12-20 ([legal-review-2026-12.md](legal-review-2026-12.md)) checked the text against the Consumer Protection Act (ЗЗП), the Electronic Commerce Act (ЗЕТ), the Electronic Documents and Electronic Trust Services Act (ЗЕДЕУУ), the Obligations and Contracts Act (ЗЗД) and the Civil Procedure Code (ГПК). Items still marked [verify] depend on facts or choices the owner must supply, or on citations counsel must confirm. Square-bracket placeholders (`[...]`) are company details, prices and addresses that are not in the repository and must not be invented. This is engineering-side legal reference, not legal advice.

## 1. Who we are and what these terms cover

1.1 The service is provided by [company name, legal form, UIC/EIK, registered seat and address of management, address where the business is carried on if different, telephone, e-mail, commercial register entry, VAT registration if any] ("we"). Contact for these terms: [e-mail]. The authority that supervises compliance with consumer law and the Electronic Commerce Act is the Consumer Protection Commission (Комисия за защита на потребителите); for personal data it is the Commission for Personal Data Protection (Комисия за защита на личните данни).

1.2 These terms govern your use of the tax-filler web app, the mobile apps (iOS, Android) and the related interfaces ("the service") by an individual ("you") who prepares a personal annual income tax return, by a person who uses the client portal of an accounting firm, and by the staff of an accounting firm who use the accountant mode. Section 11 adds terms for accounting firms.

1.3 **How the contract is made.** You create an account by (1) entering your e-mail address and a password, (2) reading these terms and the privacy notice, which are shown before you confirm and which you can save or print, (3) confirming with the button to create the account, and (4) confirming your e-mail address. Before step 3 you can see and correct everything you entered. The contract is made in Bulgarian or in English, as you choose. We confirm by e-mail without undue delay that we received your registration. We keep the version of the terms you accepted and the time of acceptance; you can read the version in force at any time in the app. [to check before launch: the sign-up screen shows both texts with save or print before the button, and the confirmation e-mail names the accepted versions; review TOS6]

1.4 Your confirmation in step 3 is an electronic statement. You and we agree that it has the force of a handwritten signature for the acceptance of these terms (Art. 13(4) of the Electronic Documents and Electronic Trust Services Act).

1.5 **Changes to these terms.** We may change these terms only for one of these reasons: a change in the law or in tax rules, a decision or instruction of an authority, a new or changed feature of the service, a security need, or to make the text clearer without changing your rights. We tell you of a change by e-mail and in the app at least 14 days before it applies and say what changes. If you do not agree, within one month of receiving our notice you may, by written message (for example by e-mail), either end the contract without giving a reason and without owing compensation or a penalty, or continue it under the terms in force before the change (Art. 147b(2) and (3) of the Consumer Protection Act). Until that month has passed you can use the service without accepting the new terms. If you end the contract, we refund the unused prepaid amount. A change ordered by an authority applies as the authority orders. [a paid plan is ended with the function "End the contract" in the account settings, apart from deleting the account, with the refund described in the note to 7.1 (built; flag `billing.withdrawal`, off)] [the flag `email.terms_changed` is on in the prod settings; verify: how long the contract continues under the old terms and whether we may then end it under 12.2, a decision with counsel; review L1-06]

## 2. What the service does

2.1 The service guides you through the annual tax return of an individual in Bulgaria (annual tax return under Art. 50 of the Personal Income Tax Act, form 2001 and its appendices), for the tax year you choose. It:

- asks questions in an interview, and shows only the questions that apply to your answers;
- reads data from documents you upload (for example certificates and notarial deeds) by a scanner we run ourselves, with no cloud OCR and no AI language model, and shows you what it found so that you confirm or correct every value;
- calculates the tax, the reliefs and the amount to pay or to be refunded with the rules for the tax year in force, and shows how each number came about;
- prepares the form 2001 as a PDF and a step-by-step filing pack, with the values in the order the National Revenue Agency (NRA) portal asks for them;
- reminds you of deadlines by e-mail, push message or in the app, as you choose in your settings;
- lets you give an accountant access to your case (section 6) and see who has looked at your data.

2.2 **We do not file your return for you.** Submission to the NRA is done by you (or the accountant you authorise) in the NRA's own channels, with your own electronic signature or other means the NRA accepts. The service has no function that submits a return to the NRA. If we add one, these terms change first (section 1.5).

2.3 Amounts follow the currency of the tax year: Bulgarian lev (BGN) up to tax year 2025 and euro (EUR) from tax year 2026, at the fixed rate of 1.95583 BGN per EUR. The return for 2025 is completed in lev, and its tax is paid in euro.

## 3. What the service is not

3.1 The service is an aid, not tax advice or legal advice, and we are not a licensed tax adviser or an accounting firm. The rules in the service reflect our reading of the law at the time of the release for each tax year. If we find that a rule was wrong, we correct it and the service shows you which figure changed (section 9.2).

3.2 The result depends on your answers and documents and on the rules for your tax year. You check the data, the figures and the completed return before you file it, and you file on time (by 30 April of the year after the income year, Art. 53(1) of the Personal Income Tax Act, unless a different deadline applies to you). If your situation is complicated or you are in doubt, ask a qualified accountant or the NRA.

3.3 Some situations the service cannot handle. When it reaches one, it tells you so: it either gives no figure, or shows what is missing from the prepared return and has to be added by you.

## 4. Your account

4.1 You need an e-mail address and a password, and you must verify the address. You can add a second step (authenticator app code) and we recommend it. You keep your credentials secret and tell us if you suspect misuse. Five wrong passwords lock the account for 15 minutes.

4.1a Where we offer it, you can instead sign in with your Google account. Google then only confirms who you are to us; Google's own terms and privacy policy govern your Google account, and we are not responsible for them. You can unlink Google in your account settings as long as your account has a password. Details are in the [privacy notice](privacy-notice.en.md).

4.2 You must be at least 18 years old (of full legal capacity) [verify: Persons and Family Act, Art. 2, not checked against a fetched copy; owner decision on the minimum age]. The information you give must be true and about yourself, or about a person for whom you are entitled to act.

4.3 One person, one account. You may not share your account.

## 5. Your data and documents

5.1 You own your data. We process it only as needed to provide the service, as described in the [privacy notice](privacy-notice.en.md). We do not sell your data and do not use the content of your documents or answers for advertising.

5.2 You may upload documents that contain data of other people (for example the other parent, a tenant or an employer's staff) only where you need those data for your own tax return. We process them only to prepare your return.

5.3 You can download your data as one JSON file ("Download my data") and delete your account yourself. Section 8 of the privacy notice says what the file holds, what is not in it and how to get it. When you delete the account, your tax cases and documents are deleted too and we keep no copy of them (privacy notice, section 6). We keep the records of paid plans, payments and refunds for which money was paid or is owed after the account is deleted, as section 6 of the privacy notice describes. The law may require you to keep the documents behind your return (Art. 38 of the Tax and Social Insurance Procedure Code), so download what you need before you delete the account.

## 6. Accountants acting for you

6.1 You can invite an accounting firm or accountant to work on your case. The firm sees what you allow, for the time you set, and you can end the access at any time. What the accountant does is recorded in an access log you can read ("who saw my data").

6.2 An accountant can prepare your return but cannot submit it in your name through the service, cannot export your data or delete your account; those you do in person.

6.3 The accountant's work for you is a separate agreement between you and the firm. We are not a party to it and are not responsible for the firm's advice or fees. We remain responsible to you for the service itself and for our own processing of your data. The firm is a separate controller of the data it receives through your grant (privacy notice, section 1).

## 7. Fees, payment and your right of withdrawal

7.1 [Describe the plans, prices with VAT and all taxes and fees, what is free, the payment terms and the term of the contract: not yet defined in the repository. Plans, checkout and withdrawal are built behind a flag; no plan or price is set and there is no real payment provider. The server refuses to start with a plan that lacks its name, what it includes, the statement that the price includes VAT, the statement on how it ends, its own terms or the trader's details; the app shows them directly above the order button. Refund when a contract for a plan is ended: a proposal for the owner to decide, not a decided rule: for a plan for a period, the price of the unused calendar days of the term (the day of ending not counted); for a plan for one return, the whole price until that return is prepared, then nothing; never less than an open withdrawal would return; nothing where nothing was paid, and a payment that arrives later goes back in full. The time for paying it back is not set in these terms [verify].] Before you order a paid plan you see its name and what it includes, the final price with VAT and all fees, its term, that it does not renew automatically, how the contract ends, the plan's terms and our details. The plan, those details and the wording you agreed to are stored with the purchase, and you can read them there.

7.2 Payments are made on the payment provider's page: [payment provider, placeholder]. We do not receive or store your card number.

7.3 **Right of withdrawal.** As a consumer you may withdraw from a contract made at a distance within 14 days of the day it was made, without giving a reason and without any cost except those stated below (Art. 50 of the Consumer Protection Act). To withdraw, use the function "Withdraw from the contract here" in your account settings, or send us a clear statement (for example by e-mail to [e-mail]); you may use the model form in Annex 1 [built, behind the flag `billing.withdrawal`, off today]. We confirm receipt on a durable medium. We refund every payment within 14 days of receiving your withdrawal, by the means you paid with.

7.4 **When paid work starts at once.** If you ask us to start a paid service (for example preparing the return of a paid plan) during the withdrawal period, we ask before payment for (a) your express request that we start at once and (b) your confirmation that you lose the right of withdrawal once we have performed the service in full. If you withdraw after asking us to start, you pay the part of the price that matches what we performed until you told us (Art. 55(5) of the Consumer Protection Act). Once the service has been performed in full with your request and confirmation, the right of withdrawal ends (Art. 57, item 1, of the Consumer Protection Act). The service has been performed in full when everything the plan includes has been provided: for a plan for one return, when the return for the chosen year is prepared and available to download; for a plan for a period, when the period ends. We confirm your request and confirmation on a durable medium. [built: full performance follows the type of the plan; a plan for one return is marked when filing-service reports that return as prepared (flag `billing.plan_performance`, off). The confirmation is stored with the purchase and the e-mail links to it, without amounts; verify: whether that is a durable medium]

7.5 The service as delivered must match these terms and the description in the app. You have the statutory rights for digital services that are not in conformity (the Act on the Supply of Digital Content and Digital Services and on the Sale of Goods), which these terms do not limit.

## 8. Acceptable use

You may not: use the service for anything other than preparing a tax return for yourself or someone you are entitled to act for, or using your firm's portal as intended; try to get into other people's accounts or data; upload malware or unlawful content; overload or probe the service (rate limits apply, for example three data exports per hour); copy or resell the service; use automated means to bypass limits.

## 9. Availability and changes to the service

9.1 We aim to keep the service available, especially before the filing deadline, but we do not promise uninterrupted operation. We may carry out maintenance. We may change the service beyond what is needed to keep it working and up to date only for a valid reason (new tax rules, security, legal requirements, new or improved features), at no extra cost to you, and we tell you clearly. If a change makes your access or use more than slightly worse, we tell you in advance on a durable medium (for example by e-mail) and you can end the contract free of charge within 30 days of our notice or of the change, whichever is later; we refund the unused part of any prepaid amount. [a paid plan is ended with the function of 12.1; the refund rule, a proposal for the owner to decide, is in the note to 7.1: under it a plan for one return whose return is already prepared returns nothing]

9.2 Tax rules change each year. When a rule pack is updated, your case continues with the latest rules for its tax year, and your answers are kept; a figure may change and the service shows that it did.

## 10. Liability

10.1 We are liable under the law. Nothing in these terms excludes or limits our liability for intent or gross negligence (Art. 94 of the Obligations and Contracts Act), for death or personal injury, or your rights as a consumer under mandatory law (Art. 143 of the Consumer Protection Act).

10.2 We are not responsible for a tax, interest or penalty that results from wrong or incomplete answers or documents you gave, from a late filing, from not following a warning the service showed you, or from changes you made to the return after the service prepared it. This does not apply where the result is caused by our own error in the service.

## 11. Accounting firms and their staff (accountant mode)

11.1 A firm that registers uses the service for its clients under the [terms for accountants and firms](accountant-terms.en.md), which apply in addition to these terms. The firm is responsible to its clients, and for having a lawful basis and any client agreement or authorisation needed, including the client's authorisation to access the client's tax data.

11.2 The firm is the controller of its clients' data that it enters or imports, and we process it on its behalf under the [data processing addendum](data-processing-addendum.en.md). The firm's anti-money-laundering files kept in the service are the firm's records, and the firm decides how long to keep them within the law.

11.3 The firm sets roles and permissions for its staff and is responsible for their use. Access of the firm's staff to client data is recorded in the firm's access log, and clients can see it.

11.4 Fees for firms: [firm plans and invoicing terms, placeholder].

## 12. Ending the agreement

12.1 You can stop at any time. You can end a paid plan without deleting your account, with the function "End the contract" in your account settings, or delete your account (privacy notice, "Your rights"). When you delete the account, paid plans that are still running are ended and the amount due back for them stays owed to you until it is paid. We delete your data as described in the privacy notice, except what it says we keep. [ending a plan and its refund: built, flag `billing.withdrawal`, off; the refund rule is a proposal for the owner to decide (note to 7.1); ending on account deletion works whatever the flag says; with no real payment provider a refund is paid by hand]

12.2 We may suspend or close an account at once for a serious breach of these terms, or where needed for security or to comply with law or an order of an authority, and we tell you why unless the law forbids it. In other cases we give you at least 30 days' notice. We refund the unused part of any prepaid amount. This does not affect our right to claim compensation for damage actually caused under the general rules. [not built: a function for us to end a paid plan and work out its refund; done by hand until it exists]

## 13. Intellectual property

The service, its software, texts, rule packs and design belong to us or our licensors. You get a personal, non-exclusive, non-transferable right to use them under these terms. What you enter and upload stays yours.

## 14. Complaints and disputes

14.1 Send complaints to [complaints e-mail] or to the address in section 1.1. We answer within [period: placeholder, for example 14 days].

14.2 Bulgarian law applies. If you live in another EU country, you keep the protection of its mandatory consumer rules. A consumer may bring a claim before the court of the consumer's present address in Bulgaria, and a claim against a consumer is brought there (Art. 113 of the Civil Procedure Code); no other choice of court binds a consumer (Art. 117(3) of the Civil Procedure Code).

14.3 Out-of-court dispute resolution: a consumer can refer a dispute to the general conciliation commissions at the Consumer Protection Commission ([www.kzp.bg](https://www.kzp.bg)) [verify: whether we commit to or are obliged to use another ADR body, Art. 181n of the Consumer Protection Act]. The EU online dispute resolution platform was closed in 2025 and is no longer available.

## 15. General

15.1 If a provision is invalid, the rest remains.

15.2 We may transfer the contract to a business that takes over the service only where your rights and guarantees under these terms are not reduced. We tell you in advance, and you can end the contract free of charge. [the person ends it as in 12.1; no separate function is built for a transfer]

## Annex 1. Model withdrawal form

(Fill in and send this form only if you want to withdraw from the contract.)

- To: [company name, address, e-mail]
- I/We(1) hereby give notice that I/we(1) withdraw from my/our(1) contract for the provision of the following service(1): [ ]
- Ordered on(1)/received on(1): [ ]
- Name of the consumer(s): [ ]
- Address of the consumer(s): [ ]
- Signature of the consumer(s) (only if this form is on paper): [ ]
- Date: [ ]
- Optional: e-mail address of the account [ ]

(1) Delete as appropriate.
