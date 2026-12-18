package bg.taxfiller.identity.config

import bg.taxfiller.identity.repository.UserRepository
import org.springframework.security.authentication.DisabledException
import org.springframework.security.authentication.LockedException
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.userdetails.User
import org.springframework.security.core.userdetails.UserDetails
import org.springframework.security.core.userdetails.UserDetailsChecker
import org.springframework.security.core.userdetails.UserDetailsService
import org.springframework.security.core.userdetails.UsernameNotFoundException
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Component
import java.time.Instant
import java.util.UUID

/**
 * Runs after the password matched: a locked account, then an unverified one, is refused. The sign-in page words a lock
 * like a wrong password ([LoginFailureRedirect]); only the unverified hint is shown, to someone who knows the password.
 */
class AccountStateAfterPassword : UserDetailsChecker {
    override fun check(user: UserDetails) {
        if (!user.isAccountNonLocked) throw LockedException("locked")
        if (!user.isEnabled) throw DisabledException("unverified")
    }
}

/**
 * Looks an account up by the email typed into the sign-in form. The principal name is the user id,
 * never the email, so tokens carry an id as subject. An account without a password (made through Google) gets an
 * Argon2 hash of a random secret instead of its marker, so it costs the same check as any other and nothing matches it.
 */
@Component
class DatabaseUserDetailsService(
    private val users: UserRepository,
    private val encoder: PasswordEncoder,
) : UserDetailsService {
    private val unusableHash by lazy { encoder.encode(UUID.randomUUID().toString()) }

    override fun loadUserByUsername(username: String): UserDetails {
        val user = users.findByEmail(username.trim()) ?: throw UsernameNotFoundException("unknown account")
        val locked = user.isLocked(Instant.now())
        return User
            .withUsername(user.id.toString())
            .password(if (user.hasPassword) user.passwordHash else unusableHash)
            .disabled(!user.emailVerified)
            .accountLocked(locked)
            .authorities(users.roles(user.id).map { SimpleGrantedAuthority("ROLE_${it.name}") })
            .build()
    }
}
