import crypto from "node:crypto";

// A small self-hosted captcha: the server draws a distorted code as an SVG and gives back a signed token.
// The answer itself is never sent to the browser. Each token works once and expires after 5 minutes.
const SECRET = crypto.randomBytes(32);
const TTL_MS = 5 * 60 * 1000;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
const CODE_LENGTH = 5;
const used = new Map<string, number>();
const hits = new Map<string, { n: number; reset: number }>();

function sign(payload: string, answer: string): string {
  return crypto.createHmac("sha256", SECRET).update(payload + "." + answer).digest("base64url");
}

function sweep(): void {
  const now = Date.now();
  for (const [k, v] of used) if (v < now) used.delete(k);
  if (hits.size > 2000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function drawSvg(code: string): string {
  const colors = ["#183d36", "#1f5c4d", "#2b4a8a", "#7a3b1d", "#5a2a6e"];
  const parts: string[] = [];
  parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="60" viewBox="0 0 180 60">');
  parts.push('<rect width="180" height="60" fill="#f3f7f4"/>');
  for (let i = 0; i < 6; i++) {
    const c = colors[Math.floor(Math.random() * colors.length)];
    parts.push(
      '<line x1="' + rand(0, 180).toFixed(1) + '" y1="' + rand(0, 60).toFixed(1) +
        '" x2="' + rand(0, 180).toFixed(1) + '" y2="' + rand(0, 60).toFixed(1) +
        '" stroke="' + c + '" stroke-opacity="0.45" stroke-width="' + rand(1, 2.2).toFixed(1) + '"/>'
    );
  }
  for (let i = 0; i < 30; i++) {
    parts.push(
      '<circle cx="' + rand(0, 180).toFixed(1) + '" cy="' + rand(0, 60).toFixed(1) +
        '" r="' + rand(0.8, 1.8).toFixed(1) + '" fill="#183d36" fill-opacity="0.35"/>'
    );
  }
  for (let i = 0; i < code.length; i++) {
    const x = 18 + i * 29 + rand(-3, 3);
    const y = 40 + rand(-4, 4);
    const angle = rand(-24, 24);
    const size = rand(30, 38);
    const c = colors[Math.floor(Math.random() * colors.length)];
    parts.push(
      '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" font-size="' + size.toFixed(0) +
        '" font-family="Verdana, Arial, sans-serif" font-weight="700" fill="' + c +
        '" transform="rotate(' + angle.toFixed(1) + " " + x.toFixed(1) + " " + y.toFixed(1) + ')">' + code[i] + "</text>"
    );
  }
  parts.push('<path d="M0 ' + rand(15, 45).toFixed(0) + " Q 60 " + rand(5, 55).toFixed(0) + " 120 " + rand(15, 45).toFixed(0) +
    " T 180 " + rand(15, 45).toFixed(0) + '" stroke="#183d36" stroke-opacity="0.5" stroke-width="1.6" fill="none"/>');
  parts.push("</svg>");
  return parts.join("");
}

export function newCaptcha(): { token: string; svg: string } {
  sweep();
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[crypto.randomInt(ALPHABET.length)];
  const expires = Date.now() + TTL_MS;
  const nonce = crypto.randomBytes(8).toString("hex");
  const payload = expires + "." + nonce;
  return { token: payload + "." + sign(payload, code), svg: drawSvg(code) };
}

// One try per code: the token is marked as used as soon as it is checked, right or wrong.
export function checkCaptcha(token: unknown, answer: unknown): boolean {
  if (typeof token !== "string" || typeof answer !== "string" || token.length > 200) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expiresText, nonce, sig] = parts;
  const expires = Number(expiresText);
  if (!Number.isFinite(expires) || expires < Date.now() || !/^[a-f0-9]{16}$/.test(nonce)) return false;
  if (used.has(nonce)) return false;
  used.set(nonce, expires);
  const given = answer.toUpperCase().replace(/\s+/g, "");
  const expected = sign(expiresText + "." + nonce, given);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Stops one address from asking for thousands of images.
export function captchaAllowed(ip: string): boolean {
  const now = Date.now();
  const rec = hits.get(ip);
  if (!rec || rec.reset < now) {
    hits.set(ip, { n: 1, reset: now + 10 * 60 * 1000 });
    return true;
  }
  rec.n++;
  return rec.n <= 60;
}
