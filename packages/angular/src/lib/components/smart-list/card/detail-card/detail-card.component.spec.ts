import { TestBed } from '@angular/core/testing';
import { SmartListComponent } from '../../smart-list.component';
import { DetailCardComponent } from './detail-card.component';

describe('DetailCard', () => {
  it('uses the full 16:9 frame for the article cover', () => {
    const fixture = TestBed.createComponent(DetailCardComponent);
    fixture.componentRef.setInput('card', { title: 'Article', imageUrl: 'cover.webp', contentHtml: '<p>Copy</p>' });
    fixture.detectChanges();
    const media = fixture.nativeElement.querySelector('.ui-detail-card__image');
    expect(media.querySelector('app-indicator[kind="spinner-ring"]')).not.toBeNull();
    expect(getComputedStyle(media).aspectRatio.replaceAll(' ', '')).toBe('16/9');
  });

  it('renders full text, keeps additional media and sanitizes markup', () => {
    const fixture = TestBed.createComponent(DetailCardComponent);
    fixture.componentRef.setInput('card', {
      title: 'A project',
      contentHtml: '<p>First</p><p>Second</p><img src="diagram.webp" onerror="bad()">'
    });
    fixture.detectChanges();
    const element = fixture.nativeElement;
    expect(element.querySelector('h2').textContent).toBe('A project');
    expect(element.querySelectorAll('p')).toHaveLength(2);
    expect(element.querySelector('img').hasAttribute('onerror')).toBe(false);
    expect(element.querySelector('.ui-detail-card__image')).toBeNull();
  });

  it('alternates across groups and prepares the configured card only when rows change', () => {
    const fixture = TestBed.createComponent(SmartListComponent<string>);
    const list = fixture.componentInstance;
    const data = vi.fn((title: string) => ({ title, contentHtml: '<p>Details</p>' }));
    list.config = { detailCard: { imagePosition: 'alternate', data }, groupBy: item => item };
    list.replaceVisibleItems(['One', 'Two', 'Three'], { total: 3 });
    fixture.detectChanges();
    const cards = fixture.nativeElement.querySelectorAll('app-detail-card');
    expect(cards).toHaveLength(3);
    expect(cards[1].querySelector('.ui-detail-card--reverse h2').textContent).toBe('Two');
    expect(cards[2].querySelector('.ui-detail-card--reverse')).toBeNull();
    fixture.detectChanges();
    expect(data).toHaveBeenCalledTimes(3);
    list.replaceVisibleItems(['New'], { total: 1 });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h2').textContent).toBe('New');
  });
});
