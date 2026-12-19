import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

// Node 26 + jsdom can leave window.localStorage undefined without --localstorage-file
const memoryStorage = createMemoryStorage();
if (
  typeof window.localStorage === 'undefined' ||
  typeof window.localStorage.getItem !== 'function'
) {
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    writable: true,
    value: memoryStorage,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: memoryStorage,
  });
}

// Align jsdom AbortSignal with Node undici Request used by RTK Query fetchBaseQuery
const OriginalRequest = globalThis.Request;
if (typeof OriginalRequest === 'function') {
  try {
    new OriginalRequest('http://localhost', {
      signal: new window.AbortController().signal,
    });
  } catch {
    const PatchedRequest = function Request(
      input: RequestInfo | URL,
      init?: RequestInit
    ) {
      if (init && 'signal' in init) {
        const { signal: _ignored, ...rest } = init;
        return new OriginalRequest(input, rest);
      }
      return new OriginalRequest(input, init);
    } as unknown as typeof globalThis.Request;
    PatchedRequest.prototype = OriginalRequest.prototype;
    globalThis.Request = PatchedRequest;
    window.Request = PatchedRequest;
  }
}

function createDefaultMatchMedia(query: string): MediaQueryList {
  return {
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  };
}

if (typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: createDefaultMatchMedia,
  });
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.documentElement.classList.remove('dark');
  document.documentElement.removeAttribute('data-theme');
  vi.restoreAllMocks();
});
