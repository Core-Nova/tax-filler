import type { BffFirmApi } from '@taxfiller/api-types';

type Schemas = BffFirmApi.components['schemas'];

export const LEGAL_FIELDS = ['name', 'seat', 'address', 'phone', 'email', 'registerEntry'] as const;

export type DetailsForm = Record<(typeof LEGAL_FIELDS)[number] | 'vatNumber', string> & {
  /** Null: not said yet. */
  vatRegistered: boolean | null;
};

export function detailsFormOf(details: Schemas['FirmLegalDetails']): DetailsForm {
  return {
    name: details.name ?? '',
    seat: details.seat ?? '',
    address: details.address ?? '',
    phone: details.phone ?? '',
    email: details.email ?? '',
    registerEntry: details.registerEntry ?? '',
    vatNumber: details.vatNumber ?? '',
    vatRegistered: details.vatRegistered ?? null,
  };
}

const orNull = (value: string) => (value.trim() === '' ? null : value.trim());

/** The whole record to send; a VAT number only with a registration (400 `not_allowed` otherwise). */
export function detailsUpdateOf(form: DetailsForm): Schemas['FirmLegalDetailsUpdate'] {
  return {
    name: orNull(form.name),
    seat: orNull(form.seat),
    address: orNull(form.address),
    phone: orNull(form.phone),
    email: orNull(form.email),
    registerEntry: orNull(form.registerEntry),
    vatRegistered: form.vatRegistered,
    vatNumber: form.vatRegistered === true ? orNull(form.vatNumber) : null,
  };
}
