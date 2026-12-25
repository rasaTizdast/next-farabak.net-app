"use client";

import { useEffect, useState } from "react";

import { BLOG_HTML_SANITIZER_CONFIG } from "@/lib/blog-content-sanitizer-config";

interface BlogHtmlPreviewProps {
  html: string;
  scopeId: string;
  css?: string;
  className?: string;
}

export function BlogHtmlPreview({ html, scopeId, css, className }: BlogHtmlPreviewProps) {
  const [safeHtml, setSafeHtml] = useState("");

  useEffect(() => {
    let active = true;

    void import("isomorphic-dompurify").then(({ default: DOMPurify }) => {
      if (active) setSafeHtml(DOMPurify.sanitize(html, BLOG_HTML_SANITIZER_CONFIG));
    });

    return () => {
      active = false;
    };
  }, [html]);

  return (
    <>
      {css ? <style data-blog-content-styles dangerouslySetInnerHTML={{ __html: css }} /> : null}
      <div id={scopeId} className={className} dangerouslySetInnerHTML={{ __html: safeHtml }} />
    </>
  );
}
