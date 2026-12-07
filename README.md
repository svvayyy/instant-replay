# instant-replay 🏈

**A free, open-source API that tells you what just happened in an NFL game and gives you the video of that exact play.**

**Site: [instant-replay.swayyy.dev](https://instant-replay.swayyy.dev)**, with this week's big plays and their clips, refreshed during games.

Ask it for the big plays (touchdowns, long runs and catches, turnovers, whatever you pick) and you get a plain-English description, yards, quarter and clock, the players involved, and links to the official NFL or team clip of that play. It works for apps (HTTP/JSON), for AI agents (built-in [MCP](https://modelcontextprotocol.io) server), and from your terminal.

```
$ npx github:svvayyy/instant-replay --team CLE --types td

CIN @ CLE  7-14  (4:14 - 2nd)
  Q1 13:10  Dylan Sampson 17-yard TD run  [td]
             ▶ https://www.youtube.com/shorts/BvbVK32Etbo  Cleveland Browns · high 0.87  "Sampson takes it to the house! 🏠"
  Q1  9:33  Samaje Perine 4-yard TD run  [td]
             ▶ https://www.youtube.com/watch?v=VxUzLK1oAk0  NFL · high 0.98  "Bengals respond right away! Samaje Perine trudges his way to a TD"
  Q1  7:56  Shedeur Sanders 66-yard TD pass to KC Concepcion  [td]
             ▶ https://www.youtube.com/shorts/PlkVPLhAZvA  NFL · high 1  "SHEDEUR SANDERS TO KC CONCEPCION FOR A 66-YARD TD 😱⌚️"
             ▶ https://www.youtube.com/watch?v=VS3qnKmmhIQ  NFL · high 0.9  "Browns rookie receivers are outrageous! TD by KC Concepcion!!"

3 plays, 3 with clips.
```

(Real output from Week 13 of the 2026 season, mid-game.)

No API keys, no accounts, no dependencies. Node 22+.

## Why

Play-by-play data is easy to get. Video of a specific play isn't: you have to go hunting through a dozen YouTube channels. This does the matching for you, using two kinds of sources:

- **ESPN's clips feed**: these clips name the exact ESPN play they show, so they're attached with no guessing (`"exact": true`). They link to espn.com and expire about 48 hours after they're posted.
- **Official YouTube channels** (the NFL plus all 32 teams): each play's players, yardage, play type, teams and timing are matched against clip titles. Every match comes with a confidence score and the reasons behind it. These clips can be embedded and stay up.

## Quick start

```bash
# one-off, no install
npx github:svvayyy/instant-replay                   # today's big plays
npx github:svvayyy/instant-replay --team KC --types td,turnover
npx github:svvayyy/instant-replay find "Tykee Smith interception"

# or clone it
git clone https://github.com/svvayyy/instant-replay && cd instant-replay
npm start                                            # API + demo page on http://127.0.0.1:8787
```

Open `http://127.0.0.1:8787/` for a demo page with the clips embedded under each play.

## Use it from an AI agent (MCP)

The `mcp` command runs an MCP server over stdio with four tools: `get_highlights`, `find_play`, `list_games`, `get_play`.

**Claude Code**

```bash
claude mcp add instant-replay -- npx -y github:svvayyy/instant-replay mcp
```

**Claude Desktop, Cursor, OpenClaw, or anything with an `mcpServers` config**

```json
{
  "mcpServers": {
    "instant-replay": {
      "command": "npx",
      "args": ["-y", "github:svvayyy/instant-replay", "mcp"]
    }
  }
}
```

Then just ask: *"Did the Browns score yet? Show me the clip."* or *"What were the biggest plays of the 1pm games?"*

For alerts ("text me when my players score"), the agent calls `get_highlights` on a schedule with a cursor; see [Alerts and agents](#alerts-and-agents).

## HTTP API

Run `npm start` (or `npx github:svvayyy/instant-replay serve --port 8787 --host 0.0.0.0`). All endpoints are `GET`, return JSON and send `Access-Control-Allow-Origin: *`.

| Endpoint | What it returns |
| --- | --- |
| `/v1/highlights` | Big plays with matched clips |
| `/v1/search?q=...` | Find one play from a description, e.g. `?q=Concepcion 66 yard touchdown` |
| `/v1/plays/:playId` | One play (any ESPN play id) with every candidate clip |
| `/v1/games` | Games, scores and status for a date or week |
| `/v1/clips` | Every clip that was considered and which play it went to |
| `/v1` | Index of routes and play types |

Parameters for `/v1/highlights`:

| Param | Default | Notes |
| --- | --- | --- |
| `date` | today (US Eastern) | `YYYY-MM-DD`, `today`, `yesterday` |
| `week` | | regular-season week instead of a date (`&season=2026`) |
| `game` | | one ESPN game id |
| `team` | | `CLE`, `KC`, `SF`... (that team's game) |
| `players` | | only plays involving these players, comma-separated: full names (`Saquon Barkley`), ESPN player ids, or a team defense (`MIN D/ST`). See [Players](#players) |
| `cursor` | | `now`, `start` or the `cursor` from the last result: only what changed. See [Alerts and agents](#alerts-and-agents) |
| `types` | `td,long,turnover,return,safety,blocked` | see below, or `all` |
| `minYards` | `20` | what counts as a "long" play |
| `minConfidence` | `0.5` | hide clips below this (0-1) |
| `minImpact` | `0` | minimum win-probability swing (0-1), e.g. `0.1` for game-changing plays |
| `onlyWithClips` | `false` | drop plays that don't have a clip yet |
| `sort` | `time` | `time`, `impact` or `yards` |
| `limit` | `200` | |

Play types: `td` (all touchdowns), `long` (runs/catches of `minYards`+), `turnover`, `int`, `fumble` (lost), `sack`, `fg` (made 50+ yarders), `return` (40+ yard or TD kick/punt returns), `safety`, `blocked`, `fourth_down` (conversions), `all` (every notable play).

Example (trimmed):

```bash
curl 'http://127.0.0.1:8787/v1/highlights?team=CLE&types=td'
```

```json
{
  "date": "20261206",
  "total": 3,
  "withClips": 3,
  "plays": [
    {
      "id": "401873097476",
      "gameId": "401873097",
      "game": "CIN @ CLE",
      "period": 1,
      "clock": "7:56",
      "description": "Shedeur Sanders 66-yard TD pass to KC Concepcion",
      "categories": ["td"],
      "yards": 66,
      "impact": 0.109,
      "players": [
        { "name": "Shedeur Sanders", "short": "S.Sanders", "role": "passer", "id": "4432762", "team": "CLE" },
        { "name": "KC Concepcion", "short": "K.Concepcion", "role": "receiver", "id": "4870653", "team": "CLE" }
      ],
      "clips": [
        {
          "url": "https://www.youtube.com/shorts/PlkVPLhAZvA",
          "embedUrl": "https://www.youtube.com/embed/PlkVPLhAZvA",
          "channel": "NFL",
          "title": "SHEDEUR SANDERS TO KC CONCEPCION FOR A 66-YARD TD 😱⌚️",
          "publishedAt": "2026-12-06T18:29:28.000Z",
          "confidence": 1,
          "label": "high",
          "reasons": ["names KC Concepcion", "66 yards", "TD"]
        }
      ]
    }
  ],
  "games": [{ "id": "401873097", "shortName": "CIN @ CLE", "state": "in", "highlightVideos": [] }],
  "sources": [{ "source": "youtube-rss", "channel": "NFL", "ok": true, "clips": 15, "new": 2 }],
  "notes": []
}
```

`impact` is the play's swing in win probability (from ESPN), so `sort=impact` puts the plays that actually changed the game first. When a full-game highlights video is posted it shows up in `games[].highlightVideos`.

## Alerts and agents

"Tell me when my players score" needs something a plain query can't do: say what's **new**. Every result can hand back a `cursor`. Pass it in next time and you get only what changed since then:

- **new plays** (`change: "new"`), as soon as ESPN logs them, usually within a minute
- **plays whose clip just arrived** (`change: "clip"`), so you can follow up with the video
- **corrections** (`corrections: [...]`), when a play you were told about is overturned on replay, wiped out by a penalty, removed from the play-by-play, or its clip turns out to show a different play

Every changed play and correction has a ready-to-send `alert` message (one line plus a link, no markdown), so an agent or a script can forward it as is.

The play and its clip arrive at different times on purpose. In Week 13 of 2026 the fastest clip went up about 4 minutes after its play; the typical one took 13 minutes (team and NFL YouTube clips) to 19 minutes (ESPN), some took hours, and many plays never get one. So send the play right away and the clip when it comes.

### From an agent (MCP)

Call `get_highlights` with your players and `cursor: "now"`, then keep calling it (every 1-5 minutes during games) with the cursor from the last result:

```json
{ "players": ["Saquon Barkley", "CeeDee Lamb", "MIN D/ST"], "types": ["td"], "cursor": "now" }
```

```
Since 2026-12-08T01:41:10.000Z: 1 new play, 0 clips ready, 0 corrections.
NEW (play 4018731081234) [players: CeeDee Lamb]: 🏈 Dak Prescott 23-yard TD pass to CeeDee Lamb (DAL @ SEA, Q2 5:00). DAL 7, SEA 7
Next cursor (pass it as "cursor" next time): ir1.TY1BDoIwEEWv0swaE4ZCC92Z...
```

`cursor: "start"` also reports what already happened. With a cursor and no `date`, `week` or `gameId`, it follows live games plus anything from the last 30 hours, so a late game that runs past midnight stays covered.

The cursor carries everything that was reported (it's a small compressed string, a few hundred characters for a typical roster), so the server keeps no state and any copy of instant-replay can continue a cursor.

### From the command line: `watch`

`watch` does the whole loop for you: it checks every minute while a game is on (and wakes up for the next kickoff otherwise), prints one line per event, and remembers what it reported in `~/.cache/instant-replay/`, so a restart never repeats an alert.

```bash
npx github:svvayyy/instant-replay watch --players "Saquon Barkley,CeeDee Lamb,MIN D/ST" --types td
```

```
[instant-replay watch] CeeDee Lamb: CeeDee Lamb (DAL WR, id 4241389)
[instant-replay watch] watching Saquon Barkley, CeeDee Lamb, MIN D/ST (games with DAL, MIN, PHI); starting from now
PLAY 🏈 Dak Prescott 23-yard TD pass to CeeDee Lamb (DAL @ SEA, Q2 5:00). DAL 7, SEA 7
CLIP ▶️ Clip: Dak Prescott 23-yard TD pass to CeeDee Lamb (DAL @ SEA, Q2 5:00) https://www.espn.com/video/clip/_/id/51000001/...
```

It looks every player up on the 32 team rosters first (so a typo shows up right away, not as silence) and then only loads the games those teams play in.

| Option | |
| --- | --- |
| `--players` / `--players-file` | who to watch; the file has one per line and is re-read when it changes |
| `--types`, `--min-yards`, `--min-confidence` | same as the API |
| `--format text\|json\|compact` | one line per event: text (above), the full event as JSON, or a small JSON object |
| `--webhook URL` | POST each event there (repeat the flag for more). `--webhook-format discord` or `slack` sends just the message in the shape those webhooks expect; the default sends the whole event plus `text` and `content` |
| `--interval`, `--idle-interval` | seconds between checks during games (60) and otherwise (300) |
| `--backlog` | also report what already happened |
| `--state FILE` | where it remembers what it reported. Failed webhook deliveries are kept there too and retried (every event has a stable `id`, so a receiver can drop repeats) |
| `--once` | check once and exit (for cron) |

Logs go to stderr and events to stdout, so `watch ... | your-script` only sees events.

### Players

- Full names match exactly, ignoring case, accents, punctuation and suffixes: `Kenneth Walker III`, `kenneth walker` and `Ken Walker` all find him, and `A.J. Brown` finds ESPN's `AJ Brown`.
- `Josh Allen (BUF)` pins a player to a team. `watch` does this for you once it has found the player on a roster, so a play where ESPN only gives initials (`J.Allen`) can't be pinned on the wrong Allen.
- ESPN player ids (`4241389`) always work, even before a player has touched the ball.
- `MIN D/ST`, `Vikings D/ST` or `Minnesota defense` match that team's takeaways, safeties, blocked kicks and big returns (and return or defensive TDs), whatever `types` says.
- A last name alone (`Allen`) matches every player with that last name, and the result says so: `"Allen" matched more than one player (Keenan Allen, Josh Allen). Use full names to pick one.`
- The older single `player` filter (`?player=Saquon`) still matches any part of a name.
- A play counts for a player in any role: Josh Allen's TD passes count for Josh Allen.

## How the matching works

0. **ESPN clips with a play id go straight to that play** (confidence 1, `exact: true`). Everything below is for YouTube clips, whose titles have no ids.
1. **Plays** come from ESPN's play-by-play. Each one is parsed into who did what ("S.Sanders pass short middle to K.Concepcion for 66 yards, TOUCHDOWN" → passer, receiver, 66 yards, TD), with names expanded from the box score and the time the play happened.
2. **Clips** come from the official NFL channel and the official channels of the teams playing (32 verified channel IDs in [`src/teams.js`](src/teams.js)).
3. **Every clip is scored against every big play** using:
   - player last names (the receiver/runner/defender counts more than the QB, who's in every pass play), full names and hashtags like `#camhart`
   - yardage in the title (`66-YARD TD`) vs. the play's yards
   - play-type words (TD, pick, strip sack, field goal, return, safety...)
   - team names, the channel's own team and matchup tags like `#CINatCLE`
   - publish time: clips go up minutes after a play, so a clip posted before a play can't show it
   - how far the play went in words: "squeezes in" or "punches it in" is a short play, "breaks free" or "cannot be caught" a long one

   Titles that name a team from another game, look like compilations, or only mention a word that happens to be a first name ("just how they *drew* it up") are pushed down.
4. **Each clip goes to the single play it fits best.** When a clip fits two plays about equally (say, two TDs by the same player and a title with no yardage), it's marked low confidence (0.55 at most) and says which other play it was confused with, instead of guessing. `high` ≥ 0.8, `medium` ≥ 0.6, `low` below that.

Clips that aren't plays (warmups, cleats, tunnel walks) simply don't match anything. `GET /v1/clips` shows every clip and where it went, so you can check the work.

## Limits (read this)

- **Clip history.** Without a key, YouTube's RSS feeds only show each channel's **15 newest uploads**. That's plenty for live games. A running server (`serve`) polls every 2 minutes during games and keeps what it sees in `~/.cache/instant-replay/clips.json`, so it builds up its own history. For older games, set a free [YouTube Data API key](https://developers.google.com/youtube/v3/getting-started) as `YOUTUBE_API_KEY`. It's only used when the RSS feed doesn't reach back far enough, at 1 quota unit per 50 videos.
- **Not every play gets a clip.** Official channels post touchdowns, turnovers and wild plays, not every 22-yard catch. Plays without a clip have `clips: []`.
- **Unofficial data.** ESPN's site API is public but undocumented and could change. This project isn't affiliated with the NFL, ESPN, YouTube or any team.
- **ESPN clips are links, not embeds,** and ESPN removes game clips after about 48 hours, so they disappear from results after their `expiresAt`. Use a clip's `embedUrl` (YouTube) when you want a player in your page.
- **Some channels block embedding.** The NFL's own channel and some teams' (the 49ers, for one) don't let their videos play on other sites, so their `embedUrl` shows "Video unavailable". `checkEmbeddable(http, videoId)` in the library tells you ahead of time (it reads the embed page's playability status). The site checks every clip and links blocked ones to YouTube instead, and clips that have been checked carry `"embeddable": true|false`.
- **Links only.** instant-replay never downloads or rehosts video. It only links to and embeds clips the NFL and teams posted themselves, so views and ads go to the owners. Please keep it that way if you fork it.

## Use it as a library

```bash
npm install github:svvayyy/instant-replay
```

```js
import { createReplay } from 'instant-replay';

const replay = createReplay();
const { plays } = await replay.highlights({ team: 'KC', types: 'td,turnover' });
for (const p of plays) console.log(p.description, p.clips[0]?.url ?? '(no clip yet)');

// Alerts: keep the cursor between checks.
let cursor = 'now';
setInterval(async () => {
  const res = await replay.highlights({ players: ['Patrick Mahomes'], types: 'td', cursor });
  for (const p of res.plays) console.log(p.alert);
  for (const c of res.corrections) console.log(c.alert);
  cursor = res.cursor;
}, 60_000);
```

`createReplay` also has `findPlays({ query })`, `getPlay(id)`, `games({ date })`, `listClips()` and `startPolling()`.

## Configuration

| Env var | Default | |
| --- | --- | --- |
| `YOUTUBE_API_KEY` | | optional, see Limits |
| `INSTANT_REPLAY_STORE` | `~/.cache/instant-replay/clips.json` | clip cache file |
| `PORT` / `HOST` | `8787` / `127.0.0.1` | for `serve`; use `HOST=0.0.0.0` to expose it |
| `RATE_LIMIT_PER_MINUTE` | `120` | per IP, for public instances (`0` = off) |
| `TRUST_PROXY` | off | set to `1` behind your own reverse proxy so the rate limit uses `X-Forwarded-For` |

## Development

```bash
npm test                 # offline tests with recorded-style fixtures
node scripts/smoke.js    # live run against today's real games: every match + every unmatched clip
```

The site lives in `site/` and is plain HTML, CSS and JS. GitHub Pages serves it through `.github/workflows/pages.yml`, which also runs `scripts/site-data.js` about every 20 minutes during games to refresh `site/data/latest.json`. After changing `site-src/` or `third_party/`, run `sh scripts/build-site.sh` to rebuild the background bundle (needs `npx`, nothing to install).

Ideas welcome: NFL.com game-center clips (they also carry play ids, but scraping nfl.com is against its terms, so it isn't used), college football (ESPN has the same API shape), more clip sources, webhooks for "a big play just happened", better nickname handling ("Tater" = Carnell Tate).

## License

MIT. The site's background uses the [gradients.sh](https://gradients.sh) engine (MIT, in `third_party/gradients-sh`), and its headings use Barlow Condensed (SIL Open Font License, in `site/fonts`).
