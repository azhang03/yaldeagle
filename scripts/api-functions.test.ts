// Loads each Vercel function in api/ as Vercel does: each TypeScript file is transpiled alone, with
// no bundler and no change to its import paths, and plain Node loads the result as ES modules.
// Node needs the file extension in a relative import, so an import such as './data/check' passes
// in Vite and Vitest but stops the function on Vercel (500 FUNCTION_INVOCATION_FAILED). Vitest
// resolves imports itself, so the function runs in a child Node process. The child gets no env
// vars from this process and a fetch that sends nothing.

import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { transformWithOxc } from 'vite';
import { afterAll, expect, test } from 'vitest';

const ROOT = resolve(import.meta.dirname, '..');
const API = join(ROOT, 'api');

/** One harmless call to an exported handler, and the status it must give. */
interface Call {
  readonly handler: string;
  readonly method: string;
  readonly headers?: Record<string, string>;
  readonly env?: Record<string, string>;
  readonly status: number;
}

/** What each function must export and the calls to make. A function with no entry only loads. */
const SPECS: Record<string, { exports: string[]; calls: Call[] }> = {
  note: {
    exports: ['POST'],
    calls: [
      // No webhook env var: the function is closed.
      { handler: 'POST', method: 'POST', headers: { origin: 'https://www.yalda.si' }, status: 503 },
      // A made-up webhook, but no origin: the function refuses before it sends.
      {
        handler: 'POST',
        method: 'POST',
        env: { YALDIDI_NOTES_WEBHOOK_URL: 'https://example.invalid/webhook' },
        status: 403,
      },
      { handler: 'POST', method: 'GET', status: 405 },
    ],
  },
  // The Steam call goes to the network, so the check only loads the module.
  steam: { exports: ['GET'], calls: [] },
  // No key: the no-key answer, and no call to Leetify.
  leetify: { exports: ['GET'], calls: [{ handler: 'GET', method: 'GET', status: 502 }] },
};

/** The relative import paths of a module: static imports, re-exports, and dynamic imports. */
function relativeImports(code: string): string[] {
  const found = code.matchAll(
    /(?:\bimport\s*(?:[^'"]*?\bfrom\s*)?|\bexport\s+[^'"]*?\bfrom\s*|\bimport\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g,
  );
  return [...found].map((m) => m[1]!);
}

/**
 * The source file for an import path, as the TypeScript build maps it: `x.js` comes from `x.ts`.
 * An import with no extension or with `.ts` also finds its source, so the file is written and Node
 * gives its own error for the path.
 */
function sourceOf(fromDir: string, spec: string): string {
  const base = resolve(fromDir, spec);
  const tries = [base.replace(/\.js$/, '.ts'), base, `${base}.ts`];
  const found = tries.find((p) => p.endsWith('.ts') && existsSync(p));
  if (!found) throw new Error(`No source for '${spec}' in ${relative(ROOT, fromDir)}`);
  return found;
}

/** Transpiles the entry and each module it reaches, one file at a time, into `outDir`. */
async function transpileTree(entry: string, outDir: string): Promise<void> {
  const done = new Set<string>();
  const todo = [entry];
  for (let file = todo.pop(); file !== undefined; file = todo.pop()) {
    if (done.has(file)) continue;
    done.add(file);
    const { code } = await transformWithOxc(await readFile(file, 'utf8'), file);
    const out = join(outDir, relative(ROOT, file)).replace(/\.ts$/, '.js');
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, code);
    for (const spec of relativeImports(code)) todo.push(sourceOf(dirname(file), spec));
  }
}

/** The child: loads the function, lists its exports, and makes the calls. */
const CHILD = `
const [url, callsJson] = process.argv.slice(1);
let sent = 0;
globalThis.fetch = async () => { sent += 1; throw new Error('No network in this check.'); };
const mod = await import(url);
const statuses = [];
for (const c of JSON.parse(callsJson)) {
  for (const k of Object.keys(process.env)) if (k !== 'PATH') delete process.env[k];
  Object.assign(process.env, c.env ?? {});
  const request = new Request('https://www.yalda.si/api/x', {
    method: c.method,
    headers: c.headers ?? {},
    body: c.method === 'POST' ? '{}' : undefined,
  });
  statuses.push((await mod[c.handler](request)).status);
}
console.log(JSON.stringify({ exports: Object.keys(mod).sort(), statuses, sent }));
`;

const run = promisify(execFile);
const outRoot = await mkdtemp(join(tmpdir(), 'api-functions-'));
// The site's package.json makes .js files ES modules. Packages load from the site's node_modules.
await writeFile(join(outRoot, 'package.json'), '{"type":"module"}\n');
await symlink(join(ROOT, 'node_modules'), join(outRoot, 'node_modules'), 'dir');
afterAll(() => rm(outRoot, { recursive: true, force: true }));

const functions = (await readdir(API)).filter((f) => f.endsWith('.ts') && !f.includes('.test.'));

test('api/ has functions', () => {
  expect(functions.length).toBeGreaterThan(0);
});

test.each(functions)('api/%s loads in Node as on Vercel', async (fileName) => {
  const name = fileName.replace(/\.ts$/, '');
  const spec = SPECS[name] ?? { exports: [], calls: [] };
  await transpileTree(join(API, fileName), outRoot);
  const url = new URL(`file://${join(outRoot, 'api', `${name}.js`)}`).href;
  const { stdout } = await run(
    process.execPath,
    ['--input-type=module', '-e', CHILD, url, JSON.stringify(spec.calls)],
    { cwd: outRoot, env: { PATH: process.env.PATH ?? '' } },
  ).catch((e: { stderr?: string }) => {
    throw new Error(`api/${fileName} does not load in Node:\n${e.stderr ?? String(e)}`);
  });
  const result = JSON.parse(stdout) as { exports: string[]; statuses: number[]; sent: number };
  for (const e of spec.exports) expect(result.exports).toContain(e);
  expect(result.exports.length).toBeGreaterThan(0);
  expect(result.statuses).toEqual(spec.calls.map((c) => c.status));
  expect(result.sent).toBe(0);
});
