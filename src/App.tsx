import { useEffect, useRef, useState } from 'react';
import Viewer from './scene/Viewer';
import { useStore } from './store';
import { generate, genImage, getBuild, listBuilds } from './lib/api';
import { DEMO_SCHEMA, DEMO_SCHEMAS } from './lib/demo';
import './App.css';

const IDEAS = [
  'Mars colonization with a spaceship',
  'Medieval castle village with a dragon tower',
  'Futuristic neon city at night with flying cars',
  'Arctic research station with penguins and a snow cat',
  'Underwater coral reef base with a submarine',
  'Jungle temple ruins with explorers',
];

type HistoryRow = { id: string; prompt: string; title: string; created_at: string };

export default function App() {
  const s = useStore();
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const logRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const refreshHistory = () => listBuilds().then(setHistory);

  useEffect(() => {
    const st = useStore.getState();
    if (!st.build) {
      st.log_('info', 'BrickForge ready. Loading demo build…');
      st.loadSchema(DEMO_SCHEMA);
    }
    refreshHistory();
  }, []);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [s.log.length]);

  const run = async () => {
    const prompt = s.prompt.trim();
    if (!prompt || s.status === 'generating') return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    const st = useStore.getState();
    st.set({ status: 'generating', streamChars: 0, conceptImage: null });
    st.log_('info', `› ${prompt}`);
    // Nano Banana: backdrop panorama (fire & forget) + concept blueprint (awaited, fed to Claude)
    st.log_('info', '🍌 Nano Banana painting backdrop + concept blueprint…');
    genImage(prompt, 'backdrop').then((r) => {
      const g = useStore.getState();
      if (r.dataUrl) { g.set({ backdropImage: r.dataUrl }); g.log_('ok', '🍌 Backdrop scenery applied'); }
      else g.log_('error', `Backdrop skipped: ${r.error}`);
    });
    const concept = await genImage(prompt, 'concept', 45000);
    if (concept.dataUrl) {
      useStore.getState().set({ conceptImage: concept.dataUrl });
      useStore.getState().log_('ok', `🍌 Concept blueprint ready (${concept.model}) → sending to Claude`);
    } else useStore.getState().log_('error', `Concept art skipped: ${concept.error}`);
    useStore.getState().log_('claude', concept.dataUrl ? 'Claude is reading the blueprint and designing the build schema…' : 'Claude is designing the scene schema…');
    await generate(
      prompt,
      {
        onStatus: (m) => useStore.getState().log_('claude', m),
        onProgress: (c) => useStore.getState().set({ streamChars: c }),
        onSchema: ({ schema }) => {
          const g = useStore.getState();
          g.log_('ok', `Schema received: “${schema.title}” — ${schema.structures?.length ?? 0} structures, ${schema.minifigs?.length ?? 0} minifigs`);
          for (const x of schema.structures ?? []) g.log_('info', `  • ${x.name} [${x.type}] ${x.w}×${x.d} @ (${x.x},${x.z})`);
          g.loadSchema(schema);
          refreshHistory();
        },
        onError: (m) => {
          const g = useStore.getState();
          g.log_('error', m);
          g.set({ status: g.build ? 'done' : 'error' });
        },
      },
      ac.signal,
      concept.dataUrl,
    );
  };

  const build = s.build;
  const total = build?.bricks.length ?? 0;
  const pct = total ? Math.round((s.visibleCount / total) * 100) : 0;
  const currentSection = build?.sections.find((x) => s.visibleCount >= x.start && s.visibleCount < x.end);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo"><i /><i /><i /><i /></span>
          BrickForge <em>studio</em>
        </div>
        <div className="crumbs">~/builds/<b>{build ? build.schema.title : 'untitled'}</b></div>
        <div className="top-actions">
          <span className={`pill ${s.status}`}>{s.status}</span>
        </div>
      </header>

      <aside className="panel">
        <section className="prompt-box">
          <label>Describe a build</label>
          <textarea
            value={s.prompt}
            onChange={(e) => s.setPrompt(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) run(); }}
            rows={3}
            placeholder="e.g. Mars colonization with a spaceship"
          />
          <button className="go" onClick={run} disabled={s.status === 'generating'}>
            {s.status === 'generating'
              ? <>Designing… <span className="mono">{s.streamChars.toLocaleString()} ch</span></>
              : <>Generate build <kbd>⌘⏎</kbd></>}
          </button>
          <div className="ideas">
            {IDEAS.map((i) => <button key={i} onClick={() => s.setPrompt(i)}>{i}</button>)}
          </div>
        </section>

        {s.conceptImage && (
          <section className="concept">
            <label>Blueprint <span className="mono tag">nano banana</span></label>
            <img src={s.conceptImage} alt="concept blueprint" />
          </section>
        )}

        <section className="sections">
          <label>Build plan</label>
          <ul>
            {build?.sections.map((sec, i) => {
              const done = s.visibleCount >= sec.end;
              const active = currentSection === sec;
              const p = Math.max(0, Math.min(1, (s.visibleCount - sec.start) / Math.max(1, sec.end - sec.start)));
              return (
                <li key={i} className={done ? 'done' : active ? 'active' : ''}>
                  <span className="dot" />
                  <span className="name">{sec.name}</span>
                  <span className="mono n">{sec.end - sec.start}</span>
                  <span className="bar"><b style={{ width: `${p * 100}%` }} /></span>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="console">
          <label>Agent console</label>
          <div className="log" ref={logRef}>
            {s.log.map((l, i) => <div key={i} className={`line ${l.kind}`}>{l.text}</div>)}
          </div>
        </section>

        <section className="history">
          <label>Saved builds <span className="mono tag">supabase</span></label>
          <div className="hist-list">
            {Object.entries(DEMO_SCHEMAS).map(([name, sch]) => (
              <button key={name} onClick={() => s.loadSchema(sch)}>★ {name}</button>
            ))}
            {history.map((h) => (
              <button key={h.id} onClick={async () => { const sch = await getBuild(h.id); if (sch) s.loadSchema(sch); }}>
                {h.title || h.prompt}
              </button>
            ))}
          </div>
        </section>
      </aside>

      <main className="stage">
        <Viewer />
        {s.walkMode && (
          <div className="walk-hud">
            <div className="crosshair" />
            <div className="walk-help">Click to look · WASD move · Shift sprint · Space jump · Esc release · P exit</div>
          </div>
        )}
        {build && (
          <div className="hud">
            <div className="hud-title">
              <h1>{build.schema.title}</h1>
              <p>{build.schema.description}</p>
            </div>
            <div className="hud-bottom">
              <div className="progress">
                <div className="progress-meta">
                  <span>{currentSection ? `Building ${currentSection.name}` : s.status === 'done' ? 'Complete' : '…'}</span>
                  <span className="mono">{s.visibleCount.toLocaleString()} / {total.toLocaleString()} · {pct}%</span>
                </div>
                <div className="progress-bar"><b style={{ width: `${pct}%` }} /></div>
              </div>
              <div className="controls">
                <button onClick={() => s.set({ playing: !s.playing })}>{s.playing ? '❚❚' : '▶'}</button>
                <button onClick={() => s.set({ visibleCount: 0, playing: true, status: 'building', buildKey: s.buildKey + 1 })}>↺ Rebuild</button>
                {[1, 3, 10].map((x) => (
                  <button key={x} className={s.speed === x ? 'on' : ''} onClick={() => s.set({ speed: x })}>{x}×</button>
                ))}
                <button onClick={() => s.set({ visibleCount: total })}>⏭</button>
                <button className={s.followCam ? 'on' : ''} onClick={() => s.set({ followCam: !s.followCam })}>◎ Follow</button>
                <button className={s.walkMode ? 'on' : ''} onClick={() => s.set({ walkMode: !s.walkMode })}>🚶 POV</button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
