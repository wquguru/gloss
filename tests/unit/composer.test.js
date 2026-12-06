import { describe, expect, it, vi } from "vitest";
import { composerText, fillComposer, findComposer, isGrokPage, waitFor } from "../../src/lib/composer.js";

describe("findComposer", () => {
  it("prefers a labelled textarea inside main", () => {
    document.body.innerHTML =
      '<textarea id="a" aria-label="Ask Grok"></textarea><main><textarea id="b" placeholder="Ask anything"></textarea></main>';
    expect(findComposer(document).id).toBe("b");
  });
  it("returns null without a composer", () => {
    document.body.innerHTML = "";
    expect(findComposer(document)).toBeNull();
  });
  it("never picks an unlabelled textarea", () => {
    document.body.innerHTML = '<main><textarea id="search"></textarea></main>';
    expect(findComposer(document)).toBeNull();
  });
});

describe("fillComposer on a textarea", () => {
  function fakeInsert(el) {
    const calls = [];
    document.execCommand = vi.fn((command, _ui, value) => {
      calls.push([command, value]);
      if (command === "insertText") el.value += value;
      return true;
    });
    return calls;
  }

  it("fills through execCommand insertText only, never a synthetic input event", () => {
    document.body.innerHTML = '<form><textarea aria-label="Ask Grok"></textarea></form>';
    const el = document.querySelector("textarea");
    const onInput = vi.fn();
    const onSubmit = vi.fn();
    el.addEventListener("input", onInput);
    document.querySelector("form").addEventListener("submit", onSubmit);
    const calls = fakeInsert(el);
    expect(fillComposer(el, "理解https://x.com/a/status/1")).toBe("理解https://x.com/a/status/1");
    expect(calls).toEqual([["insertText", "理解https://x.com/a/status/1"]]);
    expect(onInput).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(el);
    delete document.execCommand;
  });
  it("appends to an existing draft instead of replacing it", () => {
    document.body.innerHTML = '<textarea aria-label="Ask Grok"></textarea>';
    const el = document.querySelector("textarea");
    el.value = "我的草稿";
    fakeInsert(el);
    expect(fillComposer(el, "new")).toBe("我的草稿\nnew");
    delete document.execCommand;
  });
  it("leaves the textarea untouched when execCommand fails", () => {
    document.body.innerHTML = '<textarea aria-label="Ask Grok"></textarea>';
    const el = document.querySelector("textarea");
    const onInput = vi.fn();
    el.addEventListener("input", onInput);
    document.execCommand = vi.fn(() => false);
    expect(fillComposer(el, "hello")).toBeNull();
    expect(el.value).toBe("");
    expect(onInput).not.toHaveBeenCalled();
    delete document.execCommand;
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

describe("contenteditable composer (x.com grok 2026-12)", () => {
  const grokMarkup =
    '<main><div contenteditable="true" aria-label="Ask anything" class="text-body"></div><input type="file"></main>';

  it("finds the labelled editable div when there is no textarea", () => {
    document.body.innerHTML = '<div contenteditable="true" aria-label="search"></div>' + grokMarkup;
    expect(findComposer(document).getAttribute("aria-label")).toBe("Ask anything");
  });

  it("uses execCommand insertText when the browser supports it", () => {
    document.body.innerHTML = grokMarkup;
    const el = findComposer(document);
    const calls = [];
    document.execCommand = vi.fn((command, _ui, value) => {
      calls.push(command);
      if (command === "insertText") el.append(value);
      return true;
    });
    expect(fillComposer(el, "理解https://x.com/a/status/1")).toBe("理解https://x.com/a/status/1");
    expect(calls).toEqual(["insertText"]);
    delete document.execCommand;
  });

  it("separates an existing draft with a new paragraph", () => {
    document.body.innerHTML = grokMarkup;
    const el = findComposer(document);
    el.textContent = "草稿";
    const calls = [];
    document.execCommand = vi.fn((command, _ui, value) => {
      calls.push(command);
      if (command === "insertText") el.append(value);
      return true;
    });
    fillComposer(el, "new");
    expect(calls).toEqual(["insertParagraph", "insertText"]);
    delete document.execCommand;
  });

  it("never synthesizes input when execCommand is unavailable", () => {
    document.body.innerHTML = grokMarkup;
    const el = findComposer(document);
    el.textContent = "draft";
    const events = vi.fn();
    el.addEventListener("beforeinput", events);
    el.addEventListener("input", events);
    document.execCommand = vi.fn(() => false);
    expect(fillComposer(el, "hello")).toBeNull();
    expect(events).not.toHaveBeenCalled();
    expect(composerText(el)).toBe("draft");
    delete document.execCommand;
  });
});

describe("composer safety", () => {
  it("never picks the post composer or unlabelled editables", () => {
    document.body.innerHTML =
      '<main><div contenteditable="true" aria-label="Post text"></div><div contenteditable="true"></div></main>';
    expect(findComposer(document)).toBeNull();
  });

  it("ignores a reply textarea", () => {
    document.body.innerHTML = '<main><textarea aria-label="Post your reply"></textarea></main>';
    expect(findComposer(document)).toBeNull();
  });

  it("recognises only grok pages", () => {
    expect(isGrokPage("https://x.com/i/grok")).toBe(true);
    expect(isGrokPage("https://x.com/i/grok/c/abc")).toBe(true);
    expect(isGrokPage("https://x.com/i/grok?conversation=1")).toBe(true);
    expect(isGrokPage("https://x.com/i/grokker")).toBe(false);
    expect(isGrokPage("https://x.com/home")).toBe(false);
    expect(isGrokPage("https://evil.com/i/grok")).toBe(false);
    expect(isGrokPage("http://x.com/i/grok")).toBe(false);
    expect(isGrokPage("nope")).toBe(false);
  });
});

describe("async editors", () => {
  it("inserts exactly once when the editor applies execCommand text asynchronously", async () => {
    document.body.innerHTML = '<main><div contenteditable="true" aria-label="Ask anything"></div></main>';
    const el = findComposer(document);
    const beforeinput = vi.fn();
    const input = vi.fn();
    el.addEventListener("beforeinput", beforeinput);
    el.addEventListener("input", input);
    document.execCommand = vi.fn((command, _ui, value) => {
      if (command === "insertText") setTimeout(() => el.append(value), 0);
      return true;
    });
    fillComposer(el, "理解https://x.com/gm365/status/2129211334151836103");
    await new Promise((r) => setTimeout(r, 5));
    expect(el.textContent).toBe("理解https://x.com/gm365/status/2129211334151836103");
    expect(beforeinput).not.toHaveBeenCalled();
    expect(input).not.toHaveBeenCalled();
    delete document.execCommand;
  });

});
