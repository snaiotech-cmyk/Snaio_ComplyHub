import { one, type SP } from "@/components/ui";
import { logoutAction } from "../(auth)/actions";

export const metadata = { title: "No access" };

const WHY: Record<string, string> = {
  plan: "Your company's plan does not include site logins at the moment. Ask your company's Super Admin.",
  nosite: "No site is assigned to your login yet. Ask your company's Super Admin to give you your site.",
  portal: "The employee portal is not switched on for your company, or your login is not linked to your employee record. Ask your HR.",
};

export default async function NoAccess({ searchParams }: { searchParams: SP }) {
  const why = one((await searchParams).why);
  return (
    <div className="auth">
      <div className="card" style={{ maxWidth: 460, margin: "80px auto" }}>
        <h2>You cannot work in the app right now</h2>
        <p>{WHY[why] ?? "Your login cannot open this."}</p>
        <form action={logoutAction}><button className="btn secondary">Sign out</button></form>
      </div>
    </div>
  );
}
