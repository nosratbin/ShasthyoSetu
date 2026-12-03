"use client";
import { useRouter } from "next/navigation";
import { ExpandingArrowButton } from "@/components/motion/expanding-arrow-button";
import { cn } from "@/lib/utils";

/** beUI Expanding Arrow Button used as a navigation call to action. */
export function CtaButton({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  const router = useRouter();
  return (
    <ExpandingArrowButton
      onClick={() => router.push(href)}
      onMouseEnter={() => router.prefetch(href)}
      className={cn("h-12 min-w-0 rounded-xl p-1.5", className)}
      accentClassName="rounded-lg"
      labelClassName="ml-14 mr-4 text-[15px] font-bold tracking-wide uppercase"
    >
      {children}
    </ExpandingArrowButton>
  );
}
