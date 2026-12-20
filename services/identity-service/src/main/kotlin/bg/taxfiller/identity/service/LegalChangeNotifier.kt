package bg.taxfiller.identity.service

import bg.taxfiller.identity.entity.NoticeRecipientEntity
import java.time.LocalDate

/**
 * V07: tells one account by e-mail that a material new version of a legal [document] applies from [effective] (template
 * `terms_changed`: the day, a link to the text and, V16, a link to where the contract is ended). [effective] is the day
 * for this account: never sooner than 14 days after the e-mail ([bg.taxfiller.identity.model.NoticePeriod]). Hands the request over at once and throws when it could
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
