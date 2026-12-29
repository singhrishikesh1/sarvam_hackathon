/** Copy a Node Buffer into a fresh ArrayBuffer-backed File for multipart uploads. */
export function fileFromBytes(bytes: Buffer, filename: string, contentType: string): File {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy.buffer], filename, { type: contentType });
}
