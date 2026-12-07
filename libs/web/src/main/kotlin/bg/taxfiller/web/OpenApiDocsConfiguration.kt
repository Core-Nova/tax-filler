package bg.taxfiller.web

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.AuthorizedRecord
import org.springdoc.core.utils.SpringDocUtils
import org.springframework.boot.autoconfigure.AutoConfiguration
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass

/**
 * AX03: when springdoc is on the classpath (services' tests only), it leaves out the parameters our argument
 * resolvers fill in: the verified [Principal] and the `@AuthorizedRecord` record. They are not query parameters.
 */
@AutoConfiguration
@ConditionalOnClass(name = ["org.springdoc.core.utils.SpringDocUtils"])
class OpenApiDocsConfiguration {
    init {
        SpringDocUtils
            .getConfig()
            .addRequestWrapperToIgnore(Principal::class.java)
            .addAnnotationsToIgnore(AuthorizedRecord::class.java)
    }
}
