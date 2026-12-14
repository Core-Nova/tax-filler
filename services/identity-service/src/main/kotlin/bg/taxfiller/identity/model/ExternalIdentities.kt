package bg.taxfiller.identity.model

import java.io.Serializable
import java.time.Instant
import java.util.UUID

/** The outside sign-in providers an account can be linked to (ADR 0002). Only Google today. */
enum class ExternalProvider(
    val wire: String,
) {
    GOOGLE("google"),
}

/** How a person signed in or signed up; carried by the account events, never with an address. */
enum class SignInMethod(
    val wire: String,
) {
    PASSWORD("password"),
    GOOGLE("google"),
}

/**
 * What identity-service takes from a validated Google ID token (A-GS-4): the subject id and the address with its
 * verified flag. The display name is not taken.
 */
data class ExternalIdentity(
    val provider: ExternalProvider,
    val subject: String,
    val email: String?,
    val emailVerified: Boolean,
) {
    /** Never prints the address: this object may end up in a log line by accident. */
    override fun toString(): String = "ExternalIdentity(provider=${provider.wire})"
}

/** One stored link between an account and an outside account. */
data class ExternalLink(
    val userId: UUID,
    val provider: ExternalProvider,
    val linkedAt: Instant,
)

/** Why a Google sign-in, sign-up or link did not go through; [param] is the `?error=` value of the sign-in page. */
enum class ExternalRefusal(
    val param: String,
) {
    /** Google says the address is not verified (or gave none). */
    EMAIL_UNVERIFIED("google_unverified"),

    /** Staff roles and the admin client never use Google (A-GS-3). */
    NOT_ALLOWED("google_not_allowed"),

    /** The account is locked (by an admin or after failed sign-ins). */
    LOCKED("locked"),

    /** The account with this address has not confirmed its own address yet. */
    ACCOUNT_UNVERIFIED("unverified"),

    /** This Google account is already linked to another account. */
    IN_USE("google_in_use"),

    /** The account already has a Google link (one per provider). */
    ALREADY_LINKED("google_already_linked"),
}

/** The result of a Google sign-in: which way the flow goes on. */
sealed interface ExternalSignInOutcome {
    /** A known link: sign in to [userId] (the second factor follows as after a password). */
    data class SignIn(
        val userId: UUID,
    ) : ExternalSignInOutcome

    /** Unknown subject, the address belongs to [userId]: not merged until the person proves that account (A-GS-2). */
    data class NeedsProof(
        val userId: UUID,
    ) : ExternalSignInOutcome

    /** Unknown subject and no account with the address: a new account once the terms are accepted. */
    data object NewAccount : ExternalSignInOutcome

    data class Refused(
        val reason: ExternalRefusal,
    ) : ExternalSignInOutcome
}

/** The result of linking Google from the account page. */
sealed interface ExternalLinkOutcome {
    data object Linked : ExternalLinkOutcome

    data class Refused(
        val reason: ExternalRefusal,
    ) : ExternalLinkOutcome
}

/**
 * The interim states of a Google flow, kept only in the server-side session of the browser that ran it: short-lived,
 * bound to that browser (the session cookie), used once. Never a Google token.
 */
sealed interface PendingExternal : Serializable {
    val expiresAt: Instant

    /** Link [subject] to [userId] after the person signs in to that account with its password in this session. */
    data class Link(
        val provider: ExternalProvider,
        val subject: String,
        val userId: UUID,
        override val expiresAt: Instant,
    ) : PendingExternal

    /** Make a new account for [subject] with [email] (verified by Google) once the terms are accepted on our page. */
    data class SignUp(
        val provider: ExternalProvider,
        val subject: String,
        val email: String,
        override val expiresAt: Instant,
    ) : PendingExternal {
        override fun toString(): String = "SignUp(provider=${provider.wire})"
    }

    /** The signed-in owner [userId] asked to link Google from the account page (ticket redeemed in this session). */
    data class LinkFromAccount(
        val userId: UUID,
        override val expiresAt: Instant,
    ) : PendingExternal
}

/** A started link from the account page: the address the browser opens and when the ticket in it stops working. */
data class LinkStart(
    val url: String,
    val expiresAt: Instant,
)

/** The sign-in methods of one account, for the owner and the admin view (never the provider's subject id). */
data class SignInMethods(
    val passwordSet: Boolean,
    val links: List<ExternalLink>,
) {
    fun methods(): List<SignInMethod> =
        buildList {
            if (passwordSet) add(SignInMethod.PASSWORD)
            if (links.any { it.provider == ExternalProvider.GOOGLE }) add(SignInMethod.GOOGLE)
        }
}
