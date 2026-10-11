// Browser capture is asynchronous. Keep each request's result attached to that
// request, and wait for an inventory unlock to finish before requesting again.
export class MouseCapture {
  constructor({
    element,
    document,
    canCapture,
    onCaptured = () => {},
    onReleased = () => {},
    onError = () => {},
    setTimer = (callback, delay) => setTimeout(callback, delay),
    clearTimer = (id) => clearTimeout(id),
  }) {
    Object.assign(this, {
      element,
      document,
      canCapture,
      onCaptured,
      onReleased,
      onError,
      setTimer,
      clearTimer,
    });
    this.desired = false;
    this.locked = false;
    this.releasePending = false;
    this.requestAfterRelease = false;
    this.pending = null;
    this.retries = 0;
    this.lastError = null;
  }
  clearTimers() {
    this.clearTimer(this.watchdog);
    this.clearTimer(this.retryTimer);
    this.clearTimer(this.releaseTimer);
  }
  accept() {
    this.clearTimers();
    this.pending = null;
    this.locked = true;
    this.retries = 0;
    this.lastError = null;
    this.onCaptured();
  }
  request() {
    if (!this.canCapture()) return;
    this.desired = true;
    if (this.releasePending) {
      this.requestAfterRelease = true;
      // Some implementations update the element before dispatching the event.
      // The event normally drains this queue; the timer covers a missing event.
      this.clearTimer(this.releaseTimer);
      this.releaseTimer = this.setTimer(() => {
        if (this.releasePending && !this.document.pointerLockElement)
          this.change();
      }, 50);
      return;
    }
    if (this.document.pointerLockElement === this.element()) {
      this.accept();
      return;
    }
    if (this.pending) return;
    this.clearTimer(this.retryTimer);
    const attempt = (this.pending = { promise: false });
    this.watchdog = this.setTimer(() => {
      if (this.pending !== attempt) return;
      if (this.document.pointerLockElement === this.element()) this.change();
      else this.fail(attempt, new Error("Mouse capture did not complete."));
    }, 1500);
    try {
      const target = this.element();
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      const result = target.requestPointerLock();
      attempt.promise = typeof result?.then === "function";
      if (attempt.promise)
        result.then(
          () => {
            if (
              this.pending === attempt &&
              this.document.pointerLockElement === target
            )
              this.change();
          },
          (error) => this.fail(attempt, error),
        );
    } catch (error) {
      this.fail(attempt, error);
    }
  }
  fail(attempt, error) {
    if (this.pending !== attempt) return;
    this.clearTimer(this.watchdog);
    this.pending = null;
    this.lastError = error?.message || String(error);
    const transient =
      /Too many pointer lock requests|exited the lock before/i.test(
        this.lastError,
      );
    if (
      transient &&
      this.retries < 6 &&
      this.desired &&
      this.canCapture() &&
      this.document.hasFocus()
    ) {
      this.retries++;
      this.retryTimer = this.setTimer(() => {
        if (this.desired && this.canCapture() && !this.locked) this.request();
      }, 500);
    } else this.onError(this.lastError);
  }
  error() {
    // pointerlockerror carries no request identifier. Promise rejections do,
    // so a late event from an old request must not cancel a newer request.
    if (this.pending && !this.pending.promise)
      this.fail(
        this.pending,
        new Error("The browser could not capture the mouse."),
      );
  }
  change() {
    if (this.document.pointerLockElement === this.element()) {
      if (!this.desired || !this.canCapture()) {
        this.release();
      } else if (!this.releasePending) this.accept();
      return;
    }
    const unexpected = this.locked && !this.releasePending;
    const retry =
      this.releasePending &&
      this.requestAfterRelease &&
      this.desired &&
      this.canCapture();
    this.clearTimer(this.releaseTimer);
    this.locked = false;
    this.releasePending = false;
    this.requestAfterRelease = false;
    this.onReleased(unexpected);
    if (retry) this.request();
  }
  release() {
    this.clearTimers();
    this.desired = false;
    this.pending = null;
    this.requestAfterRelease = false;
    this.retries = 0;
    this.lastError = null;
    const lockedElement = this.document.pointerLockElement;
    this.releasePending = lockedElement === this.element();
    this.locked = false;
    this.onReleased(false);
    if (this.releasePending) this.document.exitPointerLock();
  }
}
