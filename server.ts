import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Works both when run from source (`tsx server.ts`) and bundled (`node dist/server.mjs`)
const ROOT_DIR = fs.existsSync(path.join(__dirname, 'backend'))
  ? __dirname
  : path.resolve(__dirname, '..');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const PORT = Number(process.env.PORT) || 3000;
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const CONTAINER_VENV = '/opt/policylens-venv';

function isAiStudioHosted(): boolean {
  return Boolean(
    process.env.CONTROL_PLANE_PORT ||
      process.env.CONTROL_PLANE_API_DIR ||
      process.env.APPLET_ID ||
      fs.existsSync('/app/control-plane-api'),
  );
}

let managedTargetProtocol: 'http:' | 'https:' = 'http:';
let managedTargetHost = '127.0.0.1';
let managedTargetPort = 8001;
let managedTargetHostHeader = '127.0.0.1:8001';
let managedTargetBasePath = '';
let backendChild: ChildProcess | null = null;
let backendState: 'starting' | 'bootstrapping' | 'ready' | 'error' = 'starting';
let backendStatusMessage = 'Starting PolicyLens FastAPI backend...';

export function buildUpstreamPath(originalUrl: string, basePath: string): string {
  if (!basePath) return originalUrl;
  const normalizedBase = basePath.endsWith('/') ? basePath.slice(0, -1) : basePath;
  const normalizedReq = originalUrl.startsWith('/') ? originalUrl : `/${originalUrl}`;
  return `${normalizedBase}${normalizedReq}`;
}

function isPortAvailable(port: number, host = '127.0.0.1'): Promise<boolean> {
  // Port 8000 is permanently reserved for AI Studio's internal control-plane-api service.
  if (isAiStudioHosted() && port === 8000) {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, host);
  });
}

async function probePolicyLensHealth(
  host: string,
  port: number,
  protocol: 'http:' | 'https:' = 'http:',
  basePath = '',
): Promise<boolean> {
  // Never probe port 8000 in AI Studio because control-plane-api owns :8000.
  if (isAiStudioHosted() && protocol === 'http:' && (host === '127.0.0.1' || host === 'localhost') && port === 8000) {
    return false;
  }
  const transport = protocol === 'https:' ? https : http;
  return new Promise((resolve) => {
    const req = transport.request(
      {
        hostname: host,
        port,
        path: buildUpstreamPath('/api/health', basePath),
        method: 'GET',
        timeout: 1500,
        ...(protocol === 'https:' && net.isIP(host) === 0 ? { servername: host } : {}),
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          resolve(false);
          return;
        }
        let body = '';
        res.on('data', (chunk) => {
          body += String(chunk);
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(body) as { app_name?: string; status?: string };
            resolve(
              parsed.status === 'ok' &&
                typeof parsed.app_name === 'string' &&
                parsed.app_name.includes('PolicyLens'),
            );
          } catch {
            resolve(false);
          }
        });
      },
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.end();
  });
}

async function findFreeBackendPort(startPort = 8001): Promise<number> {
  const safeStart = isAiStudioHosted() && startPort === 8000 ? 8001 : startPort;
  for (let p = safeStart; p <= 8025; p += 1) {
    if (isAiStudioHosted() && p === 8000) {
      continue;
    }
    if (await isPortAvailable(p, '127.0.0.1')) {
      return p;
    }
  }
  throw new Error('No free local port available in range 8001–8025 for FastAPI.');
}

function pythonHasBackendDependencies(pythonBin: string): boolean {
  const check = spawnSync(
    pythonBin,
    [
      '-c',
      "import importlib.util, sys; mods=['fastapi','uvicorn','chromadb','sentence_transformers','google.genai','pypdf']; sys.exit(0 if all(importlib.util.find_spec(m) is not None for m in mods) else 1)",
    ],
    {
      stdio: 'ignore',
      timeout: 15_000,
    },
  );
  return check.status === 0;
}

function findPythonBinary(): string | null {
  const candidates = [
    process.env.PYTHON_BIN,
    path.join(BACKEND_DIR, '.venv', 'Scripts', 'python.exe'),
    path.join(BACKEND_DIR, '.venv', 'bin', 'python'),
    path.join(CONTAINER_VENV, 'bin', 'python'),
    'python3',
    'python',
  ].filter((c): c is string => Boolean(c));

  for (const candidate of candidates) {
    const isFilePath = candidate.includes(path.sep) || candidate.includes('/');
    if (isFilePath && !fs.existsSync(candidate)) {
      continue;
    }
    if (pythonHasBackendDependencies(candidate)) {
      return candidate;
    }
  }
  return null;
}

function runCommandAsync(cmd: string, args: string[], cwd = BACKEND_DIR): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const proc = spawn(cmd, args, {
      cwd,
      env: { ...process.env, DEBIAN_FRONTEND: 'noninteractive' },
      stdio: 'inherit',
    });
    proc.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited with code ${code}`));
    });
    proc.on('error', reject);
  });
}

async function bootstrapContainerVenv(): Promise<string> {
  backendState = 'bootstrapping';
  backendStatusMessage =
    'Restoring Python backend environment (FastAPI, ChromaDB, Sentence Transformers)...';
  console.log(`[server.ts] ${backendStatusMessage}`);

  const venvPython = path.join(CONTAINER_VENV, 'bin', 'python');
  const venvPip = path.join(CONTAINER_VENV, 'bin', 'pip');

  // Remove partial venv left by any failed creation attempt (missing pip/ensurepip)
  if (fs.existsSync(CONTAINER_VENV) && !fs.existsSync(venvPip)) {
    fs.rmSync(CONTAINER_VENV, { recursive: true, force: true });
  }

  if (!fs.existsSync(venvPip)) {
    try {
      await runCommandAsync('python3', ['-m', 'venv', CONTAINER_VENV]);
    } catch {
      console.log('[server.ts] Installing python3-venv and python3-pip for clean container bootstrap...');
      await runCommandAsync('apt-get', ['update', '-qq'], ROOT_DIR);
      await runCommandAsync(
        'apt-get',
        ['install', '-y', '--no-install-recommends', 'python3-venv', 'python3-pip'],
        ROOT_DIR,
      );
      if (fs.existsSync(CONTAINER_VENV)) {
        fs.rmSync(CONTAINER_VENV, { recursive: true, force: true });
      }
      await runCommandAsync('python3', ['-m', 'venv', CONTAINER_VENV]);
    }
  }

  // Install CPU-only PyTorch (pinned) first to avoid ~1.5 GB CUDA wheels inside container workspaces
  await runCommandAsync(venvPip, [
    'install',
    '--no-cache-dir',
    '-q',
    '--index-url',
    'https://download.pytorch.org/whl/cpu',
    '--extra-index-url',
    'https://pypi.org/simple',
    'torch==2.16.0',
  ]);
  await runCommandAsync(venvPip, ['install', '--no-cache-dir', '-q', '-r', 'requirements.txt']);

  if (!pythonHasBackendDependencies(venvPython)) {
    throw new Error('Python virtual environment verification failed after dependency installation.');
  }

  return venvPython;
}

async function startFastApiBackend(): Promise<void> {
  if (process.env.VITE_BACKEND_URL) {
    const parsed = new URL(process.env.VITE_BACKEND_URL);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Unsupported VITE_BACKEND_URL protocol: ${parsed.protocol} (expected http: or https:).`);
    }
    managedTargetProtocol = parsed.protocol;
    managedTargetHost = parsed.hostname;
    managedTargetPort = Number(parsed.port) || (parsed.protocol === 'https:' ? 443 : 80);
    managedTargetHostHeader = parsed.host;
    managedTargetBasePath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    backendState = 'ready';
    backendStatusMessage = `Proxying to external backend ${process.env.VITE_BACKEND_URL}`;
    console.log(`[server.ts] ${backendStatusMessage}`);
    return;
  }

  const hosted = isAiStudioHosted();
  let preferredPort = Number(process.env.BACKEND_PORT) || (hosted ? 8001 : 8000);
  if (hosted && preferredPort === 8000) {
    console.warn(
      '[server.ts] Port 8000 is reserved for AI Studio control-plane-api; overriding FastAPI port to 8001.',
    );
    preferredPort = 8001;
  }

  managedTargetProtocol = 'http:';
  managedTargetHost = '127.0.0.1';
  managedTargetBasePath = '';

  // Reuse an already-running PolicyLens backend on the safe preferred port (never 8000 in AI Studio)
  if (await probePolicyLensHealth(managedTargetHost, preferredPort)) {
    managedTargetPort = preferredPort;
    managedTargetHostHeader = `${managedTargetHost}:${managedTargetPort}`;
    backendState = 'ready';
    backendStatusMessage = `Connected to existing FastAPI server on ${managedTargetHost}:${managedTargetPort}`;
    console.log(`[server.ts] ${backendStatusMessage}`);
    return;
  }

  managedTargetPort = await findFreeBackendPort(preferredPort);
  managedTargetHostHeader = `${managedTargetHost}:${managedTargetPort}`;

  let pythonBin = findPythonBinary();
  if (!pythonBin) {
    if (process.platform === 'linux') {
      pythonBin = await bootstrapContainerVenv();
    } else {
      backendState = 'error';
      backendStatusMessage =
        'Python virtual environment not found in backend/.venv. Create backend/.venv and install backend/requirements.txt.';
      console.error(`[server.ts] ${backendStatusMessage}`);
      return;
    }
  }

  backendState = 'starting';
  backendStatusMessage = `Starting FastAPI on ${managedTargetHost}:${managedTargetPort} (loading embeddings & ChromaDB)...`;
  console.log(`[server.ts] Spawning uvicorn via ${pythonBin} on port ${managedTargetPort}`);

  backendChild = spawn(
    pythonBin,
    ['-m', 'uvicorn', 'app.main:app', '--host', managedTargetHost, '--port', String(managedTargetPort)],
    {
      cwd: BACKEND_DIR,
      env: { ...process.env, BACKEND_PORT: String(managedTargetPort) },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );

  backendChild.stdout?.on('data', (chunk) => {
    process.stdout.write(`[fastapi] ${String(chunk)}`);
  });
  backendChild.stderr?.on('data', (chunk) => {
    process.stderr.write(`[fastapi] ${String(chunk)}`);
  });

  backendChild.on('exit', (code, signal) => {
    console.warn(`[server.ts] FastAPI exited (code=${code}, signal=${signal})`);
    backendChild = null;
    if (backendState !== 'error') {
      backendState = 'error';
      backendStatusMessage = `FastAPI backend exited unexpectedly (code=${code ?? 'null'}).`;
    }
  });

  // Poll health until FastAPI + SentenceTransformer + ChromaDB are ready (up to 120s for cold container start)
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (!backendChild) return;
    if (await probePolicyLensHealth(managedTargetHost, managedTargetPort)) {
      backendState = 'ready';
      backendStatusMessage = `FastAPI ready on http://${managedTargetHost}:${managedTargetPort}`;
      console.log(`[server.ts] ${backendStatusMessage}`);
      return;
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  backendState = 'error';
  backendStatusMessage = 'FastAPI backend timed out while starting.';
  console.error(`[server.ts] ${backendStatusMessage}`);
}

function cleanupChildren() {
  if (backendChild && !backendChild.killed) {
    backendChild.kill('SIGTERM');
    backendChild = null;
  }
}

process.on('SIGINT', () => {
  cleanupChildren();
  process.exit(0);
});
process.on('SIGTERM', () => {
  cleanupChildren();
  process.exit(0);
});
process.on('exit', cleanupChildren);

async function startServer() {
  const app = express();

  // Reverse proxy every /api/* request cleanly to FastAPI (never hitting port 8000 control-plane-api)
  app.use('/api', (req, res) => {
    if (backendState !== 'ready') {
      res.status(503).json({
        detail: backendStatusMessage,
      });
      return;
    }

    const clientProto =
      (typeof req.headers['x-forwarded-proto'] === 'string' && req.headers['x-forwarded-proto'].split(',')[0].trim()) ||
      req.protocol ||
      'http';
    const clientHost =
      (typeof req.headers['x-forwarded-host'] === 'string' && req.headers['x-forwarded-host'].split(',')[0].trim()) ||
      req.headers.host ||
      '';
    const existingFor =
      typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].trim() : '';
    const clientIp = req.socket.remoteAddress || '';
    const forwardedFor = existingFor ? `${existingFor}, ${clientIp}` : clientIp;

    const headers: http.OutgoingHttpHeaders = {
      ...req.headers,
      host: managedTargetHostHeader,
      'x-forwarded-proto': clientProto,
      ...(clientHost ? { 'x-forwarded-host': clientHost } : {}),
      ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}),
    };

    const transport = managedTargetProtocol === 'https:' ? https : http;
    const proxyReq = transport.request(
      {
        hostname: managedTargetHost,
        port: managedTargetPort,
        path: buildUpstreamPath(req.originalUrl, managedTargetBasePath),
        method: req.method,
        headers,
        timeout: 300_000,
        ...(managedTargetProtocol === 'https:' && net.isIP(managedTargetHost) === 0
          ? { servername: managedTargetHost }
          : {}),
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
        proxyRes.pipe(res, { end: true });
      },
    );

    proxyReq.on('timeout', () => {
      proxyReq.destroy();
      if (!res.headersSent) {
        res.status(504).json({ detail: 'FastAPI backend request timed out.' });
      }
    });

    proxyReq.on('error', (err) => {
      if (!res.headersSent) {
        res.status(503).json({
          detail:
            backendState === 'error'
              ? backendStatusMessage
              : `Unable to reach PolicyLens FastAPI backend at ${managedTargetProtocol}//${managedTargetHostHeader} (${err.message}).`,
        });
      }
    });

    req.pipe(proxyReq, { end: true });
  });

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(DIST_DIR);
  if (isProd) {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[server.ts] PolicyLens AI server listening on http://0.0.0.0:${PORT}`);
  });

  // Start or restore FastAPI in background so port 3000 is immediately live
  void startFastApiBackend().catch((err) => {
    backendState = 'error';
    backendStatusMessage = err instanceof Error ? err.message : String(err);
    console.error('[server.ts] Failed to start FastAPI:', err);
  });
}

void startServer();
