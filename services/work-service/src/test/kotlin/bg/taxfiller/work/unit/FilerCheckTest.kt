package bg.taxfiller.work.unit

import bg.taxfiller.contracts.practice.PracticeRestClient
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.work.client.HttpFilerDirectory
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.FilerDirectory
import bg.taxfiller.work.model.FilersUnavailableException
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.service.FilerCheck
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.web.client.RestClient
import java.util.UUID

/** AF33 (flag `firm.filer_check`): who may mark a job filed, from practice-service's authorities register. */
class FilerCheckTest {
    private val entity = UUID.randomUUID()
    private val filer = UUID.randomUUID().toString()
    private val other = UUID.randomUUID().toString()
    private val asked = mutableListOf<Pair<UUID, UUID>>()

    private val directory =
        FilerDirectory { firm, entityId ->
            asked += firm to entityId
            if (entityId == entity) setOf(filer) else emptySet()
        }

    private fun check(on: Boolean = true) = FilerCheck({ key, _, _ -> on && key == FeatureFlags.FILER_CHECK }, directory)

    private fun context(
        caller: Caller,
        data: String = """{"entityId":"$entity"}""",
    ) = contextOf(caller, aRecord(JobKind.READY, data))

    @Test
    fun `a listed member files and the firm and entity are the ones asked`() {
        check().requireMayFile(context(member(filer, "accountant")))
        asked shouldBe listOf(FIRM to entity)
    }

    @Test
    fun `a member the register does not list is refused`() {
        shouldThrow<ForbiddenException> { check().requireMayFile(context(member(other, "partner"))) }.code shouldBe
            "filer_not_authorised"
    }

    @Test
    fun `an entity practice-service does not hold has no filer`() {
        val unknown = """{"entityId":"${UUID.randomUUID()}"}"""
        shouldThrow<ForbiddenException> { check().requireMayFile(context(member(filer, "accountant"), unknown)) }.code shouldBe
            "filer_not_authorised"
    }

    @Test
    fun `off, a job without an entity, or a system move is not checked`() {
        check(on = false).requireMayFile(context(member(other, "partner")))
        check().requireMayFile(context(member(other, "partner"), "{}"))
        check().requireMayFile(context(Caller(null, FIRM)))
        asked shouldBe emptyList()
    }

    @Test
    fun `an outage is 503 and nothing is decided`() {
        val down = FilerCheck({ _, _, _ -> true }, { _, _ -> throw FilersUnavailableException("practice_down") })
        val refused = shouldThrow<FilersUnavailableException> { down.requireMayFile(context(member(filer, "accountant"))) }
        refused.status.value() shouldBe 503
    }

    @Test
    fun `without a machine client the directory answers unavailable, never an empty list`() {
        val http =
            RestClient
                .builder()
                .baseUrl("http://practice.invalid")
                .build()
        val directory = HttpFilerDirectory(PracticeRestClient(http), null)
        val refused = shouldThrow<FilersUnavailableException> { directory.filers(FIRM, entity) }
        refused.reason shouldBe "no_service_client"
    }
}
