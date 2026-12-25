interface BlogArticleContentProps {
  safeHtml: string;
  scopeId: string;
  css?: string;
  className?: string;
}

export function BlogArticleContent({ safeHtml, scopeId, css, className }: BlogArticleContentProps) {
  return (
    <>
      {css ? <style data-blog-content-styles dangerouslySetInnerHTML={{ __html: css }} /> : null}
      <div id={scopeId} className={className} dangerouslySetInnerHTML={{ __html: safeHtml }} />
    </>
  );
}
