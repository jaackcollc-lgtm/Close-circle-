import { AuthProvider } from "@/context/AuthContext";
import { SocketProvider } from "@/context/SocketContext";
import { loadStripe } from "@stripe/stripe-js";
import { Elements } from "@stripe/react-stripe-js";
import { Toaster } from "react-hot-toast";
import "@/styles/globals.css";

// Only initialize Stripe when a publishable key is configured —
// loadStripe("") throws and pollutes every page with an error otherwise.
// Elements accepts a null stripe prop and mounts its children normally.
const STRIPE_KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
const stripePromise = STRIPE_KEY
  ? loadStripe(STRIPE_KEY).catch(() => null)
  : null;

export default function App({ Component, pageProps }) {
  return (
    <AuthProvider>
      <SocketProvider>
        <Elements stripe={stripePromise}>
          <Component {...pageProps} />
          <Toaster
            position="top-center"
            toastOptions={{
              duration: 3500,
              style: { borderRadius: "12px", fontFamily: "Inter, sans-serif", fontSize: "14px" },
              success: { style: { background: "#1BAEB6", color: "#fff" } },
              error:   { style: { background: "#ef4444", color: "#fff" } },
            }}
          />
        </Elements>
      </SocketProvider>
    </AuthProvider>
  );
}
