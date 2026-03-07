import fetch from "node-fetch";

// Invidious API instances (fallbacks if one is down)
const INSTANCES = [
  "https://yewtu.be",
  "https://invidious.nerdvpn.de",
  "https://invidious.privacyredirect.com",
];

const streamCache = new Map();

// Try multiple instances until one works
const invidiousFetch = async (path) => {
  for (const instance of INSTANCES) {
    try {
      const res = await fetch(`${instance}${path}`, {
        headers: { 
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          "Accept": "application/json",
        },
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) return await res.json();
    } catch (e) {
      console.warn(`Instance ${instance} failed:`, e.message);
    }
  }
  throw new Error("All Invidious instances failed");
};

// ── Search Songs ──────────────────────────────────────────────
export const searchSongs = async (req, res) => {
  try {
    const { q } = req.query;
    if (!q || q.trim().length === 0) return res.status(400).json({ error: "Search query is required" });

    const safeQuery = encodeURIComponent(q.trim());
    const data = await invidiousFetch(`/api/v1/search?q=${safeQuery}&type=video&fields=videoId,title,author,lengthSeconds,videoThumbnails`);

    const results = (data || []).slice(0, 10).map((item) => ({
      id: item.videoId,
      title: item.title,
      artist: item.author || "Unknown Artist",
      duration: item.lengthSeconds,
      thumbnail: item.videoThumbnails?.[0]?.url || `https://img.youtube.com/vi/${item.videoId}/hqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${item.videoId}`,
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
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) 
      return res.status(400).json({ error: "Invalid video ID" });

    const cached = streamCache.get(videoId);
    if (cached && cached.expires > Date.now()) 
      return res.json({ stream_url: cached.url, cached: true });

    // Construct Invidious proxy URL directly - no API call needed!
    const streamUrl = `https://yewtu.be/latest_version?id=${videoId}&itag=140&local=true`;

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

    const data = await invidiousFetch(`/api/v1/videos/${videoId}?fields=title,author,lengthSeconds,videoThumbnails,description`);

    res.json({
      id: videoId,
      title: data.title,
      artist: data.author || "Unknown Artist",
      duration: data.lengthSeconds,
      thumbnail: data.videoThumbnails?.[0]?.url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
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

    const data = await invidiousFetch(`/api/v1/videos/${videoId}?fields=recommendedVideos`);

    const results = (data.recommendedVideos || []).slice(0, 10).map((item) => ({
      id: item.videoId,
      title: item.title,
      artist: item.author || "Unknown Artist",
      duration: item.lengthSeconds,
      thumbnail: item.videoThumbnails?.[0]?.url || `https://img.youtube.com/vi/${item.videoId}/hqdefault.jpg`,
    })).filter((item) => item.id);

    res.json({ results });
  } catch (err) {
    console.error("Related error:", err);
    res.status(500).json({ error: "Could not get related songs" });
  }
};