import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";
import os from "os";
import fetch from "node-fetch";

const execAsync = promisify(exec);

const YTDLP = process.platform === "win32"
  ? "C:\\Users\\mk107\\AppData\\Roaming\\Python\\Python311\\Scripts\\yt-dlp.exe"
  : "yt-dlp";

const SECRET_COOKIES = process.platform === "win32"
  ? "C:\\Users\\mk107\\Documents\\Song\\backend\\cookies.txt"
  : "/etc/secrets/cookies.txt";

const COOKIES_PATH = path.join(os.tmpdir(), "yt-cookies.txt");
if (fs.existsSync(SECRET_COOKIES)) {
  fs.copyFileSync(SECRET_COOKIES, COOKIES_PATH);
  console.log("Cookies copied to:", COOKIES_PATH);
}

const COOKIES = fs.existsSync(COOKIES_PATH) ? `--cookies "${COOKIES_PATH}"` : "";

const ytdlp = async (args) => {
  const { stdout } = await execAsync(`"${YTDLP}" ${COOKIES} ${args}`, { timeout: 60000 });
  return stdout.trim();
};

const innertube = async (endpoint, body, timeout = 10000) => {
  const res = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      "X-YouTube-Client-Name": "1",
      "X-YouTube-Client-Version": "2.20231219.04.00",
    },
    body: JSON.stringify({
      ...body,
      context: { client: { clientName: "WEB", clientVersion: "2.20231219.04.00", hl: "en", gl: "US" } },
    }),
    signal: AbortSignal.timeout(timeout),
  });
  return res.json();
};

const parseYtdlpLines = (raw) =>
  raw.split("\n").filter(Boolean).map(line => {
    try {
      const item = JSON.parse(line);
      return {
        id: item.id,
        title: item.title,
        artist: item.uploader || item.channel || "Unknown Artist",
        duration: item.duration,
        thumbnail: item.thumbnail || `https://img.youtube.com/vi/${item.id}/hqdefault.jpg`,
      };
    } catch { return null; }
  }).filter(Boolean);

// ── Search Songs ──────────────────────────────────────────────
export const searchSongs = async (req, res) => {
  try {
    const { q } = req.query;
    if (!q?.trim()) return res.status(400).json({ error: "Search query is required" });

    const data = await innertube("search", { query: q.trim(), params: "EgIQAQ%3D%3D" });
    const contents = data?.contents?.twoColumnSearchResultsRenderer
      ?.primaryContents?.sectionListRenderer?.contents?.[0]
      ?.itemSectionRenderer?.contents || [];

    const results = contents.filter(i => i.videoRenderer).slice(0, 10).map(item => {
      const v = item.videoRenderer;
      const id = v.videoId;
      const title = v.title?.runs?.[0]?.text || "Unknown";
      const artist = v.ownerText?.runs?.[0]?.text || v.shortBylineText?.runs?.[0]?.text || "Unknown Artist";
      const durationText = v.lengthText?.simpleText || "0:00";
      const parts = durationText.split(":").map(Number);
      const duration = parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
      return { id, title, artist, duration, thumbnail: `https://img.youtube.com/vi/${id}/hqdefault.jpg`, url: `https://www.youtube.com/watch?v=${id}` };
    }).filter(i => i.id);

    if (results.length > 0) return res.json({ results });
    throw new Error("No innertube results");
  } catch (err) {
    console.error("Search innertube failed, yt-dlp fallback:", err.message);
    try {
      const safeQuery = req.query.q.replace(/[^a-zA-Z0-9\s\-_.,!?']/g, "").trim();
      const raw = await ytdlp(`"ytsearch10:${safeQuery}" --dump-json --flat-playlist --no-warnings`);
      res.json({ results: parseYtdlpLines(raw) });
    } catch { res.status(500).json({ error: "Search failed" }); }
  }
};

// ── Get Song Details ──────────────────────────────────────────
export const getSongDetails = async (req, res) => {
  try {
    const { videoId } = req.params;
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return res.status(400).json({ error: "Invalid video ID" });
    const raw = await ytdlp(`--dump-json --no-warnings "https://www.youtube.com/watch?v=${videoId}"`);
    const data = JSON.parse(raw);
    res.json({ id: data.id, title: data.title, artist: data.uploader || data.channel || "Unknown Artist", duration: data.duration, thumbnail: data.thumbnail });
  } catch (err) {
    res.status(500).json({ error: "Could not get song details" });
  }
};

// ── Get Related Songs ─────────────────────────────────────────
export const getRelatedSongs = async (req, res) => {
  try {
    const { videoId } = req.params;
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return res.status(400).json({ error: "Invalid video ID" });
    const data = await innertube("next", { videoId });
    const items = data?.contents?.twoColumnWatchNextResults?.secondaryResults?.secondaryResults?.results || [];
    const results = items.filter(i => i.compactVideoRenderer).slice(0, 10).map(i => {
      const v = i.compactVideoRenderer;
      const id = v.videoId;
      const title = v.title?.simpleText || v.title?.runs?.[0]?.text || "Unknown";
      const artist = v.shortBylineText?.runs?.[0]?.text || "Unknown Artist";
      const durationText = v.lengthText?.simpleText || "0:00";
      const parts = durationText.split(":").map(Number);
      const duration = parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
      return { id, title, artist, duration, thumbnail: `https://img.youtube.com/vi/${id}/hqdefault.jpg` };
    }).filter(i => i.id);
    res.json({ results });
  } catch (err) {
    res.status(500).json({ error: "Could not get related songs" });
  }
};

// ── Get Mix Songs via yt-dlp RD playlist ─────────────────────
export const getMixSongs = async (req, res) => {
  try {
    const { videoId } = req.params;
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return res.status(400).json({ error: "Invalid video ID" });

    console.log(`Fetching mix for ${videoId}`);
    const raw = await ytdlp(
      `--dump-json --flat-playlist --no-warnings --playlist-items 2:25 "https://www.youtube.com/watch?v=${videoId}&list=RD${videoId}"`
    );
    const results = parseYtdlpLines(raw).filter(s => s.id !== videoId);
    console.log(`Mix: ${results.length} songs`);
    res.json({ results });
  } catch (err) {
    console.error("Mix error:", err.message);
    // Fallback to innertube next
    try {
      const data = await innertube("next", { videoId: req.params.videoId });
      const items = data?.contents?.twoColumnWatchNextResults?.secondaryResults?.secondaryResults?.results || [];
      const results = items.filter(i => i.compactVideoRenderer).slice(0, 15).map(i => {
        const v = i.compactVideoRenderer;
        const id = v.videoId;
        const title = v.title?.simpleText || v.title?.runs?.[0]?.text || "Unknown";
        const artist = v.shortBylineText?.runs?.[0]?.text || "Unknown Artist";
        const durationText = v.lengthText?.simpleText || "0:00";
        const parts = durationText.split(":").map(Number);
        const duration = parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
        return { id, title, artist, duration, thumbnail: `https://img.youtube.com/vi/${id}/hqdefault.jpg` };
      }).filter(i => i.id && i.id !== req.params.videoId);
      res.json({ results });
    } catch { res.status(500).json({ error: "Could not get mix" }); }
  }
};

// ── Search Playlists via yt-dlp ───────────────────────────────
export const searchPlaylists = async (req, res) => {
  try {
    const { q } = req.query;
    if (!q?.trim()) return res.status(400).json({ error: "Query required" });

    // Scrape YouTube search results page with playlist filter (sp=EgIQAw%3D%3D)
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q.trim())}&sp=EgIQAw%3D%3D`;
    console.log("Playlist search:", searchUrl);

    const pageRes = await fetch(searchUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(15000),
    });

    const html = await pageRes.text();

    // Extract ytInitialData — try multiple patterns
    let ytData = null;
    const patterns = [
      /var ytInitialData\s*=\s*({.+?});\s*<\/script>/s,
      /window\["ytInitialData"\]\s*=\s*({.+?});\s*/s,
      /ytInitialData\s*=\s*({.+?});\s*(?:var |window\.|<\/script>)/s,
    ];
    for (const pattern of patterns) {
      const m = html.match(pattern);
      if (m) { try { ytData = JSON.parse(m[1]); break; } catch {} }
    }

    if (!ytData) {
      console.log("ytInitialData not found, html length:", html.length, "snippet:", html.slice(0, 300));
      return res.status(500).json({ error: "Could not parse YouTube page" });
    }
    const sections = ytData?.contents?.twoColumnSearchResultsRenderer
      ?.primaryContents?.sectionListRenderer?.contents || [];

    const allItems = [];
    for (const section of sections) {
      allItems.push(...(section?.itemSectionRenderer?.contents || []));
    }

    console.log(`${allItems.length} items total, ${allItems.filter(i => i.playlistRenderer).length} playlists`);

    const results = allItems
      .filter(i => i.playlistRenderer)
      .slice(0, 12)
      .map(item => {
        const p = item.playlistRenderer;
        const id = p.playlistId;
        if (!id) return null;
        const title = p.title?.simpleText || p.title?.runs?.[0]?.text || "Unknown Playlist";
        const songCount = p.videoCount || "?";
        const thumbs = p.thumbnails?.[0]?.thumbnails || [];
        const thumbnail = thumbs[thumbs.length - 1]?.url || "";
        const channel = p.longBylineText?.runs?.[0]?.text || p.shortBylineText?.runs?.[0]?.text || "";
        return { id, title, songCount, thumbnail, channel, type: "playlist" };
      })
      .filter(Boolean);

    console.log(`Returning ${results.length} playlists`);
    res.json({ results });
  } catch (err) {
    console.error("Playlist search error:", err.message);
    res.status(500).json({ error: "Playlist search failed: " + err.message });
  }
};

// ── Get Playlist Songs ────────────────────────────────────────
export const getPlaylistSongs = async (req, res) => {
  try {
    const { playlistId } = req.params;
    if (!playlistId) return res.status(400).json({ error: "Playlist ID required" });

    // Try innertube first
    try {
      const data = await innertube("browse", { browseId: `VL${playlistId}` }, 15000);
      const contents = data?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]
        ?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]
        ?.itemSectionRenderer?.contents?.[0]
        ?.playlistVideoListRenderer?.contents || [];

      const songs = contents.filter(i => i.playlistVideoRenderer).slice(0, 50).map(i => {
        const v = i.playlistVideoRenderer;
        const id = v.videoId;
        if (!id) return null;
        return {
          id,
          title: v.title?.runs?.[0]?.text || "Unknown",
          artist: v.shortBylineText?.runs?.[0]?.text || "Unknown Artist",
          duration: v.lengthSeconds ? parseInt(v.lengthSeconds) : 0,
          thumbnail: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
        };
      }).filter(Boolean);

      if (songs.length > 0) {
        console.log(`Playlist ${playlistId}: ${songs.length} songs via innertube`);
        return res.json({ songs });
      }
    } catch (e) { console.log("Innertube playlist failed:", e.message); }

    // Fallback: yt-dlp
    console.log(`Playlist ${playlistId}: trying yt-dlp`);
    const raw = await ytdlp(
      `--dump-json --flat-playlist --no-warnings --playlist-items 1:50 "https://www.youtube.com/playlist?list=${playlistId}"`
    );
    const songs = parseYtdlpLines(raw);
    console.log(`Playlist ${playlistId}: ${songs.length} songs via yt-dlp`);
    res.json({ songs });
  } catch (err) {
    console.error("Playlist songs error:", err.message);
    res.status(500).json({ error: "Could not fetch playlist songs" });
  }
};

// ── Import Spotify Playlist ───────────────────────────────────
export const importSpotifyPlaylist = async (req, res) => {
  try {
    const { url } = req.body;
    if (!url?.includes("spotify.com/playlist/")) return res.status(400).json({ error: "Invalid Spotify playlist URL" });

    const playlistId = url.split("/playlist/")[1]?.split("?")[0];
    if (!playlistId) return res.status(400).json({ error: "Could not extract playlist ID" });

    console.log("Fetching Spotify playlist:", playlistId);

    const pageRes = await fetch(`https://open.spotify.com/playlist/${playlistId}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Cache-Control": "no-cache",
      },
      signal: AbortSignal.timeout(20000),
    });

    const html = await pageRes.text();
    console.log("Spotify page length:", html.length);

    const tracks = [];
    let playlistName = "Spotify Import";

    // Method 1: __NEXT_DATA__
    const nextDataMatch = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (nextDataMatch) {
      try {
        const nextData = JSON.parse(nextDataMatch[1]);
        const apolloState = nextData?.props?.pageProps?.apolloState?.data;
        if (apolloState) {
          for (const [key, value] of Object.entries(apolloState)) {
            if (key.startsWith("Playlist:") && value.name) playlistName = value.name;
            if (key.startsWith("PlaylistTrack:") && value.itemV2) {
              const track = apolloState[value.itemV2?.__ref];
              if (track?.name && track?.artists) {
                const artistNames = (track.artists?.items || [])
                  .map(a => apolloState[a?.__ref]?.profile?.name || apolloState[a?.__ref]?.name)
                  .filter(Boolean).join(", ");
                if (artistNames) tracks.push({ name: track.name, artist: artistNames });
              }
            }
          }
        }
        console.log("Method 1 (__NEXT_DATA__):", tracks.length, "tracks");
      } catch (e) { console.log("Method 1 failed:", e.message); }
    }

    // Method 2: JSON-LD
    if (tracks.length === 0) {
      for (const match of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
        try {
          const jsonLd = JSON.parse(match[1]);
          if (jsonLd.name) playlistName = jsonLd.name;
          if (jsonLd.track) {
            for (const t of jsonLd.track) {
              const artist = Array.isArray(t.byArtist) ? t.byArtist.map(a => a.name).join(", ") : t.byArtist?.name || "";
              if (t.name && artist) tracks.push({ name: t.name, artist });
            }
          }
          console.log("Method 2 (JSON-LD):", tracks.length, "tracks");
          if (tracks.length > 0) break;
        } catch (e) { console.log("Method 2 failed:", e.message); }
      }
    }

    // Method 3: embedded access token
    if (tracks.length === 0) {
      const tokenMatch = html.match(/"accessToken":"([^"]+)"/);
      if (tokenMatch) {
        try {
          const spotToken = tokenMatch[1];
          const [tracksRes, metaRes] = await Promise.all([
            fetch(`https://api.spotify.com/v1/playlists/${playlistId}/tracks?limit=50&fields=items(track(name,artists(name)))`, { headers: { Authorization: `Bearer ${spotToken}` }, signal: AbortSignal.timeout(10000) }),
            fetch(`https://api.spotify.com/v1/playlists/${playlistId}?fields=name`, { headers: { Authorization: `Bearer ${spotToken}` }, signal: AbortSignal.timeout(10000) }),
          ]);
          const [tracksData, metaData] = await Promise.all([tracksRes.json(), metaRes.json()]);
          if (metaData.name) playlistName = metaData.name;
          for (const item of tracksData.items || []) {
            const t = item.track;
            if (t?.name && t?.artists) {
              const artistNames = t.artists.map(a => a.name).join(", ");
              if (artistNames) tracks.push({ name: t.name, artist: artistNames });
            }
          }
          console.log("Method 3 (access token):", tracks.length, "tracks");
        } catch (e) { console.log("Method 3 failed:", e.message); }
      }
    }

    if (tracks.length === 0) return res.status(400).json({ error: "Could not parse Spotify page. Make sure the playlist is public." });

    // Match on YouTube
    const matched = [], failed = [];
    for (const track of tracks.slice(0, 50)) {
      try {
        const data = await innertube("search", { query: `${track.name} ${track.artist}`, params: "EgIQAQ%3D%3D" }, 8000);
        const contents = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents || [];
        const top = contents.find(i => i.videoRenderer)?.videoRenderer;
        if (top?.videoId) {
          const durationText = top.lengthText?.simpleText || "0:00";
          const parts = durationText.split(":").map(Number);
          const duration = parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
          matched.push({ id: top.videoId, title: top.title?.runs?.[0]?.text || track.name, artist: track.artist, duration, thumbnail: `https://img.youtube.com/vi/${top.videoId}/hqdefault.jpg` });
        } else failed.push(track.name);
      } catch { failed.push(track.name); }
    }

    res.json({ playlistName, totalTracks: tracks.length, matched, failed, matchedCount: matched.length, failedCount: failed.length });
  } catch (err) {
    console.error("Spotify import error:", err);
    res.status(500).json({ error: "Import failed: " + err.message });
  }
};