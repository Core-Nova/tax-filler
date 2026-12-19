package bg.taxfiller.conversation.client

import bg.taxfiller.conversation.model.MailSender
import bg.taxfiller.conversation.model.MailUnavailableException
import bg.taxfiller.conversation.model.OutgoingMail
import org.springframework.mail.MailException
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.mail.javamail.MimeMessageHelper

/**
 * [MailSender] over SMTP (`spring.mail.*`): Mailpit in development, the firm's mail provider elsewhere. Plain text,
 * sent from the firm's mailbox address (AF14: or the firm address, with its name, `Reply-To` and `References`) with the
 * mail record's own `Message-ID`. A refusal of the server is 503
 * `mail_unavailable`; nothing of the mail is logged. The provider id answered is the `Message-ID` set here.
 */
class SmtpMailSender(
    private val mailSender: JavaMailSender,
) : MailSender {
    override fun send(mail: OutgoingMail): String {
        val message = mailSender.createMimeMessage()
        MimeMessageHelper(message, false, "UTF-8").apply {
            if (mail.fromName.isNullOrBlank()) setFrom(mail.from) else setFrom(mail.from, mail.fromName)
            mail.replyTo?.let { setReplyTo(it) }
            setTo(mail.to.toTypedArray())
            if (mail.cc.isNotEmpty()) setCc(mail.cc.toTypedArray())
            setSubject(mail.subject)
            setText(mail.body, false)
        }
        message.setHeader(MESSAGE_ID, mail.messageId)
        mail.inReplyTo?.let { message.setHeader(IN_REPLY_TO, it) }
        if (mail.references.isNotEmpty()) message.setHeader(REFERENCES, mail.references.joinToString(" "))
        try {
            mailSender.send(message)
        } catch (_: MailException) {
            throw MailUnavailableException()
        }
        return mail.messageId
    }

    private companion object {
        const val MESSAGE_ID = "Message-ID"
        const val IN_REPLY_TO = "In-Reply-To"
        const val REFERENCES = "References"
    }
}
