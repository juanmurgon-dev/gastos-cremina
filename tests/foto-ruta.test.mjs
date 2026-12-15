import test from "node:test";
import assert from "node:assert/strict";
import { blobJpegDesdeDataUrl, rutaDeFoto, rutaNuevaFoto } from "../js/foto-ruta.js";

const ORG = "c0ffee00-0000-4000-8000-000000000000";

test("ruta nueva vive en la carpeta del restaurante", () => {
  const ruta = rutaNuevaFoto(ORG, "2026-12-15", "abc-123");
  assert.equal(ruta, `${ORG}/2026-12-15-abc-123.jpg`);
  assert.equal(ruta.split("/")[0], ORG);
  assert.equal(ruta.split("/").length, 2);
});

test("sin restaurante no se inventa una ruta en la raíz", () => {
  assert.throws(() => rutaNuevaFoto("", "2026-12-15", "abc"), (err) => err.code === "sin-org");
  assert.throws(() => rutaNuevaFoto("cremina", "2026-12-15", "abc"), (err) => err.code === "sin-org");
});

test("la ruta nueva se puede volver a leer como foto_url", () => {
  const ruta = rutaNuevaFoto(ORG.toUpperCase(), "2026-12-15", "id con espacios!");
  assert.equal(rutaDeFoto(ruta), ruta);
  assert.equal(rutaDeFoto(`https://x.supabase.co/storage/v1/object/public/tickets/${ruta}`), ruta);
  assert.equal(rutaDeFoto("2026-08-08-d4e349f9.jpg"), "2026-08-08-d4e349f9.jpg");
});

test("un data URL jpeg se vuelve archivo aunque toBlob haya fallado", () => {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const dataUrl = "data:image/jpeg;base64," + Buffer.from(bytes).toString("base64");
  const blob = blobJpegDesdeDataUrl(dataUrl);
  assert.ok(blob);
  assert.equal(blob.type, "image/jpeg");
  assert.equal(blob.size, 4);
  assert.equal(blobJpegDesdeDataUrl("data:text/plain;base64,YQ=="), null);
  assert.equal(blobJpegDesdeDataUrl(""), null);
});
