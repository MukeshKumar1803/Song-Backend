import express from "express";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";
import { apiLimiter } from "./middleware/rateLimiter.js";
import authRoutes from "./routes/auth.js";
import libraryRoutes from "./routes/library.js";
import saavnRoutes from "./routes/saavn.js";

dotenv.config();

const app = express();
app.set("trust proxy", 1);
const PORT = process.env.PORT || 3001;

// ── Security Headers ─────────────────────────────────────────
// Enforce HTTPS in production (Render sets X-Forwarded-Proto)
app.use((req, res, next) => {
  if (
    process.env.NODE_ENV === "production" &&
    req.headers["x-forwarded-proto"] !== "https"
  ) {
    return res.redirect(301, `https://${req.headers.host}${req.url}`);
  }
  next();
});

app.use(
  helmet({
    // HSTS – tell browsers to always use HTTPS for 2 years
    hsts: {
      maxAge: 63072000,        // 2 years in seconds
      includeSubDomains: true,
      preload: true,
    },
    // Clickjacking protection
    frameguard: { action: "deny" },
    // Prevent MIME-type sniffing
    noSniff: true,
    // Privacy-safe referrer
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    // Disable outdated XSS header (per OWASP recommendation)
    xssFilter: false,
    // Content-Security-Policy for the API (no HTML pages served here)
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
  })
);

// ── Permissions-Policy (not covered by Helmet) ────────────────
app.use((req, res, next) => {
  res.setHeader(
    "Permissions-Policy",
    "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()"
  );
  next();
});


// ── CORS ─────────────────────────────────────────────────────
app.use(cors({
  origin: [
    "http://localhost:5173",
    "https://song-frontend.pages.dev",
  ],
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));

// ── Body Parser ───────────────────────────────────────────────
app.use(express.json({ limit: "10kb" })); // Limit payload size

// ── Global Rate Limiter ───────────────────────────────────────
app.use("/api", apiLimiter);

// ── Routes ────────────────────────────────────────────────────
app.use("/api/auth", authRoutes);
app.use("/api/library", libraryRoutes);
app.use("/api/saavn", saavnRoutes);

// ── Health Check ──────────────────────────────────────────────
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// ── 404 Handler ───────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: "Route not found" });
});

// ── Global Error Handler ──────────────────────────────────────
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ error: "Something went wrong" });
});

// ── Start Server ──────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`🎵 GrooveBox backend running on port ${PORT}`);
});