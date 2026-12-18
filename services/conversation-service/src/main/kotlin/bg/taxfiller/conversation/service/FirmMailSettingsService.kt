package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.dto.FirmMailSettingsInput
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.DnsLookup
import bg.taxfiller.conversation.model.DomainRecord
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.FirmMailSettings
import bg.taxfiller.conversation.model.FirmMailView
import bg.taxfiller.conversation.model.RecordTables
import bg.taxfiller.conversation.model.ValidationFailedException
import bg.taxfiller.conversation.repository.FirmMailStore
import bg.taxfiller.records.DuplicateRecordException
import bg.taxfiller.web.NotFoundException
import java.time.Clock
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/**
 * Our side of the mail domains (config): the domain firm addresses live on, the SPF include, the host the firms' DKIM
 * CNAMEs point at (the provider keeps those keys, never this database) and where DMARC reports go.
 */
data class MailDomains(
    val domain: String,
    val spfInclude: String,
    val dkimTarget: String,
    val dmarcReports: String,
)

/** What the settings service works with: the flag, its storage, the record store (mailbox check), DNS and the domains. */
class FirmMailSettingsParts(
    val flags: FeatureFlags,
    val store: FirmMailStore,
    val records: RecordStore,
    val dns: DnsLookup,
    val domains: MailDomains,
)

/**
 * The firm's mail settings (AF14, flag `firm.mail`, read per firm; off, 404). A partner (`firm.manage`) sets the firm
 * address `<localPart>@<domain>` (unique across firms: 409 `duplicate`), the sender name, the mailbox mail lands in
 * (a mailbox of the firm: 400 `mailboxId` `not_found`) and optionally a custom domain. A new or changed domain is
 * `pending` with a new DKIM selector; `verify` looks its SPF, DKIM (CNAME to our signing host) and DMARC records up and
 * moves it to `verified` (all three found) or `failed`. Replies go out from the custom domain only once verified.
 */
class FirmMailSettingsService(
    private val transactions: FirmTransactions,
    private val parts: FirmMailSettingsParts,
    private val clock: Clock,
) {
    fun read(caller: Caller): FirmMailView {
        requireOn(caller)
        return view(transactions.inFirm(caller.firmId) { parts.store.settings(caller.firmId) })
    }

    fun save(
        caller: Caller,
        input: FirmMailSettingsInput,
    ): FirmMailView {
        requireOn(caller)
        val saved =
            transactions.inFirm(caller.firmId) {
                input.mailboxId?.let {
                    parts.records.reader.find(RecordTables.MAILBOX, caller.firmId, it)
                        ?: throw ValidationFailedException("mailboxId", "not_found")
                }
                val before = parts.store.settings(caller.firmId)
                val next = merged(caller, before, input)
                if (!parts.store.save(next)) throw DuplicateRecordException()
                next
            }
        return view(saved)
    }

    /** Looks the custom domain's records up (outside any transaction) and keeps the result. 400 `customDomain` `required` without one. */
    fun verify(caller: Caller): FirmMailView {
        requireOn(caller)
        val current = transactions.inFirm(caller.firmId) { parts.store.settings(caller.firmId) } ?: throw NotFoundException()
        if (current.customDomain == null) throw ValidationFailedException("customDomain", "required")
        val checks = records(current).associate { it.purpose to found(it) }
        val now = clock.instant()
        val all = checks.values.all { it }
        val checked =
            current.copy(
                domainStatus = if (all) FirmMailSettings.VERIFIED else FirmMailSettings.FAILED,
                checks = checks,
                checkedAt = now,
                verifiedAt = if (all) current.verifiedAt ?: now else null,
                updatedAt = now,
                updatedBy = caller.actorId,
            )
        val kept =
            transactions.inFirm(caller.firmId) {
                val fresh = parts.store.settings(caller.firmId)
                // a change of the domain while DNS was asked wins: the check was for the old one
                if (fresh == null || fresh.customDomain != current.customDomain || fresh.dkimSelector != current.dkimSelector) {
                    fresh
                } else {
                    checked.copy(localPart = fresh.localPart, displayName = fresh.displayName, mailboxId = fresh.mailboxId).also {
                        parts.store.save(it)
                    }
                }
            }
        return view(kept)
    }

    /** Whether `firm.mail` is on for [firmId]. */
    fun enabled(firmId: java.util.UUID): Boolean = parts.flags.enabled(FeatureFlags.MAIL, firmId.toString(), emptySet())

    private fun requireOn(caller: Caller) {
        if (!enabled(caller.firmId)) throw NotFoundException()
    }

    private fun merged(
        caller: Caller,
        before: FirmMailSettings?,
        input: FirmMailSettingsInput,
    ): FirmMailSettings {
        val now = clock.instant()
        val domain = input.customDomain
        val sameDomain = before != null && before.customDomain == domain && before.localPart == input.localPart
        val base =
            FirmMailSettings(
                firmId = caller.firmId,
                localPart = input.localPart!!,
                displayName = input.displayName!!.replace(CONTROL, " ").trim(),
                mailboxId = input.mailboxId,
                customDomain = domain,
                customLocalPart = input.customLocalPart?.takeIf { domain != null },
                domainStatus = if (domain == null) FirmMailSettings.NONE else FirmMailSettings.PENDING,
                dkimSelector = domain?.let { SELECTOR.format(now) },
                checkedAt = null,
                verifiedAt = null,
                checks = emptyMap(),
                updatedAt = now,
                updatedBy = caller.actorId,
            )
        if (!sameDomain || domain == null) return base
        return base.copy(
            domainStatus = before!!.domainStatus,
            dkimSelector = before.dkimSelector,
            checkedAt = before.checkedAt,
            verifiedAt = before.verifiedAt,
            checks = before.checks,
        )
    }

    private fun view(settings: FirmMailSettings?): FirmMailView {
        if (settings == null) return FirmMailView(null, null, null, emptyList())
        val address = "${settings.localPart}@${parts.domains.domain}"
        return FirmMailView(settings, address, fromAddress(settings, address), records(settings))
    }

    /** The DNS records of the custom domain, with what the last check found. */
    fun records(settings: FirmMailSettings): List<DomainRecord> {
        val domain = settings.customDomain ?: return emptyList()
        val selector = settings.dkimSelector ?: return emptyList()
        val d = parts.domains
        return listOf(
            DomainRecord(SPF, "TXT", domain, "v=spf1 include:${d.spfInclude} ~all", settings.checks[SPF]),
            DomainRecord(
                DKIM,
                "CNAME",
                "$selector._domainkey.$domain",
                "${settings.localPart}-$selector._domainkey.${d.dkimTarget}",
                settings.checks[DKIM],
            ),
            DomainRecord(DMARC, "TXT", "_dmarc.$domain", "v=DMARC1; p=quarantine; rua=mailto:${d.dmarcReports}", settings.checks[DMARC]),
        )
    }

    private fun found(record: DomainRecord): Boolean =
        when (record.purpose) {
            SPF -> parts.dns.txt(record.name).any { spfIncludes(it, parts.domains.spfInclude) }
            DKIM -> parts.dns.cname(record.name).any { it.trimEnd('.').equals(record.value, ignoreCase = true) }
            else -> parts.dns.txt(record.name).any { it.trim().startsWith("v=DMARC1", ignoreCase = true) }
        }

    private fun spfIncludes(
        txt: String,
        include: String,
    ): Boolean {
        val terms = txt.trim().split(Regex("\\s+"))
        return terms.firstOrNull().equals("v=spf1", ignoreCase = true) && terms.any { it.equals("include:$include", ignoreCase = true) }
    }

    companion object {
        const val SPF = "spf"
        const val DKIM = "dkim"
        const val DMARC = "dmarc"
        private val CONTROL = Regex("[\\p{Cntrl}]")
        private val SELECTOR = DateTimeFormatter.ofPattern("'tf'yyyyMM").withZone(ZoneOffset.UTC)

        /** The address replies go out from: the custom domain's once verified, else the firm address on ours. */
        fun fromAddress(
            settings: FirmMailSettings,
            address: String,
        ): String {
            val domain = settings.customDomain
            if (domain == null || settings.domainStatus != FirmMailSettings.VERIFIED) return address
            return "${settings.customLocalPart ?: settings.localPart}@$domain"
        }
    }
}
