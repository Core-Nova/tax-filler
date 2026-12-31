package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.AccountExport
import bg.taxfiller.identity.model.PhoneStatus
import bg.taxfiller.identity.repository.AdminUserRepository
import bg.taxfiller.identity.repository.ConsentRepository
import bg.taxfiller.identity.repository.PhoneNumberRepository
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.util.UUID

/** Collects the account data its owner can export (M14, art. 15 and 20). The caller has already been reduced to the owner in person. */
@Service
class AccountExportService(
    private val users: AdminUserRepository,
    private val consents: ConsentRepository,
    private val sessions: UserSessions,
    private val phones: PhoneNumberRepository,
    private val crypto: PhoneCrypto,
    private val records: AccountExportRecords,
) {
    private val log = LoggerFactory.getLogger(AccountExportService::class.java)

    fun export(userId: UUID): AccountExport {
        val user = users.findById(userId) ?: throw NotFoundException("user_not_found")
        val result =
            AccountExport(
                id = user.id,
                email = user.email,
                emailVerified = user.emailVerified,
                status = user.status,
                roles = users.roles(userId).map { it.name }.sorted(),
                createdAt = user.createdAt,
                lastSignInAt = user.lastSignInAt,
                consents = consents.history(userId),
                sessions = sessions.list(userId),
                mfaEnrolled = user.mfaEnabled,
                phone = phones.find(userId)?.let { PhoneStatus(crypto.cipher.decrypt(it.phoneCipher), it.verifiedAt, null) },
                records = records.of(userId),
            )
        log.info("account data exported user={} sessions={} consents={}", userId, result.sessions.size, result.consents.size)
        return result
    }
}
