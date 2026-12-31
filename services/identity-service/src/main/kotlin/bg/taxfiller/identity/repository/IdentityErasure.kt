package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.ExpectedFirmErasureServices
import bg.taxfiller.messaging.KeptRecords
import bg.taxfiller.records.erasure.Erased
import bg.taxfiller.records.erasure.ErasurePlan
import bg.taxfiller.records.erasure.ErasurePolicy
import bg.taxfiller.records.erasure.ErasureScope
import bg.taxfiller.records.erasure.GoesWith
import bg.taxfiller.records.erasure.Rewritten
import bg.taxfiller.records.erasure.Stays
import bg.taxfiller.records.erasure.TableRule
import org.springframework.jdbc.core.simple.JdbcClient

/**
 * V48 (ADR 0007): what the deletion of a firm or of one client group does with every table of identity-service. People keep
 * their accounts; what tied them to the firm goes. The firm row stays as an empty shell: the firm's acceptances of our
 * contract documents and the clients' own grants name it.
 */
object IdentityErasure {
    private const val ACCESSES = "select portal_access_id from portal_contact where firm_id = :firm and client_id = :client"
    private const val NOT_OF_A_CLIENT_GROUP = "the firm's members, no client group in it"
    private const val WORKSPACE_CLIENTS = "a client of the firm's workspace (AC06), who is no client group"

    private val OF_THE_FIRM: List<TableRule> =
        ErasurePlan.firmOnly(NOT_OF_A_CLIENT_GROUP, "absence", "membership", "firm_invitation") +
            Erased("contact_invitation", "firm_id = :firm and portal_access_id in ($ACCESSES)") +
            Erased("signup_origin", "firm_id = :firm and portal_access_id in ($ACCESSES)") +
            Erased("portal_contact", Erased.OF_CLIENT) +
            Erased("approval_link", null, "workspace_id = :firm", WORKSPACE_CLIENTS) +
            Erased("managed_client", null, "workspace_id = :firm", WORKSPACE_CLIENTS) +
            Erased("taxpayer", null, "kind = 'managed' and workspace_id = :firm", WORKSPACE_CLIENTS) +
            GoesWith("client_claim", "taxpayer") +
            ErasurePlan.SENT_OUTBOX

    private val KEPT: List<TableRule> =
        listOf(
            Stays("firm", "an empty shell (id and times): the acceptances and the clients' grants name it; its name and domain go"),
            Stays("workspace", "the same shell for the firm's workspace: an id and a time"),
            Stays(
                "legal_acceptance",
                "which contract documents were accepted for the firm, by which account, when: our evidence of the contract",
            ),
            Stays("delegation_grant", "the client's own record of whom they gave access to; ended when the deletion starts"),
            Stays("firm_erasure_request", "the record of the deletion: who asked and confirmed (ids), when"),
            Stays("firm_erasure_service", "the record per service: counts and codes"),
        )

    private val OF_ACCOUNTS: List<TableRule> =
        listOf(
            "app_user",
            "role_assignment",
            "one_time_token",
            "consent",
            "consent_record",
            "user_totp",
            "recovery_code",
            "user_erasure",
            "authorization_session",
            "retired_refresh_token",
            "oauth2_authorization",
            "delegation_invitation",
            "break_glass_session",
            "known_device",
            "external_identity",
            "account_reauthentication",
            "browser_session_cutoff",
            "accountant_profile",
            "workspace_member",
            "email_change",
            "account_phone",
            "phone_verification",
            "legal_change_notice",
            "inactivity_warning",
        ).map { Stays(it, "a person's account, not the firm's: it goes with the account") }

    private val OF_THE_SERVICE: List<TableRule> =
        listOf(
            "rate_limit_hit",
            "signing_key",
        ).map { Stays(it, "the service's own, no firm in it") }

    val PLAN =
        ErasurePlan(
            OF_THE_FIRM + KEPT + OF_ACCOUNTS + OF_THE_SERVICE + ErasurePlan.MARK + ErasurePlan.FLYWAY,
            listOf(
                Rewritten("app_user", "active_firm_id = null", ofFirm = "active_firm_id = :firm"),
                Rewritten("firm", "name = 'deleted', mail_domain = null, deleted_at = now(), updated_at = now()", ofFirm = "id = :firm"),
            ),
        )

    const val SERVICE = ExpectedFirmErasureServices.IDENTITY
}

/** Nothing here stands against a deletion; the acceptances of our contract documents stay and are counted. */
class IdentityErasurePolicy(
    private val jdbc: JdbcClient,
) : ErasurePolicy {
    override fun reasonsAgainst(scope: ErasureScope): List<String> = emptyList()

    override fun kept(scope: ErasureScope): List<KeptRecords> {
        if (scope.clientId != null) return emptyList()
        val acceptances =
            jdbc
                .sql("select count(*) from legal_acceptance where firm_id = ?")
                .param(scope.firmId)
                .query(Long::class.java)
                .single()
        return if (acceptances == 0L) emptyList() else listOf(KeptRecords(CONTRACT_EVIDENCE, acceptances))
    }

    companion object {
        /** The code of what stays (contract `kept.reason`). */
        const val CONTRACT_EVIDENCE = "contract_evidence"
    }
}
