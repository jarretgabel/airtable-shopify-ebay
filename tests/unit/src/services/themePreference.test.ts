import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyDeviceThemeToDocument, saveThemePreference } from '@/services/themePreference';

function mockSystemTheme(theme: 'light' | 'dark') {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-color-scheme: light)' ? theme === 'light' : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

describe('applyDeviceThemeToDocument', () => {
  afterEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    vi.unstubAllGlobals();
  });

  it('keeps the last theme used on this device for signed-out screens', () => {
    mockSystemTheme('dark');
    saveThemePreference('light');
    applyDeviceThemeToDocument();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('follows the system preference when no theme has been saved', () => {
    mockSystemTheme('light');
    applyDeviceThemeToDocument();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
