import { Loader2 } from "lucide-react";

export function Spinner({ size = 20, className = "" }) {
  return <Loader2 size={size} className={`animate-spin text-[#1BAEB6] ${className}`} />;
}

export function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="flex flex-col items-center gap-3">
        <Spinner size={32} />
        <p className="text-gray-500 text-sm">Loading...</p>
      </div>
    </div>
  );
}

export function Avatar({ src, name = "?", size = 40, className = "" }) {
  const initials = name?.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase() || "?";
  const colors = ["bg-teal-500", "bg-purple-500", "bg-orange-500", "bg-rose-500", "bg-indigo-500"];
  const color = colors[(name?.charCodeAt(0) || 0) % colors.length];

  if (src && (src.startsWith("data:") || src.startsWith("http"))) {
    return (
      <img
        src={src}
        alt={name}
        className={`rounded-full object-cover flex-shrink-0 ${className}`}
        style={{ width: size, height: size }}
        onError={(e) => { e.target.style.display = "none"; }}
      />
    );
  }

  return (
    <div
      className={`${color} rounded-full flex items-center justify-center flex-shrink-0 text-white font-semibold ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.35 }}
    >
      {initials}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      {Icon && (
        <div className="w-16 h-16 rounded-2xl bg-[#e6f7f8] flex items-center justify-center mb-4">
          <Icon size={28} className="text-[#1BAEB6]" />
        </div>
      )}
      <h3 className="font-semibold text-gray-900 mb-1">{title}</h3>
      {description && <p className="text-gray-500 text-sm mb-6 max-w-xs">{description}</p>}
      {action}
    </div>
  );
}

export function Badge({ children, color = "gray" }) {
  const styles = {
    gray:  "bg-gray-100 text-gray-700",
    green: "bg-green-100 text-green-700",
    teal:  "bg-[#e6f7f8] text-[#1BAEB6]",
    red:   "bg-red-100 text-red-700",
    amber: "bg-amber-100 text-amber-700",
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${styles[color] || styles.gray}`}>
      {children}
    </span>
  );
}

export function Modal({ open, onClose, title, children }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center px-4 pb-4 sm:pb-0">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-md p-6 z-10">
        {title && <h2 className="text-lg font-semibold text-gray-900 mb-4">{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export function Input({ label, error, ...props }) {
  return (
    <div className="w-full">
      {label && <label className="block text-sm font-medium text-gray-700 mb-1.5">{label}</label>}
      <input className={`input ${error ? "border-red-400 focus:ring-red-400" : ""}`} {...props} />
      {error && <p className="text-red-500 text-xs mt-1">{error}</p>}
    </div>
  );
}

export function Card({ children, className = "", onClick }) {
  return (
    <div
      className={`card p-4 ${onClick ? "cursor-pointer hover:shadow-md active:scale-[0.99] transition-all" : ""} ${className}`}
      onClick={onClick}
    >
      {children}
    </div>
  );
}
