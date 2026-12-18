package bg.taxfiller.work.unit

import bg.taxfiller.work.model.FieldProblem
import bg.taxfiller.work.model.TemplateContent
import bg.taxfiller.work.model.TemplateItem
import bg.taxfiller.work.model.TemplateKinds
import bg.taxfiller.work.service.TemplateRules
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** AF38: what a template may hold, by kind. */
class TemplateRulesTest {
    private fun problems(
        kind: String,
        name: String?,
        content: TemplateContent,
    ) = TemplateRules.problems(kind, name, content)

    private fun items(vararg texts: String) = texts.map { TemplateItem(text = it) }

    @Test
    fun `a good message has no problem`() {
        problems(TemplateKinds.MESSAGE, "Reminder", TemplateContent(subject = "Hello {client.name}", body = "Dear {client.name}")) shouldBe
            emptyList()
    }

    @Test
    fun `a message needs a subject and a body`() {
        val found = problems(TemplateKinds.MESSAGE, "Reminder", TemplateContent())
        found shouldContain FieldProblem("content.subject", "required")
        found shouldContain FieldProblem("content.body", "required")
    }

    @Test
    fun `a message has no items`() {
        problems(TemplateKinds.MESSAGE, "M", TemplateContent(subject = "s", body = "b", items = items("x"))) shouldContain
            FieldProblem("content.items", "not_allowed")
    }

    @Test
    fun `a message body is at most 10000 characters and the subject 200`() {
        val found = problems(TemplateKinds.MESSAGE, "M", TemplateContent(subject = "s".repeat(201), body = "b".repeat(10_001)))
        found shouldContain FieldProblem("content.subject", "too_long")
        found shouldContain FieldProblem("content.body", "too_long")
        problems(TemplateKinds.MESSAGE, "M", TemplateContent(subject = "s".repeat(200), body = "b".repeat(10_000))) shouldBe emptyList()
    }

    @Test
    fun `a name is required and at most 120 characters`() {
        problems(TemplateKinds.CHECKLIST, null, TemplateContent(items = items("a"))) shouldContain FieldProblem("name", "required")
        problems(TemplateKinds.CHECKLIST, "  ", TemplateContent(items = items("a"))) shouldContain FieldProblem("name", "required")
        problems(TemplateKinds.CHECKLIST, "n".repeat(121), TemplateContent(items = items("a"))) shouldContain
            FieldProblem("name", "too_long")
        problems(TemplateKinds.CHECKLIST, "n".repeat(120), TemplateContent(items = items("a"))) shouldBe emptyList()
    }

    @Test
    fun `an unknown kind is invalid`() {
        problems("poem", "N", TemplateContent(items = items("a"))) shouldContain FieldProblem("kind", "invalid")
    }

    @Test
    fun `a list needs at least one item and at most fifty`() {
        problems(TemplateKinds.TASK_LIST, "T", TemplateContent()) shouldContain FieldProblem("content.items", "required")
        problems(TemplateKinds.TASK_LIST, "T", TemplateContent(items = items(*Array(51) { "t$it" }))) shouldContain
            FieldProblem("content.items", "too_many")
        problems(TemplateKinds.TASK_LIST, "T", TemplateContent(items = items(*Array(50) { "t$it" }))) shouldBe emptyList()
    }

    @Test
    fun `an item needs a text of at most 200 characters`() {
        val found =
            problems(
                TemplateKinds.CHECKLIST,
                "C",
                TemplateContent(items = listOf(TemplateItem(text = " "), TemplateItem(text = "x".repeat(201)))),
            )
        found shouldContain FieldProblem("content.items.0.text", "required")
        found shouldContain FieldProblem("content.items.1.text", "too_long")
    }

    @Test
    fun `only a task list item has a due offset and a priority`() {
        val item = TemplateItem(text = "t", dueInDays = 3, priority = "urgent")
        problems(TemplateKinds.TASK_LIST, "T", TemplateContent(items = listOf(item))) shouldBe emptyList()
        problems(TemplateKinds.CHECKLIST, "C", TemplateContent(items = listOf(item))) shouldContain
            FieldProblem("content.items.0", "not_allowed")
        problems(TemplateKinds.REQUEST_LIST, "R", TemplateContent(items = listOf(item))) shouldContain
            FieldProblem("content.items.0", "not_allowed")
    }

    @Test
    fun `a task priority is normal or urgent`() {
        val found = problems(TemplateKinds.TASK_LIST, "T", TemplateContent(items = listOf(TemplateItem("t", priority = "whenever"))))
        found shouldContain FieldProblem("content.items.0.priority", "invalid")
    }

    @Test
    fun `an item due offset is within a year either way`() {
        problems(TemplateKinds.TASK_LIST, "T", TemplateContent(items = listOf(TemplateItem("t", dueInDays = 366)))) shouldContain
            FieldProblem("content.items.0.dueInDays", "invalid")
        problems(TemplateKinds.TASK_LIST, "T", TemplateContent(items = listOf(TemplateItem("t", dueInDays = -365)))) shouldBe emptyList()
    }

    @Test
    fun `only a request list has a title and a due offset`() {
        problems(TemplateKinds.REQUEST_LIST, "R", TemplateContent(title = "Documents", dueInDays = 7, items = items("ID"))) shouldBe
            emptyList()
        problems(TemplateKinds.CHECKLIST, "C", TemplateContent(title = "Nope", items = items("a"))) shouldContain
            FieldProblem("content.title", "not_allowed")
        problems(TemplateKinds.TASK_LIST, "T", TemplateContent(dueInDays = 3, items = items("a"))) shouldContain
            FieldProblem("content.title", "not_allowed")
    }

    @Test
    fun `a list has no message text`() {
        problems(TemplateKinds.CHECKLIST, "C", TemplateContent(body = "no", items = items("a"))) shouldContain
            FieldProblem("content.body", "not_allowed")
    }

    @Test
    fun `a field the engine does not know is named where it sits`() {
        val found = problems(TemplateKinds.MESSAGE, "M", TemplateContent(subject = "Hi {client.name}", body = "Your {client.iban}"))
        found shouldContain FieldProblem("content.body", "unknown_field")
        found shouldNotContain FieldProblem("content.subject", "unknown_field")
        val list = problems(TemplateKinds.CHECKLIST, "C", TemplateContent(items = items("ok", "{secret}")))
        list shouldContain FieldProblem("content.items.1.text", "unknown_field")
    }

    @Test
    fun `normalise trims the texts and drops what a message does not use`() {
        val out =
            TemplateRules.normalise(
                TemplateKinds.MESSAGE,
                TemplateContent(subject = " s ", body = " b ", title = "t", items = items("x")),
            )
        out shouldBe TemplateContent(subject = "s", body = "b")
    }

    @Test
    fun `normalise keeps due offsets and priorities for tasks only`() {
        val item = TemplateItem(" Call ", 2, "urgent")
        TemplateRules.normalise(TemplateKinds.TASK_LIST, TemplateContent(items = listOf(item))).items shouldBe
            listOf(TemplateItem("Call", 2, "urgent"))
        TemplateRules.normalise(TemplateKinds.CHECKLIST, TemplateContent(items = listOf(item))).items shouldBe listOf(TemplateItem("Call"))
    }

    @Test
    fun `normalise gives a request list a trimmed title or none`() {
        TemplateRules
            .normalise(
                TemplateKinds.REQUEST_LIST,
                TemplateContent(title = " Docs ", dueInDays = 5, items = items("a")),
            ).title shouldBe
            "Docs"
        TemplateRules.normalise(TemplateKinds.REQUEST_LIST, TemplateContent(title = "  ", items = items("a"))).title shouldBe null
    }
}
