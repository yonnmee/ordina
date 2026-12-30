"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/client";
import { cx } from "./ui";

export function LogoutButton({ className, label = "Cerrar sesión", labelClassName }: { className?: string; label?: string; labelClassName?: string }) {
  const [leaving, setLeaving] = useState(false);
  return (
    <button
      type="button"
      disabled={leaving}
      onClick={async () => {
        setLeaving(true);
        await api("/api/auth/logout", { method: "POST" }).catch(() => {});
        window.location.href = "/login";
      }}
      className={cx("disabled:opacity-50", className)}
    >
      <LogOut aria-hidden className="h-[18px] w-[18px] shrink-0 text-pos-slate" strokeWidth={1.8} />
      <span className={labelClassName}>{label}</span>
    </button>
  );
}
