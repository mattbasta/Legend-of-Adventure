/**
 * What the browser remembers for us. It may refuse, for instance when it blocks
 * cookies, and then we do without.
 */
export function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Null forgets it. */
export function save(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch (err) {
    console.warn(`Could not remember "${key}".`, err);
  }
}
