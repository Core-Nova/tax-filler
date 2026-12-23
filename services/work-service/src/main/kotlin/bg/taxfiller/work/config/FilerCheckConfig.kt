package bg.taxfiller.work.config

import bg.taxfiller.contracts.practice.PracticeRestClient
import bg.taxfiller.security.Scopes
import bg.taxfiller.work.client.HttpFilerDirectory
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.FilerDirectory
import bg.taxfiller.work.service.FilerCheck
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.web.client.RestClient
import java.time.Clock
import java.time.Duration

/** Who may mark a job filed (AF33, flag `firm.filer_check`): practice-service's register, service call `work-practice-filers`. */
@Configuration
class FilerCheckConfig {
    /** practice-service's filers with work-service's own token (scope `filers:read`); tests replace it. */
    @Bean
    fun filerDirectory(
        props: WorkProperties,
        clock: Clock,
    ): FilerDirectory {
        val requests =
            SimpleClientHttpRequestFactory().apply {
                setConnectTimeout(TIMEOUT)
                setReadTimeout(TIMEOUT)
            }
        val http =
            RestClient
                .builder()
                .baseUrl(props.practiceUrl.trimEnd('/'))
                .requestFactory(requests)
                .build()
        return HttpFilerDirectory(PracticeRestClient(http), ServiceClients.tokens(props.serviceClient, Scopes.FILERS_READ, clock))
    }

    @Bean
    fun filerCheck(
        flags: FeatureFlags,
        directory: FilerDirectory,
    ): FilerCheck = FilerCheck(flags, directory)

    private companion object {
        val TIMEOUT: Duration = Duration.ofSeconds(5)
    }
}
