import { useCallback, useReducer, useRef } from 'react';
import type { Api } from '../../../api/client';
import { type PickedFile, uploadDocument } from '../../../documents/io';
import { type DropAction, type DropItem, dropReducer, itemsFor } from '../model/dropQueue';
import { codeOf } from '../model/uploadErrors';

/** How many files travel at the same time. */
const PARALLEL = 2;

interface Job {
  item: DropItem;
  file: PickedFile;
}

/** Uploads one file the way the file input does (no type chosen: the service reads it and sorts it). */
async function uploadOne(
  api: Api,
  caseId: string | undefined,
  job: Job,
  dispatch: (a: DropAction) => void,
): Promise<boolean> {
  const { id } = job.item;
  dispatch({ type: 'state', id, state: 'uploading' });
  try {
    if (!caseId) throw new Error('no case');
    await uploadDocument(api, caseId, job.file, undefined, (percent) =>
      dispatch({ type: 'progress', id, percent }),
    );
    dispatch({ type: 'state', id, state: 'done' });
    return true;
  } catch (e) {
    dispatch({ type: 'state', id, state: 'failed', code: codeOf(e) });
    return false;
  }
}

/** Takes jobs from a shared list until it is empty; true when at least one file went through. */
async function worker(jobs: Job[], run: (job: Job) => Promise<boolean>): Promise<boolean> {
  let any = false;
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    if (await run(job)) any = true;
  }
  return any;
}

/** Uploads the jobs, `PARALLEL` at a time; true when at least one file went through. */
async function uploadAll(
  api: Api,
  caseId: string | undefined,
  jobs: Job[],
  dispatch: (a: DropAction) => void,
): Promise<boolean> {
  const count = Math.min(PARALLEL, jobs.length);
  const results = await Promise.all(
    Array.from({ length: count }, () =>
      worker(jobs, (job) => uploadOne(api, caseId, job, dispatch)),
    ),
  );
  return results.some(Boolean);
}

/**
 * The drop area's uploads: every file is checked and uploaded on its own (two at a time), each
 * row shows its own result, and `onUploaded` runs once when a batch is over and at least one file
 * went through, so the documents list shows what the service now reads.
 */
export function useDropUpload(args: {
  api: Api;
  caseId: () => string | undefined;
  onUploaded: () => void;
}) {
  const { api, caseId, onUploaded } = args;
  const [items, dispatch] = useReducer(dropReducer, [] as DropItem[]);
  const nextId = useRef(1);

  const add = useCallback(
    async (files: PickedFile[]) => {
      if (files.length === 0) return;
      const rows = itemsFor(files, nextId.current);
      nextId.current += files.length;
      dispatch({ type: 'add', items: rows });
      const jobs = rows.flatMap((item, i) =>
        item.state === 'waiting' ? [{ item, file: files[i] as PickedFile }] : [],
      );
      if (await uploadAll(api, caseId(), jobs, dispatch)) onUploaded();
    },
    [api, caseId, onUploaded],
  );

  const clear = useCallback(() => dispatch({ type: 'clear' }), []);
  return { items, add, clear };
}
