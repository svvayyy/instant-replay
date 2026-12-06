// YouTube clip sources.
//
// 1. RSS feeds (no key): https://www.youtube.com/feeds/videos.xml?channel_id=...
//    Only the 15 newest uploads per channel, so a running server polls them and
//    keeps what it saw in the clip store.
// 2. YouTube Data API (optional, free key): the channel's uploads playlist, 50 per
//    page at 1 quota unit per page. This is what fills in older games.
//
// We only link to and embed official uploads. Nothing is downloaded or rehosted.

import { decodeEntities } from '../text.js';

const RSS = 'https://www.youtube.com/feeds/videos.xml?channel_id=';
const API = 'https://www.googleapis.com/youtube/v3/playlistItems';

function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? decodeEntities(m[1].trim()) : null;
}

function attr(xml, name, attribute) {
  const m = xml.match(new RegExp(`<${name}\\s[^>]*${attribute}="([^"]*)"`));
  return m ? decodeEntities(m[1]) : null;
}

export function makeClip({ videoId, channelId, channelName, title, description, publishedAt, url, thumbnail, views }) {
  return {
    id: `youtube:${videoId}`,
    source: 'youtube',
    videoId,
    channelId,
    channel: channelName ?? null,
    title: title ?? '',
    description: (description ?? '').slice(0, 600),
    url: url || `https://www.youtube.com/watch?v=${videoId}`,
    embedUrl: `https://www.youtube.com/embed/${videoId}`,
    thumbnail: thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    publishedAt: publishedAt ? new Date(publishedAt).toISOString() : null,
    views: Number.isFinite(views) ? views : null,
  };
}

export function parseRss(xml) {
  const feedChannel = tag(xml.split('<entry>')[0], 'title');
  const entries = xml.split('<entry>').slice(1).map((chunk) => chunk.split('</entry>')[0]);
  return entries
    .map((e) => {
      const views = attr(e, 'media:statistics', 'views');
      return makeClip({
        videoId: tag(e, 'yt:videoId'),
        channelId: tag(e, 'yt:channelId'),
        channelName: tag(e, 'name') ?? feedChannel,
        title: tag(e, 'title'),
        description: tag(e, 'media:description'),
        publishedAt: tag(e, 'published'),
        url: attr(e, 'link', 'href'),
        thumbnail: attr(e, 'media:thumbnail', 'url'),
        views: views != null ? Number(views) : undefined,
      });
    })
    .filter((c) => c.videoId);
}

export async function fetchChannelRss(http, channelId) {
  const xml = await http.text(`${RSS}${encodeURIComponent(channelId)}`, { ttlMs: 90_000 });
  return parseRss(xml);
}

/**
 * Uploads from the YouTube Data API, newest first, stopping once uploads are older
 * than `since` (or after `maxPages` pages of 50).
 */
export async function fetchChannelUploadsApi(http, channelId, apiKey, { since, maxPages = 4 } = {}) {
  const playlistId = `UU${channelId.slice(2)}`;
  const sinceMs = since ? new Date(since).getTime() : 0;
  const clips = [];
  let pageToken = '';
  for (let page = 0; page < maxPages; page++) {
    const url = `${API}?part=snippet,contentDetails&maxResults=50&playlistId=${playlistId}${pageToken ? `&pageToken=${pageToken}` : ''}&key=${encodeURIComponent(apiKey)}`;
    const data = await http.json(url, { ttlMs: 300_000 });
    let reachedOld = false;
    for (const item of data.items || []) {
      const sn = item.snippet || {};
      const published = item.contentDetails?.videoPublishedAt || sn.publishedAt;
      if (sinceMs && published && new Date(published).getTime() < sinceMs) reachedOld = true;
      if (sn.title === 'Private video' || sn.title === 'Deleted video') continue;
      clips.push(
        makeClip({
          videoId: item.contentDetails?.videoId || sn.resourceId?.videoId,
          channelId,
          channelName: sn.channelTitle,
          title: sn.title,
          description: sn.description,
          publishedAt: published,
          thumbnail: sn.thumbnails?.high?.url,
        }),
      );
    }
    pageToken = data.nextPageToken;
    if (reachedOld || !pageToken) break;
  }
  return clips.filter((c) => c.videoId);
}
