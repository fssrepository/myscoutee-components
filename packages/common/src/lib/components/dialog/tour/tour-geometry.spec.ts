import { afterEach, describe, expect, it, vi } from 'vitest';
import { placeCard, visibleTargetRect } from './tour-geometry';

describe('guide geometry', () => {
  afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren(); });

  it('clips each axis only at the corresponding scrolling ancestor', () => {
    const panel = document.createElement('div'), row = document.createElement('div'), target = document.createElement('button');
    panel.style.overflowX = 'hidden';
    row.style.overflowY = 'scroll';
    panel.getBoundingClientRect = () => new DOMRect(30, 60, 90, 12);
    row.getBoundingClientRect = () => new DOMRect(50, 20, 10, 70);
    target.getBoundingClientRect = () => new DOMRect(10, 10, 160, 130);
    panel.append(row);
    row.append(target);
    document.body.append(panel);
    expect(visibleTargetRect(target)).toMatchObject({ left: 30, top: 20, width: 90, height: 70 });
    target.style.position = 'fixed';
    expect(visibleTargetRect(target)).toMatchObject({ left: 10, top: 10, width: 160, height: 130 });
  });

  it.each([[100, 12], [20, 108]])('uses the larger remaining area when the panel starts at %i', (top, expected) => {
    vi.stubGlobal('innerWidth', 320);
    vi.stubGlobal('innerHeight', 300);
    const panel = new DOMRect(12, top, 296, 175);
    expect(placeCard(new DOMRect(280, 150, 20, 20), panel, 220, 180)).toEqual({ left: 88, top: expected });
  });
});
