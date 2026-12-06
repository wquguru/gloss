import { describe, expect, it, vi } from "vitest";
import { composerText, fillComposer, findComposer, waitFor } from "../../src/lib/composer.js";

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

  it("lets an editor framework handle beforeinput when execCommand is unavailable", () => {
    document.body.innerHTML = grokMarkup;
    const el = findComposer(document);
    el.addEventListener("beforeinput", (event) => {
      event.preventDefault();
      el.textContent += event.data;
    });
    expect(fillComposer(el, "hello")).toBe("hello");
  });

  it("falls back to setting text and firing input", () => {
    document.body.innerHTML = grokMarkup;
    const el = findComposer(document);
    el.textContent = "draft ";
    const onInput = vi.fn();
    el.addEventListener("input", onInput);
    expect(fillComposer(el, "hello")).toBe("draft\nhello");
    expect(onInput).toHaveBeenCalledTimes(1);
    expect(composerText(el)).toBe("draft\nhello");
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

  it("stops after a framework handles beforeinput even if it renders later", async () => {
    document.body.innerHTML = '<main><div contenteditable="true" aria-label="Ask anything"></div></main>';
    const el = findComposer(document);
    el.addEventListener("beforeinput", (event) => {
      event.preventDefault();
      setTimeout(() => el.append(event.data), 0);
    });
    fillComposer(el, "once");
    await new Promise((r) => setTimeout(r, 5));
    expect(el.textContent).toBe("once");
  });
});
