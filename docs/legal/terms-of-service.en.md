# Terms of service

> **ЧЕРНОВА — изисква преглед от юрист / DRAFT — needs a lawyer's review**

Bulgarian version: [terms-of-service.bg.md](terms-of-service.bg.md). Related: [privacy notice](privacy-notice.en.md), [cookie notice](cookie-notice.en.md).

Version: [version number, recorded with each acceptance in identity-service `consent(kind, version, given_at)`]. In force from: [date].

Drafting notes for the lawyer: everything below describes what the platform does today, taken from the service contracts in the repository. Items marked [verify] are legal choices or facts that must be checked. Square-bracket placeholders (`[...]`) are company details, prices and addresses that are not in the repository and must not be invented.

## 1. Who we are and what these terms cover

1.1 The service is provided by [company name, legal form, UIC/EIK, registered address, e-mail, VAT number if any] ("we"). Contact for these terms: [e-mail].

1.2 These terms govern your use of the tax-filler web app, the mobile apps (iOS, Android) and the related interfaces ("the service") by an individual ("you") who prepares a personal annual income tax return, and by the staff of an accounting firm who use the accountant mode. Section 11 adds terms for accounting firms.

1.3 You accept these terms when you create an account. We record which version you accepted and when. If we change the terms in a way that affects you, we ask you to accept the new version before you continue [verify: how and how far in advance changes are announced; consumer-law limits on unilateral changes].

## 2. What the service does

2.1 The service guides you through the annual tax return of an individual in Bulgaria (annual tax return under Art. 50 of the Personal Income Tax Act, form 2001 and its appendices), for the tax year you choose. It:

- asks questions in an interview, and shows only the questions that apply to your answers;
- reads data from documents you upload (for example certificates and notarial deeds) by a scanner we run ourselves, with no cloud OCR and no AI language model, and shows you what it found so that you confirm or correct every value;
- calculates the tax, the reliefs and the amount to pay or to be refunded with the rules for the tax year in force, and shows how each number came about;
- prepares the form 2001 as a PDF and a step-by-step filing pack, with the values in the order the National Revenue Agency (NRA) portal asks for them;
- reminds you of deadlines by e-mail, push message or in the app, as you choose in your settings;
- lets you give an accountant access to your case (section 6) and see who has looked at your data.

2.2 **We do not file your return for you.** Submission to the NRA is done by you (or the accountant you authorise) in the NRA's own channels, with your own electronic signature or other means the NRA accepts. The service has no function that submits a return to the NRA [verify: keep in step with any future submission feature].

2.3 Amounts follow the currency of the tax year: Bulgarian lev (BGN) up to tax year 2025 and euro (EUR) from tax year 2026, at the fixed rate of 1.95583 BGN per EUR. [verify]

## 3. What the service is not

3.1 The service is an aid, not tax advice or legal advice, and we are not a licensed tax adviser or an accounting firm. The rules in the service reflect our reading of the law at the time of the release for each tax year; some rules are marked internally as awaiting verification against official sources [verify: whether and how this is disclosed to users].

3.2 The result is only as good as your answers and documents and as the rules for your tax year. You are responsible for checking the data, the figures and the completed return before you file it, and for filing on time. If your situation is complicated or you are in doubt, ask a qualified accountant or the NRA.

3.3 Some situations the service cannot handle. When it reaches one, it stops and tells you so rather than giving a figure.

## 4. Your account

4.1 You need an e-mail address and a password, and you must verify the address. You can add a second step (authenticator app code) and we recommend it. You keep your credentials secret and tell us if you suspect misuse. Five wrong passwords lock the account for 15 minutes.

4.1a Where we offer it, you can instead sign in with your Google account. Google then only confirms who you are to us; Google's own terms and privacy policy govern your Google account, and we are not responsible for them. You can unlink Google in your account settings as long as your account has a password. Details are in the [privacy notice](privacy-notice.en.md). [verify: whether to keep this clause until the sign-in is live]

4.2 You must be at least [age, verify: Bulgarian civil-law capacity and the digital-consent age under Art. 8 GDPR as applied in Bulgaria] and the information you give must be true and about yourself, or about a person for whom you are entitled to act.

4.3 One person, one account. You may not share your account.

## 5. Your data and documents

5.1 You own your data. You give us the right to process it only as needed to provide the service, as described in the [privacy notice](privacy-notice.en.md). We do not sell your data and do not use the content of your documents or answers for advertising.

5.2 You may upload documents that contain data of other people (for example the other parent, a tenant or an employer's staff) only where you are entitled to use those data for your own tax return. We process them only to prepare your return.

5.3 You can download everything we hold about you as one JSON file ("Download my data") and delete your account yourself; see the privacy notice for the details and for what we must keep by law.

## 6. Accountants acting for you

6.1 You can invite an accounting firm or accountant to work on your case. The firm sees what you allow, for the time you set, and you can end the access at any time. What the accountant does is recorded in an access log you can read ("who saw my data").

6.2 An accountant can prepare your return but cannot submit it in your name through the service, cannot export your data or delete your account; those you do in person.

6.3 The accountant's work for you is a separate agreement between you and the firm. We are not a party to it and are not responsible for the firm's advice or fees, except for the firm's use of our service. [verify: allocation of roles between us and the firm]

## 7. Fees and payment

7.1 [Describe the plans, prices, VAT and what is free: not yet defined in the repository. The billing module for plans and checkout is not built; the repository has invoicing for firms and a hosted-checkout adapter with only a test provider.]

7.2 Payments are made on the payment provider's page: [payment provider, placeholder]. We do not receive or store your card number.

7.3 Consumer right of withdrawal and refunds: [verify: the 14-day right of withdrawal under the Consumer Protection Act for distance contracts and its exception for digital content or services started with your express consent and acknowledgement that you lose the right once performance starts; text of the acknowledgement; refund policy].

## 8. Acceptable use

You may not: use the service for anything other than preparing a tax return for yourself or someone you are entitled to act for; try to get into other people's accounts or data; upload malware or unlawful content; overload or probe the service (rate limits apply, for example three data exports per hour); copy or resell the service; use automated means to bypass limits.

## 9. Availability and changes

9.1 We aim to keep the service available, especially before the filing deadlines (30 April for the annual return [verify]), but we do not promise uninterrupted operation. We may carry out maintenance and may change or remove features. If we withdraw a paid feature, we refund the unused part [verify].

9.2 Tax rules change each year. When a rule pack is updated, your case continues with the latest rules for its tax year, and your answers are kept; a figure may change and the service shows that it did.

## 10. Liability

10.1 Nothing in these terms limits liability that cannot be limited by law, including for intent or gross negligence and, for consumers, rights under mandatory consumer law. [verify]

10.2 Subject to that, we are liable for damage that is a typical and foreseeable result of our breach, up to [cap: amount or fees paid in the last 12 months; verify admissibility for consumers]. We are not liable for penalties, interest or tax that result from wrong or incomplete answers, wrong documents, a late filing, or not following our warnings, or for the content of a return you filed. [verify]

## 11. Accounting firms and their staff (accountant mode)

11.1 A firm that registers uses the service for its clients. The firm is responsible to its clients, and for having a lawful basis and any client agreement or authorisation needed, including the client's authorisation to access the client's tax data. [verify]

11.2 The firm is the controller of its clients' data that it enters or imports, and we process it on its behalf under a data processing agreement: [DPA, placeholder; verify roles]. The firm's anti-money-laundering files kept in the service are the firm's records, and the firm decides how long to keep them.

11.3 The firm sets roles and permissions for its staff and is responsible for their use. Access of the firm's staff to client data is recorded in the firm's access log, and clients can see it.

11.4 Fees for firms: [firm plans and invoicing terms, placeholder].

## 12. Ending the agreement

12.1 You can stop at any time and delete your account (privacy notice, "Your rights"). We delete or anonymise your data as described there, except what the law makes us keep.

12.2 We may suspend or close an account for a serious or repeated breach of these terms, after a warning where possible, and at once where needed for security or to comply with law. [verify: notice period and refund]

## 13. Intellectual property

The service, its software, texts, rule packs and design belong to us or our licensors. You get a personal, non-exclusive, non-transferable right to use them under these terms. What you enter and upload stays yours.

## 14. Complaints and disputes

14.1 Send complaints to [complaints e-mail]. We answer within [period; verify].

14.2 Bulgarian law applies. Consumers keep the protection of the mandatory rules of the country where they live. Disputes go to the competent Bulgarian court; [verify: venue clause for consumers]. Consumers can also use out-of-court dispute resolution through [verify: the Consumer Protection Commission and any conciliation commission in Bulgaria, and the status of the EU online dispute resolution platform].

14.3 Information required for electronic commerce (Electronic Commerce Act) and the consumer information duties: [verify: complete this section with the provider details, register entries and supervisory authority].

## 15. General

If a provision is invalid, the rest remains. We may assign these terms to a successor of the business and tell you. [verify]
