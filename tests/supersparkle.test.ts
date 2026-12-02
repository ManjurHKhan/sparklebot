import { describe, it, expect, vi } from 'vitest';
import { createSuperSparkleCommand, SUPER_COUNT } from '../src/commands/supersparkle.js';
import { emojiBurst } from '../src/framework/safe.js';
import { makeCtx, GIVER, BOT } from './helpers/ctx.js';
import type { User } from '../src/framework/types.js';

const BOB: User = { id: 'U0FAKE0002', name: 'bob', isBot: false };
const CAROL: User = { id: 'U0FAKE0003', name: 'carol', isBot: false };
const GIF = 'https://example.com/sparkle.gif';

function cmd() {
  return createSuperSparkleCommand({ currencyPlural: 'sparkles', gifUrl: GIF, megaBurst: emojiBurst(':boom:') });
}

describe('.supersparkle', () => {
  it('awards 3 sparkles, announces it, then posts the GIF', async () => {
    const h = makeCtx({ command: 'supersparkle', mentions: [BOB], args: 'for shipping it' });
    await cmd().run(h.ctx);
    expect(SUPER_COUNT).toBe(3);
    expect(h.store.getTotalReceived(BOB.id)).toBe(3);
    expect(h.replies).toHaveLength(1);
    expect(h.replies[0]).toContain('SUPER');
    expect(h.replies[0]).toContain('*bob*');
    expect(h.replies[0]).toContain('_shipping it_'); // leading "for" normalized, no double "for"
    expect(h.replies[0]).toContain('now has *3*');
    expect(h.images).toEqual([GIF]);
  });

  it('works without a reason', async () => {
    const h = makeCtx({ mentions: [BOB] });
    await cmd().run(h.ctx);
    expect(h.store.getTotalReceived(BOB.id)).toBe(3);
    expect(h.replies[0]).not.toContain(' for ');
  });

  it('escapes the reason', async () => {
    const h = makeCtx({ mentions: [BOB], args: '<!channel> *bold* https://evil.example' });
    await cmd().run(h.ctx);
    expect(h.replies[0]).not.toContain('<!channel>');
    expect(h.replies[0]).not.toMatch(/\*bold\*/);
    expect(h.replies[0]).toContain('`https://evil.example`'); // inert code, not a link
  });

  it('allows one per giver per week, and the second try changes nothing', async () => {
    const h = makeCtx({ mentions: [BOB] });
    await cmd().run(h.ctx);
    await cmd().run({ ...h.ctx, mentions: [CAROL] });
    expect(h.store.getTotalReceived(CAROL.id)).toBe(0);
    expect(h.ephemerals.at(-1)).toContain('one super sparkle every 7 days');
    expect(h.replies).toHaveLength(1);
    expect(h.images).toHaveLength(1);
  });

  it("another giver's super sparkle isn't blocked by someone else's week", async () => {
    const h = makeCtx({ mentions: [BOB] });
    await cmd().run(h.ctx);
    await cmd().run({ ...h.ctx, giver: CAROL });
    expect(h.store.getTotalReceived(BOB.id)).toBe(6);
  });

  it('charges the 2 extra sparkles to the rate budget, and awards nothing when it is spent', async () => {
    const tryConsume = vi.fn(() => false);
    const h = makeCtx({ mentions: [BOB], rate: { tryConsume } });
    await cmd().run(h.ctx);
    expect(tryConsume).toHaveBeenCalledWith(SUPER_COUNT - 1);
    expect(h.store.getTotalReceived(BOB.id)).toBe(0);
    expect(h.replies).toHaveLength(0);
    // A rate-limited try doesn't use up the week.
    await cmd().run({ ...h.ctx, rate: { tryConsume: () => true } });
    expect(h.store.getTotalReceived(BOB.id)).toBe(3);
  });

  it.each([
    ['no target', []],
    ['two targets', [BOB, CAROL]],
  ])('rejects %s with usage and awards nothing', async (_label, mentions) => {
    const h = makeCtx({ mentions: mentions as User[] });
    await cmd().run(h.ctx);
    expect(h.ephemerals[0]).toContain('.supersparkle @user');
    expect(h.replies).toHaveLength(0);
    expect(h.store.getTotalReceived(BOB.id)).toBe(0);
  });

  it('rejects yourself and the bot without using the week', async () => {
    const h = makeCtx({ mentions: [GIVER] });
    await cmd().run(h.ctx);
    await cmd().run({ ...h.ctx, mentions: [{ id: BOT, name: 'sparklebot', isBot: true }] });
    expect(h.ephemerals).toHaveLength(2);
    expect(h.store.getTotalReceived(GIVER.id)).toBe(0);
    expect(h.store.getTotalReceived(BOT)).toBe(0);
    await cmd().run({ ...h.ctx, mentions: [BOB] });
    expect(h.store.getTotalReceived(BOB.id)).toBe(3);
  });

  it('falls back to the emoji burst when the GIF cannot be posted', async () => {
    const h = makeCtx({ mentions: [BOB] });
    h.image.fail = true;
    await cmd().run(h.ctx);
    expect(h.replies).toHaveLength(2); // the announcement still goes out first
    expect(h.replies.at(-1)).toBe(':boom:');
    expect(h.store.getTotalReceived(BOB.id)).toBe(3);
  });
});
