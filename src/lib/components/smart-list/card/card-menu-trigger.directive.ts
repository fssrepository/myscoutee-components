import { ChangeDetectorRef, Directive, ElementRef, OnDestroy, effect, inject, output } from '@angular/core';
import { AppMenuDispatcher } from '../../menu/menu-dispatcher.service';

/** Keep the button in the card and the menu in the owning list's outlet. */
@Directive({
  selector: 'button[appCardMenuTrigger]',
  exportAs: 'appCardMenuTrigger',
  host: {
    class: 'motion-static',
    'aria-haspopup': 'menu',
    '[attr.aria-expanded]': 'isOpen',
    '[class.is-open]': 'isOpen',
    '(pointerdown)': '$event.stopPropagation()',
    '(keydown.enter)': '$event.stopPropagation()',
    '(keydown.space)': '$event.stopPropagation()',
    '(click)': 'activate($event)'
  }
})
export class CardMenuTriggerDirective implements OnDestroy {
  private readonly dispatcher = inject(AppMenuDispatcher);
  private readonly button = inject(ElementRef<HTMLButtonElement>).nativeElement;
  readonly appCardMenuTrigger = output<HTMLButtonElement>();

  isOpen = false;

  constructor() {
    const cdr = inject(ChangeDetectorRef);
    effect(() => {
      const open = this.dispatcher.activeMenu()?.triggerElement === this.button;
      if (this.isOpen === open) return;
      this.isOpen = open;
      cdr.markForCheck();
    });
  }

  protected activate(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    this.appCardMenuTrigger.emit(this.button);
  }

  ngOnDestroy(): void {
    if (this.dispatcher.activeMenu()?.triggerElement === this.button) this.dispatcher.close();
  }
}
