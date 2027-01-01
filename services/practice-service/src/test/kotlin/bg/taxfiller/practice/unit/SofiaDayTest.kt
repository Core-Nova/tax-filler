package bg.taxfiller.practice.unit

import io.kotest.matchers.collections.shouldBeEmpty
import org.junit.jupiter.api.Test
import java.io.File

/** The service clock runs in UTC, so a day or year read from it is yesterday until 02:00 (03:00 in summer) in Sofia. */
class SofiaDayTest {
    private val utcDay =
        Regex("""LocalDate\.now\(clock\)|clock\.zone\b|ZoneOffset\.UTC\)\.year|LocalDate\.ofInstant\([^)]*ZoneOffset\.UTC""")

    @Test
    fun `no day is read from the UTC clock, AbsenceCover dayOf gives the day of the firm`() {
        File("src/main/kotlin")
            .walk()
            .filter { it.extension == "kt" && utcDay.containsMatchIn(it.readText()) }
            .map { it.name }
            .toList()
            .shouldBeEmpty()
    }
}
