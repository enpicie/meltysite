/**
 * The invite code in a Discord invite link, in either form the config uses:
 * `https://discord.gg/<code>` or `https://discordapp.com/invite/<code>` (and
 * `discord.com/invite/<code>`). Null for anything else. Shared by the Discord modal (to find
 * a row's icon) and scripts/discord-icons.ts (to look the servers up).
 */
export function discordInviteCode(url: string): string | null {
  const match = /^https?:\/\/(?:www\.)?(?:discord\.gg\/|discord(?:app)?\.com\/invite\/)([A-Za-z0-9-]+)\/?(?:[?#].*)?$/.exec(url);
  return match ? match[1]! : null;
}
