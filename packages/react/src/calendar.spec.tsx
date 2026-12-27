import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { SmartListCalendarAdapter } from '@shared/components/smart-list/smart-list-calendar.adapter';
import { CalendarCard, cssClasses } from './calendar';

it.each([
  {input:'blue', expected:'blue'},
  {input:['blue','day'], expected:'blue day'},
  {input:new Set(['blue','day','blue']), expected:'blue day'},
  {input:{blue:true,hidden:false}, expected:'blue'}
])('applies the selected calendar classes for $input', ({input,expected}) => {
  expect(cssClasses(input)).toBe(expected);
});

it.each(['month','week'] as const)('selects a %s counter with its event and local calendar day, never a count-only day', mode => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const event = {id:'trip', start:new Date(2026,9,12,9), end:new Date(2026,9,12,10)};
  const query = {view:mode, page:0, pageSize:50};
  const config = {
    resolveDateRange:() => event, counterGranularity:'day' as const,
    dayCounter:({date}:{date:Date}) => [12,13].includes(date.getDate()) ?
      { label:'3', ariaLabel:'Bookings ' + date.getDate(), alertLabel:'1',alertAriaLabel:'Unread' } : null
  };
  const adapter = SmartListCalendarAdapter.getInstance<typeof event>(mode)!;
  const anchor = adapter.normalizeAnchor(event.start,config,query);
  const page = adapter.buildPage({anchor, items:[event], query, viewConfig:config, trackByKey:item => item.id});
  const onItemSelect = vi.fn();
  try {
    act(() => root.render(<CalendarCard<typeof event> model={{mode,variant:'counter',query,config,
      pages:[page],touching:false,onItemSelect}}/>));
    const withItem = host.querySelector<HTMLButtonElement>('[aria-label="Bookings 12"]')!;
    const noItem = host.querySelector<HTMLButtonElement>('[aria-label="Bookings 13"]')!;
    expect(withItem.querySelector('strong')?.getAttribute('aria-label')).toBe('Unread');
    act(() => noItem.click());
    expect(onItemSelect).not.toHaveBeenCalled();
    act(() => withItem.click());
    expect(onItemSelect).toHaveBeenCalledExactlyOnceWith(event,expect.any(MouseEvent),
      {calendarDate:new Date(2026,9,12), calendarDateIso:'2026-10-12'});
  } finally { act(() => root.unmount()); }
});

it.each(['month','week'] as const)('marks only today on the %s board and falls back to the visible counter labels', mode => {
  vi.useFakeTimers({toFake:['Date']});
  const host = document.createElement('div');
  const root = createRoot(host);
  const event = {id:'today',start:new Date(2026,6,6,10),end:new Date(2026,6,6,12)};
  vi.setSystemTime(event.start);
  const query = {view:mode,page:0,pageSize:20};
  const config = {resolveDateRange:() => event,counterGranularity:'day' as const,
    dayCounter:({date}:{date:Date}) => +date === +new Date(2026,6,6) ? {label:'Booked',alertLabel:'2'} : null};
  const adapter = SmartListCalendarAdapter.getInstance<typeof event>(mode)!;
  const anchor = adapter.normalizeAnchor(event.start,config,query);
  const page = adapter.buildPage({anchor,items:[event],query,viewConfig:config,trackByKey:item => item.id});
  try {
    act(() => root.render(<CalendarCard<typeof event> model={{mode,variant:'counter',query,config,pages:[page],touching:false}}/>));
    const today = mode === 'month' ? '.smart-list__month-cell--today' : '.smart-list__week-day-col--today';
    expect(host.querySelectorAll(today)).toHaveLength(1);
    const counter = host.querySelector(today + ' [aria-label=Booked]')!;
    expect(counter.querySelector('strong')?.textContent).toBe('2');
    expect(counter.querySelector('strong')?.hasAttribute('aria-label')).toBe(false);
  } finally {act(() => root.unmount());vi.useRealTimers();}
});
