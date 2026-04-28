import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { musicLimiter } from "../middleware/rateLimiter.js";
import {
  getSong, getSuggestions,
  searchSongs, searchArtists, searchPlaylists,
  getPlaylist, getArtistSongs,
  importSpotifyPlaylist,
} from "../controllers/saavnController.js";

const router = Router();

router.use(requireAuth, musicLimiter);

router.get("/songs/:id", getSong);
router.get("/songs/:id/suggestions", getSuggestions);
router.get("/search/songs", searchSongs);
router.get("/search/artists", searchArtists);
router.get("/search/playlists", searchPlaylists);
router.get("/playlists/:id", getPlaylist);
router.get("/artists/:id/songs", getArtistSongs);
router.post("/import-spotify", importSpotifyPlaylist);

export default router;

