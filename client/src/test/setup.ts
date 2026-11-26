import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';

type MediaChangeListener = (event: MediaQueryListEvent) => void;

let systemPrefersDark = false;
const mediaListeners = new Set<MediaChangeListener>();

export function setSystemDarkMode(isDark: boolean): void {
  systemPrefersDark = isDark;
  const event = {
    matches: isDark,
    media: '(prefers-color-scheme: dark)',
  } as MediaQueryListEvent;

  mediaListeners.forEach((listener) => listener(event));
}

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string): MediaQueryList => ({
    matches: query === '(prefers-color-scheme: dark)' ? systemPrefersDark : false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
      if (typeof listener === 'function') {
        mediaListeners.add(listener as MediaChangeListener);
      }
    },
    removeEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
      if (typeof listener === 'function') {
        mediaListeners.delete(listener as MediaChangeListener);
      }
    },
    dispatchEvent: () => true,
  }),
});

if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
}

beforeEach(() => {
  localStorage.clear();
  mediaListeners.clear();
  systemPrefersDark = false;
  document.title = '';

  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'color-scheme';
    document.head.appendChild(meta);
  }
  meta.content = 'light dark';
});

afterEach(() => {
  cleanup();
});
