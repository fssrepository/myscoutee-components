export type IndicatorKind = 'bar' | 'pill-bar' | 'load-ring' | 'action-ring' | 'spinner-ring';

export type IndicatorPlacement = 'edge' | 'inline';

export type IndicatorShape = 'circle' | 'button' | 'surface';

export type IndicatorSize = 'sm' | 'md';

export type IndicatorState = 'idle' | 'scrolling' | 'loading' | 'loading-overdue' | 'error' | 'success' | 'inactive';

export type IndicatorTone = 'default' | 'chat' | 'accent' | 'danger' | 'success' | 'bright';

export interface IndicatorBarConfig {
  position?: number;
  state?: IndicatorState;
  tone?: IndicatorTone;
  placement?: IndicatorPlacement;
}
