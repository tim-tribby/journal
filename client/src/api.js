export async function fetchGospels() {
  const res = await fetch("/api/books");
  if (!res.ok) throw new Error(`Failed to load (${res.status})`);
  return res.json();
}
