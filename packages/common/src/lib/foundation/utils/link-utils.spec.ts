import { describe, expect, it, vi } from 'vitest';
import { UiLinkUtils } from './link-utils';

describe('external links', () => {
  it('normalizes web hosts and rejects unsupported protocols and malformed input', () => {
    expect(UiLinkUtils.normalizeHttpUrl(' example.org/a b ')).toBe('https://example.org/a%20b');
    expect(UiLinkUtils.normalizeHttpUrl('http://localhost:9000/path')).toBe('http://localhost:9000/path');
    for (const url of [null, undefined, '  ', 'http://', 'https://?missing', 'https://#fragment',
      'file:///path', 'ftp://example.org', 'https://[bad']) {
      expect(UiLinkUtils.normalizeHttpUrl(url)).toBe('');
    }
  });

  it('skips blank destinations and isolates the opened window', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    try {
      UiLinkUtils.openExternalUrl('   ');
      UiLinkUtils.openExternalUrl(undefined);
      UiLinkUtils.openExternalUrl(null);
      UiLinkUtils.openExternalUrl(' https://example.org ');
      expect(open).toHaveBeenCalledExactlyOnceWith('https://example.org', '_blank', 'noopener,noreferrer');
    } finally { open.mockRestore(); }
  });
});
