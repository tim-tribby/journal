async function request(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  list: (q = "") => request(`/api/entries${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  stats: () => request("/api/stats"),
  create: (entry) => request("/api/entries", { method: "POST", body: JSON.stringify(entry) }),
  update: (id, entry) => request(`/api/entries/${id}`, { method: "PUT", body: JSON.stringify(entry) }),
  remove: (id) => request(`/api/entries/${id}`, { method: "DELETE" }),
};

export const gospels = {
  books: () => request("/api/gospels"),
  chapter: (book, chapter) => request(`/api/gospels/${book}/${chapter}`),
  search: (q) => request(`/api/gospels/search?q=${encodeURIComponent(q)}`),
};
