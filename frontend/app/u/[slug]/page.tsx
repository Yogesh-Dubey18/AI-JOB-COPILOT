import type { Metadata } from "next";
import { fetchPublicPortfolio } from "@/lib/server-api";
import { PublicPortfolioClient } from "./public-portfolio-client";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://ai-job-copilot-frontend.vercel.app";

type PublicPortfolioPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: PublicPortfolioPageProps): Promise<Metadata> {
  const { slug } = await params;
  try {
    const data = await fetchPublicPortfolio(slug);
    if (!data) {
      return defaultMetadata(slug);
    }

    const title = String(data?.title || data?.displayName || data?.hero || "Career Portfolio");
    const headline = String(data?.headline || data?.bio || "Professional career portfolio built with AI Job Copilot.");
    const canonicalUrl = `${SITE_URL}/u/${slug}`;

    return {
      title: `${title} | AI Job Copilot`,
      description: headline.slice(0, 160),
      alternates: { canonical: canonicalUrl },
      openGraph: {
        type: "profile",
        title: `${title} | AI Job Copilot`,
        description: headline.slice(0, 160),
        url: canonicalUrl,
        siteName: "AI Job Copilot"
      },
      twitter: {
        card: "summary",
        title: `${title} | AI Job Copilot`,
        description: headline.slice(0, 160)
      }
    };
  } catch {
    return defaultMetadata(slug);
  }
}

function defaultMetadata(slug: string): Metadata {
  const canonicalUrl = `${SITE_URL}/u/${slug}`;
  return {
    title: "Career Portfolio | AI Job Copilot",
    description: "A recruiter-safe public portfolio. Private or unpublished portfolios are not exposed.",
    alternates: { canonical: canonicalUrl },
    openGraph: {
      type: "profile",
      title: "Career Portfolio | AI Job Copilot",
      description: "A recruiter-safe public portfolio. Private or unpublished portfolios are not exposed.",
      url: canonicalUrl,
      siteName: "AI Job Copilot"
    },
    twitter: {
      card: "summary",
      title: "Career Portfolio | AI Job Copilot",
      description: "A recruiter-safe public portfolio. Private or unpublished portfolios are not exposed."
    }
  };
}

export default async function PublicPortfolioPage({ params }: PublicPortfolioPageProps) {
  const { slug } = await params;
  return <PublicPortfolioClient slug={slug} />;
}
