import { describe, expect, it } from "vitest";
import {
  GROK_HOME,
  conversationIdFrom,
  conversationIdFromRequest,
  conversationUrlFor,
  emptySession,
  isActive,
  isGrokHome,
  planNavigation,
  recordConversation,
  sameDestination,
} from "../../src/lib/session.js";

const HOUR = 3600 * 1000;
const conv = "https://x.com/i/grok/c/28d53384-8ce2-47e7-ae78-0d61030a171a";

describe("conversationIdFrom", () => {
  it("reads path and query forms", () => {
    expect(conversationIdFrom(conv)).toBe("28d53384-8ce2-47e7-ae78-0d61030a171a");
    expect(conversationIdFrom("https://x.com/i/grok?conversation=123")).toBe("123");
  });
  it("ignores other urls", () => {
    expect(conversationIdFrom(GROK_HOME)).toBeNull();
    expect(conversationIdFrom("https://x.com/home?conversation=1")).toBeNull();
    expect(conversationIdFrom("https://grok.com/c/abc")).toBeNull();
    expect(conversationIdFrom("not a url")).toBeNull();
  });
  it("requires https so a downgraded url is never stored or navigated to", () => {
    expect(conversationIdFrom("http://x.com/i/grok/c/abc")).toBeNull();
    expect(conversationIdFrom("http://x.com/i/grok?conversation=1")).toBeNull();
    expect(isGrokHome("http://x.com/i/grok")).toBe(false);
  });
});

describe("conversationIdFromRequest", () => {
  const id = "5935fc4e-b5d9-4379-aacc-e88d9d226541";
  it("reads the conversation id from Grok API requests, since x.com keeps /i/grok in the address bar", () => {
    expect(conversationIdFromRequest(`https://grok.com/rest/app-chat/share_links?conversationId=${id}&pageSize=100`)).toBe(id);
    expect(conversationIdFromRequest(`https://grok.com/rest/app-chat/conversations/${id}/responses`)).toBe(id);
    expect(conversationIdFromRequest(`https://x.com/i/api/grok/conversations/${id.toUpperCase()}`)).toBe(id);
  });
  it("ignores other hosts, non-uuid ids and unrelated requests", () => {
    expect(conversationIdFromRequest(`https://evil.com/rest/app-chat/share_links?conversationId=${id}`)).toBeNull();
    expect(conversationIdFromRequest(`http://grok.com/rest/app-chat/share_links?conversationId=${id}`)).toBeNull();
    expect(conversationIdFromRequest("https://grok.com/rest/app-chat/share_links?conversationId=../../home")).toBeNull();
    expect(conversationIdFromRequest("https://grok.com/rest/app-chat/conversations/new")).toBeNull();
    expect(conversationIdFromRequest("https://grok.com/rest/modes")).toBeNull();
    expect(conversationIdFromRequest("nope")).toBeNull();
  });
  it("builds a canonical conversation url", () => {
    expect(conversationUrlFor(id)).toBe(`https://x.com/i/grok/c/${id}`);
    expect(conversationIdFrom(conversationUrlFor(id))).toBe(id);
  });
});

describe("isGrokHome", () => {
  it("matches only the empty grok page", () => {
    expect(isGrokHome(GROK_HOME)).toBe(true);
    expect(isGrokHome(`${GROK_HOME}/`)).toBe(true);
    expect(isGrokHome(conv)).toBe(false);
    expect(isGrokHome("https://x.com/home")).toBe(false);
    expect(isGrokHome("::")).toBe(false);
  });
});

describe("planNavigation", () => {
  const session = { conversationUrl: conv, startedAt: 0 };
  it("reuses an active session", () => {
    expect(isActive(session, 11 * HOUR, 12)).toBe(true);
    expect(planNavigation(session, 11 * HOUR, 12)).toEqual({ targetUrl: conv, fresh: false, session });
  });
  it("rotates an expired session", () => {
    expect(planNavigation(session, 12 * HOUR, 12)).toEqual({ targetUrl: GROK_HOME, fresh: true, session: emptySession(12 * HOUR) });
  });
  it("starts fresh without a session and does not flag rotation", () => {
    expect(planNavigation(null, 0, 12)).toEqual({ targetUrl: GROK_HOME, fresh: false, session: emptySession(0) });
    const waiting = { ...emptySession(0), asks: 2 };
    expect(planNavigation(waiting, 1, 12)).toEqual({ targetUrl: GROK_HOME, fresh: false, session: waiting });
  });
});

describe("sameDestination", () => {
  it("compares conversation ids", () => {
    expect(sameDestination(`${conv}?foo=1`, conv)).toBe(true);
    expect(sameDestination("https://x.com/i/grok/c/other", conv)).toBe(false);
  });
  it("treats grok home as matching only the empty page", () => {
    expect(sameDestination(GROK_HOME, GROK_HOME)).toBe(true);
    expect(sameDestination(conv, GROK_HOME)).toBe(false);
    expect(sameDestination(undefined, GROK_HOME)).toBe(false);
  });
});

describe("recordConversation", () => {
  it("starts the clock when the first conversation appears", () => {
    expect(recordConversation(null, conv, 5)).toEqual({ conversationUrl: conv, startedAt: 5, asks: 0 });
  });
  it("keeps the same session object for the same conversation", () => {
    const session = { conversationUrl: conv, startedAt: 1 };
    expect(recordConversation(session, `${conv}?x=1`, 9)).toBe(session);
  });
  it("fills an intentionally empty session", () => {
    expect(recordConversation(emptySession(1), conv, 7)).toEqual({ conversationUrl: conv, startedAt: 7, asks: 0 });
    expect(recordConversation({ ...emptySession(1), asks: 3 }, conv, 7)).toEqual({ conversationUrl: conv, startedAt: 7, asks: 3 });
  });
  it("adopts a different conversation and ignores non conversation urls", () => {
    const session = { conversationUrl: conv, startedAt: 1 };
    expect(recordConversation(session, "https://x.com/i/grok/c/new", 9)).toEqual({
      conversationUrl: "https://x.com/i/grok/c/new",
      startedAt: 9,
      asks: 0,
    });
    expect(recordConversation(session, GROK_HOME, 9)).toBe(session);
  });
});
