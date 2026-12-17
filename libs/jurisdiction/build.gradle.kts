plugins {
    id("taxfiller.kotlin-library")
}

// The country-neutral interfaces of a jurisdiction adapter and the registry that discovers adapters with
// java.util.ServiceLoader (CY03). No framework and no other library: adapters (jurisdictions/<cc>) and every service
// can depend on it without pulling Spring in.
