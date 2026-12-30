import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach } from "vitest";
import { cleanup } from "@testing-library/react";

// jsdom doesn't implement pointer capture; our drag logic calls it, so stub it.
if (!Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = function () {};
}
if (!Element.prototype.releasePointerCapture) {
  Element.prototype.releasePointerCapture = function () {};
}
if (!Element.prototype.hasPointerCapture) {
  Element.prototype.hasPointerCapture = function () {
    return false;
  };
}
// jsdom has no layout engine and doesn't implement scrollIntoView either;
// MemoPanel calls it when focusing a Small Things row, so stub it too.
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = function () {};
}

// jsdom has no ResizeObserver; FullCalendar watches its own size with
// one. With no layout there's nothing to report, so a no-op is enough.
if (!("ResizeObserver" in globalThis)) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

beforeEach(() => {
  localStorage.clear();
  // jsdom's default viewport (1024px) is narrower than the app's own
  // "half screen" auto-collapse breakpoint, which would make every test
  // start with the left panel collapsed regardless of what it's actually
  // testing. Default to a normal desktop width; tests that specifically
  // exercise the narrow/auto-collapse behavior set their own width.
  Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: 1600 });
});

afterEach(() => {
  cleanup();
});
