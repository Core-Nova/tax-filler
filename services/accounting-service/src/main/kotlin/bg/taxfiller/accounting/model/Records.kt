package bg.taxfiller.accounting.model

import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.RecordStatus
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.FirmRole
import bg.taxfiller.security.authz.FirmRoleBundles
import bg.taxfiller.security.authz.Permission
import java.time.Instant
import java.util.UUID

/** Who acts: the verified token in its active firm (`ws`), or the system (events). Never the request. */
data class Caller(
    val principal: Principal?,
    val firmId: UUID,
) {
    /** The account id (token `sub`), or `system`. */
    val sub: String get() = principal?.subject ?: SYSTEM_ID

    /** The person to name in history lines (token `act.sub`, else `sub`), or `system`. */
    val actorId: String get() = principal?.auditActor ?: SYSTEM_ID

    /** The person to name in events (null when the system acted). */
    val eventActorId: String? get() = principal?.auditActor

    /**
     * Whether a firm role of the caller holds [permission]: only for the actions a record offers. Every request is still
     * decided by the permission guard. The system holds none.
     */
    fun may(permission: String): Boolean {
        val wanted = Permission.fromKey(permission) ?: return false
        return principal
            ?.wsRoles
            .orEmpty()
            .mapNotNull { FirmRole.fromKey(it) }
            .mapNotNull { FirmRoleBundles.BY_ROLE[it] }
            .any { wanted in it.permissions }
    }

    companion object {
        const val SYSTEM_ID = "system"
    }
}

/** Catalogue keys used here (contracts/permissions/catalogue.yaml). */
object AccountingPermissions {
    const val READ = "accounting.read"
    const val WRITE = "accounting.write"
    const val CLOSE = "accounting.close"
    const val PAYROLL_READ = "accounting.payroll.read"
    const val PAYROLL_WRITE = "accounting.payroll.write"
    const val PAYROLL_CLOSE = "accounting.payroll.close"
    const val CLIENT_OFFBOARD = "client.offboard"
    const val CLIENT_RESTRICTED_READ = "client.restricted.read"
}

/** The record types of the service: the `type` on the wire, in history lines and in `@Requires`. */
object RecordTypes {
    const val PROFILE = "accounting_profile"
    const val VAT_PERIOD = "vat_period"
    const val VAT_ENTRY = "vat_entry"
    const val PAYROLL_PERSON = "payroll_person"
    const val PAYROLL_CONTRACT = "payroll_contract"
    const val PAYROLL_ABSENCE = "payroll_absence"
    const val PAYROLL_CIVIL_PAYMENT = "payroll_civil_payment"
    const val PAYROLL_RUN = "payroll_run"
    const val BOOK_ACCOUNT = "book_account"
    const val JOURNAL_ENTRY = "journal_entry"
    const val BANK_MOVEMENT = "bank_movement"
    const val FIXED_ASSET = "fixed_asset"
    const val BOOK_MONTH = "book_month"
    const val BOOK_YEAR = "book_year"
    const val CORPORATE_YEAR = "corporate_year"
}

/** One stored record of a client entity: [data] is the type's own fields. */
data class Stored<T>(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID,
    val entityId: UUID,
    val version: Int,
    val status: String,
    val data: T,
    val createdAt: Instant,
    val updatedAt: Instant,
)

/** A record as a caller sees it: its state, what they may do now and why it no longer changes. */
data class RecordView<T>(
    val type: String,
    val record: Stored<T>,
    val status: RecordStatus,
    val actions: List<RecordAction>,
    val lock: RecordLock?,
)

/** A page of records; [counts] per status only on the first page. */
data class PageView<T>(
    val items: List<RecordView<T>>,
    val nextCursor: String?,
    val counts: Map<String, Int>?,
)

/** Which records a list shows: the filters every type has, and where the page starts. */
data class ListQuery(
    val client: UUID? = null,
    val entity: UUID? = null,
    val status: String? = null,
    val limit: Int = DEFAULT_LIMIT,
    val cursor: String? = null,
) {
    companion object {
        const val DEFAULT_LIMIT = 50
        const val MAX_LIMIT = 100

        /** A month can hold thousands of ledger entries, so their list takes bigger pages. */
        const val MAX_ENTRY_LIMIT = 500
    }
}

/** Whose view a list is: records of restricted clients are left out unless [sub] is assigned or [seeRestricted]. */
data class Viewer(
    val firmId: UUID,
    val sub: String,
    val seeRestricted: Boolean,
) {
    companion object {
        fun of(caller: Caller) = Viewer(caller.firmId, caller.sub, caller.may(AccountingPermissions.CLIENT_RESTRICTED_READ))
    }
}
