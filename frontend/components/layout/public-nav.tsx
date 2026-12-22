import Link from "next/link";
import { BriefcaseBusiness } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "./theme-toggle";

export function PublicNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 whitespace-nowrap text-sm font-bold sm:text-base">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground"><BriefcaseBusiness className="h-4 w-4" /></span>
          AI Job Copilot
        </Link>
        <nav className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex">
          <Link className="transition hover:text-foreground" href="/features">Features</Link>
          <Link className="transition hover:text-foreground" href="/pricing">Pricing</Link>
          <Link className="transition hover:text-foreground" href="/about">About</Link>
          <Link className="transition hover:text-foreground" href="/contact">Contact</Link>
        </nav>
        <div className="flex items-center gap-1 sm:gap-2">
          <ThemeToggle />
          <Link href="/login"><Button variant="ghost" className="px-2 sm:px-4">Login</Button></Link>
          <Link href="/register"><Button className="whitespace-nowrap rounded-lg px-3 sm:px-4">Start free</Button></Link>
        </div>
      </div>
          {/* Phones have no room for the inline links, so they sit in a second row that scrolls if needed. */}
      <nav aria-label="Pages" className="flex gap-6 overflow-x-auto px-4 pb-2.5 text-sm font-medium text-muted-foreground md:hidden">
        <Link href="/features">Features</Link>
        <Link href="/pricing">Pricing</Link>
        <Link href="/about">About</Link>
        <Link href="/contact">Contact</Link>
      </nav>
    </header>
  );
}
