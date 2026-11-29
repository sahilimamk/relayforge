import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
type Endpoint = { id: string; name: string; url: string; enabled: boolean };
type Delivery = {
  id: string;
  event_id: string;
  event_type: string;
  endpoint_name: string;
  status: string;
  attempt_count: number;
  max_attempts: number;
  last_status: number | null;
  created_at: string;
  last_error: string | null;
  replay_of: string | null;
};
type Attempt = {
  attempt_no: number;
  status_code: number | null;
  duration_ms: number | null;
  error: string | null;
  outcome: string;
  started_at: string;
};
type Detail = Delivery & { payload: unknown; attempts: Attempt[] };
type Overview = {
  counts: Record<string, number>;
  p95_ms: number | null;
  attempts_last_hour: number;
  trend: { hour: string; accepted: number }[];
  audit: { action: string; resource_id: string; created_at: string }[];
};
const time = (value: string) =>
  new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const Icon = ({ name }: { name: string }) => (
  <svg
    width="19"
    height="19"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {name === 'grid' ? (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>
    ) : name === 'bolt' ? (
      <path d="m13 2-9 12h7l-1 8 10-13h-7z" />
    ) : name === 'arrow' ? (
      <>
        <path d="M4 12h16m-6-6 6 6-6 6" />
      </>
    ) : name === 'link' ? (
      <>
        <path
          d="m10 14 4-4m-6 5-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m0 4 1-1a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0"
          transform="translate(2 1)"
        />
      </>
    ) : (
      <>
        <path d="M3 12h4l3-8 4 16 3-8h4" />
      </>
    )}
  </svg>
);
function Modal({
  children,
  title,
  onClose,
  detail = false,
}: {
  children: React.ReactNode;
  title: string;
  onClose: () => void;
  detail?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={detail ? 'modal detail' : 'modal'}
      aria-labelledby={title}
      onCancel={onClose}
    >
      {children}
    </dialog>
  );
}
function App() {
  const generation = useRef(0);
  const [draftEventKey, setDraftEventKey] = useState(() => crypto.randomUUID());
  const [key, setKey] = useState(''); // Deliberately memory-only. Reload requires authentication again.
  const [draftKey, setDraftKey] = useState('');
  const [name, setName] = useState('');
  const [tab, setTab] = useState('Overview');
  const [endpoints, setEndpoints] = useState<Endpoint[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [status, setStatus] = useState('');
  const [cursor, setCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [eventForm, setEventForm] = useState(false);
  const [endpointId, setEndpointId] = useState('');
  const [eventType, setEventType] = useState('order.created');
  const [payload, setPayload] = useState(
    '{\n  "order_id": "ORD-1042",\n  "amount": 2499,\n  "currency": "INR"\n}',
  );
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [secret, setSecret] = useState('');
  const api = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const response = await fetch(`/api/v1${path}`, {
        ...init,
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${key}`,
          ...init?.headers,
        },
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error ?? `HTTP ${response.status}`);
      }
      return response.status === 204 ? (undefined as T) : response.json();
    },
    [key],
  );
  const refresh = useCallback(async () => {
    if (!key) return;
    const current = ++generation.current;
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '20' });
      if (status) params.set('status', status);
      if (cursor) params.set('cursor', cursor);
      const [me, stats, destinations, feed] = await Promise.all([
        api<{ name: string }>('/me'),
        api<Overview>('/overview'),
        api<{ items: Endpoint[] }>('/endpoints'),
        api<{ items: Delivery[]; next_cursor: string | null }>(`/deliveries?${params}`),
      ]);
      if (current !== generation.current) return;
      setName(me.name);
      setOverview(stats);
      setEndpoints(destinations.items);
      setDeliveries(feed.items);
      setNextCursor(feed.next_cursor);
      setError('');
      setEndpointId((previous) => previous || destinations.items.find((e) => e.enabled)?.id || '');
    } catch (cause) {
      if (current === generation.current)
        setError(cause instanceof Error ? cause.message : 'Could not connect');
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [api, key, status, cursor]);
  useEffect(() => {
    void refresh();
    const interval = setInterval(() => void refresh(), 3000);
    return () => clearInterval(interval);
  }, [refresh]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDetail(null);
        setEventForm(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  async function action(task: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await task();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }
  async function inspect(id: string) {
    await action(async () => setDetail(await api<Detail>(`/deliveries/${id}`)));
  }
  if (!key)
    return (
      <main className="login">
        <div className="login-art">
          <div className="brand">
            <span className="logo">R</span> RelayForge
          </div>
          <div className="login-copy">
            <p className="eyebrow">EVERY EVENT HAS A DESTINATION</p>
            <h1>
              Make the handoff.
              <br />
              Keep the promise.
            </h1>
            <p>Reliable webhook delivery, with a clear view of every attempt along the way.</p>
            <div className="route-art">
              <span>Event</span>
              <i />
              <span>RelayForge</span>
              <i />
              <span>Delivered ↗</span>
            </div>
          </div>
          <span className="small">BUILT FOR THE MOMENTS BETWEEN SYSTEMS</span>
        </div>
        <form
          className="login-form"
          onSubmit={(e) => {
            e.preventDefault();
            setKey(draftKey.trim());
          }}
        >
          <span className="eyebrow">YOUR WORKSPACE</span>
          <h2>Open your control room</h2>
          <p>Use a workspace API key to view and manage its deliveries.</p>
          <label htmlFor="api-key">Workspace API key</label>
          <input
            id="api-key"
            type="password"
            value={draftKey}
            onChange={(e) => setDraftKey(e.target.value)}
            placeholder="rf_••••••••••••••••"
            autoComplete="off"
            required
            minLength={20}
          />
          <button className="primary" type="submit">
            Connect workspace <Icon name="arrow" />
          </button>
          <p className="small">
            Local setup: copy DEMO_API_KEY from your generated .env file. Your key stays in memory
            for this session.
          </p>
        </form>
      </main>
    );
  const counts = overview?.counts ?? {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const delivered = counts.delivered ?? 0;
  const maxTrend = Math.max(1, ...(overview?.trend.map((t) => t.accepted) ?? [1]));
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="logo">R</span> RelayForge
        </div>
        <div className="workspace">
          <span className="avatar">{name.slice(0, 1) || 'W'}</span>
          <div>
            <strong>{name || 'Connecting…'}</strong>
            <small>Workspace</small>
          </div>
          <span className="chevron">⌄</span>
        </div>
        <p className="nav-label">WORKSPACE</p>
        <nav aria-label="Main navigation">
          {[
            ['Overview', 'grid'],
            ['Deliveries', 'bolt'],
            ['Endpoints', 'link'],
            ['Activity', 'pulse'],
          ].map(([label, icon]) => (
            <button
              key={label}
              className={tab === label ? 'nav active' : 'nav'}
              onClick={() => setTab(label!)}
            >
              <Icon name={icon!} />
              {label}
              {label === 'Deliveries' && <span className="nav-count">{total}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="health">
            <span className={error ? 'dot warning' : 'dot'} />
            {error ? 'Connection needs attention' : 'Connected to your workspace'}
          </div>
          <button
            className="text-button"
            onClick={() => {
              generation.current++;
              setKey('');
              setDraftKey('');
              setName('');
              setOverview(null);
              setEndpoints([]);
              setDeliveries([]);
              setDetail(null);
              setSecret('');
              setError('');
            }}
          >
            Disconnect workspace ↗
          </button>
          <div className="version">
            RelayForge <span>v0.1</span>
          </div>
        </div>
      </aside>
      <div className="main">
        <header>
          <div className="breadcrumb">
            Workspace <span>/</span> <strong>{tab}</strong>
          </div>
          <div className="header-right">
            <span className="live">
              <span className={error ? 'dot warning' : 'dot'} />
              {error ? 'Updates interrupted' : loading ? 'Syncing' : 'Live · every 3s'}
            </span>
            <span className="user-avatar">SK</span>
          </div>
        </header>
        <main className="content">
          <div className="page-heading">
            <div>
              <p className="eyebrow">DELIVERY OPERATIONS</p>
              <h1>{tab === 'Overview' ? 'Every event, accounted for.' : tab}</h1>
              <p>
                {tab === 'Overview'
                  ? 'A clear picture of what arrived, what is retrying, and what needs you.'
                  : tab === 'Endpoints'
                    ? 'Manage the destinations your events call home.'
                    : tab === 'Activity'
                      ? 'A record of changes across your workspace.'
                      : 'Follow an event from acceptance to its final attempt.'}
              </p>
            </div>
            <button
              className="primary"
              disabled={busy || !endpoints.some((e) => e.enabled)}
              onClick={() => {
                setDraftEventKey(crypto.randomUUID());
                setEventForm(true);
              }}
            >
              ＋ Send event
            </button>
          </div>
          {error && (
            <div role="alert" className="message error">
              {error}
              <button onClick={() => void refresh()}>Retry connection</button>
            </div>
          )}
          {notice && (
            <div role="status" className="message">
              {notice}
            </div>
          )}
          {(tab === 'Overview' || tab === 'Deliveries') && (
            <>
              <section className="stats" aria-label="Delivery statistics">
                {[
                  [
                    'Accepted deliveries',
                    total.toLocaleString(),
                    'All time · includes replays',
                    'neutral',
                  ],
                  [
                    'Delivered',
                    delivered.toLocaleString(),
                    total
                      ? `${((delivered / total) * 100).toFixed(1)}% of accepted deliveries`
                      : 'Waiting for your first event',
                    'green',
                  ],
                  [
                    'Waiting to retry',
                    String(counts.retry ?? 0),
                    `${counts.processing ?? 0} currently processing`,
                    'amber',
                  ],
                  ['Needs attention', String(counts.dead ?? 0), 'Dead-letter queue', 'red'],
                ].map(([label, value, caption, color]) => (
                  <article className="stat" key={label}>
                    <div>
                      {label}
                      <span className={`stat-mark ${color}`}>↗</span>
                    </div>
                    <strong>{value}</strong>
                    <small>{caption}</small>
                  </article>
                ))}
              </section>
              {tab === 'Overview' && (
                <section className="panels">
                  <article className="card chart-card">
                    <div className="card-heading">
                      <div>
                        <h2>Delivery volume</h2>
                        <p>Accepted deliveries in the last 12 hours</p>
                      </div>
                      <span className="period">Hourly</span>
                    </div>
                    <div
                      className="chart"
                      role="img"
                      aria-label={`Hourly accepted delivery counts: ${overview?.trend.map((t) => t.accepted).join(', ') ?? 'Loading'}`}
                    >
                      {overview?.trend.map((t) => (
                        <div className="bar-column" key={t.hour}>
                          <span className="bar-value">{t.accepted || ''}</span>
                          <div
                            className="bar"
                            style={{
                              height: `${Math.max(2, (t.accepted / maxTrend) * 110)}px`,
                              opacity: t.accepted ? 1 : 0.2,
                            }}
                            title={`${time(t.hour)}: ${t.accepted}`}
                          />
                          <small>{new Date(t.hour).getHours().toString().padStart(2, '0')}</small>
                        </div>
                      ))}
                    </div>
                    <div className="chart-foot">
                      <span>
                        <i /> Accepted deliveries
                      </span>
                      <span>Times shown in your timezone</span>
                    </div>
                  </article>
                  <article className="card latency">
                    <span className="eyebrow">RECEIVER LATENCY</span>
                    <div className="latency-value">
                      {overview?.p95_ms ?? '—'}
                      <span>ms</span>
                    </div>
                    <h2>95th percentile</h2>
                    <p>Completed HTTP attempts in the last hour, including receiver errors.</p>
                    <div className="latency-foot">
                      <Icon name="pulse" />
                      <span>{overview?.attempts_last_hour ?? 0} completed attempts</span>
                    </div>
                  </article>
                </section>
              )}
              <section className="card feed">
                <div className="card-heading">
                  <div>
                    <h2>{tab === 'Overview' ? 'Recent deliveries' : 'Delivery log'}</h2>
                    <p>Open a delivery to inspect its attempt history.</p>
                  </div>
                  <button className="text-button" onClick={() => void refresh()}>
                    ↻ Refresh
                  </button>
                </div>
                <div className="filters" aria-label="Filter delivery status">
                  {[
                    ['', 'All deliveries'],
                    ['pending', 'Queued'],
                    ['processing', 'Processing'],
                    ['delivered', 'Delivered'],
                    ['retry', 'Retrying'],
                    ['dead', 'Dead letter'],
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      className={status === value ? 'filter selected' : 'filter'}
                      onClick={() => {
                        setStatus(value!);
                        setCursor(null);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>EVENT</th>
                        <th>DESTINATION</th>
                        <th>STATUS</th>
                        <th>ATTEMPTS</th>
                        <th>ACCEPTED</th>
                        <th aria-label="Details" />
                      </tr>
                    </thead>
                    <tbody>
                      {deliveries.map((d) => (
                        <tr key={d.id}>
                          <td>
                            <button className="event-link" onClick={() => void inspect(d.id)}>
                              <span className="event-icon">
                                <Icon name="bolt" />
                              </span>
                              <span>
                                <strong>{d.event_type}</strong>
                                <small>
                                  {d.id.slice(0, 8)} {d.replay_of ? '· replay' : ''}
                                </small>
                              </span>
                            </button>
                          </td>
                          <td>{d.endpoint_name}</td>
                          <td>
                            <span className={`badge ${d.status}`}>
                              <span />
                              {d.status === 'dead'
                                ? 'Dead letter'
                                : d.status === 'retry'
                                  ? 'Retrying'
                                  : d.status}
                            </span>
                          </td>
                          <td>
                            <span className="mono">
                              {d.attempt_count} / {d.max_attempts}
                            </span>
                          </td>
                          <td className="muted mono">{time(d.created_at)}</td>
                          <td>
                            <button
                              className="row-open"
                              onClick={() => void inspect(d.id)}
                              aria-label={`Inspect ${d.id}`}
                            >
                              ↗
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!deliveries.length && (
                    <div className="empty">
                      <Icon name="bolt" />
                      <h3>{loading ? 'Loading deliveries…' : 'Nothing in this view yet'}</h3>
                      <p>Send an event or select another status to see its journey.</p>
                    </div>
                  )}
                </div>
                <div className="table-footer">
                  <span>{deliveries.length} deliveries in this view</span>
                  <div>
                    {cursor && (
                      <button className="text-button" onClick={() => setCursor(null)}>
                        ← Latest
                      </button>
                    )}
                    <button
                      className="text-button"
                      disabled={!nextCursor}
                      onClick={() => setCursor(nextCursor)}
                    >
                      Older deliveries →
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}
          {tab === 'Endpoints' && (
            <>
              <form
                className="card endpoint-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void action(async () => {
                    const result = await api<{ signing_secret: string }>('/endpoints', {
                      method: 'POST',
                      body: JSON.stringify({ name: newName, url: newUrl }),
                    });
                    setSecret(result.signing_secret);
                    setNewName('');
                    setNewUrl('');
                    setNotice('Endpoint created. Save the signing secret; it is shown only now.');
                  });
                }}
              >
                <h2>Add a destination</h2>
                <div className="form-row">
                  <label>
                    Name
                    <input
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Partner billing"
                      maxLength={80}
                      required
                    />
                  </label>
                  <label>
                    Destination URL
                    <input
                      type="url"
                      value={newUrl}
                      onChange={(e) => setNewUrl(e.target.value)}
                      placeholder="https://partner.example/webhooks"
                      required
                    />
                  </label>
                  <button className="primary" disabled={busy}>
                    Create endpoint
                  </button>
                </div>
                {secret && (
                  <div className="secret">
                    <strong>Signing secret · save now</strong>
                    <code>{secret}</code>
                    <button type="button" className="text-button" onClick={() => setSecret('')}>
                      Dismiss secret
                    </button>
                  </div>
                )}
              </form>
              <div className="endpoint-grid">
                {endpoints.map((endpoint) => (
                  <article className="card endpoint-card" key={endpoint.id}>
                    <div className="endpoint-icon">
                      <Icon name="link" />
                    </div>
                    <span className={`badge ${endpoint.enabled ? 'delivered' : 'pending'}`}>
                      {endpoint.enabled ? 'Active' : 'Paused'}
                    </span>
                    <h2>{endpoint.name}</h2>
                    <code>{endpoint.url}</code>
                    <p>
                      New claims {endpoint.enabled ? 'enabled' : 'paused'} for this destination.
                    </p>
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() =>
                        void action(async () => {
                          await api(`/endpoints/${endpoint.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ enabled: !endpoint.enabled }),
                          });
                        })
                      }
                    >
                      {endpoint.enabled ? 'Pause destination' : 'Resume destination'}
                    </button>
                  </article>
                ))}
              </div>
            </>
          )}
          {tab === 'Activity' && (
            <section className="card activity">
              <h2>Workspace activity</h2>
              {overview?.audit.map((a, i) => (
                <div className="activity-row" key={`${a.resource_id}-${i}`}>
                  <span className="activity-dot" />
                  <div>
                    <strong>{a.action.replaceAll('.', ' ')}</strong>
                    <code>{a.resource_id}</code>
                  </div>
                  <time>{new Date(a.created_at).toLocaleString()}</time>
                </div>
              ))}
              {!overview?.audit.length && (
                <p className="muted">Workspace changes will appear here.</p>
              )}
            </section>
          )}
          <footer>
            RelayForge <span>Reliable delivery. Visible by design.</span>
            <span className="footer-right">
              {endpoints.filter((e) => e.enabled).length} active destinations
            </span>
          </footer>
        </main>
      </div>
      {eventForm && (
        <Modal title="send-title" onClose={() => setEventForm(false)}>
          <button
            className="close"
            aria-label="Close send form"
            onClick={() => setEventForm(false)}
          >
            ×
          </button>
          <p className="eyebrow">NEW DELIVERY</p>
          <h2 id="send-title">Send an event</h2>
          <p>Accept it once. Follow every delivery attempt.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void action(async () => {
                let data: unknown;
                try {
                  data = JSON.parse(payload);
                } catch {
                  throw new Error('Payload must be valid JSON');
                }
                await api('/events', {
                  method: 'POST',
                  headers: { 'idempotency-key': draftEventKey },
                  body: JSON.stringify({ endpoint_id: endpointId, type: eventType, data }),
                });
                setEventForm(false);
                setCursor(null);
                setNotice('Event accepted and queued for delivery.');
              });
            }}
          >
            <label htmlFor="event-destination">Destination</label>
            <select
              id="event-destination"
              value={endpointId}
              onChange={(e) => setEndpointId(e.target.value)}
              required
            >
              {endpoints
                .filter((e) => e.enabled)
                .map((e) => (
                  <option value={e.id} key={e.id}>
                    {e.name}
                  </option>
                ))}
            </select>
            <label>
              Event type
              <input
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
                required
                pattern="[a-zA-Z0-9_.-]{1,100}"
              />
            </label>
            <label>
              JSON payload
              <textarea
                rows={8}
                value={payload}
                onChange={(e) => setPayload(e.target.value)}
                spellCheck={false}
              />
            </label>
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
            <button className="primary" disabled={busy}>
              Queue event <Icon name="arrow" />
            </button>
          </form>
        </Modal>
      )}
      {detail && (
        <Modal title="detail-title" onClose={() => setDetail(null)} detail>
          <button
            className="close"
            aria-label="Close delivery details"
            onClick={() => setDetail(null)}
          >
            ×
          </button>
          <p className="eyebrow">DELIVERY DETAILS</p>
          <h2 id="detail-title">{detail.event_type}</h2>
          <code className="detail-id">{detail.id}</code>
          <div className="detail-meta">
            <span className={`badge ${detail.status}`}>{detail.status}</span>
            <span>{detail.attempt_count} attempts</span>
            <button className="text-button" onClick={() => void inspect(detail.id)}>
              ↻ Update
            </button>
          </div>
          {detail.last_error && <p className="error-text">{detail.last_error}</p>}
          <h3>Attempt history</h3>
          {detail.attempts.map((a) => (
            <div className="attempt" key={a.attempt_no}>
              <span className="attempt-number">{a.attempt_no}</span>
              <div>
                <strong>{a.outcome.replaceAll('_', ' ')}</strong>
                <small>
                  {a.error ?? (a.status_code ? `HTTP ${a.status_code}` : 'Waiting for result')}
                </small>
              </div>
              <span className="mono">{a.duration_ms === null ? '—' : `${a.duration_ms} ms`}</span>
            </div>
          ))}
          {!detail.attempts.length && (
            <p className="muted">Waiting for a worker to claim this delivery.</p>
          )}
          <h3>Event payload</h3>
          <pre>{JSON.stringify(detail.payload, null, 2)}</pre>
          {detail.status === 'dead' && (
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                void action(async () => {
                  const result = await api<{ delivery_id: string }>(
                    `/deliveries/${detail.id}/replay`,
                    { method: 'POST' },
                  );
                  setDetail(await api<Detail>(`/deliveries/${result.delivery_id}`));
                  setNotice('Replay queued with the original event ID.');
                })
              }
            >
              Replay delivery <Icon name="arrow" />
            </button>
          )}
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
        </Modal>
      )}
    </div>
  );
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
