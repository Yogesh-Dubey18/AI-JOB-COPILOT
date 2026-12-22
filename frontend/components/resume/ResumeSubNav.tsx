"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const STEPS = [
  { href: "/resume/upload", label: "Upload" },
  { href: "/resume/check", label: "Check" },
  { href: "/resume/analyzer", label: "Fix" },
  { href: "/resume/export", label: "Export" }
];

const TOOLS = [
  { href: "/resume/builder", label: "Builder" },
  { href: "/resume/versions", label: "Saved versions" },
  { href: "/compare", label: "Compare resumes" },
  { href: "/compare-job", label: "Compare vs job" },
  { href: "/resume-examples", label: "Examples" },
  { href: "/pdf-export", label: "Other exports" }
];

export function ResumeSubNav() {
  const pathname = usePathname();
  return (
    <div className="mb-6 space-y-3">
      <nav aria-label="Resume steps">
        <ol className="grid grid-cols-4 gap-1 rounded-xl border bg-card p-1.5">
          {STEPS.map((step, index) => {
            const active = pathname === step.href;
            return (
              <li key={step.href}>
                <Link
                  href={step.href}
                  aria-current={active ? "step" : undefined}
                  className={`flex items-center justify-center gap-2 rounded-lg px-2 py-2.5 text-sm font-semibold transition ${active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
                >
                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] ${active ? "bg-white/20" : "border"}`}>{index + 1}</span>
                  {step.label}
                </Link>
              </li>
            );
          })}
        </ol>
      </nav>
      <nav aria-label="More resume tools" className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs font-medium text-muted-foreground">
        {TOOLS.map((tool) => (
          <Link key={tool.href} href={tool.href} className={pathname === tool.href ? "text-primary" : "hover:text-foreground"}>{tool.label}</Link>
        ))}
      </nav>
    </div>
  );
}
