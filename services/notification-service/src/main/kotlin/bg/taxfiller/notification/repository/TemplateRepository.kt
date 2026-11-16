package bg.taxfiller.notification.repository

import bg.taxfiller.notification.model.EmailLayout
import bg.taxfiller.notification.model.EmailTemplate

/** Read access to the email templates and their shared layout. */
interface TemplateRepository {
    fun find(name: String): EmailTemplate?

    fun all(): List<EmailTemplate>

    fun layout(): EmailLayout
}
