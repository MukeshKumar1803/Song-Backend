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
router.get("/formats/:videoId", requireAuth, async (req, res) => {
  const { videoId } = req.params;
  const { exec } = await import("child_process");
  const { promisify } = await import("util");
  const execAsync = promisify(exec);
  const YTDLP = "yt-dlp";
  const COOKIES_PATH = "/tmp/yt-cookies.txt";
  try {
    const { stdout } = await execAsync(`"${YTDLP}" --cookies "${COOKIES_PATH}" --list-formats --extractor-args "youtube:player_client=android" "https://www.youtube.com/watch?v=${videoId}"`, { timeout: 30000 });    res.json({ formats: stdout });
  } catch (err) {
    res.json({ error: err.stderr });
  }
});
export default router;