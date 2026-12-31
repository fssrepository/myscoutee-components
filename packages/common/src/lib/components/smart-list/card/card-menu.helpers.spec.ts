import { buildCardMenuItems } from './card-menu.helpers';

describe('shared card action menus', () => {
  it('keeps chat request and decision destinations distinct from a single room', () => {
    const card = { menuActions: ['openNotificationChatRequests', 'openNotificationChats', 'openNotificationChat'] };
    expect(buildCardMenuItems(card, null, 'action', 'blue')).toMatchObject([
      { id: 'openNotificationChatRequests', label: 'contact.chat.requests' },
      { id: 'openNotificationChats', label: 'chats' },
      { id: 'openNotificationChat', label: 'chat' }
    ]);
  });

  it('distinguishes a personal block from a support case action', () => {
    const card = { menuActions: ['inviteMembers', 'blockUser'] };
    expect(buildCardMenuItems(card, null, 'tinted', 'default')).toMatchObject([
      { id: 'inviteMembers', icon: 'person_add', label: 'invite.members', palette: 'teal', context: { card } },
      { id: 'blockUser', icon: 'block', label: 'contact.chat.block', palette: 'danger', context: { card } }
    ]);
  });

  it.each([['action', 'blue'], ['tinted', 'default']] as const)('keeps %s surfaces, palettes and action contexts', (surface, palette) => {
    const card = { id: 'card', menuActions: ['edit', 'delete', 'addOrganizerNote', 'not-an-action', 'feature'] };
    const items = buildCardMenuItems(card, { source: 'list', card: 'old', action: 'old' }, surface, palette);
    expect(items.map(item => item.id)).toEqual(['edit', 'delete', 'addOrganizerNote', 'feature']);
    expect(items.map(item => item.palette)).toEqual(['brown', 'danger', palette, 'brown']);
    for (const item of items) {
      expect(item.surface).toBe(surface);
      expect(item.context).toMatchObject({ source: 'list', card, action: { id: item.id } });
      expect(item.context!.card).toBe(card);
    }
    expect(buildCardMenuItems(null, null, surface, palette)).toEqual([]);
  });
});

it('distinguishes actions requiring review from sharing and warnings', () => {
  const menuActions = ['cancelBooking', 'leaveEvent', 'share', 'approveRefund'] as const;
  const items = buildCardMenuItems({ menuActions }, null, 'action', 'default');
  expect(items.map(item => item.palette)).toEqual(['orange', 'teal', 'teal', 'teal']);
});
