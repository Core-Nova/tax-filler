package bg.taxfiller.testing.archsample.good.event

import bg.taxfiller.testing.archsample.good.service.CleanService

/** A consumer calling a service while the service publishes through this package: not a cycle (CE03). */
class CleanListener(
    private val service: CleanService,
) {
    fun onEvent(): Int = service.total()
}

class CleanPublisher {
    fun publish(total: Int): Int = total
}
