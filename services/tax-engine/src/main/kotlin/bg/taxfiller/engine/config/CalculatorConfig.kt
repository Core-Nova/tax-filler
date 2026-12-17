package bg.taxfiller.engine.config

import bg.taxfiller.engine.PackKey
import bg.taxfiller.engine.RulePacks
import bg.taxfiller.engine.rules.CalculatorRegistry
import bg.taxfiller.engine.rules.ParameterSet
import bg.taxfiller.engine.rules.TaxYearCalculator
import bg.taxfiller.engine.rules.y2026.Calculator2026
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** Wires one calculator per tax year. A new year adds a bean here and a package under `rules`. */
@Configuration
class CalculatorConfig {
    @Bean
    fun calculator2026(packs: RulePacks): TaxYearCalculator =
        Calculator2026(ParameterSet.load(PackKey.of(YEAR_2026)), packs.pack(YEAR_2026), form = packs.form(YEAR_2026))

    @Bean
    fun calculatorRegistry(calculators: List<TaxYearCalculator>): CalculatorRegistry = CalculatorRegistry(calculators)

    companion object {
        private const val YEAR_2026 = 2026
    }
}
