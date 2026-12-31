import { memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type KeyboardEvent, type MouseEvent } from 'react';
import DOMPurify from 'dompurify';
import { Icon, Indicator, UiContext, useI18n, useMobileViewport, counterBadge } from './controls/ui';
import { LazyBgImage } from './controls/lazy-image';
import { AppMenuTrigger, type AppMenuItemSelectEvent } from './controls/menu';
import { buildCardMenuItems, resolveCardMenu } from '@shared/components/smart-list/card/card-menu.helpers';
import {
  CARD_MENU_ACTIONS,
  type CardMenuConfig,
  type CardMenuRequestEvent,
  type InfoCardData,
  type InfoCardOverlayAction,
  type SingleRowData,
  type PaymentCardData,
  type ImageCardData,
  type SingleRowBadge,
  type PairCardData,
  type SingleCardData,
  type CardImageSlide
} from '@shared/components/smart-list/card/card.types';
import type { HeaderCardModel } from '@shared/components/smart-list/card/header-card/header-card.types';
import type { DetailCardData } from '@shared/components/smart-list/card/detail-card/detail-card.types';
import type { WarpImageCardData } from '@shared/components/smart-list/card/warp-image-card/warp-image-card.types';
import type {
  TextCardBadge,
  TextCardSelection,
  TextCardStatusTone,
  TextCardTone
} from '@shared/components/smart-list/card/text-card/text-card.types';

export type {
  DetailCardData,
  HeaderCardModel,
  WarpImageCardData,
  TextCardBadge,
  TextCardSelection,
  TextCardStatusTone,
  TextCardTone
};
export * from '@shared/components/smart-list/card/card.types';
export * from '@shared/components/smart-list/card/card-menu.helpers';
export * from '@shared/components/smart-list/card/rate-card.helpers';
export { CalendarCard } from './calendar';

type Props<T> = {
  card: T;
  onSelect?: (card: T) => void;
  onMenuSelect?: (id: string, card: T) => void;
  onAction?: (id: string, card: T) => void;
};
const classes = (...names: unknown[]) => names.filter(Boolean).join(' ');
const background = (url?: string | null) => (url ? 'url(' + JSON.stringify(url) + ')' : undefined);
function activate(action?: () => void) {
  return action
    ? {
        tabIndex: 0,
        role: 'button',
        onClick(event: MouseEvent) {
          if (!(event.target as Element).closest('[data-ui="app-menu"], .ui-info-card__title a')) action();
        },
        onKeyDown(e: KeyboardEvent) {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            action();
          }
        }
      }
    : {};
}

function CardMenu({ menu, disabled, onSelect, onItemSelect }: {
  menu?: CardMenuConfig | null;
  disabled?: boolean;
  onSelect?: (id: string) => void;
  onItemSelect?: (event: AppMenuItemSelectEvent) => void;
}) {
  const resolved = resolveCardMenu(menu);
  return (
    resolved && (
      <AppMenuTrigger menu={resolved} disabled={disabled} guideField="card-actions" onItemSelect={event => {
        onSelect?.(event.id);
        onItemSelect?.(event);
      }} />
    )
  );
}

export const DetailCard = memo(function DetailCard({
  card,
  cardTitle,
  imagePosition
}: {
  card: DetailCardData;
  cardTitle?: ReactNode;
  imagePosition?: 'start' | 'end';
}) {
  const html = useMemo(
    () => DOMPurify.sanitize(card.contentHtml, { USE_PROFILES: { html: true } }),
    [card.contentHtml]
  );
  return (
    <div data-ui="app-detail-card">
      <article className={classes('ui-detail-card', imagePosition === 'end' && 'ui-detail-card--reverse')}>
        {card.imageUrl && (
          <div
            className="ui-detail-card__image"
            role={card.imageAlt ? 'img' : undefined}
            aria-label={card.imageAlt}
            aria-hidden={!card.imageAlt}
            style={{ backgroundImage: background(card.imageUrl) }}
          />
        )}
        <div className="ui-detail-card__copy">
          <h2>{cardTitle ?? card.title}</h2>
          <div className="ui-detail-card__body" dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      </article>
    </div>
  );
});

function Overlay({
  action,
  position,
  onClick
}: {
  action?: InfoCardOverlayAction | null;
  position: string;
  onClick: () => void;
}) {
  const t = useI18n();
  if (!action) return null;
  const label = (action.selected && action.selectedLabel) || action.label;
  const icon = (action.selected && action.selectedIcon) || action.icon;
  const className = classes(
    'ui-info-card__overlay-action',
    'ui-info-card__overlay-action--' + position,
    action.variant && 'ui-info-card__overlay-action--' + action.variant,
    action.tone && 'ui-info-card__overlay-action--tone-' + action.tone
  );
  const content = (
    <>
      {action.leadingAccessory && (
        <span className="ui-info-card__overlay-leading-accessory">
          <Icon name={action.leadingAccessory.icon} />
          {action.leadingAccessory.label}
        </span>
      )}
      {action.imageUrl && <img loading="lazy" src={action.imageUrl} alt="" />}
      <Icon name={icon} />
      {label && t(label)}
      <Icon name={action.detailIcon} />
      {action.detailLabel}
      {!!action.pendingCount && (
        <span className="ui-info-card__pending-badge card-badge">{counterBadge(action.pendingCount)}</span>
      )}
      {action.progressRing && <Indicator kind="action-ring" shape="button" state="loading" />}
    </>
  );
  const aria = action.ariaLabel || label;
  if (position.startsWith('bottom') || action.interactive === false)
    return <span className={className}>{content}</span>;
  return (
    <button
      type="button"
      data-guide-field={action.guideFieldId || 'card-badge-' + position}
      className={className}
      aria-label={aria ? t(aria) : undefined}
      disabled={action.disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {content}
    </button>
  );
}

export const InfoCard = memo(function InfoCard({
  card,
  cardTitle,
  headingLevel = 4,
  onSelect,
  onMenuSelect,
  onAction,
  onSelectionChange
}: Props<InfoCardData> & {
  cardTitle?: ReactNode;
  headingLevel?: number;
  onSelectionChange?: () => void;
}) {
  const t = useI18n();
  const { imageUrls } = useContext(UiContext);
  const [slide, setSlide] = useState({ id: card.id, index: 0 });
  const count = card.imageUrls?.length ?? 0;
  const index = slide.id === card.id && slide.index < count ? slide.index : 0;
  const image = card.imageUrls?.[index] ?? card.imageUrl;
  const titleMedia = card.mediaMode === 'title';
  const selection = card.selection;
  const items = useMemo(() => buildCardMenuItems(card, null, 'action', 'blue'), [card]);
  const rows =
    card.metaRowsLimit && card.metaRowsLimit > 0 ? card.metaRows?.slice(0, card.metaRowsLimit) : card.metaRows;
  const titleLines = card.titleLines ?? 0;
  const showTitle = !titleLines || !!card.title.trim();
  const showHeader = !!(showTitle || rows?.length || card.leadingIcon || items.length || card.hasMenuOptions);
  const lines =
    Math.max(1, card.descriptionLines || 2) + (showTitle ? 0 : titleLines + Number(!showHeader));
  const open =
    card.clickable || count > 1
      ? () => {
          if (count > 1) setSlide({ id: card.id, index: (index + 1) % count });
          if (card.clickable) onSelect?.(card);
        }
      : undefined;
  return (
    <div data-ui="app-info-card">
      <article
        {...activate(open)}
        data-info-card-id={card.id}
        data-group-label={card.groupLabel}
        data-i18n-ignore={card.i18nIgnoreContent ? '' : undefined}
        className={classes(
          'experience-item-card asset-item-card ui-info-card',
          open && 'ui-info-card--clickable',
          card.textSize === 'large' && 'ui-info-card--large-text',
          card.id.startsWith('asset:') && 'ui-info-card--owned-asset',
          card.surfaceTone && 'ui-info-card--tone-' + card.surfaceTone,
          card.state && 'ui-info-card--state-' + card.state
        )}
        style={
          {
            '--ui-info-card-accent-hue': card.accentHue,
            '--ui-info-card-title-lines': card.titleLines,
            '--ui-info-card-description-lines': lines,
            '--ui-info-card-description-max-height': lines * 1.4 + 'em'
          } as CSSProperties
        }
      >
        <LazyBgImage
          className={classes(
            'ui-info-card__media',
            titleMedia && 'ui-info-card__media--title',
            !image && !titleMedia && 'ui-info-card__media--placeholder',
            card.mediaTone === 'neutral' && 'ui-info-card__media--tone-neutral'
          )}
          src={titleMedia ? null : (imageUrls?.variantUrl(image, 'medium') ?? image)}
          style={{ backgroundSize: card.mediaFit ?? undefined }}
        >
          {count > 1 && (
            <div className="ui-info-card__image-progress" aria-hidden>
              {card.imageUrls!.map((_, i) => (
                <span key={i} className={index === i ? 'is-current' : ''} />
              ))}
            </div>
          )}
          {titleMedia ? (
            <span className="ui-info-card__media-title-content">
              <Icon name={card.mediaIcon ?? card.leadingIcon?.icon} />
              <strong>{card.mediaTitle ?? card.title}</strong>
              <small>{card.mediaSubtitle}</small>
            </span>
          ) : (
            !image && <Icon name="image_not_supported" className="ui-info-card__placeholder-icon" />
          )}
          {(
            [
              ['start', card.mediaStart],
              ['end', card.mediaEnd],
              ['bottom-start', card.mediaBottomStart],
              ['bottom-end', card.mediaBottomEnd]
            ] as const
          ).map(([position, action]) => (
            <Overlay
              key={position}
              action={action}
              position={position}
              onClick={() => onAction?.(action?.actionId || position, card)}
            />
          ))}
          {selection && (
            <button
              className="ui-info-card__selection"
              type="button"
              data-guide-field="card-selection"
              aria-pressed={selection.selected}
              aria-label={t(selection.ariaLabel)}
              disabled={selection.disabled}
              onClick={(e) => {
                e.stopPropagation();
                onSelectionChange?.();
              }}
            >
              <Icon name={selection.selected ? 'check' : 'add'} />
            </button>
          )}
        </LazyBgImage>
        {showHeader && (
          <div
            className={classes(
              'ui-info-card__head',
              !card.leadingIcon && 'ui-info-card__head--without-leading',
              items.length && 'ui-info-card__head--with-actions'
            )}
          >
            {card.leadingIcon && (
              <span className="ui-info-card__leading" data-palette={card.leadingIcon.palette}>
                <Icon name={card.leadingIcon.icon} />
              </span>
            )}
            <div className="ui-info-card__meta">
              {showTitle && (
                <h4
                  aria-level={headingLevel}
                  className={classes('ui-info-card__title', card.titleLines && 'ui-info-card__title--limited')}
                >
                  {cardTitle ?? card.title}
                </h4>
              )}
              {rows?.map((row, i) => (
                <p key={i} className="ui-info-card__meta-row">
                  {row}
                </p>
              ))}
            </div>
            {!!items.length && (
              <div className={classes('ui-info-card__actions', card.menuPosition === 'bottom-right' && 'ui-info-card__actions--bottom')}>
                <CardMenu
                  menu={{ items, title: card.menuTitle || card.title }}
                  onSelect={(id) => onMenuSelect?.(id, card)}
                />
                {!!card.menuBadgeCount && <span className="card-badge">{counterBadge(card.menuBadgeCount)}</span>}
              </div>
            )}
          </div>
        )}
        {card.description && <p className="ui-info-card__description">{card.description}</p>}
        {card.detailRows?.map((row, i) => (
          <p
            key={i}
            className={classes(
              'ui-info-card__detail-row',
              card.detailStyle === 'mono' && 'ui-info-card__detail-row--mono'
            )}
          >
            {row}
          </p>
        ))}
        {!!card.footerChips?.length && (
          <div className="ui-info-card__footer-chips">
            {card.footerChips.map((chip, i) => {
              const id = chip.actionId;
              const className = classes('ui-info-card__footer-chip values-selected-chip', chip.toneClass);
              return id && CARD_MENU_ACTIONS[id] ? (
                <button
                  type="button"
                  key={i}
                  className={className}
                  aria-label={t(chip.ariaLabel || chip.label)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onAction?.(id, card);
                  }}
                >
                  <Icon name={chip.icon || CARD_MENU_ACTIONS[id].icon} />
                  {t(chip.label)}
                </button>
              ) : (
                <span key={i} className={className}>
                  {t(chip.label)}
                </span>
              );
            })}
          </div>
        )}
      </article>
    </div>
  );
});

export const SingleRow = memo(function SingleRow({ card, onSelect, onMenuSelect }: Props<SingleRowData>) {
  const t = useI18n();
  const { imageUrls } = useContext(UiContext);
  const badges: SingleRowBadge[] = [...(card.badges ?? [])];
  if (card.sideLabel)
    badges.unshift({ label: card.sideLabel, icon: card.sideLabelIcon, tone: card.sideLabelTone ?? 'inverse' });
  const renderBadges = (at: string) =>
    badges
      .filter((b) => (b.position || 'side') === at)
      .map((b, i) => (
        <span
          key={i}
          aria-label={b.ariaLabel || undefined}
          title={b.title || undefined}
          className={classes(
            'ui-single-row__badge-pill',
            'ui-single-row__badge-pill--' + (b.tone || 'default'),
            b.palette && 'ui-single-row__badge-palette--' + b.palette,
            b.className
          )}
        >
          <Icon name={b.icon} />
          {t(b.label)}
        </span>
      ));
  const items = buildCardMenuItems(card, null, 'action', 'blue');
  const clickable = card.clickable ?? !!onSelect;
  const hasLeading = !!(card.avatarUrl || card.icon || card.avatarInitials);
  const hasTopRight = !!card.unread || badges.some(b => b.position === 'top-right');
  return (
    <div data-ui="single-row">
      <article
        data-single-row-id={card.id}
        aria-busy={!!card.progressRing}
        {...activate(clickable ? () => onSelect?.(card) : undefined)}
        style={{ '--ui-single-row-accent-hue': card.accentHue } as CSSProperties}
        className={classes(
          'motion-static ui-single-row',
          card.toneClass,
          !hasLeading && 'ui-single-row--no-leading',
          hasTopRight && 'ui-single-row--with-top-right',
          !!items.length && 'ui-single-row--with-menu-actions',
          card.menuPosition === 'top-right' && 'ui-single-row--menu-top-right',
          clickable && 'ui-single-row--clickable',
          card.surfaceTone && 'ui-single-row--tone-' + card.surfaceTone,
          card.palette && 'ui-single-row--palette-' + card.palette
        )}
      >
        {card.progressRing && <Indicator kind="action-ring" shape="surface" state="loading" />}
        {hasTopRight && <span className="ui-single-row__top-right">
          {renderBadges('top-right')}
          {!!card.unread && (
            <span className="card-badge ui-single-row__corner-counter">{counterBadge(card.unread)}</span>
          )}
        </span>}
        {hasLeading && (
          <span
            aria-label={card.avatarAriaLabel || undefined}
            className={classes(
              'ui-single-row__avatar',
              'ui-single-row__avatar--' + (card.avatarShape || 'circle'),
              card.avatarToneClass
            )}
          >
            {card.avatarUrl ? (
              <img loading="lazy" src={imageUrls?.variantUrl(card.avatarUrl, 'small') ?? card.avatarUrl} alt="" />
            ) : card.icon ? (
              <Icon name={card.icon} />
            ) : (
              card.avatarInitials
            )}
          </span>
        )}
        <span className="ui-single-row__main">
          <span className="ui-single-row__headline">
            <span className="ui-single-row__title">{card.title}</span>
            {renderBadges('inline')}
          </span>
          {card.subtitle && <span className="ui-single-row__subtitle">{card.subtitle}</span>}
          {card.detail && <span className="ui-single-row__detail">{card.detail}</span>}
          {card.metaRows?.map((row, i) => (
            <span className="ui-single-row__meta" key={i}>
              {row}
            </span>
          ))}
        </span>
        <span className="ui-single-row__side">
          {renderBadges('side')}
          <CardMenu menu={{ items, title: card.title }} disabled={card.progressRing} onSelect={(id) => onMenuSelect?.(id, card)} />
          {!card.unread && !!card.badgeCount && <span className="card-badge">{counterBadge(card.badgeCount)}</span>}
        </span>
        {card.timestampLabel && (
          <time className="ui-single-row__timestamp" dateTime={card.dateIso ?? undefined}>{card.timestampLabel}</time>
        )}
      </article>
    </div>
  );
});

export function HeaderCard({
  model,
  avatarStart,
  onEdit,
  editGuideField
}: {
  model: HeaderCardModel;
  avatarStart?: ReactNode;
  onEdit?: () => void;
  editGuideField?: string;
}) {
  const t = useI18n();
  return (
    <div data-ui="app-header-card">
      <section
        className={classes('header-card', model.admin && 'header-card--admin', model.statusClass || 'status-inactive')}
      >
        <div className="header-card__main">
          <div className="header-card__avatar-stack" title={model.ringTitle || undefined}>
            {model.showRing && (
              <Indicator className="header-card__ring" kind="action-ring" state={model.ringState || 'loading'} />
            )}
            <LazyBgImage
              src={model.imageUrl}
              fallback=""
              className={classes('header-card__avatar', model.gender && 'user-color-' + model.gender)}
              loadedClassName="has-photo"
            >
              {model.initials}
            </LazyBgImage>
            <span className="header-card__avatar-start">{avatarStart}</span>
            {model.showEdit && (
              <button
                type="button"
                className="header-card__edit"
                aria-label={model.editAriaLabel || t('edit')}
                disabled={!!model.editDisabled}
                data-guide-field={editGuideField}
                onClick={(event) => {
                  event.stopPropagation();
                  onEdit?.();
                }}
              >
                <Icon name="edit" />
              </button>
            )}
            {model.badgeLabel && (
              <span style={model.badgeStyle ?? undefined} className="header-card__badge">
                {model.badgeLabel}
              </span>
            )}
          </div>
          <div className="header-card__text">
            <h3>{model.title}</h3>
            {model.meta && (
              <span className="header-card__meta">
                <Icon name={model.metaIcon || 'location_on'} />
                {model.meta}
              </span>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

export function TextCard({
  title,
  subtitle,
  meta,
  detail,
  icon,
  tone = 'neutral',
  accentHue,
  disabled,
  badge,
  statusBadge,
  selection,
  menu,
  onSelectionToggle,
  onBadgeClick,
  onMenuSelect,
  onMenuItemSelect
}: {
  title: string;
  subtitle?: string;
  meta?: string;
  detail?: string | readonly string[];
  icon?: string;
  tone?: TextCardTone;
  accentHue?: number | null;
  disabled?: boolean;
  badge?: (TextCardBadge & { interactive?: boolean; position?: 'start' | 'end' }) | null;
  statusBadge?: TextCardBadge<TextCardStatusTone> | null;
  selection?: TextCardSelection | null;
  menu?: CardMenuConfig | null;
  onSelectionToggle?: (event: Event) => void;
  onBadgeClick?: (event: Event) => void;
  onMenuSelect?: (id: string) => void;
  onMenuItemSelect?: (event: AppMenuItemSelectEvent) => void;
}) {
  const t = useI18n();
  const content = badge && (
    <>
      <Icon name={badge.icon} />
      {badge.label}
    </>
  );
  return (
    <div data-ui="app-text-card">
      <article
        className={classes(
          'ui-text-card',
          'ui-text-card--tone-' + tone,
          disabled && 'ui-text-card--disabled',
          selection?.selected && 'ui-text-card--selected',
          (menu || (selection && !selection.readOnly)) && 'ui-text-card--with-actions',
          badge && 'ui-text-card--with-badge',
          badge && 'ui-text-card--badge-' + (badge.tone || 'default'),
          badge?.position === 'end' && 'ui-text-card--badge-end',
          statusBadge && 'ui-text-card--with-status-badge',
          statusBadge && 'ui-text-card--status-' + (statusBadge.tone || 'default')
        )}
        style={{ '--ui-text-card-accent-hue': accentHue } as CSSProperties}
      >
        {badge &&
          (badge.interactive ? (
            <button
              type="button"
              className="ui-text-card__badge ui-text-card__badge--button"
              disabled={disabled}
              aria-label={badge.ariaLabel || undefined}
              onClick={(e) => {
                e.stopPropagation();
                onBadgeClick?.(e.nativeEvent);
              }}
            >
              {content}
            </button>
          ) : (
            <span className="ui-text-card__badge">{content}</span>
          ))}
        {statusBadge && (
          <span className="ui-text-card__status-badge" aria-label={statusBadge.ariaLabel || undefined}>
            <Icon name={statusBadge.icon} />
            {statusBadge.label}
          </span>
        )}
        <div className="ui-text-card__main">
          <Icon name={icon} />
          <span className="ui-text-card__copy">
            <strong className="ui-text-card__title">{title}</strong>
            {subtitle && <span className="ui-text-card__subtitle">{subtitle}</span>}
            {meta && <span className="ui-text-card__meta">{meta}</span>}
            {(typeof detail === 'string' ? [detail] : detail)?.map((line, i) => (
              <span key={i} className="ui-text-card__detail">
                {line}
              </span>
            ))}
          </span>
        </div>
        {selection && !selection.readOnly && (
          <button
            type="button"
            className="ui-text-card__selection"
            disabled={selection.disabled}
            aria-pressed={selection.selected}
            aria-label={selection.ariaLabel || t('select')}
            onClick={(e) => {
              e.stopPropagation();
              onSelectionToggle?.(e.nativeEvent);
            }}
          >
            <Icon name={selection.selected ? 'check' : 'add'} />
          </button>
        )}
        <CardMenu menu={menu} onSelect={onMenuSelect} onItemSelect={onMenuItemSelect} />
      </article>
    </div>
  );
}

export function ImageCard({ card, onAction, onSelect, onMenuSelect }: Props<ImageCardData>) {
  const t = useI18n();
  const { imageUrls } = useContext(UiContext);
  const overlay = card.layout === 'overlay';
  const image = imageUrls?.variantUrl(card.imageUrl, 'medium') ?? card.imageUrl;
  const chip = card.statusChip;
  return (
    <div data-ui="app-image-card">
      <article
        {...activate(onSelect && (() => onSelect(card)))}
        className={classes(
          'experience-item-card ui-image-card',
          'ui-image-card--layout-' + (card.layout || 'stacked'),
          'ui-image-card--frame-' + (card.frame || 'fluid'),
          'ui-image-card--media-fit-' + (card.mediaFit || 'cover'),
          card.toneClass
        )}
        style={
          {
            '--image-card-hue': card.accentHue,
            '--description-lines': card.descriptionLines,
            aspectRatio: card.aspectRatio,
            backgroundImage: overlay ? background(image) : undefined
          } as CSSProperties
        }
      >
        {!overlay && (
          <div className="ui-image-card__media" style={{ backgroundImage: background(image) }}>
            {!image && <span className="ui-image-card__placeholder">{card.placeholderLabel}</span>}
            {card.label && <span className="ui-image-card__label">{card.label}</span>}
          </div>
        )}
        {overlay && (
          <>
            {!image && (
              <span className="ui-image-card__overlay-placeholder">
                <Icon name={card.placeholderIcon || 'image_not_supported'} />
                {card.placeholderLabel}
              </span>
            )}
            {card.label && <span className="ui-image-card__label ui-image-card__label--overlay">{card.label}</span>}
            {chip && (
              <span
                className={classes(
                  'ui-image-card__status-chip',
                  'ui-image-card__status-chip--' + (chip.tone || 'default'),
                  chip.className
                )}
                aria-label={chip.ariaLabel || undefined}
              >
                <Icon name={chip.icon} />
                {chip.label && t(chip.label)}
              </span>
            )}
            {card.badge && <span className="ui-image-card__badge">{t(card.badge.label)}</span>}
            {['top-left', 'top-right', 'bottom-left', 'bottom-right'].map((position) => {
              const buttons = card.mediaActions?.filter((action) => (action.position || 'top-right') === position);
              const menu = card.menu && (card.menu.position || 'top-right') === position ? card.menu : null;
              return (
                (!!buttons?.length || menu) && (
                  <div key={position} className={'ui-image-card__actions ui-image-card__actions--' + position}>
                    {buttons?.map((action) => (
                      <button
                        type="button"
                        className={classes(
                          'ui-image-card__action',
                          'ui-image-card__action--' + (action.tone || 'default'),
                          action.selected && 'is-selected',
                          action.className
                        )}
                        key={action.id}
                        disabled={action.disabled}
                        aria-label={action.ariaLabel || undefined}
                        aria-pressed={action.selected}
                        data-guide-field={action.guideFieldId}
                        onClick={(e) => {
                          e.stopPropagation();
                          onAction?.(action.id, card);
                        }}
                      >
                        <Icon name={(action.selected && action.selectedIcon) || action.icon} />
                      </button>
                    ))}
                    <CardMenu menu={menu} onSelect={(id) => onMenuSelect?.(id, card)} />
                  </div>
                )
              );
            })}
          </>
        )}
        <div className={overlay ? 'ui-image-card__overlay-meta' : 'ui-image-card__body'}>
          <h4 className="ui-image-card__title">{card.title}</h4>
          {card.subtitle && <p className="ui-image-card__subtitle">{card.subtitle}</p>}
          {card.detail && <p className="ui-image-card__detail">{card.detail}</p>}
        </div>
      </article>
    </div>
  );
}

export function WarpImageCard({ card, headingLevel = 3, imagePriority = 'auto' }: {
  card: WarpImageCardData; headingLevel?: number; imagePriority?: 'auto' | 'high' | 'low'
}) {
  const t = useI18n();
  const { imageUrls } = useContext(UiContext);
  return (
    <div data-ui="app-warp-image-card">
      <article className={'experience-item-card ui-warp-image-card ui-warp-image-card--' + (card.tone || 'blue')}>
        <div className="ui-warp-image-card__headline">
          <span className="ui-warp-image-card__index">{card.index}</span>
          <div className="ui-warp-image-card__copy">
            <h3 aria-level={headingLevel}>{t(card.titleKey, card.title)}</h3>
            <p>{t(card.messageKey, card.message)}</p>
          </div>
        </div>
        <div
          className="ui-warp-image-card__visual"
          aria-hidden
          style={
            {
              '--warp-image-slice-x': card.sliceX || '0%',
              '--warp-image-slice-y': card.sliceY || '0%'
            } as CSSProperties
          }
        >
          <LazyBgImage className="ui-warp-image-card__visual-image" src={card.imageUrl || imageUrls?.cardFallbackUrl}
            priority={imagePriority}>
            <span className="ui-warp-image-card__image-loader"><Indicator kind="spinner-ring" size="sm" /></span>
          </LazyBgImage>
        </div>
      </article>
    </div>
  );
}

export function PaymentCard({
  card,
  selectable = false,
  onSelect,
  onMenuSelect
}: Props<PaymentCardData> & { selectable?: boolean }) {
  const t = useI18n();
  const status = card.expired
    ? 'payment.card.expired'
    : card.requiresRetokenization
      ? 'payment.card.reconnect'
      : card.updateNeeded
        ? 'payment.card.update.needed'
        : '';
  const label = card.loading
    ? t(card.loadingLabel || 'payment.registration.pending')
    : card.brand + ' •••• ' + card.last4;
  return (
    <div data-ui="app-payment-card">
      <article
        {...activate(selectable && !card.disabled ? () => onSelect?.(card) : undefined)}
        aria-disabled={card.disabled}
        aria-pressed={selectable ? !!card.selected : undefined}
        aria-label={label + (status ? '. ' + t(status) : '')}
        className={classes(
          'payment-card',
          selectable && 'payment-card--selectable',
          card.selected && 'payment-card--selected',
          card.expired && 'payment-card--expired',
          card.loading && 'payment-card--pending',
          card.disabled && 'payment-card--disabled'
        )}
        style={{ backgroundImage: background(card.artworkUrl) }}
      >
        <span className="payment-card__shade" />
        {card.loading ? (
          <span className="payment-card__loader">
            <Indicator kind="spinner-ring" />
            {label}
          </span>
        ) : (
          <>
            {status && <span className="payment-card__status">{t(status)}</span>}
            {card.paymentMenuActions?.length && status !== 'payment.card.update.needed' ? (
              <CardMenu
                menu={{ title: label, items: card.paymentMenuActions }}
                onSelect={(id) => onMenuSelect?.(id, card)}
              />
            ) : null}
            {card.selected && (
              <span className="payment-card__selected">
                <Icon name="check" />
              </span>
            )}
            <div className="payment-card__content">
              <span className="payment-card__number">•••• •••• •••• {card.last4}</span>
              <div className="payment-card__footer">
                <span>
                  <small>{t('payment.card.cardholder')}</small>
                  <strong>{card.cardholderName}</strong>
                </span>
                <span>
                  <small>{t('payment.card.expires')}</small>
                  <strong>
                    {String(card.expiryMonth).padStart(2, '0')}/{String(card.expiryYear).slice(-2)}
                  </strong>
                </span>
              </div>
              <span className="payment-card__brand">{label}</span>
            </div>
          </>
        )}
      </article>
    </div>
  );
}

type RateCardProps<T extends SingleCardData | PairCardData> = Props<T> & {
  imagesEnabled?: boolean;
  onMenuRequest?: (request: CardMenuRequestEvent<T>) => void;
};

// A virtualized row may unmount while its data still belongs to the active list.
const slideSelection = new WeakMap<object, Map<string,number>>();

function Slides({
  owner,
  slotKey,
  full,
  enabled,
  interactive,
  guide,
  collapsed,
  lines,
  slides,
  initial = 0,
  pair = false,
  position = 0,
  status,
  profile,
  onAction
}: {
  owner: SingleCardData | PairCardData;
  slotKey?: string;
  full: boolean;
  enabled?: boolean;
  interactive: boolean;
  guide: boolean;
  collapsed?: boolean;
  lines?: number;
  slides: readonly CardImageSlide[];
  initial?: number;
  pair?: boolean;
  position?: number;
  status?: string | null;
  profile?: string;
  onAction?: (id: string) => void;
}) {
  const t = useI18n();
  const {imageUrls} = useContext(UiContext);
  const key = slotKey ?? owner.rowId;
  const [selected, setSelected] = useState(() => slideSelection.get(owner)?.get(key) ?? initial);
  const [loading,setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const index = Math.max(0, Math.min(selected, slides.length - 1));
  const slide = slides[index];
  const image = imageUrls?.variantUrl(slide?.imageUrl,full ? 'large' : 'medium') ?? slide?.imageUrl;
  function show(e: MouseEvent, i:number) {
    e.stopPropagation();
    const indices = slideSelection.get(owner) ?? new Map<string,number>();
    slideSelection.set(owner,indices.set(key,i));
    setSelected(i);
    setLoading(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setLoading(false),500);
  }
  return (
    <LazyBgImage src={image} enabled={enabled}
      className={classes(loading && 'is-pane-loading', collapsed && 'is-collapsed',
        pair
          ? 'activities-rate-pair-inline-card activities-rate-pair-inline-layer activities-rate-pair-inline-card-' +
            (position ? 'end' : 'start')
          : 'activities-rate-profile-layer activities-rate-profile-layer-active'
      )}
    >
      {slides.length > 1 && (
        <div className={classes('image-stack-indicators activities-rate-profile-indicators', pair && 'activities-rate-pair-inline-indicators')}>
          {slides.map((_, i) => interactive ? (
            <button
              key={i}
              type="button"
              aria-label={t('profile.photo.select.aria') + ' ' + (i + 1)}
              aria-pressed={index === i}
              data-guide-field={!i && guide ? pair ? 'pair-images' : 'image-switch' : undefined}
              className={classes('image-stack-line', index === i && 'active')}
              onClick={(e) => show(e,i)}
            />
          ) : <span key={i} className={classes('image-stack-line', index === i && 'active')}/>)}
        </div>
      )}
      <div className={pair ? 'activities-rate-pair-inline-overlay' : 'activities-rate-profile-overlay'}>
        <p className="activities-rate-profile-line activities-rate-profile-line-primary">
          {slide?.primaryLine || slide?.placeholderLabel}
        </p>
        <p className={classes('activities-rate-profile-line activities-rate-profile-line-secondary', lines && 'activities-rate-profile-line-clamped')}
          style={lines ? {'--description-lines':lines} as CSSProperties : undefined}>{slide?.secondaryLine}</p>
      </div>
      {status && <span className="shared-card-status-badge">{status}</span>}
      {profile && (
        <button
          type="button"
          className="shared-card-profile-view-btn"
          data-guide-field={interactive ? pair ? 'pair-profiles' : 'profile' : undefined}
          aria-label={t('profile.related.open.aria')}
          onClick={(e) => {
            e.stopPropagation();
            onAction?.(profile);
          }}
        >
          <Icon name="person" />
        </button>
      )}
    </LazyBgImage>
  );
}

function useFullscreenCardSize(full:boolean,pair:boolean) {
  const shell = useRef<HTMLDivElement>(null);
  const [size,setSize] = useState<{width:number;height:number}>();
  const compact = useMobileViewport();
  useLayoutEffect(() => {
    const node = shell.current;
    if (!full || !node) return;
    function measure() {
      if (!node?.clientWidth || !node.clientHeight) return;
      const ratio = pair ? 4/3 : 3/4;
      const width = compact ? node.clientWidth : Math.min(node.clientWidth, node.clientHeight * ratio);
      const height = compact ? pair ? node.clientHeight : width * 16/9 : width / ratio;
      setSize(old => old?.width === width && old.height === height ? old : {width,height});
    }
    measure();
    const observer = globalThis.ResizeObserver ? new ResizeObserver(measure) : null;
    observer?.observe(node);
    if (!observer) window.addEventListener('resize',measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize',measure);
    };
  },[full,pair,compact]);
  return {shell,size:full ? size : undefined};
}

function RateFrame<T extends PairCardData | SingleCardData>({
  card,
  children,
  onSelect,
  onMenuSelect,
  onMenuRequest,
  onAction
}: RateCardProps<T> & { children: ReactNode }) {
  const pair = 'slots' in card;
  const full = card.presentation === 'fullscreen';
  const badge = card.badge;
  const context = 'contextBadge' in card && card.contextBadge;
  const interactive = badge?.action !== 'none';
  const layout = badge?.layout ?? (pair ? 'between' : 'floating');
  const previous = useRef({row:card.rowId, label:badge?.label});
  const [blink,setBlink] = useState(false);
  useEffect(() => {
    const changed = previous.current.row === card.rowId && previous.current.label !== badge?.label;
    previous.current = {row:card.rowId,label:badge?.label};
    setBlink(changed);
    if (!changed) return;
    const timeout = setTimeout(() => setBlink(false),420);
    return () => clearTimeout(timeout);
  },[card.rowId,badge?.label]);
  const badgeClass = classes('activities-rate-score-badge', badge?.className,
    layout !== 'between' && 'activities-rate-score-badge-floating',
    layout !== 'floating' && 'activities-rate-score-badge-between',
    layout === 'pair-overlap' && 'activities-rate-score-badge-floating-pair-overlap',
    badge?.active && 'is-active', badge?.pending && 'is-pending', badge?.disabled && 'is-disabled',
    (blink || badge?.blink) && 'is-blink');
  const {shell,size} = useFullscreenCardSize(full,pair);
  const article = (
      <article
        style={size}
        data-group-label={full ? undefined : card.groupLabel}
        data-activity-rate-row-id={card.rowId}
        className={classes(
          'activities-rate-profile-card activities-row-item',
          full && 'activities-rates-fullscreen-card',
          full && card.state && 'activities-rates-fullscreen-card-' + card.state
        )}
        {...activate(onSelect && (() => onSelect(card)))}
      >
        <div
          className={classes(
            'activities-rate-profile-stack',
            badge && 'has-card-score-badge', context && 'has-card-context-badge',
            card.stackClasses?.join(' '),
            pair &&
              (full ? 'activities-rate-profile-stack-pair-fullscreen' : 'activities-rate-profile-stack-pair-inline')
          )}
        >
          {children}
          {context && (
            <button
              className="shared-card-context-avatar-badge"
              data-guide-field="related-profile"
              type="button"
              aria-label={context.ariaLabel || undefined}
              disabled={!context.profileView?.userId.trim()}
              onClick={(e) => {
                e.stopPropagation();
                onAction?.(context.profileView!.userId.trim(), card);
              }}
            >
              <Icon name={context.icon} />
              {context.label}
            </button>
          )}
          {badge &&
            (interactive ? (
              <button
                type="button"
                disabled={badge.disabled || badge.pending}
                className={badgeClass}
                aria-label={badge.ariaLabel || undefined}
                data-guide-field={pair && badge.disabled ? 'pair-score-received' : 'score'}
                onPointerDown={event => event.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (badge.action === 'menu' && onMenuRequest) {
                    onMenuRequest({id:card.rowId,card,actions:[],badge,triggerElement:e.currentTarget});
                  } else {
                    (badge.action === 'menu' ? onMenuSelect : onAction)?.('badge', card);
                  }
                }}
              >
                {badge.label}
              </button>
            ) : (
              <span className={badgeClass} aria-label={badge.ariaLabel || undefined}
                data-guide-field={pair ? badge.disabled ? 'pair-score-received' : 'pair-score-summary' : undefined}>
                {badge.label}
              </span>
            ))}
        </div>
      </article>
  );
  return <div data-ui={pair ? 'app-pair-card' : 'app-single-card'}
    data-card-presentation={card.presentation ?? 'list'} style={full ? {height:'100%'} : undefined}>
    {full ? <div ref={shell} className="activities-rates-fullscreen">{article}</div> : article}
  </div>;
}

function slideProps({card, imagesEnabled}:Pick<RateCardProps<SingleCardData | PairCardData>,'card'|'imagesEnabled'>) {
  return {full:card.presentation === 'fullscreen', enabled:imagesEnabled,
    interactive:card.presentation !== 'fullscreen' || (card.state ?? 'active') === 'active',
    guide:!card.guideImageSwitch || card.state === 'active'};
}

export function SingleCard(props: RateCardProps<SingleCardData>) {
  const { card, onAction } = props;
  return (
    <RateFrame {...props}>
      <Slides
        key={card.rowId}
        {...slideProps(props)}
        owner={card}
        lines={card.descriptionLines}
        slides={card.slides}
        initial={card.initialActiveIndex}
        status={card.statusBadgeLabel}
        profile={card.profileView?.userId.trim()}
        onAction={(id) => onAction?.(id, card)}
      />
    </RateFrame>
  );
}

type PairProps = RateCardProps<PairCardData> & {showSplitHandle?:boolean};

export function PairCard(props: PairProps) {
  return <PairCardBody key={props.card.rowId} {...props} />;
}

function PairCardBody(props: PairProps) {
  const { card, onAction } = props;
  const t = useI18n();
  const [split, setSplit] = useState(card.split?.initialPercent ?? 50);
  const compact = useMobileViewport();
  const canDrag = compact && card.presentation === 'fullscreen' && card.state === 'active' && props.showSplitHandle !== false;
  const [drag,setDrag] = useState<{pointerId:number; start:number; width:number; split:number}>();
  useLayoutEffect(() => {
    if (!drag) return;
    if (!canDrag) {
      setDrag(undefined);
      return;
    }
    const {pointerId,start,width,split:initial} = drag;
    const move = (event:PointerEvent) => {
      if (event.pointerId === pointerId) setSplit(Math.max(0,Math.min(100,initial + (event.clientX - start) * 100 / width)));
    };
    const stop = (event:PointerEvent) => {
      if (event.pointerId === pointerId) setDrag(undefined);
    };
    window.addEventListener('pointermove',move);
    window.addEventListener('pointerup',stop);
    window.addEventListener('pointercancel',stop);
    return () => {
      window.removeEventListener('pointermove',move);
      window.removeEventListener('pointerup',stop);
      window.removeEventListener('pointercancel',stop);
    };
  },[canDrag,drag]);
  return (
    <RateFrame {...props}>
      <div
        className={classes(
          'activities-rate-pair-inline-grid', drag && 'is-resizing',
          card.presentation === 'fullscreen' && 'activities-rate-pair-fullscreen-grid'
        )}
        style={{ '--pair-split-percent': split + '%' } as CSSProperties}
      >
        {card.slots.map((slot, i) => (
          <Slides
            key={card.rowId + ':' + slot.key}
            {...slideProps(props)}
            owner={card}
            slotKey={slot.key}
            collapsed={slot.collapsed || (i === 0 ? split <= 0 : split >= 100)}
            slides={slot.slides}
            initial={card.initialActiveIndexByKey?.[slot.key]}
            pair
            position={i}
            profile={slot.profileView?.userId.trim()}
            status={slot.statusBadgeLabel}
            onAction={(id) => onAction?.(id, card)}
          />
        ))}
        {canDrag ? <button type="button" className="activities-rates-pair-fullscreen-resize-handle"
          data-guide-field="pair-resize" aria-label={t('pair.cards.resize.aria')}
          onClick={event => event.stopPropagation()}
          onKeyDown={event => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault();
              event.stopPropagation();
              setSplit(current => Math.max(0,Math.min(100,current + (event.key === 'ArrowLeft' ? -1 : 1))));
            }
          }}
          onPointerDown={event => {
            event.preventDefault();
            event.stopPropagation();
            const width = event.currentTarget.parentElement?.getBoundingClientRect().width;
            if (width) setDrag({pointerId:event.pointerId,start:event.clientX,width,split});
          }}>
          <span className="activities-rates-pair-fullscreen-resize-handle-grip" aria-hidden/>
        </button> : card.split && props.showSplitHandle !== false && (
          <input
            type="range"
            min={0}
            max={100}
            value={split}
            aria-label={t('pair.cards.resize.aria')}
            data-guide-field="pair-resize"
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setSplit(e.target.valueAsNumber)}
          />
        )}
      </div>
    </RateFrame>
  );
}
