import { describeComposed, type ComposedDefinition } from "../../gameplay/games/rules/composed-format.js";
import { defaultPointStages, slotPoints } from "../../gameplay/games/rules/points.js";
import { firstHintUsesTilePoints, MAX_QUESTION_TEXT } from "../../gameplay/games/rules/question-content.js";
import { csvLine } from "./csv.js";
import { BUILT_IN_DESCRIPTIONS, BUILT_IN_FORMATS } from "./formats.js";
import { configColumns, fileColumn, IMPORT_COLUMNS, IMPORT_LIMITS, IMPORT_SLOTS, pointsColumn, REQUIRED_COLUMNS, uploadSlots, type FormatChoice } from "./import.js";
import { AUDIO_TYPE, IMAGE_TYPES, LIMITS } from "./inspect.js";
import { ZIP_JUNK, ZIP_LIMITS } from "./zip.js";

const code = (value: string) => `\`${value}\``;
const inline = (value: string) => value.replace(/\s+/g, " ").replace(/[\\`*_\[\]<>]/g, "\\$&");

function formatSection(format: FormatChoice["format"], title: string, description: string, composed?: ComposedDefinition) {
  const settings = configColumns(format);
  const slots = uploadSlots(format, composed);
  const hints = slots.filter((slot) => slot.points);
  const lines = [
    `### ${code(title)}`,
    "",
    description,
    "",
    ...(settings.length
      ? ["Optional settings", "", ...settings.map((setting) => `- ${code(setting.column)}. ${setting.help}`), "", "Media files"]
      : ["This format has no settings columns."]),
    "",
  ];

  for (const slot of slots) {
    const original = slot.derive && slots.find((candidate) => candidate.role === slot.derive?.from);
    const prep = original ? ` Prepare this rendition from ${code(fileColumn(original))}.` : "";
    const points = slot.points ? ` Fill ${code(pointsColumn(slot))} with positive whole-number points whenever this file is supplied.` : "";
    lines.push(`- ${code(fileColumn(slot))} (${slot.required === true ? "required" : "optional"} ${slot.kind}). ${slot.label.replace(/ \(optional\)$/, "")}.${prep}${points}`);
  }
  if (hints.length) {
    const start = firstHintUsesTilePoints(format) ? "at the tile value" : "below the tile value";
    lines.push("", `Fill hints in the order shown. Start hint points ${start} and decrease them strictly at each successive hint.`);
  }
  if (format === "IMAGE_CLUES") lines.push("", `Use ${hints.filter((slot) => slot.required).length} to ${hints.length} clue cards with no gaps. Each revealed card replaces the main picture or previous card. Include any visual context and earlier clues players still need on each card.`);
  if (format === "AUDIO_REVERSE") lines.push("", "The forward answer clip has no upload column. When enabled, the game reuses `source_file` on reveal.");
  return lines.join("\n").trimEnd();
}

function workedExample() {
  const [blur1, blur2, blur3] = defaultPointStages(slotPoints(IMPORT_SLOTS[1]));
  const [, clue1, clue2] = defaultPointStages(slotPoints(IMPORT_SLOTS[3]));
  const questions: Record<string, string | number>[] = [
    { format: "STANDARD", prompt_ar: "ما هي عاصمة مصر؟", answer_ar: "القاهرة", prompt_franco: "Eh 3asmet Masr?", answer_franco: "El Qahera" },
    {
      format: "IMAGE_BLUR", prompt_ar: "المعلم ده اسمه إيه؟", answer_ar: "برج القاهرة",
      answer_file: "cairo-tower.png",
      hint0_file: "cairo-tower-blur-1.png", hint0_points: blur1,
      hint1_file: "cairo-tower-blur-2.png", hint1_points: blur2,
      hint2_file: "cairo-tower-blur-3.png", hint2_points: blur3,
    },
    { format: "AUDIO_GUESS", prompt_ar: "الآلة الموسيقية اللي بتسمعها دي إيه؟", answer_ar: "العود", audio_file: "oud.mp3" },
    {
      format: "IMAGE_CLUES", prompt_ar: "خمن المكان من الصورة والتلميحات", answer_ar: "أهرامات الجيزة",
      prompt_file: "giza-stones.png",
      hint0_file: "giza-clue-1.png", hint0_points: clue1,
      hint1_file: "giza-clue-2.png", hint1_points: clue2,
    },
    { format: "STANDARD", prompt_ar: "نهر النيل بيصب في أنهي بحر؟", answer_ar: "البحر المتوسط" },
    { format: "STANDARD", prompt_ar: "في أنهي مدينة اتبنى قصر المنتزه؟", answer_ar: "الإسكندرية", answer_franco: "Eskendereya, Masr" },
  ];
  const rows = questions.map<Record<string, string | number | undefined>>((question, index) => ({ pack: "Egypt sample", slot: IMPORT_SLOTS[index], ...question }));
  const csv = [csvLine(IMPORT_COLUMNS), ...rows.map((row) => csvLine(IMPORT_COLUMNS.map((column) => String(row[column] ?? ""))))].join("\n");
  const files = new Set(rows.flatMap((row) => IMPORT_COLUMNS.filter((column) => column.endsWith("_file") && row[column]).map((column) => row[column])));
  return { csv, files: ["pack.csv", ...files].join("\n") };
}

export function buildImportBrief(composedFormats: ComposedDefinition[], categoryName: string | undefined, mediaEnabled: boolean) {
  const slots = `${IMPORT_SLOTS[0]}–${IMPORT_SLOTS.at(-1)}`;
  const points = IMPORT_SLOTS.map((slot) => `${slot} = ${slotPoints(slot)}`).join(", ");
  const formats = [
    ...BUILT_IN_FORMATS.map((format) => formatSection(format, format, BUILT_IN_DESCRIPTIONS[format])),
    ...composedFormats.map((composed) => {
      const warning = Object.hasOwn(BUILT_IN_DESCRIPTIONS, composed.code.toUpperCase())
        ? " The importer reserves this code for a built-in format. Choose another format."
        : "";
      return formatSection("COMPOSED", composed.code, `${inline(composed.nameEn)} (website only — not shown to mobile players). ${describeComposed(composed)}${warning}`, composed);
    }),
  ];
  const { csv, files } = workedExample();
  return {
    filename: "sahsah-pack-brief.md",
    markdown: `# Sahsah AI authoring brief

## Purpose and output

Author Sahsah trivia packs and produce their finished media. Deliver one ZIP with a single \`pack.csv\` and every media file it references. Put all files at the ZIP root or together in one top-level folder.${categoryName ? ` Target category is **${inline(categoryName)}**.` : ""}

- In CSV cells, use bare filenames of up to ${IMPORT_LIMITS.fileName} characters. Match case and extensions exactly. Include only referenced files. Keep slashes, backslashes and \`..\` out of media filenames.
- The importer ignores ${[code(ZIP_JUNK.folder), code(`${ZIP_JUNK.prefix}*`), ...ZIP_JUNK.names.map(code)].join(", ")}.
- The importer refuses path traversal, absolute paths, backslash paths, nested folders, symlinks, encrypted entries and duplicate file names.

## Pack rules

- Write exactly ${IMPORT_SLOTS.length} questions per pack, one for each slot ${slots}. Formats can vary within a pack.
- Tile points by slot are ${points}. The slot determines the tile value.
- Supply Arabic question and answer text in \`prompt_ar\` and \`answer_ar\`. Optional \`prompt_franco\` and \`answer_franco\` use Franco-Arabic, Egyptian Arabic written with Latin letters and numerals and read left to right.
- Each question and answer text cell can be up to ${MAX_QUESTION_TEXT} characters. Format-specific text settings have their own limits below.

## CSV rules

- Use comma-separated UTF-8 with a header on the first row. LF and CRLF line endings work. Use the column names below in this order, or omit columns as long as you keep ${REQUIRED_COLUMNS.map(code).join(", ")} and every column needed by your chosen formats. Include each column once.
- Give each pack a distinct nonempty \`pack\` label of up to ${IMPORT_LIMITS.packLabel} characters. Repeat the same label on all its rows. Labels are matched exactly after trimming surrounding whitespace.
- Give each row the same number of cells as the header. Leave cells for other formats and unused optional values empty. Quote any cell containing a comma, double quote or line break. Double each literal double quote inside a quoted cell.

\`\`\`csv
${csvLine(IMPORT_COLUMNS)}
\`\`\`

## Formats

Put the format code in \`format\`. Supply finished files for each required media slot. Sahsah displays the assets you provide.

${formats.join("\n\n")}

## Media and ZIP limits

- Images use ${Object.keys(IMAGE_TYPES).join(", ")}. Each image can be up to ${LIMITS.imageBytes} bytes. Width and height must each be ${LIMITS.minSide}–${LIMITS.maxSide} pixels.
- Audio uses ${AUDIO_TYPE}, at least ${LIMITS.minAudioFrames} frames, up to ${LIMITS.audioMs / 1000} seconds and ${LIMITS.audioBytes} bytes per clip. The importer reads the file's bytes to determine its type.
- ZIP limits are ${ZIP_LIMITS.zipBytes} bytes compressed, ${ZIP_LIMITS.entries} entries, ${ZIP_LIMITS.entryBytes} bytes per uncompressed entry and ${ZIP_LIMITS.totalBytes} bytes total uncompressed. Keep \`pack.csv\` within ${ZIP_LIMITS.csvBytes} bytes.
- Use at most ${IMPORT_LIMITS.rows} question rows (${Math.floor(IMPORT_LIMITS.rows / IMPORT_SLOTS.length)} packs) per ZIP.${mediaEnabled ? "" : " This Import page currently has no file storage. Use text-only questions and omit all media until storage is available."}

## Worked example

\`pack.csv\`

\`\`\`csv
${csv}
\`\`\`

ZIP file list

\`\`\`text
${files}
\`\`\`

Use a Cairo Tower photo for the original and progressively clearer versions for the numbered blur files. Record an oud clip. For Giza, show a close-up of stone blocks, then reveal a clue about the Giza Plateau followed by a clue about the three royal tombs.

## Before zipping

- Check the Arabic text and answers, pack labels and one row per slot.
- Check CSV quoting, column counts, required cells and points for each supplied hint file.
- Check that each media file opens, matches the slot's kind and order, and stays within its limits.
- Check the ZIP layout, exact filenames and size. Deliver the ZIP so staff can run Check ZIP before importing.
`,
  };
}
