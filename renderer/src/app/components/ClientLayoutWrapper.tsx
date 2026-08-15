"use client";

import React from "react";
import { usePathname } from "next/navigation";
import Sidebar from "./Sidebar";
import DBInitializer from "./DBInitializer";
import { DarkModeProvider } from "./DarkModeContext";

export default function ClientLayoutWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isWelcome = pathname === "/" || pathname === "" || pathname.startsWith("/login");

  // Windows focus fix: native alert()/confirm() dialogs leave the renderer without
  // OS input focus, so text fields stop responding until the window is re-focused
  // via the taskbar. Patch the dialogs once so that, as soon as one closes, we ask
  // the main process to restore focus to the web contents.
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const fixFocus = () => {
      try {
        (window as any).ipc?.send?.("fix-input-focus");
      } catch {}
    };
    const w = window as any;
    if (!w.__dialogsPatched) {
      const origAlert = window.alert.bind(window);
      const origConfirm = window.confirm.bind(window);
      window.alert = (msg?: any) => {
        origAlert(msg);
        fixFocus();
      };
      window.confirm = (msg?: any) => {
        const result = origConfirm(msg);
        fixFocus();
        return result;
      };
      w.__dialogsPatched = true;
    }
  }, []);

  // Also restore input focus whenever the active tab (route) changes.
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const t = setTimeout(() => {
      try {
        (window as any).ipc?.send?.("fix-input-focus");
      } catch {}
    }, 60);
    return () => clearTimeout(t);
  }, [pathname]);

  return (
    <DarkModeProvider>
      <div className={`flex h-screen ${isWelcome ? 'bg-black text-white' : ''}`}>
        {!isWelcome && <Sidebar />}
        <main className={`flex-1 overflow-y-auto ${isWelcome ? 'min-h-screen p-0 flex items-center justify-center' : 'bg-gray-50 dark:bg-gray-900'}`}>
          {!isWelcome && <DBInitializer />}
          {children}
        </main>
      </div>
    </DarkModeProvider>
  );
}
