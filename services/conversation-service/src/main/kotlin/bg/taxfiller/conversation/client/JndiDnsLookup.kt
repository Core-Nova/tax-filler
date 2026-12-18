package bg.taxfiller.conversation.client

import bg.taxfiller.conversation.model.DnsLookup
import java.util.Hashtable
import javax.naming.NamingException
import javax.naming.directory.InitialDirContext

/**
 * [DnsLookup] through the JDK's DNS provider (the resolver of the host, no library). A name that does not exist, or a
 * resolver that does not answer, is an empty list: the record counts as not found and the firm checks again later.
 */
class JndiDnsLookup : DnsLookup {
    override fun txt(name: String): List<String> = lookup(name, "TXT").map { it.split("\" \"").joinToString("").trim('"') }

    override fun cname(name: String): List<String> = lookup(name, "CNAME")

    private fun lookup(
        name: String,
        type: String,
    ): List<String> {
        val env =
            Hashtable<String, String>().apply {
                put("java.naming.factory.initial", "com.sun.jndi.dns.DnsContextFactory")
                put("com.sun.jndi.dns.timeout.initial", "2000")
                put("com.sun.jndi.dns.timeout.retries", "1")
            }
        return try {
            val context = InitialDirContext(env)
            try {
                val attribute = context.getAttributes(name, arrayOf(type)).get(type) ?: return emptyList()
                (0 until attribute.size()).map { attribute.get(it).toString() }
            } finally {
                context.close()
            }
        } catch (_: NamingException) {
            emptyList()
        }
    }
}
