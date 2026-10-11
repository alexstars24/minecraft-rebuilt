import { test } from "node:test";
import assert from "node:assert/strict";
import { MouseCapture } from "../src/mouse-capture.js";

test("default timers call browser APIs without using the capture controller as their receiver", () => {
  const originalSet = globalThis.setTimeout,
    originalClear = globalThis.clearTimeout;
  let scheduled = 0,
    cleared = 0;
  globalThis.setTimeout = function () {
    if (this && this !== globalThis) throw new TypeError("Illegal invocation");
    return ++scheduled;
  };
  globalThis.clearTimeout = function () {
    if (this && this !== globalThis) throw new TypeError("Illegal invocation");
    cleared++;
  };
  try {
    const target = { focus() {}, requestPointerLock() {} };
    const capture = new MouseCapture({
      element: () => target,
      document: { pointerLockElement: null },
      canCapture: () => true,
    });
    capture.request();
    assert.equal(scheduled, 1);
    capture.release();
    assert.ok(cleared > 0);
  } finally {
    globalThis.setTimeout = originalSet;
    globalThis.clearTimeout = originalClear;
  }
});

function browser({ legacy = false, throws = false } = {}) {
  const requests = [],
    timers = new Map(),
    errors = [],
    releases = [];
  let timerId = 0,
    captured = 0,
    canCapture = true,
    exits = 0;
  const document = {
    pointerLockElement: null,
    hasFocus: () => true,
    exitPointerLock() {
      exits++;
      // The browser completes the exit later, through unlocked().
    },
  };
  const element = {
    focus() {},
    requestPointerLock() {
      if (throws) throw new Error("Capture unavailable");
      if (legacy) {
        requests.push({});
        return;
      }
      let resolve, reject;
      const promise = new Promise((yes, no) => {
        resolve = yes;
        reject = no;
      });
      requests.push({ resolve, reject });
      return promise;
    },
  };
  const capture = new MouseCapture({
    element: () => element,
    document,
    canCapture: () => canCapture,
    onCaptured: () => captured++,
    onReleased: (unexpected) => releases.push(unexpected),
    onError: (error) => errors.push(error),
    setTimer: (fn, ms) => {
      const id = ++timerId;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimer: (id) => timers.delete(id),
  });
  return {
    capture,
    document,
    element,
    requests,
    errors,
    releases,
    get captured() {
      return captured;
    },
    get exits() {
      return exits;
    },
    menu() {
      canCapture = false;
      capture.release();
    },
    play() {
      canCapture = true;
      capture.request();
    },
    locked() {
      document.pointerLockElement = element;
      capture.change();
    },
    unlocked() {
      document.pointerLockElement = null;
      capture.change();
    },
    runTimers(ms) {
      for (const [id, timer] of [...timers]) {
        if (timer.ms !== ms || !timers.has(id)) continue;
        timers.delete(id);
        timer.fn();
      }
    },
  };
}

test("repeated inventory exits wait for the previous asynchronous release and restore capture", () => {
  const b = browser();
  b.play();
  b.locked();
  for (let cycle = 0; cycle < 8; cycle++) {
    const count = b.requests.length;
    b.menu();
    b.play();
    b.play();
    assert.equal(
      b.requests.length,
      count,
      "do not request before release completes",
    );
    b.unlocked();
    assert.equal(
      b.requests.length,
      count + 1,
      "only one recapture is requested",
    );
    b.locked();
    assert.equal(b.capture.locked, true);
    assert.equal(b.errors.length, 0);
  }
  assert.equal(b.exits, 8);
  assert.equal(
    b.releases.includes(true),
    false,
    "inventory exits never become unexpected pauses",
  );
});

test("a stale rejection and unscoped browser error cannot cancel the newer inventory-exit request", async () => {
  const b = browser();
  b.play();
  const old = b.requests[0];
  b.menu();
  b.play();
  old.reject(new Error("Old request cancelled"));
  await Promise.resolve();
  b.capture.error();
  b.play();
  assert.equal(
    b.requests.length,
    2,
    "the newer request remains pending instead of duplicating",
  );
  assert.equal(b.errors.length, 0);
  b.locked();
  b.requests[1].resolve();
  await Promise.resolve();
  assert.equal(b.capture.locked, true);
  assert.equal(b.capture.lastError, null);
});

test("a late capture granted after opening a menu is released without enabling gameplay", () => {
  const b = browser();
  b.play();
  b.menu();
  b.locked();
  assert.equal(b.captured, 0);
  assert.equal(b.exits, 1);
  assert.equal(b.capture.locked, false);
  b.unlocked();
  assert.equal(b.requests.length, 1);
});

test("the latest promise rejection reports its error and a subsequent gesture can recover", async () => {
  const b = browser();
  b.play();
  b.capture.error();
  assert.equal(b.errors.length, 0, "wait for the scoped promise error");
  b.requests[0].reject(new Error("Document is inactive"));
  await Promise.resolve();
  assert.deepEqual(b.errors, ["Document is inactive"]);
  b.play();
  b.locked();
  assert.equal(b.capture.lastError, null);
  assert.equal(b.capture.locked, true);
});

test("transient request limits retry while playing, but opening a menu cancels the retry", async () => {
  const b = browser();
  b.play();
  b.requests[0].reject(new Error("Too many pointer lock requests"));
  await Promise.resolve();
  b.runTimers(500);
  assert.equal(b.requests.length, 2);
  b.requests[1].reject(
    new Error("The user exited the lock before this request"),
  );
  await Promise.resolve();
  b.menu();
  b.runTimers(500);
  assert.equal(
    b.requests.length,
    2,
    "a queued retry cannot capture an inventory",
  );
  assert.equal(b.errors.length, 0);
});

test("browser Escape or focus loss is an unexpected release and can pause gameplay", () => {
  const b = browser();
  b.play();
  b.locked();
  b.unlocked();
  assert.equal(b.releases.at(-1), true);
  assert.equal(b.capture.locked, false);
});

test("legacy event-only browsers report failure and recover through a new capture request", () => {
  const b = browser({ legacy: true });
  b.play();
  b.capture.error();
  assert.equal(b.errors.length, 1);
  b.play();
  b.locked();
  assert.equal(b.capture.locked, true);
  assert.equal(b.requests.length, 2);
});

test("a missing release event is recovered after the browser reports no locked element", () => {
  const b = browser();
  b.play();
  b.locked();
  b.menu();
  b.play();
  b.document.pointerLockElement = null;
  b.runTimers(50);
  assert.equal(b.requests.length, 2);
  b.locked();
  assert.equal(b.capture.locked, true);
  b.runTimers(1500);
  assert.equal(b.errors.length, 0);
});

test("capture timeouts and synchronous API failures do not leave input permanently pending", () => {
  const b = browser();
  b.play();
  b.runTimers(1500);
  assert.equal(b.errors.length, 1);
  b.play();
  assert.equal(b.requests.length, 2);
  b.locked();
  assert.equal(b.capture.locked, true);
  const throwing = browser({ throws: true });
  throwing.play();
  assert.deepEqual(throwing.errors, ["Capture unavailable"]);
  throwing.play();
  assert.equal(throwing.errors.length, 2);
});
