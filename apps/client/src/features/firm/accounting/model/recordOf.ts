import type { BffFirmApi } from '@taxfiller/api-types';

type Schemas = BffFirmApi.components['schemas'];

/** The contract writes a record as the envelope plus its data; on screen the data is always there and the state is known. */
export type RecordOf<Data, Key extends string> = Omit<
  Schemas['RecordEnvelope'],
  'data' | 'status'
> & {
  data: Data;
  status: Schemas['Status'] & { key: Key };
};
