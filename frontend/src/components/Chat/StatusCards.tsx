import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Cpu, Layers, Server } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useAppStore } from '../../lib/store';
import { useTtsStore } from '../../lib/tts';
import { checkHealth, fetchSpeechHealth, fetchAvailableTools, getBase, authHeaders } from '../../lib/api';

interface SystemStats {
  cpu_percent: number | null;
  memory_percent: number | null;
  memory_total_bytes: number | null;
  memory_used_bytes: number | null;
  disk_free_bytes: number | null;
  disk_total_bytes: number | null;
  gpu_percent: number | null;
}

const POLL_MS = 3000;

function formatGb(bytes: number | null | undefined): string {
  if (bytes == null) return '—';
  return `${Math.round(bytes / 1024 ** 3)} GB`;
}

function useSystemStats(): SystemStats | null {
  const [stats, setStats] = useState<SystemStats | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`${getBase()}/v1/system/stats`, { headers: authHeaders() });
        if (!res.ok) return; // Older servers have no stats endpoint.
        const data = (await res.json()) as SystemStats;
        if (!cancelled) setStats(data);
      } catch {
        // best-effort
      }
    };
    void load();
    const timer = window.setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);
  return stats;
}

interface ModelDetails {
  size_bytes: number | null;
  parameter_size: string | null;
  quantization: string | null;
  context_length: number | null;
}

function useModelDetails(name: string): ModelDetails | null {
  const [details, setDetails] = useState<ModelDetails | null>(null);
  useEffect(() => {
    if (!name) {
      setDetails(null);
      return;
    }
    let cancelled = false;
    fetch(`${getBase()}/v1/system/model?name=${encodeURIComponent(name)}`, { headers: authHeaders() })
      .then((res) => (res.ok ? (res.json() as Promise<ModelDetails>) : null))
      .then((data) => {
        if (!cancelled) setDetails(data);
      })
      .catch(() => {
        if (!cancelled) setDetails(null);
      });
    return () => {
      cancelled = true;
    };
  }, [name]);
  return details;
}

function formatSize(bytes: number | null | undefined): string {
  if (bytes == null) return '—';
  const gb = bytes / 1024 ** 3;
  return gb >= 10 ? `${gb.toFixed(0)} GB` : `${gb.toFixed(1)} GB`;
}

/** Circular gauge, 0-100 %. */
function RingGauge({ value, label }: { value: number | null | undefined; label: string }) {
  const r = 30;
  const circumference = 2 * Math.PI * r;
  const pct = value == null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative" style={{ width: 72, height: 72 }}>
        <svg viewBox="0 0 72 72" width="72" height="72" style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
          <circle cx="36" cy="36" r={r} fill="none" stroke="var(--color-bg-tertiary)" strokeWidth="5" />
          <circle
            cx="36" cy="36" r={r} fill="none"
            stroke="var(--color-accent)" strokeWidth="5" strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - pct / 100)}
            style={{ transition: 'stroke-dashoffset 0.6s ease', filter: 'drop-shadow(0 0 4px var(--color-accent-glow))' }}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold" style={{ color: 'var(--color-text)' }}>
          {value == null ? '—' : `${Math.round(pct)}%`}
        </span>
      </div>
      <span className="text-[11px]" style={{ color: 'var(--color-text-tertiary)' }}>{label}</span>
    </div>
  );
}

function Card({ icon: Icon, title, right, children }: {
  icon: typeof Cpu; title: string; right?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <section className="jarvis-card">
      <header className="flex items-center gap-2.5 mb-3">
        <Icon size={20} style={{ color: 'var(--color-accent)' }} />
        <h3 className="text-[15px] font-medium flex-1" style={{ color: 'var(--color-text)' }}>{title}</h3>
        {right}
      </header>
      {children}
    </section>
  );
}

function Dot({ ok }: { ok: boolean | null }) {
  const color = ok == null ? 'var(--color-text-tertiary)' : ok ? 'var(--color-success)' : 'var(--color-error)';
  return <span className="w-2 h-2 rounded-full shrink-0" style={{ background: color, boxShadow: ok ? `0 0 6px ${color}` : undefined }} />;
}

function Row({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1.5 text-[13px]" style={{ borderBottom: '1px solid var(--color-border-subtle)' }}>
      <span style={{ color: 'var(--color-text-secondary)' }}>{label}</span>
      <span className="truncate ml-3" style={{ color: accent ? 'var(--color-success)' : 'var(--color-text)' }}>{value}</span>
    </div>
  );
}

/** Engine, model and live status. */
export function EngineCard() {
  const serverInfo = useAppStore((s) => s.serverInfo);
  const selectedModel = useAppStore((s) => s.selectedModel);
  const isStreaming = useAppStore((s) => s.streamState.isStreaming);
  const modelLoading = useAppStore((s) => s.modelLoading);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const [healthy, setHealthy] = useState<boolean | null>(null);
  useEffect(() => {
    const check = () => void checkHealth().then(setHealthy);
    check();
    const timer = window.setInterval(check, 15000);
    return () => window.clearInterval(timer);
  }, []);
  const engine = serverInfo?.engine || 'Engine';
  const details = useModelDetails(selectedModel || serverInfo?.model || '');
  const status = healthy === false ? 'Offline' : modelLoading ? 'Loading' : isStreaming ? 'Generating' : 'Ready';
  return (
    <Card
      icon={Server}
      title={engine.charAt(0).toUpperCase() + engine.slice(1)}
      right={
        <span className="flex items-center gap-1.5 text-xs" style={{ color: healthy ? 'var(--color-success)' : 'var(--color-text-tertiary)' }}>
          <Dot ok={healthy} />
          {healthy == null ? 'Checking' : healthy ? 'Running' : 'Offline'}
        </span>
      }
    >
      <button
        onClick={() => setCommandPaletteOpen(true)}
        className="w-full flex items-center justify-between px-3 py-2.5 mb-2 rounded-xl text-sm cursor-pointer"
        style={{ background: 'var(--color-bg-tertiary)', border: '1px solid var(--color-border)', color: 'var(--color-text)' }}
        title="Choose model (⌘K)"
      >
        <span className="truncate">{selectedModel || serverInfo?.model || 'Select model'}</span>
        <ChevronDown size={16} style={{ color: 'var(--color-text-secondary)' }} />
      </button>
      <Row label="Model Size" value={details ? formatSize(details.size_bytes) : '—'} />
      <Row label="Context" value={details?.context_length ? details.context_length.toLocaleString() : '—'} />
      <Row label="Status" value={status} accent={status === 'Ready'} />
    </Card>
  );
}

/** CPU / memory / GPU gauges and memory + disk totals. */
export function SystemCard() {
  const stats = useSystemStats();
  return (
    <Card icon={Cpu} title="System">
      {stats ? (
        <>
          <div className="flex justify-between px-1 mb-3">
            <RingGauge value={stats.cpu_percent} label="CPU" />
            <RingGauge value={stats.memory_percent} label="Memory" />
            <RingGauge value={stats.gpu_percent} label="GPU" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="jarvis-tile">
              <div className="text-base font-semibold">{formatGb(stats.memory_total_bytes)}</div>
              <div className="text-[11px]" style={{ color: 'var(--color-text-tertiary)' }}>Memory</div>
            </div>
            <div className="jarvis-tile">
              <div className="text-base font-semibold">{formatGb(stats.disk_free_bytes)}</div>
              <div className="text-[11px]" style={{ color: 'var(--color-text-tertiary)' }}>Free Disk</div>
            </div>
          </div>
        </>
      ) : (
        <p className="text-xs" style={{ color: 'var(--color-text-tertiary)' }}>
          Live stats need a server with <code>/v1/system/stats</code> (this version of <code>jarvis serve</code>).
        </p>
      )}
    </Card>
  );
}

/** Health of the services the app relies on. */
export function ServicesCard() {
  const [api, setApi] = useState<boolean | null>(null);
  const [stt, setStt] = useState<boolean | null>(null);
  const tts = useTtsStore((s) => s.available);
  const speechEnabled = useAppStore((s) => s.settings.speechEnabled);
  useEffect(() => {
    void checkHealth().then(setApi);
    fetchSpeechHealth().then((h) => setStt(h.available)).catch(() => setStt(false));
    void useTtsStore.getState().ensureHealth();
  }, []);
  const [mcpCount, setMcpCount] = useState<number | null>(null);
  useEffect(() => {
    fetchAvailableTools()
      .then((tools) => setMcpCount(tools.filter((t) => t.category === 'mcp').length))
      .catch(() => setMcpCount(null));
  }, []);
  const navigate = useNavigate();
  const services: { name: string; ok: boolean | null; detail?: string; to: string }[] = [
    { name: 'Server API', ok: api, to: '/settings' },
    { name: speechEnabled ? 'Speech-to-text' : 'Speech-to-text (off)', ok: stt, to: '/settings' },
    { name: 'Voice replies (TTS)', ok: tts, to: '/settings' },
    {
      name: 'MCP Tools',
      ok: mcpCount == null ? null : mcpCount > 0,
      detail: mcpCount == null ? undefined : mcpCount > 0 ? `${mcpCount} tools` : 'None configured',
      to: '/tools',
    },
  ];
  return (
    <Card icon={Layers} title="Services">
      <ul className="flex flex-col">
        {services.map((svc) => (
          <li key={svc.name}>
            <button
              onClick={() => navigate(svc.to)}
              className="jarvis-service-row w-full text-left cursor-pointer"
              title={svc.detail ?? (svc.ok == null ? 'Checking' : svc.ok ? 'Online' : 'Unavailable')}
            >
              <Dot ok={svc.ok} />
              <span className="flex-1 truncate">{svc.name}</span>
              <span className="text-[11px]" style={{ color: 'var(--color-text-tertiary)' }}>
                {svc.detail ?? (svc.ok == null ? '…' : svc.ok ? 'Online' : 'Unavailable')}
              </span>
              <ChevronRight size={14} style={{ color: 'var(--color-text-tertiary)' }} />
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
