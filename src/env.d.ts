declare namespace App {
  interface Locals {
    /** Contenido editable de site_content, leído una sola vez por petición (ver lib/content.ts). */
    siteContent?: Promise<Record<string, string>>;
  }
}
