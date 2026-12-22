package bg.taxfiller.practice.config

import bg.taxfiller.practice.repository.JdbcMemberDirectory
import bg.taxfiller.practice.repository.MemberDirectory
import bg.taxfiller.practice.service.FirmTransactions
import bg.taxfiller.practice.service.MemberRoleSync
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.slf4j.LoggerFactory
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.dao.DataAccessException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer

/**
 * After a firm request this service answered without an error (the member passed the access checks), hands the token to
 * [MemberRoleSync]. A failed write is logged with the cause's type only and changes nothing for the answer, already sent.
 */
class MemberRoleLearning(
    private val sync: MemberRoleSync,
) : HandlerInterceptor {
    private val log = LoggerFactory.getLogger(MemberRoleLearning::class.java)

    override fun afterCompletion(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
        ex: Exception?,
    ) {
        if (ex != null || response.status >= FIRST_ERROR) return
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal ?: return
        try {
            sync.seen(principal)
        } catch (e: DataAccessException) {
            log.warn("member roles not written: {}", e.javaClass.simpleName)
        }
    }

    private companion object {
        const val FIRST_ERROR = 400
    }
}

/** The member role directory and the learning of roles from members' tokens (AF56). */
@Configuration
class MemberRoleConfig {
    @Bean
    fun memberDirectory(jdbc: JdbcClient): MemberDirectory = JdbcMemberDirectory(jdbc)

    @Bean
    fun memberRoleSync(
        directory: MemberDirectory,
        transactions: FirmTransactions,
    ): MemberRoleSync = MemberRoleSync(directory, transactions)

    @Bean
    fun memberRoleLearning(sync: MemberRoleSync): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(MemberRoleLearning(sync))
                    .addPathPatterns("/v1/**")
                    .excludePathPatterns("/v1/internal/**", "/v1/public/**", "/v1/portal/**", "/v1/proposals/*/sign-callback")
            }
        }
}
