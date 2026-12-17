package bg.taxfiller.work

import bg.taxfiller.work.model.TemplateContent
import bg.taxfiller.work.model.TemplateContext
import bg.taxfiller.work.model.TemplateItem
import bg.taxfiller.work.model.TemplateKinds
import bg.taxfiller.work.model.TemplateText
import bg.taxfiller.work.service.JobFacts
import bg.taxfiller.work.service.TemplateRenderer
import bg.taxfiller.work.service.TemplateRules
import bg.taxfiller.work.service.TemplateSeeds
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** The placeholder engine and the rules of what a template may hold: no database, no HTTP. */
class TemplateTextTest {
    @Test
    fun `fields are found once each and only in the exact form`() {
        TemplateText.fields("Hi {client.name}, {job.period} and {client.name} again; {} { x } {a.b.c} {Client.name}") shouldContainExactly
            listOf("client.name", "job.period")
        TemplateText.unknown("{client.name} {client.nme} {deadline} {x}") shouldContainExactly listOf("client.nme", "x")
    }

    @Test
    fun `a value is put in once and never read as a field or code`() {
        val out =
            TemplateText.render(
                "A {client.name} B {job.title} C {deadline}",
                mapOf("client.name" to "{job.title}", "job.title" to "T"),
            )
        out.text shouldBe "A {job.title} B T C {deadline}"
        out.missing shouldContainExactly listOf("deadline")
        TemplateText.render("{{client.name}} \${1+1} #{x} <% 1 %>", mapOf("client.name" to "N")).text shouldBe "{N} \${1+1} #{x} <% 1 %>"
    }

    @Test
    fun `the e-mail form escapes the template and the values and breaks lines`() {
        val out = TemplateText.render("<b>Hi</b> {client.name} & co\nBye \"you\"", mapOf("client.name" to "<script>alert('x')</script>"))
        out.html shouldBe "&lt;b&gt;Hi&lt;/b&gt; &lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt; &amp; co<br>Bye &quot;you&quot;"
        out.text shouldBe "<b>Hi</b> <script>alert('x')</script> & co\nBye \"you\""
    }

    @Test
    fun `the renderer fills the job's fields itself and lets the caller fill only names`() {
        val values =
            TemplateRenderer().values(
                JobFacts("Return", "2026", "personal_return", LocalDate.of(2027, 4, 30)),
                TemplateContext(
                    mapOf(
                        "client.name" to "Ana\nTest",
                        "job.title" to "Forged",
                        "deadline" to "1999-01-01",
                        "other" to "x",
                        "firm.name" to " ",
                    ),
                ),
                LocalDate.of(2026, 12, 1),
            )
        values["client.name"] shouldBe "Ana Test"
        values["job.title"] shouldBe "Return"
        values["deadline"] shouldBe "2027-04-30"
        values["today"] shouldBe "2026-12-01"
        values.containsKey("other") shouldBe false
        values.containsKey("firm.name") shouldBe false
    }

    @Test
    fun `a save is refused for unknown fields, empty or too long content and content of another kind`() {
        val message = TemplateContent(subject = "Hi {client.nme}", body = "Dear {client.name}")
        TemplateRules.problems(TemplateKinds.MESSAGE, "N", message).map { it.field to it.code } shouldContainExactly
            listOf("content.subject" to "unknown_field")
        TemplateRules.problems(TemplateKinds.MESSAGE, "N", TemplateContent(subject = "S", body = " ")).map { it.field } shouldContainExactly
            listOf("content.body")
        TemplateRules.problems(TemplateKinds.TASK_LIST, "N", TemplateContent(items = emptyList())).map { it.code } shouldContainExactly
            listOf("required")
        val list =
            TemplateContent(items = listOf(TemplateItem("ok {deadline}"), TemplateItem("{bad.field}"), TemplateItem("x".repeat(201))))
        TemplateRules.problems(TemplateKinds.CHECKLIST, "N", list).map { it.field to it.code } shouldContainExactly
            listOf("content.items.2.text" to "too_long", "content.items.1.text" to "unknown_field")
        TemplateRules.problems(TemplateKinds.CHECKLIST, "N", TemplateContent(items = listOf(TemplateItem("a", dueInDays = 3)))).map {
            it.code
        } shouldContainExactly
            listOf("not_allowed")
        TemplateRules
            .problems(
                "nope",
                null,
                message,
            ).map { it.field }
            .toSet()
            .containsAll(setOf("kind", "name", "content.subject")) shouldBe
            true
    }

    @Test
    fun `every standard template passes the rules`() {
        TemplateSeeds.ALL.forEach { seed ->
            TemplateRules.problems(seed.kind, seed.name, seed.content) shouldBe emptyList()
        }
    }
}
