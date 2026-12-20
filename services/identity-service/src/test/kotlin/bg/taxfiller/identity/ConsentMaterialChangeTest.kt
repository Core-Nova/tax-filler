package bg.taxfiller.identity

import bg.taxfiller.identity.entity.ConsentRecordEntity
import bg.taxfiller.identity.model.ConsentPurpose
import bg.taxfiller.identity.model.ConsentStatus
import bg.taxfiller.identity.model.LegalDocument
import bg.taxfiller.identity.model.NoticePeriod
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate

/**
 * V07: who is asked to accept a new version. A material version asks everyone from the day it applies; before that day an
 * account that accepted an earlier version is not asked yet; a version that is not material keeps the acceptance of the
 * versions it lists; a draft (no date) asks at once, as before. V16: an account told by e-mail is asked no sooner than 14
 * days after that e-mail.
 */
class ConsentMaterialChangeTest {
    private val effective = LocalDate.of(2027, 3, 1)

    private fun purpose(
        version: String = "2027-03",
        effective: LocalDate? = this.effective,
        stillAccepted: List<String> = emptyList(),
    ) = ConsentPurpose(
        "terms",
        version,
        required = true,
        withdrawable = false,
        document =
            LegalDocument("terms", "terms-of-service", version, effective, listOf("bg", "en"), stillAccepted.isEmpty(), stillAccepted),
    )

    private fun given(version: String) = ConsentRecordEntity("terms", version, "given", "web", Instant.parse("2026-12-01T09:00:00Z"))

    private fun asked(
        purpose: ConsentPurpose,
        latest: ConsentRecordEntity?,
        today: LocalDate,
        noticedOn: LocalDate? = null,
    ) = ConsentStatus(purpose, latest, today, noticedOn).requiresAcceptance

    @Test
    fun `a material version asks an account that accepted an older one from the day it applies, not before`() {
        asked(purpose(), given("2027-01"), effective.minusDays(1)) shouldBe false
        asked(purpose(), given("2027-01"), effective) shouldBe true
        asked(purpose(), given("2027-01"), effective.plusDays(30)) shouldBe true
    }

    @Test
    fun `the accepted current version is never asked again`() {
        asked(purpose(), given("2027-03"), effective.minusDays(5)) shouldBe false
        asked(purpose(), given("2027-03"), effective.plusDays(5)) shouldBe false
    }

    @Test
    fun `an account with no consent or a withdrawn one is asked even before the date`() {
        asked(purpose(), null, effective.minusDays(5)) shouldBe true
        asked(purpose(), given("2027-01").copy(decision = "withdrawn"), effective.minusDays(5)) shouldBe true
    }

    @Test
    fun `a version that is not material keeps the acceptance of the versions it lists, and only those`() {
        val minor = purpose(version = "2027-04", stillAccepted = listOf("2027-03"))
        asked(minor, given("2027-03"), effective.plusDays(1)) shouldBe false
        asked(minor, given("2027-01"), effective.plusDays(1)) shouldBe true
    }

    @Test
    fun `a draft without a date asks at once, and a purpose that is not required never asks`() {
        asked(purpose(version = "draft", effective = null), given("older"), effective) shouldBe true
        val optional = purpose().copy(required = false)
        asked(optional, null, effective) shouldBe false
    }

    @Test
    fun `V16 an account told late is asked no sooner than 14 days after its e-mail`() {
        val told = effective.minusDays(3)
        asked(purpose(), given("2027-01"), effective, told) shouldBe false
        asked(purpose(), given("2027-01"), told.plusDays(13), told) shouldBe false
        asked(purpose(), given("2027-01"), told.plusDays(14), told) shouldBe true
    }

    @Test
    fun `V16 an account told in time is asked from the version's own date`() {
        asked(purpose(), given("2027-01"), effective, effective.minusDays(14)) shouldBe true
        asked(purpose(), given("2027-01"), effective, effective.minusDays(20)) shouldBe true
        asked(purpose(), given("2027-01"), effective.minusDays(1), effective.minusDays(14)) shouldBe false
    }

    @Test
    fun `V16 the notice period never changes who has no consent or accepted the version`() {
        asked(purpose(), null, effective.minusDays(5), effective.minusDays(5)) shouldBe true
        asked(purpose(), given("2027-03"), effective.plusDays(30), effective.minusDays(1)) shouldBe false
    }

    @Test
    fun `V16 the day a version applies is the later of its date and 14 days after the e-mail`() {
        NoticePeriod.MIN_DAYS shouldBe 14L
        NoticePeriod.appliesOn(effective, null) shouldBe effective
        NoticePeriod.appliesOn(effective, effective.minusDays(14)) shouldBe effective
        NoticePeriod.appliesOn(effective, effective.minusDays(30)) shouldBe effective
        NoticePeriod.appliesOn(effective, effective.minusDays(13)) shouldBe effective.plusDays(1)
        NoticePeriod.appliesOn(effective, effective) shouldBe effective.plusDays(14)
    }
}
