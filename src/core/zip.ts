// Opens a ZIP archive, which is what Word, Excel and PowerPoint files are. Works in the
// browser and on the server alike, with nothing but the platform.

/** An archive may claim to be small and unpack to gigabytes. */
const LARGEST = 80_000_000;

export class BadArchive extends Error {}

interface Entry {
  method: number;
  size: number;
  offset: number;
}

export class Archive {
  private bytes: Uint8Array<ArrayBuffer>;
  private view: DataView;
  private entries = new Map<string, Entry>();
  private unpacked = 0;

  constructor(data: ArrayBuffer) {
    this.bytes = new Uint8Array(data);
    this.view = new DataView(data);
    this.index();
  }

  get names(): string[] {
    return [...this.entries.keys()];
  }

  /** The table of contents is at the end of the file. */
  private index() {
    const { view, bytes } = this;
    let end = -1;
    for (let i = bytes.length - 22; i >= 0 && i > bytes.length - 66000; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        end = i;
        break;
      }
    }
    if (end < 0) throw new BadArchive("Ce fichier est abîmé, ou n'est pas ce que son nom annonce.");
    const count = view.getUint16(end + 10, true);
    let at = view.getUint32(end + 16, true);
    const names = new TextDecoder();
    for (let i = 0; i < count && at + 46 <= bytes.length; i++) {
      if (view.getUint32(at, true) !== 0x02014b50) break;
      const [name, extra, comment] = [28, 30, 32].map((x) => view.getUint16(at + x, true));
      const path = names.decode(bytes.subarray(at + 46, at + 46 + name)).replace(/\\/g, "/");
      this.entries.set(path, { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), offset: view.getUint32(at + 42, true) });
      at += 46 + name + extra + comment;
    }
  }

  async text(path: string): Promise<string | null> {
    const entry = this.entries.get(path);
    if (!entry) return null;
    const { view, bytes } = this;
    if (entry.offset + 30 > bytes.length || view.getUint32(entry.offset, true) !== 0x04034b50) throw new BadArchive("Ce fichier est abîmé.");
    const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
    const packed = bytes.subarray(start, start + entry.size);
    if (entry.method === 0) return this.count(new TextDecoder().decode(packed), packed.length);
    if (entry.method !== 8) throw new BadArchive("Ce fichier est protégé par un mot de passe.");
    const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const decoder = new TextDecoder();
    let out = "";
    for (;;) {
      const { done, value } = await reader.read().catch(() => {
        throw new BadArchive("Ce fichier est abîmé.");
      });
      if (done) return out + decoder.decode();
      out += decoder.decode(value, { stream: true });
      this.count(null, value.length);
    }
  }

  private count<T>(value: T, size: number): T {
    this.unpacked += size;
    if (this.unpacked > LARGEST) throw new BadArchive("Ce fichier est trop volumineux une fois ouvert.");
    return value;
  }
}
