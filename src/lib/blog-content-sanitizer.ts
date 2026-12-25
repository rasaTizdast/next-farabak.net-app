import { BLOG_HTML_SANITIZER_CONFIG } from "@/lib/blog-content-sanitizer-config";

export async function sanitizeBlogMarkup(html: string): Promise<string> {
  "use cache";

  const { default: DOMPurify } = await import("isomorphic-dompurify");

  return DOMPurify.sanitize(html, BLOG_HTML_SANITIZER_CONFIG);
}
