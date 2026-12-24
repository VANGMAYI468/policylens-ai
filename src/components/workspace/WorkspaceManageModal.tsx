import { useEffect, useState, type FormEvent } from 'react';
import { Building2, Globe, Lock, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  ApiClientError,
  createWorkspace,
  deleteWorkspace,
  updateWorkspace,
} from '../../services/api';
import type { WorkspaceSummary, WorkspaceVisibility } from '../../types/api';
import { AlertBanner } from '../ui/AlertBanner';
import { Button } from '../ui/Button';

export function WorkspaceManageModal() {
  const {
    workspaces,
    activeWorkspaceId,
    manageModalOpen,
    closeManageModal,
    refreshWorkspaces,
    setActiveWorkspaceId,
  } = useWorkspace();
  const { handleUnauthorizedError } = useAuth();

  const [editing, setEditing] = useState<WorkspaceSummary | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<WorkspaceVisibility>('private');
  const [submitting, setSubmitting] = useState(false);

  const [pendingDelete, setPendingDelete] = useState<WorkspaceSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!manageModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeManageModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [manageModalOpen, closeManageModal]);

  useEffect(() => {
    if (!manageModalOpen) {
      setEditing(null);
      setPendingDelete(null);
      setError(null);
      setNotice(null);
      setName('');
      setDescription('');
      setVisibility('private');
    }
  }, [manageModalOpen]);

  if (!manageModalOpen) return null;

  const startEdit = (ws: WorkspaceSummary) => {
    setEditing(ws);
    setName(ws.name);
    setDescription(ws.description);
    setVisibility(ws.visibility);
    setError(null);
    setNotice(null);
    setPendingDelete(null);
  };

  const resetForm = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setVisibility('private');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError('Company name must be at least 2 characters.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      if (editing) {
        const updated = await updateWorkspace(editing.workspace_id, {
          name: trimmed,
          description: description.trim(),
          visibility,
        });
        await refreshWorkspaces(activeWorkspaceId);
        setNotice(`Updated "${updated.name}".`);
        resetForm();
      } else {
        const created = await createWorkspace({
          name: trimmed,
          description: description.trim(),
          visibility,
        });
        await refreshWorkspaces(created.workspace_id);
        setActiveWorkspaceId(created.workspace_id);
        setNotice(`Created workspace "${created.name}" and switched to it.`);
        resetForm();
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        closeManageModal();
        handleUnauthorizedError('Manage company workspaces');
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to save workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setError(null);
    setNotice(null);

    const target = pendingDelete;
    try {
      const res = await deleteWorkspace(target.workspace_id);
      setPendingDelete(null);
      if (editing?.workspace_id === target.workspace_id) resetForm();
      await refreshWorkspaces();
      setNotice(
        `Deleted "${res.name}" (${res.deleted_documents} docs, ${res.deleted_vectors} vectors removed).`,
      );
    } catch (err) {
      setPendingDelete(null);
      if (err instanceof ApiClientError && err.status === 401) {
        closeManageModal();
        handleUnauthorizedError('Delete company workspace');
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to delete workspace.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-manage-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px] dark:bg-slate-950/75"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Building2 className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="workspace-manage-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Manage Company Workspaces
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Each workspace strictly isolates documents, vectors, chat queries, and citations.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeManageModal}
            aria-label="Close workspace manager"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {error ? (
            <AlertBanner
              tone="error"
              title="Workspace action failed"
              message={error}
              onDismiss={() => setError(null)}
            />
          ) : null}

          {notice ? (
            <AlertBanner
              tone="success"
              title="Workspaces updated"
              message={notice}
              onDismiss={() => setNotice(null)}
            />
          ) : null}

          {/* Create / Edit form */}
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5 dark:border-slate-800 dark:bg-slate-950/50"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                {editing ? `Edit Workspace: ${editing.name}` : 'Create New Workspace'}
              </h3>
              {editing ? (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
                >
                  Cancel edit
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="ws-name-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Company Name
                </label>
                <input
                  id="ws-name-input"
                  type="text"
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Acme Corp"
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Visibility
                </span>
                <div className="mt-1 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setVisibility('private')}
                    className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      visibility === 'private'
                        ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Private
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility('public_demo')}
                    className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      visibility === 'public_demo'
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-900 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-200'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    Public Demo
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="ws-desc-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Description (optional)
              </label>
              <input
                id="ws-desc-input"
                type="text"
                maxLength={240}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief note about this company's policy library..."
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={submitting}
                icon={editing ? <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> : <Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {editing ? 'Save Changes' : 'Create Workspace'}
              </Button>
            </div>
          </form>

          {/* Inline delete confirmation */}
          {pendingDelete ? (
            <div className="rounded-xl border border-red-200 bg-red-50/80 p-4 dark:border-red-900/70 dark:bg-red-950/30">
              <p className="text-sm font-semibold text-red-900 dark:text-red-200">
                Delete workspace &ldquo;{pendingDelete.name}&rdquo;?
              </p>
              <p className="mt-1 text-xs text-red-800/90 dark:text-red-300">
                This permanently removes {pendingDelete.document_count} PDF(s) and{' '}
                {pendingDelete.vector_count} vector(s) inside this workspace. Other workspaces are
                unaffected.
              </p>
              <div className="mt-3 flex justify-end gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={deleting}
                  onClick={() => setPendingDelete(null)}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  loading={deleting}
                  onClick={() => void handleConfirmDelete()}
                >
                  Confirm Delete
                </Button>
              </div>
            </div>
          ) : null}

          {/* Existing workspaces list */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Existing Workspaces ({workspaces.length})
            </h3>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {workspaces.map((ws) => (
                <div
                  key={ws.workspace_id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {ws.name}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          ws.visibility === 'private'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {ws.visibility === 'private' ? (
                          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                        ) : (
                          <Globe className="h-2.5 w-2.5" aria-hidden="true" />
                        )}
                        {ws.visibility === 'private' ? 'Private' : 'Public'}
                      </span>
                      {ws.is_default ? (
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                          Default
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span className="font-mono">{ws.workspace_id}</span> · {ws.document_count} docs
                      · {ws.vector_count} vectors
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => startEdit(ws)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={ws.is_default}
                      aria-label={`Delete ${ws.name}`}
                      title={
                        ws.is_default
                          ? 'Default demo workspace cannot be deleted'
                          : 'Delete workspace and its documents'
                      }
                      icon={
                        <Trash2
                          className={`h-3.5 w-3.5 ${
                            ws.is_default
                              ? 'text-slate-300 dark:text-slate-600'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                          aria-hidden="true"
                        />
                      }
                      onClick={() => setPendingDelete(ws)}
                    >
                      <span
                        className={
                          ws.is_default
                            ? 'text-slate-400 dark:text-slate-600'
                            : 'text-red-600 dark:text-red-400'
                        }
                      >
                        Delete
                      </span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
