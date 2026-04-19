const rateLimit = require("express-rate-limit");

// Skip rate limiting entirely during tests
const skip = () => process.env.NODE_ENV === "test";

/**
 * Strict limiter for auth endpoints to slow brute-force attempts.
 * 10 requests per 15 minutes per IP.
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skip,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests from this IP, please try again after 15 minutes.",
  },
});

/**
 * General API limiter — generous enough for normal use.
 * 200 requests per minute per IP.
 */
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 200,
  skip,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests, please slow down.",
  },
});

module.exports = { apiLimiter, authLimiter };