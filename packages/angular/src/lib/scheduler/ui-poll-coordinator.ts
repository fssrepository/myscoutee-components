import { Injectable, effect, inject } from '@angular/core';

import { PopupPresenceStore } from '../stores/overlay/popup-presence.store';

import { UiPollQueue } from '../../../../common/src/lib/scheduler/ui-poll-queue';
export type { UiPollPriority, UiPollTaskContext } from '../../../../common/src/lib/scheduler/ui-poll-queue';

@Injectable({ providedIn: 'root' })
export class UiPollCoordinator extends UiPollQueue {
  constructor() {
    const popups = inject(PopupPresenceStore);
    super(() => popups.visible());
    effect(() => {
      if (popups.visible()) this.onPopupShown();
    });
  }
}
