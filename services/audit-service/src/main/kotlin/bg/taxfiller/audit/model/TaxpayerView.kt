package bg.taxfiller.audit.model

/** Whether a record carrying a firm permission may appear in a person's "who saw my data" (V22). */
enum class TaxpayerVisibility {
    /** Shown when the record is about the person (it names them as subject or owner). */
    SHOWN,

    /** Never shown to the person: the firm's own confidential work, such as its anti-money-laundering files. */
    HIDDEN,
}

/**
 * V22, no tipping-off (ЗМИП чл. 80 `[verify]`): what the taxpayer's own access view leaves out. A firm that is an
 * obliged entity must not let a client learn that a check or a report about them exists, so every record of the
 * firm's anti-money-laundering work (compliance-service: AML files, their parts, the training log) stays in the
 * firm's own access log and never reaches the person, whatever the record names as subject or owner. Firm records
 * carry no owner today, so such a record could only reach the person through a delegated or custodian token
 * (`sub` = the taxpayer); this rule holds even then.
 *
 * Every firm permission of the catalogue is decided here ([FIRM_PERMISSIONS]); a test fails when a new one is added
 * without a decision.
 */
object TaxpayerView {
    /** Each `firm` audience permission of contracts/permissions/catalogue.yaml and its visibility to the taxpayer. */
    val FIRM_PERMISSIONS: Map<String, TaxpayerVisibility> =
        keys(
            """
            firm.read firm.manage firm.members.manage audit.read.firm client.read client.write client.assign
            client.offboard client.restricted.read client.special.read proposal.write poa.write job.read job.write job.review job.file
            meeting.write time.submit time.approve invoice.read invoice.issue invoice.credit mail.read mail.send
            triage.manage comment.write automation.manage report.read
            accounting.read accounting.write accounting.close accounting.payroll.read accounting.payroll.write
            accounting.payroll.close
            """,
        ).associateWith { TaxpayerVisibility.SHOWN } +
            keys("aml.read aml.write aml.approve").associateWith { TaxpayerVisibility.HIDDEN }

    /** Permissions whose records the person never sees. */
    val HIDDEN_PERMISSIONS: Set<String> = FIRM_PERMISSIONS.filterValues { it == TaxpayerVisibility.HIDDEN }.keys

    /** Record types of the firm's anti-money-laundering work (compliance-service `aml_file`, `training_entry`). */
    val HIDDEN_RESOURCE_TYPES: Set<String> = setOf("aml_file", "training_entry")

    /** Services that hold only the firm's confidential records: every record they write is left out. */
    val HIDDEN_SERVICES: Set<String> = setOf("compliance-service")

    /** True when a record of [service], [permission] and [resourceType] may be shown to the person. */
    fun shows(
        service: String,
        permission: String,
        resourceType: String,
    ): Boolean = service !in HIDDEN_SERVICES && permission !in HIDDEN_PERMISSIONS && resourceType !in HIDDEN_RESOURCE_TYPES

    private fun keys(text: String): List<String> = text.split(Regex("\\s+")).filter { it.isNotEmpty() }
}
