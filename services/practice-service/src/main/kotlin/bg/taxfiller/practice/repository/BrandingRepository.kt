package bg.taxfiller.practice.repository

import bg.taxfiller.practice.model.Branding
import bg.taxfiller.practice.model.BrandingLogo
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Who changed a firm's branding and when (the row keeps the last change; the decision record the rest). */
data class BrandingStamp(
    val at: Instant,
    val by: String,
)

/** `firm_branding`: one row per firm, read and written in a transaction bound to that firm. */
interface BrandingStore {
    /** The firm's branding, or [Branding.NONE] when it set nothing. */
    fun find(firmId: UUID): Branding

    /** Stores the name and the colour with its text colour; the logo is left as it is. */
    fun saveText(
        firmId: UUID,
        branding: Branding,
        stamp: BrandingStamp,
    ): Branding

    /** Stores [logo], or removes the logo when null; name and colour are left as they are. */
    fun saveLogo(
        firmId: UUID,
        logo: BrandingLogo?,
        stamp: BrandingStamp,
    ): Branding
}

class JdbcBrandingStore(
    private val jdbc: JdbcClient,
) : BrandingStore {
    override fun find(firmId: UUID): Branding =
        jdbc
            .sql(
                "select display_name, accent_colour, on_accent, logo, logo_type, logo_sha256, version, updated_at " +
                    "from firm_branding where firm_id = ?",
            ).param(firmId)
            .query { rs, _ -> row(rs) }
            .optional()
            .orElse(Branding.NONE)

    override fun saveText(
        firmId: UUID,
        branding: Branding,
        stamp: BrandingStamp,
    ): Branding {
        jdbc
            .sql(
                "insert into firm_branding (firm_id, display_name, accent_colour, on_accent, updated_at, updated_by) " +
                    "values (?, ?, ?, ?, ?, ?) on conflict (firm_id) do update set display_name = excluded.display_name, " +
                    "accent_colour = excluded.accent_colour, on_accent = excluded.on_accent, " +
                    "version = firm_branding.version + 1, updated_at = excluded.updated_at, updated_by = excluded.updated_by",
            ).params(firmId, branding.displayName, branding.accent, branding.onAccent, Timestamp.from(stamp.at), stamp.by)
            .update()
        return find(firmId)
    }

    override fun saveLogo(
        firmId: UUID,
        logo: BrandingLogo?,
        stamp: BrandingStamp,
    ): Branding {
        jdbc
            .sql(
                "insert into firm_branding (firm_id, logo, logo_type, logo_sha256, updated_at, updated_by) " +
                    "values (?, ?, ?, ?, ?, ?) on conflict (firm_id) do update set logo = excluded.logo, " +
                    "logo_type = excluded.logo_type, logo_sha256 = excluded.logo_sha256, " +
                    "version = firm_branding.version + 1, updated_at = excluded.updated_at, updated_by = excluded.updated_by",
            ).params(firmId, logo?.bytes, logo?.contentType, logo?.sha256, Timestamp.from(stamp.at), stamp.by)
            .update()
        return find(firmId)
    }

    private fun row(rs: ResultSet): Branding {
        val bytes = rs.getBytes("logo")
        val logo = bytes?.let { BrandingLogo(rs.getString("logo_type"), it, rs.getString("logo_sha256")) }
        return Branding(
            displayName = rs.getString("display_name"),
            accent = rs.getString("accent_colour"),
            onAccent = rs.getString("on_accent"),
            logo = logo,
            version = rs.getInt("version"),
            updatedAt = rs.getTimestamp("updated_at")?.toInstant(),
        )
    }
}
