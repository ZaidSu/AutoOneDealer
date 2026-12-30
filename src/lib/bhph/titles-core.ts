// Paper titles: the 8 folders, reading the import file, and small rules. No database here, so it can be tested alone.
import { parseCsv } from "./csv.ts";

export const FOLDERS = [
  { n: 1, name: "On a website", help: "For sale on AutoOne, Dallas Motors, or both" },
  { n: 2, name: "Not listed yet", help: "Title in hand, car not on a website yet" },
  { n: 3, name: "Sold", help: "Sold. Check that the transfer is finished" },
  { n: 4, name: "Need full VIN", help: "Only the last digits are known" },
  { n: 5, name: "Cowboys", help: "Kept apart" },
  { n: 6, name: "Paul's cars", help: "Keep apart from Auto One's" },
  { n: 7, name: "Junk or trash", help: "Check each note first" },
  { n: 8, name: "In-house finance", help: "Sold and financed by Auto One" },
] as const;
export const folderName = (n: number) => FOLDERS.find((f) => f.n === n)?.name ?? `Folder ${n}`;
export const IN_HOUSE_FOLDER = 8;
export const SOLD_FOLDER = 3;
/** A title out for longer than this many days shows up as "still out". */
export const OUT_TOO_LONG_DAYS = 7;

export const cleanEnding = (v: unknown) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(-6);
export const fullVinOrNull = (v: unknown) => {
  const s = String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(s) ? s : null;
};

export type TitleImportRow = { folder: number; vinEnding: string; year: number | null; make: string | null; model: string | null; vin: string | null; state: string | null; stockNumber: string | null; note: string | null };

export function parseTitlesCsv(text: string): { rows: TitleImportRow[]; errors: string[] } {
  const table = parseCsv(text);
  const errors: string[] = [];
  if (table.length < 2) return { rows: [], errors: ["The file is empty. Pick the titles CSV."] };
  const head = table[0].map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const iFolder = col("folder"), iEnd = col("vin ending"), iYear = col("year"), iMake = col("make"), iModel = col("model"), iVin = col("full vin"), iState = col("state"), iStock = col("stock #", "stock"), iNote = col("note");
  if (iFolder < 0 || iEnd < 0) return { rows: [], errors: ["This doesn't look like the titles file. It needs the columns Folder and VIN ending."] };
  const rows: TitleImportRow[] = [];
  table.slice(1).forEach((r, i) => {
    const line = i + 2;
    const folder = Number(String(r[iFolder] ?? "").trim().match(/^\d/)?.[0]);
    const vin = iVin >= 0 ? fullVinOrNull(r[iVin]) : null;
    const vinEnding = vin ? vin.slice(-6) : cleanEnding(r[iEnd]);
    if (!(folder >= 1 && folder <= 8)) return void errors.push(`Line ${line}: the folder should start with a number from 1 to 8.`);
    if (!vinEnding) return void errors.push(`Line ${line}: no VIN ending.`);
    const year = Number(r[iYear]);
    const txt = (i2: number, max: number) => (i2 >= 0 && String(r[i2] ?? "").trim() ? String(r[i2]).trim().slice(0, max) : null);
    rows.push({ folder, vinEnding, year: year >= 1950 && year <= 2100 ? year : null, make: txt(iMake, 40), model: txt(iModel, 60), vin, state: txt(iState, 30), stockNumber: txt(iStock, 30), note: txt(iNote, 300) });
  });
  return { rows, errors };
}
