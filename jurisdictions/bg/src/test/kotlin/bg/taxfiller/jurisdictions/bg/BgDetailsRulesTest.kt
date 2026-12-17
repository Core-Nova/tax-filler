package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.DetailFieldType
import bg.taxfiller.jurisdiction.DetailsSchema
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.validation.Lnch
import bg.taxfiller.validation.Synthetic
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.yaml.snakeyaml.Yaml

/** CY10: the Bulgarian details checks read the field types from the pack's `details.yaml`. */
class BgDetailsRulesTest {
    private val rules = BgDetailsRules()
    private val pack = TestPacks.bg2026
    private val synthetic = Synthetic()
    private val lnch = (0..9).map { "123456789$it" }.first { Lnch.isValid(it) }

    @Test
    fun `the BG 2026 schema describes every details field filing-service accepts`() {
        val schema = DetailsSchema.fromMap(Yaml().load<Map<String, Any?>>(TestPacks.file(DetailsSchema.FILE).toString(Charsets.UTF_8)))
        schema.schemaVersion shouldBe 1
        schema.fields.map { it.key } shouldContainExactly ALL_KEYS.split(' ')
        schema.fields.filter { it.sealed }.map { it.key } shouldContainExactly
            listOf("egn", "iban", "address", "taxResidence", "children", "spouse", "repairedHome")
        schema.field("egn")!!.identifier shouldBe IdentifierKind.PERSONAL_ID
        schema.field("children")!!.type shouldBe DetailFieldType.LIST
        schema.field("children")!!.maxItems shouldBe 20
        schema.field("details")!!.field("relief.home_repair")!!.type shouldBe DetailFieldType.MONEY
    }

    @Test
    fun `valid details of every part have no problem`() {
        val details =
            mapOf(
                "firstName" to "Име",
                "lastName" to "Фамилия",
                "egn" to synthetic.egn(),
                "iban" to synthetic.bulgarianIban(),
                "phone" to "+359 88 000 0000",
                "taxResidence" to "BG",
                "details" to mapOf("children.count" to 1, "relief.home_repair" to "120.50"),
                "children" to listOf(child(personalId = lnch, birthDate = "2018-05-01")),
                "spouse" to mapOf("firstName" to "А", "lastName" to "Б", "personalId" to synthetic.egn(), "loanSignedBy" to "both"),
                "repairedHome" to mapOf("settlement" to "Град", "street" to "ул. 1", "postcode" to "1000"),
            )
        rules.validate(pack, details).shouldBeEmpty()
    }

    @Test
    fun `every problem is reported by path and code, never with the value`() {
        val badEgn = "0000000001"
        val details =
            mapOf(
                "egn" to badEgn,
                "iban" to "DE89370400440532013000",
                "taxResidence" to "MARS",
                "email" to "nope",
                "nickname" to "x",
                "details" to mapOf("children.count" to "many", "relief.home_repair" to "1.234"),
                "children" to listOf(child(personalId = lnch, birthDate = null), mapOf("firstName" to "А")),
                "spouse" to mapOf("firstName" to "А", "loanSignedBy" to "nobody"),
                "repairedHome" to mapOf("settlement" to "Град", "street" to "ул. 1", "postcode" to "10000"),
            )
        val problems = rules.validate(pack, details)
        problems.map { it.field to it.code } shouldContainExactlyInAnyOrder
            listOf(
                "nickname" to "unknown_field",
                "egn" to "invalid_personal_id",
                "iban" to "iban_not_bulgarian",
                "taxResidence" to "invalid_choice",
                "email" to "invalid_email",
                "details.children.count" to "invalid_count",
                "details.relief.home_repair" to "invalid_money",
                "children[0].birthDate" to "required",
                "children[1].lastName" to "required",
                "children[1].personalId" to "required",
                "children[1].residence" to "required",
                "children[1].role" to "required",
                "children[1].notInStateCare" to "required",
                "spouse.lastName" to "required",
                "spouse.personalId" to "required",
                "spouse.loanSignedBy" to "invalid_choice",
                "repairedHome.postcode" to "invalid_postcode",
            )
        problems.toString() shouldNotContain badEgn
    }

    @Test
    fun `a top-level required field may be left out, and a list over its limit is refused`() {
        rules.validate(pack, mapOf("firstName" to "Име")).shouldBeEmpty()
        val many = List(21) { child(personalId = synthetic.egn(), birthDate = null) }
        rules.validate(pack, mapOf("children" to many)).map { it.field to it.code } shouldContainExactly
            listOf("children" to "too_many_items")
    }

    @Test
    fun `a pack without details yaml is checked by key names as before`() {
        val older = WithoutDetails(pack)
        val details =
            mapOf(
                "egn" to synthetic.egn(),
                "iban" to "BG00XXXX00000000000000",
                "children" to listOf(mapOf("egn" to synthetic.egn()), mapOf("egn" to "123")),
                "spouse_eik" to "",
            )
        rules.validate(older, details).map { it.field to it.code } shouldContainExactly
            listOf("iban" to "invalid_iban", "children[1].egn" to "invalid_personal_id")
        rules.validate(older, mapOf("name" to "x", "count" to 2)).shouldBeEmpty()
    }

    private fun child(
        personalId: String,
        birthDate: String?,
    ): Map<String, Any?> =
        mapOf(
            "firstName" to "Дете",
            "lastName" to "Фамилия",
            "personalId" to personalId,
            "birthDate" to birthDate,
            "residence" to "BG",
            "role" to "parent",
            "notInStateCare" to true,
        )

    /** BG/2026 as a release before 2026.0.19 would show it: no `details.yaml`. */
    private class WithoutDetails(
        private val pack: JurisdictionPack,
    ) : JurisdictionPack by pack {
        override val checksum: String = "test-BG-2026-without-details"

        override fun read(path: String): ByteArray? = if (path == DetailsSchema.FILE) null else pack.read(path)
    }

    private companion object {
        const val ALL_KEYS = "firstName middleName lastName egn iban address phone email taxResidence details children spouse repairedHome"
    }
}
