import { Router } from "express";
import {
  searchSongs,
  getStreamUrl,
  getSongDetails,
  getRelatedSongs,
} from "../controllers/musicController.js";
import { requireAuth } from "../middleware/auth.js";
import { musicLimiter } from "../middleware/rateLimiter.js";

const router = Router();

// All music routes require auth + rate limiting
router.use(requireAuth);
router.use(musicLimiter);

router.get("/search", searchSongs);           // GET /api/music/search?q=song+name
router.get("/stream/:videoId", getStreamUrl); // GET /api/music/stream/dQw4w9WgXcQ
router.get("/details/:videoId", getSongDetails); // GET /api/music/details/dQw4w9WgXcQ
router.get("/related/:videoId", getRelatedSongs); // GET /api/music/related/dQw4w9WgXcQ

export default router;