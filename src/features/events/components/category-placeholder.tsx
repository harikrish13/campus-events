import { Briefcase, CalendarDays, Cpu, GraduationCap, Palette, Trophy, Users, Wrench, type LucideIcon } from "lucide-react";

// ui-design §4.2: cards without a flyer show a category-coloured placeholder with the
// category icon. Decorative (the category is also written as text on the card).

const STYLES: Record<string, { icon: LucideIcon; className: string }> = {
  Academic: { icon: GraduationCap, className: "bg-sky-100 text-sky-900" },
  Career: { icon: Briefcase, className: "bg-amber-100 text-amber-900" },
  Tech: { icon: Cpu, className: "bg-emerald-100 text-emerald-900" },
  Arts: { icon: Palette, className: "bg-fuchsia-100 text-fuchsia-900" },
  Sports: { icon: Trophy, className: "bg-orange-100 text-orange-900" },
  Social: { icon: Users, className: "bg-rose-100 text-rose-900" },
  Workshop: { icon: Wrench, className: "bg-indigo-100 text-indigo-900" },
};

export function CategoryPlaceholder({ category, className = "" }: { category: string; className?: string }) {
  const { icon: Icon, className: colours } = STYLES[category] ?? { icon: CalendarDays, className: "bg-muted text-foreground" };
  return (
    <div aria-hidden className={`flex items-center justify-center rounded-lg ${colours} ${className}`}>
      <Icon className="size-10" />
    </div>
  );
}
