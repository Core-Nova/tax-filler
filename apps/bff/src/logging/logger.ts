/** One structured log record: technical facts only, never personal or tax data. */
export type LogEntry = object;

/** Where the process-level (outside a request) warnings go; wired once in `server.ts`. */
export interface Logger {
  warn(entry: LogEntry): void;
}

/** Writes each entry as one JSON line to a stream (standard error by default, as `console.warn` did). */
export class JsonLineLogger implements Logger {
  constructor(private readonly stream: Pick<NodeJS.WritableStream, 'write'> = process.stderr) {}

  warn(entry: LogEntry): void {
    this.stream.write(`${JSON.stringify(entry)}\n`);
  }
}
