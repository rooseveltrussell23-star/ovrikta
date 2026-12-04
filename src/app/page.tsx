import { redirect } from "next/navigation";
import { getSessionContext } from "@/server/auth/session";

export const instant = false;

export default async function Home() {
  const ctx = await getSessionContext();
  redirect(ctx ? "/dashboard" : "/login");
}
