package bg.taxfiller.notification.client

import bg.taxfiller.notification.model.OutgoingEmail

/**
 * Hands one finished email to a provider and returns the provider's message id. Every implementation
 * behaves the same for callers: it either returns an id or throws, and it never logs the address or body.
 */
interface EmailSender {
    fun send(email: OutgoingEmail): String
}
