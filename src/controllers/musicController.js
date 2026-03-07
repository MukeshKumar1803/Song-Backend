import fetch from "node-fetch";

// Piped API instances (fallbacks if one is down)
const PIPED_INSTANCES = [
  "https://pipedapi.kavin.rocks",
  "https://piped-api.garudalinux.org",
  "https://api.piped.projectsegfau.lt",
];

const streamCache = new Map();

// Try multiple Piped instances until one works
const pipedFetch = async (path) => {
  for (const instance of PIPED_INSTANCES) {
    try {
      const res = await fetch(`${instance}${path}`, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) return await res.json();
    } catch (e) {
      console.warn(`Piped instance ${instance} failed:`, e.message);
    }
  }
  throw new Error("All Piped instances failed");
};

// ── Search Songs ──────────────────────────────────────────────
export const searchSongs = async (req, res) => {
  try {
    const { q } = req.query;
    if (!q || q.trim().length === 0) return res.status(400).json({ error: "Search query is required" });

    const safeQuery = encodeURIComponent(q.trim());
    const data = await pipedFetch(`/search?q=${safeQuery}&filter=music_songs`);

    const results = (data.items || []).map((item) => ({
      id: item.url?.split("v=")[1] || item.videoId,
      title: item.title,
      artist: item.uploaderName || "Unknown Artist",
      duration: item.duration,
      thumbnail: item.thumbnail,
      url: `https://www.youtube.com/watch?v=${item.url?.split("v=")[1] || item.videoId}`,
    })).filter((item) => item.id);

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

    // Check cache first
    const cached = streamCache.get(videoId);
    if (cached && cached.expires > Date.now()) return res.json({ stream_url: cached.url, cached: true });

    const data = await pipedFetch(`/streams/${videoId}`);

    // Get best audio stream
    const audioStreams = data.audioStreams || [];
    if (!audioStreams.length) return res.status(404).json({ error: "No audio stream found" });

    // Sort by bitrate and pick best
    const best = audioStreams.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
    const streamUrl = best.url;

    if (!streamUrl) return res.status(404).json({ error: "Stream not found" });

    streamCache.set(videoId, { url: streamUrl, expires: Date.now() + 5 * 60 * 60 * 1000 });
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

    const data = await pipedFetch(`/streams/${videoId}`);

    res.json({
      id: videoId,
      title: data.title,
      artist: data.uploader || "Unknown Artist",
      duration: data.duration,
      thumbnail: data.thumbnailUrl,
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

    const data = await pipedFetch(`/streams/${videoId}`);

    const results = (data.relatedStreams || []).slice(0, 10).map((item) => ({
      id: item.url?.split("v=")[1] || item.videoId,
      title: item.title,
      artist: item.uploaderName || "Unknown Artist",
      duration: item.duration,
      thumbnail: item.thumbnail,
    })).filter((item) => item.id);

    res.json({ results });
  } catch (err) {
    console.error("Related error:", err);
    res.status(500).json({ error: "Could not get related songs" });
  }
};