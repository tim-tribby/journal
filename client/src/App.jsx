import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "./api.js";

const MOODS = [
  { id: "great", label: "Great", glyph: "☀" },
  { id: "good", label: "Good", glyph: "◐" },
  { id: "okay", label: "Okay", glyph: "○" },
  { id: "low", label: "Low", glyph: "◑" },
  { id: "rough", label: "Rough", glyph: "☁" },
];
const moodById = Object.fromEntries(MOODS.map((m) => [m.id, m]));

const empty = { title: "", body: "", mood: "", tags: "" };

function fmtDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: "short", month: "short", day: "numeric", year: "numeric",
  });
}
function fmtTime(iso) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}
function groupByDay(entries) {
  const groups = new Map();
  for (const e of entries) {
    const key = new Date(e.created_at).toDateString();
    if (!groups.has(key)) groups.set(key, { label: fmtDate(e.created_at), items: [] });
    groups.get(key).items.push(e);
  }
  return [...groups.values()];
}

export default function App() {
  const [entries, setEntries] = useState([]);
  const [stats, setStats] = useState(null);
  const [query, setQuery] = useState("");
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (q = query) => {
    try {
      const [list, s] = await Promise.all([api.list(q), api.stats()]);
      setEntries(list);
      setStats(s);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const t = setTimeout(() => refresh(query), query ? 200 : 0);
    return () => clearTimeout(t);
  }, [query, refresh]);

  const grouped = useMemo(() => groupByDay(entries), [entries]);

  const startEdit = (entry) => {
    setEditingId(entry.id);
    setForm({ title: entry.title, body: entry.body, mood: entry.mood ?? "", tags: entry.tags.join(", ") });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const cancel = () => { setEditingId(null); setForm(empty); setError(""); };

  const submit = async (ev) => {
    ev.preventDefault();
    setBusy(true);
    setError("");
    const payload = {
      title: form.title,
      body: form.body,
      mood: form.mood || null,
      tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
    };
    try {
      if (editingId) await api.update(editingId, payload);
      else await api.create(payload);
      cancel();
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (entry) => {
    if (!confirm(`Delete "${entry.title}"? This cannot be undone.`)) return;
    try {
      await api.remove(entry.id);
      if (editingId === entry.id) cancel();
      await refresh();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div className="app">
      <header className="masthead">
        <div>
          <h1>Journal</h1>
          <p className="tagline">{fmtDate(new Date().toISOString())}</p>
        </div>
        {stats && (
          <dl className="stats">
            <div><dt>Entries</dt><dd>{stats.total ?? 0}</dd></div>
            <div><dt>Days</dt><dd>{stats.days ?? 0}</dd></div>
            <div><dt>Words</dt><dd>{(stats.words ?? 0).toLocaleString()}</dd></div>
          </dl>
        )}
      </header>

      <form className={`composer ${editingId ? "editing" : ""}`} onSubmit={submit}>
        <div className="composer-head">
          <span className="eyebrow">{editingId ? "Editing entry" : "New entry"}</span>
          {editingId && <button type="button" className="link" onClick={cancel}>Cancel</button>}
        </div>
        <input
          className="title-input"
          placeholder="What's on your mind?"
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          maxLength={200}
          required
        />
        <textarea
          placeholder="Write freely…"
          rows={6}
          value={form.body}
          onChange={(e) => setForm({ ...form, body: e.target.value })}
        />
        <div className="composer-row">
          <div className="moods" role="radiogroup" aria-label="Mood">
            {MOODS.map((m) => (
              <button
                type="button"
                key={m.id}
                role="radio"
                aria-checked={form.mood === m.id}
                className={`mood ${form.mood === m.id ? "selected" : ""}`}
                onClick={() => setForm({ ...form, mood: form.mood === m.id ? "" : m.id })}
                title={m.label}
              >
                <span aria-hidden="true">{m.glyph}</span> {m.label}
              </button>
            ))}
          </div>
          <input
            className="tags-input"
            placeholder="tags, comma, separated"
            value={form.tags}
            onChange={(e) => setForm({ ...form, tags: e.target.value })}
          />
          <button type="submit" className="primary" disabled={busy || !form.title.trim()}>
            {busy ? "Saving…" : editingId ? "Save changes" : "Add entry"}
          </button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </form>

      <section className="timeline">
        <div className="toolbar">
          <input
            type="search"
            placeholder="Search entries"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search entries"
          />
          <span className="count">{entries.length} {entries.length === 1 ? "entry" : "entries"}</span>
        </div>

        {loading ? (
          <p className="empty">Loading…</p>
        ) : entries.length === 0 ? (
          <p className="empty">
            {query ? "Nothing matches that search." : "No entries yet. Your first one is waiting above."}
          </p>
        ) : (
          grouped.map((g) => (
            <div className="day" key={g.label}>
              <h2 className="day-label">{g.label}</h2>
              {g.items.map((entry) => (
                <article className="entry" key={entry.id}>
                  <div className="entry-head">
                    <h3>{entry.title}</h3>
                    <time dateTime={entry.created_at}>{fmtTime(entry.created_at)}</time>
                  </div>
                  {entry.body && <p className="entry-body">{entry.body}</p>}
                  <div className="entry-foot">
                    <div className="meta">
                      {entry.mood && (
                        <span className={`chip mood-${entry.mood}`}>
                          <span aria-hidden="true">{moodById[entry.mood]?.glyph}</span> {moodById[entry.mood]?.label}
                        </span>
                      )}
                      {entry.tags.map((t) => (
                        <button type="button" key={t} className="chip tag" onClick={() => setQuery(t)}>#{t}</button>
                      ))}
                      {entry.updated_at !== entry.created_at && <span className="edited">edited</span>}
                    </div>
                    <div className="actions">
                      <button type="button" className="link" onClick={() => startEdit(entry)}>Edit</button>
                      <button type="button" className="link danger" onClick={() => remove(entry)}>Delete</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ))
        )}
      </section>
    </div>
  );
}
