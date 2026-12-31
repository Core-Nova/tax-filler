package bg.taxfiller.practice.repository

import bg.taxfiller.practice.model.PublicPage
import bg.taxfiller.practice.model.PublicService
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** `firm_public_page`: one row per firm; every call but [firmOfSlug] runs in a transaction bound to that firm. */
interface PublicPageStore {
    /** The firm's page, or [PublicPage.NONE]. */
    fun find(firmId: UUID): PublicPage

    /** Writes the page (one more version); a slug another firm holds throws Spring's `DuplicateKeyException`. */
    fun save(
        firmId: UUID,
        page: PublicPage,
        at: Instant,
        by: String,
    ): PublicPage

    /** The firm whose page is enabled at [slug]; no firm is bound, the `firm_public_page_slug` policy opens exactly that. */
    fun firmOfSlug(slug: String): UUID?

    /** The live catalogue services among [ids], in the order of [ids]. */
    fun liveServices(
        firmId: UUID,
        ids: List<UUID>,
    ): List<PublicService>
}

class JdbcPublicPageStore(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) : PublicPageStore {
    override fun find(firmId: UUID): PublicPage =
        jdbc
            .sql(
                "select enabled, slug, intro::text as intro, how_it_works::text as how_it_works, service_ids, lead_owner_id, " +
                    "notify_member_ids, poa_with_proposal, version, updated_at, updated_by, privacy_url, " +
                    "privacy_text::text as privacy_text from firm_public_page where firm_id = ?",
            ).param(firmId)
            .query { rs, _ -> row(rs) }
            .optional()
            .orElse(PublicPage.NONE)

    override fun save(
        firmId: UUID,
        page: PublicPage,
        at: Instant,
        by: String,
    ): PublicPage {
        jdbc
            .sql(
                "insert into firm_public_page (firm_id, enabled, slug, intro, how_it_works, service_ids, lead_owner_id, " +
                    "notify_member_ids, poa_with_proposal, updated_at, updated_by, privacy_url, privacy_text) " +
                    "values (?, ?, ?, ?::jsonb, ?::jsonb, ?, ?, ?, ?, ?, ?, ?, ?::jsonb) " +
                    "on conflict (firm_id) do update set enabled = excluded.enabled, slug = excluded.slug, intro = excluded.intro, " +
                    "how_it_works = excluded.how_it_works, service_ids = excluded.service_ids, lead_owner_id = excluded.lead_owner_id, " +
                    "notify_member_ids = excluded.notify_member_ids, poa_with_proposal = excluded.poa_with_proposal, " +
                    "version = firm_public_page.version + 1, updated_at = excluded.updated_at, updated_by = excluded.updated_by, " +
                    "privacy_url = excluded.privacy_url, privacy_text = excluded.privacy_text",
            ).params(
                firmId,
                page.enabled,
                page.slug,
                json.writeValueAsString(page.intro),
                json.writeValueAsString(page.howItWorks),
                page.serviceIds.toTypedArray(),
                page.leadOwnerId,
                page.notifyMemberIds.toTypedArray(),
                page.poaWithProposal,
                Timestamp.from(at),
                by,
                page.privacyUrl,
                json.writeValueAsString(page.privacyText),
            ).update()
        return find(firmId)
    }

    override fun firmOfSlug(slug: String): UUID? {
        jdbc
            .sql("select set_config('app.public_slug', ?, true)")
            .param(slug)
            .query(String::class.java)
            .single()
        return jdbc
            .sql("select firm_id from firm_public_page where slug = ? and enabled")
            .param(slug)
            .query(UUID::class.java)
            .optional()
            .orElse(null)
    }

    override fun liveServices(
        firmId: UUID,
        ids: List<UUID>,
    ): List<PublicService> {
        if (ids.isEmpty()) return emptyList()
        val found =
            jdbc
                .sql(
                    "select id, data ->> 'key' as key, data ->> 'name' as name, data ->> 'description' as description, " +
                        "data ->> 'recurrence' as recurrence, data -> 'defaultFee' ->> 'amount' as amount, " +
                        "data -> 'defaultFee' ->> 'currency' as currency from service " +
                        "where firm_id = ? and status = 'live' and id = any(?)",
                ).params(firmId, ids.toTypedArray())
                .query { rs, _ ->
                    PublicService(
                        rs.getObject("id", UUID::class.java),
                        rs.getString("key"),
                        rs.getString("name"),
                        rs.getString("description"),
                        rs.getString("recurrence"),
                        rs.getString("amount"),
                        rs.getString("currency"),
                    )
                }.list()
                .associateBy { it.id }
        return ids.mapNotNull { found[it] }
    }

    private fun row(rs: ResultSet): PublicPage =
        PublicPage(
            enabled = rs.getBoolean("enabled"),
            slug = rs.getString("slug"),
            intro = texts(rs.getString("intro")),
            howItWorks = texts(rs.getString("how_it_works")),
            serviceIds = uuids(rs, "service_ids"),
            leadOwnerId = rs.getObject("lead_owner_id", UUID::class.java),
            notifyMemberIds = uuids(rs, "notify_member_ids"),
            poaWithProposal = rs.getBoolean("poa_with_proposal"),
            version = rs.getInt("version"),
            updatedAt = rs.getTimestamp("updated_at")?.toInstant(),
            updatedBy = rs.getString("updated_by"),
            privacyUrl = rs.getString("privacy_url"),
            privacyText = texts(rs.getString("privacy_text")),
        )

    private fun texts(text: String?): Map<String, String> = if (text.isNullOrBlank()) emptyMap() else json.readValue(text, TEXTS)

    private fun uuids(
        rs: ResultSet,
        column: String,
    ): List<UUID> {
        val array = rs.getArray(column)?.array as? Array<*> ?: return emptyList()
        return array.map { it as UUID }
    }

    private companion object {
        val TEXTS = object : TypeReference<Map<String, String>>() {}
    }
}
