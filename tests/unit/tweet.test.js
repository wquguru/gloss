import { describe, expect, it, vi } from "vitest";
import { applyLabel, buildPrompt, canonicalStatusUrl, decorateTweets, findActionBar, findAvatar, findGrokButton, findLegacyGrokButton, findStatusUrl, parseStatusUrl } from "../../src/lib/tweet.js";

const shareButton = (testid = "share", count = "") => `
  <div class="css-cell r-18u37iz" id="cell-${testid}"><button aria-label="${testid}" role="button" class="css-act r-1777fci" data-testid="${testid}" type="button">
    <div dir="ltr" class="css-label r-37j5jr" style="color: rgb(83, 100, 113);">
      <div class="css-box r-xoduu5"><div class="css-hover r-sdzlij"></div><svg viewBox="0 0 24 24" aria-hidden="true" class="r-4qtqp9 r-yyyyoo"><g><path d="M1 1h2"></path></g></svg></div>
      ${count ? `<div class="css-count"><span>${count}</span></div>` : ""}
    </div>
  </button></div>`;
const ACTIONS = shareButton("reply", "19") + shareButton("share");

const tweetHtml = (user, id, extra = "") => `
  <article data-testid="tweet">
    <a href="/${user}"><span>${user}</span></a>
    <a href="/${user}/status/${id}"><time datetime="2026-12-06">1h</time></a>
    ${extra}
    <div role="group">${ACTIONS}</div>
  </article>`;

describe("parseStatusUrl", () => {
  it("parses relative and absolute status links", () => {
    expect(parseStatusUrl("/matrosov/status/2129354313881489510")).toEqual({ user: "matrosov", id: "2129354313881489510" });
    expect(parseStatusUrl("https://x.com/matrosov/status/2129354313881489510?a=xoy&s=20")).toEqual({
      user: "matrosov",
      id: "2129354313881489510",
    });
    expect(parseStatusUrl("https://twitter.com/a_b/status/1/photo/1")).toEqual({ user: "a_b", id: "1" });
  });

  it("rejects non status or foreign links", () => {
    expect(parseStatusUrl("/home")).toBeNull();
    expect(parseStatusUrl("https://evil.com/a/status/1")).toBeNull();
    expect(parseStatusUrl("/i/status/1")).toBeNull();
    expect(parseStatusUrl("http://[bad")).toBeNull();
  });
});

describe("buildPrompt", () => {
  const url = canonicalStatusUrl({ user: "u", id: "9" });
  it("substitutes {url}", () => {
    expect(buildPrompt("理解{url}", url)).toBe("理解https://x.com/u/status/9");
    expect(buildPrompt("{url} 和 {url}", url)).toBe(`${url} 和 ${url}`);
  });
  it("appends when no placeholder", () => {
    expect(buildPrompt("解释一下：", url)).toBe(`解释一下：${url}`);
  });
});

describe("findStatusUrl", () => {
  it("uses the first time-bearing status link, ignoring quoted tweets after it", () => {
    document.body.innerHTML = tweetHtml("alice", "111", '<a href="/bob/status/222"><time>2h</time></a>');
    expect(findStatusUrl(document.querySelector("article"))).toBe("https://x.com/alice/status/111");
  });
  it("falls back to any own status link, and returns null without one", () => {
    document.body.innerHTML = '<article data-testid="tweet"><a href="/a/status/1">x</a></article>';
    expect(findStatusUrl(document.querySelector("article"))).toBe("https://x.com/a/status/1");
    document.body.innerHTML = '<article data-testid="tweet"><a href="/a">x</a></article>';
    expect(findStatusUrl(document.querySelector("article"))).toBeNull();
  });
});

describe("decorateTweets", () => {
  it("adds one button per tweet, idempotently, and reports the status url", () => {
    document.body.innerHTML = tweetHtml("alice", "111") + tweetHtml("bob", "222");
    const onAsk = vi.fn();
    expect(decorateTweets(document, { label: "理解", onAsk })).toBe(2);
    expect(decorateTweets(document, { label: "理解", onAsk })).toBe(0);
    const buttons = document.querySelectorAll("[data-xreader-button]");
    expect(buttons).toHaveLength(2);
    expect(buttons[0].getAttribute("aria-label")).toBe("理解（注疏）");
    expect(buttons[0].textContent.trim()).toBe("");
    buttons[1].click();
    expect(onAsk).toHaveBeenCalledWith("https://x.com/bob/status/222", null);
  });

  it("skips articles without an action bar", () => {
    document.body.innerHTML = '<article data-testid="tweet"><a href="/a/status/1"><time></time></a></article>';
    expect(decorateTweets(document, { label: "x", onAsk: () => {} })).toBe(0);
    expect(document.querySelector("article").dataset.xreader).toBeUndefined();
  });

  it("leaves posts alone while the tab is on a Grok page and decorates them once it leaves", () => {
    document.body.innerHTML = tweetHtml("alice", "111");
    let href = "https://x.com/i/grok/c/abc";
    const pageUrl = () => href;
    expect(decorateTweets(document, { label: "理解", onAsk: () => {}, pageUrl })).toBe(0);
    href = "https://x.com/home";
    expect(decorateTweets(document, { label: "理解", onAsk: () => {}, pageUrl })).toBe(1);
  });

  it("re-adds the button when X re-renders and drops it", () => {
    document.body.innerHTML = tweetHtml("alice", "111");
    const onAsk = vi.fn();
    expect(decorateTweets(document, { label: "理解", onAsk })).toBe(1);
    document.querySelector("[data-xreader-button]").remove();
    expect(decorateTweets(document, { label: "理解", onAsk })).toBe(1);
    expect(decorateTweets(document, { label: "理解", onAsk })).toBe(0);
    expect(document.querySelectorAll("[data-xreader-button]")).toHaveLength(1);
  });

  it("decorates an outer post even when its nested post already has a button", () => {
    document.body.innerHTML = `<article><span><button aria-label="Explain this post"></button></span><a href="/a/status/1">x</a>
      <article><span><button aria-label="Explain this post"></button></span><a href="/b/status/2">y</a></article></article>`;
    expect(decorateTweets(document, { label: "理解", onAsk: () => {} })).toBe(2);
    document.querySelector("article > [data-xreader-button]").remove();
    expect(decorateTweets(document, { label: "理解", onAsk: () => {} })).toBe(1);
  });

  it("reads the url at click time so recycled articles stay correct", () => {
    document.body.innerHTML = tweetHtml("alice", "111");
    const onAsk = vi.fn();
    decorateTweets(document, { label: "理解", onAsk });
    document.querySelector("article a[href*=status]").setAttribute("href", "/carol/status/333");
    document.querySelector("[data-xreader-button]").click();
    expect(onAsk).toHaveBeenCalledWith("https://x.com/carol/status/333", null);
  });
});

const redesigned = ({ user, id, analytics = true, quote = "", slider = false }) => `
  <article tabindex="0">
    <a href="/${user}"><span>${user}</span></a>
    <div lang="zh">post text</div>
    ${quote}
    ${slider ? '<div role="group" aria-label="Seek slider"><div role="slider"></div></div>' : ""}
    <div role="group" aria-label="19 replies, 13 reposts, 244 likes, 213 bookmarks, 46708 views">
      ${ACTIONS}
      ${analytics ? `<a href="/${user}/status/${id}/analytics">46K</a>` : ""}
    </div>
  </article>`;

describe("redesigned x.com markup", () => {
  it("finds the status from the action bar analytics link and skips the seek slider", () => {
    document.body.innerHTML = redesigned({ user: "gm365", id: "777", slider: true });
    const onAsk = vi.fn();
    expect(decorateTweets(document, { label: "理解", onAsk })).toBe(1);
    const button = document.querySelector("[data-xreader-button]");
    expect(button.closest('[role="group"]').getAttribute("aria-label")).toMatch(/replies/);
    button.click();
    expect(onAsk).toHaveBeenCalledWith("https://x.com/gm365/status/777", null);
  });

  it("ignores links inside a quoted post", () => {
    const quote = '<div role="link"><a href="/other/status/999">quoted</a></div>';
    document.body.innerHTML = redesigned({ user: "gm365", id: "777", analytics: false, quote }).replace(
      '<div lang="zh">',
      '<a href="/gm365/status/777/photo/1">img</a><div lang="zh">',
    );
    expect(findStatusUrl(document.querySelector("article"))).toBe("https://x.com/gm365/status/777");
  });

  it("falls back to the page url for the focal post on a status page", () => {
    document.body.innerHTML = redesigned({ user: "gm365", id: "777", analytics: false });
    const onAsk = vi.fn();
    const pageUrl = () => "https://x.com/gm365/status/2129354313881489510";
    expect(decorateTweets(document, { label: "理解", onAsk, pageUrl })).toBe(1);
    document.querySelector("[data-xreader-button]").click();
    expect(onAsk).toHaveBeenCalledWith("https://x.com/gm365/status/2129354313881489510", null);
  });

  it("uses the page url only for the first post, never for replies below it", () => {
    document.body.innerHTML =
      redesigned({ user: "gm365", id: "777", analytics: false }) + redesigned({ user: "reply", id: "888", analytics: false });
    const pageUrl = () => "https://x.com/gm365/status/777";
    expect(decorateTweets(document, { label: "理解", onAsk: () => {}, pageUrl })).toBe(1);
    expect(document.querySelectorAll("article")[1].querySelector("[data-xreader-button]")).toBeNull();
  });

  it("skips posts without any resolvable status and nested articles", () => {
    document.body.innerHTML = redesigned({ user: "a", id: "1" }).replace(
      "</article>",
      '<article><div role="group" aria-label="1 reply"><a href="/b/status/2">x</a></div></article></article>',
    );
    const onAsk = vi.fn();
    expect(decorateTweets(document, { label: "理解", onAsk })).toBe(1);
    expect(document.querySelectorAll("[data-xreader-button]")).toHaveLength(1);
    document.querySelector("[data-xreader-button]").click();
    expect(onAsk).toHaveBeenCalledWith("https://x.com/a/status/1", null);
    document.body.innerHTML = redesigned({ user: "a", id: "1", analytics: false });
    expect(decorateTweets(document, { label: "理解", onAsk: () => {} })).toBe(0);
  });

  it("finds the action bar by label in chinese ui", () => {
    document.body.innerHTML = '<article><div role="group" aria-label="3 回复、5 喜欢"><a href="/z/status/5/analytics">v</a></div><div role="group" aria-label="other"></div></article>';
    expect(findActionBar(document.querySelector("article")).getAttribute("aria-label")).toBe("3 回复、5 喜欢");
  });
});

const GROK_HEADER = `
  <div class="flex items-start justify-between gap-2">
    <a href="/gm365">gm365</a>
    <div class="-me-0.5 flex shrink-0 items-center gap-1 whitespace-nowrap">
      <span class="contents lg:hidden"><button aria-label="Follow @gm365" class="x-button">Follow</button></span>
      <span class="flex @max-[290px]/post:hidden"><button data-slot="xds-button" aria-label="Explain this post" type="button" class="group x-button h-8 w-8 text-secondary" style="border-radius:9999px"><span class="x-button-slot"><svg data-icon="icon-logo-grok" viewBox="0 0 24 24"><path d="M0 0"></path></svg></span></button></span>
      <button aria-label="More" class="x-button">...</button>
    </div>
  </div>`;

describe("placement next to the native Grok button", () => {
  const article = (header) => `
    <article>
      ${header}
      <div lang="zh">text</div>
      <div role="group" aria-label="19 replies, 46708 views"><a href="/gm365/status/2129211334151836103/analytics">v</a></div>
    </article>`;

  it("inserts an icon button right after the Explain this post button, styled like it", () => {
    document.body.innerHTML = article(GROK_HEADER);
    const onAsk = vi.fn();
    expect(decorateTweets(document, { label: "理解", onAsk })).toBe(1);
    const ours = document.querySelector("[data-xreader-button]");
    const grokHolder = document.querySelector('[aria-label="Explain this post"]').parentElement;
    expect(grokHolder.nextElementSibling).toBe(ours);
    expect(ours.nextElementSibling.getAttribute("aria-label")).toBe("More");
    expect(ours.className).toContain("x-button");
    expect(ours.className).toBe(document.querySelector('[aria-label="Explain this post"]').className);
    expect(ours.getAttribute("style")).toBe("border-radius:9999px");
    expect(ours.querySelector("svg")).not.toBeNull();
    expect(ours.querySelector('svg[data-icon="icon-logo-grok"]')).toBeNull();
    expect(ours.getAttribute("aria-label")).toBe("理解（注疏）");
    expect(document.querySelector('[role="group"] [data-xreader-button]')).toBeNull();
    ours.click();
    expect(onAsk).toHaveBeenCalledWith("https://x.com/gm365/status/2129211334151836103", null);
  });

  it("decorates a nested post that has its own Grok button, without leaking into the outer post", () => {
    const inner = `<div role="link"><article>${GROK_HEADER.replace("gm365", "xuanwo")}<div role="group" aria-label="2 replies, 9 views"><a href="/xuanwo/status/2129240509101244693/analytics">v</a></div></article></div>`;
    document.body.innerHTML = article(GROK_HEADER).replace("</article>", `${inner}</article>`);
    const onAsk = vi.fn();
    expect(decorateTweets(document, { label: "理解", onAsk })).toBe(2);
    const [outer, nested] = document.querySelectorAll("article");
    const outerButtons = [...outer.querySelectorAll("[data-xreader-button]")].filter((b) => b.closest("article") === outer);
    const innerButtons = nested.querySelectorAll("[data-xreader-button]");
    expect(outerButtons).toHaveLength(1);
    expect(innerButtons).toHaveLength(1);
    expect(nested.querySelector('[aria-label="Explain this post"]').parentElement.nextElementSibling).toBe(innerButtons[0]);
    innerButtons[0].click();
    expect(onAsk).toHaveBeenLastCalledWith("https://x.com/xuanwo/status/2129240509101244693", null);
    outerButtons[0].click();
    expect(onAsk).toHaveBeenLastCalledWith("https://x.com/gm365/status/2129211334151836103", null);
    expect(onAsk).toHaveBeenCalledTimes(2);
    expect(decorateTweets(document, { label: "理解", onAsk })).toBe(0);
  });

  it("finds the grok button by icon in any ui language", () => {
    document.body.innerHTML = article(GROK_HEADER.replace("Explain this post", "解释这篇帖子"));
    expect(findGrokButton(document.querySelector("article"))).not.toBeNull();
  });

  it("ignores grok buttons inside quoted posts and uses the action bar instead", () => {
    document.body.innerHTML = article(`<div role="link">${GROK_HEADER}</div>`).replace('<a href="/gm365/status', `${ACTIONS}<a href="/gm365/status`);
    decorateTweets(document, { label: "理解", onAsk: () => {} });
    const ours = document.querySelector("[data-xreader-button]");
    expect(ours.closest('[role="group"]')).not.toBeNull();
    expect(ours.dataset.xreaderStyle).toBe("action");
  });

  it("relabels icon buttons via title without wiping the icon", () => {
    document.body.innerHTML = article(GROK_HEADER);
    decorateTweets(document, { label: "理解", onAsk: () => {} });
    const ours = document.querySelector("[data-xreader-button]");
    applyLabel(ours, "问Grok");
    expect(ours.title).toBe("问Grok（注疏）");
    expect(ours.querySelector("svg")).not.toBeNull();
  });
});

describe("older x.com design without a Grok button", () => {
  const legacy = (bar = ACTIONS) => `
    <article data-testid="tweet">
      <a href="/wquguru/status/2131212201902178409"><time>1h</time></a>
      <div role="group" aria-label="9 replies, 64 reposts, 272 likes">${bar}</div>
    </article>`;

  it("adds an icon button cloned from the last native action, never a text button", () => {
    document.body.innerHTML = legacy();
    const onAsk = vi.fn();
    expect(decorateTweets(document, { label: "理解", onAsk })).toBe(1);
    const bar = document.querySelector('[role="group"]');
    const cell = bar.lastElementChild;
    const ours = cell.firstElementChild;
    const share = bar.querySelector('[data-testid="share"]');
    expect(cell.hasAttribute("data-xreader-cell")).toBe(true);
    expect(cell.className).toBe(share.parentElement.className);
    expect(cell.id).toBe("");
    expect(ours.hasAttribute("data-xreader-button")).toBe(true);
    expect(ours.className).toBe(share.className);
    expect(ours.firstElementChild.getAttribute("style")).toBe("color: rgb(83, 100, 113);");
    expect(ours.querySelector(".css-hover")).not.toBeNull();
    expect(ours.querySelector(".css-count")).toBeNull();
    expect(ours.querySelector("[data-testid]")).toBeNull();
    expect(ours.getAttribute("data-testid")).toBeNull();
    expect(ours.getAttribute("aria-label")).toBe("理解（注疏）");
    expect(ours.textContent.trim()).toBe("");
    const svg = ours.querySelector("svg");
    expect(svg.getAttribute("class")).toBe("r-4qtqp9 r-yyyyoo");
    expect(svg.style.fill).toBe("none");
    expect(svg.querySelectorAll("path")).toHaveLength(7);
    expect(share.querySelector("svg path").getAttribute("d")).toBe("M1 1h2");
    ours.click();
    expect(onAsk).toHaveBeenCalledWith("https://x.com/wquguru/status/2131212201902178409", null);
    expect(decorateTweets(document, { label: "理解", onAsk })).toBe(0);
  });

  it("skips posts whose action bar has no icon button to match", () => {
    document.body.innerHTML = legacy("<button>reply</button>");
    expect(decorateTweets(document, { label: "理解", onAsk: () => {} })).toBe(0);
    expect(document.querySelector("[data-xreader-button]")).toBeNull();
  });

  it("re-adds the cell when X re-renders the action bar", () => {
    document.body.innerHTML = legacy();
    decorateTweets(document, { label: "理解", onAsk: () => {} });
    document.querySelector("[data-xreader-cell]").remove();
    expect(decorateTweets(document, { label: "理解", onAsk: () => {} })).toBe(1);
    expect(document.querySelectorAll("[data-xreader-cell]")).toHaveLength(1);
  });

  it("does not wrap the button in a copy of the bar when actions sit directly in it", () => {
    document.body.innerHTML = legacy('<button data-testid="like"><div><div><svg><path d="M0 0"></path></svg></div></div></button>');
    decorateTweets(document, { label: "理解", onAsk: () => {} });
    const cell = document.querySelector("[data-xreader-cell]");
    expect(cell.parentElement.getAttribute("role")).toBe("group");
    expect(cell.getAttribute("role")).toBeNull();
    expect(cell.getAttribute("aria-label")).toBeNull();
  });
});

describe("older x.com design with a Grok actions button in the header", () => {
  const GROK_PATH = "M12.745 20.54l10.97-8.19c.539-.4 1.307-.244 1.564.38z";
  const legacyGrok = (label = "Grok actions") => `
    <div class="css-g5y9jx r-18u37iz r-1h0z5md"><button aria-label="${label}" role="button" class="css-g5y9jx r-1777fci r-bt1l66" type="button">
      <div dir="ltr" class="css-146c3p1 r-16dba41" style="color: rgb(231, 233, 234);">
        <div class="css-g5y9jx r-xoduu5"><div class="css-hover r-sdzlij"></div><div class="css-g5y9jx r-xoduu5 r-bnwqim"><svg viewBox="0 0 33 32" aria-hidden="true" class="r-4qtqp9 r-yyyyoo"><g><path d="${GROK_PATH}"></path></g></svg></div></div>
      </div>
    </button></div>`;
  const header = (grok) => `
    <div class="css-g5y9jx r-1awozwy r-18u37iz r-1cmwbt1 r-1wtj0ep">
      <div style="min-width: 0px;"><button aria-label="Follow @dummerspast39" data-testid="1823248660601212928-follow" type="button"><span>Follow</span></button></div>
      ${grok}
      <div class="css-g5y9jx r-1awozwy r-6koalj r-18u37iz"><button aria-label="More" data-testid="caret" type="button"><svg viewBox="0 0 24 24"><path d="M3 12z"></path></svg></button></div>
    </div>`;
  const focal = (grok = legacyGrok()) => `
    <article data-testid="tweet">
      <a href="/dummerspast39" role="link">Binkg</a>
      ${header(grok)}
      <div role="group" aria-label="3 replies, 10 likes">${ACTIONS}</div>
    </article>`;
  const pageUrl = () => "https://x.com/dummerspast39/status/2131212201902178409";

  it("places a clone of the Grok actions button right after it, not in the action bar", () => {
    document.body.innerHTML = focal();
    const onAsk = vi.fn();
    expect(decorateTweets(document, { label: "理解", onAsk, pageUrl })).toBe(1);
    const native = document.querySelector('[aria-label="Grok actions"]');
    const ours = document.querySelector("[data-xreader-button]");
    const cell = ours.parentElement;
    expect(native.parentElement.nextElementSibling).toBe(cell);
    expect(cell.hasAttribute("data-xreader-cell")).toBe(true);
    expect(cell.className).toBe(native.parentElement.className);
    expect(cell.nextElementSibling.querySelector('[data-testid="caret"]')).not.toBeNull();
    expect(ours.className).toBe(native.className);
    expect(ours.firstElementChild.getAttribute("style")).toBe("color: rgb(231, 233, 234);");
    expect(ours.querySelector(".css-hover")).not.toBeNull();
    expect(ours.getAttribute("aria-label")).toBe("理解（注疏）");
    expect(ours.querySelector("svg").getAttribute("viewBox")).toBe("0 0 24 24");
    expect(ours.querySelectorAll("svg path")).toHaveLength(7);
    expect(native.querySelector("svg path").getAttribute("d")).toBe(GROK_PATH);
    expect(document.querySelector('[role="group"] [data-xreader-button]')).toBeNull();
    ours.click();
    expect(onAsk).toHaveBeenCalledWith("https://x.com/dummerspast39/status/2131212201902178409", null);
    expect(decorateTweets(document, { label: "理解", onAsk, pageUrl })).toBe(0);
  });

  it("recognizes the Grok actions button by its logo in any ui language", () => {
    document.body.innerHTML = focal(legacyGrok("Grok 操作"));
    expect(findLegacyGrokButton(document.querySelector("article"))).toBe(document.querySelector('[aria-label="Grok 操作"]'));
  });

  it("never mistakes its own clone for the native Grok button", () => {
    document.body.innerHTML = focal();
    decorateTweets(document, { label: "理解", onAsk: () => {}, pageUrl });
    document.querySelector('[aria-label="Grok actions"]').parentElement.remove();
    expect(findLegacyGrokButton(document.querySelector("article"))).toBeNull();
  });

  it("ignores a Grok actions button inside a quoted post", () => {
    document.body.innerHTML = focal(`<div role="link">${legacyGrok()}</div>`);
    expect(findLegacyGrokButton(document.querySelector("article"))).toBeNull();
    decorateTweets(document, { label: "理解", onAsk: () => {}, pageUrl });
    expect(document.querySelector("[data-xreader-button]").closest('[role="group"]')).not.toBeNull();
  });
});

describe("immunity to stale stylesheets", () => {
  it("does not use the old xreader-ask class that earlier versions styled with a border", () => {
    document.body.innerHTML = `<article>${GROK_HEADER}<div role="group" aria-label="1 reply"><a href="/a/status/1/analytics">v</a></div></article>`;
    decorateTweets(document, { label: "理解", onAsk: () => {} });
    expect(document.querySelector(".xreader-ask")).toBeNull();
    expect(document.querySelector("[data-xreader-button]")).not.toBeNull();
  });
});

describe("findAvatar", () => {
  const AV = "https://pbs.twimg.com/profile_images/2102056822043824128/v2BPOSWh_normal.jpg";
  it("matches the author's avatar by alt, ignoring quoted posts", () => {
    document.body.innerHTML = `<article>
      <a href="/gm365"><img alt="@gm365" src="${AV}"></a>
      <div role="link"><img alt="@other" src="https://pbs.twimg.com/profile_images/9/o_normal.jpg"></div>
    </article>`;
    expect(findAvatar(document.querySelector("article"), "https://x.com/gm365/status/1")).toBe(AV);
    expect(findAvatar(document.querySelector("article"), "https://x.com/GM365/status/1")).toBe(AV);
  });
  it("uses a lone avatar, and gives up when ambiguous", () => {
    document.body.innerHTML = `<article><img alt="" src="${AV}"></article>`;
    expect(findAvatar(document.querySelector("article"), "https://x.com/a/status/1")).toBe(AV);
    document.body.innerHTML = `<article><img alt="" src="${AV}"><img alt="" src="${AV}"></article>`;
    expect(findAvatar(document.querySelector("article"), "https://x.com/a/status/1")).toBeNull();
    expect(findAvatar(document.querySelector("article"), "nope")).toBeNull();
  });
  it("hands the avatar to onAsk", () => {
    document.body.innerHTML = `<article><img alt="@gm365" src="${AV}"><div role="group" aria-label="1 reply">${ACTIONS}<a href="/gm365/status/5/analytics">v</a></div></article>`;
    const onAsk = vi.fn();
    decorateTweets(document, { label: "理解", onAsk });
    document.querySelector("[data-xreader-button]").click();
    expect(onAsk).toHaveBeenCalledWith("https://x.com/gm365/status/5", AV);
  });
});
