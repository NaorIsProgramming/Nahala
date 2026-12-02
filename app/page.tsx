import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { getSession } from "@/lib/session";

export default async function Home(): Promise<ReactNode> {
  const session = await getSession();
  redirect(session ? "/app" : "/sign-in");
}
