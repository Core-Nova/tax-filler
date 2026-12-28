// Checks that the tools for local development are installed, on macOS, Linux or Windows.
//   pnpm setup:check           tools for infra, services, apps and tests
//   pnpm setup:check -- --k8s  also the tools for the local k3s cluster
// On macOS all of them come from one file: brew bundle (Brewfile).
// Prints PASS / FAIL / WARN per tool with an install hint for this operating system. Exits 1 if a required
// tool is missing. Checks versions only; it installs nothing.
import { spawnSync } from 'node:child_process';
import { dockerArgv, linuxSync, target } from './lib/linux-host.mjs';
import { problems } from './ocr-data.mjs';

const OS = { darwin: 'mac', linux: 'linux', win32: 'win' }[process.platform] ?? 'linux';
const withK8s = process.argv.includes('--k8s');

const HINTS = {
  node: {
    mac: 'brew install node@22',
    linux: 'https://nodejs.org (or nvm install 22)',
    win: 'winget install OpenJS.NodeJS.LTS',
  },
  pnpm: { mac: 'corepack enable', linux: 'corepack enable', win: 'corepack enable' },
  java: {
    mac: 'brew install --cask temurin@21',
    linux: 'sudo apt install openjdk-21-jdk',
    win: 'winget install EclipseAdoptium.Temurin.21.JDK',
  },
  uv: {
    mac: 'brew install uv',
    linux: 'curl -LsSf https://astral.sh/uv/install.sh | sh',
    win: 'winget install astral-sh.uv',
  },
  docker: {
    mac: 'brew install lima, then pnpm vm:create (the engine runs in that VM)',
    linux: 'Docker Engine: https://docs.docker.com/engine/install/',
    win: 'Docker Engine inside WSL (Docker Desktop does not work on this machine; see CLAUDE.md)',
  },
  tesseract: {
    mac: 'brew install tesseract',
    linux: 'sudo apt install tesseract-ocr',
    win: 'winget install UB-Mannheim.TesseractOCR',
  },
  ocrData: { mac: 'pnpm ocr:data', linux: 'pnpm ocr:data', win: 'pnpm ocr:data' },
  git: {
    mac: 'xcode-select --install',
    linux: 'sudo apt install git',
    win: 'winget install Git.Git',
  },
  kubectl: {
    mac: 'brew install kubernetes-cli',
    linux: 'installed with k3s on the Linux host',
    win: 'winget install Kubernetes.kubectl',
  },
  linuxHost: {
    mac: 'brew install lima, then pnpm vm:create',
    linux: 'nothing to do: this machine is the Linux host',
    win: 'wsl --install -d Ubuntu-24.04',
  },
};

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', shell: process.platform === 'win32' });
  return { ok: !r.error && r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() };
}

function majorOf(text) {
  const m = /(\d+)\.(\d+)/.exec(text) ?? /(\d+)/.exec(text);
  return m ? Number(m[1]) : NaN;
}

/** Each check: name, required?, probe returning {ok, detail}. */
const checks = [
  [
    'node',
    true,
    () => ({
      ok: majorOf(process.versions.node) >= 22,
      detail: `v${process.versions.node} (need 22+)`,
    }),
  ],
  ['pnpm', true, () => version('pnpm', ['--version'], 10)],
  ['git', true, () => version('git', ['--version'], 2)],
  ['java', true, () => version('java', ['-version'], 21, (o) => /version "(\d+)/.exec(o)?.[1])],
  ['uv', true, () => version('uv', ['--version'], 0)],
  ['docker', true, dockerCheck],
  ['tesseract', false, tesseractCheck],
  ['ocrData', false, ocrDataCheck],
  ...(withK8s
    ? [
        ['linuxHost', true, linuxHostCheck],
        ['kubectl', false, () => version('kubectl', ['version', '--client'], 1)],
      ]
    : []),
];

function version(cmd, args, min, pick) {
  const r = run(cmd, args);
  if (!r.ok && !r.out) return { ok: false, detail: 'not found' };
  const raw = pick ? pick(r.out) : r.out;
  const major = majorOf(String(raw ?? ''));
  return {
    ok: r.ok || major >= min,
    detail: `${r.out.split('\n')[0]}${min ? ` (need ${min}+)` : ''}`,
  };
}

function dockerCheck() {
  const [cmd, args] = dockerArgv(['compose', 'version']);
  const r = run(cmd, args);
  if (!r.ok) return { ok: false, detail: 'docker compose not reachable' };
  const [icmd, iargs] = dockerArgv(['info', '--format', '{{.ServerVersion}}']);
  const info = run(icmd, iargs);
  return {
    ok: info.ok,
    detail: info.ok ? `engine ${info.out}, ${r.out}` : 'installed, but the engine is not running',
  };
}

function tesseractCheck() {
  const r = run(process.env.TESSERACT_CMD ?? 'tesseract', ['--version']);
  return {
    ok: r.ok,
    detail: r.ok ? r.out.split('\n')[0] : 'not found (only OCR tests and photo scans need it)',
  };
}

function ocrDataCheck() {
  const found = problems();
  const ok = found.length === 0;
  return {
    ok,
    detail: ok
      ? 'language data of the scanner in place'
      : found.map((p) => `${p.name} ${p.reason}`).join(', '),
  };
}

function linuxHostCheck() {
  const t = target();
  const r = linuxSync(['uname', '-sm'], { encoding: 'utf8' });
  const ok = !r.error && r.status === 0;
  return {
    ok,
    detail: `${t.kind}${t.name ? `:${t.name}` : ''}: ${ok ? String(r.stdout).trim() : 'not reachable'}`,
  };
}

let failed = 0;
for (const [name, required, probe] of checks) {
  const { ok, detail } = probe();
  const label = ok ? 'PASS' : required ? 'FAIL' : 'WARN';
  if (!ok && required) failed += 1;
  console.log(
    `${label}  ${name.padEnd(10)} ${detail}${ok ? '' : `\n      install: ${HINTS[name]?.[OS] ?? ''}`}`,
  );
}
console.log(failed ? `\n${failed} required tool(s) missing` : '\nall required tools found');
process.exit(failed ? 1 : 0);
