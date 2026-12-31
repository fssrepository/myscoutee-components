import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DetailCard, HeaderCard, ImageCard, InfoCard, PairCard, PaymentCard, SingleCard, SingleRow, TextCard, WarpImageCard,
  type ImageCardData, type InfoCardData, type PairCardData, type PaymentCardData, type SingleCardData, type SingleRowData
} from './cards';
import { BackgroundImages } from '@shared/foundation/media/background-images';
import { UiProvider, type UiImageUrls } from './controls/ui';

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
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const images: UiImageUrls = {
  cardFallbackUrl: '/fallback.webp',
  resolveSourceUrl: url => url,
  variantUrl: (url, size) => url ? '/' + size + '/' + url : ''
};
const render = (view: ReactNode) => act(async () => root.render(view));
const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const click = (selector: string) => act(async () => element(selector).click());
async function key(selector: string, value: string) {
  const event = new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true });
  await act(async () => { element(selector).dispatchEvent(event); });
  return event.defaultPrevented;
}
async function choose(action: string) {
  await click('[data-guide-field="card-actions"]');
  await click('[data-guide-item="' + action + '"]');
}

it('advances a gallery from the keyboard, wraps, resets for the next row and ignores keys on child controls', async () => {
  vi.stubGlobal('Image', class {
    onload?: () => void;
    set src(_url: string) { this.onload?.(); }
  });
  const selected = vi.fn();
  const view = (id: string) => <UiProvider imageUrls={images}>
    <InfoCard card={{ id, title: 'Trail', imageUrls: ['one', 'two'], mediaFit: 'contain',
      selection: { selected: true, ariaLabel: 'Remove trail' } }} onSelect={selected} />
  </UiProvider>;
  const image = () => {
    const media = element('.ui-info-card__media');
    expect(media.classList.contains('ui-info-card__media--placeholder')).toBe(false);
    expect(media.querySelector('.ui-info-card__placeholder-icon')).toBeNull();
    return media.style.backgroundImage;
  };
  await render(view('a'));
  expect(image()).toContain('/medium/one');
  expect(element('article').tabIndex).toBe(0);
  expect(await key('article', 'Enter')).toBe(true);
  expect(image()).toContain('/medium/two');
  expect(await key('article', 'ArrowDown')).toBe(false);
  expect(await key('[aria-label="Remove trail"]', ' ')).toBe(false);
  expect(image()).toContain('/medium/two');
  expect(await key('article', ' ')).toBe(true);
  expect(image()).toContain('/medium/one');
  await click('article');
  await render(view('b'));
  expect(image()).toContain('/medium/one');
  expect(selected).not.toHaveBeenCalled();
});

it('separates asset actions, selection, counters and menu choices from opening the asset', async () => {
  const card: InfoCardData = {
    id: 'asset:tent', title: 'Tent', clickable: true, groupLabel: 'Camp', surfaceTone: 'published',
    titleLines: 1, i18nIgnoreContent: true, textSize: 'large', state: 'active', accentHue: 80,
    mediaMode: 'title', mediaTone: 'neutral', mediaTitle: 'Available', mediaSubtitle: 'This weekend',
    leadingIcon: { icon: 'camping', palette: 'green' }, metaRows: ['4 seats', 'Hidden'], metaRowsLimit: 1,
    description: 'Shared equipment', detailRows: ['Serial 42'], detailStyle: 'mono',
    mediaStart: { variant: 'toggle', tone: 'green', label: 'Save', selectedLabel: 'Saved', selected: true,
      icon: 'favorite_border', selectedIcon: 'favorite', guideFieldId: 'save-asset', progressRing: true,
      pendingCount: 20, imageUrl: '/owner.png', leadingAccessory: { icon: 'group', label: 'Team' } },
    mediaEnd: { label: 'Read only', interactive: false },
    mediaBottomStart: { label: 'Today', detailIcon: 'schedule', detailLabel: '09:00' },
    mediaBottomEnd: { label: 'Booked' },
    footerChips: [{ label: 'Owner', actionId: 'contactOwner', toneClass: 'owner' },
      { label: 'Borrow', actionId: 'borrowAsset', ariaLabel: 'Request loan', icon: 'add' },
      { label: 'Static', actionId: 'unknown' }, { label: 'Shared' }],
    selection: { selected: true, disabled: true, ariaLabel: 'Locked' },
    menuActions: ['editAsset', 'unknown'], menuTitle: 'Actions', menuBadgeCount: 4
  };
  const onSelect = vi.fn(), onAction = vi.fn(), onSelectionChange = vi.fn(), onMenuSelect = vi.fn();
  await render(<InfoCard card={{...card, menuPosition:'bottom-right'}}/>);
  expect(element('.ui-info-card__actions--bottom')).not.toBeNull();
  await render(<InfoCard headingLevel={2} {...{ card, onSelect, onAction, onSelectionChange, onMenuSelect }} />);
  expect(element('.ui-info-card__actions--bottom')).toBeNull();
  expect(element('h4').getAttribute('aria-level')).toBe('2');
  expect(element('.ui-info-card__media-title-content').textContent).toContain('Available');
  expect(host.textContent).not.toContain('Hidden');
  expect(element('.ui-info-card__detail-row--mono').textContent).toBe('Serial 42');
  expect(element('.ui-info-card__pending-badge').textContent).toBe('9+');
  expect(element('.ui-info-card__actions .card-badge').textContent).toBe('4');
  expect(element('[data-guide-field="save-asset"]').getAttribute('aria-label')).toBe('Saved');
  expect(host.querySelectorAll('button.ui-info-card__overlay-action')).toHaveLength(1);
  expect(host.querySelectorAll('button.ui-info-card__footer-chip')).toHaveLength(2);
  await click('[aria-label="Locked"]');
  await click('[data-guide-field="save-asset"]');
  await click('.owner');
  await click('[aria-label="Request loan"]');
  await choose('editAsset');
  expect(onSelectionChange).not.toHaveBeenCalled();
  expect(onAction.mock.calls).toEqual([['start', card], ['contactOwner', card], ['borrowAsset', card]]);
  expect(onMenuSelect).toHaveBeenCalledExactlyOnceWith('editAsset', card);
  expect(onSelect).not.toHaveBeenCalled();
  await key('article', 'Enter');
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(card);
});

it('reclaims empty title and header lines for descriptions and supplies a missing image indicator', async () => {
  const card: InfoCardData = { id: 'note', title: ' ', titleLines: 2, description: 'Weather', descriptionLines: 3 };
  await render(<InfoCard card={card} />);
  expect(element('article').style.getPropertyValue('--ui-info-card-description-lines')).toBe('6');
  expect(host.querySelector('h4')).toBeNull();
  expect(element('.ui-info-card__placeholder-icon').textContent).toBe('image_not_supported');
  expect(element('article').hasAttribute('role')).toBe(false);
  await render(<InfoCard card={{ ...card, metaRows: ['Yesterday'] }} />);
  expect(element('.ui-info-card__meta-row').textContent).toBe('Yesterday');
  expect(element('article').style.getPropertyValue('--ui-info-card-description-lines')).toBe('5');
});

it('opens a keyboard action menu with only supported choices and preserves the underlying title card', async () => {
  const card: InfoCardData = {
    id: 'walk', title: 'Sunday walk', mediaMode: 'title', mediaIcon: 'hiking', clickable: true,
    menuActions: ['unsupported', 'joinWaitlist', 'leaveEvent'], detailRows: ['Five places'],
    mediaEnd: { icon: 'share', ariaLabel: 'Share route', disabled: true }
  };
  const onSelect = vi.fn(), onMenuSelect = vi.fn();
  await render(<InfoCard {...{ card, onSelect, onMenuSelect }}/>);
  expect(element('.ui-info-card__media-title-content strong').textContent).toBe(card.title);
  expect(element('[aria-label="Share route"]').hasAttribute('disabled')).toBe(true);
  expect(await key('[data-guide-field="card-actions"]', 'ArrowDown')).toBe(true);
  expect(element('[role="menu"]').getAttribute('aria-label')).toBe(card.title);
  expect(document.querySelector('[data-guide-item="unsupported"]')).toBeNull();
  expect(document.activeElement).toBe(element('[data-guide-item="joinWaitlist"]'));
  await key('[data-guide-item="joinWaitlist"]', 'End');
  expect(document.activeElement).toBe(element('[data-guide-item="leaveEvent"]'));
  await click('[data-guide-item="leaveEvent"]');
  expect(onMenuSelect).toHaveBeenCalledExactlyOnceWith('leaveEvent', card);
  expect(onSelect).not.toHaveBeenCalled();
});

it('keeps a linked article title independent of the card action', async () => {
  const onSelect = vi.fn();
  const link = <a href="/news" onClick={event => event.preventDefault()}><span>News</span></a>;
  await render(<InfoCard card={{id: 'news', title: 'News', clickable: true}} cardTitle={link} onSelect={onSelect} />);
  expect(element('h4 a').getAttribute('href')).toBe('/news');
  await click('h4 a span');
  expect(onSelect).not.toHaveBeenCalled();
  await click('article');
  expect(onSelect).toHaveBeenCalledOnce();
  await render(<DetailCard card={{title: 'News', contentHtml: '<p>Story</p>'}} cardTitle={link} />);
  expect(element('h2 a').getAttribute('href')).toBe('/news');
  expect(element('h2').textContent).toBe('News');
});

it('shows the chat timestamp separately from the unread count and clears it on a row update', async () => {
  const card = {id: 'chat', title: 'Team', dateIso: '2026-03-07T08:30:00Z', unread: 2};
  await render(<SingleRow card={{...card, timestampLabel: '07/03/26 08:30'}} />);
  const time = element('article > time.ui-single-row__timestamp');
  expect(time.getAttribute('datetime')).toBe(card.dateIso);
  expect(time.textContent).toBe('07/03/26 08:30');
  expect(element('.ui-single-row__corner-counter').textContent).toBe('2');
  await render(<SingleRow card={{...card, dateIso: null, timestampLabel: 'Yesterday'}} />);
  expect(element('time')).toBe(time);
  expect(time.hasAttribute('datetime')).toBe(false);
  expect(time.textContent).toBe('Yesterday');
  await render(<SingleRow card={card} />);
  expect(host.querySelector('time')).toBeNull();
});

it('keeps notification menu and keyboard activation distinct and replaces the unread counter after marking read', async () => {
  const card: SingleRowData = {
    id: 'notification', title: 'New comment', subtitle: 'Club', detail: 'Meeting', metaRows: ['Yesterday'],
    avatarUrl: 'alice', avatarAriaLabel: 'Alice', avatarShape: 'rounded', avatarToneClass: 'active',
    sideLabel: 'Chat', sideLabelIcon: 'chat', palette: 'blue', surfaceTone: 'info',
    badges: [{ label: 'Member', position: 'inline', palette: 'cyan', title: 'Participant' },
      { label: 'Urgent', position: 'top-right', tone: 'danger', ariaLabel: 'Priority', className: 'priority' },
      { label: 'Pending', icon: 'schedule' }],
    menuActions: ['openNotificationChat', 'markNotificationRead'], unread: 11, badgeCount: 3
  };
  const onSelect = vi.fn(), onMenuSelect = vi.fn();
  await render(<SingleRow card={{...card, menuPosition:'top-right'}}/>);
  expect(element('.ui-single-row--menu-top-right')).not.toBeNull();
  await render(<UiProvider imageUrls={images}><SingleRow {...{ card, onSelect, onMenuSelect }} /></UiProvider>);
  expect(element('[aria-label="Alice"] img').getAttribute('src')).toBe('/small/alice');
  expect(element('.ui-single-row__headline [title]').textContent).toBe('Member');
  expect(element('.ui-single-row__top-right .priority').textContent).toBe('Urgent');
  expect(element('.ui-single-row__side').textContent).toContain('Pending');
  expect(element('.ui-single-row__corner-counter').textContent).toBe('9+');
  expect(host.querySelector('.ui-single-row__side .card-badge')).toBeNull();
  await choose('markNotificationRead');
  expect(onMenuSelect).toHaveBeenCalledExactlyOnceWith('markNotificationRead', card);
  expect(onSelect).not.toHaveBeenCalled();
  await key('article', ' ');
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(card);
  await render(<SingleRow card={{ ...card, progressRing: true }} onMenuSelect={onMenuSelect} />);
  expect(element('article').getAttribute('aria-busy')).toBe('true');
  expect(element('.ui-single-row__avatar img').getAttribute('src')).toBe('alice');
  expect(element('[data-guide-field="card-actions"]').hasAttribute('disabled')).toBe(true);
  await click('[data-guide-field="card-actions"]');
  expect(document.querySelector('[data-guide-item="markNotificationRead"]')).toBeNull();
  await render(<SingleRow card={{ ...card, avatarUrl: '', avatarInitials: 'AL', clickable: false, unread: 0,
    progressRing: false, sideLabelTone: 'success' }} onSelect={onSelect} />);
  expect(element('.ui-single-row__avatar').textContent).toBe('AL');
  expect(element('[data-guide-field="card-actions"]').hasAttribute('disabled')).toBe(false);
  expect(element('.ui-single-row__side .card-badge').textContent).toBe('3');
  await click('article');
  expect(onSelect).toHaveBeenCalledOnce();
  await render(<SingleRow card={{ id: 'system', title: 'Update', icon: 'system_update' }} />);
  expect(element('.ui-single-row__avatar').textContent).toBe('system_update');
});

it('isolates profile editing from its enclosing row and disables it while saving', async () => {
  const onEdit = vi.fn(), row = vi.fn();
  const view = (saving: boolean) => <div onClick={row}>
    <HeaderCard avatarStart={<span>Online</span>} editGuideField="edit-profile" onEdit={onEdit} model={{
      title: 'Alice', gender: 'woman', initials: 'AL', statusClass: 'online', meta: 'Operations',
      metaIcon: 'settings', admin: true, showEdit: true, editAriaLabel: 'Edit profile', editDisabled: saving,
      badgeLabel: 'ADMIN', badgeStyle: { color: 'blue' }, showRing: saving, ringTitle: 'Saving'
    }} />
  </div>;
  await render(view(true));
  expect(element('.header-card__badge').textContent).toBe('ADMIN');
  expect(element('.header-card__avatar-start').textContent).toBe('Online');
  expect(element('.header-card__meta').textContent).toContain('Operations');
  await click('[data-guide-field="edit-profile"]');
  expect(onEdit).not.toHaveBeenCalled();
  await render(view(false));
  await click('[aria-label="Edit profile"]');
  expect(onEdit).toHaveBeenCalledOnce();
  expect(row).not.toHaveBeenCalled();
  await render(<HeaderCard model={{ meta: 'Paris', showRing: true, ringState: 'loading', showEdit: true }}/>);
  expect(element('.header-card__meta .mat-icon').textContent).toBe('location_on');
  expect(element('button').getAttribute('aria-label')).toBe('edit');
});

it('routes interactive text badges and selection separately from their parent, with a passive read-only variant', async () => {
  const parent = vi.fn(), toggle = vi.fn(), badge = vi.fn(), menu = vi.fn();
  await render(<section onClick={parent}>
    <TextCard title="Trip" subtitle="Day one" icon="hiking" meta="Friday" tone="blue" accentHue={218}
      detail={['Meet 08:00', 'Return 17:00']}
      badge={{ label: '€15', icon: 'sell', tone: 'price', interactive: true, position: 'end', ariaLabel: 'Fare' }}
      statusBadge={{ label: 'Available', tone: 'success', icon: 'done', ariaLabel: 'Open' }}
      selection={{ selected: false }} menu={{ items: [{ id: 'details', label: 'Details' }] }}
      onBadgeClick={badge} onSelectionToggle={toggle} onMenuSelect={menu} />
  </section>);
  expect(host.querySelectorAll('.ui-text-card__detail')).toHaveLength(2);
  expect(element('[aria-label="Open"]').textContent).toContain('Available');
  await click('[aria-label="Fare"]');
  await click('[aria-label="select"]');
  expect(parent).not.toHaveBeenCalled();
  await choose('details');
  expect(badge).toHaveBeenCalledExactlyOnceWith(expect.any(Event));
  expect(toggle).toHaveBeenCalledExactlyOnceWith(expect.any(Event));
  expect(menu).toHaveBeenCalledExactlyOnceWith('details');
  await render(<TextCard title="Full" detail="Waitlist" disabled badge={{ label: 'Sold out' }}
    statusBadge={{ label: 'Closed' }} selection={{ selected: true, disabled: true, ariaLabel: 'Locked' }}
    onSelectionToggle={toggle} />);
  expect(element('.ui-text-card__detail').textContent).toBe('Waitlist');
  expect(element('.ui-text-card__badge').tagName).toBe('SPAN');
  expect(element('[aria-label="Locked"]').getAttribute('aria-pressed')).toBe('true');
  await click('[aria-label="Locked"]');
  expect(toggle).toHaveBeenCalledOnce();
});

it('keeps overlaid image actions in their corners, with selected icons and a separate menu', async () => {
  const card: ImageCardData = {
    id: 'photo', title: 'Summit', layout: 'overlay', frame: 'compact', mediaFit: 'contain',
    imageUrl: 'summit.jpg', label: 'Today', aspectRatio: '4 / 3', toneClass: 'featured', accentHue: 200,
    subtitle: 'West peak', detail: '3 km', descriptionLines: 2,
    statusChip: { label: 'Shared', tone: 'success', icon: 'group', ariaLabel: 'Shared photo', className: 'team' },
    badge: { label: 'New' },
    menu: { position: 'bottom-left', items: [{ id: 'report', label: 'Report' }] },
    mediaActions: [
      { id: 'like', icon: 'favorite_border', selected: true, selectedIcon: 'favorite', guideFieldId: 'like',
        ariaLabel: 'Unlike', tone: 'accent', className: 'favorite' },
      { id: 'share', icon: 'share', position: 'bottom-right', selected: false }
    ]
  };
  const onAction = vi.fn(), onMenuSelect = vi.fn(), onSelect = vi.fn();
  await render(<UiProvider imageUrls={images}>
    <ImageCard {...{ card, onAction, onSelect, onMenuSelect }}/>
  </UiProvider>);
  expect(element('article').style.backgroundImage).toContain('/medium/summit.jpg');
  expect(element('.ui-image-card__actions--top-right .favorite').textContent).toBe('favorite');
  expect(element('[aria-label="Unlike"]').getAttribute('aria-pressed')).toBe('true');
  expect(element('[aria-label="Shared photo"]').textContent).toContain('Shared');
  expect(element('.ui-image-card__badge').textContent).toBe('New');
  await click('[data-guide-field="like"]');
  await click('.ui-image-card__actions--bottom-right button');
  await choose('report');
  expect(onAction.mock.calls).toEqual([['like', card], ['share', card]]);
  expect(onMenuSelect).toHaveBeenCalledExactlyOnceWith('report', card);
  expect(onSelect).not.toHaveBeenCalled();
  await key('article', 'Enter');
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(card);
});

it('uses different placeholders for missing stacked and overlay images and keeps stacked artwork off the text', async () => {
  const card = { id: 'p', title: 'Day trip', label: 'Friday', placeholderLabel: 'No photo' };
  await render(<ImageCard card={card} />);
  expect(element('.ui-image-card__media').textContent).toContain('No photo');
  expect(element('.ui-image-card__label').textContent).toBe('Friday');
  await render(<ImageCard card={{ ...card, imageUrl: '/trip.jpg' }} />);
  expect(element('.ui-image-card__media').style.backgroundImage).toContain('/trip.jpg');
  expect(element('article').style.backgroundImage).toBe('');
  await render(<ImageCard card={{ ...card, layout: 'overlay', placeholderIcon: 'landscape',
    statusChip: { icon: 'lock' }, menu: { items: [] } }} />);
  expect(element('.ui-image-card__overlay-placeholder').textContent).toContain('landscape');
  expect(host.querySelector('button')).toBeNull();
});

it('distinguishes informative and decorative detail images and updates sanitized content', async () => {
  const card = { title: 'Guide', contentHtml: '<p>One</p>', imageUrl: '/lake.jpg' };
  await render(<DetailCard card={{ ...card, imageAlt: 'Lake' }} imagePosition="end"/>);
  expect(element('.ui-detail-card--reverse [role="img"]').getAttribute('aria-label')).toBe('Lake');
  await render(<DetailCard card={{ ...card, contentHtml: '<b>Two</b><a href="javascript:bad()">Link</a>' }}/>);
  expect(element('.ui-detail-card__image').getAttribute('aria-hidden')).toBe('true');
  expect(element('b').textContent).toBe('Two');
  expect(element('a').hasAttribute('href')).toBe(false);
});

it('renders translated warp headings with the host fallback artwork and per-card illustration slices', async () => {
  const preload = vi.spyOn(BackgroundImages, 'preloadImageUrl').mockResolvedValue(true);
  const card = { id: 'start', index: '01', titleKey: 'intro.title', title: 'Start',
    messageKey: 'intro.message', message: 'Choose a place' };
  await render(<UiProvider imageUrls={images} translate={(key, fallback) => key === 'intro.title' ? 'Begin' : fallback || key}>
    <WarpImageCard card={card} headingLevel={2}/>
  </UiProvider>);
  expect(element('h3[aria-level="2"]').textContent).toBe('Begin');
  expect(element('p').textContent).toBe('Choose a place');
  expect(element('.ui-warp-image-card__visual-image').style.backgroundImage).toContain('/fallback.webp');
  expect(preload).toHaveBeenLastCalledWith('/fallback.webp', {fetchPriority:'auto'});
  await render(<WarpImageCard imagePriority="low" card={{ ...card, imageUrl: '/map.jpg', sliceX: '45%', sliceY: '30%', tone: 'pink' }}/>);
  expect(preload).toHaveBeenLastCalledWith('/map.jpg', {fetchPriority:'low'});
  const visual = element('.ui-warp-image-card--pink .ui-warp-image-card__visual');
  expect(visual.style.getPropertyValue('--warp-image-slice-x')).toBe('45%');
  expect(visual.style.getPropertyValue('--warp-image-slice-y')).toBe('30%');
  expect(element('.ui-warp-image-card__visual-image').style.backgroundImage).toContain('/map.jpg');
});

const payment: PaymentCardData = {
  id: 'method', provider: 'stripe', brand: 'Visa', last4: '1234', expiryMonth: 7, expiryYear: 2030,
  cardholderName: 'Alex Lee', artworkUrl: '/card.png', selected: true,
  paymentMenuActions: [{ id: 'delete', label: 'Remove', icon: 'delete' }]
};

it('masks payment details and separates payment method selection from management actions', async () => {
  const onSelect = vi.fn(), onMenuSelect = vi.fn();
  await render(<PaymentCard selectable card={payment} {...{ onSelect, onMenuSelect }}/>);
  expect(element('article').getAttribute('aria-pressed')).toBe('true');
  expect(element('.payment-card__number').textContent).toBe('•••• •••• •••• 1234');
  expect(element('.payment-card__footer').textContent).toContain('07/30');
  await choose('delete');
  expect(onMenuSelect).toHaveBeenCalledExactlyOnceWith('delete', payment);
  expect(onSelect).not.toHaveBeenCalled();
  await key('article', ' ');
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(payment);
});

it('prioritizes expiration over reconnect and update and hides management actions while an update is needed', async () => {
  const renderPayment = (changes: Partial<PaymentCardData>) => render(<PaymentCard card={{ ...payment, ...changes }} />);
  await renderPayment({ expired: true, requiresRetokenization: true, updateNeeded: true });
  expect(element('.payment-card__status').textContent).toBe('payment.card.expired');
  expect(element('article').getAttribute('aria-label')).toContain('payment.card.expired');
  expect(element('article').hasAttribute('aria-pressed')).toBe(false);
  await renderPayment({ requiresRetokenization: true, updateNeeded: true });
  expect(element('.payment-card__status').textContent).toBe('payment.card.reconnect');
  expect(host.querySelector('[data-guide-field="card-actions"]')).toBeTruthy();
  await renderPayment({ updateNeeded: true });
  expect(element('.payment-card__status').textContent).toBe('payment.card.update.needed');
  expect(host.querySelector('button')).toBeNull();
  await renderPayment({ loading: true });
  expect(element('article').getAttribute('aria-label')).toBe('payment.registration.pending');
  expect(host.textContent).not.toContain('1234');
  expect(host.textContent).not.toContain('Alex Lee');
  await renderPayment({ loading: true, loadingLabel: 'Checking method' });
  expect(element('.payment-card__loader').textContent).toContain('Checking method');
});

it('opens the intended related profile, selects the requested slide and resets when a single card is recycled', async () => {
  vi.stubGlobal('Image', class {
    onload?: () => void;
    set src(_url:string) { this.onload?.(); }
  });
  const card: SingleCardData = {
    rowId: 'rating', presentation: 'fullscreen', state: 'active', stackClasses: ['featured'],
    slides: [{ imageUrl: '', placeholderLabel: 'No picture' },
      { imageUrl: '/alex.jpg', primaryLine: 'Alex', secondaryLine: 'Paris' }],
    initialActiveIndex: 1, profileView: { userId: 'alex' }, statusBadgeLabel: 'Active',
    badge: { label: '8', action: 'click', ariaLabel: 'Score', className: 'score' },
    contextBadge: { icon: 'group', label: 'Friend', ariaLabel: 'Open friend', profileView: { userId: 'sam' } }
  };
  const onSelect = vi.fn(), onAction = vi.fn();
  await render(<SingleCard {...{ card, onSelect, onAction }}/>);
  expect(element('.activities-rate-profile-layer').style.backgroundImage).toContain('/alex.jpg');
  expect(element('.activities-rate-profile-line-secondary').textContent).toBe('Paris');
  expect(element('.shared-card-status-badge').textContent).toBe('Active');
  await click('[aria-label="profile.related.open.aria"]');
  await click('[aria-label="Open friend"]');
  await click('[aria-label="Score"]');
  await click('[aria-label="profile.photo.select.aria 1"]');
  expect(element('.activities-rate-profile-line-primary').textContent).toBe('No picture');
  expect(onAction.mock.calls).toEqual([['alex', card], ['sam', card], ['badge', card]]);
  expect(onSelect).not.toHaveBeenCalled();
  await key('article', 'Enter');
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(card);
  await render(<SingleCard card={{ ...card, rowId: 'other', initialActiveIndex: 9,
    contextBadge: { label: 'Guest' }, badge: { label: 'Hidden', action: 'none' } }} />);
  expect(element('[aria-label="profile.photo.select.aria 2"]').getAttribute('aria-pressed')).toBe('true');
  expect(element('.shared-card-context-avatar-badge').hasAttribute('disabled')).toBe(true);
  expect(element('.activities-rate-score-badge').tagName).toBe('SPAN');
  await render(<SingleCard card={{ rowId: 'empty', slides: [] }}/>);
  expect(host.querySelector('button')).toBeNull();
  expect(host.textContent).not.toContain('Alex');
});

it('preserves independent pair photos during resizing and restores the new pair’s configured split', async () => {
  const card: PairCardData = {
    rowId: 'friends', presentation: 'fullscreen', split: { initialPercent: 35 },
    initialActiveIndexByKey: { right: 1 },
    slots: ['left', 'right'].map(key => ({
      key, label: key, profileView: { userId: key }, statusBadgeLabel: key + ' status',
      slides: [1, 2].map(n => ({ imageUrl: '/' + key + n + '.jpg', primaryLine: key + n }))
    })),
    badge: { label: 'Score', action: 'menu' }
  };
  const onSelect = vi.fn(), onMenuSelect = vi.fn(), onAction = vi.fn();
  const split = () => element('.activities-rate-pair-fullscreen-grid').style.getPropertyValue('--pair-split-percent');
  await render(<PairCard {...{ card, onSelect, onMenuSelect, onAction }}/>);
  expect(split()).toBe('35%');
  expect(host.textContent).toContain('left1');
  expect(host.textContent).toContain('right2');
  await click('.activities-rate-pair-inline-card-start .image-stack-line:last-child');
  await click('.activities-rate-pair-inline-card-end .shared-card-profile-view-btn');
  await click('.activities-rate-score-badge');
  const range = element('[data-guide-field="pair-resize"]');
  await act(async () => {
    range.click();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(range, '60');
    range.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(split()).toBe('60%');
  expect(host.textContent).toContain('left2');
  expect(host.textContent).toContain('right2');
  expect(onSelect).not.toHaveBeenCalled();
  expect(onAction).toHaveBeenCalledExactlyOnceWith('right', card);
  expect(onMenuSelect).toHaveBeenCalledExactlyOnceWith('badge', card);
  await render(<PairCard card={{ ...card, rowId: 'next', split: { initialPercent: 45 },
    badge: { label: 'Saving', action: 'click', pending: true } }} onAction={onAction} />);
  expect(split()).toBe('45%');
  expect(host.textContent).toContain('left1');
  await click('.activities-rate-score-badge');
  expect(onAction).toHaveBeenCalledOnce();
});

describe.each(['single','pair'] as const)('%s rating card',kind => {
  const selector = '[data-ui=app-' + kind + '-card]';
  const slides = [{imageUrl:'/one.jpg',primaryLine:'First'},{imageUrl:'/two.jpg',primaryLine:'Second'}];
  const profileView = {userId:' user-1 ',label:'Person'};
  const slots = [{key:'left',label:'Left',slides,profileView},{key:'right',label:'Right',slides}];
  const base = {rowId:'rating-1',groupLabel:'Group',badge:{label:'5',ariaLabel:'Rating'}};
  const single:SingleCardData = {...base,slides,profileView};
  const pair:PairCardData = {...base,slots};
  const card = kind === 'single' ? single : pair;
  type Shared = Pick<SingleCardData, 'badge'|'presentation'|'state'|'rowId'>;
  const view = (changes?:Partial<Shared>, events = {}) => kind === 'single' ?
    <SingleCard card={changes ? {...single,...changes} : single} imagesEnabled={false} {...events}/> :
    <PairCard card={changes ? {...pair,...changes} : pair} imagesEnabled={false} {...events}/>;

  it('keeps badge and trimmed profile actions separate from card selection', async () => {
    const onAction = vi.fn(), onSelect = vi.fn();
    const pointerDown = vi.fn();
    await render(<div onPointerDown={pointerDown}>{view(undefined,{onAction,onSelect})}</div>);
    const badge = element('.activities-rate-score-badge');
    expect(badge.tagName).toBe('BUTTON');
    expect(badge.classList.contains('activities-rate-score-badge-' + (kind === 'single' ? 'floating' : 'between'))).toBe(true);
    act(() => { badge.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true})); });
    expect(pointerDown).not.toHaveBeenCalled();
    await click('[data-guide-field=score]');
    await click('.shared-card-profile-view-btn');
    expect(onAction.mock.calls).toEqual([['badge',card],['user-1',card]]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('supplies the original trigger and row to a badge menu and keeps disabled scores static', async () => {
    const onMenuRequest = vi.fn(), onMenuSelect = vi.fn(), onAction = vi.fn();
    const events = {onMenuRequest,onMenuSelect,onAction};
    const badge = {label:'Score',action:'menu' as const};
    await render(view({badge},events));
    const triggerElement = element('.activities-rate-score-badge');
    await click('.activities-rate-score-badge');
    expect(onMenuRequest).toHaveBeenCalledExactlyOnceWith({id:base.rowId,card:{...card,badge},actions:[],badge,triggerElement});
    expect(onMenuSelect).not.toHaveBeenCalled();
    await render(view({badge:{label:'Received',action:'none',disabled:true,layout:'pair-overlap'}},events));
    const score = element('.activities-rate-score-badge');
    expect(score.tagName).toBe('SPAN');
    for (const suffix of ['floating','between','floating-pair-overlap']) {
      expect(score.classList.contains('activities-rate-score-badge-' + suffix)).toBe(true);
    }
    expect(score.classList.contains('is-disabled')).toBe(true);
    await click('.activities-rate-score-badge');
    expect(onAction).not.toHaveBeenCalled();
    expect(onMenuRequest).toHaveBeenCalledOnce();
  });

  it('blinks only on a score change within the same row for 420ms', async () => {
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
    await render(view());
    expect(host.querySelector('.is-blink')).toBeNull();
    await render(view({badge:{label:'6'}}));
    const badge = element('.activities-rate-score-badge');
    expect(badge.classList.contains('is-blink')).toBe(true);
    act(() => {vi.advanceTimersByTime(419);});
    expect(badge.classList.contains('is-blink')).toBe(true);
    act(() => {vi.advanceTimersByTime(1);});
    expect(badge.classList.contains('is-blink')).toBe(false);
    await render(view({badge:{label:'9'},rowId:'other'}));
    expect(host.querySelector('.is-blink')).toBeNull();
  });

  it('replaces the slides and clears fullscreen-only state on return to the list', async () => {
    await render(view());
    expect(element(selector).dataset.cardPresentation).toBe('list');
    expect(element(selector + ' > article').dataset.groupLabel).toBe('Group');
    const fresh = [{imageUrl:'',primaryLine:'Fresh',secondaryLine:'Details'}];
    const state = {presentation:'fullscreen' as const,state:'leaving' as const};
    await render(kind === 'single' ?
      <SingleCard card={{...single,...state,slides:fresh}}/> :
      <PairCard card={{...pair,...state,slots:slots.map(slot => ({...slot,slides:fresh}))}}/>);
    const article = element('.activities-rates-fullscreen > article');
    expect(article.classList.contains('activities-rates-fullscreen-card-leaving')).toBe(true);
    expect(article.hasAttribute('data-group-label')).toBe(false);
    expect(article.textContent).toContain('Fresh');
    expect(article.textContent).toContain('Details');
    expect(article.textContent).not.toContain('First');
    await render(view());
    expect(element(selector + ' > article').dataset.groupLabel).toBe('Group');
    expect(element('article').style.width).toBe('');
    expect(element('article').style.height).toBe('');
    expect(host.querySelector('.activities-rates-fullscreen')).toBeNull();
  });

  it.each([false,true])('resizes with the available shell and releases observers, compact = %s', async compact => {
    vi.stubGlobal('innerWidth',compact ? 400 : 1024);
    let measure!: () => void;
    const disconnect = vi.fn(), observe = vi.fn();
    vi.stubGlobal('ResizeObserver',class {
      constructor(callback:() => void) { measure = callback; }
      observe = observe;
      disconnect = disconnect;
    });
    await render(view({presentation:'fullscreen',state:'active'}));
    const shell = element('.activities-rates-fullscreen');
    expect(observe).toHaveBeenCalledWith(shell);
    Object.defineProperties(shell,{clientWidth:{configurable:true,value:360},clientHeight:{value:600}});
    act(() => measure());
    const article = element('article');
    const height = kind === 'single' ? compact ? 640 : 480 : compact ? 600 : 270;
    expect(article.style.width).toBe('360px');
    expect(article.style.height).toBe(height + 'px');
    expect(element(selector).style.height).toBe('100%');
    Object.defineProperty(shell,'clientWidth',{value:180});
    act(() => measure());
    expect(article.style.width).toBe('180px');
    await render(null);
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('restores image choices independently across a virtualized row remount and clears the loading pulse', async () => {
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
    await render(view());
    const guide = kind === 'pair' ? 'pair-images' : 'image-switch';
    expect(host.querySelector('[data-guide-field=' + guide + ']')).not.toBeNull();
    await click('.image-stack-line:last-child');
    expect(host.querySelector('.is-pane-loading')).not.toBeNull();
    act(() => {vi.advanceTimersByTime(500);});
    expect(host.querySelector('.is-pane-loading')).toBeNull();
    await render(null);
    await render(view());
    const choices = Array.from(host.querySelectorAll('.image-stack-line'),node => node.getAttribute('aria-pressed'));
    expect(choices).toEqual(kind === 'single' ? ['false','true'] : ['false','true','true','false']);
    expect(element('.activities-rate-profile-line-primary').textContent).toBe('Second');
    await render(view({presentation:'fullscreen',state:'leaving'}));
    expect(host.querySelector('button.image-stack-line')).toBeNull();
    expect(host.querySelectorAll('span.image-stack-line')).toHaveLength(choices.length);
  });
});

it('stops active compact pair resizing when the split handle is hidden', async () => {
  vi.stubGlobal('innerWidth',400);
  const card:PairCardData = {rowId:'pair',presentation:'fullscreen',state:'active',
    slots:['left','right'].map(key => ({key,label:key,slides:[]}))};
  const onSelect = vi.fn();
  const view = (showSplitHandle:boolean) => <PairCard {...{card,showSplitHandle,onSelect}}/>;
  await render(view(true));
  const split = element('.activities-rate-pair-inline-grid');
  split.getBoundingClientRect = () => new DOMRect(0,0,400,400);
  const selector = '[data-guide-field=pair-resize]';
  const move = (target:EventTarget,type:string,clientX:number,pointerId=1) => act(() => {
    target.dispatchEvent(Object.assign(new MouseEvent(type,{bubbles:true,cancelable:true,clientX}),{pointerId}));
  });
  const position = () => split.style.getPropertyValue('--pair-split-percent');
  move(element(selector),'pointerdown',200);
  move(window,'pointermove',300,2);
  expect(position()).toBe('50%');
  move(window,'pointermove',300);
  expect(position()).toBe('75%');
  await render(view(false));
  expect(host.querySelector(selector)).toBeNull();
  expect(host.querySelector('.is-resizing')).toBeNull();
  move(window,'pointermove',0);
  await render(view(true));
  expect(position()).toBe('75%');
  await key(selector,'ArrowLeft');
  expect(position()).toBe('74%');
  move(element(selector),'pointerdown',180);
  move(window,'pointerup',180,2);
  expect(split.classList.contains('is-resizing')).toBe(true);
  move(window,'pointercancel',180);
  expect(split.classList.contains('is-resizing')).toBe(false);
  move(window,'pointermove',300);
  expect(position()).toBe('74%');
  await click(selector);
  expect(onSelect).not.toHaveBeenCalled();
});

it('retains a plain header badge, a text-labelled action and the icon-only overlay dispatch target', async () => {
  const onAction = vi.fn(), onBadgeClick = vi.fn();
  const card:InfoCardData = {id:'route',title:'Day trip',mediaStart:{icon:'map'}};
  await render(<>
    <HeaderCard model={{title:'Profile',badgeLabel:'Member'}}/>
    <TextCard title="Offer" badge={{label:'Free',interactive:true}} onBadgeClick={onBadgeClick}/>
    <InfoCard card={card} onAction={onAction}/>
  </>);
  expect(element('.header-card__badge').textContent).toBe('Member');
  expect(element('.header-card__badge').hasAttribute('style')).toBe(false);
  expect(element('.ui-text-card__badge').textContent).toBe('Free');
  expect(element('.ui-text-card__badge').hasAttribute('aria-label')).toBe(false);
  await click('.ui-text-card__badge');
  await click('[data-guide-field=card-badge-start]');
  expect(onBadgeClick).toHaveBeenCalledOnce();
  expect(onAction).toHaveBeenCalledExactlyOnceWith('start',card);
});

it('requests the intended photo variant and enables the slide guide only on the active card', async () => {
  const variantUrl = vi.fn(images.variantUrl);
  const card:SingleCardData = {
    rowId:'photo',descriptionLines:3,guideImageSwitch:true,slides:[
      {imageUrl:'a.webp',secondaryLine:'Long description'},{imageUrl:'b.webp'}
    ]
  };
  const view = (active:boolean) => <UiProvider imageUrls={{...images,variantUrl}}>
    <SingleCard imagesEnabled={false} card={active ? {...card,presentation:'fullscreen',state:'active'} : card}/>
  </UiProvider>;
  await render(view(false));
  expect(variantUrl).toHaveBeenCalledWith('a.webp','medium');
  expect(host.querySelector('[data-guide-field=image-switch]')).toBeNull();
  const line = element('.activities-rate-profile-line-clamped');
  expect(line.style.getPropertyValue('--description-lines')).toBe('3');
  expect(line.textContent).toBe('Long description');
  await render(view(true));
  expect(variantUrl).toHaveBeenCalledWith('a.webp','large');
  expect(element('[data-guide-field=image-switch]').getAttribute('aria-pressed')).toBe('true');
  await click('.image-stack-line:last-child');
  expect(variantUrl).toHaveBeenCalledWith('b.webp','large');
});

it('distinguishes a received pair score from a passive summary and does not activate a disabled badge', async () => {
  const selected = vi.fn();
  const card:PairCardData = {rowId:'friends',slots:[],badge:{label:'7',active:true,disabled:true,action:'click'}};
  await render(<PairCard card={card} onAction={selected}/>);
  const score = element('[data-guide-field=pair-score-received]');
  expect(score.classList.contains('is-active')).toBe(true);
  expect(score.hasAttribute('disabled')).toBe(true);
  await click('[data-guide-field=pair-score-received]');
  expect(selected).not.toHaveBeenCalled();
  await render(<PairCard card={{...card,badge:{label:'8',action:'none'}}}/>);
  expect(element('[data-guide-field=pair-score-summary]').textContent).toBe('8');
  expect(host.querySelector('button.activities-rate-score-badge')).toBeNull();
});

it('uses keyboard split bounds to collapse the trailing pane and ignores drags before layout', async () => {
  vi.stubGlobal('innerWidth',390);
  const card:PairCardData = {rowId:'two',presentation:'fullscreen',state:'active',split:{initialPercent:99},
    slots:['left','right'].map(key => ({key,label:key,slides:[]}))};
  const select = vi.fn();
  await render(<PairCard card={card} onSelect={select}/>);
  const handle = '[data-guide-field=pair-resize]';
  const position = () => element('.activities-rate-pair-inline-grid').style.getPropertyValue('--pair-split-percent');
  act(() => {
    element(handle).dispatchEvent(Object.assign(new MouseEvent('pointerdown',{bubbles:true,clientX:10}),{pointerId:1}));
  });
  expect(host.querySelector('.is-resizing')).toBeNull();
  expect(await key(handle,'ArrowDown')).toBe(false);
  expect(position()).toBe('99%');
  expect(await key(handle,'ArrowRight')).toBe(true);
  await key(handle,'ArrowRight');
  expect(position()).toBe('100%');
  expect(host.querySelector('.activities-rate-pair-inline-card-end.is-collapsed')).not.toBeNull();
  await key(handle,'ArrowLeft');
  expect(host.querySelector('.is-collapsed')).toBeNull();
  expect(select).not.toHaveBeenCalled();
});

it('updates compact pair height when width is unchanged and ignores duplicate layout measurements', async () => {
  vi.stubGlobal('innerWidth',390);
  let measure!: () => void;
  vi.stubGlobal('ResizeObserver',class {
    constructor(callback:() => void) {measure=callback;}
    observe() {}
    disconnect() {}
  });
  await render(<PairCard card={{rowId:'resize',presentation:'fullscreen',slots:[]}}/>);
  const shell = element('.activities-rates-fullscreen');
  Object.defineProperties(shell,{clientWidth:{value:340},clientHeight:{configurable:true,value:0}});
  act(() => measure());
  expect(element('article').style.height).toBe('');
  for (const height of [420,420,600]) {
    Object.defineProperty(shell,'clientHeight',{value:height});
    act(() => measure());
    expect(element('article').style.height).toBe(height + 'px');
    expect(element('article').style.width).toBe('340px');
  }
});

it('reserves the same action column for requests and private chats when the unread count changes', async () => {
  const card: SingleRowData = { id: 'alice', title: 'Alice', menuActions: ['accept', 'remove'], timestampLabel: 'Today' };
  await render(<SingleRow card={card} />);
  expect(element('.ui-single-row--with-menu-actions.ui-single-row--no-leading .ui-single-row__side')).toBeTruthy();
  expect(host.querySelector('.ui-single-row__top-right')).toBeNull();
  await render(<SingleRow card={{ ...card, avatarInitials: 'A', menuActions: ['blockUser'], unread: 2 }} />);
  expect(element('.ui-single-row--with-menu-actions.ui-single-row--with-top-right .ui-single-row__corner-counter').textContent).toBe('2');
  expect(host.querySelector('.ui-single-row--no-leading')).toBeNull();
});
