import { exec, execSync } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";
import os from "os";
import fetch from "node-fetch";

const execAsync = promisify(exec);

// ── yt-dlp setup ──────────────────────────────────────────────
const YTDLP = process.platform === "win32"
  ? "C:\\Users\\mk107\\AppData\\Roaming\\Python\\Python311\\Scripts\\yt-dlp.exe"
  : "yt-dlp";

// Copy cookies from read-only /etc/secrets to writable /tmp
const SECRET_COOKIES = process.platform === "win32"
  ? "C:\\Users\\mk107\\Documents\\Song\\backend\\cookies.txt"
  : "/etc/secrets/cookies.txt";

const COOKIES_PATH = path.join(os.tmpdir(), "yt-cookies.txt");
if (fs.existsSync(SECRET_COOKIES)) {
  fs.copyFileSync(SECRET_COOKIES, COOKIES_PATH);
  console.log("Cookies copied to:", COOKIES_PATH);
}

const COOKIES = fs.existsSync(COOKIES_PATH) ? `--cookies "${COOKIES_PATH}"` : "";

// Proxy only for streaming (to bypass YouTube IP block)
const PROXY = process.env.PROXY_URL ? `--proxy "${process.env.PROXY_URL}"` : "";

// Simple in-memory cache
const streamCache = new Map();

// yt-dlp without proxy (for search/metadata - works fine on Render)
const ytdlp = async (args) => {
  const { stdout } = await execAsync(`"${YTDLP}" ${COOKIES} ${args}`, { timeout: 60000 });
  return stdout.trim();
};

// yt-dlp with proxy (for streaming only)
const ytdlpStream = async (args) => {
  const { stdout } = await execAsync(`"${YTDLP}" ${COOKIES} ${PROXY} ${args}`, { timeout: 60000 });
  return stdout.trim();
};

// ── Search Songs ──────────────────────────────────────────────
export const searchSongs = async (req, res) => {
  try {
    const { q } = req.query;
    if (!q || q.trim().length === 0) return res.status(400).json({ error: "Search query is required" });

    const safeQuery = q.replace(/[^a-zA-Z0-9\s\-_.,!?']/g, "").trim();
    if (!safeQuery) return res.status(400).json({ error: "Invalid search query" });

    const raw = await ytdlp(`"ytsearch10:${safeQuery}" --dump-json --flat-playlist --no-warnings`);

    const results = raw.split("\n").filter(Boolean).map((line) => {
      try {
        const item = JSON.parse(line);
        return {
          id: item.id,
          title: item.title,
          artist: item.uploader || item.channel || "Unknown Artist",
          duration: item.duration,
          thumbnail: item.thumbnail || `https://img.youtube.com/vi/${item.id}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${item.id}`,
        };
      } catch { return null; }
    }).filter(Boolean);

    res.json({ results });
  } catch (err) {
    console.error("Search error:", err);
    res.status(500).json({ error: "Search failed, please try again" });
  }
};

// ── Get Stream URL ────────────────────────────────────────────
export const getStreamUrl = async (req, res) => {
  try {
    const { videoId } = req.params;
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return res.status(400).json({ error: "Invalid video ID" });

    const cached = streamCache.get(videoId);
    if (cached && cached.expires > Date.now()) return res.json({ stream_url: cached.url, cached: true });

    // Follow redirect to get final googlevideo.com URL
    const proxyUrl = `https://yewtu.be/latest_version?id=${videoId}&itag=140&local=true`;
    const response = await fetch(proxyUrl, {
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(15000),
    });

    const streamUrl = response.url;
    if (!streamUrl || !streamUrl.includes("googlevideo")) return res.status(404).json({ error: "Stream not found" });

    streamCache.set(videoId, { url: streamUrl, expires: Date.now() + 1 * 60 * 60 * 1000 });
    res.json({ stream_url: streamUrl, cached: false });
  } catch (err) {
    console.error("Stream error:", err);
    res.status(500).json({ error: "Could not get stream, please try again" });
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

// ── Get Related Songs ─────────────────────────────────────────
export const getRelatedSongs = async (req, res) => {
  try {
    const { videoId } = req.params;
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return res.status(400).json({ error: "Invalid video ID" });

    const raw = await ytdlp(`--dump-json --flat-playlist --no-warnings --playlist-items 1:8 "https://www.youtube.com/watch?v=${videoId}&list=RD${videoId}"`);

    const results = raw.split("\n").filter(Boolean).slice(1, 11).map((line) => {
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

    res.json({ results });
  } catch (err) {
    console.error("Related error:", err);
    res.status(500).json({ error: "Could not get related songs" });
  }
};