import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { Eye, EyeOff, Phone } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { Spinner } from "@/components/ui";
import toast from "react-hot-toast";

export default function SignupPage() {
  const [form, setForm] = useState({ username: "", email: "", phone: "", password: "", confirm: "" });
  const [show, setShow] = useState({ pw: false, cpw: false });
  const [loading, setLoading] = useState(false);
  const { signup } = useAuth();
  const router = useRouter();

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.username || !form.email || !form.phone || !form.password || !form.confirm) {
      toast.error("Please fill in all fields"); return;
    }
    if (form.password !== form.confirm) { toast.error("Passwords don't match"); return; }
    if (form.password.length < 8) { toast.error("Password must be at least 8 characters"); return; }

    setLoading(true);
    try {
      const result = await signup(form.username, form.email, form.password, form.phone);

      if (result.requiresVerification) {
        toast.success("Check your phone for a 6-digit verification code!");
        router.push("/auth/otp");
      } else {
        // No verification needed — go straight to Stripe onboarding
        toast.success("Account created! Setting up your payment profile...");
        try {
          const res = await api.createOnboardingLink();
          const url = res.data?.url || res.url;
          if (url) window.location.href = url;
          else router.push("/home");
        } catch {
          router.push("/home");
        }
      }
    } catch (err) {
      toast.error(err.message || "Signup failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-white px-6 py-12">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="inline-flex w-14 h-14 rounded-2xl bg-[#1BAEB6] items-center justify-center mb-4">
            <span className="text-white font-bold text-xl">CC</span>
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Create your account</h1>
          <p className="text-gray-500 mt-1 text-sm">Join CloseCircle and start saving together</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Full Name</label>
            <input type="text" className="input" placeholder="Albert F"
              value={form.username} onChange={set("username")} required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Email</label>
            <input type="email" className="input" placeholder="you@example.com"
              value={form.email} onChange={set("email")} required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Phone Number</label>
            <div className="relative">
              <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input type="tel" className="input pl-9" placeholder="+12125551234"
                value={form.phone} onChange={set("phone")} required />
            </div>
            <p className="text-xs text-gray-400 mt-1">Include country code — e.g. +1 for US</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Password</label>
            <div className="relative">
              <input type={show.pw ? "text" : "password"} className="input pr-11"
                placeholder="Min. 8 characters" value={form.password} onChange={set("password")} required />
              <button type="button" onClick={() => setShow(s => ({ ...s, pw: !s.pw }))}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                {show.pw ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Confirm Password</label>
            <div className="relative">
              <input type={show.cpw ? "text" : "password"} className="input pr-11"
                placeholder="Repeat password" value={form.confirm} onChange={set("confirm")} required />
              <button type="button" onClick={() => setShow(s => ({ ...s, cpw: !s.cpw }))}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                {show.cpw ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button type="submit" className="btn-primary mt-2" disabled={loading}>
            {loading ? <Spinner size={18} className="text-white" /> : null}
            {loading ? "Creating account..." : "Create account"}
          </button>
        </form>

        <p className="text-center text-sm text-gray-500 mt-6">
          Already have an account?{" "}
          <Link href="/auth/login" className="text-[#1BAEB6] font-medium hover:underline">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
