package bg.taxfiller.notification

import bg.taxfiller.notification.model.EmailCategory
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** U11, U12: every template names what it is for; security mail never unsubscribes and survives a complaint. */
class TemplateCategoryTest {
    private val templates = RealTemplates.repository.all()

    @Test
    fun `the security mails are exactly the ones that must always arrive`() {
        templates.filter { it.category == EmailCategory.SECURITY }.map { it.name }.shouldContainExactlyInAnyOrder(
            "verify_email",
            "password_reset",
            "password_changed",
            "new_sign_in",
            "two_factor_changed",
            "sign_in_method_changed",
            "email_change_confirm",
            "email_changed_notice",
            "break_glass_opened",
            "approval_code",
        )
    }

    @Test
    fun `only reminders can be unsubscribed from and invitations cannot`() {
        templates.filter { it.category.optional }.map { it.name }.shouldContainExactlyInAnyOrder(
            "document_ready",
            "return_unfinished",
            "deadline_reminder",
            "notification_digest",
        )
        templates.filter { it.name.endsWith("_invitation") }.all { it.category == EmailCategory.TRANSACTIONAL } shouldBe true
    }
}
