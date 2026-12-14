import { createRateLimiter } from "@/lib/rate-limit";

/**
 * Rate limits shared by routes that spend the same budget. Both generate
 * routes call OpenAI, so they count against one limit.
 */

// 5 generations per client per 10 minutes.
export const generateLimit = createRateLimiter(5, 10 * 60 * 1000);

// Re-rendering an edited spec (no model call).
export const rerenderLimit = createRateLimiter(60, 10 * 60 * 1000);

// 3 previews per client per 10 minutes.
export const previewLimit = createRateLimiter(3, 10 * 60 * 1000);

// Downloads are cheap; this only stops loops.
export const downloadLimit = createRateLimiter(60, 10 * 60 * 1000);

// 10 GitHub exports per client per hour.
export const exportLimit = createRateLimiter(10, 60 * 60 * 1000);
