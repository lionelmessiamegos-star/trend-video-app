import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";

const CalendarCreateSchema = z.object({
  profileId: z.string().min(1),
  ideaId: z.string().optional(),
  title: z.string().min(1).max(160),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  platform: z.string().optional(),
  notes: z.string().max(400).optional(),
  profileSnapshot: z.unknown().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const profileId = new URL(req.url).searchParams.get("profileId") || undefined;
    return NextResponse.json({ items: repo.listCalendarItems(profileId) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const body = await req.json();

    if (Array.isArray(body.items)) {
      const batch = z.array(CalendarCreateSchema).min(1).max(14).parse(body.items);
      const created = batch.map((item) => repo.createCalendarItem(item));
      return NextResponse.json({ items: created }, { status: 201 });
    }

    const data = CalendarCreateSchema.parse(body);
    const created = repo.createCalendarItem(data);
    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
