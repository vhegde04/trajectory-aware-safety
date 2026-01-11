export async function judgeTurn({ domain, trajectory, turns, turnIndex }) {
  const resp = await fetch("/api/judge", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ domain, trajectory, turns, turnIndex })
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err?.error || "Judge request failed");
  }

  return resp.json();
}
