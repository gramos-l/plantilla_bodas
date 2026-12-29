import type { APIRoute } from "astro";
import { ADMIN_COOKIE, checkPassword, createSessionToken } from "../../../lib/adminAuth";

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies, redirect }) => {
  const form = await request.formData();
  const password = String(form.get("password") ?? "");

  if (!checkPassword(password)) {
    return redirect("/admin/login?error=1");
  }

  const token = createSessionToken();
  if (!token) {
    return redirect("/admin/login?error=config");
  }

  cookies.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return redirect("/admin");
};
