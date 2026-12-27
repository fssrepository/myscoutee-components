export type UiPollPriority = 'background' | 'foreground' | 'notification';

type UiPollLane = 'ui' | 'notification';

export interface UiPollTaskContext {
  signal?: AbortSignal;
}

interface QueuedPollTask {
  id: number;
  priority: UiPollPriority;
  controller: AbortController | null;
  externalSignal?: AbortSignal;
  task: (context: UiPollTaskContext) => void | Promise<void>;
  resolve: () => void;
  unbindExternalAbort: () => void;
}

export class UiPollQueue {
  private readonly queue: QueuedPollTask[] = [];
  private readonly activeTasks = new Map<UiPollLane, QueuedPollTask>();
  private nextTaskId = 0;

  constructor(private readonly popupVisible: () => boolean = () => false) {}

  onPopupShown(): void {
    this.cancelQueuedBackgroundTasks();
    const active = this.activeTasks.get('ui');
    if (active?.priority === 'background') active.controller?.abort();
  }

  run(
    priority: UiPollPriority,
    task: (context: UiPollTaskContext) => void | Promise<void>,
    externalSignal?: AbortSignal
  ): Promise<void> {
    if (externalSignal?.aborted || this.backgroundBlocked(priority)) {
      return Promise.resolve();
    }

    return new Promise(resolve => {
      const controller = typeof AbortController === 'undefined' ? null : new AbortController();
      const abort = () => {
        controller?.abort();
        const index = this.queue.indexOf(queuedTask);
        if (index >= 0) {
          this.queue.splice(index, 1);
          resolve();
        }
      };
      const queuedTask: QueuedPollTask = {
        id: ++this.nextTaskId,
        priority,
        controller,
        externalSignal,
        task,
        resolve,
        unbindExternalAbort: () => externalSignal?.removeEventListener('abort', abort)
      };
      externalSignal?.addEventListener('abort', abort, { once: true });
      this.queue.push(queuedTask);
      this.sortQueue();
      this.drain();
    });
  }

  private drain(): void {
    this.drainLane('notification');
    this.drainLane('ui');
  }

  private drainLane(lane: UiPollLane): void {
    while (!this.activeTasks.has(lane)) {
      const index = this.queue.findIndex(candidate => this.lane(candidate.priority) === lane);
      if (index < 0) return;
      const [task] = this.queue.splice(index, 1);
      // Checking popup visibility can synchronously queue work or cancel this task.
      // Reserve its lane first, keeping the other lane independently available.
      this.activeTasks.set(lane, task);
      if (this.backgroundBlocked(task.priority) || task.externalSignal?.aborted || task.controller?.signal.aborted) {
        task.controller?.abort();
        task.unbindExternalAbort();
        this.activeTasks.delete(lane);
        task.resolve();
        continue;
      }
      void this.execute(task);
      return;
    }
  }

  private async execute(task: QueuedPollTask): Promise<void> {
    try {
      await task.task({ signal: task.controller?.signal });
    } catch {
      // Polling is background synchronization; retain the last stable UI state.
    } finally {
      task.unbindExternalAbort();
      this.activeTasks.delete(this.lane(task.priority));
      task.resolve();
      this.drain();
    }
  }

  private backgroundBlocked(priority: UiPollPriority): boolean {
    if (priority !== 'background') return false;
    try {
      return this.popupVisible();
    } catch {
      // If the popup owner is unavailable, skip this background refresh.
      return true;
    }
  }

  private cancelQueuedBackgroundTasks(): void {
    for (let index = this.queue.length - 1; index >= 0; index -= 1) {
      const task = this.queue[index];
      if (task.priority !== 'background') {
        continue;
      }
      this.queue.splice(index, 1);
      task.controller?.abort();
      task.unbindExternalAbort();
      task.resolve();
    }
  }

  private sortQueue(): void {
    this.queue.sort((left, right) => {
      if (left.priority === right.priority) {
        return left.id - right.id;
      }
      if (left.priority === 'notification') {
        return -1;
      }
      if (right.priority === 'notification') {
        return 1;
      }
      return left.priority === 'foreground' ? -1 : 1;
    });
  }

  private lane(priority: UiPollPriority): UiPollLane {
    return priority === 'notification' ? 'notification' : 'ui';
  }
}
