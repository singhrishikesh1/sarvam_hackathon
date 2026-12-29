/** Split text at sentence boundaries, then spaces, keeping every chunk <= maxChars. */
export function chunkText(text: string, maxChars: number): string[] {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const units = clean.split(/(?<=[.!?।])\s+|\n+/).filter((unit) => unit.trim().length > 0);
  const chunks: string[] = [];
  let current = "";

  const flush = () => {
    if (current.trim()) chunks.push(current.trim());
    current = "";
  };

  for (const unit of units) {
    if (unit.length > maxChars) {
      flush();
      let buffer = "";
      for (const word of unit.split(/\s+/)) {
        if (word.length > maxChars) {
          if (buffer) {
            chunks.push(buffer);
            buffer = "";
          }
          for (let i = 0; i < word.length; i += maxChars) chunks.push(word.slice(i, i + maxChars));
          continue;
        }
        if (`${buffer} ${word}`.trim().length > maxChars) {
          if (buffer) chunks.push(buffer);
          buffer = word;
        } else {
          buffer = `${buffer} ${word}`.trim();
        }
      }
      if (buffer) chunks.push(buffer);
      continue;
    }

    if (`${current} ${unit}`.trim().length > maxChars) {
      flush();
      current = unit;
    } else {
      current = `${current} ${unit}`.trim();
    }
  }
  flush();
  return chunks;
}

export function estimateSpeechSeconds(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(3, Math.ceil(words / 2.2));
}
