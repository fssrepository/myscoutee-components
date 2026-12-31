import { TestBed } from '@angular/core/testing';
import { AppMenuComponent, UI_TRANSLATIONS } from '@fssrepository/myscoutee-components';
import { AppMenuDispatcher } from './menu-dispatcher.service';
import { OverlayNavigationStore } from '../../stores/overlay/overlay-navigation.store';

type MenuInputs = Partial<Pick<AppMenuComponent,
  'items' | 'trigger' | 'kind' | 'model' | 'open' | 'panelMode' | 'layout' | 'closeOnSelect' | 'filterable'>>;

function renderMenu(inputs: MenuInputs, control?: { value: unknown }) {
  const fixture = TestBed.createComponent(AppMenuComponent);
  const component = fixture.componentInstance;
  const host = fixture.nativeElement as HTMLElement;
  const select = vi.fn(), open = vi.fn(), change = vi.fn(), touch = vi.fn();
  component.itemSelect.subscribe(select);
  component.openChange.subscribe(open);
  if (control) {
    component.registerOnChange(change);
    component.registerOnTouched(touch);
    component.writeValue(control.value);
  }
  for (const [name, value] of Object.entries({ kind: 'select', open: true, ...inputs })) {
    if (name !== 'open') fixture.componentRef.setInput(name, value);
  }
  fixture.componentRef.setInput('open', inputs.open ?? true);
  fixture.detectChanges();

  function element(selector: string): HTMLButtonElement {
    const button = host.querySelector<HTMLButtonElement>(selector);
    if (!button) throw new Error('Missing menu element ' + selector);
    return button;
  }
  function click(selector: string) {
    element(selector).click();
    fixture.detectChanges();
  }
  function choose(id: string) { click('[data-guide-item="' + id + '"]'); }
  function filter(text: string) {
    const input = host.querySelector<HTMLInputElement>('.app-menu__tabs-filter input')!;
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }
  return { fixture, component, host, select, open, change, touch, element, click, choose, filter };
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: window.innerWidth <= Number(media.match(/max-width: (\d+)px/)?.[1] ?? 0),
    media, addEventListener() {}, removeEventListener() {}
  }));
  TestBed.configureTestingModule({
    imports: [AppMenuComponent],
    providers: [{ provide: UI_TRANSLATIONS, useValue: {
      revision: () => 0,
      translate: (key: string) => key ?? '',
      translateParams: (key: string, values: { count: number }) => key + ' ' + values.count
    } }]
  });
});

afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Menu form selection and removal', () => {
  it('keeps keyed multi-selection immutable and re-enables unselected options after removal', () => {
    const value = [{ id: 'one', name: 'previous' }, { id: 'two' }];
    const menu = renderMenu({
      closeOnSelect: false,
      model: { valueKey: 'id', maxSelected: 2 },
      items: [
        { id: 'one', label: 'One', kind: 'checkbox', value: { id: 'one', name: 'new' }, removable: true },
        { id: 'two', label: 'Two', kind: 'checkbox', value: { id: 'two' } },
        { id: 'three', label: 'Three', kind: 'checkbox', value: { id: 'three' } }
      ]
    }, { value });
    expect(menu.element('[data-guide-item="three"]').disabled).toBe(true);
    expect(menu.element('.app-menu__item-remove').getAttribute('aria-label')).toBe('Remove One');
    menu.click('.app-menu__item-remove');
    expect(menu.select).toHaveBeenLastCalledWith(expect.objectContaining({
      action: 'remove', id: 'one', controlValue: [{ id: 'two' }]
    }));
    expect(menu.element('[data-guide-item="three"]').disabled).toBe(false);
    menu.choose('three');
    expect(menu.change).toHaveBeenLastCalledWith([{ id: 'two' }, { id: 'three' }]);
    expect(menu.touch).toHaveBeenCalledTimes(2);
    expect(value).toEqual([{ id: 'one', name: 'previous' }, { id: 'two' }]);
    expect(menu.component.open).toBe(true);
  });

  it('replaces and deselects a single checkbox while preserving array semantics', () => {
    const menu = renderMenu({
      closeOnSelect: false, model: { maxSelected: 1 },
      items: [
        { id: 'a', label: 'A', kind: 'checkbox' },
        { id: 'b', label: 'B', kind: 'toggle' }
      ]
    }, { value: ['a'] });
    menu.choose('b');
    expect(menu.change).toHaveBeenLastCalledWith(['b']);
    menu.choose('b');
    expect(menu.change).toHaveBeenLastCalledWith([]);
    menu.choose('a');
    expect(menu.select).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'select', controlValue: ['a'] }));
  });

  it('supports empty and scalar initial values and only propagates an actual change', () => {
    const menu = renderMenu({
      closeOnSelect: false,
      items: [
        { id: 'one', kind: 'checkbox', label: 'One' },
        { id: 'two', kind: 'checkbox', label: 'Two' },
        { id: 'reset', kind: 'radio', value: 0, label: 'Reset' }
      ]
    }, { value: null });
    menu.choose('one');
    expect(menu.change).toHaveBeenLastCalledWith(['one']);
    menu.component.writeValue('one');
    menu.fixture.detectChanges();
    menu.choose('two');
    expect(menu.change).toHaveBeenLastCalledWith(['one', 'two']);
    menu.choose('one');
    expect(menu.change).toHaveBeenLastCalledWith(['two']);
    menu.choose('reset');
    menu.choose('reset');
    expect(menu.change).toHaveBeenCalledTimes(4);
    expect(menu.change).toHaveBeenLastCalledWith(0);
    expect(menu.touch).toHaveBeenCalledTimes(5);
  });

  it('keeps an unrelated scalar selection and clears it only when its own row is removed', () => {
    const menu = renderMenu({
      items: [{ id: 'row', label: 'Row', removable: true, removeIcon: 'delete', removeAriaLabel: 'Forget row' }]
    }, { value: 'other' });
    const remove = menu.element('.app-menu__item-remove');
    expect(remove.getAttribute('aria-label')).toBe('Forget row');
    expect(remove.textContent).toContain('delete');
    menu.click('.app-menu__item-remove');
    expect(menu.change).not.toHaveBeenCalled();
    expect(menu.select).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'remove', controlValue: 'other' }));
    menu.component.writeValue('row');
    menu.click('.app-menu__item-remove');
    expect(menu.change).toHaveBeenCalledExactlyOnceWith(null);
    expect(menu.component.open).toBe(true);
  });

  it('disables the trigger and items through the form and does not change the control on a custom action', () => {
    const menu = renderMenu({
      trigger: { action: 'custom', id: 'edit', label: 'Edit', context: { owner: 'album' } },
      open: false, items: [{ id: 'one', label: 'One' }]
    }, { value: 'one' });
    menu.component.setDisabledState(true);
    menu.component.setDisabledState(true);
    menu.fixture.detectChanges();
    expect(menu.element('.app-menu__trigger').disabled).toBe(true);
    menu.click('.app-menu__trigger');
    expect(menu.select).not.toHaveBeenCalled();
    menu.component.setDisabledState(false);
    menu.fixture.detectChanges();
    menu.click('.app-menu__trigger');
    expect(menu.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      action: 'select', id: 'edit', controlValue: 'one', context: { owner: 'album' }
    }));
    expect(menu.change).not.toHaveBeenCalled();
    expect(menu.open).not.toHaveBeenCalled();
  });

  it('prevents new choices when a zero or scalar-based capacity is reached', () => {
    const menu = renderMenu({
      model: { maxSelected: 0 },
      items: [{ id: 'one', kind: 'checkbox', label: 'One' }, { id: 'two', kind: 'checkbox', label: 'Two' }]
    });
    expect(menu.element('[data-guide-item="one"]').disabled).toBe(true);
    menu.component.writeValue('one');
    menu.fixture.detectChanges();
    expect(menu.element('[data-guide-item="one"]').disabled).toBe(false);
    expect(menu.element('[data-guide-item="two"]').disabled).toBe(true);
    menu.fixture.componentRef.setInput('model', { maxSelected: 2 });
    menu.fixture.detectChanges();
    expect(menu.element('[data-guide-item="two"]').disabled).toBe(false);
  });
});

describe('Nested menu navigation', () => {
  it('navigates grouped submenus, returns one level and dispatches a branch header action', () => {
    const menu = renderMenu({ items: [{
      id: 'tools', kind: 'branch', label: 'Tools',
      headerActions: [
        { id: 'reset', icon: 'undo', ariaLabel: 'Reset settings', value: 'default', closeOnSelect: false },
        { id: 'done', label: 'Done' }
      ],
      model: { layout: 'list', groups: [
        { id: 'skip', items: [] },
        { id: 'display', label: 'Display', items: [{
          id: 'colors', label: 'Colors', kind: 'branch', items: [{ id: 'green', label: 'Green' }]
        }] },
        { id: 'more', items: [{ id: 'help', label: 'Help' }] }
      ] }
    }] }, { value: 'initial' });
    menu.choose('tools');
    expect(menu.host.querySelectorAll('.app-menu__divider')).toHaveLength(1);
    expect(menu.host.textContent).toContain('Display');
    menu.choose('colors');
    expect(menu.element('.app-menu__branch-title').textContent?.trim()).toBe('Colors');
    menu.click('.app-menu__branch-back');
    expect(menu.element('.app-menu__branch-title').textContent?.trim()).toBe('Tools');
    expect(menu.element('.app-menu__branch-action').getAttribute('aria-label')).toBe('Reset settings');
    menu.click('.app-menu__branch-action');
    expect(menu.change).toHaveBeenLastCalledWith('default');
    expect(menu.component.open).toBe(true);
    menu.click('.app-menu__branch-action:last-child');
    expect(menu.select).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'done', controlValue: 'done' }));
    expect(menu.open).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('emits removal and closes a branch when its last selectable row is deleted', () => {
    const menu = renderMenu({ items: [{ id: 'branch', label: 'Branch', kind: 'branch', items: [
      { id: 'heading', kind: 'section', label: 'Saved' },
      { id: 'last', label: 'Last', removable: true, context: { id: 17 } }
    ] }] });
    menu.choose('branch');
    menu.click('.app-menu__item-remove');
    expect(menu.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      action: 'remove', id: 'last', context: { id: 17 }
    }));
    expect(menu.component.open).toBe(false);
    expect(menu.open).toHaveBeenCalledExactlyOnceWith(false);
  });

  it.each(['removed', 'empty', 'passive'])('closes the visible branch when the updated model makes it %s', reason => {
    const branch = { id: 'branch', label: 'Branch', kind: 'branch' as const, items: [{ id: 'child', label: 'Child' }] };
    const menu = renderMenu({ items: [branch] });
    menu.choose('branch');
    const items = reason === 'passive' ? [{ id: 'separator', kind: 'divider' }] : [];
    menu.fixture.componentRef.setInput('items', reason === 'removed' ? [] : [{ ...branch, items }]);
    menu.fixture.detectChanges();
    expect(menu.component.open).toBe(false);
    expect(menu.open).toHaveBeenCalledExactlyOnceWith(false);
    expect(menu.select).not.toHaveBeenCalled();
  });

  it('keeps an inside press open and closes only a non-fixed panel on an outside press', () => {
    const menu = renderMenu({ items: [{ id: 'inside', label: 'Inside' }] });
    menu.element('.app-menu__item').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(menu.component.open).toBe(true);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(menu.component.open).toBe(false);
    menu.fixture.componentRef.setInput('panelMode', 'fixed');
    menu.component.open = true;
    menu.fixture.detectChanges();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(menu.component.open).toBe(true);
  });
});

describe('Menu tabs and inline grids', () => {
  it('switches tab panels, handles no results and clears the search without selecting an item', () => {
    const menu = renderMenu({
      trigger: { label: 'Choices' }, filterable: true, model: { layout: 'tabs', groups: [
        { id: 'fruits', label: 'Fruit', items: [{ id: 'apple', label: 'Apple' }, { id: 'pear', label: 'Pear' }] },
        { id: 'herbs', label: 'Herbs', items: [{ id: 'mint', label: 'Mint' }] }
      ] }
    });
    menu.click('[role="tab"]:nth-child(2)');
    const second = menu.element('[role="tab"]:nth-child(2)');
    expect(second.getAttribute('aria-selected')).toBe('true');
    expect(menu.element('[role="tabpanel"]').id).toBe(second.getAttribute('aria-controls'));
    expect(menu.element('[role="tabpanel"]').textContent).toContain('Mint');
    menu.filter('pear');
    expect(menu.element('[role="tabpanel"]').textContent).toContain('Pear');
    menu.filter('zzz');
    expect(menu.host.querySelector('[role="tabpanel"]')).toBeNull();
    expect(menu.element('.app-menu__tabs-empty').textContent).toContain('menu.search.empty');
    menu.click('.app-menu__tabs-filter-clear');
    expect(menu.host.querySelectorAll('[role="tab"]')).toHaveLength(2);
    expect(menu.host.querySelector('.app-menu__tabs-filter-clear')).toBeNull();
    expect(menu.select).not.toHaveBeenCalled();
    menu.choose('apple');
    expect(menu.select).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'apple' }));
    expect(menu.component.open).toBe(true);
  });

  it('retains a description-only result from an ungrouped tab and keeps its accessible name', () => {
    const menu = renderMenu({ filterable: true, model: { layout: 'tabs', groups: [
      { id: '', label: 'General', items: [{ id: 'archive', ariaLabel: 'Archive', description: 'Deleted messages' }] },
      { id: 'contacts', label: 'Contacts', items: [{ id: 'people', label: 'Members' }] }
    ] } });
    const first = menu.element('[role="tab"]');
    expect(first.getAttribute('aria-controls')).toBe(menu.element('[role="tabpanel"]').id);
    expect(menu.element('[role="tabpanel"]').getAttribute('aria-labelledby')).toBe(first.id);
    menu.filter('DELETED');
    const result = menu.element('[data-guide-item="archive"]');
    expect(result.getAttribute('aria-label')).toBe('Archive');
    expect(result.textContent).toContain('Deleted messages');
    expect(result.querySelector('.app-menu__tabs-filter-match')).toBeNull();
    menu.choose('archive');
    expect(menu.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'archive' }));
  });

  it('keeps a tab accessible while its width is unknown and lays out its actions after measurement', () => {
    const menu = renderMenu({ model: { layout: 'tabs', groups: [
      { id: 'actions', items: ['Copy', 'Move', 'Save', 'Edit', 'Send', 'View'].map(label => ({ id: label, label })) }
    ] } });
    const panel = menu.element('.app-menu__tabs-panel');
    let width = Number.NaN;
    panel.getBoundingClientRect = () => new DOMRect(0, 0, width, 100);
    menu.fixture.componentRef.setInput('filterable', true);
    menu.fixture.detectChanges();
    const actions = menu.element('.app-menu__tabs-items');
    expect(actions.style.getPropertyValue('--app-menu-tabs-columns')).toBe('');
    expect(actions.querySelectorAll('button')).toHaveLength(6);
    width = 300;
    menu.fixture.componentRef.setInput('filterable', false);
    menu.fixture.detectChanges();
    expect(actions.style.getPropertyValue('--app-menu-tabs-columns')).toBe('3');
    menu.choose('Save');
    expect(menu.select).toHaveBeenCalledWith(expect.objectContaining({ id: 'Save' }));
  });

  it('renders a segmented shortcut when an empty grid receives a model with a selection limit', () => {
    const menu = renderMenu({ kind: 'inline', layout: 'grid', open: false, model: { maxSelected: 2 } });
    expect(menu.host.querySelector('.app-menu__tile-item')).toBeNull();
    menu.fixture.componentRef.setInput('model', { maxSelected: 2, groups: [
      { id: 'more', items: [{ id: 'files', ariaLabel: 'Shared files', segments: [
        { id: 'attachments', icon: 'attach_file', description: 'Attachments' },
        { id: 'images', label: 'Photos' }
      ] }] }
    ] });
    menu.fixture.detectChanges();
    const tile = menu.element('[data-guide-item="files"]');
    expect(tile.getAttribute('aria-label')).toBe('Shared files');
    expect(tile.querySelectorAll('.app-menu__segment-label')).toHaveLength(1);
    expect(tile.querySelector('.app-menu__segment-description')?.textContent).toContain('Attachments');
    menu.choose('files');
    expect(menu.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'files' }));
  });

  it('uses the checked group if a filter hides the open tab, then preserves the visible selection', () => {
    const menu = renderMenu({ filterable: true, model: { layout: 'tabs', groups: [
      { id: 'fruits', label: 'Fruit', items: [{ id: 'apple', label: 'Green apple' }] },
      { id: 'bread', label: 'Bread', items: [{ id: 'rye', label: 'Rye' }] },
      { id: 'tea', label: 'Tea', items: [{ id: 'sencha', kind: 'checkbox', label: 'Green tea', checked: true }] }
    ] } });
    const panel = () => menu.element('[role="tabpanel"]');
    expect(panel().textContent).toContain('Green tea');
    menu.click('#app-menu-tab-bread');
    expect(panel().textContent).toContain('Rye');
    menu.filter('green');
    expect(panel().textContent).toContain('Green tea');
    expect(menu.element('#app-menu-tab-tea').getAttribute('aria-selected')).toBe('true');
    menu.click('#app-menu-tab-fruits');
    menu.click('.app-menu__tabs-filter-clear');
    expect(panel().textContent).toContain('Green apple');
    menu.filter('not present');
    expect(menu.host.querySelector('[role="tabpanel"]')).toBeNull();
    menu.click('.app-menu__tabs-filter-clear');
    expect(panel().textContent).toContain('Green tea');
    expect(menu.select).not.toHaveBeenCalled();
  });

  it('retains the check mark for a radio item shown as an inline list', () => {
    const menu = renderMenu({ kind: 'inline', layout: 'list', closeOnSelect: false,
      items: [{ id: 'new', kind: 'radio', label: 'Latest' }, { id: 'old', kind: 'radio', label: 'Earliest' }]
    }, { value: 'new' });
    const selected = () => menu.element('[aria-checked="true"]');
    expect(selected().dataset['guideItem']).toBe('new');
    expect(selected().querySelector('.app-menu__item-check')).not.toBeNull();
    menu.choose('old');
    expect(selected().dataset['guideItem']).toBe('old');
    expect(selected().querySelector('.app-menu__item-check')).not.toBeNull();
    expect(menu.change).toHaveBeenCalledExactlyOnceWith('old');
  });

  it('selects and closes icon tabs but honors an explicit stay-open override', () => {
    const menu = renderMenu({
      trigger: { label: 'Icons' }, model: { layout: 'tabs', groups: [
        { id: 'symbols', items: [
          { id: 'heading', kind: 'section', icon: 'info', label: 'Options' },
          { id: 'empty', kind: 'divider' },
          { id: 'star', layout: 'icon', icon: 'star', ariaLabel: 'Star', closeOnSelect: false },
          { id: 'heart', layout: 'icon', icon: 'favorite', ariaLabel: 'Heart' }
        ] }
      ] }
    });
    expect(menu.host.querySelector('.app-menu__tabs-items--icon-list')).not.toBeNull();
    expect(menu.host.querySelector('.app-menu__tabs-section')?.textContent).toContain('Options');
    expect(menu.host.querySelector('.app-menu__tabs-divider')).not.toBeNull();
    menu.choose('star');
    expect(menu.component.open).toBe(true);
    menu.choose('heart');
    expect(menu.component.open).toBe(false);
    expect(menu.select).toHaveBeenCalledTimes(2);
  });

  it('opens a searchable nested model from an inline action and closes it when its groups disappear', () => {
    const branch = { id: 'pick', kind: 'branch' as const, label: 'Pick', filterable: true, model: {
      layout: 'tabs' as const, groups: [{ id: 'items', items: [{ id: 'child', label: 'Child' }] }]
    } };
    const menu = renderMenu({ kind: 'inline', open: false, items: [branch] });
    menu.choose('pick');
    expect(menu.element('[data-guide-item="pick"]').getAttribute('aria-expanded')).toBe('true');
    menu.filter('child');
    expect(menu.element('[role="tabpanel"]').textContent).toContain('Child');
    menu.choose('pick');
    expect(menu.component.open).toBe(false);
    menu.choose('pick');
    expect(menu.host.querySelector('.app-menu__tabs-filter-clear')).toBeNull();
    menu.fixture.componentRef.setInput('items', [{ ...branch, model: { layout: 'tabs', groups: [] } }]);
    menu.fixture.detectChanges();
    expect(menu.component.open).toBe(false);
    expect(menu.open.mock.calls).toEqual([[true], [false], [true], [false]]);
  });

  it('calculates responsive tab columns using available width and option density, excluding passive rows', () => {
    const menu = renderMenu({
      trigger: { label: 'Options' }, model: { layout: 'tabs', groups: [{ id: 'items', items: [] }] }
    });
    let width = 620;
    vi.spyOn(menu.host, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, width, 160));
    function columns(count: number, label = 'Item') {
      const items = Array.from({ length: count }, (_, i) => ({ id: 'row-' + i, label, icon: 'star', kind: 'checkbox' }));
      menu.fixture.componentRef.setInput('model', { layout: 'tabs', groups: [{ id: 'items', items: [
        { id: 's', kind: 'section', label: 'Section' }, ...items, { id: 'd', kind: 'divider' }
      ] }] });
      const panel = menu.host.querySelector<HTMLElement>('.app-menu__tabs-panel');
      if (panel) panel.getBoundingClientRect = () => new DOMRect(0, 0, width, 160);
      menu.fixture.detectChanges();
      return menu.element('.app-menu__tabs-items').style.getPropertyValue('--app-menu-tabs-columns');
    }
    expect(columns(1)).toBe('');
    expect(columns(2)).toBe('2');
    expect(columns(3)).toBe('3');
    expect(columns(4)).toBe('4');
    expect(columns(5)).toBe('');
    expect(columns(6)).toBe('3');
    expect(columns(8)).toBe('4');
    expect(columns(9)).toBe('3');
    width = 270;
    expect(columns(6)).toBe('2');
    expect(columns(6, 'Very long descriptive option that should not be truncated')).toBe('');
    width = 0;
    expect(columns(4)).toBe('');
  });

  it('keeps a mobile tab selector in two columns for a complete group', () => {
    vi.stubGlobal('innerWidth', 390);
    const menu = renderMenu({
      trigger: { label: 'Options' }, model: { layout: 'tabs', groups: [
        { id: 'items', items: ['east', 'west', 'north', 'south'].map(id => ({ id, label: id })) }
      ] }
    });
    const panel = menu.element('.app-menu__tabs-panel');
    panel.getBoundingClientRect = () => new DOMRect(0, 0, 320, 150);
    menu.fixture.componentRef.setInput('filterable', true);
    menu.fixture.detectChanges();
    expect(menu.element('.app-menu__tabs-items').style.getPropertyValue('--app-menu-tabs-columns')).toBe('2');
  });

  it('renders selectable grouped tiles with capped spans, status details and live segment text', () => {
    const menu = renderMenu({
      kind: 'inline', layout: 'grid', open: false,
      model: { groups: [
        { id: 'shortcuts', label: 'Shortcuts', icon: 'apps', ariaLabel: 'Quick actions', items: [
          { id: 'title', label: 'Inbox', kind: 'section' },
          { id: 'divider', kind: 'divider' },
          { id: 'messages', label: 'Messages', description: 'Unread', icon: 'mail', counter: 4, counterTone: 'alert', span: 8 },
          { id: 'scope', label: 'Scope', span: 2, segments: [
            { id: 'day', icon: 'today', label: () => 'Day', description: 'Today' }, { id: 'week', label: 'Week' }
          ] }
        ] },
        { id: 'spare', items: [{ id: 'later', label: 'Later', disabled: true }] }
      ] }
    }, { value: null });
    expect(menu.element('.app-menu__group').getAttribute('aria-label')).toBe('Quick actions');
    expect(menu.element('.app-menu__group-header').textContent).toContain('Shortcuts');
    expect(menu.element('.app-menu__tile-section').textContent).toContain('Inbox');
    expect(menu.host.querySelector('[role="separator"]')).not.toBeNull();
    expect(menu.element('[data-guide-item="messages"]').style.gridColumn).toBe('span 5');
    expect(menu.element('.app-menu__counter--alert').textContent?.trim()).toBe('4');
    expect(menu.element('.app-menu__tile-description').textContent).toContain('Unread');
    expect(menu.host.querySelectorAll('.app-menu__segment')).toHaveLength(2);
    expect(menu.element('.app-menu__segment-description').textContent).toContain('Today');
    menu.choose('later');
    expect(menu.select).not.toHaveBeenCalled();
    menu.choose('scope');
    expect(menu.change).toHaveBeenCalledExactlyOnceWith('scope');
    expect(menu.host.querySelector('.app-menu__groups')).not.toBeNull();
  });
});

describe('Menu actions, links and live status', () => {
  it('uses the overlay back action for transient panels and unregisters it exactly once after closing', () => {
    const navigation = TestBed.inject(OverlayNavigationStore);
    const token = Symbol('menu');
    const register = vi.spyOn(navigation, 'register').mockReturnValue(token);
    const unregister = vi.spyOn(navigation, 'unregister').mockImplementation(() => undefined);
    const menu = renderMenu({ items: [{ id: 'choice', label: 'Option' }] });
    expect(register).toHaveBeenCalledOnce();
    register.mock.calls[0][0]();
    menu.fixture.detectChanges();
    expect(menu.open).toHaveBeenCalledExactlyOnceWith(false);
    expect(menu.host.querySelector('.app-menu__panel')).toBeNull();
    menu.fixture.destroy();
    expect(unregister).toHaveBeenCalledExactlyOnceWith(token);
  });

  it('does not navigate on a disabled or nested link, even when a click reaches the anchor', () => {
    const menu = renderMenu({ items: [
      { id: 'disabled', href: '#inactive', label: 'Unavailable', disabled: true },
      { id: 'nested', href: '#children', label: 'Children', items: [{ id: 'leaf', label: 'Leaf' }] }
    ] });
    for (const id of ['disabled', 'nested']) {
      const anchor = menu.element('[data-guide-item="' + id + '"]');
      const event = new MouseEvent('click', { bubbles: true, cancelable: true });
      anchor.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
    expect(menu.select).not.toHaveBeenCalled();
    expect(menu.component.open).toBe(true);
  });

  it('dispatches external action links with their declared target and leaves the form selection unchanged', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const menu = renderMenu({ kind: 'inline', open: false, items: [
      { id: 'manual', label: 'Manual', target: '_blank', href: ' https://docs.example.test/ ', closeOnSelect: false },
      { id: 'about', label: 'About', target: 'about', href: '/about', rel: 'noopener' }
    ] }, { value: 'active' });
    menu.choose('manual');
    menu.choose('about');
    expect(open.mock.calls).toEqual([
      ['https://docs.example.test/', '_blank', 'noopener,noreferrer'], ['/about', 'about', 'noopener']
    ]);
    expect(menu.select).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'about', controlValue: 'active' }));
    expect(menu.change).not.toHaveBeenCalled();
    expect(menu.touch).not.toHaveBeenCalled();
  });

  it('limits the participant image stack, resolves missing images to initials and preserves the action value', () => {
    const menu = renderMenu({ kind: 'inline', open: false, items: [
      {
        id: 'participants', ariaLabel: 'Participants', layout: 'image-stack', value: 'members',
        imageStackMaxVisible: () => 2.8,
        imageStack: () => [
          { id: 'one', imageUrl: ' /one.jpg ', imageAlt: ' Alice ' },
          { id: 'two', imageFallback: () => ' B ' },
          { id: 'three', imageFallback: 'C' }
        ]
      },
      { id: 'empty', layout: 'image-stack', imageStack: null }
    ] }, { value: 'home' });
    const stack = menu.element('[data-guide-item="participants"]');
    expect(stack.querySelectorAll('.app-menu__button-row-stack-image')).toHaveLength(2);
    expect(stack.querySelector('img')?.getAttribute('src')).toBe('/one.jpg');
    expect(stack.querySelector('img')?.alt).toBe('Alice');
    expect(stack.querySelector('.app-menu__button-row-image-stack')?.textContent?.trim()).toBe('B');
    expect(menu.element('[data-guide-item="empty"]').querySelector('img')).toBeNull();
    menu.choose('participants');
    expect(menu.change).toHaveBeenCalledExactlyOnceWith('members');
  });

  it('shows selected labels in a large nested action and exposes the configured open and close icons', () => {
    const menu = renderMenu({ kind: 'inline', open: false, items: [{
      id: 'plan', label: 'Plan', layout: 'big', icon: 'edit', closeIcon: 'cancel',
      model: { layout: 'list', summary: { maxLabels: 1, counter: 'overflow' }, groups: [{
        id: 'types', items: [
          { id: 'walking', label: 'Walk', checked: true },
          { id: 'cycling', label: 'Cycle', checked: true }
        ]
      }] }
    }] });
    const trigger = menu.element('[data-guide-item="plan"]');
    expect(trigger.querySelector('.app-menu__button-row-detail')?.textContent).toContain('Walk');
    expect(trigger.textContent).toContain('edit');
    menu.choose('plan');
    expect(trigger.textContent).toContain('cancel');
    expect(menu.host.querySelectorAll('.app-menu__item')).toHaveLength(2);
    menu.choose('cycling');
    expect(menu.select).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'cycling' }));
    expect(menu.component.open).toBe(false);
  });

  it('updates independent header and section actions and preserves the panel for non-closing selections', () => {
    const menu = renderMenu({ model: { layout: 'list',
      headerActions: [{ id: 'new', icon: 'add', label: 'Add', counter: 1, closeOnSelect: false }],
      groups: [{
        id: 'recent', label: 'Recent', headerActions: [{ id: 'clear', label: 'Clear', icon: 'delete', active: true }],
        items: [{ id: 'one', label: 'Row' }]
      }]
    } });
    menu.choose('new');
    expect(menu.select).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'new' }));
    expect(menu.component.open).toBe(true);
    expect(menu.element('.app-menu__section-action').classList).toContain('app-menu__section-action--active');
    menu.click('.app-menu__section-action');
    expect(menu.select).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'clear' }));
    expect(menu.component.open).toBe(false);
  });

  it('pulses header badges independently from live item counters and clears stale timers on replacement', () => {
    vi.useFakeTimers();
    try {
      let badge = 1;
      const menu = renderMenu({ items: [{
        id: 'group', label: 'Group', layout: 'pill', detail: '3 seats', headerBadge: () => badge,
        counter: 2, counterTone: 'success', counterPalette: 'green'
      }] });
      const heading = menu.element('.app-menu__counter--header-badge');
      expect(heading.textContent?.trim()).toBe('1');
      expect(menu.element('.app-menu__item-detail--badge').textContent?.trim()).toBe('3 seats');
      badge = 3;
      menu.fixture.componentRef.setInput('title', 'Current');
      menu.fixture.detectChanges();
      expect(heading.classList).toContain('app-menu__counter--pulse');
      expect(menu.element('.app-menu__counter--success').classList).not.toContain('app-menu__counter--pulse');
      menu.fixture.componentRef.setInput('items', [{ id: 'replacement', label: 'New', headerBadge: 3 }]);
      menu.fixture.detectChanges();
      vi.advanceTimersByTime(1800);
      expect(menu.host.querySelector('.app-menu__counter--pulse')).toBeNull();
      expect(menu.element('.app-menu__counter--header-badge').textContent?.trim()).toBe('3');
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses a circular indicator for a compact action and a button outline for a labelled toggle', () => {
    const menu = renderMenu({ kind: 'inline', open: false, items: [
      { id: 'sync', layout: 'icon', icon: 'sync', ariaLabel: 'Sync', progress: { state: 'loading' } },
      { id: 'available', kind: 'toggle', toggleStyle: 'on-off', layout: 'action',
        ariaLabel: 'Availability', progress: { state: 'success' } }
    ] }, { value: [] });
    const toggle = menu.element('[data-guide-item="available"]');
    expect(menu.element('[data-guide-item="sync"] app-indicator').classList).toContain('app-indicator-host--shape-circle');
    expect(toggle.querySelector('app-indicator')?.classList).toContain('app-indicator-host--shape-button');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    menu.choose('available');
    expect(menu.change).toHaveBeenCalledExactlyOnceWith(['available']);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(toggle.querySelector('.app-menu__tabs-toggle--active')).toBeTruthy();
  });

  it('exposes loading and completion status without leaking the previous action state', () => {
    const menu = renderMenu({
      kind: 'inline', open: false, items: [{ id: 'send', label: 'Send', layout: 'action', progress: { state: 'loading', durationMs: 200 } }]
    });
    const button = menu.element('[data-guide-item="send"]');
    expect(button.querySelector('app-indicator')).not.toBeNull();
    expect(button.classList).toContain('app-menu__button-row-item--progress-loading');
    for (const state of ['success', 'error', 'inactive']) {
      menu.fixture.componentRef.setInput('items', [{ id: 'send', label: 'Send', layout: 'action', progress: { state } }]);
      menu.fixture.detectChanges();
      expect(button.classList).not.toContain('app-menu__button-row-item--progress-loading');
      if (state === 'inactive') expect(button.querySelector('app-indicator')).toBeNull();
      else expect(button.classList).toContain('app-menu__button-row-item--progress-' + state);
    }
  });
});

describe('Rating menu', () => {
  it('stages the scale value and propagates the criteria snapshot only on confirmation', () => {
    const menu = renderMenu({ items: [
      { id: 'score', kind: 'rate', context: { owner: 'album' }, rateConfig: {
        label: 'Score', value: 4, blinkOnSelect: false,
        criteriaDefinition: { profileType: 'album', criteria: [
          { id: 'music', label: 'Music' }, { id: 'words', label: 'Words' }
        ] }
      } }
    ] }, { value: 4 });
    const slider = menu.host.querySelector<HTMLInputElement>('.rate__slider')!;
    expect(slider.value).toBe('4');
    slider.value = '7';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    menu.fixture.detectChanges();
    expect(menu.change).not.toHaveBeenCalled();
    expect(menu.select).not.toHaveBeenCalled();
    menu.click('.rate__commit');
    expect(menu.change).toHaveBeenCalledExactlyOnceWith(7);
    expect(menu.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      action: 'select', id: 'score', value: 7, controlValue: 7, context: { owner: 'album' },
      ratingSnapshot: { version: 1, profileType: 'album', average: 7, criteria: { music: 7, words: 7 } }
    }));
    expect(menu.component.open).toBe(false);
  });

  it('does not write a late slider value into an action that has replaced the rating', () => {
    const item: { id: string; kind: 'rate' | 'action'; value: number; label: string } =
      { id: 'feedback', kind: 'rate', value: 4, label: 'Feedback' };
    const menu = renderMenu({ items: [item] }, { value: 4 });
    const slider = menu.host.querySelector<HTMLInputElement>('.rate__slider')!;
    item.kind = 'action';
    slider.value = '8';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    menu.fixture.detectChanges();
    expect(menu.host.querySelector('.rate__slider')).toBeNull();
    expect(item.value).toBe(4);
    expect(menu.select).not.toHaveBeenCalled();
    menu.choose('feedback');
    expect(menu.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'feedback', value: 4 }));
  });

  it('allows a read-only rating next to a mutable one without a commit button on the locked row', () => {
    const menu = renderMenu({ items: [
      { id: 'fixed', kind: 'rate', value: 8, disabled: true },
      { id: 'editable', kind: 'rate', value: 5, closeOnSelect: false, rateConfig: { blinkOnSelect: false } }
    ] });
    const sliders = menu.host.querySelectorAll<HTMLInputElement>('.rate__slider');
    expect(sliders[0].disabled).toBe(true);
    expect(sliders[0].value).toBe('8');
    expect(sliders[1].disabled).toBe(false);
    expect(menu.host.querySelectorAll('.rate__commit')).toHaveLength(1);
    menu.click('.rate__commit');
    expect(menu.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'editable', value: 5 }));
    expect(menu.component.open).toBe(true);
  });
});

describe('Menu keyboard and panel placement', () => {
  it('dismisses transient menus on Escape without intercepting Escape for a fixed toolbar', () => {
    const menu = renderMenu({ items: [{ id: 'one', label: 'One' }] });
    function escape() {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }
    expect(escape()).toBe(true);
    expect(menu.component.open).toBe(false);
    expect(escape()).toBe(false);
    menu.fixture.componentRef.setInput('panelMode', 'fixed');
    menu.component.open = true;
    menu.fixture.detectChanges();
    expect(escape()).toBe(false);
    expect(menu.component.open).toBe(true);
  });

  it.each(['scroll', 'clip', 'popup'])('places the panel above a low trigger in a %s boundary and accounts for its gap', mode => {
    const menu = renderMenu({ items: [{ id: 'one', label: 'Open' }] });
    const container = document.createElement('section');
    menu.host.before(container);
    container.append(menu.host);
    try {
      if (mode === 'popup') container.className = 'popup-body';
      else container.style.overflow = mode;
      Object.defineProperty(container, 'scrollHeight', { configurable: true, value: 520 });
      Object.defineProperty(container, 'clientHeight', { configurable: true, value: 250 });
      container.getBoundingClientRect = () => new DOMRect(100, 100, 500, 250);
      let left = 120;
      menu.host.getBoundingClientRect = () => new DOMRect(left, 305, 24, 24);
      menu.fixture.componentRef.setInput('panelGapPx', 16);
      menu.fixture.detectChanges();
      const panel = menu.element('.app-menu__panel');
      expect(panel.classList).toContain('app-menu__panel--open-up');
      expect(panel.classList).toContain('app-menu__panel--align-start');
      expect(menu.host.style.getPropertyValue('--app-menu-panel-gap')).toBe('16px');
      expect(menu.host.style.getPropertyValue('--app-menu-panel-available-height')).toBe('189px');
      left = 560;
      menu.fixture.componentRef.setInput('panelGapPx', -5);
      menu.fixture.detectChanges();
      expect(panel.classList).not.toContain('app-menu__panel--align-start');
      expect(menu.host.style.getPropertyValue('--app-menu-panel-gap')).toBe('0px');
      expect(menu.host.style.getPropertyValue('--app-menu-panel-available-height')).toBe('197px');
    } finally {
      container.replaceWith(menu.host);
    }
  });

  it('uses the icon presentation on narrow screens but keeps the full accessible action name', () => {
    vi.stubGlobal('innerWidth', 390);
    const menu = renderMenu({
      kind: 'inline', open: false, items: [{ id: 'share', label: 'Share', icon: 'share', layout: 'action', compactOnMobile: true }]
    });
    const action = menu.element('[data-guide-item="share"]');
    expect(action.getAttribute('aria-label')).toBe('Share');
    expect(action.querySelector('mat-icon')?.textContent?.trim()).toBe('share');
    expect(action.querySelector('.app-menu__button-row-label')).toBeNull();
    menu.choose('share');
    expect(menu.select).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'share' }));
  });
});

describe('Menu actions with refreshed permissions and values', () => {
  it('combines live model checks with form selections without counting an item twice', () => {
    const model = {
      summary: { maxLabels: 1, emptyLabel: 'Choose', counter: 'count' as const },
      groups: [{ id: 'choices', items: [
        { id: 'first', label: 'First', checked: true }, { id: 'second', label: 'Second' }
      ] }]
    };
    const external = renderMenu({ model, trigger: {}, open: false });
    expect(external.element('.app-menu__trigger').getAttribute('aria-label')).toBe('Open First');
    const bound = renderMenu({ model, trigger: {}, open: false }, { value: ['first', 'second'] });
    const button = bound.element('.app-menu__trigger');
    expect(button.getAttribute('aria-label')).toBe('Open First');
    expect(button.querySelector('.app-menu__counter')?.textContent?.trim()).toBe('2');
    bound.component.writeValue([]);
    bound.fixture.detectChanges();
    expect(button.getAttribute('aria-label')).toBe('Open First');
    expect(button.querySelector('.app-menu__counter')?.textContent?.trim()).toBe('1');
    expect(bound.change).not.toHaveBeenCalled();
  });

  it('dispatches the default custom trigger action with its context only while permitted', () => {
    let locked = false;
    const context = { id: 21 };
    const menu = renderMenu({ open: false, trigger: {
      action: 'custom', context, label: 'Edit', disabled: () => locked
    } }, { value: 'draft' });
    const trigger = menu.element('.app-menu__trigger');
    locked = true;
    trigger.click();
    expect(menu.select).not.toHaveBeenCalled();
    locked = false;
    trigger.click();
    expect(menu.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      action: 'select', id: 'trigger', context, controlValue: 'draft'
    }));
    expect(menu.component.open).toBe(false);
    expect(menu.change).not.toHaveBeenCalled();
  });

  it('rechecks access before selecting or removing an item that is still rendered', () => {
    let locked = false;
    let removable = true;
    const menu = renderMenu({ items: [
      { id: 'edit', label: 'Edit', disabled: () => locked, removable: () => removable }
    ] }, { value: 'edit' });
    const row = menu.element('.app-menu__item--row-primary');
    const remove = menu.element('.app-menu__item-remove');
    locked = true;
    row.click();
    remove.click();
    locked = false;
    removable = false;
    remove.click();
    expect(menu.select).not.toHaveBeenCalled();
    expect(menu.change).not.toHaveBeenCalled();
    expect(menu.component.open).toBe(true);
    removable = true;
    remove.click();
    expect(menu.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ action: 'remove', id: 'edit' }));
  });

  it('rechecks toolbar and branch permissions when an access update precedes the next render', () => {
    let locked = false;
    const action = { id: 'clear', disabled: () => locked, label: 'Clear' };
    const inline = renderMenu({ kind: 'inline', open: false, items: [action] });
    const menu = renderMenu({ items: [{
      id: 'tools', kind: 'branch', label: 'More tools', headerActions: [action],
      model: { layout: 'list', groups: [{ id: 'records', headerActions: [
        { id: 'archive', label: 'Archive', counter: 1 }
      ], items: [{ id: 'download', label: 'Download' }] }] }
    }] });
    menu.choose('tools');
    expect(menu.element('.app-menu__branch-title').textContent?.trim()).toBe('More tools');
    locked = true;
    inline.element('[data-guide-item="clear"]').click();
    menu.element('.app-menu__branch-action').click();
    expect(menu.component.open).toBe(true);
    expect(inline.select).not.toHaveBeenCalled();
    expect(menu.select).not.toHaveBeenCalled();
  });

  it('follows same-window anchor actions without opening another tab or replacing a form value', () => {
    const initialUrl = location.href;
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const menu = renderMenu({ kind: 'inline', open: false, items: [
      { id: 'details', label: 'Details', href: '#details' },
      { id: 'comments', label: 'Comments', href: '#comments', target: '_self' }
    ] }, { value: 'unchanged' });
    try {
      menu.choose('details');
      expect(location.hash).toBe('#details');
      menu.choose('comments');
      expect(location.hash).toBe('#comments');
      expect(open).not.toHaveBeenCalled();
      expect(menu.change).not.toHaveBeenCalled();
    } finally { history.replaceState(history.state, '', initialUrl); }
  });

  it('keeps a document link menu visible when closeOnSelect is disabled', () => {
    const menu = renderMenu({ items: [
      { id: 'details', label: 'More details', href: '#details', closeOnSelect: false }
    ] });
    const anchor = menu.element('[data-guide-item="details"]');
    anchor.addEventListener('click', event => event.preventDefault(), { once: true });
    anchor.click();
    expect(menu.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'details', action: 'select' }));
    expect(menu.component.open).toBe(true);
  });

  it('rejects a pending rating commit if permission is revoked after editing', () => {
    let locked = false;
    const menu = renderMenu({ items: [{
      id: 'score', kind: 'rate', value: 4, disabled: () => locked, rateConfig: { blinkOnSelect: false }
    }] }, { value: 4 });
    const slider = menu.host.querySelector<HTMLInputElement>('.rate__slider')!;
    slider.value = '8';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    menu.fixture.detectChanges();
    locked = true;
    menu.element('.rate__commit').click();
    expect(menu.select).not.toHaveBeenCalled();
    expect(menu.change).not.toHaveBeenCalled();
    expect(menu.touch).not.toHaveBeenCalled();
    expect(menu.component.open).toBe(true);
    menu.fixture.detectChanges();
    expect(menu.host.querySelector('.rate__commit')).toBeNull();
  });

  it('turns an icon-only branch into a close button and restores its glyph without selecting a value', () => {
    const menu = renderMenu({ kind: 'inline', open: false, items: [{
      id: 'tools', kind: 'branch', ariaLabel: 'More tools', layout: 'icon', icon: 'more_vert',
      model: { layout: 'list', groups: [{ id: 'actions', items: [{ id: 'edit', label: 'Edit' }] }] }
    }] }, { value: 'home' });
    const icon = () => menu.element('[data-guide-item="tools"] mat-icon').textContent?.trim();
    expect(icon()).toBe('more_vert');
    menu.choose('tools');
    expect(icon()).toBe('close');
    expect(menu.element('[data-guide-item="edit"]').textContent).toContain('Edit');
    menu.choose('tools');
    expect(icon()).toBe('more_vert');
    expect(menu.component.open).toBe(false);
    expect(menu.open.mock.calls).toEqual([[true], [false]]);
    expect(menu.change).not.toHaveBeenCalled();
    expect(menu.select).not.toHaveBeenCalled();
  });

  it('closes the dropdown after a layout change to an inline toolbar with no active branch', () => {
    const menu = renderMenu({ items: [{ id: 'save', label: 'Save' }] });
    expect(menu.host.querySelector('.app-menu__panel')).not.toBeNull();
    menu.fixture.componentRef.setInput('kind', 'inline');
    menu.fixture.detectChanges();
    expect(menu.component.open).toBe(false);
    expect(menu.open).toHaveBeenCalledExactlyOnceWith(false);
    expect(menu.select).not.toHaveBeenCalled();
    menu.choose('save');
    expect(menu.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'save' }));
  });

  it('uses the parent bounds only if an intermediate clipped container actually scrolls horizontally', () => {
    const menu = renderMenu({ items: [{ id: 'help', label: 'Help' }, { id: 'tools', label: 'Tools' },
      { id: 'account', label: 'Account' }] });
    const outer = document.createElement('section');
    const flow = document.createElement('div');
    const clip = document.createElement('div');
    menu.host.before(outer);
    outer.className = 'popup-body';
    clip.style.overflow = 'hidden';
    outer.append(flow);
    flow.append(clip);
    clip.append(menu.host);
    try {
      outer.getBoundingClientRect = () => new DOMRect(100, 100, 500, 300);
      flow.getBoundingClientRect = () => new DOMRect(100, 160, 400, 180);
      clip.getBoundingClientRect = () => new DOMRect(100, 170, 400, 160);
      menu.host.getBoundingClientRect = () => new DOMRect(100, 280, 24, 24);
      let scrollWidth = 400;
      Object.defineProperties(clip, { clientWidth: { value: 400 }, scrollWidth: { get: () => scrollWidth } });
      menu.fixture.componentRef.setInput('panelGapPx', 0);
      menu.fixture.detectChanges();
      expect(menu.host.style.getPropertyValue('--app-menu-panel-available-height')).toBe('172px');
      scrollWidth = 600;
      menu.fixture.componentRef.setInput('panelGapPx', Number.NaN);
      menu.fixture.detectChanges();
      expect(menu.host.style.getPropertyValue('--app-menu-panel-gap')).toBe('0px');
      expect(menu.host.style.getPropertyValue('--app-menu-panel-available-height')).toBe('102px');
    } finally { outer.replaceWith(menu.host); }
  });

  it('can select from an unmeasured panel without applying invalid coordinates', () => {
    const menu = renderMenu({ items: [{ id: 'help', label: 'Help' }] });
    Object.defineProperty(menu.host, 'getBoundingClientRect', { configurable: true, value: undefined });
    try {
      menu.fixture.componentRef.setInput('panelAlign', 'auto');
      menu.fixture.componentRef.setInput('panelGapPx', 4);
      menu.fixture.detectChanges();
      expect(menu.host.style.getPropertyValue('--app-menu-panel-available-height')).toBe('');
      const panel = menu.element('.app-menu__panel');
      expect(panel.classList).not.toContain('app-menu__panel--open-up');
      expect(panel.classList).not.toContain('app-menu__panel--align-start');
      menu.choose('help');
      expect(menu.select).toHaveBeenCalledWith(expect.objectContaining({ id: 'help' }));
    } finally { Reflect.deleteProperty(menu.host, 'getBoundingClientRect'); }
  });

  it('keeps a selected branch visible on a repeated open input and falls back to its accessible title', () => {
    vi.stubGlobal('innerWidth', 390);
    const menu = renderMenu({ kind: 'inline', open: false, panelMode: 'sheet', items: [
      { id: 'more', kind: 'branch', ariaLabel: 'More actions', layout: 'icon', icon: 'more_vert',
        items: [{ id: 'copy', label: 'Copy link' }] }
    ] });
    menu.choose('more');
    menu.component.open = true;
    menu.fixture.detectChanges();
    expect(menu.element('.app-menu__title').textContent?.trim()).toBe('More actions');
    menu.choose('copy');
    expect(menu.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'copy' }));
  });

  it('shows an untitled mobile branch without inventing a title from its icon', () => {
    const menu = renderMenu({ kind: 'inline', open: false, panelMode: 'sheet', items: [
      { id: 'more', layout: 'icon', icon: 'more_vert', items: [{ id: 'edit', label: 'Edit' }] }
    ] });
    menu.choose('more');
    expect(menu.host.querySelector('.app-menu__title')).toBeNull();
    menu.choose('edit');
    expect(menu.select).toHaveBeenCalledWith(expect.objectContaining({ id: 'edit' }));
  });

  it('keeps the original icon on a labelled branch without an explicit close icon', () => {
    const menu = renderMenu({ kind: 'inline', open: false, items: [
      { id: 'folder', layout: 'action', icon: 'folder', label: 'Files', items: [{ id: 'open', label: 'Open' }] }
    ] });
    menu.choose('folder');
    expect(menu.element('[data-guide-item="folder"] .app-menu__button-row-main mat-icon').textContent?.trim()).toBe('folder');
    expect(menu.element('[data-guide-item="open"]').textContent).toContain('Open');
  });

  it.each([null, ''])('starts a capped checkbox group with no choices for %j', value => {
    const menu = renderMenu({ closeOnSelect: false, model: { maxSelected: 2 }, items: [
      { id: 'one', kind: 'checkbox', label: 'One' },
      { id: 'two', kind: 'checkbox', label: 'Two' }
    ] }, { value });
    menu.choose('one');
    menu.choose('two');
    expect(menu.change.mock.calls).toEqual([[['one']], [['one', 'two']]]);
  });

  it('retains the empty string when it is itself a selectable option', () => {
    const menu = renderMenu({ closeOnSelect: false, model: { maxSelected: 2 }, items: [
      { id: 'uncategorized', kind: 'checkbox', value: '', label: 'No category' },
      { id: 'work', kind: 'checkbox', label: 'Work' },
      { id: 'home', kind: 'checkbox', label: 'Home' }
    ] }, { value: '' });
    expect(menu.element('[data-guide-item="uncategorized"]').getAttribute('aria-checked')).toBe('true');
    menu.choose('work');
    expect(menu.change).toHaveBeenLastCalledWith(['', 'work']);
    expect(menu.element('[data-guide-item="home"]').disabled).toBe(true);
    menu.choose('uncategorized');
    expect(menu.change).toHaveBeenLastCalledWith(['work']);
    expect(menu.element('[data-guide-item="home"]').disabled).toBe(false);
  });

  it('publishes the selected link without navigating when the browser is unavailable', () => {
    const menu = renderMenu({ kind: 'inline', open: false, items: [
      { id: 'help', label: 'Help', href: '/help', target: '_blank' }
    ] });
    const button = menu.element('[data-guide-item="help"]');
    const browser = window;
    const open = vi.spyOn(browser, 'open').mockReturnValue(null);
    vi.stubGlobal('window', undefined);
    try { button.click(); } finally { vi.stubGlobal('window', browser); }
    expect(menu.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'help' }));
    expect(open).not.toHaveBeenCalled();
  });

  it('measures a local dropdown at hydration even before the dispatcher receives a resize', () => {
    const browser = window;
    vi.stubGlobal('window', undefined);
    try {
      TestBed.overrideProvider(AppMenuDispatcher, { useValue: new AppMenuDispatcher() });
    } finally { vi.stubGlobal('window', browser); }
    vi.stubGlobal('innerHeight', 800);
    const menu = renderMenu({ panelMode: 'anchored', items: [{ id: 'print', label: 'Print' }] });
    menu.host.getBoundingClientRect = () => new DOMRect(100, 740, 30, 30);
    menu.fixture.componentRef.setInput('panelGapPx', 16);
    menu.fixture.detectChanges();
    expect(TestBed.inject(AppMenuDispatcher).viewport()).toBeNull();
    expect(menu.element('.app-menu__panel').classList).toContain('app-menu__panel--open-up');
    expect(menu.host.style.getPropertyValue('--app-menu-panel-available-height')).toBe('724px');
  });

  it('accepts a single existing choice before a form registers its change handler', () => {
    const menu = renderMenu({closeOnSelect:false,model:{maxSelected:2},items:[
      {id:'tea',kind:'checkbox',label:'Tea'},
      {id:'water',kind:'checkbox',label:'Water'},
      {id:'juice',kind:'checkbox',label:'Juice'}
    ]});
    menu.component.writeValue('tea');
    menu.fixture.detectChanges();
    menu.choose('water');
    expect(menu.select).toHaveBeenLastCalledWith(expect.objectContaining({controlValue:['tea','water']}));
    expect(menu.element('[data-guide-item="juice"]').disabled).toBe(true);
    menu.component.registerOnChange(menu.change);
    menu.choose('tea');
    expect(menu.change).toHaveBeenCalledExactlyOnceWith(['water']);
    expect(menu.element('[data-guide-item="juice"]').disabled).toBe(false);
  });

  it('lays out text-only choices as a tab group arrives without reserving icon or toggle space', () => {
    const menu = renderMenu({model:{layout:'tabs'}});
    expect(menu.host.querySelector('.app-menu__tabs-item')).toBeNull();
    menu.fixture.componentRef.setInput('model',{layout:'tabs',groups:[{
      id:'languages',items:['cs','sk','de','fr','it','en'].map(code => ({id:code,label:code}))
    }]});
    menu.fixture.detectChanges();
    const panel = menu.element('.app-menu__tabs-panel');
    panel.getBoundingClientRect = () => new DOMRect(0,0,180,200);
    menu.fixture.componentRef.setInput('filterable',true);
    menu.fixture.detectChanges();
    expect(menu.element('.app-menu__tabs-items').style.getPropertyValue('--app-menu-tabs-columns')).toBe('3');
    expect(panel.querySelector('.app-menu__tabs-toggle')).toBeNull();
    menu.choose('sk');
    expect(menu.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({id:'sk'}));
  });

  it('uses the accessible action name for participant photos when no individual names are available', () => {
    const menu = renderMenu({kind:'inline', open:false, items:[{
      id:'guests',layout:'image-stack',ariaLabel:'Show guests',
      imageStack:[{id:'one',imageUrl:'/first.jpg'},{id:'two',imageUrl:'/second.jpg'}]
    }]});
    const action = menu.element('[data-guide-item="guests"]');
    expect(action.getAttribute('aria-label')).toBe('Show guests');
    expect(Array.from(action.querySelectorAll('img'),image => image.getAttribute('alt'))).toEqual(['','']);
    menu.choose('guests');
    expect(menu.select).toHaveBeenCalledWith(expect.objectContaining({id:'guests'}));
  });

  it('reveals a live unread badge when the initial count arrives and hides it on sign-out', () => {
    vi.useFakeTimers();
    try {
      let unread: number | null = null;
      const menu = renderMenu({items:[{
        id:'mail',label:'Inbox',counter:{value:() => unread}
      }]});
      const row = menu.element('[data-guide-item="mail"]');
      expect(row.querySelector('.app-menu__counter')).toBeNull();
      unread = 7;
      menu.fixture.componentRef.setInput('title','Signed in');
      menu.fixture.detectChanges();
      expect(row.querySelector('.app-menu__counter--pulse')?.textContent?.trim()).toBe('7');
      unread = null;
      menu.fixture.componentRef.setInput('title','Signed out');
      menu.fixture.detectChanges();
      expect(row.querySelector('.app-menu__counter')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
