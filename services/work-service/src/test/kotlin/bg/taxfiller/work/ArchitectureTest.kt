package bg.taxfiller.work

import bg.taxfiller.testing.ServiceType
import bg.taxfiller.testing.assertArchitecture
import bg.taxfiller.testing.assertEveryEndpointDeclaresAccess
import bg.taxfiller.work.model.RecordKinds
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertArchitecture(ServiceType.REST_SERVICE, "bg.taxfiller.work")
    }

    @Test
    fun `every endpoint declares what it needs`() {
        assertEveryEndpointDeclaresAccess("bg.taxfiller.work")
    }

    @Test
    fun `every record type is known by the type its routes check`() {
        listOf(
            "job",
            "task",
            "request",
            "meeting",
            "slot",
            "nra_letter",
            "approval",
            "deadline",
            "time_entry",
            "timesheet",
            "automation",
            "job_template",
            "registration",
        ).forEach { RecordKinds.ALL.of(it)?.type shouldBe it }
    }
}
