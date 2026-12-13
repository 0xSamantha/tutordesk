import { fromNodeHeaders } from "better-auth/node";
import type { Request } from "express";
import { auth } from "../auth";
import { unauthorized } from "./errors";

export async function getSession(request: Request) {
  return auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
  });
}

export async function requireSession(request: Request) {
  const session = await getSession(request);

  if (!session) {
    throw unauthorized();
  }

  return session;
}
