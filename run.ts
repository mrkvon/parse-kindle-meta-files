const note = await Deno.readFile("notes.mbp1");
// for (let i = 0; i < note.length; ++i) console.log(note[i].toString(16));

interface Section {
  data: Uint8Array;
  offset: number;
}

function splitAtSectionMarkers(data: Uint8Array): Section[] {
  const sections: Section[] = [];
  let currentOffset = 0;

  // Find all occurrences of fe 00 00
  for (let i = 0; i <= data.length - 3; i++) {
    // if (data[i] === 254) console.log(i, data[i] === 17);
    if (data[i] === 0xfe && data[i + 1] === 0x00 && data[i + 2] === 0x00) {
      // console.log(i);
      // Found a section marker
      if (i > currentOffset) {
        // Add the section from currentOffset to this marker
        sections.push({
          data: data.subarray(currentOffset, i),
          offset: currentOffset,
        });
      }

      // Move past this marker for next section
      currentOffset = i + 3;
    }
  }

  // Add the final section (from last marker to end of file)
  if (currentOffset < data.length) {
    sections.push({
      data: data.subarray(currentOffset),
      offset: currentOffset,
    });
  }

  return sections;
}

interface ParsedSection {
  key: string;
  data: Uint8Array;
  lengthByte: number;
}

function parseSection(sectionData: Uint8Array): ParsedSection | null {
  if (sectionData.length === 0) {
    return null;
  }

  // First byte is the length
  const lengthByte = sectionData[0];

  // Check if we have enough bytes for the key
  if (sectionData.length < 1 + lengthByte) {
    return null;
  }

  // Extract the key (next lengthByte characters)
  const keyBytes = sectionData.subarray(1, 1 + lengthByte);
  const key = new TextDecoder().decode(keyBytes);

  // Everything after the key is data
  const data = sectionData.subarray(1 + lengthByte);

  return {
    key,
    data,
    lengthByte,
  };
}

// const sections = splitAtSectionMarkers(note);
// const header = sections.shift();
// console.log([...header!.data].map((n) => n.toString(16)).join(" "));
// const parsedSections = sections.map((section) => parseSection(section.data));
// console.log(parsedSections);

// const noteSections = parsedSections.filter(
//   (section) => section!.key === "annotation.personal.note"
// );

interface DataField {
  type: number;
  data: Uint8Array;
  parsed?: any; // We can add specific parsing later
}

function parseDataFields(data: Uint8Array, id?: any): DataField[] {
  const fields: DataField[] = [];
  let offset = 0;

  while (offset < data.length) {
    if (offset >= data.length) break;

    const type = data[offset];
    let fieldSize: number;

    switch (type) {
      case 0x01:
        // Type 01: 5 bytes total
        fieldSize = 5;
        break;

      case 0x02:
        // Type 02: 9 bytes total
        fieldSize = 9;
        break;

      case 0x03: {
        // Type 03: Variable length
        if (offset + 4 > data.length) {
          console.log(
            `Not enough bytes for Type 03 length at offset ${offset}: ${id}`
          );
          return fields;
        }
        const length =
          (data[offset + 1] << 16) | (data[offset + 2] << 8) | data[offset + 3];
        fieldSize = 4 + length;
        break;
      }
      default:
        console.log(
          `Unknown type ${type.toString(
            16
          )} at offset ${offset}, skipping: ${id}`
        );
        offset++;
        continue;
    }

    // Check if we have enough bytes for this field
    if (offset + fieldSize > data.length) {
      console.log(
        `Not enough bytes for field of size ${fieldSize} at offset ${offset}`
      );
      break;
    }

    fields.push({
      type,
      data: data.subarray(offset, offset + fieldSize),
    });

    offset += fieldSize;
  }

  return fields.map((field) => ({
    ...field,
    parsed:
      field.type === 0x03
        ? new TextDecoder().decode(field.data.slice(4)).split(":").pop()
        : // ?.replace(/\s/g, "")!
        field.type === 0x02
        ? uint8ArrayToNumberBigEndian(field.data.slice(3))
        : undefined,
  }));
}

// Usage:
const sections = splitAtSectionMarkers(note);
// console.log(sections.length);
const header = sections.shift();
// console.log(sections.length);
// console.log(header);

const result = sections
  .map((section, i) => {
    // console.log(section.offset);
    return parseSection(section.data);
  })
  .filter((a) => a?.key.startsWith("annotation.personal.note"))
  .map((a, i) => {
    return parseDataFields(a!.data, i);
    // const parsed = parseSection(section.data);
    // if (parsed) {
    //   console.log(`\n=== Section ${i}: "${parsed.key}" ===`);
    //   const dataFields = parseDataFields(parsed.data);
    //   dataFields.forEach((field, j) => {
    //     console.log(
    //       `  Field ${j}: Type ${field.type}, ${field.data.length} bytes`
    //     );
    //     console.log(
    //       `    Data: ${Array.from(field.data)
    //         .map((b) => b.toString(16).padStart(2, "0"))
    //         .join(" ")}`
    //     );
    //     // Quick interpretation
    //     if (field.type === 1) {
    //       const value =
    //         (field.data[1] << 24) |
    //         (field.data[2] << 16) |
    //         (field.data[3] << 8) |
    //         field.data[4];
    //       console.log(`    Value: ${value}`);
    //     } else if (field.type === 3) {
    //       const textData = field.data.subarray(4);
    //       const text = new TextDecoder("utf-8", { fatal: false }).decode(
    //         textData
    //       );
    //       console.log(`    Text: "${text}"`);
    //     }
    //   });
    // }
  });

console.log(result[1]);

function uint8ArrayToNumber(bytes: Uint8Array): number {
  let result = 0;
  for (let i = 0; i < bytes.length; i++) {
    result += bytes[i] * 256 ** i;
  }
  return result;
}

function uint8ArrayToNumberBigEndian(bytes: Uint8Array): number {
  let result = 0;
  for (let i = 0; i < bytes.length; i++) {
    result = result * 256 + bytes[i];
  }
  return result;
}
