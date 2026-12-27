package bg.taxfiller.catalogue

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.ints.shouldBeGreaterThan
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test

class ServiceCatalogueTest {
    private val catalogue = ClasspathServiceCatalogues().of("BG")!!

    @Test
    fun `the Bulgarian catalogue is complete and passes its own check`() {
        catalogue.services shouldHaveSize 60
        catalogue.services.count { it.suggest != null } shouldBeGreaterThan 5
        CatalogueCheck.problems(catalogue, "BG").shouldBeEmpty()
    }

    @Test
    fun `every document is used, every group has services and every text is Bulgarian where it says so`() {
        val used = catalogue.services.flatMap { it.documents }.toSet()
        (catalogue.documents.keys - used).shouldBeEmpty()
        (catalogue.groups.map { it.key } - catalogue.services.map { it.group }.toSet()).shouldBeEmpty()
        val latinOnly = Regex("^[^а-яА-Я]*$")
        catalogue.services
            .flatMap { s ->
                s.steps.map { it.bg } + s.name.bg + s.description.bg
            }.filter { latinOnly.matches(it) }
            .shouldBeEmpty()
        catalogue.services
            .flatMap { s ->
                s.steps.map { it.en } + s.name.en + s.description.en
            }.filter { it.contains(Regex("[а-яА-Я]")) }
            .shouldBeEmpty()
    }

    @Test
    fun `no text names a price`() {
        catalogue.services
            .flatMap { s -> s.steps + s.name + s.description }
            .flatMap { listOf(it.bg, it.en) }
            .filter { it.contains(Regex("€|EUR|(?<![а-я])лв(?![а-я])")) }
            .shouldBeEmpty()
    }

    @Test
    fun `the standard tasks follow documents, review and the client's approval`() {
        val tasks = catalogue.tasks
        catalogue.tasksOf(catalogue.service("vat_monthly")!!) shouldContainExactly listOf(tasks.documents, tasks.review, tasks.client)
        catalogue.tasksOf(catalogue.service("annual_accounts")!!) shouldContainExactly listOf(tasks.documents, tasks.partner, tasks.client)
        catalogue.tasksOf(catalogue.service("tax_consultation")!!) shouldContainExactly listOf(tasks.documents)
    }

    @Test
    fun `an unknown country has no catalogue`() {
        ClasspathServiceCatalogues().of("RO") shouldBe null
        ClasspathServiceCatalogues().of("../BG") shouldBe null
    }

    @Test
    fun `a file with a repeated key, an unknown document and a lost rule is refused with every reason`() {
        val service = catalogue.service("vat_monthly")!!
        val broken = service.copy(documents = listOf("no_such_document"), dueRule = "no_such_rule", leadDays = null)
        val problems = CatalogueCheck.problems(catalogue.copy(services = listOf(service, broken)), "BG").joinToString("; ")
        problems shouldContain "repeated key"
        problems shouldContain "document no_such_document"
        problems shouldContain "dueRule not among deadlines"
        problems shouldContain "leadDays"
    }

    @Test
    fun `a file of another country is not served`() {
        val bulgarian = ClasspathServiceCatalogues { javaClass.getResourceAsStream("/service-catalogue/BG.yaml") }
        shouldThrow<InvalidCatalogueException> { bulgarian.of("RO") }.message shouldContain "country is BG"
    }
}
