import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

// Simple in-memory cache { videoId: { url, expires } }
const streamCache = new Map();

// ── Helper: run yt-dlp ────────────────────────────────────────
const YTDLP = process.platform === "win32"
  ? "C:\\Users\\mk107\\AppData\\Roaming\\Python\\Python311\\Scripts\\yt-dlp.exe"
  : "yt-dlp";

const ytdlp = async (args) => {
  const { stdout } = await execAsync(`"${YTDLP}" ${args}`, { timeout: 30000 });
  return stdout.trim();
};

// ── Search Songs ──────────────────────────────────────────────
// GET /api/music/search?q=blinding+lights
export const searchSongs = async (req, res) => {
  try {
    const { q } = req.query;

    if (!q || q.trim().length === 0) {
      return res.status(400).json({ error: "Search query is required" });
    }

    // Sanitize query — strip any shell special characters
    const safeQuery = q.replace(/[^a-zA-Z0-9\s\-_.,!?']/g, "").trim();

    if (!safeQuery) {
      return res.status(400).json({ error: "Invalid search query" });
    }

    // Search YouTube — get top 10 results as JSON
    const raw = await ytdlp(
      `"ytsearch10:${safeQuery}" --dump-json --flat-playlist --no-warnings`
    );

    // Each line is a separate JSON object
    const results = raw
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        try {
          const item = JSON.parse(line);
          return {
            id: item.id,
            title: item.title,
            artist: item.uploader || item.channel || "Unknown Artist",
            duration: item.duration,
            thumbnail: item.thumbnail ||
              `https://img.youtube.com/vi/${item.id}/hqdefault.jpg`,
            url: `https://www.youtube.com/watch?v=${item.id}`,
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    res.json({ results });
  } catch (err) {
    console.error("Search error:", err);
    res.status(500).json({ error: "Search failed, please try again" });
  }
};

// ── Get Stream URL ────────────────────────────────────────────
// GET /api/music/stream/:videoId
export const getStreamUrl = async (req, res) => {
  try {
    const { videoId } = req.params;

    // Validate videoId — only alphanumeric + dash + underscore
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return res.status(400).json({ error: "Invalid video ID" });
    }

    // Check cache first
    const cached = streamCache.get(videoId);
    if (cached && cached.expires > Date.now()) {
      return res.json({ stream_url: cached.url, cached: true });
    }

    // Fetch fresh stream URL from yt-dlp
    // -f bestaudio: gets best audio only (no video)
    // --get-url: returns just the stream URL
    const streamUrl = await ytdlp(
      `-f bestaudio --get-url --no-warnings "https://www.youtube.com/watch?v=${videoId}"`
    );

    if (!streamUrl) {
      return res.status(404).json({ error: "Stream not found" });
    }

    // Cache for 5 hours (YouTube URLs expire in ~6 hours)
    streamCache.set(videoId, {
      url: streamUrl,
      expires: Date.now() + 5 * 60 * 60 * 1000,
    });

    res.json({ stream_url: streamUrl, cached: false });
  } catch (err) {
    console.error("Stream error:", err);
    res.status(500).json({ error: "Could not get stream, please try again" });
  }
};

// ── Get Song Details ──────────────────────────────────────────
// GET /api/music/details/:videoId
export const getSongDetails = async (req, res) => {
  try {
    const { videoId } = req.params;

    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return res.status(400).json({ error: "Invalid video ID" });
    }

    const raw = await ytdlp(
      `--dump-json --no-warnings "https://www.youtube.com/watch?v=${videoId}"`
    );

    const data = JSON.parse(raw);

    res.json({
      id: data.id,
      title: data.title,
      artist: data.uploader || data.channel || "Unknown Artist",
      duration: data.duration,
      thumbnail: data.thumbnail,
      description: data.description?.slice(0, 200),
    });
  } catch (err) {
    console.error("Details error:", err);
    res.status(500).json({ error: "Could not get song details" });
  }
};

// ── Get Related Songs (for auto-suggest) ─────────────────────
// GET /api/music/related/:videoId
export const getRelatedSongs = async (req, res) => {
  try {
    const { videoId } = req.params;

    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return res.status(400).json({ error: "Invalid video ID" });
    }

    // Get related videos from YouTube
    const raw = await ytdlp(
  `--dump-json --flat-playlist --no-warnings --playlist-items 1:8 "https://www.youtube.com/watch?v=${videoId}&list=RD${videoId}"`
);

    const results = raw
      .split("\n")
      .filter(Boolean)
      .slice(1, 11) // Skip first (current song), get next 10
      .map((line) => {
        try {
          const item = JSON.parse(line);
          return {
            id: item.id,
            title: item.title,
            artist: item.uploader || item.channel || "Unknown Artist",
            duration: item.duration,
            thumbnail: item.thumbnail ||
              `https://img.youtube.com/vi/${item.id}/hqdefault.jpg`,
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    res.json({ results });
  } catch (err) {
    console.error("Related error:", err);
    res.status(500).json({ error: "Could not get related songs" });
  }
};