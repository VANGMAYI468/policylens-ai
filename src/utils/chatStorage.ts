import type { LocalChatSession } from '../types/chat';

const LEGACY_STORAGE_KEY = 'policylens.stage3b.local_chat_history.v1';
const DEFAULT_WS_ID = 'ws-technova-default';
const MAX_SESSIONS = 25;

function storageKeyForWorkspace(workspaceId?: string): string {
  const ws = (workspaceId || DEFAULT_WS_ID).trim() || DEFAULT_WS_ID;
  return ws === DEFAULT_WS_ID ? LEGACY_STORAGE_KEY : `policylens.local_chat_history.${ws}.v1`;
}

export function generateLocalId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createEmptySession(): LocalChatSession {
  const now = new Date().toISOString();
  return {
    id: generateLocalId('chat'),
    title: 'New Policy Chat',
    createdAt: now,
    updatedAt: now,
    turns: [],
  };
}

export function deriveSessionTitle(question: string): string {
  const cleaned = question.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'New Policy Chat';
  return cleaned.length > 58 ? `${cleaned.slice(0, 55)}...` : cleaned;
}

export function loadLocalChatSessions(workspaceId?: string): LocalChatSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(storageKeyForWorkspace(workspaceId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter(
        (item): item is LocalChatSession =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.title === 'string' &&
          Array.isArray(item.turns),
      )
      .slice(0, MAX_SESSIONS)
      .map((session) => ({
        ...session,
        turns: session.turns.map((turn) =>
          turn.status === 'loading'
            ? {
                ...turn,
                status: 'error' as const,
                error: {
                  status: 0,
                  isNetworkError: false,
                  isTimeout: false,
                  title: 'Request interrupted',
                  message: 'This request was interrupted before completion. Click Retry to run it again.',
                },
              }
            : turn,
        ),
      }));
  } catch {
    return [];
  }
}

export function saveLocalChatSessions(
  sessions: LocalChatSession[],
  workspaceId?: string,
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      storageKeyForWorkspace(workspaceId),
      JSON.stringify(sessions.slice(0, MAX_SESSIONS)),
    );
  } catch {
    // Ignore storage quota errors silently so active chat stays usable
  }
}

export function clearLocalChatSessions(workspaceId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(storageKeyForWorkspace(workspaceId));
  } catch {
    // Ignore storage errors silently
  }
}
