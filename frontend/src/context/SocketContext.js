import { storage } from "@/lib/storage";
import { createContext, useContext, useEffect, useState } from "react";
import { io } from "socket.io-client";
import { useAuth } from "./AuthContext";

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const { user, loading } = useAuth();
  const [socket, setSocket] = useState(null);

  useEffect(() => {
    if (loading || !user) return;
    const token = storage.get("token");
    const url = process.env.NEXT_PUBLIC_API_URL;
    if (!url || !token) return;

    const s = io(url, {
      auth: { token },
      reconnectionAttempts: 5,
      reconnectionDelay: 2000,
      transports: ["websocket", "polling"],
    });

    s.on("connect", () => console.log("[Socket] connected", s.id));
    s.on("disconnect", (reason) => {
      if (!["transport close", "io server disconnect"].includes(reason)) {
        console.log("[Socket] disconnected:", reason);
      }
    });
    s.on("connect_error", (err) => {
      if (!err.message.includes("ERR_CONNECTION_REFUSED") && !err.message.includes("xhr poll error")) {
        console.error("[Socket] error:", err.message);
      }
    });

    setSocket(s);
    return () => { s.disconnect(); setSocket(null); };
  }, [user, loading]);

  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>;
}

export const useSocket = () => useContext(SocketContext);
