import { describe, expect, it } from "vitest";
import { LINKS_MAX, addLink, linkInitial, normalizeLinks, parseLinkUrl, removeLink } from "../../src/lib/links.js";

describe("parseLinkUrl", () => {
  it("accepts https urls and adds https to bare hosts", () => {
    expect(parseLinkUrl(" https://x-downloader.com/ ")).toBe("https://x-downloader.com/");
    expect(parseLinkUrl("x-downloader.com/en")).toBe("https://x-downloader.com/en");
  });
  it("rejects anything that is not a plain https web address", () => {
    for (const bad of [
      "http://x-downloader.com",
      "javascript:alert(1)",
      "data:text/html,hi",
      "chrome://settings",
      "file:///etc/passwd",
      "https://user:pass@example.com",
      "localhost",
      "",
      "   ",
      null,
      42,
      `https://example.com/${"a".repeat(2000)}`,
    ]) {
      expect(parseLinkUrl(bad)).toBeNull();
    }
  });
});

describe("addLink / removeLink", () => {
  it("adds a link, defaulting the title to the host", () => {
    const { links, error } = addLink([], { title: "  ", url: "https://www.x-downloader.com/" });
    expect(error).toBeNull();
    expect(links).toEqual([{ title: "x-downloader.com", url: "https://www.x-downloader.com/" }]);
  });
  it("keeps a given title, trimmed and capped", () => {
    const { links } = addLink([], { title: ` ${"下".repeat(60)} `, url: "https://a.com" });
    expect(links[0].title).toBe("下".repeat(40));
  });
  it("refuses unsafe, duplicate and overflowing links without changing the list", () => {
    const start = addLink([], { title: "A", url: "https://a.com" }).links;
    expect(addLink(start, { url: "javascript:alert(1)" })).toEqual({ links: start, error: "请输入 https 开头的网址" });
    expect(addLink(start, { url: "a.com" }).error).toBe("这个链接已经在列表里了");
    const full = Array.from({ length: LINKS_MAX }, (_, i) => ({ title: `t${i}`, url: `https://s${i}.com/` }));
    expect(addLink(full, { url: "https://more.com" }).error).toBe(`最多保存 ${LINKS_MAX} 个链接`);
  });
  it("removes by url", () => {
    const list = [
      { title: "A", url: "https://a.com/" },
      { title: "B", url: "https://b.com/" },
    ];
    expect(removeLink(list, "https://a.com/")).toEqual([{ title: "B", url: "https://b.com/" }]);
  });
});

describe("normalizeLinks", () => {
  it("drops tampered storage entries and duplicates", () => {
    expect(
      normalizeLinks([
        { title: "ok", url: "https://ok.com/" },
        { title: "evil", url: "javascript:alert(1)" },
        { title: "dup", url: "https://ok.com/" },
        null,
        "https://str.com",
        { title: 5, url: "https://five.com/" },
      ]),
    ).toEqual([
      { title: "ok", url: "https://ok.com/" },
      { title: "five.com", url: "https://five.com/" },
    ]);
    expect(normalizeLinks({ url: "https://a.com" })).toEqual([]);
  });
  it("caps the list", () => {
    const many = Array.from({ length: LINKS_MAX + 5 }, (_, i) => ({ title: `t${i}`, url: `https://s${i}.com/` }));
    expect(normalizeLinks(many)).toHaveLength(LINKS_MAX);
  });
});

describe("linkInitial", () => {
  it("uses the first character of the title", () => {
    expect(linkInitial({ title: "x-downloader.com" })).toBe("X");
    expect(linkInitial({ title: "下载" })).toBe("下");
  });
});
