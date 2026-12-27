package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.MonthDay
import java.util.concurrent.ConcurrentHashMap

/** A holiday on the same [date] (`MM-DD`) every year. [replacedAfterWeekend]: on a weekend day the next working day is off instead. */
data class FixedHoliday(
    val date: String,
    val name: LocalText,
    val replacedAfterWeekend: Boolean = false,
)

/** The days off around Easter Sunday of the [church] (`orthodox`), as offsets in [days] (Good Friday is -2). */
data class EasterHolidays(
    val church: String,
    val days: List<Int>,
    val name: LocalText,
)

/** One day (ISO [date]) the government declared non-working. */
data class DeclaredDay(
    val date: String,
    val name: LocalText,
)

/**
 * `rulepacks/<country>/<year>/holidays.yaml` (TX02): which days are not working days, by rules that give any year. A term
 * that ends on a day off ends on the [nextWorkingDay] ([shiftRef]). Checked when built. No clock.
 */
data class HolidayCalendar(
    val legalRef: String,
    val shiftRef: String,
    val verify: Boolean = true,
    val weekend: List<String>,
    val fixed: List<FixedHoliday>,
    val easter: EasterHolidays? = null,
    val declared: List<DeclaredDay> = emptyList(),
) {
    private val daysOfRest: Set<DayOfWeek> = weekend.map { DayOfWeek.valueOf(it.uppercase()) }.toSet()
    private val fixedDays: List<Pair<MonthDay, Boolean>> = fixed.map { MonthDay.parse("--${it.date}") to it.replacedAfterWeekend }
    private val declaredDays: Set<LocalDate> = declared.map { LocalDate.parse(it.date) }.toSet()
    private val byYear = ConcurrentHashMap<Int, Set<LocalDate>>()

    init {
        require(legalRef.isNotBlank() && shiftRef.isNotBlank()) { "holidays.yaml needs legalRef and shiftRef" }
        require(daysOfRest.size < DayOfWeek.entries.size) { "holidays.yaml leaves no working day in a week" }
        require(easter == null || easter.church == ORTHODOX) { "holidays.yaml: unknown church '${easter?.church}'" }
        require(
            easter == null || easter.days.all { it in -MAX_EASTER_OFFSET..MAX_EASTER_OFFSET },
        ) { "holidays.yaml: easter days out of range" }
    }

    fun isWorkingDay(day: LocalDate): Boolean = day.dayOfWeek !in daysOfRest && day !in holidays(day.year) && day !in holidays(day.year - 1)

    /** [day] itself when it is a working day, else the first working day after it. */
    fun nextWorkingDay(day: LocalDate): LocalDate = generateSequence(day) { it.plusDays(1) }.first(::isWorkingDay)

    /** The [count]-th working day after [day] ([day] itself is not counted). */
    fun plusWorkingDays(
        day: LocalDate,
        count: Int,
    ): LocalDate = generateSequence(day.plusDays(1)) { it.plusDays(1) }.filter(::isWorkingDay).elementAt(count - 1)

    /** Every holiday of [year] with the days that replace one on a weekend; a replacement may fall in the next year. */
    fun holidays(year: Int): Set<LocalDate> = byYear.computeIfAbsent(year, ::build)

    private fun build(year: Int): Set<LocalDate> {
        val named = fixedDays.map { (day, _) -> day.atYear(year) }
        val days = (named + easterDays(year) + declaredDays.filter { it.year == year }).toMutableSet()
        fixedDays
            .filter { (day, replaced) -> replaced && day.atYear(year).dayOfWeek in daysOfRest }
            .map { (day, _) -> day.atYear(year) }
            .sorted()
            .forEach { days += firstFree(it, days) }
        return days
    }

    private fun firstFree(
        after: LocalDate,
        taken: Set<LocalDate>,
    ): LocalDate = generateSequence(after.plusDays(1)) { it.plusDays(1) }.first { it.dayOfWeek !in daysOfRest && it !in taken }

    private fun easterDays(year: Int): List<LocalDate> = easter?.days.orEmpty().map { orthodoxEaster(year).plusDays(it.toLong()) }

    companion object {
        const val FILE = "holidays.yaml"
        private const val ORTHODOX = "orthodox"
        private const val MAX_EASTER_OFFSET = 60
        private val mapper = ObjectMapper().registerKotlinModule().registerModule(LocalTextJson.module)

        /** Whether the pack has a `holidays.yaml` (without one no effective date is given). */
        fun exists(key: JurisdictionKey): Boolean = HolidayCalendar::class.java.getResource(key.file(FILE)) != null

        /** Reads and checks `holidays.yaml` of [key]. */
        fun load(key: JurisdictionKey): HolidayCalendar {
            val stream =
                HolidayCalendar::class.java.getResourceAsStream(key.file(FILE))
                    ?: throw IllegalArgumentException("no $FILE for $key")
            return parse(stream.use { it.reader(Charsets.UTF_8).readText() })
        }

        /** Builds a checked calendar from YAML text (also used by tests). */
        fun parse(yaml: String): HolidayCalendar {
            val tree: Any =
                org.yaml.snakeyaml
                    .Yaml()
                    .load(yaml)
            return mapper.convertValue(tree, HolidayCalendar::class.java)
        }

        /** Orthodox Easter Sunday (Meeus, Julian calendar) as a Gregorian date. */
        @Suppress("MagicNumber")
        fun orthodoxEaster(year: Int): LocalDate {
            val d = (19 * (year % 19) + 15) % 30
            val e = (2 * (year % 4) + 4 * (year % 7) - d + 34) % 7
            val julian = LocalDate.of(year, (d + e + 114) / 31, (d + e + 114) % 31 + 1)
            return julian.plusDays((year / 100 - year / 400 - 2).toLong())
        }
    }
}
