const EDITABLE = '[contenteditable="true"], [contenteditable=""]';

const COMPOSER_LABEL = /ask|grok|问|提问/i;
const POST_LABEL = /post|tweet|reply|帖|推|回复/i;

export function findComposer(doc) {
  const main = doc.querySelector("main") ?? doc;
  const textarea = [...main.querySelectorAll("textarea")].find((el) => !POST_LABEL.test(composerLabel(el)));
  if (textarea) return textarea;
  return (
    [...main.querySelectorAll(EDITABLE)].find((el) => {
      const label = composerLabel(el);
      return COMPOSER_LABEL.test(label) && !POST_LABEL.test(label);
    }) ?? null
  );
}

function composerLabel(el) {
  return `${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("placeholder") ?? ""} ${el.dataset.testid ?? ""}`;
}

function fillTextarea(el, text) {
  const view = el.ownerDocument.defaultView;
  const setter = Object.getOwnPropertyDescriptor(view.HTMLTextAreaElement.prototype, "value").set;
  const current = el.value;
  const next = current.trim() ? `${current.replace(/\s+$/, "")}\n${text}` : text;
  setter.call(el, next);
  el.dispatchEvent(new view.Event("input", { bubbles: true }));
  el.focus();
  el.setSelectionRange(next.length, next.length);
  return next;
}

function exec(doc, command, value) {
  try {
    return typeof doc.execCommand === "function" && doc.execCommand(command, false, value);
  } catch {
    return false;
  }
}

function caretToEnd(el) {
  const doc = el.ownerDocument;
  const selection = doc.defaultView.getSelection();
  const range = doc.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

function fillEditable(el, text) {
  const doc = el.ownerDocument;
  const draft = el.textContent;
  el.focus();
  caretToEnd(el);
  if (draft.trim()) exec(doc, "insertParagraph") || exec(doc, "insertLineBreak");
  return exec(doc, "insertText", text) ? el.textContent : null;
}

export function composerText(el) {
  return el.tagName === "TEXTAREA" ? el.value : el.textContent;
}

export function fillComposer(el, text) {
  return el.tagName === "TEXTAREA" ? fillTextarea(el, text) : fillEditable(el, text);
}

export function isGrokPage(href) {
  try {
    const url = new URL(href);
    return url.hostname === "x.com" && /^\/i\/grok(\/|$)/.test(url.pathname);
  } catch {
    return false;
  }
}

export function waitFor(probe, { timeout = 20000, interval = 200 } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = () => {
      const found = probe();
      if (found) return resolve(found);
      if (Date.now() - started >= timeout) return resolve(null);
      setTimeout(tick, interval);
    };
    tick();
  });
}
