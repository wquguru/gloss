export { isGrokPage } from "./session.js";

const EDITABLE = '[contenteditable="true"], [contenteditable=""]';

const COMPOSER_LABEL = /ask|grok|问|提问/i;
const POST_LABEL = /post|tweet|reply|帖|推|回复/i;

function isGrokComposer(el) {
  const label = composerLabel(el);
  return COMPOSER_LABEL.test(label) && !POST_LABEL.test(label);
}

export function findComposer(doc) {
  const main = doc.querySelector("main") ?? doc;
  return [...main.querySelectorAll(`textarea, ${EDITABLE}`)].find(isGrokComposer) ?? null;
}

function composerLabel(el) {
  return `${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("placeholder") ?? ""} ${el.dataset.testid ?? ""}`;
}

function exec(doc, command, value) {
  try {
    return typeof doc.execCommand === "function" && doc.execCommand(command, false, value);
  } catch {
    return false;
  }
}

function caretToEnd(el) {
  if (el.tagName === "TEXTAREA") {
    el.setSelectionRange(el.value.length, el.value.length);
    return;
  }
  const doc = el.ownerDocument;
  const selection = doc.defaultView.getSelection();
  const range = doc.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

export function composerText(el) {
  return el.tagName === "TEXTAREA" ? el.value : el.textContent;
}

export function fillComposer(el, text) {
  const doc = el.ownerDocument;
  const hasDraft = Boolean(composerText(el).trim());
  el.focus();
  caretToEnd(el);
  if (el.tagName === "TEXTAREA") {
    return exec(doc, "insertText", hasDraft ? `\n${text}` : text) ? el.value : null;
  }
  if (hasDraft) exec(doc, "insertParagraph") || exec(doc, "insertLineBreak");
  return exec(doc, "insertText", text) ? el.textContent : null;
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
