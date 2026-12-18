package bg.taxfiller.notification.client

import bg.taxfiller.notification.model.OutgoingEmail
import org.springframework.core.io.ByteArrayResource
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.mail.javamail.MimeMessageHelper

/** Sends through SMTP: Mailpit in development, the transactional email provider elsewhere. */
class SmtpEmailSender(
    private val mailSender: JavaMailSender,
    private val from: String,
) : EmailSender {
    override fun send(email: OutgoingEmail): String {
        val message = mailSender.createMimeMessage()
        MimeMessageHelper(message, true, "UTF-8").apply {
            setFrom(from)
            setTo(email.to)
            setSubject(email.subject)
            setText(email.text, email.html)
            email.attachments.forEach {
                addAttachment(
                    it.filename,
                    ByteArrayResource(it.content.toByteArray(Charsets.UTF_8)),
                    it.contentType,
                )
            }
        }
        email.headers.forEach { (name, value) -> message.setHeader(name, value) }
        mailSender.send(message)
        return message.messageID ?: ""
    }
}
