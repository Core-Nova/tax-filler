import { useCallback, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useAuth } from '../../../providers';
import { saveTextFile } from '../api/saveFile';
import type { SaveResult } from '../model/types';

export type ExportState =
  | { status: 'idle' }
  | { status: 'working' }
  | { status: 'done'; fileName: string; how: SaveResult; short: boolean }
  | { status: 'failed'; code: string; parts: string[] };

/** "Download my data": one call, then the file is saved. Nothing is shown or kept unless every part came. */
export function useDataExport() {
  const { api } = useAuth();
  const [state, setState] = useState<ExportState>({ status: 'idle' });

  const start = useCallback(async () => {
    setState({ status: 'working' });
    try {
      const { text, fileName, short } = await api.downloadMyData();
      const how = await saveTextFile(fileName, text);
      setState({ status: 'done', fileName, how, short: short === true });
    } catch (e) {
      const known = e instanceof ApiError;
      setState({ status: 'failed', code: known ? e.code : 'generic', parts: known ? e.parts : [] });
    }
  }, [api]);

  return { state, start };
}
