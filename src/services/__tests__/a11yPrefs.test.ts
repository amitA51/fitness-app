import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  A11Y_BOOTSTRAP_SCRIPT,
  A11Y_STORAGE_KEY,
  CLASS_RULES,
  DEFAULT_A11Y_PREFS,
  applyA11yPrefsToDocument,
  getA11yPrefs,
  isAnyA11yPrefActive,
  nextContrastMode,
  nextLineSpacingMode,
  nextTextSizePercent,
  resetA11yPrefs,
  setA11yPrefs,
  subscribeA11yPrefs,
  useA11yPrefs,
} from '../a11yPrefs';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = '';
  resetA11yPrefs();
});

describe('a11yPrefs store', () => {
  it('returns stable default preferences when storage is empty', () => {
    const first = getA11yPrefs();
    const second = getA11yPrefs();

    expect(first).toEqual(DEFAULT_A11Y_PREFS);
    expect(first).toBe(second);
    expect(isAnyA11yPrefActive(first)).toBe(false);
  });

  it('persists updates under sparkos_a11y_prefs_v1 and toggles HTML root classes', () => {
    setA11yPrefs({
      links: true,
      headings: true,
      contrast: 'high',
      textSize: 130,
      lineSpacing: '1.6',
      readableFont: true,
      reduceMotion: true,
    });

    const prefs = getA11yPrefs();
    expect(prefs).toEqual({
      version: 1,
      links: true,
      headings: true,
      contrast: 'high',
      textSize: 130,
      lineSpacing: '1.6',
      readableFont: true,
      reduceMotion: true,
    });
    expect(isAnyA11yPrefActive(prefs)).toBe(true);

    const stored = JSON.parse(localStorage.getItem(A11Y_STORAGE_KEY) ?? '{}');
    expect(stored).toEqual(prefs);

    const root = document.documentElement.classList;
    expect(root.contains('a11y-links')).toBe(true);
    expect(root.contains('a11y-headings')).toBe(true);
    expect(root.contains('a11y-contrast-high')).toBe(true);
    expect(root.contains('high-contrast')).toBe(true);
    expect(root.contains('a11y-contrast-invert')).toBe(false);
    expect(root.contains('a11y-contrast-mono')).toBe(false);
    expect(root.contains('a11y-text-130')).toBe(true);
    expect(root.contains('a11y-text-115')).toBe(false);
    expect(root.contains('a11y-text-150')).toBe(false);
    expect(root.contains('a11y-lines-16')).toBe(true);
    expect(root.contains('a11y-lines-20')).toBe(false);
    expect(root.contains('a11y-readable-font')).toBe(true);
    expect(root.contains('a11y-reduce-motion')).toBe(true);
    expect(root.contains('reduce-motion')).toBe(true);
  });

  it('switches contrast modes exclusively and keeps high-contrast synced', () => {
    setA11yPrefs({ contrast: 'high' });
    expect(document.documentElement.classList.contains('a11y-contrast-high')).toBe(true);
    expect(document.documentElement.classList.contains('high-contrast')).toBe(true);

    setA11yPrefs({ contrast: 'invert' });
    expect(document.documentElement.classList.contains('a11y-contrast-high')).toBe(false);
    expect(document.documentElement.classList.contains('high-contrast')).toBe(false);
    expect(document.documentElement.classList.contains('a11y-contrast-invert')).toBe(true);

    setA11yPrefs({ contrast: 'mono' });
    expect(document.documentElement.classList.contains('a11y-contrast-invert')).toBe(false);
    expect(document.documentElement.classList.contains('a11y-contrast-mono')).toBe(true);
  });

  it('clears storage and removes all a11y classes on reset', () => {
    setA11yPrefs({
      links: true,
      contrast: 'high',
      textSize: 150,
      lineSpacing: '2.0',
      reduceMotion: true,
    });

    resetA11yPrefs();

    expect(localStorage.getItem(A11Y_STORAGE_KEY)).toBeNull();
    expect(getA11yPrefs()).toEqual(DEFAULT_A11Y_PREFS);
    for (const [className] of CLASS_RULES) {
      expect(document.documentElement.classList.contains(className)).toBe(false);
    }
  });

  it('ignores corrupt JSON or mismatched schema versions safely', () => {
    localStorage.setItem(A11Y_STORAGE_KEY, '{not-json');
    expect(getA11yPrefs()).toEqual(DEFAULT_A11Y_PREFS);

    localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify({ version: 99, links: true }));
    expect(getA11yPrefs()).toEqual(DEFAULT_A11Y_PREFS);

    localStorage.setItem(
      A11Y_STORAGE_KEY,
      JSON.stringify({ version: 1, contrast: 'invalid', textSize: 999, lineSpacing: 'bad' })
    );
    expect(getA11yPrefs()).toEqual(DEFAULT_A11Y_PREFS);
  });

  it('notifies subscribers and updates useA11yPrefs reactively', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeA11yPrefs(listener);
    const { result } = renderHook(() => useA11yPrefs());

    expect(result.current.textSize).toBe(100);

    act(() => {
      setA11yPrefs({ textSize: 115 });
    });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(result.current.textSize).toBe(115);

    act(() => {
      resetA11yPrefs();
    });

    expect(listener).toHaveBeenCalledTimes(2);
    expect(result.current.textSize).toBe(100);
    unsubscribe();
  });

  it('cycles contrast, text size, and line spacing modes in order', () => {
    expect(nextContrastMode('off')).toBe('high');
    expect(nextContrastMode('high')).toBe('invert');
    expect(nextContrastMode('invert')).toBe('mono');
    expect(nextContrastMode('mono')).toBe('off');

    expect(nextTextSizePercent(100)).toBe(115);
    expect(nextTextSizePercent(115)).toBe(130);
    expect(nextTextSizePercent(130)).toBe(150);
    expect(nextTextSizePercent(150)).toBe(100);

    expect(nextLineSpacingMode('normal')).toBe('1.6');
    expect(nextLineSpacingMode('1.6')).toBe('2.0');
    expect(nextLineSpacingMode('2.0')).toBe('normal');
  });

  it('applies explicit prefs and keeps bootstrap script aligned', () => {
    applyA11yPrefsToDocument({
      ...DEFAULT_A11Y_PREFS,
      textSize: 150,
      lineSpacing: '2.0',
      readableFont: true,
    });

    expect(document.documentElement.classList.contains('a11y-text-150')).toBe(true);
    expect(document.documentElement.classList.contains('a11y-lines-20')).toBe(true);
    expect(document.documentElement.classList.contains('a11y-readable-font')).toBe(true);

    for (const [className] of CLASS_RULES) {
      expect(A11Y_BOOTSTRAP_SCRIPT).toContain(JSON.stringify(className));
    }
    expect(A11Y_BOOTSTRAP_SCRIPT).toContain(JSON.stringify(A11Y_STORAGE_KEY));
  });
});
