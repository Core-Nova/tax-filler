package bg.taxfiller.web

import com.fasterxml.jackson.annotation.JsonFormat
import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.annotation.JsonProperty
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.readValue
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.autoconfigure.AutoConfigurations
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer
import org.springframework.boot.autoconfigure.jackson.JacksonAutoConfiguration
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import java.math.BigDecimal
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.OffsetDateTime
import java.time.YearMonth
import java.util.UUID

/**
 * The exact bytes Spring Boot's ObjectMapper writes for the types of our contracts and events: money, dates, booleans,
 * property names and their order. Recorded with Spring Boot 3.3.5 and Jackson 2.17.2, so that an upgrade that changes them is seen here.
 */
class JsonWireFormatTest {
    private enum class Kind { FIRST_ONE }

    private data class Times(
        val at: Instant,
        val atMillis: Instant,
        val atMicros: Instant,
        val offset: OffsetDateTime,
        val day: LocalDate,
        val time: LocalTime,
        val month: YearMonth,
        val lasting: Duration,
    )

    private data class Money(
        val amount: BigDecimal,
        val trailing: BigDecimal,
        val exponent: BigDecimal,
        val tiny: BigDecimal,
        val zero: BigDecimal = BigDecimal("0.00"),
    )

    @JsonInclude(JsonInclude.Include.NON_NULL)
    private data class Shape(
        @get:JsonProperty("case_id") val id: UUID,
        val isPaid: Boolean,
        val hasNote: Boolean?,
        val name: String,
        val kind: Kind,
        val lines: List<Map<String, Any?>>,
        val absent: String? = null,
    ) {
        val derived: Int get() = lines.size
    }

    private fun mapper(asStrings: Boolean = false): ObjectMapper {
        var found: ObjectMapper? = null
        ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(JacksonAutoConfiguration::class.java))
            .withBean(Jackson2ObjectMapperBuilderCustomizer::class.java, { customizer(asStrings) })
            .run { found = it.getBean(ObjectMapper::class.java) }
        return requireNotNull(found)
    }

    /** What the services with amounts as decimal strings configure (accounting-service, RecordsConfig). */
    private fun customizer(asStrings: Boolean) =
        Jackson2ObjectMapperBuilderCustomizer { builder ->
            builder.postConfigurer { json ->
                if (asStrings) {
                    json.configOverride(BigDecimal::class.java).setFormat(JsonFormat.Value.forShape(JsonFormat.Shape.STRING))
                }
            }
        }

    private val money = Money(BigDecimal("1234.50"), BigDecimal("10.00"), BigDecimal("1E+3"), BigDecimal("0.0000001"))

    private val times =
        Times(
            at = Instant.parse("2026-03-01T10:00:00Z"),
            atMillis = Instant.parse("2026-03-01T10:00:00.120Z"),
            atMicros = Instant.parse("2026-03-01T10:00:00.123456Z"),
            offset = OffsetDateTime.parse("2026-03-01T10:00:00+02:00"),
            day = LocalDate.of(2026, 3, 1),
            time = LocalTime.of(9, 5),
            month = YearMonth.of(2026, 3),
            lasting = Duration.ofMinutes(90),
        )

    @Test
    fun `money keeps its scale as a number and as a string`() {
        val numbers = """{"amount":1234.50,"trailing":10.00,"exponent":1E+3,"tiny":1E-7,"zero":0.00}"""
        val strings = """{"amount":"1234.50","trailing":"10.00","exponent":"1E+3","tiny":"1E-7","zero":"0.00"}"""
        assertEquals(numbers, mapper().writeValueAsString(money))
        assertEquals(strings, mapper(asStrings = true).writeValueAsString(money))
        // read back without a detour through a binary number, from either form, with the default of a missing one
        assertEquals(money, mapper().readValue<Money>(numbers))
        assertEquals(money, mapper().readValue<Money>(strings.replace(""","zero":"0.00"""", "")))
        assertEquals(strings, mapper(asStrings = true).writeValueAsString(mapper(asStrings = true).readValue<Money>(numbers)))
    }

    @Test
    fun `dates and times are written as ISO-8601 text`() {
        val expected =
            """{"at":"2026-03-01T10:00:00Z","atMillis":"2026-03-01T10:00:00.120Z","atMicros":"2026-03-01T10:00:00.123456Z",""" +
                """"offset":"2026-03-01T10:00:00+02:00","day":"2026-03-01","time":"09:05:00","month":"2026-03","lasting":"PT1H30M"}"""
        assertEquals(expected, mapper().writeValueAsString(times))
        assertEquals(times.copy(offset = OffsetDateTime.parse("2026-03-01T08:00:00Z")), mapper().readValue<Times>(expected))
    }

    @Test
    fun `property names, their order, absent values and nested maps stay as they are`() {
        val shape =
            Shape(
                id = UUID(0, 1),
                isPaid = true,
                hasNote = null,
                name = "Ж\"/",
                kind = Kind.FIRST_ONE,
                lines = listOf(linkedMapOf("b" to BigDecimal("2.10"), "a" to null)),
            )
        val expected =
            """{"case_id":"00000000-0000-0000-0000-000000000001","isPaid":true,"name":"Ж\"/","kind":"FIRST_ONE",""" +
                """"lines":[{"b":2.10,"a":null}],"derived":1}"""
        assertEquals(expected, mapper().writeValueAsString(shape))
    }

    @Test
    fun `a decimal survives the tree model`() {
        val text = """{"total":100.00,"rate":0.10,"large":12345678901234567890.123456789}"""
        val typed = mapper().readValue<Map<String, BigDecimal>>(text)
        assertEquals(text, mapper().writeValueAsString(typed))
    }
}
