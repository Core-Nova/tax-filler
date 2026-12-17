package bg.taxfiller.jurisdictions.bg.y2025

import bg.taxfiller.jurisdiction.TaxCalculator
import bg.taxfiller.jurisdictions.bg.y2026.Bg2026Calculator

/**
 * The Bulgarian calculator of tax year 2025 (CY20). The steps of the law are those of 2026: what differs between the two
 * years is data of the pack `rulepacks/BG/2025` (currency BGN, the 2025 amounts, the self-insured thresholds by date,
 * `discount.closed`), which [Bg2026Calculator] reads by key. So 2025 runs the 2026 steps on its own pack rather than a
 * copy of them; a rule of 2025 that differs in kind gets its own step here.
 */
class Bg2025Calculator(
    private val steps: Bg2026Calculator = Bg2026Calculator(),
) : TaxCalculator by steps
