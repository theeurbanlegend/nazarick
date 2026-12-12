import {
  ChartNoAxesColumnIncreasing,
  CirclePlus,
  TicketCheck,
  Gift,
  LayoutDashboard,
  Megaphone,
  ReceiptText,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { DashboardNavKey } from "@/lib/constants";

export const NAV_ICONS: Record<DashboardNavKey, LucideIcon> = {
  overview: LayoutDashboard,
  campaigns: Megaphone,
  customers: Users,
  earn: CirclePlus,
  redeem: TicketCheck,
  transactions: ReceiptText,
  rewards: Gift,
  analytics: ChartNoAxesColumnIncreasing,
  settings: Settings,
};
