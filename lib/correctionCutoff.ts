/**
 * Cutoff for the one-off date-correction email flow. Any
 * collection_schedules row created at or after this instant was booked
 * after the timezone fix shipped, so its confirmation email already had
 * the correct date and no correction is needed.
 *
 * Set just after the last correction batch completed (2026-12-27 18:27 UTC)
 * and before the first confirmed post-fix booking (Amal26#5698 at 18:48 UTC).
 * Adjust only if you discover a stray pre-fix booking that was created later
 * than this value.
 */
export const CORRECTION_CUTOFF_ISO = "2026-12-27T18:30:00Z";
