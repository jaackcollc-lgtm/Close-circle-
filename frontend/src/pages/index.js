import { useEffect } from "react";
import { useRouter } from "next/router";
import { useAuth } from "@/context/AuthContext";
import { PageLoader } from "@/components/ui";

export default function Root() {
  const { isAuthenticated, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading) {
      router.replace(isAuthenticated ? "/home" : "/auth/login");
    }
  }, [loading, isAuthenticated, router]);

  return <PageLoader />;
}
