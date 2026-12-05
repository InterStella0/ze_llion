import { expect, test } from "bun:test";
import { CHAT_SECONDS, LEADER_VOTES, SOLO_SPAM, chatter, mapSays, shownChat, someoneSays, tickChat, voteLeader, type Callouts } from "./chat";
import { createCrowd, cull } from "./crowd";
import { en } from "../shared/words/en";

const callouts: Callouts = en.chat;

test("the map speaks at once, as Console; players after one another", () => {
  let chat: ReturnType<typeof shownChat> = [];
  const crowd = createCrowd(["ana", "ben"]);
  mapSays(chat, "door opening");
  someoneSays(chat, crowd, "human", ["hold"], () => 0);
  someoneSays(chat, crowd, "human", ["go"], () => 0);
  expect(shownChat(chat).map((line) => line.name)).toEqual([null]);
  chat = tickChat(chat, 0.7);
  expect(shownChat(chat).map((line) => line.text)).toEqual(["door opening", "hold"]);
  chat = tickChat(chat, 0.7);
  expect(shownChat(chat).map((line) => line.text)).toEqual(["door opening", "hold", "go"]);
  chat = tickChat(chat, CHAT_SECONDS);
  expect(chat).toHaveLength(0);
});

test("a miss calls a fallback, and one turned by it may gloat as a zombie", () => {
  const crowd = createCrowd();
  cull(crowd, 0, false, () => 0.1);
  const chat: ReturnType<typeof shownChat> = [];
  chatter(chat, crowd, callouts, 0, false, () => 0.1);
  expect(callouts.fallback).toContain(chat[0]!.text);
  expect(chat[0]!.side).toBe("human");
  expect(chat[1]!.side).toBe("zombie");
  expect(crowd.doomed).toContain(chat[1]!.name!);
});

test("nobody is left to speak for a side with none in it", () => {
  const chat: ReturnType<typeof shownChat> = [];
  someoneSays(chat, createCrowd(), "zombie", ["ez"]);
  expect(chat).toHaveLength(0);
});

test("a Solo floods the chat: five to ten lines, close together, never twice running from the same human", () => {
  for (const roll of [0, 0.5, 0.99]) {
    const crowd = createCrowd();
    const chat: ReturnType<typeof shownChat> = [];
    let n = 0;
    chatter(chat, crowd, callouts, 100, true, () => (n++ === 0 ? roll : (n * 0.37) % 1));
    const said = chat.filter((line) => line.side === "human");
    expect(said.length).toBeGreaterThanOrEqual(SOLO_SPAM[0]);
    expect(said.length).toBeLessThanOrEqual(SOLO_SPAM[1]);
    for (const line of said) expect(callouts.solo).toContain(line.text);
    for (let i = 1; i < said.length; i++) {
      expect(said[i]!.name).not.toBe(said[i - 1]!.name);
      expect(said[i]!.wait - said[i - 1]!.wait).toBeLessThan(0.5);
    }
  }
});

test("a right answer under a Solo is called out once", () => {
  const chat: ReturnType<typeof shownChat> = [];
  chatter(chat, createCrowd(), callouts, 85, true, () => 0.1);
  expect(chat.filter((line) => line.side === "human")).toHaveLength(1);
});

test("a leader vote is !vl and the name, from different humans, and says when the last vote shows", () => {
  const chat: ReturnType<typeof shownChat> = [];
  const last = voteLeader(chat, createCrowd(), "sarah", () => 0.5);
  expect(chat.length).toBeGreaterThanOrEqual(LEADER_VOTES[0]);
  expect(chat.length).toBeLessThanOrEqual(LEADER_VOTES[1]);
  expect(chat.every((line) => line.text === "!vl sarah" && line.side === "human")).toBe(true);
  expect(new Set(chat.map((line) => line.name)).size).toBe(chat.length);
  expect(last).toBe(Math.max(...chat.map((line) => line.wait)));
  // With nobody left to vote, the vote is over at once.
  const empty = createCrowd();
  empty.alive.length = 0;
  expect(voteLeader([], empty, "sarah")).toBe(0);
});
