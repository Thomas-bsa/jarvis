import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32, deflateRawSync } from "node:zlib";
import { cut, extracts } from "@/core/extracts";
import { readOffice } from "@/core/office";
import { Archive } from "@/core/zip";

/** A small archive, as any office suite would write it. */
function pack(files: Record<string, string>): ArrayBuffer {
  const parts: Buffer[] = [];
  const index: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const [path, raw] = [Buffer.from(name), Buffer.from(text)];
    const packed = name === "mimetype" ? raw : deflateRawSync(raw);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    const fields = (b: Buffer, o: number) => {
      b.writeUInt16LE(packed === raw ? 0 : 8, o);
      b.writeUInt32LE(crc32(raw), o + 6);
      b.writeUInt32LE(packed.length, o + 10);
      b.writeUInt32LE(raw.length, o + 14);
      b.writeUInt16LE(path.length, o + 18);
    };
    fields(head, 8);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    fields(entry, 10);
    entry.writeUInt32LE(at, 42);
    index.push(entry, path);
    parts.push(head, path, packed);
    at += 30 + path.length + packed.length;
  }
  const table = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(table.length, 12);
  end.writeUInt32LE(at, 16);
  const all = Buffer.concat([...parts, table, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.byteLength) as ArrayBuffer;
}

const p = (text: string, style = "") => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}</w:pPr><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

test("Word : titres, listes, tableaux, et rien d'autre", async () => {
  const cell = (t: string) => `<w:tc><w:tcPr/>${p(t)}</w:tc>`;
  const r = await readOffice(
    pack({
      "word/document.xml": `<w:document><w:body>${p("Le bail", "Titre1")}${p("Loyer : 850&#160;€ &amp; charges")}<w:p/><w:p><w:pPr><w:numPr/></w:pPr><w:r><w:t>une cave</w:t></w:r></w:p><w:tbl><w:tr>${cell("Poste")}${cell("Montant")}</w:tr><w:tr>${cell("Eau")}${cell("30")}</w:tr></w:tbl>${p("Fin")}</w:body></w:document>`,
    })
  );
  assert.equal(r?.kind, "texte");
  assert.equal(r?.text, "## Le bail\n\nLoyer : 850 € & charges\n\n- une cave\n\nPoste | Montant\nEau | 30\n\nFin");
});

test("Excel : les dates redeviennent des dates, les colonnes gardent leur place", async () => {
  const r = await readOffice(
    pack({
      "xl/workbook.xml": `<workbook><sheets><sheet name="Mars &amp; avril" sheetId="1" r:id="rId2"/></sheets></workbook>`,
      "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId2" Type="x" Target="worksheets/sheet1.xml"/></Relationships>`,
      "xl/sharedStrings.xml": `<sst><si><t>Quoi</t></si><si><r><t>Cour</t></r><r><t>ses</t></r></si></sst>`,
      "xl/styles.xml": `<styleSheet><numFmts><numFmt numFmtId="170" formatCode="dd/mm/yyyy"/></numFmts><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="170"/><xf numFmtId="4"/></cellXfs></styleSheet>`,
      "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Prix</t></is></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" s="1" t="n"><v>46095</v></c><c r="C2" s="2"><v>54.300000000000004</v></c><c r="D2" t="b"><v>1</v></c></row></sheetData></worksheet>`,
    })
  );
  assert.equal(r?.kind, "tableur");
  assert.equal(r?.text, "## Feuille Mars & avril\nQuoi |  | Prix\nCourses | 2026-03-14 | 54.3 | vrai");
});

test("PowerPoint : l'ordre de la présentation, pas celui des fichiers", async () => {
  const slide = (t: string) => `<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`;
  const r = await readOffice(
    pack({
      "ppt/presentation.xml": `<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId9"/><p:sldId id="257" r:id="rId3"/></p:sldIdLst></p:presentation>`,
      "ppt/_rels/presentation.xml.rels": `<Relationships><Relationship Id="rId3" Target="slides/slide1.xml"/><Relationship Id="rId9" Target="slides/slide2.xml"/></Relationships>`,
      "ppt/slides/slide1.xml": slide("Ensuite"),
      "ppt/slides/slide2.xml": slide("D'abord"),
    })
  );
  assert.equal(r?.text, "## Diapositive 1\nD'abord\n\n## Diapositive 2\nEnsuite");
  assert.equal(r?.pages, 2);
});

test("archives abîmées ou étrangères", async () => {
  await assert.rejects(readOffice(new TextEncoder().encode("ceci n'est pas une archive").buffer as ArrayBuffer), /abîmé/);
  assert.equal(await readOffice(pack({ "photo.txt": "rien" })), null);
  const good = pack({ "a.xml": "<a>été</a>" });
  assert.equal(await new Archive(good).text("a.xml"), "<a>été</a>");
  assert.equal(await new Archive(good).text("absent.xml"), null);
});

test("dans un long document, les pages qui parlent de la question", () => {
  const page = (n: number, more = "") => `[page ${n}]\n${"La production avance normalement cette année, sans rien de particulier. ".repeat(18)}${more}`;
  const text = Array.from({ length: 60 }, (_, i) => page(i + 1, i === 41 ? "\nLe budget de la mission Orion est de 4,2 millions." : "")).join("\n");
  const got = extracts(text, "Quel est le budget d'Orion ?", 9000);
  assert.ok(got.length <= 9600, String(got.length));
  assert.match(got, /\[page 42\]/);
  assert.match(got, /4,2 millions/);
  assert.match(got, /^\[page 1\]/);
  assert.match(got, /\(…\)/);
  assert.equal(extracts("court", "?", 100), "court");
  assert.equal(cut("x".repeat(10000)).every((c) => c.text.length <= 2100), true);
  assert.ok(extracts(text, "zzz", 6000).length > 2000);
});
