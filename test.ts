interface KindleAnnotation {
  type: "highlight" | "note";
  position: string;
  text?: string;
}

async function parseKindleBinaryProperly(
  filePath: string
): Promise<KindleAnnotation[]> {
  const buffer = await Deno.readFile(filePath);

  console.log("File size:", buffer.length, "bytes");

  // Find text markers as byte sequences
  const highlightMarker = new TextEncoder().encode(
    "annotation.personal.highlight"
  );
  const noteMarker = new TextEncoder().encode("annotation.personal.note");

  const annotations: KindleAnnotation[] = [];
  let offset = 0;

  while (offset < buffer.length) {
    // Find next annotation
    const highlightPos = findInBuffer(buffer, highlightMarker, offset);
    const notePos = findInBuffer(buffer, noteMarker, offset);

    let nextPos = Math.min(
      highlightPos === -1 ? Infinity : highlightPos,
      notePos === -1 ? Infinity : notePos
    );

    if (nextPos === Infinity) break;

    const isNote = nextPos === notePos;
    const markerLength = isNote ? noteMarker.length : highlightMarker.length;

    // Extract the section after the marker
    const sectionStart = nextPos + markerLength;
    const sectionEnd = Math.min(sectionStart + 500, buffer.length);
    const section = buffer.subarray(sectionStart, sectionEnd);

    // Look for position pattern in bytes
    const positionMatch = findPositionInBytes(section);

    if (positionMatch) {
      const annotation: KindleAnnotation = {
        type: isNote ? "note" : "highlight",
        position: positionMatch,
        text: isNote ? extractNoteText(section) : undefined,
      };
      annotations.push(annotation);
    }

    offset = nextPos + markerLength;
  }

  return annotations;
}

function findInBuffer(
  buffer: Uint8Array,
  pattern: Uint8Array,
  startPos: number = 0
): number {
  for (let i = startPos; i <= buffer.length - pattern.length; i++) {
    let found = true;
    for (let j = 0; j < pattern.length; j++) {
      if (buffer[i + j] !== pattern[j]) {
        found = false;
        break;
      }
    }
    if (found) return i;
  }
  return -1;
}

function findPositionInBytes(buffer: Uint8Array): string | null {
  // Convert only small sections to string for regex matching
  const decoder = new TextDecoder("utf-8", { fatal: false });
  const str = decoder.decode(buffer.subarray(0, Math.min(100, buffer.length)));
  const match = str.match(/(\d+):(\d+):(\d+):/);
  return match ? `${match[1]}:${match[2]}:${match[3]}` : null;
}

function extractNoteText(buffer: Uint8Array): string | null {
  // Look for the text delimiter pattern "0￼0"
  const delimiter = new TextEncoder().encode("0￼0");
  const delimiterPos = findInBuffer(buffer, delimiter);

  if (delimiterPos === -1) return null;

  let textStart = delimiterPos + delimiter.length;
  let textEnd = textStart;

  // Find end of text (look for control chars or specific terminators)
  while (textEnd < buffer.length) {
    const byte = buffer[textEnd];
    if (byte === 0xef || byte === 0x00 || byte < 0x20) break;
    textEnd++;
  }

  if (textEnd > textStart) {
    const decoder = new TextDecoder("utf-8", { fatal: false });
    return decoder.decode(buffer.subarray(textStart, textEnd)).trim();
  }

  return null;
}

// Analysis helper
async function analyzeFileStructure(filePath: string): Promise<void> {
  const buffer = await Deno.readFile(filePath);

  console.log("Hex dump (first 200 bytes):");
  const hexString = Array.from(buffer.subarray(0, 10000))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join(" ");
  console.log(hexString);

  console.log("\nText representation (escaped):");
  const decoder = new TextDecoder("utf-8", { fatal: false });
  console.log(JSON.stringify(decoder.decode(buffer.subarray(0, 200))));

  // Find all annotation markers
  const markers = ["annotation.personal.highlight", "annotation.personal.note"];
  for (const marker of markers) {
    const markerBytes = new TextEncoder().encode(marker);
    const positions: number[] = [];
    let pos = 0;
    while ((pos = findInBuffer(buffer, markerBytes, pos)) !== -1) {
      positions.push(pos);
      pos++;
    }
    console.log(`\n${marker} found at positions:`, positions);
  }
}

// Usage example
if (import.meta.main) {
  const filePath = Deno.args[0];
  if (!filePath) {
    console.error("Usage: deno run --allow-read script.ts <path-to-mpb1-file>");
    Deno.exit(1);
  }

  try {
    console.log("Analyzing file structure...");
    await analyzeFileStructure(filePath);

    console.log("\n\nExtracting annotations...");
    const annotations = await parseKindleBinaryProperly(filePath);

    console.log("\nFound annotations:");
    console.log(JSON.stringify(annotations, null, 2));
  } catch (error) {
    console.error("Error:", error.message);
  }
}
