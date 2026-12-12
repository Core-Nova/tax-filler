package bg.taxfiller.records

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** One absence as the cover rule sees it: [memberSub] is away from [from] to [to] (both included), [coverSub] covers. */
data class CoveredAbsence(
    val memberSub: String,
    val from: LocalDate,
    val to: LocalDate,
    val coverSub: String?,
) {
    fun on(day: LocalDate): Boolean = !day.isBefore(from) && !day.isAfter(to)
}

/**
 * Who takes the work the system gives to a member who is away (AF05). One place, so conversation-service's triage and
 * work-service's tasks can never disagree. Pure: the caller brings the absences and says who may take the record.
 */
object AbsenceCover {
    /** The firm's day. identity keeps a time zone per firm but announces none, so every firm uses the default here. */
    val FIRM_ZONE: ZoneId = ZoneId.of("Europe/Sofia")

    fun dayOf(now: Instant): LocalDate = LocalDate.ofInstant(now, FIRM_ZONE)

    /**
     * The account that covers [memberSub] on [day], or null when the work stays with them: they are not away, name no
     * cover, or the cover may not take it ([mayTake]: active, and allowed to see the client). A cover who is away too
     * hands on to their own cover, once: that one must be present, may take it, and is never [memberSub] again. With
     * several absences on one day the first (in the order given) that leads to someone decides.
     */
    fun coverOn(
        day: LocalDate,
        memberSub: String,
        absences: List<CoveredAbsence>,
        mayTake: (String) -> Boolean,
    ): String? {
        val today = absences.filter { it.on(day) }
        val away = today.map { it.memberSub }.toSet()
        return coversOf(memberSub, today)
            .filter(mayTake)
            .flatMap { cover -> if (cover in away) coversOf(cover, today).filter { it !in away && mayTake(it) } else listOf(cover) }
            .firstOrNull { it != memberSub }
    }

    private fun coversOf(
        memberSub: String,
        absences: List<CoveredAbsence>,
    ): List<String> = absences.filter { it.memberSub == memberSub }.mapNotNull { it.coverSub }
}
