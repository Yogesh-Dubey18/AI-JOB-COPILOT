import Link from "next/link";
import { ArrowRight, Bot, BriefcaseBusiness, CheckCircle2, FileText, LineChart, MessageSquare, ShieldCheck, Upload, Wrench, BarChart2, type LucideIcon } from "lucide-react";
import { PublicNav } from "@/components/layout/public-nav";
import { Button } from "@/components/ui/button";
import { tagline } from "@/lib/constants";
import { plans } from "@/lib/plans";
import { LiveAtsDemo } from "@/components/landing/live-ats-demo";

const features: Array<[string, LucideIcon, string]> = [
  ["AI Resume Analyzer", FileText, "ATS score, section feedback, recruiter view, and honest improvement steps."],
  ["Daily Job Matching", BriefcaseBusiness, "Curated fresher, remote, internship, and entry-level roles with fit scoring."],
  ["Apply Assistant", MessageSquare, "Cover letters, HR email, LinkedIn, WhatsApp, referral, and salary answers."],
  ["Interview Copilot", Bot, "Round-wise prep, mock answers, scoring, and next-question practice."],
  ["Analytics", LineChart, "Track applications, response rate, interviews, offers, and missing skills."],
  ["Scam Detector", ShieldCheck, "Spot suspicious offers, payment demands, fake HR emails, and risky job posts."]
];

// Fix 3: Unique descriptions for feature comparison cards (no more duplicates)
const featureComparison: Array<{ title: string; description: string }> = [
  {
    title: "Resume AI",
    description: "Analyze ATS gaps, improve keywords, and tailor your resume with review-first AI."
  },
  {
    title: "Job matching",
    description: "Compare jobs against your resume, skills, salary goals, and location preferences."
  },
  {
    title: "Application tracker",
    description: "Track saved jobs, follow-ups, interview stages, and next actions in one place."
  },
  {
    title: "Interview preparation",
    description: "Generate role-specific questions, answers, and preparation plans with AI review."
  },
  {
    title: "Portfolio generator",
    description: "Turn projects and GitHub work into recruiter-friendly portfolio content."
  }
];

// Fix 4: How it works steps with descriptions and icons
const howItWorks: Array<{ step: string; title: string; description: string; Icon: LucideIcon }> = [
  {
    step: "01",
    title: "Upload resume",
    description: "Start with your existing resume or paste your profile details to get a baseline ATS score.",
    Icon: Upload
  },
  {
    step: "02",
    title: "Analyze fit",
    description: "See ATS gaps, missing skills, and job-fit signals compared to real roles in your target area.",
    Icon: BarChart2
  },
  {
    step: "03",
    title: "Generate kit",
    description: "Create tailored resume bullets, cover letter, and outreach messages — all for your review.",
    Icon: Wrench
  },
  {
    step: "04",
    title: "Track progress",
    description: "Save applications, follow up, and prepare for interview stages until you get selected.",
    Icon: CheckCircle2
  }
];

const faqs: Array<[string, string]> = [
  ["Does it auto-apply for me?", "No. Every generated message, cover letter, and application requires your explicit review and confirmation before use. Auto-apply without user control is intentionally disabled."],
  ["Which job boards are connected?", "The platform has provider-ready integrations for LinkedIn, Indeed, Naukri, ZipRecruiter, and Dice. Live data requires approved API credentials configured by the operator. The daily curated feed is always active."],
  ["How accurate is the ATS score?", "The score is a heuristic estimate based on keyword coverage, formatting, and section completeness. It is a useful guide for improvement, not a guarantee of recruiter shortlisting."],
  ["Is it free to use?", "A free tier is available with limited AI credits and daily job matches. Pro and Elite plans offer higher limits. Billing is provider-ready and inactive until Stripe is fully configured."],
  ["What happens to my resume data?", "Your resume is stored in your account and used only for the features you trigger. Enable anonymize mode in the analyzer to redact personal details before any AI provider receives your data."],
  ["Can I use it outside India?", "Yes. While salary defaults are in INR and Indian job boards are prioritised, the platform works for any job market. Filter, search, and apply in any region."]
];

const shell = "mx-auto max-w-7xl px-4 sm:px-6";
const tile = "rounded-2xl border bg-card p-6 transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-soft";

function SectionHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="max-w-2xl">
      <p className="text-sm font-semibold text-primary">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">{title}</h2>
    </div>
  );
}

const previewJobs = [
  ["MERN Stack Developer", "StackNova", "Remote", "88%"],
  ["React Developer", "PixelCraft Labs", "Hybrid", "81%"],
  ["Backend Developer Intern", "ServerSide Co", "Mumbai", "76%"]
];

export default function LandingPage() {
  return (
    <div className="bg-background">
      <PublicNav />

      <section className="relative overflow-hidden bg-[#08110e] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_60%_at_15%_0%,rgba(52,211,153,0.18),transparent_70%),radial-gradient(40%_50%_at_90%_20%,rgba(45,212,191,0.12),transparent_70%)]" />
        <div className={`${shell} relative grid items-center gap-14 py-14 lg:grid-cols-[1.25fr_.75fr] lg:py-20`}>
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-medium text-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
              Private beta · No auto-apply without your review · Review-first AI
            </div>
            <h1 className="mt-5 text-3xl font-bold leading-[1.15] tracking-tight md:text-[2.6rem]">{tagline}</h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-white/70 md:text-lg">Built for freshers, MERN learners, Java developers, interns, remote job seekers, and early-career engineers who want a guided path until selection.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/register"><Button size="lg" className="h-12 rounded-xl bg-emerald-400 px-6 text-[#05150f] hover:bg-emerald-300 hover:opacity-100">Start free — upload resume and see your ATS score <ArrowRight className="h-4 w-4" /></Button></Link>
              <Link href="/features"><Button size="lg" variant="outline" className="h-12 rounded-xl border-white/20 px-6 text-white hover:bg-white/10">Explore features</Button></Link>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 shadow-2xl backdrop-blur">
            <div className="flex items-center justify-between px-1 pb-3">
              <p className="text-sm font-semibold">Job matching preview</p>
              <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-xs text-white/60">Example data</span>
            </div>
            <div className="space-y-2.5">
              {previewJobs.map(([role, company, location, score]) => (
                <div key={role} className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.06] p-4">
                  <div>
                    <p className="font-medium">{role}</p>
                    <p className="text-sm text-white/55">{company} - {location}</p>
                  </div>
                  <span className="rounded-full bg-emerald-400/15 px-2.5 py-1 text-sm font-semibold text-emerald-300">{score}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className={`${shell} py-20`}>
        <SectionHeading eyebrow="Four steps" title="How it works" />
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {howItWorks.map(({ step, title, description, Icon }) => (
            <div key={step} className={tile}>
              <div className="flex items-center justify-between">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10"><Icon className="h-5 w-5 text-primary" /></span>
                <span className="text-sm font-semibold text-muted-foreground/60">{step}</span>
              </div>
              <p className="mt-5 font-semibold">{title}</p>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
            </div>
          ))}
        </div>
      </section>

      <section className={`${shell} pb-20`}>
        <div className="grid items-center gap-10 rounded-3xl border bg-card p-6 md:p-10 lg:grid-cols-2">
          <div>
            <p className="text-sm font-semibold text-primary">Interactive demo preview</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight">Sample resume analysis</h2>
            <p className="mt-3 text-muted-foreground">See what needs fixing before a recruiter does. Try your own resume in the live scanner below.</p>
          </div>
          <div className="rounded-2xl border bg-muted/40 p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold">Full Stack Developer resume</p>
                <p className="text-sm text-muted-foreground">React, Node.js, MongoDB, JWT, deployment</p>
              </div>
              <div className="text-right">
                <p className="text-4xl font-bold text-primary">82</p>
                <p className="text-xs text-muted-foreground">ATS score</p>
              </div>
            </div>
            <div className="mt-5 grid gap-2.5 text-sm sm:grid-cols-2">
              {["Strong MERN keyword coverage", "Missing Docker and AWS", "Add quantified project results", "Keep one-page ATS formatting"].map((item) => (
                <div key={item} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> <span>{item}</span></div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <LiveAtsDemo />

      <section className="border-y bg-muted/40 py-20">
        <div className={shell}>
          <SectionHeading eyebrow="One place" title="Everything in one job-search cockpit" />
          <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {features.map(([title, Icon, text]) => (
              <div key={title} className={tile}>
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10"><Icon className="h-5 w-5 text-primary" /></span>
                <h3 className="mt-5 font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className={`${shell} py-20`}>
        <SectionHeading eyebrow="Our promise" title="Built for honest, review-first AI" />
        <div className="mt-10 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-5">
          {featureComparison.map(({ title, description }) => (
            <div key={title} className="border-t-2 border-primary/30 pt-4">
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y bg-muted/40 py-20">
        <div className={shell}>
          <SectionHeading eyebrow="Pricing" title="Plans with clear limits" />
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {plans.map((plan) => (
              <div key={plan.id} className={tile}>
                <p className="text-xs font-semibold uppercase text-primary">{plan.badge}</p>
                <h3 className="mt-3 text-xl font-semibold">{plan.name}</h3>
                <p className="mt-2 text-4xl font-bold tracking-tight">INR {plan.price}<span className="text-sm font-medium text-muted-foreground">/month</span></p>
                <ul className="mt-6 space-y-3 border-t pt-6 text-sm text-muted-foreground">
                  {plan.features.map((feature) => <li key={feature} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> {feature}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className={`${shell} py-20`}>
        <SectionHeading eyebrow="Answers" title="Frequently asked questions" />
        <div className="mt-10 grid gap-x-10 md:grid-cols-2">
          {faqs.map(([q, a]) => (
            <details key={q} className="group border-b py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                {q}
                <span aria-hidden="true" className="text-xl text-muted-foreground transition group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className={`${shell} pb-20`}>
        <div className="rounded-3xl bg-[#08110e] px-6 py-14 text-center text-white">
          <h2 className="text-3xl font-bold tracking-tight">Start your job search with a clear plan</h2>
          <p className="mx-auto mt-3 max-w-md text-white/65">Upload your resume and see where you stand.</p>
          <Link href="/register" className="mt-7 inline-block"><Button size="lg" className="h-12 rounded-xl bg-emerald-400 px-8 text-[#05150f] hover:bg-emerald-300 hover:opacity-100">Create free account</Button></Link>
        </div>
      </section>

      <footer className="border-t px-4 py-10 text-center text-sm text-muted-foreground">AI Job Copilot · Private beta · Job seeker first · No auto-apply without review</footer>
    </div>
  );
}
