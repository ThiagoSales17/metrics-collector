const BUCKET = "shop-assets";
const MAX_BYTES = 3 * 1024 * 1024;
const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif"
};

function storageConfig(): { base: string; key: string } {
  const base = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!base || !key) {
    throw Object.assign(new Error("Upload indisponível: armazenamento Supabase não configurado no servidor."), { status: 503 });
  }
  return { base, key };
}

function sniffImage(bytes: Uint8Array): string | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 6) {
    const head = new TextDecoder().decode(bytes.slice(0, 6));
    if (head === "GIF87a" || head === "GIF89a") return "image/gif";
  }
  if (bytes.length >= 12) {
    const riff = new TextDecoder().decode(bytes.slice(0, 4));
    const webp = new TextDecoder().decode(bytes.slice(8, 12));
    if (riff === "RIFF" && webp === "WEBP") return "image/webp";
  }
  if (bytes.length >= 12) {
    const header = new TextDecoder().decode(bytes.slice(4, Math.min(bytes.length, 64)));
    if (header.startsWith("ftyp") && (header.includes("avif") || header.includes("avis"))) return "image/avif";
  }
  return null;
}

async function ensureBucket(base: string, key: string): Promise<void> {
  const headers = { Authorization: `Bearer ${key}`, apikey: key };
  const check = await fetch(`${base}/storage/v1/bucket/${BUCKET}`, { headers });
  if (check.ok) return;
  const create = await fetch(`${base}/storage/v1/bucket`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      id: BUCKET,
      name: BUCKET,
      public: true,
      file_size_limit: MAX_BYTES,
      allowed_mime_types: Object.keys(MIME_EXT)
    })
  });
  if (!create.ok) {
    const text = await create.text().catch(() => "");
    // Corrida entre duas requisições criando o bucket ao mesmo tempo.
    if (create.status === 409 || /already exists|duplicate/i.test(text)) return;
    throw Object.assign(new Error(`Não foi possível preparar o bucket de imagens (${create.status}).`), { status: 502 });
  }
}

export async function uploadShopImage(req: Request, userId: number, kindInput: string | null) {
  const kind = kindInput === "icon" ? "icon" : "banner";
  const { base, key } = storageConfig();
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw Object.assign(new Error("Envie a imagem como formulário multipart (campo file)."), { status: 400 });
  }
  const file = form.get("file");
  if (!file || typeof file === "string") throw Object.assign(new Error("Selecione uma imagem para enviar."), { status: 400 });
  const buf = new Uint8Array(await file.arrayBuffer());
  if (!buf.length) throw Object.assign(new Error("Arquivo de imagem vazio."), { status: 400 });
  if (buf.length > MAX_BYTES) throw Object.assign(new Error("Imagem muito grande: o limite é 3 MB."), { status: 413 });
  const mime = sniffImage(buf);
  if (!mime || !MIME_EXT[mime]) {
    throw Object.assign(new Error("Formato inválido. Envie PNG, JPG, WebP, GIF ou AVIF."), { status: 400 });
  }
  await ensureBucket(base, key);
  const ext = MIME_EXT[mime];
  const objectPath = `shops/${userId}/${kind}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const upload = await fetch(`${base}/storage/v1/object/${BUCKET}/${objectPath}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      apikey: key,
      "Content-Type": mime,
      "x-upsert": "false",
      "cache-control": "public, max-age=31536000"
    },
    body: buf
  });
  if (!upload.ok) {
    const text = await upload.text().catch(() => "");
    console.error("[uploads] storage:", upload.status, text.slice(0, 300));
    throw Object.assign(new Error(`Falha ao enviar imagem para o armazenamento (${upload.status}).`), { status: 502 });
  }
  return {
    ok: true,
    url: `${base}/storage/v1/object/public/${BUCKET}/${objectPath}`,
    path: objectPath,
    mime,
    size: buf.length
  };
}
