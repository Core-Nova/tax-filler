package bg.taxfiller.testing.archsample.bad.repository

import bg.taxfiller.testing.archsample.bad.service.LoopService

/** Breaks CE03: a repository that calls back into a service (and so makes a cycle). */
class LoopRepository {
    fun touch(service: LoopService): Int = service.size()
}
