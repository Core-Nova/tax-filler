package bg.taxfiller.identity.service

import bg.taxfiller.identity.repository.AdminUserRepository
import bg.taxfiller.identity.repository.UserRepository
import bg.taxfiller.security.Role
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.security.SecureRandom
import java.util.UUID

/** A development staff account: [key] names its line in the credentials file. */
data class SeedAccount(
    val key: String,
    val email: String,
    val role: Role,
)

/**
 * Creates the development staff accounts (admin, support, analyst) with random passwords. Never
 * wired outside the dev and local profiles; the passwords leave this class only as a return value
 * for the caller to write to a git-ignored file.
 */
@Service
class DevSeedService(
    private val users: UserRepository,
    private val admin: AdminUserRepository,
    private val encoder: PasswordEncoder,
) {
    private val random = SecureRandom()

    /** Creates or resets each account and returns key -> new password. A staff account still has to enrol its second factor at first sign-in. */
    @Transactional
    fun provision(accounts: List<SeedAccount>): Map<String, String> =
        accounts.associate { account ->
            val password = newPassword()
            val id = users.findByEmail(account.email)?.id ?: create(account, password)
            admin.setPassword(id, encoder.encode(password))
            admin.replaceRoles(id, setOf(Role.TAX_USER, account.role))
            account.key to password
        }

    /** True when the account exists, so a run can leave accounts alone whose password is already on file. */
    fun exists(email: String): Boolean = users.findByEmail(email) != null

    private fun create(
        account: SeedAccount,
        password: String,
    ): UUID {
        val id = UUID.randomUUID()
        users.insert(id, account.email, encoder.encode(password))
        return id
    }

    private fun newPassword(): String = String(CharArray(PASSWORD_LENGTH) { ALPHABET[random.nextInt(ALPHABET.length)] })

    private companion object {
        const val PASSWORD_LENGTH = 24
        const val ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    }
}
