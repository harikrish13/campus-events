/**
 * User-supplied link rule (FR-40, M1-11): https, a real host name (letters, digits,
 * hyphens, at least one dot), optional port, then a path/query/fragment — and nothing
 * that could hide another host (no "user@host" userinfo, no backslashes, no spaces).
 * The SAME text is used in the database CHECKs on host_applications.proof_url
 * (migration 4) and events.meeting_url (migration 6); unit tests compare them.
 */
export const HTTPS_URL_PATTERN = String.raw`^https://[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(:[0-9]{1,5})?([/?#]\S*)?$`;
