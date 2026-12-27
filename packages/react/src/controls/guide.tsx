import DOMPurify from 'dompurify';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Popup } from './popup';
import { AppMenu } from './menu';
import { hasPositionAnimation, placeCard, shadeRects, visibleTargetRect, type GuideRect as Rect } from '@shared/components/dialog/tour/tour-geometry';
import { isMobileViewport } from '@shared/foundation/viewport';
import { Icon, Indicator } from './ui';
import { useOverlay } from './overlay';
import type { ExplanationDialogConfig, TourDialogConfig, TourDialogStep } from './dialog';

function Content({html, className}: {html: string; className: string}) {
  return <div className={className} dangerouslySetInnerHTML={{__html: DOMPurify.sanitize(html, {USE_PROFILES:{html:true}})}}/>;
}

export default function Guide({dialog,zIndex}: {dialog: TourDialogConfig | ExplanationDialogConfig; zIndex?:number}) {
  if (!dialog.model.open) return null;
  if (dialog.mode === 'tour') return <Tour key={dialog.model.contextKey} {...dialog} zIndex={zIndex}/>;
  const {model, actions} = dialog;
  return <div data-ui="app-explanation-dialog">
    <Popup model={{...model.popup, onClose: actions.close}} zIndex={zIndex ?? model.zIndex}>
      {model.loading ? <div className="explanation-popup__loading-body"><Indicator kind="load-ring" state="loading"/>{model.loadingLabel}</div> :
        <div className="explanation-popup__body"><div className="explanation-popup__grid">
          {model.sections.map(section => <section key={section.id} className={'explanation-popup__item explanation-popup__item--' + section.layout}>
            <div className="explanation-popup__item-copy">
              <h3>{section.title}</h3>{section.blurb && <p>{section.blurb}</p>}
              <Content className="explanation-popup__html" html={section.html}/>
              {section.showIcon && <div className="explanation-popup__item-visual"><Icon name={section.icon}/></div>}
            </div>
          </section>)}
        </div></div>}
    </Popup>
  </div>;
}

type GuideOptions = TourDialogConfig['options'];
interface Step {
  field: TourDialogStep;
  target?: HTMLElement;
  trigger?: HTMLButtonElement;
  item: string;
  panel?: HTMLElement;
  repeated?: HTMLElement[];
}
interface Frame {
  id:string; targets:Rect[]; shades:Rect[]; card:Pick<Rect,'left'|'top'|'width'>; compact:boolean;
}

const surfaces = '.ui-popup,[data-guide-surface]';
const ownElements = '[data-ui="app-tour-dialog"],[data-tour-picker]';

function rendered(element: HTMLElement) {
  if (element.closest('[hidden],[inert],[aria-hidden="true"]')) return false;
  const {width,height} = element.getBoundingClientRect();
  return width > 0 && height > 0 && getComputedStyle(element).visibility !== 'hidden';
}

function surface({model,options}:TourDialogConfig) {
  if (options?.resolveSurface) return options.resolveSurface(model.contextKey,rendered);
  return Array.from(document.querySelectorAll<HTMLElement>('.ui-popup')).filter(rendered)
    .sort((a,b) => Number(getComputedStyle(a).zIndex) - Number(getComputedStyle(b).zIndex)).at(-1)
    ?? Array.from(document.querySelectorAll<HTMLElement>('[data-guide-surface]')).find(el =>
      el.dataset.guideSurface === model.contextKey && rendered(el))
    ?? document.querySelector<HTMLElement>('[data-guide-surface]');
}

function guideItems(trigger: HTMLButtonElement) {
  return (trigger.closest<HTMLElement>('[data-guide-menu-items]')?.dataset.guideMenuItems ??
    trigger.dataset.guideItems)?.split('\n');
}

function panelFor(trigger:HTMLButtonElement) {
  if (trigger.getAttribute('aria-expanded') !== 'true') return;
  const id = trigger.getAttribute('aria-controls');
  const panel = id ? document.getElementById(id) :
    trigger.closest('[data-guide-control],[data-ui="app-menu"]')?.querySelector<HTMLElement>('.app-menu__panel[role=menu]');
  return panel && rendered(panel) ? panel : undefined;
}

// A menu may be detached into a portal and the same guide ID may appear in
// several cards. Resolve ownership from the trigger, never from the last panel.
function available(root:HTMLElement, fields:TourDialogStep[], options:GuideOptions):Step[] {
  const elements = new Map<string,HTMLElement[]>();
  const triggers = new Map<string,HTMLButtonElement[]>();
  const selector = '[data-guide-field],[data-guide-item],[data-guide-control],[data-control-id],button[aria-haspopup=menu]';
  for (const element of root.querySelectorAll<HTMLElement>(selector)) {
    if (element.closest(ownElements)) continue;
    const {guideField,guideItem,guideControl,controlId} = element.dataset;
    for (const id of [guideField,guideItem,guideControl,controlId]) {
      if (id) elements.set(id,[...(elements.get(id) ?? []),element]);
    }
    if (!(element instanceof HTMLButtonElement) || element.disabled || element.getAttribute('aria-haspopup') !== 'menu') continue;
    const owner = element.closest<HTMLElement>('[data-guide-control]')?.dataset.guideControl;
    for (const id of new Set([owner,guideField?.replace(/:trigger$/,''),guideItem])) {
      if (id) triggers.set(id,[...(triggers.get(id) ?? []),element]);
    }
  }
  const steps:Step[] = [];
  for (const field of fields) {
    const custom = options?.resolveField?.(field,root,rendered);
    if (custom !== undefined) {
      if (custom && rendered(custom)) steps.push({field,target:custom,item:''});
      continue;
    }
    const matches = elements.get(field.id)?.filter(rendered) ?? [];
    const direct = matches[0];
    const separator = field.id.indexOf(':');
    const key = separator >= 0 ? field.id.slice(0,separator) : field.id;
    const triggerKey = triggers.has(key) ? key : key.split('-',1)[0];
    const item = field.id.endsWith(':trigger') || field.id === triggerKey ? '' :
      separator >= 0 ? field.id.slice(separator + 1) : field.id;
    const trigger = triggers.get(triggerKey)?.find(button => rendered(button) &&
      (!item || guideItems(button)?.includes(item) !== false));
    if (trigger) {
      const panel = panelFor(trigger);
      const target = item ? Array.from(panel?.querySelectorAll<HTMLElement>('[data-guide-item]') ?? [])
        .find(node => node.dataset.guideItem === item && rendered(node)) ?? direct : panel ?? trigger;
      steps.push({field,target,trigger,item,panel});
    } else if (direct) {
      const scope = direct.closest('[data-guide-repeat-scope]');
      const repeated = scope ? matches.filter(node => node.closest('[data-guide-repeat-scope]') === scope) : undefined;
      steps.push({field,target:direct,item:'',repeated});
    }
  }
  if (steps.every(step => step.field.id === 'close')) return [];
  const trailing = options?.trailingStepIds ?? ['close'];
  const anchor = (step:Step) => {
    const target = step.trigger ?? step.target!;
    return target.closest('[data-guide-order-group]') ?? target;
  };
  return steps.sort((left,right) => {
    const tail = trailing.indexOf(left.field.id) - trailing.indexOf(right.field.id);
    if (tail) return tail;
    const relation = anchor(left).compareDocumentPosition(anchor(right));
    if (relation & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (relation & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    if (left.trigger && left.trigger === right.trigger) {
      const ids = guideItems(left.trigger) ?? [];
      const order = ids.indexOf(left.item) - ids.indexOf(right.item);
      if (order) return order;
    }
    return left.field.order - right.field.order;
  });
}

function frameFor(step:Step, card:HTMLElement):Frame | undefined {
  const rects = (step.repeated ?? [step.target!]).map(visibleTargetRect).filter(rect => rect.width && rect.height);
  if (!rects.length) return;
  const left = Math.min(...rects.map(rect => rect.left));
  const top = Math.min(...rects.map(rect => rect.top));
  const bounds = new DOMRect(left,top,Math.max(...rects.map(rect => rect.right))-left,
    Math.max(...rects.map(rect => rect.bottom))-top);
  const targets = rects.map(rect => {
    const left = Math.max(0,rect.left-5), top = Math.max(0,rect.top-5);
    return {left,top,width:Math.min(innerWidth-left,rect.width+10),height:Math.min(innerHeight-top,rect.height+10)};
  });
  const width = Math.min(332,innerWidth-24);
  const compact = !!step.panel || (isMobileViewport() && innerHeight <= 600);
  const height = Math.min(card.getBoundingClientRect().height || (compact ? 204 : 248),innerHeight-24);
  const placement = placeCard(bounds,step.panel?.getBoundingClientRect() ?? null,width,height);
  return {id:step.field.id,targets,shades:shadeRects(targets),card:{...placement,width},compact};
}

function sameSteps(previous:Step[], next:Step[]) {
  return previous.length === next.length && previous.every((step,i) => {
    const other = next[i];
    return step.field === other.field && step.target === other.target && step.trigger === other.trigger &&
      step.panel === other.panel && step.repeated?.length === other.repeated?.length &&
      !step.repeated?.some((node,n) => node !== other.repeated?.[n]);
  });
}

function Tour({model,actions,options,zIndex = 24050}:TourDialogConfig & {zIndex?:number}) {
  const {labels,noGuide,loadError,loading} = model;
  const message = noGuide || loadError;
  const latest = useRef({mode:'tour' as const, model,actions,options});
  latest.current = {mode:'tour',model,actions,options};
  const card = useRef<HTMLElement>(null);
  const [steps,setSteps] = useState<Step[]>([]);
  const [index,setIndex] = useState(model.stepIndex);
  const initialIndex = useRef(model.stepIndex);
  const position = useRef({index,fieldId:'',surface:null as HTMLElement|null});
  const [frame,setFrame] = useState<Frame>();
  const [moving,setMoving] = useState(false);
  const [paused,setPaused] = useState(false);
  const acting = useRef(false);
  const expanded = useRef(new Set<HTMLElement>());
  const requested = useRef<string|null>(null);
  const selected = steps[index];
  const field = selected?.field;
  const interactive = !paused && !loading && !message;
  const ready = !!frame && frame.id === field?.id && !moving;
  const presented = !loading && (message || (!!frame && !paused));
  const {layer} = useOverlay(presented,actions.close,zIndex);

  function changeStep(index:number, entries:Step[]) {
    position.current.index = index;
    position.current.fieldId = entries[index].field.id;
    setIndex(index);
    latest.current.actions.stepChange(index);
  }
  function click(target:HTMLElement) {
    acting.current = true;
    try { target.click(); }
    finally { acting.current = false; }
  }

  useEffect(() => {
    if (!presented) return;
    latest.current.actions.visibleChange(true);
    return () => latest.current.actions.visibleChange(false);
  }, [presented]);

  useLayoutEffect(() => {
    if (!interactive) return;
    const complete = position.current;
    if (model.stepIndex !== initialIndex.current) {
      initialIndex.current = model.stepIndex;
      complete.index = model.stepIndex;
      complete.fieldId = '';
    }
    let disposed = false;
    let pending = false;
    function inspect() {
      pending = false;
      if (disposed) return;
      const config = latest.current;
      const root = surface(config);
      if (!root) return config.actions.empty();
      const disclosure = Array.from(root.querySelectorAll<HTMLElement>('[data-guide-activate-on-step="true"][aria-expanded="false"]'))
        .find(node => rendered(node) && !expanded.current.has(node) && !node.matches(':disabled,[aria-disabled=true]'));
      if (disclosure) {
        expanded.current.add(disclosure);
        click(disclosure);
        schedule();
        return;
      }
      const next = available(root,config.model.fields,config.options);
      if (!next.length) {
        setSteps(old => old.length ? [] : old);
        setFrame(undefined);
        config.actions.empty();
        return;
      }
      setSteps(old => sameSteps(old,next) ? old : next);
      const reset = !!complete.surface && complete.surface !== root;
      complete.surface = root;
      const request = config.options?.requestedStepId?.();
      if (!request) requested.current = null;
      const desired = request && requested.current !== request ? next.findIndex(step => step.field.id === request) : -1;
      const retained = next.findIndex(step => step.field.id === complete.fieldId);
      const nextIndex = desired >= 0 ? desired : reset ? 0 : retained >= 0 ? retained :
        Math.max(0,Math.min(Math.trunc(complete.index) || 0,next.length-1));
      if (request && desired >= 0) {
        requested.current = request;
        config.options?.onRequestedStepSelected?.(request);
      }
      if (nextIndex !== complete.index || desired >= 0) changeStep(nextIndex,next);
      else {
        complete.fieldId = next[nextIndex].field.id;
        setIndex(nextIndex);
      }
    }
    function schedule() {
      if (pending || disposed) return;
      pending = true;
      queueMicrotask(inspect);
    }
    const observer = new MutationObserver(records => {
      if (records.some(({target}) => !(target instanceof Element) || !target.closest(ownElements))) schedule();
    });
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,
      attributeFilter:['data-guide-items','data-guide-field','aria-expanded','aria-hidden','disabled','hidden','inert']});
    window.addEventListener('resize',schedule);
    inspect();
    return () => {
      disposed = true;
      observer.disconnect();
      window.removeEventListener('resize',schedule);
    };
  },[interactive,model.fields,model.stepIndex,options]);

  const owner = interactive ? selected?.trigger : undefined;
  // During layout cleanup React can suppress the fallback trigger's click.
  // Restore the old menu before previewing the next one, after the DOM commit.
  useEffect(() => {
    if (!owner) return;
    const wasOpen = owner.getAttribute('aria-expanded') === 'true';
    return () => {
      if (!owner.isConnected) return;
      if (owner.dispatchEvent(new CustomEvent('myscoutee:tour-menu',{bubbles:true,cancelable:true,detail:null})) &&
          !wasOpen && owner.getAttribute('aria-expanded') === 'true') click(owner);
    };
  },[owner]);
  useEffect(() => {
    if (!owner) return;
    const fallback = owner.dispatchEvent(new CustomEvent('myscoutee:tour-menu',{
      bubbles:true,cancelable:true,detail:{item:selected.item,layer:layer-1}
    }));
    if (fallback && owner.getAttribute('aria-expanded') !== 'true') click(owner);
  },[owner,selected?.item,layer]);

  useEffect(() => () => {
    for (const element of Array.from(expanded.current).reverse()) {
      if (element.isConnected && element.getAttribute('aria-expanded') === 'true') click(element);
    }
    expanded.current.clear();
  },[]);

  useEffect(() => {
    if (loading || message) return;
    let timer:ReturnType<typeof setTimeout>;
    function action(event:MouseEvent) {
      const node = event.target;
      const ignore = latest.current.options?.ignoreClickSelector;
      if (acting.current || !(node instanceof Element) || node.closest(ownElements) || (ignore && node.closest(ignore))) return;
      clearTimeout(timer);
      const previous = new Set(document.querySelectorAll(surfaces));
      setPaused(true);
      setFrame(undefined);
      timer = setTimeout(() => {
        const opened = Array.from(document.querySelectorAll<HTMLElement>(surfaces)).some(node => !previous.has(node) && rendered(node));
        if (opened) setPaused(false);
        else latest.current.actions.close();
      },60);
    }
    document.addEventListener('click',action,true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('click',action,true);
    };
  },[loading,message]);

  useLayoutEffect(() => {
    const target = selected?.target;
    if (!interactive || !target || !card.current) return;
    if (target.dataset.guideActivateOnStep === 'true' && target.dataset.guideActive !== 'true' &&
        !expanded.current.has(target) && !target.matches(':disabled,[aria-disabled=true]')) {
      expanded.current.add(target);
      click(target);
    }
    target.scrollIntoView?.({behavior:'instant',block:'nearest',inline:'nearest'});
    let previous = '';
    let request = 0;
    function measure() {
      request = 0;
      if (!card.current || !target?.isConnected) return;
      const next = frameFor(selected,card.current);
      if (!next) return;
      const signature = JSON.stringify(next);
      if (typeof window.requestAnimationFrame === 'function' && (signature !== previous || hasPositionAnimation(target))) {
        previous = signature;
        setMoving(true);
        request = requestAnimationFrame(measure);
        return;
      }
      setFrame(old => JSON.stringify(old) === signature ? old : next);
      setMoving(false);
    }
    function schedule() {
      if (request) return;
      if (typeof window.requestAnimationFrame === 'function') request = requestAnimationFrame(measure);
      else measure();
    }
    const observer = globalThis.ResizeObserver ? new ResizeObserver(schedule) : null;
    observer?.observe(card.current);
    observer?.observe(target);
    measure();
    window.addEventListener('resize',schedule);
    document.addEventListener('scroll',schedule,true);
    return () => {
      if (request) cancelAnimationFrame(request);
      observer?.disconnect();
      window.removeEventListener('resize',schedule);
      document.removeEventListener('scroll',schedule,true);
    };
  },[interactive,selected]);

  if (loading || paused || (!message && !field)) return null;
  const section = model.content?.sections.find(item => item.guideStepId === field?.id);
  const heading = message ? loadError ? labels.errorTitle : labels.heading : model.content?.title || labels.heading;
  const grouped = new Map<string,TourDialogStep[]>();
  for (const {field} of steps) grouped.set(field.group,[...(grouped.get(field.group) ?? []),field]);
  const last = index >= steps.length-1;
  return <div data-ui="app-tour-dialog">
    <div className="explanation-guide-overlay" style={{zIndex:layer}} role="dialog" aria-label={heading}>
      {(message || (moving && !frame) ? [undefined] : frame?.shades)?.map((rect,i) =>
        <button key={i} type="button" className="explanation-guide-overlay__shade" aria-label={labels.close} tabIndex={-1}
          style={{width:'100%',height:'100%',minWidth:0,minHeight:0,border:0,padding:0,borderRadius:0,...rect}}
          onClick={event => {event.stopPropagation(); actions.close();}}/>)}
      {!message && ready && frame?.targets.map((rect,i) =>
        <div key={i} className="explanation-guide-overlay__focus" style={rect}/>)}
      <section ref={card} className={'explanation-guide-overlay__card' +
        (message ? ' explanation-guide-overlay__card--center' : frame?.compact ? ' explanation-guide-overlay__card--compact' : '') +
        (noGuide ? ' explanation-guide-overlay__card--message' : '')}
        style={message ? undefined : {...frame?.card,width:frame?.card.width ?? 'min(332px, calc(100vw - 24px))',visibility:frame ? 'visible':'hidden'}}>
        <header className="explanation-guide-overlay__header">
          {message ? <h3>{heading}</h3> : <span className="explanation-guide-overlay__progress">{index+1} / {steps.length}</span>}
          <button type="button" className="explanation-guide-overlay__close" aria-label={labels.close} onClick={actions.close}><Icon name="close"/></button>
        </header>
        {message ? <p>{loadError ? labels.errorBody : labels.empty}</p> : <>
          <h3>{section?.title ?? field.label}</h3>
          {section ? <Content className="explanation-guide-overlay__body" html={section.contentHtml}/> : <p>{field.description}</p>}
          <div className="explanation-guide-overlay__controls">
            <AppMenu className="explanation-guide-overlay__previous" items={[{id:'previous',label:labels.back,icon:'arrow_back',
              disabled:!index,palette:'blue',layout:'action'}]} onItemSelect={() => changeStep(index-1,steps)}/>
            <AppMenu className="explanation-guide-overlay__step-picker" kind="select" title={labels.heading}
              trigger={{id:'guide-step-picker',icon:'format_list_numbered',label:field.label,ariaLabel:labels.heading,layout:'pill',palette:'violet'}}
              model={{layout:'tabs',density:'compact',groups:Array.from(grouped,([id,entries]) => ({
                id,label:model.groups?.[id]?.label ?? id.replace(/[-_:]+/g,' '),icon:model.groups?.[id]?.icon ?? 'info',
                items:entries.map(step => ({id:step.id,kind:'radio',label:step.label,description:step.description,
                  checked:field.id === step.id,closeOnSelect:true}))
              }))}}
              onItemSelect={({id}) => changeStep(steps.findIndex(step => step.field.id === id),steps)}/>
            <AppMenu className="explanation-guide-overlay__next" items={[{id:'next',label:last ? labels.done : labels.next,
              icon:last ? 'done':'arrow_forward',palette:'blue',layout:'action'}]}
              onItemSelect={() => last ? actions.close() : changeStep(index+1,steps)}/>
          </div>
        </>}
      </section>
    </div>
  </div>;
}
