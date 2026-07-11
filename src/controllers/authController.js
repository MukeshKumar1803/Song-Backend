import { supabase, supabaseAdmin } from "../config/supabase.js";

// POST /api/auth/signup
export const signup = async (req, res) => {
  try {
    const { email, password, username } = req.body;

    // Check if username is already taken
    const { data: existingUser } = await supabaseAdmin
      .from("profiles")
      .select("username")
      .eq("username", username)
      .single();

    if (existingUser) {
      return res.status(409).json({ error: "Username already taken" });
    }

    // Create auth user
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { username }, // stored in auth.users metadata
      },
    });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    // Create profile row (trigger in Supabase also does this, but belt + suspenders)
    if (data.user) {
      await supabaseAdmin.from("profiles").upsert({
        id: data.user.id,
        username,
        email,
        created_at: new Date().toISOString(),
      });
    }

    res.status(201).json({
      message: "Account created! Check your email to confirm.",
      user: {
        id: data.user?.id,
        email: data.user?.email,
        username,
      },
    });
  } catch (err) {
    console.error("Signup error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

// POST /api/auth/login
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    // Fetch profile
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("*")
      .eq("id", data.user.id)
      .single();

    res.json({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      user: {
        id: data.user.id,
        email: data.user.email,
        username: profile?.username,
        avatar_url: profile?.avatar_url,
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

// POST /api/auth/logout
export const logout = async (req, res) => {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) return res.status(400).json({ error: error.message });
    res.json({ message: "Logged out successfully" });
  } catch (err) {
    res.status(500).json({ error: "Internal server error" });
  }
};

// POST /api/auth/refresh
export const refresh = async (req, res) => {
  try {
    const { refresh_token } = req.body;
    if (!refresh_token) {
      return res.status(400).json({ error: "Refresh token required" });
    }

    const { data, error } = await supabase.auth.refreshSession({ refresh_token });
    if (error) {
      console.error("Refresh failed:", error.status, error.code, error.message);
      return res.status(401).json({ error: error.message, code: error.code });
    }

    res.json({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
  } catch (err) {
    console.error("Refresh handler crash:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};
// GET /api/auth/me — returns current user profile
export const me = async (req, res) => {
  try {
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("*")
      .eq("id", req.user.id)
      .single();

    res.json({
      id: req.user.id,
      email: req.user.email,
      username: profile?.username,
      avatar_url: profile?.avatar_url,
      created_at: profile?.created_at,
    });
  } catch (err) {
    res.status(500).json({ error: "Internal server error" });
  }
};