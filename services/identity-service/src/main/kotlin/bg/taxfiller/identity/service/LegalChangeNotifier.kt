package bg.taxfiller.identity.service

import bg.taxfiller.identity.entity.NoticeRecipientEntity
import java.time.LocalDate

/**
 * V07: tells one account by e-mail that a material new version of a legal [document] applies from [effective] (template
 * `terms_changed`: the day and a link to the text, nothing else). Hands the request over at once and throws when it could
 * not, so the caller's claim is rolled back and the next run tries again.
 */
fun interface LegalChangeNotifier {
    fun materialChange(
        recipient: NoticeRecipientEntity,
        document: String,
        version: String,
        effective: LocalDate,
    )
}
