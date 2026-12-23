import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthorizationError } from "@/db/scoped";

export function handleApiError(err: unknown) {
  if (err instanceof AuthorizationError) {
    return NextResponse.json({ error: err.message }, { status: err.statusCode });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: "البيانات المدخلة غير صحيحة",
        details: err.errors.map((e) => `${e.path.join(".")}: ${e.message}`),
      },
      { status: 400 }
    );
  }
  const message = err instanceof Error ? err.message : "حدث خطأ غير متوقع";
  return NextResponse.json({ error: message }, { status: 400 });
}
