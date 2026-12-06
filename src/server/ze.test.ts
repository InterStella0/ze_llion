import { expect, test } from "bun:test";
import { templatePattern } from "./ze";

test("a template's pattern matches the prompts that fill its blank, with a or an, and nothing else", () => {
  const spawns = templatePattern("Which ZE map spawns a ___?");
  expect(spawns.test("Which ZE map spawns a Negev?")).toBe(true);
  expect(spawns.test("Which ZE map spawns an M249?")).toBe(true);
  expect(spawns.test("Which ZE map spawns a ___?")).toBe(true);
  expect(spawns.test("Which ZE map has a boat?")).toBe(false);
  expect(spawns.test("Which ZE map spawns a Negev")).toBe(false);
  const by = templatePattern("A ZE map by ___?");
  expect(by.test("A ZE map by Moltard?")).toBe(true);
  expect(by.test("A ZE map best played with the AK-47?")).toBe(false);
  expect(templatePattern("A map on ___'s rotation?").test("A map on GFL's rotation?")).toBe(true);
});
