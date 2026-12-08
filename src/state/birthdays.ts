import { readFile } from "node:fs/promises";
import path from "node:path";
import { ID, Query, type Models } from "node-appwrite";
import type { BirthdayCalendar, NewStudentBirthday, StudentBirthday } from "../calendar/types.js";
import { env } from "../config/env.js";
import { appwriteDatabases, ensureBirthdayCollection } from "../db/appwrite.js";

interface BirthdayDocument extends Models.Document {
  studentName?: string;
  calendar?: string;
  month?: number;
  day?: number;
  birthYear?: number | null;
  notes?: string | null;
}

const birthdays: StudentBirthday[] = [];

export async function loadBirthdays(): Promise<void> {
  await ensureBirthdayCollection();
  const remote = await fetchAll();
  const imported = await importLegacyFile(remote);
  birthdays.length = 0;
  birthdays.push(...remote);
  console.log(
    `[birthday] Loaded ${birthdays.length} birthday(s) from Appwrite${
      imported > 0 ? ` (${imported} imported from the local file)` : ""
    }`,
  );
}

export function listBirthdays(): StudentBirthday[] {
  return birthdays.map((birthday) => ({ ...birthday }));
}

export function getBirthday(id: string): StudentBirthday | undefined {
  const found = birthdays.find((birthday) => birthday.id === id);
  return found ? { ...found } : undefined;
}

export async function createBirthday(input: NewStudentBirthday): Promise<StudentBirthday> {
  const birthday = await insertBirthday(input);
  birthdays.push(birthday);
  return { ...birthday };
}

export async function updateBirthday(
  id: string,
  patch: Partial<NewStudentBirthday>,
): Promise<StudentBirthday | null> {
  const current = birthdays.find((birthday) => birthday.id === id);
  if (!current) return null;
  const next: NewStudentBirthday = {
    studentName: patch.studentName ?? current.studentName,
    calendar: patch.calendar ?? current.calendar,
    month: patch.month ?? current.month,
    day: patch.day ?? current.day,
    birthYear: patch.birthYear ?? current.birthYear,
    notes: patch.notes === undefined ? current.notes : patch.notes,
  };
  const doc = await appwriteDatabases().updateDocument<BirthdayDocument>(
    env.appwrite.databaseId,
    env.appwrite.birthdaysCollectionId,
    id,
    toData(next),
  );
  const birthday = fromDocument(doc);
  if (!birthday) return null;
  const index = birthdays.findIndex((item) => item.id === id);
  if (index !== -1) birthdays[index] = birthday;
  return { ...birthday };
}

export async function deleteBirthday(id: string): Promise<boolean> {
  const index = birthdays.findIndex((birthday) => birthday.id === id);
  if (index === -1) return false;
  await appwriteDatabases().deleteDocument(
    env.appwrite.databaseId,
    env.appwrite.birthdaysCollectionId,
    id,
  );
  birthdays.splice(index, 1);
  return true;
}

async function insertBirthday(input: NewStudentBirthday): Promise<StudentBirthday> {
  const doc = await appwriteDatabases().createDocument<BirthdayDocument>(
    env.appwrite.databaseId,
    env.appwrite.birthdaysCollectionId,
    ID.unique(),
    toData(input),
  );
  const birthday = fromDocument(doc);
  if (!birthday) throw new Error("Appwrite returned a birthday document that could not be read");
  return birthday;
}

async function fetchAll(): Promise<StudentBirthday[]> {
  const db = appwriteDatabases();
  const found: StudentBirthday[] = [];
  let offset = 0;
  for (;;) {
    const page = await db.listDocuments<BirthdayDocument>(
      env.appwrite.databaseId,
      env.appwrite.birthdaysCollectionId,
      [Query.limit(100), Query.offset(offset)],
      undefined,
      false,
      0,
    );
    for (const doc of page.documents) {
      const birthday = fromDocument(doc);
      if (birthday) found.push(birthday);
    }
    if (page.documents.length < 100) break;
    offset += page.documents.length;
  }
  return found;
}

function toData(input: NewStudentBirthday): Record<string, string | number> {
  const data: Record<string, string | number> = {
    studentName: input.studentName.trim(),
    calendar: input.calendar,
    month: input.month,
    day: input.day,
  };
  if (input.birthYear !== undefined) data.birthYear = input.birthYear;
  const notes = input.notes?.trim();
  if (notes) data.notes = notes;
  return data;
}

function fromDocument(doc: BirthdayDocument): StudentBirthday | null {
  if (typeof doc.studentName !== "string" || !doc.studentName.trim()) return null;
  if (doc.calendar !== "shamsi" && doc.calendar !== "gregorian") return null;
  if (typeof doc.month !== "number" || typeof doc.day !== "number") return null;
  const birthday: StudentBirthday = {
    id: doc.$id,
    studentName: doc.studentName.trim(),
    calendar: doc.calendar,
    month: doc.month,
    day: doc.day,
    createdAt: new Date(doc.$createdAt),
  };
  if (typeof doc.birthYear === "number") birthday.birthYear = doc.birthYear;
  if (typeof doc.notes === "string" && doc.notes.trim()) birthday.notes = doc.notes.trim();
  return birthday;
}

function sameBirthday(left: StudentBirthday, right: NewStudentBirthday): boolean {
  return (
    left.studentName.toLowerCase() === right.studentName.toLowerCase() &&
    left.calendar === right.calendar &&
    left.month === right.month &&
    left.day === right.day &&
    left.birthYear === right.birthYear
  );
}

async function importLegacyFile(existing: StudentBirthday[]): Promise<number> {
  const file = path.resolve(process.cwd(), "data", "birthdays.json");
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch {
    return 0;
  }
  if (!raw.trim()) return 0;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    console.error("[birthday] Skipped data/birthdays.json because it is not valid JSON");
    return 0;
  }
  if (!Array.isArray(parsed)) return 0;

  let imported = 0;
  for (const entry of parsed) {
    const legacy = parseLegacy(entry);
    if (!legacy || existing.some((birthday) => sameBirthday(birthday, legacy))) continue;
    existing.push(await insertBirthday(legacy));
    imported += 1;
  }
  if (imported > 0) console.log(`[birthday] Imported ${imported} birthday(s) from data/birthdays.json`);
  return imported;
}

function parseLegacy(value: unknown): NewStudentBirthday | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<StudentBirthday>;
  if (typeof record.studentName !== "string") return null;
  if (record.calendar !== "shamsi" && record.calendar !== "gregorian") return null;
  if (typeof record.month !== "number" || typeof record.day !== "number") return null;
  const birthday: NewStudentBirthday = {
    studentName: record.studentName,
    calendar: record.calendar as BirthdayCalendar,
    month: record.month,
    day: record.day,
  };
  if (typeof record.birthYear === "number") birthday.birthYear = record.birthYear;
  if (typeof record.notes === "string") birthday.notes = record.notes;
  return birthday;
}
