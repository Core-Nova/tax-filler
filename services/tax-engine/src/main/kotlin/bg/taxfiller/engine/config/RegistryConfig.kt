package bg.taxfiller.engine.config

import bg.taxfiller.engine.client.BundleStore
import bg.taxfiller.engine.client.S3BundleStore
import bg.taxfiller.engine.controller.PackServingGate
import bg.taxfiller.engine.event.RegisterImagePacks
import bg.taxfiller.engine.model.PackStatus
import bg.taxfiller.engine.model.RegistrySettings
import bg.taxfiller.engine.repository.JdbcPackRegistryRepository
import bg.taxfiller.engine.repository.PackRegistryRepository
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.JurisdictionService
import bg.taxfiller.jurisdiction.CountryCode
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient
import software.amazon.awssdk.regions.Region
import software.amazon.awssdk.services.s3.S3Client
import java.net.URI
import java.time.Clock
import java.time.Duration

/**
 * The pack registry (CY07): repository, bundle store, settings, the image packs registered at start and the serving
 * gate on every pack endpoint. The services (`JurisdictionService`, `PackPublishService`) get these interfaces injected.
 */
@Configuration
@EnableConfigurationProperties(RegistryProperties::class)
class RegistryConfig {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    @Bean
    fun registrySettings(props: RegistryProperties): RegistrySettings =
        RegistrySettings(
            seedStatus = PackStatus.of(props.seedStatus) ?: error("taxfiller.engine.registry.seed-status: unknown status"),
            defaultCountry = CountryCode.of(props.defaultCountry),
            cacheFor = Duration.ofSeconds(props.cacheSeconds),
        )

    @Bean
    fun packRegistryRepository(jdbc: JdbcClient): PackRegistryRepository = JdbcPackRegistryRepository(jdbc)

    @Bean(destroyMethod = "close")
    fun bundleS3Client(props: RegistryProperties): S3Client =
        S3Client
            .builder()
            .endpointOverride(URI.create(props.bundles.endpoint))
            .region(Region.of(props.bundles.region))
            .forcePathStyle(true)
            .credentialsProvider(
                StaticCredentialsProvider.create(AwsBasicCredentials.create(props.bundles.accessKey, props.bundles.secretKey)),
            ).httpClient(UrlConnectionHttpClient.builder().build())
            .build()

    @Bean
    fun bundleStore(
        s3: S3Client,
        props: RegistryProperties,
    ): BundleStore = S3BundleStore(s3, props.bundles.bucket)

    /** The registry's transactions (approve: lock, decide and apply in one). */
    @Bean
    fun registryTransactions(transactions: PlatformTransactionManager): TransactionTemplate = TransactionTemplate(transactions)

    @Bean
    fun registerImagePacks(jurisdictions: JurisdictionService): RegisterImagePacks = RegisterImagePacks(jurisdictions)

    @Bean
    fun packServingGate(
        packs: RulePacks,
        jurisdictions: JurisdictionService,
    ): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry.addInterceptor(PackServingGate(packs, jurisdictions))
            }
        }
}
