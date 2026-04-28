import fetch from "node-fetch";
import spotifyUrlInfo from "spotify-url-info";

const { getTracks, getData } = spotifyUrlInfo(fetch);
const SAAVN = process.env.SAAVN_URL; // server-side only, never sent to browser

const proxy = async (path, res) => {
  try {
    const r = await fetch(`${SAAVN}${path}`);
    const data = await r.json();
    res.json(data);
  } catch (err) {
    console.error("Saavn proxy error:", err.message);
    res.status(502).json({ error: "Saavn API unavailable" });
  }
};

// GET /api/saavn/songs/:id
export const getSong = (req, res) =>
  proxy(`/api/songs/${req.params.id}`, res);

// GET /api/saavn/songs/:id/suggestions?limit=&stationId=
export const getSuggestions = (req, res) => {
  const { limit = 20, stationId } = req.query;
  const qs = stationId
    ? `?limit=${limit}&stationId=${encodeURIComponent(stationId)}`
    : `?limit=${limit}`;
  return proxy(`/api/songs/${req.params.id}/suggestions${qs}`, res);
};

// GET /api/saavn/search/songs?query=&limit=
export const searchSongs = (req, res) => {
  const { query = "", limit = 20 } = req.query;
  return proxy(`/api/search/songs?query=${encodeURIComponent(query)}&limit=${limit}`, res);
};

// GET /api/saavn/search/artists?query=&limit=
export const searchArtists = (req, res) => {
  const { query = "", limit = 20 } = req.query;
  return proxy(`/api/search/artists?query=${encodeURIComponent(query)}&limit=${limit}`, res);
};

// GET /api/saavn/search/playlists?query=&limit=
export const searchPlaylists = (req, res) => {
  const { query = "", limit = 10 } = req.query;
  return proxy(`/api/search/playlists?query=${encodeURIComponent(query)}&limit=${limit}`, res);
};

// GET /api/saavn/playlists/:id
export const getPlaylist = (req, res) =>
  proxy(`/api/playlists/${req.params.id}`, res);

// GET /api/saavn/artists/:id/songs?limit=
export const getArtistSongs = (req, res) => {
  const { limit = 20 } = req.query;
  return proxy(`/api/artists/${req.params.id}/songs?limit=${limit}`, res);
};

// POST /api/saavn/import-spotify
// Fetches track names & artists from a public Spotify playlist URL.
// The frontend then matches each track against JioSaavn independently.
export const importSpotifyPlaylist = async (req, res) => {
  try {
    const { url } = req.body;
    if (!url?.includes("spotify.com/playlist/")) {
      return res.status(400).json({ error: "Invalid Spotify playlist URL" });
    }

    const data = await getData(url);
    if (!data || data.type !== "playlist") {
      return res.status(400).json({ error: "Could not parse Spotify playlist. Make sure it is public." });
    }

    const playlistName = data.name || "Spotify Import";
    const tracksRaw = await getTracks(url);

    if (!tracksRaw || tracksRaw.length === 0) {
      return res.status(400).json({ error: "Playlist has no tracks or is private." });
    }

    const matched = tracksRaw.map((t) => {
      const artistNames = t.artists ? t.artists.map((a) => a.name).join(", ") : "Unknown Artist";
      return { title: t.name, artist: artistNames };
    });

    res.json({ playlistName, totalTracks: matched.length, matched });
  } catch (err) {
    console.error("Spotify import error:", err);
    res.status(500).json({ error: "Import failed: " + err.message });
  }
};
