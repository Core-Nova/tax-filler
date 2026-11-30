package bg.taxfiller.audit.service

import bg.taxfiller.audit.repository.ErasedSubjectWriter
import java.time.Instant

/**
 * `user.deleted`: the trail is not erased. Records of a deleted account are evidence for the legal period (design
 * A-PV-5, SKILL.md "Erasure requests do not delete audit rows"); they carry only the opaque subject id, whose link to
 * a person goes with the account in identity-service. The service notes that the subject is gone, nothing more, and
 * is not one of the services identity waits for (`user.erasure_completed`).
 */
class ErasureService(
    private val erased: ErasedSubjectWriter,
) {
    /** False when the subject was already noted (a redelivery). */
    fun subjectDeleted(
        userId: String,
        at: Instant,
    ): Boolean = erased.markErased(userId, at)
}
