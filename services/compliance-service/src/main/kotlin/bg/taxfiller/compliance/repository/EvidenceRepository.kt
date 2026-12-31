package bg.taxfiller.compliance.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** Which firm files the AML files of a firm still reference; runs in the firm's transaction. */
fun interface EvidenceReferences {
    /**
     * Those of [documentIds] that an AML file of [firmId] still references, a superseded reference included (it is kept
     * as long as its file). Two transactions of a firm that let go of evidence wait for each other here, so of two AML
     * files deleted at once the second sees that the first is gone, and the shared evidence is released.
     */
    fun referenced(
        firmId: UUID,
        documentIds: Collection<UUID>,
    ): Set<UUID>
}

class JdbcEvidenceRepository(
    private val jdbc: JdbcClient,
) : EvidenceReferences {
    override fun referenced(
        firmId: UUID,
        documentIds: Collection<UUID>,
    ): Set<UUID> {
        if (documentIds.isEmpty()) return emptySet()
        jdbc
            .sql("select 1 from (select pg_advisory_xact_lock(hashtextextended(?, 0))) as waited")
            .param("aml_evidence:$firmId")
            .query(Int::class.java)
            .single()
        return jdbc
            .sql(
                "select distinct d.reference ->> 'documentId' from aml_file f " +
                    "cross join lateral jsonb_array_elements(coalesce(f.data -> 'documents', '[]'::jsonb)) as d(reference) " +
                    "where f.firm_id = :firm and d.reference ->> 'documentId' in (:ids)",
            ).param("firm", firmId)
            .param("ids", documentIds.map { it.toString() })
            .query(String::class.java)
            .list()
            .map { UUID.fromString(it) }
            .toSet()
    }
}
