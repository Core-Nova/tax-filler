# Skills

Reference for agents and engineers. Tax-law skills are engineering reference, not legal advice; items
marked `[verify]` must be checked against primary sources before a rule ships.

## Design

- [business-impact](design/business-impact/SKILL.md): prioritisation and trade-offs
- [design-considerations](design/design-considerations/SKILL.md): new features and architectural changes
- [testing](design/testing/SKILL.md): how every test is written

## Review

One skill per area for the review agents ([review-agents.md](../docs/engineering/review-agents.md)); installed into `.claude/skills/` with `pnpm review:install`.

- [review-kotlin](review/review-kotlin/SKILL.md)
- [review-typescript](review/review-typescript/SKILL.md)
- [review-python](review/review-python/SKILL.md)
- [review-shell](review/review-shell/SKILL.md)
- [review-infra](review/review-infra/SKILL.md)
- [test-audit](review/test-audit/SKILL.md)
- [review-architecture](review/review-architecture/SKILL.md)
- [review-rulepack](review/review-rulepack/SKILL.md)

## Tax law, per country

Layout and the move to one folder per country: [tax-law/README.md](tax-law/README.md).

### Bulgaria

- [bg-tax-overview](tax-law/bg/tax-overview/SKILL.md): start here, links the topic skills
- [bg-form-2001-and-appendices](tax-law/bg/form-2001-and-appendices/SKILL.md)
- [bg-income-types-and-rates](tax-law/bg/income-types-and-rates/SKILL.md)
- [bg-reliefs-and-deductions](tax-law/bg/reliefs-and-deductions/SKILL.md)
- [bg-source-documents](tax-law/bg/source-documents/SKILL.md)
- [bg-identifiers-and-validation](tax-law/bg/identifiers-and-validation/SKILL.md)
- [bg-deadlines-and-penalties](tax-law/bg/deadlines-and-penalties/SKILL.md)
- [bg-nra-filing-channels](tax-law/bg/nra-filing-channels/SKILL.md)
- [bg-social-security-self-insured](tax-law/bg/social-security-self-insured/SKILL.md)
- [bg-accountant-workflows](tax-law/bg/accountant-workflows/SKILL.md): a practice's services, compliance calendar, firm roles
- [bg-filing-obligations-by-person](tax-law/bg/filing-obligations-by-person/SKILL.md): who files and pays what, when: profiles, decision list, amounts
- [bg-vat-and-ledgers](tax-law/bg/vat-and-ledgers/SKILL.md): VAT return, ledgers and VIES files field by field, checks, OSS, Intrastat, cash registers
- [bg-payroll-and-insurance](tax-law/bg/payroll-and-insurance/SKILL.md): gross to net, contributions, declarations 1 and 6, employment register
- [bg-corporate-tax-and-accounts](tax-law/bg/corporate-tax-and-accounts/SKILL.md): form 1010, advances, withholding, annual statements, NSI
- [bg-registrations-and-local-taxes](tax-law/bg/registrations-and-local-taxes/SKILL.md): register forms, beneficial owners, certificates, local taxes, БНБ
- [bg-document-catalogue](tax-law/bg/document-catalogue/SKILL.md): 212 document types with fields, cues and build order
- [bg-service-catalogue](tax-law/bg/service-catalogue/SKILL.md): 60 services of an accounting firm with checklists, documents and deadlines

Index of every document: [docs/README.md](../docs/README.md).
