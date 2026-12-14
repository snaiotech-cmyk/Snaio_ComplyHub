import { redirect } from "next/navigation";

/** Turns the ticked months (?pid=1&pid=2) into ?periods=1,2 */
export async function GET(req: Request) {
  const ids = new URL(req.url).searchParams.getAll("pid").filter((x) => /^\d+$/.test(x));
  redirect(`/reports${ids.length ? `?periods=${ids.join(",")}` : ""}`);
}
