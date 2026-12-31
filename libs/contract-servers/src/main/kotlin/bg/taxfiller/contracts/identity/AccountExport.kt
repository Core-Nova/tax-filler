// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `AccountExport` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AccountExport(
    val account: AccountExportAccount,
    val consents: List<AccountExportConsentsItem>,
    val sessions: List<AccountExportSessionsItem>,
    val mfa: AccountExportMfa,
    val phone: AccountExportPhone? = null,
    val linkedAccounts: List<AccountExportLinkedAccountsItem>? = null,
    val accountantProfile: AccountExportAccountantProfile? = null,
    val accessGiven: List<AccountExportAccessGivenItem>? = null,
    val acceptances: List<AccountExportAcceptancesItem>? = null,
)
