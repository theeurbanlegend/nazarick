import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

interface NavItemProps {
  href: string;
  label: string;
  Icon: LucideIcon;
  active: boolean;
  onNavigate?: () => void;
}

export function NavItem({ href, label, Icon, active, onNavigate }: NavItemProps) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
        active
          ? "bg-forest-800 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]"
          : "text-ink-soft hover:bg-forest-50 hover:text-forest-800",
      )}
    >
      <Icon
        className={cn(
          "size-[18px] shrink-0 transition-colors",
          active ? "text-lime-300" : "text-faint group-hover:text-forest-700",
        )}
        aria-hidden="true"
      />
      {label}
    </Link>
  );
}
