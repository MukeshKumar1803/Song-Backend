import express from "express";
import {
  searchSongs, getSongDetails, getRelatedSongs,
  searchPlaylists, getPlaylistSongs,
} from "../controllers/musicController.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

router.get("/search", requireAuth, searchSongs);
router.get("/details/:videoId", requireAuth, getSongDetails);
router.get("/related/:videoId", requireAuth, getRelatedSongs);
router.get("/playlist-search", requireAuth, searchPlaylists);
router.get("/playlist/:playlistId/songs", requireAuth, getPlaylistSongs);

export default router;