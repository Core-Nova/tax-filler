package bg.taxfiller.conversation.client

import bg.taxfiller.conversation.model.MailSender
import bg.taxfiller.conversation.model.MailUnavailableException
import bg.taxfiller.conversation.model.OutgoingMail
import org.springframework.mail.MailException
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.mail.javamail.MimeMessageHelper

/**
 * [MailSender] over SMTP (`spring.mail.*`): Mailpit in development, the firm's mail provider elsewhere. Plain text,
 * sent from the firm's mailbox address with the mail record's own `Message-ID`. A refusal of the server is 503
 * `mail_unavailable`; nothing of the mail is logged.
 */
class SmtpMailSender(
    private val mailSender: JavaMailSender,
) : MailSender {
    override fun send(mail: OutgoingMail) {
        val message = mailSender.createMimeMessage()
        MimeMessageHelper(message, false, "UTF-8").apply {
            setFrom(mail.from)
            setTo(mail.to.toTypedArray())
            if (mail.cc.isNotEmpty()) setCc(mail.cc.toTypedArray())
            setSubject(mail.subject)
            setText(mail.body, false)
        }
        message.setHeader(MESSAGE_ID, mail.messageId)
        mail.inReplyTo?.let { message.setHeader(IN_REPLY_TO, it) }
        try {
            mailSender.send(message)
        } catch (_: MailException) {
            throw MailUnavailableException()
        }
    }

    private companion object {
        const val MESSAGE_ID = "Message-ID"
        const val IN_REPLY_TO = "In-Reply-To"
    }
}
