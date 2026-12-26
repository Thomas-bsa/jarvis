// Is this address on the public internet? Everything else (this machine, a home or company
// network, the hosting provider's own services) is out of bounds.

const inside = (n: number, base: string, bits: number) => {
  const mask = bits ? (~0 << (32 - bits)) >>> 0 : 0;
  return (n & mask) >>> 0 === (toNumber(base) & mask) >>> 0;
};
const toNumber = (ip: string) => ip.split(".").reduce((n, x) => ((n << 8) | Number(x)) >>> 0, 0);

const CLOSED: [string, number][] = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];

/** The eight groups of an IPv6 address, or null. */
function groups(ip: string): number[] | null {
  let text = ip.toLowerCase().replace(/%.*$/, "");
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(text)?.[1];
  if (v4) {
    const n = toNumber(v4);
    text = text.slice(0, -v4.length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const [left, right, more] = text.split("::");
  if (more !== undefined) return null;
  const a = left ? left.split(":") : [];
  const b = right ? right.split(":") : [];
  const gap = right === undefined ? 0 : 8 - a.length - b.length;
  const all = [...a, ...Array<string>(Math.max(0, gap)).fill("0"), ...b].map((x) => parseInt(x, 16));
  return all.length === 8 && all.every((x) => x >= 0 && x <= 0xffff) ? all : null;
}

export function isPublic(ip: string): boolean {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) {
    if (ip.split(".").some((x) => Number(x) > 255)) return false;
    const n = toNumber(ip);
    return !CLOSED.some(([base, bits]) => inside(n, base, bits));
  }
  const g = groups(ip);
  if (!g) return false;
  // An IPv4 address in disguise is judged as what it is.
  const last = `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0)) return isPublic(last);
  if (g[0] === 0x64 && g[1] === 0xff9b) return isPublic(last);
  if (g[0] === 0x2002) return isPublic(`${g[1] >> 8}.${g[1] & 255}.${g[2] >> 8}.${g[2] & 255}`);
  // Only the global range is open, and not its documentation part.
  return (g[0] & 0xe000) === 0x2000 && !(g[0] === 0x2001 && (g[1] === 0xdb8 || g[1] === 0));
}
