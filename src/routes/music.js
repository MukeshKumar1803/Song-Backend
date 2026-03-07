import express from "express";
import { searchSongs, getSongDetails, getRelatedSongs } from "../controllers/musicController.js";
import { authenticate } from "../middleware/auth.js";

const router = express.Router();

router.get("/search", authenticate, searchSongs);
router.get("/details/:videoId", authenticate, getSongDetails);
router.get("/related/:videoId", authenticate, getRelatedSongs);

export default router;