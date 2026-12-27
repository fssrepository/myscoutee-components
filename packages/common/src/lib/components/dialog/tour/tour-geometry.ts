// Both renderers clip highlights to their scrolling surface and position
// the guide relative to the owning panel, including detached menus.
export type GuideRect = { left: number; top: number; width: number; height: number };

export function visibleTargetRect(element: HTMLElement): DOMRect {
  const rect = element.getBoundingClientRect();
  let left = Math.max(0, rect.left), top = Math.max(0, rect.top);
  let right = Math.min(window.innerWidth, rect.right), bottom = Math.min(window.innerHeight, rect.bottom);
  // A fixed target itself also escapes its trigger's scrolling ancestors.
  for (let parent = getComputedStyle(element).position === 'fixed' ? null : element.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    const bounds = parent.getBoundingClientRect();
    if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) {
      left = Math.max(left, bounds.left); right = Math.min(right, bounds.right);
    }
    if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) {
      top = Math.max(top, bounds.top); bottom = Math.min(bottom, bounds.bottom);
    }
    // Our fixed menu panels belong to the viewport. The accordion/list that
    // owns their trigger does not clip their contents, only the panel does.
    if (style.position === 'fixed') break;
  }
  return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
}

export function placeCard(target: DOMRect, panel: DOMRect | null, width: number, height: number): { left: number; top: number } {
  const gap = 12;
  const margin = 12;
  const clampLeft = (value: number) => Math.max(margin, Math.min(value, window.innerWidth - width - margin));
  const clampTop = (value: number) => Math.max(margin, Math.min(value, window.innerHeight - height - margin));
  const anchor = panel ?? target;
  const candidates = [
    { left: anchor.right + gap, top: clampTop(target.top) },
    { left: anchor.left - width - gap, top: clampTop(target.top) },
    { left: clampLeft(target.left), top: anchor.top - height - gap },
    { left: clampLeft(target.left), top: anchor.bottom + gap }
  ];
  for (const candidate of candidates) {
    const card = { left: candidate.left, top: candidate.top, right: candidate.left + width, bottom: candidate.top + height };
    if (card.left >= margin && card.right <= window.innerWidth - margin && card.top >= margin && card.bottom <= window.innerHeight - margin
      && (card.right <= anchor.left || card.left >= anchor.right || card.bottom <= anchor.top || card.top >= anchor.bottom)) return candidate;
  }
  const freeAbove = anchor.top - margin;
  const freeBelow = window.innerHeight - anchor.bottom - margin;
  return freeAbove >= freeBelow
    ? { left: clampLeft(target.left), top: Math.max(margin, anchor.top - height - gap) }
    : { left: clampLeft(target.left), top: clampTop(anchor.bottom + gap) };
}

export function hasPositionAnimation(element: HTMLElement): boolean {
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    if ((node.getAnimations?.() ?? []).some(animation => {
      const effect = animation.effect;
      return (animation.playState === 'running' || animation.pending)
        && typeof KeyframeEffect === 'function' && effect instanceof KeyframeEffect && Number.isFinite(effect.getComputedTiming().endTime)
        && effect.getKeyframes().some(frame => Object.keys(frame).some(key =>
          /^(transform|translate|scale|rotate|top|right|bottom|left|width|height|margin|padding|fontSize|lineHeight)/.test(key)));
    })) return true;
  }
  return false;
}

export function shadeRects(targets: GuideRect[]): GuideRect[] {
  let shaded: GuideRect[] = [{ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }];
  for (const target of targets) {
    shaded = shaded.flatMap(area => {
      const left = Math.max(area.left, target.left), top = Math.max(area.top, target.top);
      const right = Math.min(area.left + area.width, target.left + target.width);
      const bottom = Math.min(area.top + area.height, target.top + target.height);
      if (right <= left || bottom <= top) return [area];
      return [
        { left: area.left, top: area.top, width: area.width, height: top - area.top },
        { left: area.left, top, width: left - area.left, height: bottom - top },
        { left: right, top, width: area.left + area.width - right, height: bottom - top },
        { left: area.left, top: bottom, width: area.width, height: area.top + area.height - bottom }
      ].filter(rect => rect.width > 0 && rect.height > 0);
    });
  }
  return shaded;
}
