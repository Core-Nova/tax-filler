package bg.taxfiller.jurisdiction

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test

/** The details schema (CY10) read from the map a YAML parser gives for `details.yaml`. */
class DetailsSchemaTest {
    private val root =
        mapOf(
            "schemaVersion" to 2,
            "fields" to
                linkedMapOf(
                    "personalId" to mapOf("type" to "identifier", "identifier" to "personal_id", "required" to true, "sealed" to true),
                    "residence" to mapOf("type" to "choice", "options" to listOf("A", "B")),
                    "kids" to
                        mapOf(
                            "type" to "list",
                            "maxItems" to 3,
                            "fields" to
                                linkedMapOf(
                                    "name" to mapOf("type" to "name", "required" to true, "maxLength" to 100),
                                    "born" to mapOf("type" to "date", "requiredWhen" to "some_country_rule"),
                                ),
                        ),
                ),
        )

    @Test
    fun `fields keep their order, types and country hooks`() {
        val schema = DetailsSchema.fromMap(root)
        schema.schemaVersion shouldBe 2
        schema.fields.map { it.key } shouldContainExactly listOf("personalId", "residence", "kids")
        val id = schema.field("personalId")!!
        id.identifier shouldBe IdentifierKind.PERSONAL_ID
        id.required shouldBe true
        id.sealed shouldBe true
        schema.field("residence")!!.options shouldContainExactly listOf("A", "B")
        val kids = schema.field("kids")!!
        kids.maxItems shouldBe 3
        kids.field("name")!!.maxLength shouldBe 100
        kids.field("born")!!.requiredWhen shouldBe "some_country_rule"
        schema.field("nothing") shouldBe null
    }

    @Test
    fun `a malformed schema is refused with the field it is about`() {
        refused(mapOf("a" to mapOf("type" to "colour"))) shouldContain "unknown field type"
        refused(mapOf("a" to mapOf("type" to "identifier"))) shouldContain "a: identifier"
        refused(mapOf("a" to mapOf("type" to "identifier", "identifier" to "passport"))) shouldContain "unknown identifier kind"
        refused(mapOf("a" to mapOf("type" to "choice"))) shouldContain "a: options"
        refused(mapOf("a" to mapOf("type" to "group"))) shouldContain "a.fields"
        refused(mapOf("a" to mapOf("type" to "text", "maxItems" to 2))) shouldContain "maxItems"
        refused(mapOf("a" to mapOf("required" to true))) shouldContain "needs a type"
        shouldThrow<IllegalArgumentException> { DetailsSchema.fromMap(mapOf("fields" to emptyMap<String, Any>())) }
        shouldThrow<IllegalArgumentException> { DetailsSchema.fromMap(mapOf("schemaVersion" to 0, "fields" to emptyMap<String, Any>())) }
    }

    @Test
    fun `a field marked with a data category has the none values of its type`() {
        val fields =
            linkedMapOf(
                "count" to mapOf("type" to "count", "dataCategory" to "health"),
                "paid" to mapOf("type" to "money", "dataCategory" to "health"),
                "flag" to mapOf("type" to "boolean", "dataCategory" to "health"),
                "note" to mapOf("type" to "text", "dataCategory" to "health"),
                "plain" to mapOf("type" to "count"),
            )
        val schema = DetailsSchema.fromMap(mapOf("schemaVersion" to 1, "fields" to fields))
        schema.field("count")!!.dataCategory shouldBe DataCategory.HEALTH
        schema.field("count")!!.noneValues shouldBe setOf("0")
        schema.field("paid")!!.noneValues shouldBe setOf("0")
        schema.field("flag")!!.noneValues shouldBe setOf("false")
        schema.field("note")!!.noneValues shouldBe emptySet()
        schema.field("plain")!!.dataCategory shouldBe null
        refused(mapOf("a" to mapOf("type" to "count", "dataCategory" to "genetic"))) shouldContain "unknown data category"
        DataCategory.of("health") shouldBe DataCategory.HEALTH
        shouldThrow<IllegalArgumentException> { DataCategory.of("Health") }
    }

    private fun refused(fields: Map<String, Any?>): String =
        shouldThrow<IllegalArgumentException> { DetailsSchema.fromMap(mapOf("schemaVersion" to 1, "fields" to fields)) }.message!!
}
