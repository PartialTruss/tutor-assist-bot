import { AppwriteException, Client, Databases, type Models } from "node-appwrite";
import { env } from "../config/env.js";

const ATTRIBUTES = ["studentName", "calendar", "month", "day", "birthYear", "notes"] as const;

let databases: Databases | null = null;

export function appwriteDatabases(): Databases {
  if (!databases) {
    const client = new Client()
      .setEndpoint(env.appwrite.endpoint)
      .setProject(env.appwrite.projectId)
      .setKey(env.appwrite.apiKey);
    databases = new Databases(client);
  }
  return databases;
}

export function isNotFound(error: unknown): boolean {
  return error instanceof AppwriteException && error.code === 404;
}

/** Create the birthday collection and its attributes when they are missing. */
export async function ensureBirthdayCollection(): Promise<void> {
  const db = appwriteDatabases();
  const { databaseId, birthdaysCollectionId } = env.appwrite;

  try {
    await db.get({ databaseId });
  } catch (error) {
    if (isNotFound(error)) {
      throw new Error(
        `Appwrite database "${databaseId}" was not found. Check APPWRITE_DATABASE_ID.`,
      );
    }
    throw error;
  }

  let collection: Models.Collection;
  try {
    collection = await db.getCollection(databaseId, birthdaysCollectionId);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    console.log(`[appwrite] Creating collection ${birthdaysCollectionId}`);
    collection = await db.createCollection(
      databaseId,
      birthdaysCollectionId,
      "Student birthdays",
      [],
      false,
      true,
    );
  }

  const existing = new Set(collection.attributes.map((attribute) => attribute.key));
  if (!existing.has("studentName")) {
    await db.createStringAttribute(databaseId, birthdaysCollectionId, "studentName", 128, true);
  }
  if (!existing.has("calendar")) {
    await db.createEnumAttribute(
      databaseId,
      birthdaysCollectionId,
      "calendar",
      ["shamsi", "gregorian"],
      true,
    );
  }
  if (!existing.has("month")) {
    await db.createIntegerAttribute(databaseId, birthdaysCollectionId, "month", true, 1, 12);
  }
  if (!existing.has("day")) {
    await db.createIntegerAttribute(databaseId, birthdaysCollectionId, "day", true, 1, 31);
  }
  if (!existing.has("birthYear")) {
    await db.createIntegerAttribute(databaseId, birthdaysCollectionId, "birthYear", false, 1300, 2100);
  }
  if (!existing.has("notes")) {
    await db.createStringAttribute(databaseId, birthdaysCollectionId, "notes", 2000, false);
  }

  await waitUntilAttributesReady(db, databaseId, birthdaysCollectionId);
}

async function waitUntilAttributesReady(
  db: Databases,
  databaseId: string,
  collectionId: string,
): Promise<void> {
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    const collection = await db.getCollection(databaseId, collectionId);
    const keys = new Set(collection.attributes.map((attribute) => attribute.key));
    const ready = ATTRIBUTES.every((key) => keys.has(key)) &&
      collection.attributes.every((attribute) => attribute.status === "available");
    if (ready) return;
    const failed = collection.attributes.find((attribute) => attribute.status === "failed");
    if (failed) {
      throw new Error(`Appwrite attribute "${failed.key}" failed: ${failed.error}`);
    }
    await sleep(500);
  }
  throw new Error("Appwrite is still preparing birthday attributes. Start the bot again in a few seconds.");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
