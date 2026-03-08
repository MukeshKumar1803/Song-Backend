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

// ── Search Songs ──────────────────────────────────────────────
export const searchSongs = async (req, res) => {
  try {
    const { q } = req.query;
    if (!q || q.trim().length === 0) return res.status(400).json({ error: "Search query is required" });

    const response = await fetch("https://www.youtube.com/youtubei/v1/search?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Accept-Language": "en-US,en;q=0.9",
        "X-YouTube-Client-Name": "1",
        "X-YouTube-Client-Version": "2.20231219.04.00",
      },
      body: JSON.stringify({
        query: q.trim(),
        context: { client: { clientName: "WEB", clientVersion: "2.20231219.04.00", hl: "en", gl: "US" } },
        params: "EgIQAQ%3D%3D",
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await response.json();
    const contents = data?.contents?.twoColumnSearchResultsRenderer
      ?.primaryContents?.sectionListRenderer?.contents?.[0]
      ?.itemSectionRenderer?.contents || [];

    const results = contents
      .filter(item => item.videoRenderer)
      .slice(0, 10)
      .map(item => {
        const v = item.videoRenderer;
        const id = v.videoId;
        const title = v.title?.runs?.[0]?.text || "Unknown";
        const artist = v.ownerText?.runs?.[0]?.text || v.shortBylineText?.runs?.[0]?.text || "Unknown Artist";
        const durationText = v.lengthText?.simpleText || "0:00";
        const parts = durationText.split(":").map(Number);
        const duration = parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
        const thumbnail = `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
        return { id, title, artist, duration, thumbnail, url: `https://www.youtube.com/watch?v=${id}` };
      })
      .filter(item => item.id);

    res.json({ results });
  } catch (err) {
    console.error("Search error:", err);
    try {
      const safeQuery = req.query.q.replace(/[^a-zA-Z0-9\s\-_.,!?']/g, "").trim();
      const raw = await ytdlp(`"ytsearch10:${safeQuery}" --dump-json --flat-playlist --no-warnings`);
      const results = raw.split("\n").filter(Boolean).map((line) => {
        try {
          const item = JSON.parse(line);
          return { id: item.id, title: item.title, artist: item.uploader || item.channel || "Unknown Artist", duration: item.duration, thumbnail: item.thumbnail || `https://img.youtube.com/vi/${item.id}/hqdefault.jpg`, url: `https://www.youtube.com/watch?v=${item.id}` };
        } catch { return null; }
      }).filter(Boolean);
      res.json({ results });
    } catch {
      res.status(500).json({ error: "Search failed, please try again" });
    }
  }
};

// ── Get Song Details ──────────────────────────────────────────
export const getSongDetails = async (req, res) => {
  try {
    const { videoId } = req.params;
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return res.status(400).json({ error: "Invalid video ID" });
    const raw = await ytdlp(`--dump-json --no-warnings "https://www.youtube.com/watch?v=${videoId}"`);
    const data = JSON.parse(raw);
    res.json({ id: data.id, title: data.title, artist: data.uploader || data.channel || "Unknown Artist", duration: data.duration, thumbnail: data.thumbnail, description: data.description?.slice(0, 200) });
  } catch (err) {
    console.error("Details error:", err);
    res.status(500).json({ error: "Could not get song details" });
  }
};

// ── Get Related Songs ─────────────────────────────────────────
export const getRelatedSongs = async (req, res) => {
  try {
    const { videoId } = req.params;
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return res.status(400).json({ error: "Invalid video ID" });

    const response = await fetch("https://www.youtube.com/youtubei/v1/next?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8", {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0", "X-YouTube-Client-Name": "1", "X-YouTube-Client-Version": "2.20231219.04.00" },
      body: JSON.stringify({ videoId, context: { client: { clientName: "WEB", clientVersion: "2.20231219.04.00", hl: "en", gl: "US" } } }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await response.json();
    const items = data?.contents?.twoColumnWatchNextResults?.secondaryResults?.secondaryResults?.results || [];
    const results = items.filter(i => i.compactVideoRenderer).slice(0, 10).map(i => {
      const v = i.compactVideoRenderer;
      const id = v.videoId;
      const title = v.title?.simpleText || v.title?.runs?.[0]?.text || "Unknown";
      const artist = v.shortBylineText?.runs?.[0]?.text || "Unknown Artist";
      const thumbnail = `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
      const durationText = v.lengthText?.simpleText || "0:00";
      const parts = durationText.split(":").map(Number);
      const duration = parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
      return { id, title, artist, duration, thumbnail };
    }).filter(i => i.id);

    if (results.length > 0) return res.json({ results });

    const raw = await ytdlp(`--dump-json --flat-playlist --no-warnings --playlist-items 1:8 "https://www.youtube.com/watch?v=${videoId}&list=RD${videoId}"`);
    const fallback = raw.split("\n").filter(Boolean).slice(1, 11).map((line) => {
      try {
        const item = JSON.parse(line);
        return { id: item.id, title: item.title, artist: item.uploader || item.channel || "Unknown Artist", duration: item.duration, thumbnail: item.thumbnail || `https://img.youtube.com/vi/${item.id}/hqdefault.jpg` };
      } catch { return null; }
    }).filter(Boolean);
    res.json({ results: fallback });
  } catch (err) {
    console.error("Related error:", err);
    res.status(500).json({ error: "Could not get related songs" });
  }
};

// ── Search Playlists ──────────────────────────────────────────
export const searchPlaylists = async (req, res) => {
  try {
    const { q } = req.query;
    if (!q?.trim()) return res.status(400).json({ error: "Query required" });

    const response = await fetch("https://www.youtube.com/youtubei/v1/search?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8", {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36", "X-YouTube-Client-Name": "1", "X-YouTube-Client-Version": "2.20231219.04.00" },
      body: JSON.stringify({
        query: q.trim() + " playlist",
        context: { client: { clientName: "WEB", clientVersion: "2.20231219.04.00", hl: "en", gl: "US" } },
        params: "EgIQAw%3D%3D",
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await response.json();
    const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const allItems = [];
    for (const section of sections) {
      allItems.push(...(section?.itemSectionRenderer?.contents || []));
    }

    const results = allItems.filter(item => item.playlistRenderer).slice(0, 12).map(item => {
      const p = item.playlistRenderer;
      const id = p.playlistId;
      if (!id) return null;
      const title = p.title?.simpleText || p.title?.runs?.[0]?.text || "Unknown Playlist";
      const songCount = p.videoCount || "?";
      const thumbs = p.thumbnails?.[0]?.thumbnails || [];
      const thumbnail = thumbs[thumbs.length - 1]?.url || "";
      const channel = p.longBylineText?.runs?.[0]?.text || p.shortBylineText?.runs?.[0]?.text || "";
      return { id, title, songCount, thumbnail, channel, type: "playlist" };
    }).filter(Boolean);

    if (results.length > 0) return res.json({ results });

    // Fallback to yt-dlp
    const safeQuery = q.replace(/[^a-zA-Z0-9\s\-_.,!?']/g, "").trim();
    const raw = await ytdlp(`"ytsearch15:${safeQuery} playlist" --dump-json --flat-playlist --no-warnings`);
    const fallback = raw.split("\n").filter(Boolean).map(line => {
      try {
        const item = JSON.parse(line);
        if (item.ie_key === "YoutubeTab" || item.playlist_id) {
          return { id: item.id || item.playlist_id, title: item.title, songCount: item.playlist_count || "?", thumbnail: item.thumbnail || "", channel: item.uploader || item.channel || "", type: "playlist" };
        }
        return null;
      } catch { return null; }
    }).filter(Boolean);
    res.json({ results: fallback });
  } catch (err) {
    console.error("Playlist search error:", err);
    res.status(500).json({ error: "Playlist search failed" });
  }
};

// ── Get Playlist Songs ────────────────────────────────────────
export const getPlaylistSongs = async (req, res) => {
  try {
    const { playlistId } = req.params;
    if (!playlistId) return res.status(400).json({ error: "Playlist ID required" });
    const raw = await ytdlp(`--dump-json --flat-playlist --no-warnings --playlist-items 1:50 "https://www.youtube.com/playlist?list=${playlistId}"`);
    const songs = raw.split("\n").filter(Boolean).map(line => {
      try {
        const item = JSON.parse(line);
        return { id: item.id, title: item.title, artist: item.uploader || item.channel || "Unknown Artist", duration: item.duration, thumbnail: item.thumbnail || `https://img.youtube.com/vi/${item.id}/hqdefault.jpg` };
      } catch { return null; }
    }).filter(Boolean);
    res.json({ songs });
  } catch (err) {
    console.error("Playlist songs error:", err);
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

    const pageRes = await fetch(`https://open.spotify.com/playlist/${playlistId}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(15000),
    });

    const html = await pageRes.text();
    const nextDataMatch = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (!nextDataMatch) return res.status(400).json({ error: "Could not parse Spotify page. Make sure the playlist is public." });

    const nextData = JSON.parse(nextDataMatch[1]);
    const apolloState = nextData?.props?.pageProps?.apolloState?.data;
    if (!apolloState) return res.status(400).json({ error: "Could not find playlist data" });

    let playlistName = "Spotify Import";
    const tracks = [];

    for (const [key, value] of Object.entries(apolloState)) {
      if (key.startsWith("Playlist:") && value.name) playlistName = value.name;
      if (key.startsWith("PlaylistTrack:") && value.itemV2) {
        const trackRef = value.itemV2?.__ref;
        if (trackRef) {
          const track = apolloState[trackRef];
          if (track?.name && track?.artists) {
            const artistRefs = track.artists?.items || [];
            const artistNames = artistRefs.map(a => apolloState[a?.__ref]?.profile?.name || apolloState[a?.__ref]?.name).filter(Boolean).join(", ");
            if (track.name && artistNames) tracks.push({ name: track.name, artist: artistNames });
          }
        }
      }
    }

    if (tracks.length === 0) return res.status(400).json({ error: "No tracks found. Make sure the playlist is public." });

    const matched = [];
    const failed = [];

    for (const track of tracks.slice(0, 50)) {
      try {
        const response = await fetch("https://www.youtube.com/youtubei/v1/search?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8", {
          method: "POST",
          headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0", "X-YouTube-Client-Name": "1", "X-YouTube-Client-Version": "2.20231219.04.00" },
          body: JSON.stringify({
            query: `${track.name} ${track.artist}`,
            context: { client: { clientName: "WEB", clientVersion: "2.20231219.04.00", hl: "en", gl: "US" } },
            params: "EgIQAQ%3D%3D",
          }),
          signal: AbortSignal.timeout(8000),
        });
        const data = await response.json();
        const contents = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents || [];
        const top = contents.find(i => i.videoRenderer)?.videoRenderer;
        if (top?.videoId) {
          const durationText = top.lengthText?.simpleText || "0:00";
          const parts = durationText.split(":").map(Number);
          const duration = parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
          matched.push({ id: top.videoId, title: top.title?.runs?.[0]?.text || track.name, artist: track.artist, duration, thumbnail: `https://img.youtube.com/vi/${top.videoId}/hqdefault.jpg` });
        } else {
          failed.push(track.name);
        }
      } catch {
        failed.push(track.name);
      }
    }

    res.json({ playlistName, totalTracks: tracks.length, matched, failed, matchedCount: matched.length, failedCount: failed.length });
  } catch (err) {
    console.error("Spotify import error:", err);
    res.status(500).json({ error: "Import failed: " + err.message });
  }
};