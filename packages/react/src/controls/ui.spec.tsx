import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { counterBadge, DeploymentBrand, Indicator, Prompt, UiProvider, useMobileViewport } from './ui';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function brand(productName: string, logoCharacterIndex: number | null, logoUrl = 'brand.png', ariaLabel?:string) {
  act(() => root.render(<UiProvider branding={{productName, homeLabel:'Home', logoUrl, logoCharacterIndex, revision:1}}>
    <DeploymentBrand ariaLabel={ariaLabel}/>
  </UiProvider>));
  return host.querySelector<HTMLElement>('[role="img"]')!;
}

it.each([0, null])('replaces only the initial character at logo index %s while retaining the accessible name', index => {
  const logo = brand('MyScoutee', index);
  expect(logo.textContent).toBe('yScoutee');
  expect(logo.getAttribute('aria-label')).toBe('MyScoutee');
  expect(logo.querySelector('img')?.alt).toBe('');
});

it('replaces a Unicode character at its code point position and keeps an explicit accessible name', () => {
  const logo = brand('A😀BC', 1, 'inline.png', 'Community');
  expect(logo.textContent).toBe('ABC');
  expect(logo.getAttribute('aria-label')).toBe('Community');
  expect(logo.querySelector('img')?.previousElementSibling?.textContent).toBe('A');
});

it.each([{index:-1,url:'logo.png'}, {index:0,url:'   '}])('shows the full text if branding disables the inline logo ($index)', ({index,url}) => {
  const logo = brand('Example',index,url);
  expect(logo.textContent).toBe('Example');
  expect(logo.querySelector('img')).toBeNull();
  expect(logo.classList.contains('deployment-brand--inline-logo')).toBe(false);
});

it('updates the visible and accessible names together on a live deployment change', () => {
  act(() => root.render(<DeploymentBrand/>));
  expect(host.childElementCount).toBe(0);
  const logo = brand('First',0);
  expect(brand('Second',1,'new.png')).toBe(logo);
  expect(logo.textContent).toBe('Scond');
  expect(logo.getAttribute('aria-label')).toBe('Second');
  expect(logo.querySelector('img')?.getAttribute('src')).toBe('new.png');
});

it.each([['surface','8'],['button','13']] as const)('resizes a %s action ring without adopting a collapsed rectangle', (shape, radius) => {
  let resize!: (width:number, height:number) => void;
  const disconnect = vi.fn();
  const observe = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    observe = observe;
    disconnect = disconnect;
    constructor(callback:ResizeObserverCallback) {
      resize = (width,height) => callback([{contentRect:new DOMRect(0,0,width,height)} as ResizeObserverEntry],this as unknown as ResizeObserver);
    }
  });
  act(() => root.render(<Indicator kind="action-ring" shape={shape} state="loading" position={0.25}/>));
  expect(observe).toHaveBeenCalledWith(host.firstElementChild);
  act(() => resize(90,30));
  const ring = host.querySelector('svg')!;
  expect(ring.getAttribute('viewBox')).toBe('0 0 90 30');
  expect(ring.querySelector('rect')?.getAttribute('rx')).toBe(radius);
  expect(ring.querySelector('rect:last-child')?.getAttribute('stroke-dashoffset')).toBe('75');
  act(() => resize(2,0));
  expect(ring.getAttribute('viewBox')).toBe('0 0 90 30');
  act(() => root.render(<Indicator kind="action-ring" shape="circle"/>));
  expect(disconnect).toHaveBeenCalledOnce();
});

it.each([[-0.1,'0'],[0.5,'0.5'],[1.2,'1'],[NaN,'0']] as const)('bounds a determinate pill progress value of %s', (position,scale) => {
  act(() => root.render(<Indicator kind="pill-bar" position={position}/>));
  expect(host.querySelector<HTMLElement>('.app-indicator__pill-bar-fill')!.style.transform).toBe('scaleX(' + scale + ')');
});

it('sends independent action and dismissal events and disables both while pending', () => {
  const save = vi.fn(), dismiss = vi.fn();
  const action = {label:'Save',busyLabel:'Saving',icon:'check'};
  const show = (busy:boolean) => act(() => root.render(<Prompt onAction={save} onDismiss={dismiss}
    model={{description:'Changes',action,busy,closeAriaLabel:'Cancel',icon:{kind:'image',src:'icon.png',alt:'Message'}}}/>));
  show(false);
  const [primary, close] = host.querySelectorAll('button');
  expect(host.querySelector('img')?.alt).toBe('Message');
  expect(close.getAttribute('aria-label')).toBe('Cancel');
  act(() => {primary.click(); close.click();});
  expect(save).toHaveBeenCalledExactlyOnceWith({action,sourceEvent:expect.any(MouseEvent)});
  expect(dismiss).toHaveBeenCalledExactlyOnceWith(expect.any(MouseEvent));
  show(true);
  expect(primary.textContent).toContain('Saving');
  act(() => {primary.click(); close.click();});
  expect(save).toHaveBeenCalledOnce();
  expect(dismiss).toHaveBeenCalledOnce();
});

it('omits empty prompts and hides the close action for a persistent notice', () => {
  act(() => root.render(<Prompt model={{title:'  '}}/>));
  expect(host.childElementCount).toBe(0);
  act(() => root.render(<Prompt model={{title:'Offline',dismissible:false,icon:{kind:'material', name:'cloud_off',ariaLabel:'Disconnected'}}}/>));
  expect(host.querySelector('section')?.getAttribute('aria-label')).toBe('Offline');
  expect(host.querySelector('.material-icons')?.getAttribute('aria-label')).toBe('Disconnected');
  expect(host.querySelector('button')).toBeNull();
});

it('shares a media query listener across rows and disconnects only after the last row leaves', () => {
  const media = { matches:false, addEventListener:vi.fn(), removeEventListener:vi.fn() };
  vi.stubGlobal('matchMedia', () => media);
  function Row() { return <span>{useMobileViewport() ? 'mobile' : 'desktop'}</span>; }
  act(() => root.render(<><Row/><Row/></>));
  expect(media.addEventListener).toHaveBeenCalledOnce();
  const changed = media.addEventListener.mock.calls[0][1];
  media.matches = true;
  act(() => changed());
  expect(host.textContent).toBe('mobilemobile');
  act(() => root.render(<Row/>));
  expect(media.removeEventListener).not.toHaveBeenCalled();
  act(() => root.render(null));
  expect(media.removeEventListener).toHaveBeenCalledExactlyOnceWith('change',changed);
});

it('uses a translated accessible name and decorative image for a description-only prompt', () => {
  act(() => root.render(<UiProvider translate={key => key === 'Prompt' ? 'Notice' : key}>
    <Prompt model={{description:'Connection restored',icon:{kind:'image',src:'/notice.png'}}}/>
  </UiProvider>));
  expect(host.querySelector('section')?.getAttribute('aria-label')).toBe('Notice');
  expect(host.querySelector('img')?.alt).toBe('');
  expect(host.querySelector('p')?.textContent).toBe('Connection restored');
});

it('bounds malformed counter inputs without losing zero or exceeding the configured threshold', () => {
  expect(counterBadge('unknown')).toBe('0');
  expect(counterBadge(-4)).toBe('0');
  expect(counterBadge(10,Number.NaN)).toBe('9+');
  expect(counterBadge(2.8,2.1)).toBe('2');
  expect(counterBadge(2,-1)).toBe('1+');
});

it.each([
  ['success','default','#2f8f5b','0'],
  ['error','accent','#d53644','0'],
  ['loading','success','#2f8f5b','50'],
  ['loading','accent','#2f6fd6','50']
] as const)('shows the right action-ring completion and color for %s with tone %s', (state,tone,stroke,offset) => {
  act(() => root.render(<Indicator kind="action-ring" state={state} tone={tone} position={0.5} durationMs={0}/>));
  const ring = host.querySelector('.app-indicator__action-ring-progress')!;
  expect(ring.getAttribute('stroke-dashoffset')).toBe(offset);
  expect(ring.getAttribute('stroke')).toBe(stroke);
  expect(host.querySelector<HTMLElement>('.app-indicator-host')!.style.getPropertyValue('--app-indicator-duration')).toBe('0ms');
});
