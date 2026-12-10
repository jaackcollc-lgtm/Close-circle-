import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { ArrowLeft, Smartphone, Eye, EyeOff } from "lucide-react";
import { api } from "@/lib/api";
import { Spinner } from "@/components/ui";
import toast from "react-hot-toast";

// The backend texts a 6-digit reset code to the phone on the account.
export default function ForgotPasswordPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [step, setStep]             = useState("request");
  const [code, setCode]             = useState("");
  const [pw, setPw]                 = useState("");
  const [confirm, setConfirm]       = useState("");
  const [show, setShow]             = useState(false);
  const [loading, setLoading]       = useState(false);

  const isPhone = /^\+?\d[\d\s\-()]{7,}$/.test(identifier.trim());
  const idBody = isPhone ? { phone: identifier.trim() } : { email: identifier.trim() };

  const requestCode = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.forgotPassword(idBody);
    } catch {
      // Same screen either way so this can't be used to probe for accounts
    } finally {
      setLoading(false);
      setStep("reset");
    }
  };

  const resetPassword = async (e) => {
    e.preventDefault();
    if (pw !== confirm) { toast.error("Passwords don't match"); return; }
    if (pw.length < 8)  { toast.error("Password must be at least 8 characters"); return; }
    setLoading(true);
    try {
      await api.resetPasswordWithCode({ ...idBody, code: code.trim(), newPassword: pw });
      toast.success("Password reset! Please sign in.");
      router.push("/auth/login");
    } catch (err) {
      toast.error(err.message || "Invalid or expired code");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-white px-6">
      <div className="w-full max-w-sm">
        <Link href="/auth/login" className="flex items-center gap-2 text-gray-500 mb-8 hover:text-gray-700">
          <ArrowLeft size={18} /> Back to login
        </Link>

        <div className="text-center mb-8">
          <div className="inline-flex w-14 h-14 rounded-2xl bg-[#e6f7f8] items-center justify-center mb-4">
            <Smartphone size={28} className="text-[#1BAEB6]" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">
            {step === "request" ? "Forgot password?" : "Enter your code"}
          </h1>
          <p className="text-gray-500 mt-2 text-sm">
            {step === "request"
              ? "Enter your email or phone number and we'll text a reset code to the phone on your account."
              : "If that account exists, a 6-digit code is on its way by SMS. It expires in 10 minutes."}
          </p>
        </div>

        {step === "request" ? (
          <form onSubmit={requestCode} className="space-y-4">
            <input type="text" className="input" placeholder="you@example.com or +12125551234"
              value={identifier} onChange={e => setIdentifier(e.target.value)} required />
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? <Spinner size={18} className="text-white" /> : null}
              {loading ? "Sending..." : "Send reset code"}
            </button>
          </form>
        ) : (
          <form onSubmit={resetPassword} className="space-y-4">
            <input type="text" inputMode="numeric" maxLength={6} className="input text-center tracking-widest text-lg font-bold"
              placeholder="123456" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} required />
            <div className="relative">
              <input type={show ? "text" : "password"} className="input pr-11"
                placeholder="New password (min. 8 chars)" value={pw}
                onChange={e => setPw(e.target.value)} required />
              <button type="button" onClick={() => setShow(!show)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            <input type="password" className="input" placeholder="Confirm password"
              value={confirm} onChange={e => setConfirm(e.target.value)} required />
            <button type="submit" className="btn-primary" disabled={loading || code.length < 6}>
              {loading ? <Spinner size={18} className="text-white" /> : null}
              {loading ? "Resetting..." : "Reset password"}
            </button>
            <button type="button" onClick={() => { setStep("request"); setCode(""); }} className="btn-ghost w-full justify-center text-sm">
              Didn't get a code? Try again
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
