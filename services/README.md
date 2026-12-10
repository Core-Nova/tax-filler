# Services

One folder per service. Services depend on `libs/`, never on each other, and talk over HTTP and events
only (enforced by `verifyModuleBoundaries`). Each builds, tests and ships alone.

| Service                                                | Stack               | State                                                                                                                                                    | Docs                                   |
| ------------------------------------------------------ | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| [api-gateway](api-gateway/README.md)                   | Kong, DB-less       | Not built yet (Kong config lives in `deploy/k8s/base/apps/kong`)                                                                                         | [SKILL](api-gateway/SKILL.md)          |
| [identity-service](identity-service/README.md)         | Kotlin, Spring Boot | Built, port 8081                                                                                                                                         | [SKILL](identity-service/SKILL.md)     |
| [tax-engine](tax-engine/README.md)                     | Kotlin, Spring Boot | Built, port 8083                                                                                                                                         | [SKILL](tax-engine/SKILL.md)           |
| [filing-service](filing-service/README.md)             | Kotlin, Spring Boot | Built, port 8084                                                                                                                                         | [SKILL](filing-service/SKILL.md)       |
| [document-service](document-service/README.md)         | Python, FastAPI     | Built, port 8085                                                                                                                                         | [SKILL](document-service/SKILL.md)     |
| [notification-service](notification-service/README.md) | Kotlin, Spring Boot | Built: e-mail command (templates); AX11 catalogue, preferences, quiet hours, push (Expo), SMS and Viber adapters, device tokens, in-app inbox; `firm.notifications`; port 8086 | [SKILL](notification-service/SKILL.md) |
| [submission-service](submission-service/README.md)     | Kotlin, Spring Boot | Not built yet                                                                                                                                            | [SKILL](submission-service/SKILL.md)   |
| [billing-service](billing-service/README.md)           | Kotlin, Spring Boot | Built (AX10): firm invoicing (invoices with lines and VAT, numbering per firm, issue, credit notes, extra work, write-offs; payments, provider webhook, portal checkout, reminders, overdue sweep, settings, pause on overdue); `firm.billing`; port 8096 | [SKILL](billing-service/SKILL.md)      |
| [audit-service](audit-service/README.md)               | Kotlin, Spring Boot | Built (PV09): decision trail, "who saw my data", chain check; port 8090                                                                                  | [SKILL](audit-service/SKILL.md)        |
| [practice-service](practice-service/README.md)         | Kotlin, Spring Boot | Slice A built (AX06): client groups, entities, contacts, facts, assignments, client access; behind `firm.practice`; port 8091                            | [SKILL](practice-service/SKILL.md)     |
| [work-service](work-service/README.md)                 | Kotlin, Spring Boot | Built (AX07): jobs, tasks, checklists, requests, meetings, slots, NRA letters, approvals, time, capacity, automations, deadlines; `firm.work`; port 8092 | [SKILL](work-service/SKILL.md)         |
| [conversation-service](conversation-service/README.md) | Kotlin, Spring Boot | Slice A built (AX08): mailboxes, signed inbound webhook, triage items; bodies sealed; `firm.conversation`; port 8093 | [SKILL](conversation-service/SKILL.md) |
| [compliance-service](compliance-service/README.md) | Kotlin, Spring Boot | Slice A built (AX09): AML files (answers and rating, checks, beneficial owners, documents, partner approval, review dates); answers and owners sealed; `firm.compliance`; port 8094 | [SKILL](compliance-service/SKILL.md) |
| [admin-service](admin-service/README.md)               | Kotlin, Spring Boot | Built, port 8087                                                                                                                                         | [SKILL](admin-service/SKILL.md)        |

Kotlin services: `.\gradlew.bat :services:<name>:build` (compile, ktlint, detekt, tests).
Layering and function-shape rules: [code guidelines](../docs/engineering/code-guidelines.md).
Index of every document: [docs/README.md](../docs/README.md).
