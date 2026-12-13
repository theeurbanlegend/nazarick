import {
  Brush,
  CarFront,
  Coffee,
  Scissors,
  Shirt,
  Store,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import type { BusinessCategory } from "@/api/types";

export const CATEGORY_ICONS: Record<BusinessCategory, LucideIcon> = {
  BARBERSHOP: Scissors,
  SALON: Brush,
  CAFE: Coffee,
  RESTAURANT: UtensilsCrossed,
  BOUTIQUE: Shirt,
  CAR_WASH: CarFront,
  OTHER: Store,
};
