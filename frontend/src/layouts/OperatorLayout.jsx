import { useState } from "react";
import OperatorSidebar from "../components/layout/OperatorSidebar";
import Navbar from "../components/layout/Navbar";

export default function OperatorLayout({ children }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-gray-50">
      <OperatorSidebar
        isOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />

      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 bg-black/40 z-30"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <div className="flex-1 flex flex-col min-w-0 relative z-0">
        <Navbar onToggleSidebar={() => setMobileOpen((s) => !s)} />

        <main className="flex-1 p-4 md:p-6 overflow-auto">{children}</main>
      </div>
    </div>
  );
}
