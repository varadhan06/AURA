import { useCallback, useEffect, useState } from 'react';
import { Box, Check, Download, Loader2, Trash2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { fetchModels, pullModel, deleteModel } from '../lib/api';
import { useAppStore } from '../lib/store';
import type { ModelInfo } from '../types';

/** Installed models: pick one, pull a new one, or remove one. */
export function ModelsPage() {
  const selectedModel = useAppStore((s) => s.selectedModel);
  const setSelectedModel = useAppStore((s) => s.setSelectedModel);
  const serverInfo = useAppStore((s) => s.serverInfo);
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pullName, setPullName] = useState('');
  const [pulling, setPulling] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const load = useCallback(() => {
    fetchModels()
      .then(setModels)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load models'));
  }, []);
  useEffect(load, [load]);

  const handlePull = async () => {
    const name = pullName.trim();
    if (!name) return;
    setPulling(true);
    try {
      await pullModel(name);
      toast.success(`Pulled ${name}`);
      setPullName('');
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Could not pull ${name}`);
    } finally {
      setPulling(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeleting(id);
    setConfirmDelete(null);
    try {
      await deleteModel(id);
      toast.success(`Removed ${id}`);
      if (selectedModel === id) setSelectedModel('');
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Could not remove ${id}`);
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-4xl mx-auto px-8 py-8">
        <header className="flex items-center gap-3 mb-6">
          <Box size={26} style={{ color: 'var(--color-accent)' }} />
          <div>
            <h1 className="text-2xl font-semibold" style={{ color: 'var(--color-text)' }}>Models</h1>
            <p className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
              Local models served by {serverInfo?.engine || 'the engine'}. The selected one answers your chats.
            </p>
          </div>
        </header>

        <form
          className="jarvis-card flex items-center gap-2 mb-6"
          onSubmit={(e) => {
            e.preventDefault();
            void handlePull();
          }}
        >
          <Download size={18} style={{ color: 'var(--color-accent)' }} />
          <input
            value={pullName}
            onChange={(e) => setPullName(e.target.value)}
            placeholder="Pull a model, e.g. qwen3.5:9b or llama3.1:8b"
            className="flex-1 bg-transparent outline-none text-sm"
            style={{ color: 'var(--color-text)' }}
            disabled={pulling}
            aria-label="Model to pull"
          />
          <button
            type="submit"
            disabled={pulling || !pullName.trim()}
            className="px-3 py-1.5 rounded-lg text-sm font-medium cursor-pointer disabled:opacity-40 disabled:cursor-default flex items-center gap-1.5"
            style={{ background: 'var(--color-accent)', color: 'var(--color-on-accent)' }}
          >
            {pulling ? <Loader2 size={14} className="animate-spin" /> : null}
            {pulling ? 'Pulling…' : 'Pull'}
          </button>
        </form>

        {error && (
          <div className="jarvis-card flex items-center gap-2 text-sm mb-4" style={{ color: 'var(--color-error)' }}>
            <AlertCircle size={16} /> {error}
          </div>
        )}
        {!models && !error && (
          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--color-text-tertiary)' }}>
            <Loader2 size={16} className="animate-spin" /> Loading models…
          </div>
        )}

        <ul className="flex flex-col gap-2">
          {models?.map((model) => {
            const active = model.id === selectedModel;
            return (
              <li
                key={model.id}
                className="jarvis-card flex items-center gap-3"
                style={active ? { borderColor: 'color-mix(in srgb, var(--color-accent) 55%, transparent)' } : undefined}
              >
                <button
                  onClick={() => setSelectedModel(model.id)}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                  title={active ? 'Current model' : 'Use this model'}
                >
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                    style={{
                      background: active ? 'var(--color-accent)' : 'var(--color-bg-tertiary)',
                      color: 'var(--color-on-accent)',
                      border: active ? 'none' : '1px solid var(--color-border)',
                    }}
                  >
                    {active && <Check size={12} />}
                  </span>
                  <span className="font-mono text-sm truncate" style={{ color: 'var(--color-text)' }}>{model.id}</span>
                  {model.owned_by && (
                    <span className="text-[11px] shrink-0" style={{ color: 'var(--color-text-tertiary)' }}>{model.owned_by}</span>
                  )}
                </button>
                {confirmDelete === model.id ? (
                  <span className="flex items-center gap-2 text-xs">
                    <span style={{ color: 'var(--color-text-secondary)' }}>Remove from disk?</span>
                    <button
                      onClick={() => void handleDelete(model.id)}
                      className="px-2 py-1 rounded-md cursor-pointer"
                      style={{ background: 'var(--color-error)', color: 'white' }}
                    >
                      Remove
                    </button>
                    <button onClick={() => setConfirmDelete(null)} className="px-2 py-1 rounded-md cursor-pointer" style={{ color: 'var(--color-text-secondary)' }}>
                      Keep
                    </button>
                  </span>
                ) : (
                  <button
                    onClick={() => setConfirmDelete(model.id)}
                    disabled={deleting === model.id}
                    className="p-1.5 rounded-md cursor-pointer disabled:opacity-40"
                    style={{ color: 'var(--color-text-tertiary)' }}
                    title={`Remove ${model.id}`}
                    aria-label={`Remove ${model.id}`}
                  >
                    {deleting === model.id ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {models && models.length === 0 && (
          <p className="text-sm" style={{ color: 'var(--color-text-tertiary)' }}>
            No local models yet. Pull one above, for example <code>qwen3.5:4b</code>.
          </p>
        )}
      </div>
    </div>
  );
}
