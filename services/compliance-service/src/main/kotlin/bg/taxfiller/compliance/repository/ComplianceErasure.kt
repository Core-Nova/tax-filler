package bg.taxfiller.compliance.repository

import bg.taxfiller.records.erasure.Erased
import bg.taxfiller.records.erasure.ErasurePlan
import bg.taxfiller.records.erasure.TableRule
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.LocalDate
import java.util.UUID

/**
 * V48 (ADR 0007): what the deletion of a firm or of one client group does with every table of compliance-service. The
 * anti-money-laundering files of a deleted firm stay, sealed and out of everybody's reach, until the period of each has
 * run out (ЗМИП `[verify]`); then the retention sweep deletes them as it always does. A client group goes only when none of
 * its files is left.
 */
object ComplianceErasure {
    private const val UNTIL_THE_SWEEP = "kept until the retention period of the file is over; the retention sweep deletes it with the file"

    private fun ofFile(table: String): Erased =
        Erased(
            table,
            "firm_id = :firm and aml_file_id in (select id from aml_file where firm_id = :firm and client_id = :client)",
            ofFirm = null,
            note = UNTIL_THE_SWEEP,
        )

    private const val FILES = "select id from aml_file where firm_id = :firm"
    private const val ROUNDS =
        "select id from aml_round where firm_id = :firm and aml_file_id in ($FILES and client_id = :client)"

    private val RULES: List<TableRule> =
        listOf(
            Erased(
                "sealed_content",
                "firm_id = :firm and record_id in ($FILES and client_id = :client union all $ROUNDS)",
                ofFirm = null,
                note = UNTIL_THE_SWEEP,
            ),
            Erased(
                "record_activity",
                "firm_id = :firm and record_id in ($FILES and client_id = :client)",
                "firm_id = :firm and record_id not in ($FILES)",
            ),
            ofFile("aml_round"),
            ofFile("aml_review_reminder"),
            ofFile("aml_id_alert"),
            Erased("aml_file", Erased.OF_CLIENT, ofFirm = null, note = UNTIL_THE_SWEEP),
            ErasurePlan.IDEMPOTENCY_KEYS,
            ErasurePlan.OUTBOX,
            Erased("training_entry", null, note = "the firm's log of its members' training, no client group in it"),
            Erased("client_status", Erased.OF_CLIENT),
        )

    val PLAN = ErasurePlan(RULES + ErasurePlan.ACCESS + ErasurePlan.MARK + ErasurePlan.FLYWAY)
}

/** For the sweeps that work across firms (`aml_file f`): the kept files of a deleted firm are reviewed by nobody any more. */
internal const val FIRM_IS_THERE = "not exists (select 1 from scope_erasure e where e.firm_id = f.firm_id and e.client_id is null)"

/** The files of a firm or of one client group: how many, whether somebody holds one, and the last day one is kept. */
data class AmlFilesLeft(
    val count: Long,
    val held: Boolean,
    /** Null when there is none, or when one of them has no end yet. */
    val keptUntil: LocalDate?,
)

/** Reads in the firm's transaction (V48). */
interface AmlFilesReader {
    fun left(
        firmId: UUID,
        clientId: UUID?,
    ): AmlFilesLeft

    /** Ids of the firm's files. */
    fun idsOf(firmId: UUID): List<UUID>
}

class JdbcAmlFilesReader(
    private val jdbc: JdbcClient,
) : AmlFilesReader {
    override fun left(
        firmId: UUID,
        clientId: UUID?,
    ): AmlFilesLeft {
        val ofClient = if (clientId == null) "" else " and client_id = ?"
        return jdbc
            .sql(
                "select count(*) as files, coalesce(bool_or(data -> 'hold' is not null), false) as held, " +
                    "case when count(*) = count(data ->> 'keepUntil') then max(data ->> 'keepUntil') end as until " +
                    "from aml_file where firm_id = ?$ofClient",
            ).params(listOfNotNull(firmId, clientId))
            .query { rs, _ ->
                AmlFilesLeft(rs.getLong("files"), rs.getBoolean("held"), rs.getString("until")?.let(LocalDate::parse))
            }.single()
    }

    override fun idsOf(firmId: UUID): List<UUID> =
        jdbc
            .sql("select id from aml_file where firm_id = ? order by id")
            .param(firmId)
            .query(UUID::class.java)
            .list()
}
