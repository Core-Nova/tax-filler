package bg.taxfiller.testing.archsample.bad.rules

import bg.taxfiller.testing.archsample.bad.service.LoopService

/** Breaks the rules-engine type: the rules module reaches into a layer. */
class LeakyRule {
    fun apply(service: LoopService): Int = service.size()
}
