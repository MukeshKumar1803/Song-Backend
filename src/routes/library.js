import { Router } from "express";
import {
  getLikedSongs, likeSong, unlikeSong, isLiked,
  getPlaylists, createPlaylist, deletePlaylist,
  getPlaylistSongs, addSongToPlaylist, removeSongFromPlaylist,
  addToHistory, getHistory,
} from "../controllers/libraryController.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.use(requireAuth);

// Liked songs
router.get("/liked", getLikedSongs);
router.post("/liked", likeSong);
router.delete("/liked/:videoId", unlikeSong);
router.get("/liked/:videoId", isLiked);

// Playlists
router.get("/playlists", getPlaylists);
router.post("/playlists", createPlaylist);
router.delete("/playlists/:id", deletePlaylist);
router.get("/playlists/:id/songs", getPlaylistSongs);
router.post("/playlists/:id/songs", addSongToPlaylist);
router.delete("/playlists/:id/songs/:videoId", removeSongFromPlaylist);

// History
router.post("/history", addToHistory);
router.get("/history", getHistory);

export default router;