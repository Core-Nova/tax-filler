package bg.taxfiller.accounting.repository

import bg.taxfiller.accounting.model.AccountingSettings
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** The firm's settings (`accounting_setting`), in the firm's transaction. */
interface SettingStore {
    /** The stored settings, or the defaults. */
    fun find(firmId: UUID): AccountingSettings

    /** Stores [settings] when the row is still at the version before; false when somebody else changed it. */
    fun save(
        firmId: UUID,
        settings: AccountingSettings,
    ): Boolean
}

class JdbcSettingRepository(
    private val jdbc: JdbcClient,
) : SettingStore {
    override fun find(firmId: UUID): AccountingSettings =
        jdbc
            .sql("select version, require_approval, updated_at, updated_by from accounting_setting where firm_id = ?")
            .param(firmId)
            .query { rs, _ ->
                AccountingSettings(
                    rs.getInt("version"),
                    rs.getBoolean("require_approval"),
                    rs.instant("updated_at"),
                    rs.getString("updated_by"),
                )
            }.optional()
            .orElse(AccountingSettings())

    override fun save(
        firmId: UUID,
        settings: AccountingSettings,
    ): Boolean =
        jdbc
            .sql(
                "insert into accounting_setting (firm_id, version, require_approval, updated_at, updated_by) values (?, ?, ?, ?, ?) " +
                    "on conflict (firm_id) do update set version = excluded.version, require_approval = excluded.require_approval, " +
                    "updated_at = excluded.updated_at, updated_by = excluded.updated_by " +
                    "where accounting_setting.version = excluded.version - 1",
            ).params(firmId, settings.version, settings.requireApproval, settings.updatedAt?.sql(), settings.updatedBy)
            .update() > 0
}
