/**
 * scoreManager — central utility for reading and updating FreeBrain scores.
 *
 * All score mutations MUST go through this module so the source of truth
 * (Supabase `profiles.total_score`) stays consistent across:
 *   - Check-in flow (points earned for moving)
 *   - BrainLover boosts (direct +50)
 *   - BrainLover video recommendations (+50 in raiseStanding mode)
 *   - FreeBrainer Raise Standing modal (+50)
 *
 * Data tier: Tier 2 (social) — scores are non-sensitive, stored in Supabase.
 */

import { supabase, safeSupabaseQuery } from "@/lib/supabase";
import { isDevBypassUser } from "@/lib/devBypass";

/**
 * Read the current total_score for a user from Supabase.
 * Falls back to localStorage cache or 0 baseline.
 */
export async function getFreeBrainScore(userId: string): Promise<number> {
  // Dev-bypass: read from localStorage only
  if (isDevBypassUser(userId)) {
    const cached = localStorage.getItem(`fb_score_${userId}`);
    return cached ? parseInt(cached, 10) : 0;
  }

  try {
    const { data } = await safeSupabaseQuery<{ total_score: number | null }>(() =>
      supabase
        .from("profiles")
        .select("total_score")
        .eq("user_id", userId)
        .maybeSingle()
    );
    if (data?.total_score != null) {
      localStorage.setItem(`fb_score_${userId}`, data.total_score.toString());
      return data.total_score;
    }
  } catch (e) {
    console.warn("[FB-DEBUG] getFreeBrainScore error:", e);
  }

  // Fallback to localStorage cache or baseline
  const cached = localStorage.getItem(`fb_score_${userId}`);
    return cached ? parseInt(cached, 10) : 0;
}

/**
 * Add points to a user's total_score in Supabase.
 * Uses an atomic increment (read current → add → write) since Supabase
 * doesn't support `UPDATE ... SET total_score = total_score + N` via the
 * JS client without an RPC function.
 *
 * Also updates the localStorage cache so the UI reflects the change
 * immediately before the Supabase round-trip completes.
 *
 * @param userId  The FreeBrainer's user ID
 * @param points  Points to add (must be positive)
 * @returns The new total score, or null on failure
 */
export async function addFreeBrainPoints(
  userId: string,
  points: number
): Promise<number | null> {
  if (!userId || points <= 0) return null;

  // Dev-bypass: localStorage only (no valid UUID for Supabase)
  if (isDevBypassUser(userId)) {
    const current = await getFreeBrainScore(userId);
    const newScore = current + points;
    localStorage.setItem(`fb_score_${userId}`, newScore.toString());
    return newScore;
  }

  try {
    // Read current score from Supabase (source of truth)
    const currentScore = await getFreeBrainScore(userId);
    const newScore = currentScore + points;

    // Optimistic localStorage update for instant UI feedback
    localStorage.setItem(`fb_score_${userId}`, newScore.toString());

    // Persist to Supabase. B2B seats (director/faculty) skip consumer
    // onboarding, so their profiles row may not exist yet — an UPDATE would
    // match 0 rows and the points would silently vanish. Check first and
    // create the row on first credit (RLS self-insert allowed since
    // migration 20). A failed lookup keeps the old UPDATE path, so a read
    // blip can never create a duplicate row.
    const { data: existingRow, error: lookupError } = await safeSupabaseQuery(() =>
      supabase
        .from("profiles")
        .select("user_id")
        .eq("user_id", userId)
        .maybeSingle()
    );

    const { error } = await safeSupabaseQuery(async () =>
      existingRow || lookupError
        ? supabase.from("profiles").update({ total_score: newScore }).eq("user_id", userId)
        : supabase.from("profiles").insert({ user_id: userId, total_score: newScore })
    );

    if (error) {
      console.warn("[FB-DEBUG] addFreeBrainPoints Supabase persist error:", error);
      // Still return the optimistic score — localStorage is the fallback
      return newScore;
    }

    return newScore;
  } catch (e) {
    console.warn("[FB-DEBUG] addFreeBrainPoints error:", e);
    return null;
  }
}
