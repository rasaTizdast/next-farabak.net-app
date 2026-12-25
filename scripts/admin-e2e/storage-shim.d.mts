export function startStorageShim(options: {
  upstreamUrl: string;
  appOrigin: string;
  bucket: string;
}): Promise<{ origin: string; close(): Promise<void> }>;
