# Architecture decision records

Short records of decisions that shape the monorepo: what was decided, why, and what it costs. One file per
decision, numbered in the order they were made (`0001-<short-title>.md`) and never renumbered. A changed
decision gets a new record that supersedes the old one; the old record keeps its text and gets a status line
pointing to the new one.

Each record has: status and date, context, decision, consequences, and the alternatives considered.

## Records

| No.                                                     | Decision                                            | Status               |
| ------------------------------------------------------- | --------------------------------------------------- | -------------------- |
| [0001](0001-one-react-native-codebase.md)               | One React Native codebase for phone and web         | Accepted             |
| [0002](0002-google-sign-in-through-identity-service.md) | Sign in with Google through identity-service        | Accepted             |
| [0003](0003-rest-bff-vs-graphql.md)                     | REST BFF, GraphQL in the BFF, or gateway federation | Rejected for GraphQL |
| [0006](0006-no-certificate-pinning-on-the-phone.md)     | No certificate pinning in the phone app             | Accepted             |
| [0007](0007-deletion-of-a-firm-and-of-a-client-group.md) | Deletion of a firm and of a client group, with a confirmation per service | Accepted, legal points `[verify]` |
