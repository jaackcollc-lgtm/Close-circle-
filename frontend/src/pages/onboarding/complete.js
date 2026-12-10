import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { PageLoader } from "@/components/ui";
import toast from "react-hot-toast";

export default function OnboardingComplete() {
  const { completeOnboarding } = useAuth();
  const [error, setError] = useState(null);

  useEffect(() => {
    completeOnboarding()
      .then(() => toast.success("Welcome to CloseCircle!"))
      .catch(err => {
        console.error(err);
        setError("Setup had an issue. Taking you to the app...");
        setTimeout(() => window.location.href = "/home", 2500);
      });
  }, []);

  if (error) return (
    <div className="min-h-screen flex items-center justify-center bg-white px-6 text-center">
      <div>
        <p className="text-red-500 font-medium mb-2">{error}</p>
        <p className="text-gray-400 text-sm">Redirecting...</p>
      </div>
    </div>
  );

  return <PageLoader />;
}
