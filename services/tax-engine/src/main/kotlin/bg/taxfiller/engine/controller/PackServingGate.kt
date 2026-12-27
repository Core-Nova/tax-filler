package bg.taxfiller.engine.controller

import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.JurisdictionService
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.HandlerMapping

/**
 * Serves a jurisdiction's pack only while the registry has it open or closed (CY07): every endpoint whose path names a
 * tax year (`/v1/{country}/{year}/...` and the deprecated `/v1/{year}/...`, which means BG) answers 409
 * `jurisdiction_not_open` for a draft, retired or not yet open pack. Closed packs are still served: existing cases of a
 * closed year are recomputed and reprinted (only new cases are refused, by filing-service with the registry). The
 * deadline calendar (`.../deadlines` and the event terms under it) is calendar data for firms and is not gated. The VAT
 * and payroll of a month (`.../vat/...`, `.../payroll/...`) are also served by a draft that has only the rules of a month
 * (TX26): January is worked on long before the annual return of its year exists. An unknown country stays 404
 * `jurisdiction_not_supported` and a year without a pack keeps the endpoint's own 404.
 */
class PackServingGate(
    private val packs: RulePacks,
    private val jurisdictions: JurisdictionService,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        @Suppress("UNCHECKED_CAST")
        val variables = request.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE) as? Map<String, String>
        val year = variables?.get("year")?.toIntOrNull() ?: return true
        if (request.requestURI.endsWith(DEADLINES) || request.requestURI.contains("$DEADLINES/")) return true
        val key = packs.key(variables["country"] ?: PackPaths.DEFAULT_COUNTRY, year)
        if (packs.has(key)) {
            if (MONTHLY.any { request.requestURI.contains(it) }) jurisdictions.requireMonthServed(key) else jurisdictions.requireServed(key)
        }
        return true
    }

    private companion object {
        const val DEADLINES = "/deadlines"
        val MONTHLY = listOf("/vat/", "/payroll/")
    }
}
