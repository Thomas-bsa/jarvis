import assert from "node:assert/strict";
import { test } from "node:test";
import { MODELS, PART, partsOf } from "@/core/models";
import { Hold, Shown, Steady, THINGS, type Hand, type Thing } from "@/core/signs";

const hand = (name: string, score = 0.9, tall = 0.5): Hand => ({ name, score, points: [{ x: 0.5, y: 0.2 }, { x: 0.5, y: 0.2 + tall }] });

test("a sign counts once it is steady, near and sure", () => {
  const s = new Steady();
  for (let i = 0; i < 3; i++) assert.equal(s.push([hand("Open_Palm")]), null);
  assert.equal(s.push([hand("Open_Palm")]), "paume");
  // One blurred picture changes nothing.
  assert.equal(s.push([hand("None")]), "paume");
  const far = new Steady();
  for (let i = 0; i < 6; i++) assert.equal(far.push([hand("Open_Palm", 0.9, 0.1)]), null);
  const unsure = new Steady();
  for (let i = 0; i < 6; i++) assert.equal(unsure.push([hand("Pointing_Up", 0.4)]), null);
  const unknown = new Steady();
  for (let i = 0; i < 6; i++) assert.equal(unknown.push([hand("ILoveYou")]), null);
});

test("a sign must be held, gives one order, then the hand rests", () => {
  const h = new Hold();
  assert.deepEqual(h.update("index", 1000, false), { sign: "index", share: 0, done: false });
  assert.equal(h.update("index", 1450, false)?.share, 0.5);
  assert.deepEqual(h.update("index", 1900, false), { sign: "index", share: 1, done: true });
  assert.equal(h.update("index", 2000, false), null);
  assert.equal(h.update("index", 3800, false)?.share, 0);
});

test("the open palm only stops, the others only ask", () => {
  const h = new Hold();
  assert.equal(h.update("paume", 0, false), null);
  assert.equal(h.update("index", 0, true), null);
  assert.equal(h.update("paume", 0, true)?.sign, "paume");
  assert.equal(h.update("paume", 600, true)?.done, true);
  // Letting go halfway starts over.
  const again = new Hold();
  again.update("index", 0, false);
  again.update(null, 500, false);
  assert.equal(again.update("index", 900, false)?.share, 0);
});

test("the thing in front is big and seen twice; the whole room is not a thing", () => {
  const cup: Thing = { label: "cup", x: 0.3, y: 0.3, w: 0.3, h: 0.3, score: 0.8 };
  const s = new Shown();
  assert.equal(s.push([cup]), null);
  assert.equal(s.push([cup])?.label, "cup");
  assert.equal(s.push([])?.label, undefined);
  const table = new Shown();
  for (let i = 0; i < 3; i++) assert.equal(table.push([{ ...cup, label: "dining table", w: 1, h: 0.9 }]), null);
  const people = new Shown();
  for (let i = 0; i < 3; i++) assert.equal(people.push([{ ...cup, label: "person" }]), null);
  assert.equal(THINGS.cup, "tasse");
});

test("models travel in parts the server may send", () => {
  for (const m of Object.values(MODELS)) {
    assert.ok(PART < 4_500_000);
    assert.equal(partsOf(m), Math.ceil(m.bytes / PART));
    assert.match(m.sha256, /^[0-9a-f]{64}$/);
  }
});
