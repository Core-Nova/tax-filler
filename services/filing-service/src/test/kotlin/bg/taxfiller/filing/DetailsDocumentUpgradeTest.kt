package bg.taxfiller.filing

import bg.taxfiller.filing.crypto.AesGcmFieldCipher
import bg.taxfiller.filing.crypto.DevelopmentKeyProvider
import bg.taxfiller.filing.mapper.TaxpayerDetailsMapper
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import io.kotest.matchers.shouldBe
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.sql.DriverManager
import java.util.UUID

/**
 * CY10, AC09: the service starts on a database that stopped before V24 and holds a taxpayer's details. V24 then has a row
 * to seal while the beans are still being made, so it must not need one that waits for Flyway (the taxpayers' data keys).
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@Import(FilingTestBeans::class)
class DetailsDocumentUpgradeTest {
    companion object {
        private const val EGN = "0000000000"
        private val caseId: UUID = UUID.randomUUID()
        private val url by lazy { FilingTestDatabase.url.replace(FilingTestDatabase.schema, schema) }
        private val schema = FilingTestDatabase.schema + "_v23"

        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            DriverManager.getConnection(FilingTestDatabase.url, USER, PASSWORD).use { c ->
                c.createStatement().use { it.execute("create schema \"$schema\"") }
            }
            Runtime.getRuntime().addShutdownHook(Thread { runCatching { dropSchema() } })
            Flyway
                .configure()
                .dataSource(url, USER, PASSWORD)
                .defaultSchema(schema)
                .target("23")
                .load()
                .migrate()
            insertDetails()
            registry.add("spring.datasource.url") { url }
            registry.add("spring.flyway.default-schema") { schema }
        }

        private fun insertDetails() {
            val sealed = AesGcmFieldCipher(DevelopmentKeyProvider).encrypt(EGN, caseId, "egn_enc")
            DriverManager.getConnection(url, USER, PASSWORD).use { c ->
                c.prepareStatement("insert into tax_case (id, taxpayer_id, tax_year, currency) values (?, ?, 2025, 'BGN')").use {
                    it.setObject(1, caseId)
                    it.setObject(2, UUID.randomUUID())
                    it.executeUpdate()
                }
                c.prepareStatement("insert into taxpayer_details (case_id, egn_enc, egn_kid, updated_by) values (?, ?, ?, ?)").use {
                    it.setObject(1, caseId)
                    it.setString(2, sealed.payload)
                    it.setString(3, sealed.keyId)
                    it.setObject(4, UUID.randomUUID())
                    it.executeUpdate()
                }
            }
        }

        private fun dropSchema() {
            DriverManager.getConnection(url, USER, PASSWORD).use { c ->
                c.createStatement().use { it.execute("drop schema if exists \"$schema\" cascade") }
            }
        }

        private const val USER = "filing_svc"
        private const val PASSWORD = "dev-service"
    }

    @Autowired lateinit var details: TaxpayerDetailsRepository

    @Autowired lateinit var mapper: TaxpayerDetailsMapper

    /** V25 updates the same rows, so the trigger of V23 clears the new document again: the row is read from its columns. */
    @Test
    fun `the service starts on a database with older details and still reads them`() {
        mapper.toModel(requireNotNull(details.find(caseId))).egn shouldBe EGN
    }
}
