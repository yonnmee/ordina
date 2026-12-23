"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/client";
import { cx } from "./ui";

export function LogoutButton({ className }: { className?: string }) {
  const [leaving, setLeaving] = useState(false);
  return (
    <button
      type="button"
      disabled={leaving}
      onClick={async () => {
        setLeaving(true);
        await api("/api/admin/logout", { method: "POST" }).catch(() => {});
        window.location.href = "/login";
      }}
      className={cx("disabled:opacity-50", className)}
    >
      <LogOut aria-hidden className="h-5 w-5 shrink-0" strokeWidth={1.8} />
      Cerrar sesión
    </button>
  );
}
