import {
  appMenuIconFromToneClass, appMenuNormalizeStaticOption, appMenuPaletteFromToneClass,
  buildTabbedMenuGroups, buildTabbedMenuModel
} from './menu-option-groups';

describe('Tabbed menu options shared by both renderers', () => {
  const groups = [{ title: 'Physical activities', shortTitle: 'Active', toneClass: 'section-active',
    options: ['#Trail Running', 'Cycling'] }];
  const context = (option: string, group: { title: string }) => ({ option, category: group.title });

  it('uses the short title visually, retains the accessible title and normalizes hashtag selections', () => {
    const model = buildTabbedMenuModel({ idPrefix: 'hobby', groups, context, selected: [' trail running '] });
    expect(model).toMatchObject({ layout: 'tabs', maxSelected: null, summary: null });
    expect(model.groups?.[0]).toMatchObject({
      id: 'hobby-group-active', label: 'Active', ariaLabel: 'Physical activities', palette: 'green', icon: 'hiking',
      items: [
        { id: 'hobby-trail-running', label: '#Trail Running', value: '#Trail Running', active: true, checked: true,
          kind: 'checkbox', closeOnSelect: false, removable: true, removeAriaLabel: 'Remove #Trail Running',
          context: { option: '#Trail Running', category: 'Physical activities' } },
        { id: 'hobby-cycling', active: false, checked: false, removable: false, icon: 'hiking', palette: 'green' }
      ]
    });
    expect(appMenuNormalizeStaticOption('  ##Mixed  ')).toBe('mixed');
    expect(appMenuNormalizeStaticOption('  ###  ')).toBe('');
    expect(appMenuNormalizeStaticOption('  ')).toBe('');
    expect(appMenuNormalizeStaticOption(null)).toBe('');
    expect(appMenuNormalizeStaticOption(undefined)).toBe('');
  });

  it('passes customized labels, removal rules and selection limits through to both menus', () => {
    const model = buildTabbedMenuModel({
      idPrefix: 'pick', groups, context, maxSelected: 1, selected: ['Cycling'], normalize: value => value,
      kind: 'radio', closeOnSelect: true, summary: { maxLabels: 1, counter: 'count' },
      groupIcon: () => 'favorite', groupLabel: group => group.title.toUpperCase(),
      groupAriaLabel: () => 'Options', groupPalette: () => 'violet',
      itemIcon: () => 'sports', itemPalette: () => 'teal', itemLabel: value => 'Choose ' + value,
      removable: (value, group, selected) => selected && group.title !== 'Physical activities',
      removeAriaLabel: value => 'Clear ' + value
    });
    expect(model.maxSelected).toBe(1);
    expect(model.summary).toEqual({ maxLabels: 1, counter: 'count' });
    expect(model.groups?.[0]).toMatchObject({
      label: 'PHYSICAL ACTIVITIES', icon: 'favorite', ariaLabel: 'Options', palette: 'violet'
    });
    expect(model.groups?.[0].items?.[1]).toMatchObject({
      label: 'Choose Cycling', icon: 'sports', palette: 'teal', kind: 'radio', checked: true,
      active: true, removable: false, removeAriaLabel: 'Clear Cycling', closeOnSelect: true
    });
  });

  it('keeps stable fallback identifiers when source labels contain punctuation only', () => {
    const result = buildTabbedMenuGroups({ idPrefix: 'g', context,
      groups: [{ title: 'My values', options: ['...', 'Rock & Roll!'] }, { title: '', options: [] }] });
    expect(result[0]).toMatchObject({ id: 'g-group-my-values', label: 'My values', items: [
      { id: 'g-item', checked: false }, { id: 'g-rock-roll', active: false }
    ] });
    expect(result[1].id).toBe('g-group-1');
  });

  it.each([
    ['active', 'green', 'hiking'], ['languages', 'blue', 'language'], ['social', 'blue', 'groups'],
    ['food', 'orange', 'restaurant'], ['family', 'orange', 'family_restroom'], ['ambition', 'amber', 'rocket_launch'],
    ['lifestyle', 'teal', 'eco'], ['mind', 'teal', 'self_improvement'], ['identity', 'cyan', 'public'],
    ['beliefs', 'purple', 'auto_awesome'], ['arts', 'violet', 'theater_comedy'], ['other', 'neutral', 'label']
  ])('pairs the %s tab with its palette and icon', (section, palette, icon) => {
    expect(appMenuPaletteFromToneClass('section-' + section)).toBe(palette);
    expect(appMenuIconFromToneClass('section-' + section)).toBe(icon);
  });
});
