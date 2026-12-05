import { expect, test } from "bun:test";
import { namesOf } from "./names";

const one = (server_id: string, name: string | null, hidden = false) => ({ server_id, player_detail: { name, is_anonymous: false, hidden_from_others: hidden } });

test("the names are the busiest server's first, without anyone anonymous or hidden, each once", () => {
  const playing = [one("a", "x"), one("b", "y"), one("b", "z"), one("b", "Anonymous"), one("b", "h", true), one("a", "y"), one("b", null), one("b", " \u0007w ")];
  expect(namesOf(playing)).toEqual(["y", "z", "w", "x"]);
});

test("a name loses the stand-in for a letter cut in half, and its runs of spaces", () => {
  expect(namesOf([one("a", "|G★dfa    ▬ er�")])).toEqual(["|G★dfa ▬ er"]);
});
