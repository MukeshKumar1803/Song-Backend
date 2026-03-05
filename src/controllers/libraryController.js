import { supabaseAdmin } from "../config/supabase.js";

// ── Liked Songs ───────────────────────────────────────────────

// GET /api/library/liked
export const getLikedSongs = async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from("liked_songs")
      .select("*")
      .eq("user_id", req.user.id)
      .order("liked_at", { ascending: false });

    if (error) throw error;
    res.json({ songs: data });
  } catch (err) {
    console.error("Get liked songs error:", err);
    res.status(500).json({ error: "Failed to get liked songs" });
  }
};

// POST /api/library/liked
export const likeSong = async (req, res) => {
  try {
    const { yt_video_id, title, artist, thumbnail_url, duration_seconds } = req.body;

    const { error } = await supabaseAdmin.from("liked_songs").upsert({
      user_id: req.user.id,
      yt_video_id,
      title,
      artist,
      thumbnail_url,
      duration_seconds,
    }, { onConflict: "user_id,yt_video_id" });

    if (error) throw error;
    res.json({ message: "Song liked!" });
  } catch (err) {
    console.error("Like song error:", err);
    res.status(500).json({ error: "Failed to like song" });
  }
};

// DELETE /api/library/liked/:videoId
export const unlikeSong = async (req, res) => {
  try {
    const { videoId } = req.params;
    const { error } = await supabaseAdmin
      .from("liked_songs")
      .delete()
      .eq("user_id", req.user.id)
      .eq("yt_video_id", videoId);

    if (error) throw error;
    res.json({ message: "Song unliked!" });
  } catch (err) {
    console.error("Unlike song error:", err);
    res.status(500).json({ error: "Failed to unlike song" });
  }
};

// GET /api/library/liked/:videoId — check if a song is liked
export const isLiked = async (req, res) => {
  try {
    const { videoId } = req.params;
    const { data } = await supabaseAdmin
      .from("liked_songs")
      .select("id")
      .eq("user_id", req.user.id)
      .eq("yt_video_id", videoId)
      .single();

    res.json({ liked: !!data });
  } catch {
    res.json({ liked: false });
  }
};

// ── Playlists ─────────────────────────────────────────────────

// GET /api/library/playlists
export const getPlaylists = async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from("playlists")
      .select("*, playlist_songs(count)")
      .eq("user_id", req.user.id)
      .order("created_at", { ascending: false });

    if (error) throw error;
    res.json({ playlists: data });
  } catch (err) {
    console.error("Get playlists error:", err);
    res.status(500).json({ error: "Failed to get playlists" });
  }
};

// POST /api/library/playlists
export const createPlaylist = async (req, res) => {
  try {
    const { name, description } = req.body;

    // Limit to 50 playlists per user
    const { count } = await supabaseAdmin
      .from("playlists")
      .select("*", { count: "exact", head: true })
      .eq("user_id", req.user.id);

    if (count >= 50) {
      return res.status(400).json({ error: "Maximum 50 playlists allowed" });
    }

    const { data, error } = await supabaseAdmin.from("playlists").insert({
      user_id: req.user.id,
      name,
      description,
    }).select().single();

    if (error) throw error;
    res.status(201).json({ playlist: data });
  } catch (err) {
    console.error("Create playlist error:", err);
    res.status(500).json({ error: "Failed to create playlist" });
  }
};

// DELETE /api/library/playlists/:id
export const deletePlaylist = async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabaseAdmin
      .from("playlists")
      .delete()
      .eq("id", id)
      .eq("user_id", req.user.id);

    if (error) throw error;
    res.json({ message: "Playlist deleted!" });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete playlist" });
  }
};

// GET /api/library/playlists/:id/songs
export const getPlaylistSongs = async (req, res) => {
  try {
    const { id } = req.params;
    const { data, error } = await supabaseAdmin
      .from("playlist_songs")
      .select("*")
      .eq("playlist_id", id)
      .order("position", { ascending: true });

    if (error) throw error;
    res.json({ songs: data });
  } catch (err) {
    res.status(500).json({ error: "Failed to get playlist songs" });
  }
};

// POST /api/library/playlists/:id/songs
export const addSongToPlaylist = async (req, res) => {
  try {
    const { id } = req.params;
    const { yt_video_id, title, artist, thumbnail_url, duration_seconds } = req.body;

    // Limit to 500 songs per playlist
    const { count } = await supabaseAdmin
      .from("playlist_songs")
      .select("*", { count: "exact", head: true })
      .eq("playlist_id", id);

    if (count >= 500) {
      return res.status(400).json({ error: "Maximum 500 songs per playlist" });
    }

    const { error } = await supabaseAdmin.from("playlist_songs").insert({
      playlist_id: id,
      yt_video_id,
      title,
      artist,
      thumbnail_url,
      duration_seconds,
      position: count + 1,
    });

    if (error) throw error;
    res.json({ message: "Song added to playlist!" });
  } catch (err) {
    res.status(500).json({ error: "Failed to add song to playlist" });
  }
};

// DELETE /api/library/playlists/:id/songs/:videoId
export const removeSongFromPlaylist = async (req, res) => {
  try {
    const { id, videoId } = req.params;
    const { error } = await supabaseAdmin
      .from("playlist_songs")
      .delete()
      .eq("playlist_id", id)
      .eq("yt_video_id", videoId);

    if (error) throw error;
    res.json({ message: "Song removed from playlist!" });
  } catch (err) {
    res.status(500).json({ error: "Failed to remove song from playlist" });
  }
};

// ── History ───────────────────────────────────────────────────

// POST /api/library/history
export const addToHistory = async (req, res) => {
  try {
    const { yt_video_id, title, artist, thumbnail_url } = req.body;

    await supabaseAdmin.from("listening_history").insert({
      user_id: req.user.id,
      yt_video_id,
      title,
      artist,
      thumbnail_url,
    });

    // Keep only last 100 history items
    const { data } = await supabaseAdmin
      .from("listening_history")
      .select("id")
      .eq("user_id", req.user.id)
      .order("played_at", { ascending: false });

    if (data?.length > 100) {
      const toDelete = data.slice(100).map(r => r.id);
      await supabaseAdmin.from("listening_history").delete().in("id", toDelete);
    }

    res.json({ message: "Added to history" });
  } catch (err) {
    res.status(500).json({ error: "Failed to add to history" });
  }
};

// GET /api/library/history
export const getHistory = async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from("listening_history")
      .select("*")
      .eq("user_id", req.user.id)
      .order("played_at", { ascending: false })
      .limit(50);

    if (error) throw error;
    res.json({ history: data });
  } catch (err) {
    res.status(500).json({ error: "Failed to get history" });
  }
};