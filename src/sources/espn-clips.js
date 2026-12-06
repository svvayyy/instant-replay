// ESPN's public clips feed. Unlike YouTube titles, each ESPN game clip names the exact
// ESPN play id it shows, so these need no guessing.
//
// The feed is global (all sports, newest 100 clips, filters are ignored), so it has to
// be polled while games are on. Game clips expire about 48 hours after posting; we keep
// the expiry and stop returning them after it. We only ever link to the espn.com page,
// never to the raw video files that are also in the response.

const FEED = 'https://now.core.api.espn.com/v1/video/clips?limit=100';

function isoOrNull(s) {
  const d = s ? new Date(s) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
}

function isNfl(v) {
  return (v.categories || []).some((c) => c.type === 'league' && (c.leagueId === 28 || c.description === 'NFL'));
}

export function parseEspnClips(data) {
  return (data?.videos || [])
    .filter((v) => v && /^\d+$/.test(String(v.id)) && isNfl(v) && /^https:\/\/www\.espn\.com\/video\/clip[/?]/.test(v.links?.web?.href || ''))
    .map((v) => ({
      id: `espn:${v.id}`,
      source: 'espn',
      videoId: String(v.id),
      channelId: null,
      channel: 'ESPN',
      title: v.headline || v.title || '',
      description: (v.description || '').slice(0, 600),
      url: v.links.web.href,
      embedUrl: null, // espn.com clip pages are links, not embeds
      thumbnail: /^https:\/\//.test(v.thumbnail || '') ? v.thumbnail : null,
      publishedAt: isoOrNull(v.originalPublishDate),
      expiresAt: isoOrNull(v.timeRestrictions?.expirationDate),
      gameId: v.gameId != null ? String(v.gameId) : null,
      playIds: (v.plays || []).map((p) => String(p.id)).filter(Boolean),
      views: null,
    }));
}

export async function fetchEspnClips(http) {
  return parseEspnClips(await http.json(FEED, { ttlMs: 90_000 }));
}
