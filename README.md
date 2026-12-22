# gitlink

Maps a GitHub account's follow graph in the browser: mutuals, followers, following, accounts that don't follow back, and fans. Static and client-only. Nothing leaves the page except requests to the GitHub API.

## Current project

Based on https://github.com/datakid/gitlink. Entry: `index.html`, `#u=login`, `#r=owner/repo`, `#a=login` (repositories, stars and gists). Add `&t=commits` or another tab name to `#r=` and `#a=` links. No public deployment configured here. `css/next.css` styles both themes; `js/scene.js` draws the responsive landscape only on resize or theme changes. The original SVG sprite and browser storage keys are retained. IndexedDB stores cached scans and snapshots; localStorage retains browser preferences, recents and optional token. GitHub serves dynamic avatars and API results.

`js/ui/discover.js` searches public repository names after a 480 ms pause in either search field. Arrow keys and Enter select a match; plain submission still looks up an account or exact repository. The last 32 queries are cached in memory for two minutes. Suggestions are optional and depend on GitHub search quota. Bulk repository loading reserves core requests and skips duplicate accounts.

Before release, run `npm test` and verify account scans, repository navigation, suggestion selection, rate-limit behavior and both themes on desktop and mobile.

## Run it

Browsers block ES modules on `file://`, so serve the folder over HTTP:

```
python3 -m http.server 8000
```

It also deploys as-is to GitHub Pages or Vercel. There is no build step.

## Repo mode

Type `owner/repo` or a GitHub repo URL in the search box (or open `#r=owner/repo`). Tabs: Stargazers (with a star-history chart from `starred_at`), Watchers, Forks (sorted by stars), Contributors, Commits (default branch, with date ranges), Issues & PRs, Releases and Files (the whole tree in one request). Pasting a GitHub commits, issues, releases or file URL opens the matching tab. The first 100 load automatically. "Load all" shows its request cost, loads as far as the hour's budget allows, and can be stopped. The watcher count is `subscribers_count`; GitHub's `watchers_count` field is actually stars. If a user is already analysed, chips filter a repo's people to that user's mutuals, followers or following, show stargazers who don't follow them, and (once every stargazer is loaded) list followers who haven't starred the repo.

## Bulk copy and export

Every repo and account tab has a Copy button. It acts on the ticked rows, or on every loaded row matching the filter when none are ticked, including rows past the 1,000 drawn on screen. Shift-click ticks a range. The menu adds formats for the tab: usernames, SHAs, changelogs, patch URLs, `git clone` commands, raw file URLs, release asset URLs, issue references, CSV and JSON. Follow lists have Copy profile URLs in Export, or press `U`.

"Browse & copy all repos" under Top repositories opens the account view.

## Scanning

`js/crawl.js` fetches up to six pages at once when the page count is known and commits them in order, so an interrupted scan resumes from the last complete page. GitHub 5xx responses are retried three times. GraphQL follower scans stay sequential because they use cursors.

## Timeline

The Timeline button next to the readout lists who followed or unfollowed, between each pair of saved snapshots and since the last one. Snapshots are saved at most hourly, only for sides scanned exactly, and the latest 20 are kept. Dates are when gitlink saw a change, not when it happened.

## Superfans

The Superfans card finds people who starred several of an account's top 5 repositories. It shows the request cost first (at most 5 pages of 100 stargazers per repo) and only runs when you click and the budget allows.

## Filters

The filter matches logins, and names when a token is set. When a list contains organisations, an All, Users and Orgs control appears beside it. Clear filter resets both.

## Stars and watches

A "Stars & watches" card in the rail loads on demand (2 requests): recently starred repos with dates, the languages across the latest 100 stars, and the first repos the account watches. Only public stars are returned by GitHub.

## Small additions

- Export menu: "Copy as checklist" copies the current list as Markdown task items (`- [ ] [@login](url)`), handy for working through Not following back.
- The profile card shows public repos, gists and a Hireable chip when GitHub reports them.

## Tests

`npm test` (Node 20+, no dependencies) runs 18 unit tests: the page crawler, bulk formats, Planner budget rules, repo-input parsing, list intersection, the change timeline (exact and estimated sides, legacy snapshots, pending entry) and the filter and sort logic including names and follower counts.

## Layout

```
index.html
css/        tokens.css  base.css  components.css
js/         util.js  net.js  store.js  planner.js  engine.js  state.js  timeline.js  main.js
js/         repo.js  crawl.js  bulk.js
js/ui/      repomode.js  dom.js  rail.js  list.js  filters.js  graph.js  repo.js  panels.js  wire.js
```

## Keyboard

`/` search · `1`–`5` views · `G` graph or list · `C` copy · `U` copy URLs · `S` export · `⌘K` palette · `T` theme · `?` help

In repo and account views: `1`–`8` tabs · `C` copy URLs

## Data accuracy

- Follower and following counts come from the profile and are exact. GitHub's profile page rounds large numbers.
- Lists are paged until GitHub stops returning a next page. If fewer accounts are listed than the profile reports, hidden or suspended accounts explain the gap and a notice says so.
- A side only feeds the unfollow comparison when it was an exact full list both times. Estimated lists never create changes.
- Fans and Not following back need both full lists. Without them the tab asks for a scan.
- Top repositories use the search API (top 30 by stars, forks excluded). Languages are counted across those.
- The public events feed lags, covers about 90 days and does not match the contribution graph.
- The "How this was measured" panel lists the source, time and certainty of every figure.

## Names and follower counts (token only)

With a token, the Followers list is fetched through GraphQL, which costs about the same as REST (roughly one point per 100 followers) and adds each follower's name and follower count. Rows show both. The filter also matches names, and a "Most followers" sort appears. Mutuals, Followers and Fans benefit, since every mutual is a follower. Following and Not following back stay plain.

- Following is still fetched through REST. I couldn't confirm that GraphQL's following list includes organisations the way REST does, and a missing organisation would make Fans and Not following back wrong.
- If GraphQL fails before any page loads, the app falls back to REST and says so. Later failures keep the saved cursor so the scan resumes.
- Lists cached before you added a token have no names. Use Refresh to re-scan.
- The "possibly inactive" flag isn't built.

## Token

A token only raises the rate limit (60 to 5,000 requests an hour). Create a classic or fine-grained token with no scopes and no repository access. It is stored in localStorage and sent only to api.github.com.
