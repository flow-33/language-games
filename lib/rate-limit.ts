// Small in-memory limiter for sign-in and account emails. The app runs as one server process,
// so memory is enough; counters reset on restart, which only makes limits looser.

type Bucket = { hits: number[] };
const buckets = new Map<string, Bucket>();

export type Limit = { key: string; max: number; windowMs: number };

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

function prune(b: Bucket, windowMs: number, now: number) {
  b.hits = b.hits.filter((t) => now - t < windowMs);
}

/** Seconds until the caller may try again, or 0 if every limit has room. Does not record a hit. */
export function retryAfter(limits: Limit[]): number {
  const now = Date.now();
  let wait = 0;
  for (const l of limits) {
    const b = buckets.get(l.key);
    if (!b) continue;
    prune(b, l.windowMs, now);
    if (b.hits.length >= l.max) {
      wait = Math.max(wait, Math.ceil((b.hits[0] + l.windowMs - now) / 1000));
    }
  }
  return wait;
}

export function hit(limits: Limit[]) {
  const now = Date.now();
  for (const l of limits) {
    const b = buckets.get(l.key) ?? { hits: [] };
    prune(b, l.windowMs, now);
    b.hits.push(now);
    buckets.set(l.key, b);
  }
  if (buckets.size > 10_000) {
    for (const [k, b] of Array.from(buckets)) if (b.hits.length === 0) buckets.delete(k);
  }
}

export function reset(keys: string[]) {
  for (const k of keys) buckets.delete(k);
}

export function tooMany(seconds: number) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return new Response(
    JSON.stringify({ error: `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` }),
    { status: 429, headers: { "Content-Type": "application/json", "Retry-After": String(seconds) } }
  );
}

const MIN = 60 * 1000;

/** Failed sign-ins: 5 per email per 15 minutes, 30 per IP per 15 minutes. */
export function loginLimits(req: Request, email: string): Limit[] {
  return [
    { key: `login:email:${email}`, max: 5, windowMs: 15 * MIN },
    { key: `login:ip:${clientIp(req)}`, max: 30, windowMs: 15 * MIN },
  ];
}

/** Account emails (reset, verify) and sign-ups: 3 per email per hour, 20 per IP per hour. */
export function emailLimits(req: Request, kind: string, email?: string): Limit[] {
  const l: Limit[] = [{ key: `${kind}:ip:${clientIp(req)}`, max: 20, windowMs: 60 * MIN }];
  if (email) l.push({ key: `${kind}:email:${email}`, max: 3, windowMs: 60 * MIN });
  return l;
}
