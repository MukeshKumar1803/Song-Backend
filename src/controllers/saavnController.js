import fetch from "node-fetch";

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
