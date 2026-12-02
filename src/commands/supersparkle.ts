import { fmt, trusted, type SafeText } from '../framework/safe.js';
import { normalizeReason, reasonPart } from './sparkle.js';
import { AccessLevel, type Command, type Context } from '../framework/types.js';

/** Sparkles one super sparkle awards. */
export const SUPER_COUNT = 3;
/** Each giver gets one super sparkle per this many days. Kept in SQLite, so a restart doesn't reset it. */
export const SUPER_COOLDOWN_DAYS = 7;

export interface SuperSparkleDeps {
  currencyPlural: string;
  /** Validated https address from config (SPARKLE_SUPER_GIF_URL). */
  gifUrl: string;
  /** Posted instead of the GIF when Slack can't load it. */
  megaBurst: SafeText;
}

export function createSuperSparkleCommand(deps: SuperSparkleDeps): Command {
  return {
    name: () => 'supersparkle',
    aliases: () => [],
    help: () => `\`.supersparkle @user [reason]\` — ${SUPER_COUNT} sparkles and a sparkle explosion, once every ${SUPER_COOLDOWN_DAYS} days`,
    access: () => AccessLevel.Everyone,
    takesTargets: () => true,
    subcommands: () => [],

    async run(ctx: Context): Promise<void> {
      const target = ctx.mentions[0];
      if (!target || ctx.mentions.length > 1) {
        await ctx.replyEphemeral(trusted('Usage: `.supersparkle @user [reason]`, one person at a time (pick them from autocomplete).'));
        return;
      }
      if (target.id === ctx.botUserId) {
        await ctx.replyEphemeral(trusted('Sparklebot is touched, but super sparkles are for humans.'));
        return;
      }
      if (target.id === ctx.giver.id) {
        await ctx.replyEphemeral(trusted('Nice try. Super sparkles are for teammates.'));
        return;
      }
      // The dispatcher charged 1 for the target; a super sparkle awards SUPER_COUNT.
      if (!ctx.rate.tryConsume(SUPER_COUNT - 1)) {
        await ctx.replyEphemeral(trusted('Rate limit hit — slow down and spread the sparkle later.'));
        return;
      }

      const claimed = ctx.store.claimSuperSparkle(
        {
          giverId: ctx.giver.id, giverName: ctx.giver.name,
          receiverId: target.id, receiverName: target.name,
          reason: normalizeReason(ctx.args) || null,
          channelId: ctx.channel.id, channelName: ctx.channel.name,
        },
        SUPER_COUNT,
        SUPER_COOLDOWN_DAYS,
      );
      if (!claimed) {
        await ctx.replyEphemeral(
          trusted(`You get one super sparkle every ${SUPER_COOLDOWN_DAYS} days, and you've used it. It comes back ${SUPER_COOLDOWN_DAYS} days after your last one.`),
        );
        return;
      }

      const total = ctx.store.getTotalReceived(target.id);
      await ctx.reply(
        fmt`🌟 *${ctx.giver.name}* gave a *SUPER* sparkle to *${target.name}*${reasonPart(ctx.args)}! That's *${SUPER_COUNT}* ${deps.currencyPlural} at once. *${target.name}* now has *${total}* ${deps.currencyPlural}. 🌟`,
      );
      if (!(await ctx.replyImage(deps.gifUrl, trusted('Sparkle explosion')))) await ctx.reply(deps.megaBurst);
    },
  };
}
