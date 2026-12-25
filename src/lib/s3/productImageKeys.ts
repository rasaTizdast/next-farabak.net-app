export const PRODUCT_IMAGES_FOLDER = "productImages";
export const PRODUCT_IMAGES_BY_ID_FOLDER = "_products";

export function sanitizeProductImageSlug(value: string) {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function sanitizeLegacyProductMediaSlug(value: string) {
  return value
    .trim()
    .replace(/[^\p{L}\p{N}._-]+/gu, "-")
    .replace(/^[.-]+|[.-]+$/g, "");
}

export function productImageOwnerPrefix(productId: number) {
  return `${PRODUCT_IMAGES_FOLDER}/${PRODUCT_IMAGES_BY_ID_FOLDER}/${productId}/`;
}

export function productImageObjectKey(
  productId: number,
  slug: string,
  imageType: "banner" | "mini",
  contentType: string
) {
  const extension = contentType.split("/")[1];
  const sanitizedSlug = sanitizeProductImageSlug(slug);
  return `${productImageOwnerPrefix(productId)}${sanitizedSlug}-${imageType}.${extension}`;
}

export function productImageStorageKey(storedPath: string) {
  return `${PRODUCT_IMAGES_FOLDER}/${storedPath.replace(/^\/?productImages\//, "").replace(/^\//, "")}`;
}
