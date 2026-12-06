import { describe, expect, it, vi } from "vitest";
import { fillComposer, findComposer, waitFor } from "../../src/lib/composer.js";

describe("findComposer", () => {
  it("prefers the textarea inside main", () => {
    document.body.innerHTML = '<textarea id="a"></textarea><main><textarea id="b"></textarea></main>';
    expect(findComposer(document).id).toBe("b");
  });
  it("falls back to any textarea or null", () => {
    document.body.innerHTML = '<textarea id="a"></textarea>';
    expect(findComposer(document).id).toBe("a");
    document.body.innerHTML = "";
    expect(findComposer(document)).toBeNull();
  });
});

describe("fillComposer", () => {
  it("sets the value through the native setter and fires input without submitting", () => {
    document.body.innerHTML = '<form><textarea></textarea></form>';
    const el = document.querySelector("textarea");
    const onInput = vi.fn();
    const onSubmit = vi.fn();
    el.addEventListener("input", onInput);
    document.querySelector("form").addEventListener("submit", onSubmit);
    expect(fillComposer(el, "理解https://x.com/a/status/1")).toBe("理解https://x.com/a/status/1");
    expect(el.value).toBe("理解https://x.com/a/status/1");
    expect(onInput).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(el);
  });
  it("appends to an existing draft instead of replacing it", () => {
    document.body.innerHTML = "<textarea></textarea>";
    const el = document.querySelector("textarea");
    el.value = "我的草稿  ";
    expect(fillComposer(el, "new")).toBe("我的草稿\nnew");
  });
});

describe("waitFor", () => {
  it("resolves once the probe succeeds", async () => {
    let n = 0;
    await expect(waitFor(() => (++n >= 3 ? "ok" : null), { interval: 1 })).resolves.toBe("ok");
  });
  it("resolves null on timeout", async () => {
    await expect(waitFor(() => null, { timeout: 5, interval: 1 })).resolves.toBeNull();
  });
});
