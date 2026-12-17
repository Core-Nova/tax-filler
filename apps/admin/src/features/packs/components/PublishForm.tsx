import { type FormEvent, useCallback, useState } from 'react';
import { type OpenDates, publishReleased, publishUpload } from '../api/packsApi';
import {
  MAX_BUNDLE_BYTES,
  type ReleasedVersion,
  base64Of,
  changeLabel,
  instantOf,
  packsProblemText,
} from '../model/packs';

type Source = 'released' | 'upload';

const keyOf = (v: ReleasedVersion) => `${v.country}/${v.taxYear}/${v.packVersion}`;

/** Problems found before anything is sent. */
const LOCAL_PROBLEMS: Record<string, string> = {
  pick: 'Pick a released version.',
  file: 'Choose a zip file.',
  size: 'The zip is larger than 768 KiB.',
};

class LocalProblem extends Error {}

interface Request {
  source: Source;
  version: ReleasedVersion | undefined;
  file: File | undefined;
  dates: OpenDates;
}

/** Sends the publication and returns its label ("Publish BG 2026 version 2026.0.16"). */
async function sendPublication(request: Request): Promise<string> {
  const { version, file, dates } = request;
  if (request.source === 'released') {
    if (!version) throw new LocalProblem('pick');
    const change = await publishReleased(
      version.country,
      version.taxYear,
      version.packVersion,
      dates,
    );
    return changeLabel(change);
  }
  if (!file) throw new LocalProblem('file');
  if (file.size > MAX_BUNDLE_BYTES) throw new LocalProblem('size');
  return changeLabel(await publishUpload(await base64Of(file), dates));
}

function problemOf(error: unknown): string {
  if (error instanceof LocalProblem) return LOCAL_PROBLEMS[error.message] ?? error.message;
  return packsProblemText(error);
}

function DateFields(props: {
  opensAt: string;
  closesAt: string;
  onOpens: (value: string) => void;
  onCloses: (value: string) => void;
}) {
  return (
    <div className="row">
      <label>
        Opens (UTC, empty: at once)
        <input
          type="datetime-local"
          value={props.opensAt}
          onChange={(e) => props.onOpens(e.target.value)}
        />
      </label>
      <label>
        Closes (UTC, empty: no end)
        <input
          type="datetime-local"
          value={props.closesAt}
          onChange={(e) => props.onCloses(e.target.value)}
        />
      </label>
    </div>
  );
}

function SourceFields(props: {
  released: ReleasedVersion[];
  source: Source;
  picked: string;
  onSource: (source: Source) => void;
  onPick: (key: string) => void;
  onFile: (file: File | undefined) => void;
}) {
  return (
    <>
      <fieldset>
        <legend>Source</legend>
        <label>
          <input
            type="radio"
            name="source"
            checked={props.source === 'released'}
            disabled={props.released.length === 0}
            onChange={() => props.onSource('released')}
          />
          A released snapshot
        </label>
        <label>
          <input
            type="radio"
            name="source"
            checked={props.source === 'upload'}
            onChange={() => props.onSource('upload')}
          />
          Upload a zip
        </label>
      </fieldset>
      {props.source === 'released' ? (
        <label>
          Released version
          <select value={props.picked} onChange={(e) => props.onPick(e.target.value)}>
            {props.released.map((v) => (
              <option key={keyOf(v)} value={keyOf(v)}>
                {v.country} {v.taxYear} version {v.packVersion}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label>
          Pack bundle (zip with pack.yaml and questions.yaml at its root, at most 768 KiB)
          <input
            type="file"
            accept=".zip,application/zip"
            onChange={(e) => props.onFile(e.target.files?.[0])}
          />
        </label>
      )}
    </>
  );
}

/**
 * Publish a version: a released snapshot of a built-in pack, or an uploaded zip. Either is registered as a draft and
 * waits for a second admin's approval to open.
 */
export function PublishForm(props: { released: ReleasedVersion[]; onChanged: () => void }) {
  const { released, onChanged } = props;
  const [source, setSource] = useState<Source>(released.length > 0 ? 'released' : 'upload');
  const [picked, setPicked] = useState(released[0] ? keyOf(released[0]) : '');
  const [file, setFile] = useState<File | undefined>();
  const [opensAt, setOpensAt] = useState('');
  const [closesAt, setClosesAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string }>();

  const submit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      setBusy(true);
      setMessage(undefined);
      const dates = { opensAt: instantOf(opensAt), closesAt: instantOf(closesAt) };
      const version = released.find((v) => keyOf(v) === picked);
      sendPublication({ source, version, file, dates }).then(
        (label) => {
          setMessage({ error: false, text: `${label}: waiting for another admin's approval.` });
          setBusy(false);
          onChanged();
        },
        (e: unknown) => {
          setMessage({ error: true, text: problemOf(e) });
          setBusy(false);
        },
      );
    },
    [source, picked, file, opensAt, closesAt, released, onChanged],
  );

  return (
    <section className="card" aria-label="Publish a version">
      <h2>Publish a version</h2>
      <form onSubmit={submit}>
        <SourceFields
          released={released}
          source={source}
          picked={picked}
          onSource={setSource}
          onPick={setPicked}
          onFile={setFile}
        />
        <DateFields
          opensAt={opensAt}
          closesAt={closesAt}
          onOpens={setOpensAt}
          onCloses={setClosesAt}
        />
        <button type="submit" className="btn primary" disabled={busy}>
          Ask to publish
        </button>
      </form>
      <div role="status" aria-live="polite">
        {message && !message.error ? message.text : ''}
      </div>
      {message?.error ? (
        <p className="error" role="alert">
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
