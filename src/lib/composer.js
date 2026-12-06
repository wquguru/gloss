export function findComposer(doc) {
  return doc.querySelector("main textarea") ?? doc.querySelector("textarea");
}

export function fillComposer(el, text) {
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
