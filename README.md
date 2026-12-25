# Mixtape

One shared playlist for friends on different streaming services. Paste a song link from
Spotify, Apple Music, YouTube, Tidal, Deezer or Qobuz (or search YouTube), and everyone with
the share link can play the whole playlist in one player, start to finish.

No accounts: a playlist is a link, and anyone with it can add, remove, reorder and swap songs.
Changes show up live for everyone who has it open.

## How it works

- **Paste a link.** A small server function (`api/lookup.js`) reads the song's title, artist and
  cover from the service: Spotify's embed page, Apple's iTunes lookup, Deezer's public API, or
  Tidal's page details. No keys needed. The app then finds the song on YouTube.
- **One player.** Every song is played through an embedded YouTube player, since YouTube is
  the one service anyone can play without a paid login.
- **Finding it on YouTube:** the app searches YouTube by title and artist and ranks the
  results so official and "Topic" uploads beat covers, live versions and karaoke. When the best
  result isn't clearly official, the song gets a "check it's the right version" flag until
  someone confirms or swaps it.
- **Qobuz links** are read when Qobuz provides page details; otherwise the app asks for the
  title and artist, then searches.
- **"Open in …" links** on every song let each person play the full-quality version in their
  own app. Apple Music, Deezer and the service the link came from open the exact song; the
  others open a search for it in that app.
- **Swap version** (in a song's ••• menu) picks a different YouTube upload for that song.
- **Link previews:** sharing a playlist link in a text or chat shows its name, first songs and
  who added them, over the Mixtape image (`public/og.png`). A small server function
  (`api/share.js`) writes these into the page, since messaging apps don't run the app's code.
  Previews can lag up to 5 minutes behind new songs, and apps like iMessage keep their own copy
  of a preview once it's been shown.
- **Songs that won't play** (uploader blocked embedding, video removed) are skipped
  automatically and flagged so someone can swap them.

## What you need

| | Where | Cost |
|---|---|---|
| YouTube Data API key | console.cloud.google.com | Free (10,000 units/day) |
| Supabase project | supabase.com | Free tier |
| Hosting | vercel.com | Free tier |

Quota use: each pasted link (other than a YouTube link) and each Search YouTube costs about
100 of YouTube's 10,000 free daily units, so roughly 100 a day. A pasted YouTube link costs 1.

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
    links.js              reads pasted links, asks api/lookup.js about them
    resolve.js            turns a link or title into a playable YouTube video
    youtube.js            YouTube search, video details, player loader
    supabase.js           database connection
supabase/schema.sql       database tables and access rules
api/lookup.js             runs on Vercel: reads song links, finds Apple Music/Deezer links
api/share.js              runs on Vercel: adds link-preview details to the page
vercel.json               sends the main address through api/share.js
public/og.png             the link-preview image
```

## Known limits

- **The link is the key.** Anyone with a playlist's address can edit it.
- **Audio is YouTube quality.** The "Open in …" links are the way to the full-quality version.
- **Reading song pages can break** if Spotify, Tidal or Qobuz redesigns theirs. Typing the
  title and artist always works as a fallback.
- **Title search can pick the wrong upload** now and then; that's what the check flag and
  Swap are for.

## Ideas for later

- Rename playlists; a list of playlists you've made
- Drag-and-drop reordering
- View-only share links
- Export the playlist to Spotify or Apple Music (needs each person to log in)
