package bg.taxfiller.records.erasure

import java.util.UUID

/** What is deleted: a whole firm, or one client group of it when [clientId] is given; [requestId] is identity's request. */
data class ErasureScope(
    val requestId: UUID,
    val firmId: UUID,
    val clientId: UUID?,
)

/** What a deletion does with one table. Every table of a service has exactly one rule (`ErasureCoverage` checks it). */
sealed interface TableRule {
    val table: String
}

/**
 * Rows are deleted. [ofFirm] and [ofClient] are SQL conditions with the parameters `:firm`, `:client` and `:before` (the
 * moment the deletion was recorded here). A null [ofClient] means that the table holds nothing of a client group, a null
 * [ofFirm] that its rows outlive the firm for a while and go in another way ([ErasurePolicy.kept] counts them); [note]
 * then says why. [orderBy] is for a table whose rows refer to each other: the referring ones first, as a batch may end
 * between two of them.
 */
data class Erased(
    override val table: String,
    val ofClient: String?,
    val ofFirm: String? = OF_FIRM,
    val note: String? = null,
    val orderBy: String? = null,
) : TableRule {
    init {
        require((ofClient != null && ofFirm != null) || !note.isNullOrBlank()) { "$table: say why one of the deletions leaves it" }
    }

    companion object {
        const val OF_FIRM = "firm_id = :firm"
        const val OF_CLIENT = "firm_id = :firm and client_id = :client"
    }
}

/** Rows go with their [parent] through `on delete cascade`. */
data class GoesWith(
    override val table: String,
    val parent: String,
) : TableRule

/** Rows stay, or are none of a firm's; [why] says so. */
data class Stays(
    override val table: String,
    val why: String,
) : TableRule

/**
 * Rows that stay, but without what they said about the deleted firm or client group: [set] is SQL, [ofFirm] and [ofClient]
 * the rows of each scope (null: none). Done last, when everything else is gone.
 */
data class Rewritten(
    val table: String,
    val set: String,
    val ofFirm: String? = null,
    val ofClient: String? = null,
)

/**
 * What a service does to delete a firm or a client group: [rules] in the order they run (what refers to a row before the
 * row, the projections that decide who may see something last, so nothing becomes visible half way), then [rewritten].
 */
data class ErasurePlan(
    val rules: List<TableRule>,
    val rewritten: List<Rewritten> = emptyList(),
) {
    val erased: List<Erased> = rules.filterIsInstance<Erased>()

    init {
        val twice =
            rules
                .groupingBy { it.table }
                .eachCount()
                .filterValues { it > 1 }
                .keys
        require(twice.isEmpty()) { "tables with two rules: $twice" }
    }

    companion object {
        /** Tables whose rows carry `firm_id` and `client_id`. */
        fun ofClient(vararg tables: String): List<Erased> = ofClient(tables.toList())

        fun ofClient(tables: List<String>): List<Erased> = tables.map { Erased(it, Erased.OF_CLIENT) }

        /** A table whose rows belong to the firm and to no client group. */
        fun firmOnly(
            why: String,
            vararg tables: String,
        ): List<Erased> = tables.map { Erased(it, null, note = why) }

        /** Rows that name a record of one of [parents] (tables with `id`, `firm_id`, `client_id`) in [column]. */
        fun ofRecords(
            table: String,
            column: String,
            vararg parents: String,
        ): Erased = ofRecords(table, column, parents.toList())

        fun ofRecords(
            table: String,
            column: String,
            parents: List<String>,
        ): Erased = Erased(table, "firm_id = :firm and $column in (${idsOf(parents)})")

        /** The ids of the client group's rows in [tables]. */
        fun idsOf(tables: List<String>): String =
            tables.joinToString(" union all ") { "select id from $it where firm_id = :firm and client_id = :client" }

        /**
         * Stored answers of creates: they repeat a record's content and name no client group in a column, so all of the
         * firm's from before the deletion go. A create that is sent again after that moment is made again.
         */
        val IDEMPOTENCY_KEYS =
            Erased("idempotency_key", "firm_id = :firm and created_at < :before")

        /**
         * Announcements of the outbox, published or not. Access decisions stay (audit-service keeps them as evidence), and
         * so do this deletion's own messages.
         */
        val OUTBOX =
            Erased(
                "outbox_event",
                "payload ->> 'firmId' = :firm::text and payload ->> 'clientId' = :client::text and created_at < :before and $NOT_EVIDENCE",
                "payload ->> 'firmId' = :firm::text and created_at < :before and $NOT_EVIDENCE",
            )

        /**
         * For a service whose outbox still has to carry what the deletion itself caused (an ended membership, a deleted
         * return): only what was sent goes. The relay's own clean-up takes the rest.
         */
        val SENT_OUTBOX =
            Erased(
                "outbox_event",
                "${OUTBOX.ofClient} and published_at is not null",
                "${OUTBOX.ofFirm} and published_at is not null",
            )

        /** The mark that a deletion happened: ids, times and counts. */
        val MARK = Stays("scope_erasure", "the record of the deletion itself: ids, times and counts; keeps late events out")

        val FLYWAY = Stays("flyway_schema_history", "the versions of the schema")

        private const val NOT_EVIDENCE = "subject not like 'audit.%' and subject not like 'identity.firm.erasure%'"

        /** The projections every firm service with portal contacts has; last, as they decide who may see something. */
        val ACCESS =
            listOf(
                Erased(
                    "projection_time",
                    "firm_id = :firm and (key = :client::text or (kind = 'portal_access' and key in " +
                        "(select access_id::text from portal_access where firm_id = :firm and client_id = :client)))",
                ),
                Erased("portal_access", Erased.OF_CLIENT),
                Erased("client_access", Erased.OF_CLIENT),
                Erased("member_status", null, note = MEMBERS),
            )

        const val MEMBERS = "the firm's members, no client group in it"
    }
}
