import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Wrench, KeyRound, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { fetchAvailableTools, type ToolInfo } from '../lib/api';

const CATEGORY_LABELS: Record<string, string> = {
  mcp: 'MCP tools',
  channel: 'Messaging channels',
};

function categoryLabel(category: string): string {
  if (CATEGORY_LABELS[category]) return CATEGORY_LABELS[category];
  const text = category.replace(/[_-]/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Every tool the agents can use, grouped by category. */
export function ToolsPage() {
  const navigate = useNavigate();
  const [tools, setTools] = useState<ToolInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAvailableTools()
      .then(setTools)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load tools'));
  }, []);

  const groups = useMemo(() => {
    const byCategory = new Map<string, ToolInfo[]>();
    for (const tool of tools ?? []) {
      const key = tool.category || 'other';
      byCategory.set(key, [...(byCategory.get(key) ?? []), tool]);
    }
    return [...byCategory.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [tools]);

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-5xl mx-auto px-8 py-8">
        <header className="flex items-center gap-3 mb-6">
          <Wrench size={26} style={{ color: 'var(--color-accent)' }} />
          <div>
            <h1 className="text-2xl font-semibold" style={{ color: 'var(--color-text)' }}>Tools</h1>
            <p className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
              What Jarvis can do beyond talking: {tools ? `${tools.length} tools available` : 'loading…'}
            </p>
          </div>
        </header>

        {error && (
          <div className="jarvis-card flex items-center gap-2 text-sm" style={{ color: 'var(--color-error)' }}>
            <AlertCircle size={16} /> {error}
          </div>
        )}
        {!tools && !error && (
          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--color-text-tertiary)' }}>
            <Loader2 size={16} className="animate-spin" /> Loading tools…
          </div>
        )}

        {groups.map(([category, items]) => (
          <section key={category} className="mb-8">
            <h2 className="text-[11px] font-medium uppercase tracking-wider mb-3" style={{ color: 'var(--color-text-tertiary)' }}>
              {categoryLabel(category)} · {items.length}
            </h2>
            <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
              {items.map((tool) => (
                <article key={`${tool.source}-${tool.name}`} className="jarvis-card flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm truncate flex-1" style={{ color: 'var(--color-text)' }}>{tool.name}</span>
                    {tool.requires_credentials ? (
                      tool.configured ? (
                        <CheckCircle2 size={15} style={{ color: 'var(--color-success)' }} aria-label="Configured" />
                      ) : (
                        <button
                          onClick={() => navigate('/settings')}
                          className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full cursor-pointer"
                          style={{ background: 'var(--color-accent-subtle)', color: 'var(--color-accent)' }}
                          title={`Needs ${tool.credential_keys.join(', ')}`}
                        >
                          <KeyRound size={11} /> Needs key
                        </button>
                      )
                    ) : (
                      <CheckCircle2 size={15} style={{ color: 'var(--color-success)' }} aria-label="Ready" />
                    )}
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                    {tool.description || 'No description.'}
                  </p>
                </article>
              ))}
            </div>
          </section>
        ))}

        {tools && tools.length > 0 && (
          <p className="text-xs" style={{ color: 'var(--color-text-tertiary)' }}>
            Tools are used by agents that have them enabled. The simple chat agent uses none; pick a tool-using agent on the
            Agents page.
          </p>
        )}
      </div>
    </div>
  );
}
