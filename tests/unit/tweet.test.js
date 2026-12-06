import { describe, expect, it, vi } from "vitest";
import { buildPrompt, canonicalStatusUrl, decorateTweets, findActionBar, findStatusUrl, parseStatusUrl } from "../../src/lib/tweet.js";

const tweetHtml = (user, id, extra = "") => `
  <article data-testid="tweet">
    <a href="/${user}"><span>${user}</span></a>
    <a href="/${user}/status/${id}"><time datetime="2026-12-06">1h</time></a>
    ${extra}
    <div role="group"><button>reply</button></div>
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
    const buttons = document.querySelectorAll(".xreader-ask");
    expect(buttons).toHaveLength(2);
    expect(buttons[0].textContent).toBe("理解");
    buttons[1].click();
    expect(onAsk).toHaveBeenCalledWith("https://x.com/bob/status/222");
  });

  it("skips articles without an action bar", () => {
    document.body.innerHTML = '<article data-testid="tweet"><a href="/a/status/1"><time></time></a></article>';
    expect(decorateTweets(document, { label: "x", onAsk: () => {} })).toBe(0);
    expect(document.querySelector("article").dataset.xreader).toBeUndefined();
  });

  it("reads the url at click time so recycled articles stay correct", () => {
    document.body.innerHTML = tweetHtml("alice", "111");
    const onAsk = vi.fn();
    decorateTweets(document, { label: "理解", onAsk });
    document.querySelector("article a[href*=status]").setAttribute("href", "/carol/status/333");
    document.querySelector(".xreader-ask").click();
    expect(onAsk).toHaveBeenCalledWith("https://x.com/carol/status/333");
  });
});

const redesigned = ({ user, id, analytics = true, quote = "", slider = false }) => `
  <article tabindex="0">
    <a href="/${user}"><span>${user}</span></a>
    <div lang="zh">post text</div>
    ${quote}
    ${slider ? '<div role="group" aria-label="Seek slider"><div role="slider"></div></div>' : ""}
    <div role="group" aria-label="19 replies, 13 reposts, 244 likes, 213 bookmarks, 46708 views">
      <button data-testid="reply">19</button>
      ${analytics ? `<a href="/${user}/status/${id}/analytics">46K</a>` : ""}
    </div>
  </article>`;

describe("redesigned x.com markup", () => {
  it("finds the status from the action bar analytics link and skips the seek slider", () => {
    document.body.innerHTML = redesigned({ user: "gm365", id: "777", slider: true });
    const onAsk = vi.fn();
    expect(decorateTweets(document, { label: "理解", onAsk })).toBe(1);
    const button = document.querySelector(".xreader-ask");
    expect(button.parentElement.getAttribute("aria-label")).toMatch(/replies/);
    button.click();
    expect(onAsk).toHaveBeenCalledWith("https://x.com/gm365/status/777");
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
    document.querySelector(".xreader-ask").click();
    expect(onAsk).toHaveBeenCalledWith("https://x.com/gm365/status/2129354313881489510");
  });

  it("skips posts without any resolvable status and nested articles", () => {
    document.body.innerHTML = redesigned({ user: "a", id: "1" }).replace(
      "</article>",
      '<article><div role="group" aria-label="1 reply"><a href="/b/status/2">x</a></div></article></article>',
    );
    const onAsk = vi.fn();
    expect(decorateTweets(document, { label: "理解", onAsk })).toBe(1);
    expect(document.querySelectorAll(".xreader-ask")).toHaveLength(1);
    document.querySelector(".xreader-ask").click();
    expect(onAsk).toHaveBeenCalledWith("https://x.com/a/status/1");
    document.body.innerHTML = redesigned({ user: "a", id: "1", analytics: false });
    expect(decorateTweets(document, { label: "理解", onAsk: () => {} })).toBe(0);
  });

  it("finds the action bar by label in chinese ui", () => {
    document.body.innerHTML = '<article><div role="group" aria-label="3 回复、5 喜欢"><a href="/z/status/5/analytics">v</a></div><div role="group" aria-label="other"></div></article>';
    expect(findActionBar(document.querySelector("article")).getAttribute("aria-label")).toBe("3 回复、5 喜欢");
  });
});
