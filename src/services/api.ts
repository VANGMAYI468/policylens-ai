import type {
  AuthStatusResponse,
  AuthTokenResponse,
  ChatRequest,
  ChatResponse,
  DeleteDocumentResponse,
  DocumentChunksResponse,
  DocumentListResponse,
  DocumentUploadResponse,
  EvalDatasetResponse,
  EvalOverviewResponse,
  EvalRunReport,
  EvalRunRequest,
  GeneralizationOverviewResponse,
  HealthResponse,
  RetrievalAnalysisReport,
  RobustnessOverviewResponse,
  RobustnessRunReport,
  WorkspaceCreateRequest,
  WorkspaceDeleteResponse,
  WorkspaceListResponse,
  WorkspaceSummary,
  WorkspaceUpdateRequest,
} from '../types/api';
import type { ChatErrorInfo } from '../types/chat';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
const CHAT_TIMEOUT_MS = 28_000;
const EVAL_TIMEOUT_MS = 300_000;

// Strictly in-memory Bearer token for admin operations (never written to localStorage/sessionStorage)
let inMemoryAdminToken: string | null = null;

export function setApiAdminToken(token: string | null): void {
  inMemoryAdminToken = token;
}

export function getApiAdminToken(): string | null {
  return inMemoryAdminToken;
}

export class ApiClientError extends Error {
  status: number;
  isNetworkError: boolean;
  isTimeout: boolean;

  constructor(message: string, status = 0, isNetworkError = false, isTimeout = false) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.isNetworkError = isNetworkError;
    this.isTimeout = isTimeout;
  }
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  timeoutMs?: number,
): Promise<T> {
  const url = `${API_BASE}${path}`;
  let response: Response;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;

  if (timeoutMs && !init?.signal) {
    controller = new AbortController();
    timeoutId = setTimeout(() => controller?.abort(), timeoutMs);
  }

  const headers = new Headers(init?.headers);
  if (inMemoryAdminToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAdminToken}`);
  }

  try {
    response = await fetch(url, {
      ...init,
      headers,
      signal: init?.signal ?? controller?.signal,
    });
  } catch (err) {
    if (timeoutId) clearTimeout(timeoutId);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError(
        'The policy assistant request timed out while waiting for a response.',
        504,
        false,
        true,
      );
    }
    throw new ApiClientError(
      'Unable to reach the FastAPI backend. Ensure the FastAPI server is running cleanly.',
      0,
      true,
      false,
    );
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  let body: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      body = await response.json();
    } catch {
      body = null;
    }
  }

  if (!response.ok) {
    let detail = `Request failed with HTTP ${response.status}`;
    if (body && typeof body === 'object') {
      if ('detail' in body && typeof body.detail === 'string') {
        detail = body.detail;
      } else if ('error' in body && typeof body.error === 'string') {
        detail = body.error;
      }
    }
    throw new ApiClientError(detail, response.status, false, response.status === 504);
  }

  return body as T;
}

function withWorkspaceQuery(path: string, workspaceId?: string | null): string {
  if (!workspaceId) return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}workspace_id=${encodeURIComponent(workspaceId)}`;
}

export function fetchWorkspaces(): Promise<WorkspaceListResponse> {
  return requestJson<WorkspaceListResponse>('/api/workspaces');
}

export function createWorkspace(payload: WorkspaceCreateRequest): Promise<WorkspaceSummary> {
  return requestJson<WorkspaceSummary>('/api/workspaces', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function updateWorkspace(
  workspaceId: string,
  payload: WorkspaceUpdateRequest,
): Promise<WorkspaceSummary> {
  return requestJson<WorkspaceSummary>(`/api/workspaces/${encodeURIComponent(workspaceId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function deleteWorkspace(workspaceId: string): Promise<WorkspaceDeleteResponse> {
  return requestJson<WorkspaceDeleteResponse>(`/api/workspaces/${encodeURIComponent(workspaceId)}`, {
    method: 'DELETE',
  });
}

export function fetchHealth(workspaceId?: string | null): Promise<HealthResponse> {
  return requestJson<HealthResponse>(withWorkspaceQuery('/api/health', workspaceId));
}

export function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return requestJson<AuthStatusResponse>('/api/auth/status');
}

export function setupAdminPasscode(passcode: string): Promise<AuthTokenResponse> {
  return requestJson<AuthTokenResponse>('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
}

export function loginAdmin(passcode: string): Promise<AuthTokenResponse> {
  return requestJson<AuthTokenResponse>('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
}

export function fetchDocuments(workspaceId?: string | null): Promise<DocumentListResponse> {
  return requestJson<DocumentListResponse>(withWorkspaceQuery('/api/documents', workspaceId));
}

export function fetchDocumentChunks(
  docId: string,
  workspaceId?: string | null,
): Promise<DocumentChunksResponse> {
  return requestJson<DocumentChunksResponse>(
    withWorkspaceQuery(`/api/documents/${encodeURIComponent(docId)}/chunks`, workspaceId),
  );
}

export function uploadPolicyPdf(
  file: File,
  workspaceId?: string | null,
): Promise<DocumentUploadResponse> {
  const formData = new FormData();
  formData.append('file', file);
  if (workspaceId) {
    formData.append('workspace_id', workspaceId);
  }
  return requestJson<DocumentUploadResponse>(
    withWorkspaceQuery('/api/documents/upload', workspaceId),
    {
      method: 'POST',
      body: formData,
    },
  );
}

export function deletePolicyDocument(
  docId: string,
  workspaceId?: string | null,
): Promise<DeleteDocumentResponse> {
  return requestJson<DeleteDocumentResponse>(
    withWorkspaceQuery(`/api/documents/${encodeURIComponent(docId)}`, workspaceId),
    {
      method: 'DELETE',
    },
  );
}

export function sendChatQuestion(
  payload: ChatRequest,
  signal?: AbortSignal,
): Promise<ChatResponse> {
  return requestJson<ChatResponse>(
    '/api/chat',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal,
    },
    CHAT_TIMEOUT_MS,
  );
}

export function fetchEvalOverview(workspaceId?: string | null): Promise<EvalOverviewResponse> {
  return requestJson<EvalOverviewResponse>(
    withWorkspaceQuery('/api/evaluation/overview', workspaceId),
  );
}

export function fetchEvalDataset(workspaceId?: string | null): Promise<EvalDatasetResponse> {
  return requestJson<EvalDatasetResponse>(
    withWorkspaceQuery('/api/evaluation/dataset', workspaceId),
  );
}

export function fetchEvalRunById(
  runId: string,
  workspaceId?: string | null,
): Promise<EvalRunReport> {
  return requestJson<EvalRunReport>(
    withWorkspaceQuery(`/api/evaluation/runs/${encodeURIComponent(runId)}`, workspaceId),
  );
}

export function runRetrievalAnalysis(
  workspaceId?: string | null,
): Promise<RetrievalAnalysisReport> {
  return requestJson<RetrievalAnalysisReport>(
    withWorkspaceQuery('/api/evaluation/retrieval-analysis', workspaceId),
    { method: 'POST' },
    EVAL_TIMEOUT_MS,
  );
}

export function runEvaluationBenchmark(
  payload: EvalRunRequest,
  signal?: AbortSignal,
): Promise<EvalRunReport> {
  return requestJson<EvalRunReport>(
    '/api/evaluation/run',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal,
    },
    EVAL_TIMEOUT_MS,
  );
}

export function getEvalExportUrl(
  runId: string,
  format: 'csv' | 'json',
  workspaceId?: string | null,
): string {
  return `${API_BASE}${withWorkspaceQuery(
    `/api/evaluation/runs/${encodeURIComponent(runId)}/export?format=${format}`,
    workspaceId,
  )}`;
}

export function fetchRobustnessOverview(
  workspaceId?: string | null,
): Promise<RobustnessOverviewResponse> {
  return requestJson<RobustnessOverviewResponse>(
    withWorkspaceQuery('/api/evaluation/robustness', workspaceId),
  );
}

export function fetchGeneralizationOverview(
  workspaceId?: string | null,
): Promise<GeneralizationOverviewResponse> {
  return requestJson<GeneralizationOverviewResponse>(
    withWorkspaceQuery('/api/evaluation/generalization', workspaceId),
  );
}

export function runRobustnessRetrievalSweep(
  workspaceId?: string | null,
): Promise<RobustnessRunReport> {
  return requestJson<RobustnessRunReport>(
    withWorkspaceQuery('/api/evaluation/robustness/retrieval-sweep', workspaceId),
    { method: 'POST' },
    EVAL_TIMEOUT_MS,
  );
}

export function classifyChatError(err: unknown): ChatErrorInfo {
  if (err instanceof ApiClientError) {
    if (err.isNetworkError) {
      return {
        status: 0,
        isNetworkError: true,
        isTimeout: false,
        title: 'Backend server unreachable',
        message:
          'Could not connect to FastAPI. Start the backend server (`npm run dev` or `uvicorn app.main:app --port 8000` locally / `8001` in AI Studio) and retry.',
      };
    }

    if (err.status === 401) {
      const lower = err.message.toLowerCase();
      if (
        lower.includes('passcode') ||
        lower.includes('admin') ||
        lower.includes('bearer') ||
        lower.includes('token') ||
        lower.includes('unlock')
      ) {
        return {
          status: 401,
          isNetworkError: false,
          isTimeout: false,
          title: 'Admin authentication required',
          message: err.message,
        };
      }
      return {
        status: 401,
        isNetworkError: false,
        isTimeout: false,
        title: 'Backend authentication or routing error (HTTP 401)',
        message: `${err.message}. Unlock an admin session if performing protected actions, or ensure FastAPI uses port 8001 in AI Studio.`,
      };
    }

    if (err.status === 503) {
      const lower = err.message.toLowerCase();
      if (lower.includes('api key') || lower.includes('gemini_api_key')) {
        return {
          status: 503,
          isNetworkError: false,
          isTimeout: false,
          title: 'Gemini API key not configured',
          message: `${err.message} Add GEMINI_API_KEY to backend/.env (kept strictly server-side) and restart FastAPI.`,
        };
      }
      return {
        status: 503,
        isNetworkError: false,
        isTimeout: false,
        title: 'Backend service temporarily unavailable',
        message: err.message,
      };
    }

    if (err.status === 504 || err.isTimeout) {
      return {
        status: 504,
        isNetworkError: false,
        isTimeout: true,
        title: 'Assistant request timed out',
        message: err.message || 'Gemini took too long to respond. Please retry in a moment.',
      };
    }

    if (err.status === 429) {
      const lower = err.message.toLowerCase();
      return {
        status: 429,
        isNetworkError: false,
        isTimeout: false,
        title: lower.includes('rate limit')
          ? 'Request rate limit reached'
          : 'Gemini API quota or rate limit reached',
        message: err.message || 'Too many requests were sent in a short window. Wait briefly and retry.',
      };
    }

    if (err.status === 502) {
      return {
        status: 502,
        isNetworkError: false,
        isTimeout: false,
        title: 'Upstream Gemini API failure',
        message: err.message || 'Authentication or upstream error from Gemini. Check GEMINI_API_KEY and network access on the backend.',
      };
    }

    if (err.status === 400 || err.status === 422) {
      return {
        status: err.status,
        isNetworkError: false,
        isTimeout: false,
        title: 'Invalid request parameters',
        message: err.message,
      };
    }

    return {
      status: err.status,
      isNetworkError: false,
      isTimeout: false,
      title: `API request failed (HTTP ${err.status})`,
      message: err.message,
    };
  }

  return {
    status: 0,
    isNetworkError: false,
    isTimeout: false,
    title: 'Unexpected error',
    message: err instanceof Error ? err.message : 'An unknown error occurred while querying policies.',
  };
}
