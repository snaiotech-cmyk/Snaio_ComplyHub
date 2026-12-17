import { redirect } from "next/navigation";
import { getCurrentUser, homeFor } from "@/lib/auth";

export default async function Home() {
  const u = await getCurrentUser();
  redirect(!u ? "/login" : homeFor(u.role));
}
