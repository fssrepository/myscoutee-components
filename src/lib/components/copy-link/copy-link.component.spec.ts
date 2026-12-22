import { TestBed } from '@angular/core/testing';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { CopyLinkComponent } from './copy-link.component';

describe('Copy link', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  function setup() {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    TestBed.configureTestingModule({ providers: [{ provide: UI_TRANSLATIONS, useValue: {
      revision: () => 0, currentLanguage: () => 'en', translate: (key: string) => key
    } }] });
    const fixture = TestBed.createComponent(CopyLinkComponent);
    const root: HTMLElement = fixture.nativeElement;
    const set = (name: string, value: string | boolean) => {
      fixture.componentRef.setInput(name, value);
      fixture.detectChanges();
    };
    set('value', 'first');
    const click = () => root.querySelector<HTMLElement>('[data-guide-item="copy"]')!.click();
    return { writeText, fixture, root, set, click };
  }

  it('only writes an enabled nonempty value and clears success when the value changes', async () => {
    const { writeText, fixture, root, set, click } = setup();
    set('disabled', true);
    click();
    set('value', '');
    set('disabled', false);
    click();
    expect(writeText).not.toHaveBeenCalled();
    set('value', 'second');
    click();
    await fixture.whenStable();
    expect(writeText).toHaveBeenCalledExactlyOnceWith('second');
    expect(root.textContent).toContain('done');
    set('value', 'third');
    expect(root.textContent).toContain('content_copy');
  });

  it('keeps failures with the attempted value, including a late clipboard response', async () => {
    const { writeText, fixture, root, set, click } = setup();
    writeText.mockRejectedValueOnce(new Error('Unavailable'));
    click();
    await fixture.whenStable();
    expect(root.querySelector('[role=alert]')).not.toBeNull();
    set('value', 'second');
    expect(root.querySelector('[role=alert]')).toBeNull();
    let fail!: (error: Error) => void;
    writeText.mockReturnValueOnce(new Promise<void>((_, reject) => fail = reject));
    click();
    set('disabled', true);
    fail(new Error('Late'));
    await fixture.whenStable();
    expect(root.querySelector('[role=alert]')).toBeNull();
  });
});
