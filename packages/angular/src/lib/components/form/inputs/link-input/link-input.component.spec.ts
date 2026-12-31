import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { AppMenuComponent } from '../../../menu/index';
import type { LinkInputConfig } from './link-input.component';

import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components';
import { LinkInputComponent } from '@fssrepository/myscoutee-components';

describe('LinkInputComponent', () => {
  beforeEach(() => {
    // JSDOM has no matchMedia; preserve the component's configured viewport boundary.
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: window.innerWidth <= Number(query.match(/max-width: (\d+)px/)?.[1] ?? 0),
      media: query, addEventListener() {}, removeEventListener() {}
    }));
    TestBed.configureTestingModule({
      imports: [LinkInputComponent],
      providers: [{
        provide: UI_TRANSLATIONS,
        useValue: {
          revision: () => 0,
          translate: (value: string | null | undefined) => value ?? ''
        }
      }]
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  it('renders a positive configured maxlength on the URL input', () => {
    const fixture = TestBed.createComponent(LinkInputComponent);
    fixture.componentRef.setInput('config', {
      label: 'Website',
      maxLength: 2048
    });
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    expect(input.getAttribute('maxlength')).toBe('2048');
    expect(input.maxLength).toBe(2048);
  });

  async function setup(config: LinkInputConfig = {}, value = '') {
    const fixture = TestBed.createComponent(LinkInputComponent);
    fixture.componentRef.setInput('config', config);
    const input = fixture.componentInstance;
    const change = vi.fn(), touched = vi.fn();
    input.registerOnChange(change);
    input.registerOnTouched(touched);
    input.writeValue(value);
    async function render() {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }
    await render();
    const field = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    const menu = fixture.debugElement.query(By.directive(AppMenuComponent)).componentInstance as AppMenuComponent;
    const paste = (text?: string) => {
      const event = Object.assign(new Event('paste', { bubbles: true, cancelable: true }),
        { clipboardData: text === undefined ? null : { getData: () => text } });
      field.dispatchEvent(event);
      return event;
    };
    const type = (text: string) => {
      field.value = text;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    };
    function action(id: string) {
      const fullId = 'link-input-' + id;
      const item = menu.items.flatMap(option => [option, ...(option.items ?? [])]).find(option => option.id === fullId);
      expect(item, fullId).toBeDefined();
      menu.itemSelect.emit({ id: fullId, item: item!, context: item!.context, sourceEvent: new MouseEvent('click') });
    }
    return { fixture, input, field, menu, render, change, touched, type, paste, action };
  }

  it('renders labels, required state and a trimmed model value without emitting it, then normalizes on blur', async () => {
    const { fixture, input, field, type, change, touched, render } = await setup({
      label: '  Portfolio ', placeholder: ' Your site ', required: true, maxLength: 23.9
    }, ' original.org ');
    expect(field.placeholder).toBe('Your site');
    expect(field.required).toBe(true);
    expect(field.maxLength).toBe(23);
    expect(field.value).toBe('original.org');
    expect(fixture.nativeElement.querySelector('.link-input__label').textContent).toContain('Portfolio');
    expect(fixture.nativeElement.querySelector('.link-input__required')).not.toBeNull();
    expect(change).not.toHaveBeenCalled();
    type('Example.org/Docs');
    expect(change).toHaveBeenLastCalledWith('Example.org/Docs');
    field.dispatchEvent(new Event('blur'));
    await render();
    expect(touched).toHaveBeenCalledOnce();
    expect(change).toHaveBeenLastCalledWith('https://example.org/Docs');
    expect(field.value).toBe('https://example.org/Docs');
    input.writeValue(null);
    await render();
    expect(field.value).toBe('');
    expect(change).toHaveBeenCalledTimes(2);
  });

  it.each([0, -1, NaN, Infinity])('omits invalid maxLength=%s and uses default label and placeholder', async maxLength => {
    const { fixture, field, menu } = await setup({ maxLength });
    expect(field.hasAttribute('maxlength')).toBe(false);
    expect(field.placeholder).toBe('https://...');
    expect(fixture.nativeElement.querySelector('.link-input__label').textContent).toContain('source.link');
    expect(menu.items).toMatchObject([
      { id: 'link-input-paste', disabled: false }, { id: 'link-input-open', disabled: true },
      { id: 'link-input-delete', disabled: true }
    ]);
  });

  it('does not consume empty paste events and normalizes typed or pasted HTTP links', async () => {
    const { field, paste, change, render } = await setup({}, 'original.org');
    expect(paste().defaultPrevented).toBe(false);
    expect(paste('  ').defaultPrevented).toBe(false);
    expect(change).not.toHaveBeenCalled();
    expect(paste('  Other.org/about me  ').defaultPrevented).toBe(true);
    await render();
    expect(field.value).toBe('https://other.org/about%20me');
    expect(change).toHaveBeenCalledExactlyOnceWith(field.value);
    expect(paste(' http://EXAMPLE.org ').defaultPrevented).toBe(true);
    expect(change).toHaveBeenLastCalledWith('http://example.org/');
  });

  it('deduplicates equivalent locations, skips non-HTTP options and marks the selected accessible item', async () => {
    const { menu, action, field, change, touched, render } = await setup({
      availableUrls: ['example.org', 'https://EXAMPLE.org/', 'ftp://files.test',
        { url: 'next.org', label: ' Next ', description: ' Go there ' }, { url: 'locked.org', disabled: true }],
      availableUrlsAriaLabel: ' Saved sites ', openAriaLabel: ' Launch ', pasteAriaLabel: ' Paste ', deleteAriaLabel: ' Clear '
    }, 'example.org');
    expect(menu.items).toMatchObject([
      { id: 'link-input-select', ariaLabel: 'Saved sites', items: [
        { label: 'https://example.org/', description: 'https://example.org/', active: true, checked: true },
        { label: 'Next', description: 'Go there', active: false, checked: false },
        { label: 'https://locked.org/', disabled: true }
      ] },
      { ariaLabel: 'Paste' }, { ariaLabel: 'Launch' }, { ariaLabel: 'Clear' }
    ]);
    action('url-1');
    await render();
    expect(change).toHaveBeenCalledExactlyOnceWith('https://next.org/');
    expect(field.value).toBe('https://next.org/');
    expect(menu.items[0].items?.[1].checked).toBe(true);
    action('delete');
    await render();
    expect(change).toHaveBeenLastCalledWith('');
    expect(field.value).toBe('');
    expect(touched).toHaveBeenCalledTimes(2);
  });

  it('opens a normalized read-only link while hiding modification actions and refuses an invalid URL', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { fixture, menu, field, action, paste, change, input, touched, render } = await setup({ availableUrls: ['choice.org'] }, 'example.org');
    fixture.componentRef.setInput('readOnly', true);
    await render();
    expect(field.readOnly).toBe(true);
    expect(menu.items).toMatchObject([{ id: 'link-input-open', disabled: false }]);
    action('open');
    expect(open).toHaveBeenCalledExactlyOnceWith('https://example.org/', '_blank', 'noopener,noreferrer');
    expect(paste('other.org').defaultPrevented).toBe(false);
    field.dispatchEvent(new Event('blur'));
    expect(touched).toHaveBeenCalledTimes(2);
    input.writeValue('ftp://invalid.org');
    await render();
    expect(menu.items[0].disabled).toBe(true);
    action('open');
    expect(open).toHaveBeenCalledOnce();
    expect(change).not.toHaveBeenCalled();
  });

  it('allows the select and paste actions in text-read-only mode but ignores direct editing and native paste', async () => {
    const { fixture, field, type, action, paste, change, render } = await setup({ availableUrls: ['selected.org'] });
    fixture.componentRef.setInput('textReadOnly', true);
    await render();
    expect(field.readOnly).toBe(true);
    type('manual.org');
    expect(paste('manual.org').defaultPrevented).toBe(false);
    expect(change).not.toHaveBeenCalled();
    action('url-0');
    expect(change).toHaveBeenLastCalledWith('https://selected.org/');
    vi.stubGlobal('navigator', { clipboard: { readText: async () => 'clipboard.org' } });
    action('paste');
    await render();
    expect(change).toHaveBeenLastCalledWith('https://clipboard.org/');
  });

  it('retains explicit disabled state through a form reset and blocks pending menu actions', async () => {
    const { fixture, input, menu, field, action, paste, change, render } = await setup({ availableUrls: ['other.org'] }, 'unchanged.org');
    input.setDisabledState(true);
    input.setDisabledState(true);
    fixture.componentRef.setInput('disabled', true);
    input.setDisabledState(false);
    await render();
    expect(field.disabled).toBe(true);
    expect(menu.items.every(item => item.disabled)).toBe(true);
    const readText = vi.fn();
    vi.stubGlobal('navigator', { clipboard: { readText } });
    action('paste');
    action('delete');
    action('url-0');
    expect(readText).not.toHaveBeenCalled();
    expect(paste('replacement.org').defaultPrevented).toBe(false);
    expect(change).not.toHaveBeenCalled();
    fixture.componentRef.setInput('disabled', false);
    await render();
    expect(field.disabled).toBe(false);
    expect(field.value).toBe('unchanged.org');
  });

  it('asks Android only on Paste, ignores other fields and preserves the link on cancellation', async () => {
    const bridge = Object.assign(new EventTarget(), { postMessage: vi.fn() });
    const readText = vi.fn();
    vi.stubGlobal('navigator', { userAgent: 'Android', clipboard: { readText } });
    vi.stubGlobal('MyScouteeClipboard', bridge);
    const { action, field, change, render } = await setup({}, 'original.org');
    expect(bridge.postMessage).not.toHaveBeenCalled();
    const reply = (data: string) => bridge.dispatchEvent(new MessageEvent('message', { data }));
    action('paste');
    reply('unrelated:ignored.org');
    reply(bridge.postMessage.mock.calls[0][0]);
    await render();
    expect(field.value).toBe('original.org');
    expect(change).not.toHaveBeenCalled();
    action('paste');
    reply(bridge.postMessage.mock.calls[1][0] + ':https://pasted.org/path');
    await render();
    expect(change).toHaveBeenCalledExactlyOnceWith('https://pasted.org/path');
    expect(readText).not.toHaveBeenCalled();
  });

  it('shows the permission hint for an unavailable or rejected clipboard and clears it after a successful retry', async () => {
    const { fixture, action, change, render } = await setup();
    vi.stubGlobal('navigator', {});
    action('paste');
    await render();
    const alert = () => fixture.nativeElement.querySelector('[role=alert]');
    expect(alert()?.textContent).toBe('clipboard.paste.permission.help');
    const readText = vi.fn().mockRejectedValueOnce(new Error('Blocked')).mockResolvedValueOnce('new.org');
    vi.stubGlobal('navigator', { clipboard: { readText } });
    action('paste');
    await render();
    expect(alert()?.textContent).toBe('clipboard.paste.permission.help');
    expect(change).not.toHaveBeenCalled();
    action('paste');
    await render();
    expect(alert()).toBeNull();
    expect(change).toHaveBeenCalledExactlyOnceWith('https://new.org/');
  });

  it.each(['model', 'typing', 'newer paste'])('never overwrites a newer link from %s with a late clipboard result', async update => {
    const { input, action, type, change, field, render } = await setup();
    let finish!: (url: string) => void;
    const readText = vi.fn().mockReturnValueOnce(new Promise<string>(resolve => { finish = resolve; })).mockResolvedValue('newer.org');
    vi.stubGlobal('navigator', { clipboard: { readText } });
    action('paste');
    if (update === 'model') input.writeValue('newer.org');
    if (update === 'typing') type('newer.org');
    if (update === 'newer paste') action('paste');
    await render();
    finish('stale.org');
    await render();
    expect(change).not.toHaveBeenCalledWith('https://stale.org/');
    expect(field.value).toBe(update === 'newer paste' ? 'https://newer.org/' : 'newer.org');
  });

  it('retains the trimmed invalid draft for correction on blur and never opens it', async () => {
    const { type, field, change, render, action } = await setup();
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    type('  https://[bad  ');
    field.dispatchEvent(new Event('blur'));
    await render();
    expect(field.value).toBe('https://[bad');
    expect(change).toHaveBeenLastCalledWith('https://[bad');
    action('open');
    expect(open).not.toHaveBeenCalled();
    type('example.org');
    field.dispatchEvent(new Event('blur'));
    await render();
    expect(change).toHaveBeenLastCalledWith('https://example.org/');
  });

  it.each(['new draft', 'readOnly', 'disabled'])('discards a late clipboard denial following %s', async mode => {
    const { fixture, action, field, change, render, type } = await setup({}, 'original.org');
    let deny!: (error: Error) => void;
    const pending = new Promise<string>((_, reject) => { deny = reject; });
    vi.stubGlobal('navigator', { clipboard: { readText: () => pending } });
    action('paste');
    if (mode === 'new draft') type('updated.org');
    else fixture.componentRef.setInput(mode, true);
    await render();
    deny(new Error('Permission denied'));
    await render();
    expect(fixture.nativeElement.querySelector('[role=alert]')).toBeNull();
    expect(field.value).toBe(mode === 'new draft' ? 'updated.org' : 'original.org');
    expect(change).toHaveBeenCalledTimes(mode === 'new draft' ? 1 : 0);
  });

  it('keeps the existing link when a menu emits an unrelated action', async () => {
    const { menu, change, touched, field, render } = await setup({}, 'original.org');
    menu.itemSelect.emit({ id: 'help', item: { id: 'help' }, sourceEvent: new MouseEvent('click') });
    await render();
    expect(touched).toHaveBeenCalledOnce();
    expect(change).not.toHaveBeenCalled();
    expect(field.value).toBe('original.org');
  });

  it('updates standalone link actions on blur without an outer form control', async () => {
    const fixture = TestBed.createComponent(LinkInputComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const field = host.querySelector('input')!;
    field.value = '  https://example.test/guide  ';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(field.value).toBe('https://example.test/guide');
    expect(host.querySelector<HTMLButtonElement>('[data-guide-item="link-input-open"]')?.disabled).toBe(false);
  });
});
