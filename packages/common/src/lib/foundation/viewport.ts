const MOBILE_MAX_WIDTH = 760;
export const MOBILE_VIEWPORT_QUERY = `(max-width: ${MOBILE_MAX_WIDTH}px)`;

export function isMobileViewport(width = globalThis.innerWidth): boolean {
  return width <= MOBILE_MAX_WIDTH;
}
