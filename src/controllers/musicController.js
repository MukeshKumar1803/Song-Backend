import { exec, execSync } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";
import os from "os";
import fetch from "node-fetch";

import spotifyUrlInfo from "spotify-url-info";
const { getTracks, getData } = spotifyUrlInfo(fetch);

import ytdlpRunner from "yt-dlp-exec";

const execAsync = promisify(exec);

const SECRET_COOKIES = process.platform === "win32"
  ? "C:\\Users\\mk107\\Documents\\Song\\backend\\cookies.txt"
  : "/etc/secrets/cookies.txt";

const COOKIES_PATH = path.join(os.tmpdir(), "yt-cookies.txt");
if (fs.existsSync(SECRET_COOKIES)) {
  try {
    let content = fs.readFileSync(SECRET_COOKIES, "utf8").trim();
    // Auto-detect base64: strip all whitespace and literal '\n' sequences
    const normalized = content.replace(/\\n/g, "").replace(/\s/g, "");
    
    // If it starts with 'IyBOZXRz' (base64 for '# Nets') it's almost certainly our cookie file
    if (normalized.startsWith("IyBOZXRz") && normalized.length > 50) {
      try {
        const decoded = Buffer.from(normalized, "base64").toString("utf8");
        if (decoded.includes("Netscape")) {
          console.log("Detected base64 Netscape cookies, decoding...");
          content = decoded;
        }
      } catch (e) {
        console.error("Base64 decoding failed:", e);
      }
    }
    fs.writeFileSync(COOKIES_PATH, content);
    console.log("Cookies prepared at:", COOKIES_PATH);
  } catch (err) {
    console.error("Failed to prepare cookies:", err);
  }
}

const COOKIES_ARG = fs.existsSync(COOKIES_PATH) ? COOKIES_PATH : null;

const YTDLP_BIN = path.join(process.cwd(), "yt-dlp-linux");

// AUTO-DOWNLOAD SAFETY NET FOR RENDER
if (process.platform !== "win32") {
  if (!fs.existsSync(YTDLP_BIN)) {
    console.log("yt-dlp binary missing, attempting auto-download to:", YTDLP_BIN);
    try {
      execSync(`curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o "${YTDLP_BIN}"`);
      fs.chmodSync(YTDLP_BIN, 0o755);
      const stat = fs.statSync(YTDLP_BIN);
      console.log("yt-dlp binary downloaded. Stats:", stat.mode.toString(8), "UID:", stat.uid);
    } catch (err) {
      console.error("Failed to setup auto-download:", err);
    }
  } else {
    // Ensure it's executable if it exists
    try { fs.chmodSync(YTDLP_BIN, 0o755); } catch {}
  }
}

const ytdlp = async (url, flags = {}) => {
  try {
    const options = {
      ...flags,
      noWarnings: true,
    };
    if (COOKIES_ARG) options.cookies = COOKIES_ARG;

    // Use yt-dlp-exec with custom binary path on Linux
    const runner = process.platform === "win32" ? ytdlpRunner : (await import("yt-dlp-exec")).create(YTDLP_BIN);
    const output = await runner(url, options);
    
    // If output is an array of lines (common with --get-url), take the first one
    if (Array.isArray(output)) return output[0]?.trim();
    if (typeof output === "string") return output.trim();
    return JSON.stringify(output);
  } catch (err) {
    console.error("yt-dlp-exec failed:", err.message);
    throw err;
  }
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
      const raw = await ytdlp(`ytsearch10:${safeQuery}`, {
        dumpJson: true,
        flatPlaylist: true,
      });
      res.json({ results: parseYtdlpLines(raw) });
    } catch { res.status(500).json({ error: "Search failed" }); }
  }
};

// ── Get Song Details ──────────────────────────────────────────
export const getSongDetails = async (req, res) => {
  try {
    const { videoId } = req.params;
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return res.status(400).json({ error: "Invalid video ID" });
    const raw = await ytdlp(`https://www.youtube.com/watch?v=${videoId}`, { dumpJson: true });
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

// ── Search Playlists via Innertube ────────────────────────────
export const searchPlaylists = async (req, res) => {
  try {
    const { q } = req.query;
    if (!q?.trim()) return res.status(400).json({ error: "Query required" });

    // Innertube search with playlist filter (EgIQAw%3D%3D)
    const data = await innertube("search", { query: q.trim(), params: "EgIQAw%3D%3D" });
    const sections = data?.contents?.twoColumnSearchResultsRenderer
      ?.primaryContents?.sectionListRenderer?.contents || [];

    const allItems = [];
    for (const section of sections) {
      allItems.push(...(section?.itemSectionRenderer?.contents || []));
    }

    const results = allItems
      .filter(i => i.playlistRenderer)
      .slice(0, 12)
      .map(item => {
        const p = item.playlistRenderer;
        const id = p.playlistId;
        if (!id) return null;
        const title = p.title?.simpleText || p.title?.runs?.[0]?.text || "Unknown Playlist";
        const songCount = p.videoCount || "?";
        const thumbs = p.thumbnails?.[0]?.thumbnails || p.thumbnailRenderer?.playlistVideoThumbnailRenderer?.thumbnail?.thumbnails || [];
        const thumbnail = thumbs[thumbs.length - 1]?.url || "";
        const channel = p.longBylineText?.runs?.[0]?.text || p.shortBylineText?.runs?.[0]?.text || "";
        return { id, title, songCount, thumbnail, channel, type: "playlist" };
      })
      .filter(Boolean);

    console.log(`Playlist search "${q}": ${results.length} results via innertube`);
    if (results.length > 0) return res.json({ results });
    throw new Error("No innertube playlist results");
  } catch (err) {
    console.error("Playlist search innertube failed, yt-dlp fallback:", err.message);
    // Fallback: yt-dlp flat-playlist search
    try {
      const safeQuery = req.query.q.replace(/[^a-zA-Z0-9\s\-_.,!?']/g, "").trim();
      const raw = await ytdlp(`"ytsearch10:${safeQuery} playlist" --dump-json --flat-playlist --no-warnings`);
      const items = parseYtdlpLines(raw);
      // Group by uploader as pseudo-playlists if no actual playlists returned
      res.json({ results: items.length > 0 ? [{ id: `search-${Date.now()}`, title: `"${safeQuery}" results`, songCount: items.length, thumbnail: items[0]?.thumbnail || "", channel: "", type: "playlist", songs: items }] : [] });
    } catch {
      res.status(500).json({ error: "Playlist search failed" });
    }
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

    console.log("Fetching Spotify playlist:", url);

    // Get playlist metadata and tracks using spotify-url-info
    const data = await getData(url);
    if (!data || data.type !== "playlist") {
      return res.status(400).json({ error: "Could not parse Spotify playlist. Make sure it is public." });
    }

    const playlistName = data.name || "Spotify Import";
    const tracksRaw = await getTracks(url);

    if (!tracksRaw || tracksRaw.length === 0) {
      return res.status(400).json({ error: "Playlist has no tracks or is private." });
    }

    // Format tracks for the frontend to match against Saavn
    const matched = tracksRaw.map(t => {
      const artistNames = t.artists ? t.artists.map(a => a.name).join(", ") : "Unknown Artist";
      return { title: t.name, artist: artistNames };
    });

    res.json({ 
      playlistName, 
      totalTracks: matched.length, 
      matched, 
      failed: [], 
      matchedCount: matched.length, 
      failedCount: 0 
    });
  } catch (err) {
    console.error("Spotify import error:", err);
    res.status(500).json({ error: "Import failed: " + err.message });
  }
};
// ── Get Stream URL for native audio playback ─────────────────
// Returns direct audio URL so <audio> element can play it
// This is what enables background play on iOS and Android
export const getStreamUrl = async (req, res) => {
  try {
    const { videoId } = req.params;
    if (!videoId) return res.status(400).json({ error: "Video ID required" });

    // yt-dlp --get-url returns the direct stream URL without downloading
    // bestaudio[ext=m4a] preferred — m4a plays natively on iOS/Android
    // bestaudio fallback for everything else
    const url = await ytdlp(`https://www.youtube.com/watch?v=${videoId}`, {
      getUrl: true,
      format: "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio",
    });

    if (!url || !url.startsWith("http")) {
      return res.status(404).json({ error: "Stream URL not found" });
    }

    // URLs expire after ~6 hours — client should re-fetch if audio errors
    res.json({ url: url.trim(), videoId });
  } catch (err) {
    console.error("getStreamUrl error:", err.message);
    res.status(500).json({ error: "Failed to get stream URL", details: err.message });
  }
};
