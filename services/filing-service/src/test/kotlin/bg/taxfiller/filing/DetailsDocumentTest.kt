package bg.taxfiller.filing

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.crypto.FieldCipherException
import bg.taxfiller.filing.entity.TaxpayerDetailsRow
import bg.taxfiller.filing.mapper.TaxpayerDetailsMapper
import bg.taxfiller.filing.migration.DetailsDocumentMigration
import bg.taxfiller.filing.model.DetailsDocument
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.jurisdictions.bg.testing.Synthetic
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldNotContain
import org.flywaydb.core.api.configuration.Configuration
import org.flywaydb.core.api.migration.Context
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.sql.Connection
import java.util.UUID
import javax.sql.DataSource

/**
 * CY10: the personal data of "Your details" as one sealed document with its schema version. Reads come from the
 * document; for one release the columns are still written, a row without a document (the previous release) is read from
 * them, and V24 seals a document for such rows.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class DetailsDocumentTest : CaseApiTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var cipher: FieldCipher

    @Autowired lateinit var mapper: TaxpayerDetailsMapper

    @Autowired lateinit var migration: DetailsDocumentMigration

    @Autowired lateinit var dataSource: DataSource

    @Autowired lateinit var detailsRepository: TaxpayerDetailsRepository

    private val child = Synthetic(35).child()

    private val withChildren =
        "," +
            """
            "taxResidence":"BG",
            "children":[{"firstName":"Дете","lastName":"Тестово","personalId":"${child.egn}","residence":"BG","role":"parent",
                         "notInStateCare":true}],
            "repairedHome":{"settlement":"Примерград","street":"ул. Тестова 1","postcode":"1000"}
            """.trimIndent()

    @Test
    fun `a save seals one document with its schema version and nothing of it in clear`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails(withChildren)).andExpect { status { isOk() } }

        val (sealed, version) = document(case.id)
        version shouldBe DetailsDocument.CURRENT_SCHEMA
        sealed.payload shouldNotContain person.egn
        sealed.payload shouldNotContain "Примерград"
        val opened = json.readTree(cipher.decrypt(sealed, case.id, "details_enc"))
        opened["schemaVersion"].asInt() shouldBe 1
        opened["egn"].asText() shouldBe person.egn
        opened["children"][0]["personalId"].asText() shouldBe child.egn
        opened["repairedHome"]["postcode"].asText() shouldBe "1000"
        opened.has("firstName") shouldBe false
        shouldThrow<FieldCipherException> { cipher.decrypt(sealed, case.id, "egn_enc") }
    }

    @Test
    fun `a write of the previous release clears the document and the row is read from its columns`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails(withChildren)).andExpect { status { isOk() } }
        val before = detailsOf(case.id)

        // what a pod of the previous release does: an upsert of the columns that leaves the document as it was
        jdbc.sql("update taxpayer_details set phone = phone where case_id = ?").param(case.id).update()

        documentOrNull(case.id) shouldBe null
        detailsOf(case.id) shouldBe before
        putDetails(case.id, bearer(owner), fullDetails(withChildren)).andExpect { status { isOk() } }
        documentOrNull(case.id) shouldNotBe null
    }

    @Test
    fun `the migration seals a document for a row that has none, with the same details`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails(withChildren)).andExpect { status { isOk() } }
        val before = detailsOf(case.id)
        jdbc
            .sql("update taxpayer_details set details_enc = null, details_kid = null, details_schema_version = null where case_id = ?")
            .param(case.id)
            .update()

        dataSource.connection.use { c ->
            c.schema = FilingTestDatabase.schema
            migration.migrate(context(c))
        }

        document(case.id).second shouldBe DetailsDocument.CURRENT_SCHEMA
        detailsOf(case.id) shouldBe before
        migration.version.version shouldBe "24"
    }

    @Test
    fun `a document of a schema newer than this release is refused, not misread`() {
        val caseId = UUID.randomUUID()
        val newer = cipher.encrypt("""{"schemaVersion":2,"personalNumber":"x"}""", caseId, "details_enc")
        val row =
            TaxpayerDetailsRow(
                caseId = caseId,
                firstName = null,
                middleName = null,
                lastName = null,
                egn = null,
                iban = null,
                address = null,
                phone = null,
                email = null,
                details = emptyMap(),
                updatedBy = caseId,
                document = newer,
                documentSchema = 2,
            )
        shouldThrow<FieldCipherException> { mapper.toModel(row) }
    }

    private fun detailsOf(caseId: UUID) = mapper.toModel(requireNotNull(rowOf(caseId)))

    private fun rowOf(caseId: UUID): TaxpayerDetailsRow? = detailsRepository.find(caseId)

    private fun document(caseId: UUID): Pair<EncryptedValue, Int> = requireNotNull(documentOrNull(caseId))

    private fun documentOrNull(caseId: UUID): Pair<EncryptedValue, Int>? =
        jdbc
            .sql("select details_enc, details_kid, details_schema_version from taxpayer_details where case_id = ?")
            .param(caseId)
            .query { rs, _ -> rs.getString(1)?.let { EncryptedValue(rs.getString(2), it) to rs.getInt(3) } }
            .list()
            .single()

    private fun context(connection: Connection): Context =
        object : Context {
            override fun getConfiguration(): Configuration = throw UnsupportedOperationException()

            override fun getConnection(): Connection = connection
        }
}
