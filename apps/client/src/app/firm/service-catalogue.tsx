import { useLocalSearchParams } from 'expo-router';
import { ServiceCatalogueScreen } from '../../features/firm/components/ServiceCatalogueScreen';

/** `/firm/service-catalogue`, or `?service=<key>` with that service chosen (TX16). */
export default function FirmServiceCatalogue() {
  const { service } = useLocalSearchParams<{ service?: string }>();
  return <ServiceCatalogueScreen service={service ?? ''} />;
}
