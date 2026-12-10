import { useState, useRef } from "react";
import { storage } from "@/lib/storage";
import { useRouter } from "next/router";
import { ArrowLeft, Smartphone } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { Spinner } from "@/components/ui";
import toast from "react-hot-toast";

export default function OTPPage() {
  const [digits, setDigits]       = useState(Array(6).fill(""));
  const [loading, setLoading]     = useState(false);
  const [resending, setResending] = useState(false);
  const refs = useRef([]);
  const { verifyOtp } = useAuth();
  const router = useRouter();

  const handleChange = (val, i) => {
    if (!/^\d*$/.test(val)) return;
    const next = [...digits];
    next[i] = val.slice(-1);
    setDigits(next);
    if (val && i < 5) refs.current[i + 1]?.focus();
  };

  const handleKeyDown = (e, i) => {
    if (e.key === "Backspace") {
      const next = [...digits];
      if (next[i]) { next[i] = ""; setDigits(next); }
      else if (i > 0) { refs.current[i - 1]?.focus(); }
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    const next = Array(6).fill("");
    pasted.split("").forEach((c, i) => { next[i] = c; });
    setDigits(next);
    refs.current[Math.min(pasted.length, 5)]?.focus();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const code = digits.join("");
    if (code.length < 6) { toast.error("Enter all 6 digits"); return; }
    setLoading(true);
    try {
      const token = await verifyOtp(code);
      // After OTP, go to Stripe onboarding
      const res = await api.createOnboardingLink();
      const url = res.data?.url || res.url;
      if (url) window.location.href = url;
      else router.push("/home");
    } catch (err) {
      toast.error(err.message || "Invalid code. Please try again.");
      setDigits(Array(6).fill(""));
      refs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    const phone = storage.get("pendingPhone");
    if (!phone) { toast.error("Phone not found. Please sign up again."); return; }
    setResending(true);
    try {
      await api.resendOtp({ phone });
      toast.success("New code sent to your phone!");
    } catch (err) {
      toast.error(err.message || "Failed to resend. Try again.");
    } finally {
      setResending(false);
    }
  };

  const phone = typeof window !== "undefined" ? storage.get("pendingPhone") : "";
  const maskedPhone = phone ? `${phone.slice(0, -4).replace(/\d/g, "•")}${phone.slice(-4)}` : "your phone";

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-white px-6">
      <div className="w-full max-w-sm">
        <button onClick={() => router.back()} className="flex items-center gap-2 text-gray-500 mb-8 hover:text-gray-700">
          <ArrowLeft size={18} /> Back
        </button>

        <div className="text-center mb-8">
          <div className="inline-flex w-14 h-14 rounded-2xl bg-[#e6f7f8] items-center justify-center mb-4">
            <Smartphone size={28} className="text-[#1BAEB6]" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Check your phone</h1>
          <p className="text-gray-500 mt-2 text-sm">
            We sent a 6-digit code via SMS to{" "}
            <span className="font-medium text-gray-700">{maskedPhone}</span>
          </p>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="flex gap-2 justify-center mb-6" onPaste={handlePaste}>
            {digits.map((d, i) => (
              <input
                key={i}
                ref={el => refs.current[i] = el}
                type="text" inputMode="numeric" maxLength={1}
                value={d}
                onChange={e => handleChange(e.target.value, i)}
                onKeyDown={e => handleKeyDown(e, i)}
                className={`w-12 h-14 text-center text-xl font-bold border-2 rounded-xl outline-none transition-all
                  ${d ? "border-[#1BAEB6] bg-[#e6f7f8] text-[#1BAEB6]" : "border-gray-200 bg-gray-50 text-gray-900"}
                  focus:border-[#1BAEB6] focus:bg-[#e6f7f8]`}
              />
            ))}
          </div>

          <button type="submit" className="btn-primary" disabled={loading || digits.join("").length < 6}>
            {loading ? <Spinner size={18} className="text-white" /> : null}
            {loading ? "Verifying..." : "Verify & continue"}
          </button>
        </form>

        <p className="text-center text-sm text-gray-500 mt-6">
          Didn't receive it?{" "}
          <button onClick={resend} disabled={resending}
            className="text-[#1BAEB6] font-medium hover:underline disabled:opacity-50">
            {resending ? "Sending..." : "Resend code"}
          </button>
        </p>
      </div>
    </div>
  );
}
