"use client";

import { Sheet } from "@/components/ui/sheet";
import { SidebarContent } from "./sidebar-content";

export function MobileSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} label="Navigation menu" side="left" className="lg:hidden">
      <SidebarContent onNavigate={onClose} />
    </Sheet>
  );
}
