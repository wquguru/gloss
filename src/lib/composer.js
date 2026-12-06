const EDITABLE = '[contenteditable="true"], [contenteditable=""]';

export function findComposer(doc) {
  const scopes = [doc.querySelector("main"), doc].filter(Boolean);
  for (const scope of scopes) {
    const textarea = scope.querySelector("textarea");
    if (textarea) return textarea;
    const editables = [...scope.querySelectorAll(EDITABLE)];
    const labelled = editables.find((el) => /ask|grok|问|提问/i.test(el.getAttribute("aria-label") ?? ""));
    if (labelled ?? editables[0]) return labelled ?? editables[0];
  }
  return null;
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
  const view = doc.defaultView;
  const draft = el.textContent;
  el.focus();
  caretToEnd(el);
  if (draft.trim()) exec(doc, "insertParagraph") || exec(doc, "insertLineBreak");
  if (exec(doc, "insertText", text) && el.textContent.includes(text)) return el.textContent;
  const event = new view.InputEvent("beforeinput", { inputType: "insertText", data: text, bubbles: true, cancelable: true });
  const unhandled = el.dispatchEvent(event);
  if (!unhandled && el.textContent.includes(text)) return el.textContent;
  el.textContent = draft.trim() ? `${draft.replace(/\s+$/, "")}\n${text}` : text;
  el.dispatchEvent(new view.InputEvent("input", { inputType: "insertText", data: text, bubbles: true }));
  caretToEnd(el);
  return el.textContent;
}

export function composerText(el) {
  return el.tagName === "TEXTAREA" ? el.value : el.textContent;
}

export function fillComposer(el, text) {
  return el.tagName === "TEXTAREA" ? fillTextarea(el, text) : fillEditable(el, text);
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
