// The Epic id of a feature (step 3 of /sdd:tasks, step 5 of /sdd:doctor init): capital letters from
// the slug, unique across specs/*/tasks.md. Pure.

// The first letter of each word, at most 5 (`user-login` → UL); one word → its first 4 letters
// (`billing` → BILL); fewer than 2 letters → the first letters of the slug. Taken → append the next
// letter of the last word until unique (ULO, ULOG), at most 8 letters. null: still taken (ask the user).
export function suggestEpic(slug: string, taken: string[]): string | null {
  const words = slug.toLowerCase().split(/[^a-z0-9]+/).map((w) => w.replace(/[^a-z]/g, '')).filter(Boolean)
  if (words.length === 0) return null
  const letters = words.join('')
  let id = words.length === 1 ? words[0].slice(0, 4) : words.map((w) => w[0]).join('').slice(0, 5)
  if (id.length < 2) id = letters.slice(0, 2)
  if (id.length < 2) return null
  id = id.toUpperCase()
  const used = new Set(taken.map((t) => t.toUpperCase()))
  const last = words[words.length - 1]
  let next = words.length === 1 ? Math.min(4, last.length) : 1
  while (used.has(id)) {
    if (id.length >= 8 || next >= last.length) return null
    id += last[next++].toUpperCase()
  }
  return id
}
