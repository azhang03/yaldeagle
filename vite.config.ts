import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { LEETIFY_ROUTE } from './src/stats/leetify.ts';
import { leetifyResponse } from './src/stats/leetify-server.ts';
import { STEAM_ROUTE, steamResponse } from './src/stats/steam.ts';
import { NOTE_ROUTE, noteResponse, type NoteSend } from './src/yaldidi/note.ts';
import { DEV_FEED_URL } from './src/lib/store-url.ts';
import type { CheckResult } from './src/lib/upload-check.ts';
import { checkUpload } from './src/yaldaq/data/check.ts';
import { FEED_PATH } from './src/yaldaq/data/feed-paths.ts';
import { checkYaldawnUpload } from './src/yaldawn/data/check.ts';
import { YALDAWN_PATH, YALDAWN_PREFIX } from './src/yaldawn/data/feed-paths.ts';
import { checkYaldairUpload } from './src/yaldair/data/check.ts';
import { YALDAIR_PATH, YALDAIR_PREFIX } from './src/yaldair/data/feed-paths.ts';
import { checkYaldidiUpload } from './src/yaldidi/data/check.ts';
import { YALDIDI_PATH, YALDIDI_PREFIX } from './src/yaldidi/data/feed-paths.ts';

/**
 * Serves a stats route on the dev server, as its function in api/ does on Vercel. The key comes
 * from `.env.local`.
 */
function statsDevRoute(route: string, answer: () => Promise<Response>): Plugin {
  return {
    name: `stats-dev-route${route.replaceAll('/', '-')}`,
    configureServer(server) {
      server.middlewares.use(route, (_req, res) => {
        void answer().then(async (r) => {
          res.statusCode = r.status;
          r.headers.forEach((value, name) => res.setHeader(name, value));
          res.end(await r.text());
        });
      });
    },
  };
}

/** The webhook address of the dev setting `YALDIDI_NOTES_DEV=log`. Nothing is sent to it. */
const DEV_LOG_HOOK = 'dev:log';

/**
 * Serves the note route on the dev server, as api/note.ts does on Vercel. It reads the request
 * body. With no webhook in `.env.local`, it answers "closed". The dev setting `YALDIDI_NOTES_DEV`
 * tries the form with no Discord: `log` accepts each good note and writes it to this console, and
 * `limit` answers 429, as the Firewall rule does after 3 notes.
 */
function noteDevRoute(env: Record<string, string>): Plugin {
  const dev = env.YALDIDI_NOTES_DEV;
  const hook = dev === 'log' ? DEV_LOG_HOOK : env.YALDIDI_NOTES_WEBHOOK_URL;
  const send: NoteSend = (url, init) => {
    if (url !== DEV_LOG_HOOK) return fetch(url, init);
    const { content } = JSON.parse(String(init.body)) as { content: string };
    console.info(`[note] ${content.replace(/\n/, ': ')}`);
    return Promise.resolve(new Response(null, { status: 204 }));
  };
  return {
    name: 'note-dev-route',
    configureServer(server) {
      server.middlewares.use(NOTE_ROUTE, (req, res) => {
        // Keep at most 64 kB. The route refuses a body above 2,000 bytes in any case.
        const chunks: Buffer[] = [];
        let size = 0;
        req.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size <= 65536) chunks.push(chunk);
        });
        req.on('end', () => {
          const headers = new Headers();
          for (const [name, value] of Object.entries(req.headers)) {
            if (typeof value === 'string') headers.set(name, value);
          }
          const method = req.method ?? 'GET';
          const request = new Request(`http://localhost${NOTE_ROUTE}`, {
            method,
            headers,
            body: method === 'GET' || method === 'HEAD' ? null : Buffer.concat(chunks),
          });
          const answer =
            dev === 'limit'
              ? Promise.resolve(new Response('Too Many Requests', { status: 429 }))
              : noteResponse(
                  request,
                  { YALDIDI_NOTES_WEBHOOK_URL: hook, YALDIDI_NOTES: env.YALDIDI_NOTES },
                  send,
                );
          void answer.then(async (r) => {
            res.statusCode = r.status;
            r.headers.forEach((value, name) => res.setHeader(name, value));
            res.end(await r.text());
          });
        });
      });
    },
  };
}

/**
 * Serves one track's feed files of a local folder at /feed/v1/<prefix>, as the store does. The
 * folder has the store's layout, so a file is at <dir>/<prefix><path>. A missing file gives 204.
 * A file that the store would refuse gives 422 and a warning, so the dev page never shows data
 * that could not go public.
 */
function feedDevRoute(
  track: string,
  prefix: string,
  pattern: RegExp,
  dir: string | undefined,
  check: (path: string, data: unknown, nowMs: number) => CheckResult,
): Plugin {
  return {
    name: `${track}-feed-dev-route`,
    configureServer(server) {
      server.middlewares.use(`${DEV_FEED_URL}${prefix}`, (req, res) => {
        const path = prefix + ((req.url ?? '').split('?')[0]?.replace(/^\//, '') ?? '');
        const send = (status: number, body?: string): void => {
          res.statusCode = status;
          res.setHeader('cache-control', 'no-store');
          if (body !== undefined) res.setHeader('content-type', 'application/json; charset=utf-8');
          res.end(body);
        };
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, '{"error":"method"}');
        if (!pattern.test(path)) return send(404, '{"error":"not-found"}');
        if (!dir) return send(204);
        void readFile(join(dir, path), 'utf8').then(
          (text) => {
            let data: unknown;
            try {
              data = JSON.parse(text);
            } catch {
              console.warn(`[${track} feed] ${path}: bad JSON`);
              return send(422, '{"error":"bad-json"}');
            }
            const result = check(path, data, Date.now());
            if (!result.ok) {
              console.warn(`[${track} feed] ${path}: refused by rule ${result.rule}`);
              return send(422, JSON.stringify({ error: result.rule }));
            }
            send(200, req.method === 'HEAD' ? undefined : text);
          },
          () => send(204),
        );
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // The values come from .env.local, which git ignores (*.local).
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [
      statsDevRoute(STEAM_ROUTE, () => steamResponse(env.STEAM_API_KEY)),
      statsDevRoute(LEETIFY_ROUTE, () => leetifyResponse(env.LEETIFY_API_KEY)),
      noteDevRoute(env),
      // The routes with a prefix come first. Each takes all paths under its prefix.
      feedDevRoute(
        'yaldidi',
        YALDIDI_PREFIX,
        YALDIDI_PATH,
        env.YALDIDI_FEED_DIR,
        checkYaldidiUpload,
      ),
      feedDevRoute(
        'yaldawn',
        YALDAWN_PREFIX,
        YALDAWN_PATH,
        env.YALDAWN_FEED_DIR,
        checkYaldawnUpload,
      ),
      feedDevRoute(
        'yaldair',
        YALDAIR_PREFIX,
        YALDAIR_PATH,
        env.YALDAIR_FEED_DIR,
        checkYaldairUpload,
      ),
      feedDevRoute('yaldaq', '', FEED_PATH, env.YALDAQ_FEED_DIR, checkUpload),
    ],
    build: {
      // Three.js with WebGLRenderer is about 530 kB (134 kB gzip). Warn only above that.
      chunkSizeWarningLimit: 700,
    },
    test: {
      include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
      environment: 'node',
    },
  };
});
