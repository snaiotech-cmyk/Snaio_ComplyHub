import { PRODUCT } from "@/lib/format";
import { ForgotForm } from "../otp-forms";

export const metadata = { title: "Forgot password" };

export default function ForgotPage() {
  return (
    <div className="auth"><div className="box">
      <div className="logo">{PRODUCT}</div>
      <h3 style={{ textAlign: "center" }}>Forgot password</h3>
      <p className="small muted" style={{ textAlign: "center" }}>We email a 6-digit code to set a new password.</p>
      <ForgotForm />
    </div></div>
  );
}
