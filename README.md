# Mixtape

One shared playlist for friends on different streaming services. Paste a song link from
Spotify, Apple Music, YouTube, Tidal, Deezer or Qobuz (or search YouTube), and everyone with
the share link can play the whole playlist in one player, start to finish.

No accounts: a playlist is a link, and anyone with it can add, remove, reorder and swap songs.
Changes show up live for everyone who has it open.

## How it works

- **Paste a link.** The app reads which service it's from and asks Odesli (song.link) for the
  song's title, artist, cover art, and its links on other services, including YouTube.
- **One player.** Every song is played through an embedded YouTube player, since YouTube is
  the one service anyone can play without a paid login.
- **When there's no direct YouTube match**, the app searches YouTube by title and artist and
  ranks the results so official and "Topic" uploads beat covers, live versions and karaoke.
  These songs get a "check it's the right version" flag until someone confirms or swaps them.
- **Qobuz links** can't be read automatically (Odesli doesn't cover Qobuz), so the app asks
  for the title and artist, then searches.
- **"Open in …" links** on every song let each person play the full-quality version in their
  own app.
- **Swap version** (in a song's ••• menu) picks a different YouTube upload for that song.
- **Songs that won't play** (uploader blocked embedding, video removed) are skipped
  automatically and flagged so someone can swap them.

## What you need

| | Where | Cost |
|---|---|---|
| YouTube Data API key | console.cloud.google.com | Free (10,000 units/day) |
| Supabase project | supabase.com | Free tier |
| Hosting | vercel.com | Free tier |
| Odesli key (optional) | email developers@song.link | Free; only if you hit the ~10 lookups/min limit. Add in Vercel as `ODESLI_KEY` |

Quota use: pasting a link that Odesli matches directly costs 1 YouTube unit. A title search
(Qobuz, unmatched songs, Swap, Search YouTube) costs about 100. That's roughly 100 searches a
day on the free quota.

## Setup

### 1. Supabase

1. Create a free project at supabase.com.
2. Open **SQL Editor → New query**, paste all of `supabase/schema.sql`, click **Run**.
3. Go to **Settings → API**. Copy the **Project URL** and the **anon public** key.

### 2. YouTube API key

1. At console.cloud.google.com, create a project.
2. **APIs & Services → Library**, enable **YouTube Data API v3**.
3. **APIs & Services → Credentials → Create credentials → API key.**
4. Edit the key:
   - **Application restrictions → Websites:** add `https://YOUR-APP.vercel.app/*` once you
     know your address, and `http://localhost:5173/*` if you test on your own computer.
   - **API restrictions → Restrict key:** tick only YouTube Data API v3.

### 3. Deploy (all in the browser)

1. Create a new repository on github.com and use **Add file → Upload files** to upload the
   contents of this folder (not `node_modules` or `dist`, if you have them).
2. At vercel.com, **Add New → Project** and import that repository. It detects Vite.
3. Under **Environment Variables**, add the values from `.env.example`:
   `VITE_YOUTUBE_API_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   Paste your actual key or address into each **Value** box and choose **Config**.
4. Click **Deploy**. Add the address Vercel gives you to the YouTube key's website list.
5. Open the site, create a playlist, click **Copy share link**, and send it to your
   collaborator.

Changing an environment variable later needs a redeploy (Deployments → ••• → Redeploy).

### Optional: run it on your own computer

```bash
cp .env.example .env   # then fill in the values
npm install
npm run dev            # opens at http://localhost:5173
```

`npm run dev` doesn't run the `api/` folder, so pasted links ask for the title and
artist. To test link lookups locally, use `npx vercel dev` instead.

## Project layout

```
src/
  App.jsx                 playlist loading, live sync, add/remove/move/swap
  components/
    Player.jsx            YouTube player with play/pause, prev/next, seek bar
    AddSong.jsx           "Paste a link" and "Search YouTube" tabs
    SwapPicker.jsx        pick which YouTube upload plays for a song
    Playlist.jsx          tracklist, ••• menu, "Open in …" links
  lib/
    links.js              reads pasted links, asks api/odesli.js about them
    resolve.js            turns a link or title into a playable YouTube video
    youtube.js            YouTube search, video details, player loader
    supabase.js           database connection
supabase/schema.sql       database tables and access rules
api/odesli.js             runs on Vercel: looks links up on Odesli for the app
```

## Known limits

- **The link is the key.** Anyone with a playlist's address can edit it.
- **Audio is YouTube quality.** The "Open in …" links are the way to the full-quality version.
- **Odesli allows about 10 lookups a minute** without a key. Pasting many songs quickly will
  show a "wait a minute" message.
- **Title search can pick the wrong upload** now and then; that's what the check flag and
  Swap are for.

## Ideas for later

- Rename playlists; a list of playlists you've made
- Drag-and-drop reordering
- View-only share links
- A small server function to read Qobuz links automatically
- Export the playlist to Spotify or Apple Music (needs each person to log in)
