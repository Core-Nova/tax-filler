package bg.taxfiller.practice.repository

import bg.taxfiller.records.erasure.Erased
import bg.taxfiller.records.erasure.ErasurePlan
import bg.taxfiller.records.erasure.GoesWith
import bg.taxfiller.records.erasure.Stays
import bg.taxfiller.records.erasure.TableRule

/**
 * V48 (ADR 0007): what the deletion of a firm or of one client group does with every table of practice-service. The
 * evidence of a signature or a consumer contract never changes (its triggers refuse an update), but it goes with the
 * client group once nothing stands against that any more.
 */
object PracticeErasure {
    private const val CONTACTS = "select id from contact where firm_id = :firm and client_id = :client"

    /** A lead names the client group it became in its data; its own `client_id` is its own id. */
    private const val LEADS = "select id from lead where firm_id = :firm and data ->> 'clientId' = :client::text"

    /** Records of a client group, each before what it refers to. */
    private val RECORDS =
        listOf(
            "engagement",
            "proposal",
            "poa",
            "kep",
            "intake_form",
            "client_portal_access",
            "related_person",
            "assignment",
            "fact",
            "contact",
            "entity",
            "client_group",
        )

    private val DETAILS: List<TableRule> =
        listOf(
            Erased("record_activity", "firm_id = :firm and record_id in (${ErasurePlan.idsOf(RECORDS)} union all $LEADS)"),
            ErasurePlan.IDEMPOTENCY_KEYS,
            ErasurePlan.OUTBOX,
            ErasurePlan.ofRecords("authority_alert", "record_id", "poa", "kep"),
            Erased("contact_consent", "firm_id = :firm and contact_id in ($CONTACTS)"),
            Erased("self_signup", "firm_id = :firm and (client_id = :client or lead_id in ($LEADS))"),
            ErasurePlan.ofRecords("poa_approval", "poa_id", "poa"),
            Erased("held_start", Erased.OF_CLIENT),
            Erased("consumer_contract", Erased.OF_CLIENT),
            GoesWith("consumer_information", "proposal"),
            GoesWith("signature_request", "proposal"),
            GoesWith("signature_event", "proposal"),
            GoesWith("proposal_acceptance", "proposal"),
            GoesWith("proposal_reminder", "proposal"),
            GoesWith("proposal_renewal", "proposal"),
            GoesWith("proposal_fee_letter", "proposal"),
            GoesWith("poa_acceptance", "poa"),
            Erased("lead", "firm_id = :firm and data ->> 'clientId' = :client::text"),
        )

    private val OF_THE_FIRM: List<TableRule> =
        listOf(Erased("service", Erased.OF_CLIENT)) +
            ErasurePlan.firmOnly(
                "the firm's own name, page and settings",
                "firm_branding",
                "firm_public_page",
                "firm_legal_details",
            ) + ErasurePlan.firmOnly(ErasurePlan.MEMBERS, "member_role", "member_event_at") +
            Stays("retired_page_address", "a hash of the page's address, so that no other firm gets the people who follow an old link")

    val PLAN =
        ErasurePlan(
            DETAILS + ErasurePlan.ofClient(RECORDS + "client_aml_gate") + OF_THE_FIRM + ErasurePlan.ACCESS + ErasurePlan.MARK +
                ErasurePlan.FLYWAY,
        )
}
