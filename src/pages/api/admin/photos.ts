import type { APIRoute } from "astro";
import { put, del } from "@vercel/blob";
import { getDb } from "../../../lib/db";

export const prerender = false;

const MAX_BYTES = 4 * 1024 * 1024;

function blobToken() {
  return import.meta.env.BLOB_READ_WRITE_TOKEN;
}

export const POST: APIRoute = async ({ request, redirect }) => {
  const form = await request.formData();
  const action = String(form.get("action") ?? "");
  const sql = getDb();

  if (action === "upload") {
    const file = form.get("photo");
    const caption = String(form.get("caption") ?? "").trim() || null;

    if (!(file instanceof File) || file.size === 0) {
      return redirect("/admin/fotos?error=missing_file");
    }
    if (!file.type.startsWith("image/")) {
      return redirect("/admin/fotos?error=not_image");
    }
    if (file.size > MAX_BYTES) {
      return redirect("/admin/fotos?error=too_large");
    }

    if (sql) {
      const blob = await put(`fotos/${Date.now()}-${file.name}`, file, {
        access: "public",
        token: blobToken(),
      });

      const [{ next_position }] = (await sql`
        select coalesce(max(position), -1) + 1 as next_position from photos
      `) as Array<{ next_position: number }>;

      await sql`
        insert into photos (url, caption, position)
        values (${blob.url}, ${caption}, ${next_position})
      `;
    }

    return redirect("/admin/fotos?saved=1");
  }

  if (action === "delete") {
    const id = String(form.get("id") ?? "");
    const url = String(form.get("url") ?? "");

    if (sql && id) {
      await sql`delete from photos where id = ${id}`;
      if (url) {
        try {
          await del(url, { token: blobToken() });
        } catch {
          // blob already gone or URL mismatch — the DB row is removed either way
        }
      }
    }

    return redirect("/admin/fotos?saved=1");
  }

  return redirect("/admin/fotos");
};
