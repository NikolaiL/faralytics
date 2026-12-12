export type Channel = { id: string; imageUrl: string | null };
export type ChannelPosts = { parent_url: string; casts: number | string };

// Only directory matches count. URL parents can also be token or other non-channel contexts.
export function summarizeChannels(rows: ChannelPosts[], directory: ReadonlyMap<string, Channel>) {
  const counts = new Map<string, Channel & { posts: number }>();
  let main = 0,
    unknown = 0,
    posts = 0;
  for (const row of rows) {
    const count = Number(row.casts);
    const channel = directory.get(row.parent_url);
    if (!row.parent_url) main += count;
    else if (!channel) unknown += count;
    else {
      posts += count;
      counts.set(channel.id, { ...channel, posts: count + (counts.get(channel.id)?.posts ?? 0) });
    }
  }
  const top = [...counts.values()].sort((a, b) => b.posts - a.posts || a.id.localeCompare(b.id)).slice(0, 5);
  return { main, unknown, posts, count: counts.size, top, other: posts - top.reduce((sum, row) => sum + row.posts, 0) };
}
