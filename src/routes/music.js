import express from "express";
import {
  searchSongs, getSongDetails, getRelatedSongs, getMixSongs,
  searchPlaylists, getPlaylistSongs, importSpotifyPlaylist, getStreamUrl,
} from "../controllers/musicController.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

router.get("/search", searchSongs); // ← TEMP DISABLE FOR FINAL VERIFICATION
router.get("/stream/:videoId", getStreamUrl); // ← TEMP DISABLE FOR FINAL VERIFICATION
router.get("/details/:videoId", requireAuth, getSongDetails);
router.get("/related/:videoId", requireAuth, getRelatedSongs);
router.get("/mix/:videoId", requireAuth, getMixSongs);
router.get("/playlist-search", requireAuth, searchPlaylists);
router.get("/playlist/:playlistId/songs", requireAuth, getPlaylistSongs);
router.post("/import-spotify", requireAuth, importSpotifyPlaylist);

export default router;