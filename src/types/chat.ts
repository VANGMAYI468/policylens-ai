import type { ChatResponse } from './api';

export interface ChatErrorInfo {
  status: number;
  isNetworkError: boolean;
  isTimeout: boolean;
  title: string;
  message: string;
}

export interface ChatTurn {
  id: string;
  question: string;
  docId: string | null;
  docName: string | null;
  createdAt: string;
  status: 'loading' | 'success' | 'error';
  response?: ChatResponse;
  error?: ChatErrorInfo;
}

export interface LocalChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  turns: ChatTurn[];
}
