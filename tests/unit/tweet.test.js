import { describe, expect, it, vi } from "vitest";
import { buildPrompt, canonicalStatusUrl, decorateTweets, findStatusUrl, parseStatusUrl } from "../../src/lib/tweet.js";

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
  it("returns null without a timestamp link", () => {
    document.body.innerHTML = '<article data-testid="tweet"><a href="/a/status/1">x</a></article>';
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
