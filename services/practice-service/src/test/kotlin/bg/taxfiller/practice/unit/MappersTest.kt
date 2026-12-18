package bg.taxfiller.practice.unit

import bg.taxfiller.practice.mapper.PageParams
import bg.taxfiller.practice.mapper.RecordDtoMapper
import bg.taxfiller.practice.mapper.RecordRowMapper
import bg.taxfiller.practice.mapper.SignCallbackParser
import bg.taxfiller.practice.model.BulkOutcome
import bg.taxfiller.practice.model.RecordKinds
import bg.taxfiller.practice.model.RecordQuery
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.web.NotFoundException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import jakarta.validation.ConstraintViolation
import jakarta.validation.Path
import jakarta.validation.Validator
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Instant
import java.util.UUID

/** Row, DTO and callback mappers of practice-service: no data is lost or invented on the way. */
class MappersTest {
    private data class Body(
        val name: String?,
        val note: String? = null,
    )

    private val dto = RecordDtoMapper(Json.mapper)

    @Test
    fun `a row and a record map into each other without losing the data`() {
        val mapper = RecordRowMapper(Json.mapper)
        val record = aRecord("client", """{"name":"Acme Ltd","since":2019,"nested":{"a":[1,2]}}""", version = 7)
        mapper.toModel(mapper.toRow(record)) shouldBe record
    }

    @Test
    fun `a row keeps its data as JSON text`() {
        val row = RecordRowMapper(Json.mapper).toRow(aRecord("client", """{"name":"Acme"}"""))
        row.data shouldBe """{"name":"Acme"}"""
    }

    @Test
    fun `the caller is the token in its active firm`() {
        val caller = member("sub-1", "partner")
        val mapped = dto.caller(caller.principal)
        mapped.firmId shouldBe FIRM
        mapped.sub shouldBe "sub-1"
    }

    @Test
    fun `a token without a firm has no firm records`() {
        val solo = member("sub-1", "partner").principal.copy(ws = null, wsRoles = emptySet())
        shouldThrow<NotFoundException> { dto.caller(solo) }
        shouldThrow<NotFoundException> { dto.caller(member("sub-1", "partner").principal.copy(wsRoles = emptySet())) }
    }

    @Test
    fun `a bulk outcome succeeds when it has no problem code`() {
        val ok = UUID.randomUUID()
        val bad = UUID.randomUUID()
        val items = dto.bulk(listOf(BulkOutcome(ok, null), BulkOutcome(bad, "record_locked"))).results
        items.map { it.id to it.ok } shouldBe listOf(ok to true, bad to false)
        items.map { it.code } shouldBe listOf(null, "record_locked")
    }

    @Test
    fun `a list query takes the filters, the search and the page`() {
        val client = UUID.randomUUID()
        val query = dto.query("client", client, null, null, PageParams("acme", "name", 20, "c1"))
        query shouldBe RecordQuery("client", client, null, null, "acme", "name", 20, "c1")
    }

    @Test
    fun `a list query with no limit takes the default`() {
        dto.query(page = PageParams()).limit shouldBe RecordQuery.DEFAULT_LIMIT
    }

    @Test
    fun `the assignee filter is passed as text`() {
        val member = UUID.randomUUID()
        dto.query(assignee = member, page = PageParams()).assignee shouldBe member.toString()
    }

    @Test
    fun `a register query adds the holder and the expiry window`() {
        val holder = UUID.randomUUID()
        val query = dto.registerQuery(RecordQuery(status = "valid"), holder, 30)
        query.holder shouldBe holder.toString()
        query.expiringWithin shouldBe 30
        query.status shouldBe "valid"
    }

    @Test
    fun `every record type has a path and no path is unused`() {
        val types =
            listOf(
                "client",
                "entity",
                "contact",
                "fact",
                "assignment",
                "service",
                "engagement",
                "proposal",
                "poa",
                "kep",
                "intake_form",
                "lead",
                "related_person",
            )
        types.forEach { RecordDtoMapper.PATHS.containsKey(it) shouldBe true }
        RecordDtoMapper.PATHS.keys.all { it == "portal_access" || RecordKinds.ALL.of(it) != null } shouldBe true
        RecordDtoMapper.PATHS.values
            .toSet()
            .size shouldBe RecordDtoMapper.PATHS.size
    }

    @Test
    fun `a request body is stored without its nulls and hashed as sent`() {
        dto.requestText(Body("Acme")) shouldBe """{"name":"Acme","note":null}"""
        dto.data(Body("Acme")).path("name").asText() shouldBe "Acme"
    }

    private val validator = mock(Validator::class.java)
    private val parser = SignCallbackParser(Json.mapper, validator)

    @Test
    fun `a signature callback is read into its outcome`() {
        val outcome =
            parser.read(
                """{"eventId":"e-1","outcome":"signed","occurredAt":"2027-03-01T09:00:00Z","signedDocumentRef":"doc-1"}""".toByteArray(),
            )
        outcome.eventId shouldBe "e-1"
        outcome.outcome shouldBe "signed"
        outcome.occurredAt shouldBe Instant.parse("2027-03-01T09:00:00Z")
        outcome.documentRef shouldBe "doc-1"
    }

    @Test
    fun `a body that is not JSON is invalid on body`() {
        shouldThrow<ValidationFailedException> { parser.read("not json".toByteArray()) }.problems() shouldBe listOf("body" to "invalid")
        shouldThrow<ValidationFailedException> { parser.read("null".toByteArray()) }.problems() shouldBe listOf("body" to "invalid")
    }

    @Test
    fun `a callback the constraints refuse names the fields in order`() {
        val violations = setOf(violation("outcome"), violation("eventId"))
        `when`(validator.validate(anyK<Any>())).thenReturn(violations)
        shouldThrow<ValidationFailedException> { parser.read("""{"eventId":"","outcome":"x"}""".toByteArray()) }.problems() shouldBe
            listOf("eventId" to "invalid", "outcome" to "invalid")
    }

    @Suppress("UNCHECKED_CAST")
    private fun violation(path: String): ConstraintViolation<Any> {
        val violation = mock(ConstraintViolation::class.java) as ConstraintViolation<Any>
        val propertyPath = mock(Path::class.java)
        `when`(propertyPath.toString()).thenReturn(path)
        `when`(violation.propertyPath).thenReturn(propertyPath)
        return violation
    }
}
