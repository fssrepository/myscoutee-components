import { describe, expect, it } from 'vitest';
import { buildPairRateCardData, buildSingleRateCardData, type RateCardDataInput, type RateCardPerson } from './rate-card.helpers';

const first: RateCardPerson = { id: 'alice', name: 'Alice M Smith', age: 31, city: 'Rome', gender: 'woman' };
const second: RateCardPerson = { id: 'ben', name: 'Ben', age: 30, city: 'Bern', gender: 'man' };
const data: RateCardDataInput = {
  rowId: 'trip', title: 'Weekend', distanceKm: 4, mode: 'individual', direction: 'given',
  eventName: 'Hiking', happenedOnLabel: 'Sunday', primaryUser: first, fallbackGender: 'man'
};

describe('Rating card presentation', () => {
  it('associates the person and event with their respective slides without repeating labels', () => {
    const card = buildSingleRateCardData({ ...data, singleImageUrls: ['portrait','summit','lake'] });
    expect(card).toMatchObject({ rowId:'trip', presentation:'list', state:'default', groupLabel:null,
      profileView:{userId:'alice',label:'Alice M Smith'} });
    expect(card.slides).toEqual([
      { imageUrl:'portrait',primaryLine:'Alice M Smith, 31',secondaryLine:'Rome · 4 km' },
      { imageUrl:'summit',primaryLine:'Single · Given',secondaryLine:'Hiking · Sunday' },
      { imageUrl:'lake',primaryLine:'',secondaryLine:'' }
    ]);
  });

  it('uses the row title for unavailable profiles and limits met placeholders', () => {
    const card = buildSingleRateCardData({ ...data, primaryUser:null, direction:'met', groupLabel:'History' });
    expect(card.profileView).toBeNull();
    expect(card.slides[0]).toMatchObject({ imageUrl:'',primaryLine:'Weekend',secondaryLine:'4 km' });
    expect(card.slides.length).toBeLessThanOrEqual(2);
    expect(card.groupLabel).toBe('History');
    expect(buildSingleRateCardData({ ...data, primaryUser:{ ...first,id:'   ' } }).profileView).toBeNull();
  });

  it.each(['given', 'received', 'mutual', 'met'] as const)('keeps the profile link and labels the %s slide', direction => {
    const card = buildSingleRateCardData({
      ...data, direction, primaryUser: { ...first, id: ' alice ' }, singleImageUrls: ['portrait', 'event']
    });
    expect(card.profileView).toEqual({ userId: 'alice', label: first.name });
    expect(card.slides[1].primaryLine).toBe({
      given: 'Single · Given', received: 'Single · Received', mutual: 'Single · Mutual', met: 'Single · Met'
    }[direction]);
  });

  it('keeps a stable selection across renders when several eligible partners are available', () => {
    const partner = { ...second, id: 'tom', name: 'Tom' };
    const row = { ...data, pairUsers: [first], availableUsers: [first, partner, second] };
    const selected = buildPairRateCardData(row).slots[1];
    expect([partner.id, second.id]).toContain(selected.profileView?.userId);
    expect(buildPairRateCardData({ ...row, availableUsers: [...row.availableUsers] }).slots[1]).toEqual(selected);
  });

  it('prefers explicit people over available candidates, preserves their slots and displays two initials', () => {
    const pair = buildPairRateCardData({ ...data, mode:'pair', pairUsers:[second,first],
      availableUsers:[{...first,id:'other'}], groupLabel:'Pairs', presentation:'fullscreen' });
    expect(pair.presentation).toBe('fullscreen');
    expect(pair.slots[0]).toMatchObject({key:'woman',profileView:{userId:'alice'}});
    expect(pair.slots[0].slides[0]).toMatchObject({primaryLine:'Alice M Smith, 31',placeholderLabel:'AM'});
    expect(pair.slots[1]).toMatchObject({key:'man',profileView:{userId:'ben'}});
    expect(pair.slots[1].slides[0].placeholderLabel).toBe('B');
    expect(buildPairRateCardData({...data, pairSlots:pair.slots}).slots).toBe(pair.slots);
  });

  it('provides stable placeholders and distinguishes missing profiles from missing names', () => {
    const pair = buildPairRateCardData({ ...data, mode:'pair', availableUsers:[{...first,name:' '}] });
    expect(pair.slots[0].profileView?.userId).toBe('alice');
    expect(pair.slots[0].slides[0].placeholderLabel).toBe('∅');
    expect(pair.slots[1].profileView).toBeNull();
    expect(pair.slots[1].slides).toEqual([{primaryLine:'Man · waiting',secondaryLine:'No pair card yet',imageUrl:'',placeholderLabel:'∅'}]);
    expect(buildPairRateCardData({ ...data, mode:'pair', availableUsers:[{...first,name:' '}] })).toEqual(pair);
  });
});

it('selects an available partner by gender and excludes anyone already in the pair', () => {
  const duplicate = { ...second, id: first.id };
  const pair = buildPairRateCardData({ ...data, mode: 'pair', pairUsers: [first], availableUsers: [duplicate, second] });
  expect(pair.slots.map(slot => slot.profileView?.userId)).toEqual(['alice', 'ben']);
  expect(buildSingleRateCardData({ ...data, mode: 'pair', singleImageUrls: ['a', 'b'] }).slides[1].primaryLine)
    .toBe('Pair · Given');
});

it('preserves the fallback person for incomplete pairs and labels both empty slots', () => {
  const partial = buildPairRateCardData({ ...data, mode: 'pair', pairUsers: [second] });
  expect(partial.slots[0].profileView?.userId).toBe('ben');
  const empty = buildPairRateCardData({ ...data, mode: 'pair', primaryUser: null });
  expect(empty.slots.map(slot => slot.slides[0].primaryLine)).toEqual(['Woman · waiting', 'Man · waiting']);
});
