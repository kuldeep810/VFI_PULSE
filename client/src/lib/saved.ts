// Remembers form input and filters when you move between pages.
import { useCallback, useState, type SetStateAction } from 'react';
import { useMe } from '@/auth/AuthContext';

const PREFIX = 'vfi:saved:';
const memory = new Map<string, unknown>();

interface Options {
  /** Keep only until the page is refreshed. For filters, and for files (browsers cannot store those). */
  memoryOnly?: boolean;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function read<T>(key: string, initial: () => T, memoryOnly: boolean): T {
  let found = memory.get(key);
  if (found === undefined && !memoryOnly) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      if (raw) found = JSON.parse(raw);
    } catch {
      /* storage blocked or unreadable: start fresh */
    }
  }
  if (found === undefined) return initial();
  const base = initial();
  // Fill in any field added to a form since it was saved.
  return (isObject(base) && isObject(found) ? { ...base, ...found } : found) as T;
}

/**
 * useState that survives leaving the page (and, unless memoryOnly, a refresh or closing the browser).
 * Saved per user and wiped on log out. Call `clear` once the form has been submitted.
 */
export function useSaved<T>(name: string, initial: T | (() => T), { memoryOnly = false }: Options = {}) {
  const key = `${useMe().id}:${name}`;
  const init = () => (typeof initial === 'function' ? (initial as () => T)() : initial);
  const [state, setState] = useState(() => ({ key, value: read(key, init, memoryOnly) }));
  let value = state.value;
  if (state.key !== key) {
    value = read(key, init, memoryOnly);
    setState({ key, value });
  }

  const set = useCallback(
    (next: SetStateAction<T>) =>
      setState((prev) => {
        const v = typeof next === 'function' ? (next as (p: T) => T)(prev.value) : next;
        memory.set(key, v);
        if (!memoryOnly) {
          try {
            localStorage.setItem(PREFIX + key, JSON.stringify(v));
          } catch {
            /* storage full or blocked: still kept in memory */
          }
        }
        return { key, value: v };
      }),
    [key, memoryOnly],
  );

  const clear = () => {
    memory.delete(key);
    try {
      localStorage.removeItem(PREFIX + key);
    } catch {
      /* nothing stored */
    }
    setState({ key, value: init() });
  };

  return [value, set, clear] as const;
}

/** Hand a value to a page that is about to open (kept in memory only). */
export const putSaved = (userId: string, name: string, value: unknown) => void memory.set(`${userId}:${name}`, value);

/** Forget everything (on log out, so the next person on this computer sees nothing). */
export function clearSaved() {
  memory.clear();
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* storage blocked */
  }
}
