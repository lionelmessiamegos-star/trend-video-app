import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { platformRules } from "@/db/schema";

export async function GET() {
  const db = getDb();
  const rules = db.select().from(platformRules).all();
  return NextResponse.json({ rules });
}
