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

// ── Fast Search using YouTube Innertube API ───────────────────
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
        context: {
          client: {
            clientName: "WEB",
            clientVersion: "2.20231219.04.00",
            hl: "en",
            gl: "US",
          },
        },
        params: "EgIQAQ%3D%3D", // filter: songs/music
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await response.json();

    // Extract video results from innertube response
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
        const duration = parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 3600 + parts[1] * 60 + parts[2];
        const thumbnail = `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
        return { id, title, artist, duration, thumbnail, url: `https://www.youtube.com/watch?v=${id}` };
      })
      .filter(item => item.id);

    res.json({ results });
  } catch (err) {
    console.error("Search error:", err);
    // Fallback to yt-dlp if innertube fails
    try {
      const safeQuery = req.query.q.replace(/[^a-zA-Z0-9\s\-_.,!?']/g, "").trim();
      const raw = await ytdlp(`"ytsearch10:${safeQuery}" --dump-json --flat-playlist --no-warnings`);
      const results = raw.split("\n").filter(Boolean).map((line) => {
        try {
          const item = JSON.parse(line);
          return {
            id: item.id, title: item.title,
            artist: item.uploader || item.channel || "Unknown Artist",
            duration: item.duration,
            thumbnail: item.thumbnail || `https://img.youtube.com/vi/${item.id}/hqdefault.jpg`,
            url: `https://www.youtube.com/watch?v=${item.id}`,
          };
        } catch { return null; }
      }).filter(Boolean);
      res.json({ results });
    } catch (fallbackErr) {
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

    res.json({
      id: data.id, title: data.title,
      artist: data.uploader || data.channel || "Unknown Artist",
      duration: data.duration, thumbnail: data.thumbnail,
      description: data.description?.slice(0, 200),
    });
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

    // Use innertube for related too — much faster
    const response = await fetch(`https://www.youtube.com/youtubei/v1/next?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0",
        "X-YouTube-Client-Name": "1",
        "X-YouTube-Client-Version": "2.20231219.04.00",
      },
      body: JSON.stringify({
        videoId,
        context: {
          client: { clientName: "WEB", clientVersion: "2.20231219.04.00", hl: "en", gl: "US" },
        },
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await response.json();

    const items = data?.contents?.twoColumnWatchNextResults
      ?.secondaryResults?.secondaryResults?.results || [];

    const results = items
      .filter(i => i.compactVideoRenderer)
      .slice(0, 10)
      .map(i => {
        const v = i.compactVideoRenderer;
        const id = v.videoId;
        const title = v.title?.simpleText || v.title?.runs?.[0]?.text || "Unknown";
        const artist = v.shortBylineText?.runs?.[0]?.text || "Unknown Artist";
        const thumbnail = `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
        const durationText = v.lengthText?.simpleText || "0:00";
        const parts = durationText.split(":").map(Number);
        const duration = parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 3600 + parts[1] * 60 + parts[2];
        return { id, title, artist, duration, thumbnail };
      })
      .filter(i => i.id);

    if (results.length > 0) return res.json({ results });

    // Fallback to yt-dlp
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
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0", "X-YouTube-Client-Name": "1", "X-YouTube-Client-Version": "2.20231219.04.00" },
      body: JSON.stringify({
        query: q.trim(),
        context: { client: { clientName: "WEB", clientVersion: "2.20231219.04.00", hl: "en", gl: "US" } },
        params: "EgIQAw%3D%3D", // filter: playlists only
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await response.json();
    const contents = data?.contents?.twoColumnSearchResultsRenderer
      ?.primaryContents?.sectionListRenderer?.contents?.[0]
      ?.itemSectionRenderer?.contents || [];

    const results = contents
      .filter(item => item.lockupViewModel || item.playlistRenderer)
      .slice(0, 12)
      .map(item => {
        const p = item.playlistRenderer || item.lockupViewModel;
        if (!p) return null;

        // playlistRenderer format
        if (item.playlistRenderer) {
          const id = item.playlistRenderer.playlistId;
          const title = item.playlistRenderer.title?.simpleText || "Unknown Playlist";
          const count = item.playlistRenderer.videoCount || "?";
          const thumbnail = item.playlistRenderer.thumbnails?.[0]?.thumbnails?.slice(-1)[0]?.url || "";
          const channel = item.playlistRenderer.shortBylineText?.runs?.[0]?.text || "";
          return { id, title, songCount: count, thumbnail, channel, type: "playlist" };
        }
        return null;
      })
      .filter(Boolean);

    res.json({ results });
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
        return {
          id: item.id,
          title: item.title,
          artist: item.uploader || item.channel || "Unknown Artist",
          duration: item.duration,
          thumbnail: item.thumbnail || `https://img.youtube.com/vi/${item.id}/hqdefault.jpg`,
        };
      } catch { return null; }
    }).filter(Boolean);

    res.json({ songs });
  } catch (err) {
    console.error("Playlist songs error:", err);
    res.status(500).json({ error: "Could not fetch playlist songs" });
  }
};