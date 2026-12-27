import { appMenuAlignment, appMenuAncestorBounds, appMenuListHeight, appMenuListWidth, appMenuOpensUp, appMenuViewport } from './menu-layout';

describe('shared menu ancestor bounds', () => {
  afterEach(() => document.body.replaceChildren());

  it('uses the nearest accepted ancestor and intersects it with the viewport', () => {
    const outer = document.createElement('div'), inner = document.createElement('div');
    document.body.append(outer); outer.append(inner);
    vi.spyOn(outer, 'getBoundingClientRect').mockReturnValue({ left: -10, top: 30, right: 700, bottom: 900 } as DOMRect);
    vi.spyOn(inner, 'getBoundingClientRect').mockReturnValue({ left: 50, top: -5, right: 450, bottom: 600 } as DOMRect);
    const viewport = { left: 0, top: 0, right: 400, bottom: 800 };
    expect(appMenuAncestorBounds(inner, viewport, element => element === inner))
      .toEqual({ left: 50, top: 0, right: 400, bottom: 600 });
    expect(appMenuAncestorBounds(inner, viewport, element => element === outer))
      .toEqual({ left: 0, top: 30, right: 400, bottom: 800 });
    expect(appMenuAncestorBounds(inner, viewport, () => false)).toBe(viewport);
  });
});

describe('menu layout shared by inline and dispatched panels', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses the available space within the panel, including the margin', () => {
    const bounds = { left: 100, top: 50, right: 600, bottom: 450 };
    const rect = { left: 550, top: 350, right: 590, bottom: 400 };
    expect(appMenuOpensUp(rect, bounds, 42)).toBe(false);
    expect(appMenuOpensUp(rect, bounds, 43)).toBe(true);
    expect(appMenuAlignment(rect, bounds, 196)).toBe('end');
    expect(appMenuAlignment({ ...rect, left: 110, right: 135 }, bounds, 196)).toBe('start');
  });

  it('sizes labels, branches and titles using the same limits', () => {
    expect(appMenuListWidth([])).toBe(196);
    expect(appMenuListWidth([{ id: 'a', description: () => 'x'.repeat(20) }])).toBe(236);
    expect(appMenuListWidth([{ id: 'b', label: 'x'.repeat(80) }])).toBe(448);
    expect(appMenuListHeight(2, true, true)).toBe(170);
    expect(appMenuListHeight(12, false, false)).toBe(448);
  });

  it('keeps the default viewport without a browser', () => {
    vi.stubGlobal('window', undefined);
    expect(appMenuViewport()).toEqual({ left: 0, top: 0, right: 212, bottom: 720 });
  });
});

it('uses document dimensions when window dimensions are unavailable', () => {
  vi.stubGlobal('innerWidth', 0);
  vi.stubGlobal('innerHeight', 0);
  try {
    expect(appMenuViewport()).toMatchObject({
      right: document.documentElement.clientWidth, bottom: document.documentElement.clientHeight
    });
  } finally { vi.unstubAllGlobals(); }
});
