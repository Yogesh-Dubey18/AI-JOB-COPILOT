import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardJobFeed } from "@/components/jobs/JobFeed";
import { api } from "@/lib/api";

vi.mock("@/lib/api", () => ({ api: { get: vi.fn() } }));

function renderFeed() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><DashboardJobFeed /></QueryClientProvider>);
}

describe("daily job feed", () => {
  beforeEach(() => vi.mocked(api.get).mockReset());

  it("shows the real score, matched and missing skills", async () => {
    vi.mocked(api.get).mockResolvedValue([
      { id: "j1", title: "Frontend Dev", company: "Beta", location: "Remote", matchScore: 67, matchedSkills: ["React"], missingSkills: ["GraphQL"] }
    ]);
    renderFeed();
    expect(await screen.findByText("67% skills match")).toBeInTheDocument();
    expect(screen.getByText("Have: React")).toBeInTheDocument();
    expect(screen.getByText("Missing: GraphQL")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tailor resume" })).toHaveAttribute("href", "/jobs/j1/tailor-resume");
  });

  it("says 'Not rated' instead of inventing a score when there is no resume", async () => {
    vi.mocked(api.get).mockResolvedValue([{ id: "j2", title: "Backend Dev", company: "Gamma", matchScore: null, matchedSkills: [], missingSkills: [] }]);
    renderFeed();
    expect(await screen.findByText("Not rated")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Upload a resume" })).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Missing:/)).not.toBeInTheDocument();
  });

  it("does not offer the old route that built a resume from made-up data", async () => {
    vi.mocked(api.get).mockResolvedValue([{ id: "j3", title: "Dev", company: "Acme", matchScore: 50 }]);
    renderFeed();
    await screen.findByText("50% skills match");
    expect(screen.queryByText(/Export PDF/)).not.toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain("/tailor\"");
  });
});
