import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { JobDetailClient } from "@/components/jobs/job-detail-client";
import { api } from "@/lib/api";
import { formatSalary } from "@/lib/format-salary";

vi.mock("@/lib/api", () => ({ api: { get: vi.fn(), post: vi.fn() } }));
vi.mock("@/components/layout/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

function renderDetail() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><JobDetailClient jobId="j1" /></QueryClientProvider>);
}

describe("formatSalary", () => {
  it("uses the job's own currency and never invents one", () => {
    expect(formatSalary({ salaryMin: 60000, salaryMax: 80000, currency: "USD" })).toBe("USD 60,000 – 80,000");
    expect(formatSalary({ salaryMin: 1200000, salaryMax: 1800000, currency: "INR" })).toBe("INR 12,00,000 – 18,00,000");
    expect(formatSalary({ salaryMin: 5000, currency: "EUR" })).toBe("EUR from 5,000");
    expect(formatSalary({ salaryMax: 5000 })).toBe("up to 5,000");
    expect(formatSalary({ currency: "USD" })).toBe("");
    expect(formatSalary(undefined)).toBe("");
  });
});

describe("job detail shows only real data", () => {
  beforeEach(() => {
    vi.mocked(api.get).mockResolvedValue({ title: "Developer", company: "Acme", location: "Remote", jobType: "Full-time", skillsRequired: [], scamRiskScore: 0 });
    vi.mocked(api.post).mockResolvedValue({ matchScore: 0, missingSkills: [], matchedSkills: ["React"] });
  });

  it("shows no made-up score, skills or salary before matching", async () => {
    renderDetail();
    await waitFor(() => expect(screen.getByText("Salary: Not disclosed")).toBeInTheDocument());
    expect(screen.getByText("Not matched yet")).toBeInTheDocument();
    expect(screen.queryByText("88%")).not.toBeInTheDocument();
    expect(screen.queryByText("Missing skills")).not.toBeInTheDocument();
    expect(screen.getByText(/Scam risk 0 • Source trust —/)).toBeInTheDocument();
  });

  it("says there is not enough information when the posting cannot be scored", async () => {
    vi.mocked(api.post).mockResolvedValue({ matchScore: null, missingSkills: [], matchedSkills: [], recommendationReason: "This posting does not list skills we can compare." });
    renderDetail();
    fireEvent.click(screen.getByRole("button", { name: /Match/ }));
    await waitFor(() => expect(screen.getByText("Not enough information to score")).toBeInTheDocument());
    expect(screen.queryByText("Not matched yet")).not.toBeInTheDocument();
    expect(screen.queryByText(/%$/)).not.toBeInTheDocument();
    expect(screen.getByText(/does not list skills/)).toBeInTheDocument();
  });

  it("keeps paragraph breaks in the job description", async () => {
    vi.mocked(api.get).mockResolvedValue({ title: "Developer", company: "Acme", description: "First part" + String.fromCharCode(10) + "Second part", skillsRequired: [] });
    renderDetail();
    const description = await screen.findByText(/First part/);
    expect(description.className).toContain("whitespace-pre-line");
  });

  it("shows a real score of zero after matching", async () => {
    renderDetail();
    fireEvent.click(screen.getByRole("button", { name: /Match/ }));
    await waitFor(() => expect(screen.getByText("0%")).toBeInTheDocument());
    expect(screen.getByText("None reported")).toBeInTheDocument();
    expect(screen.getByText("Skills you already have")).toBeInTheDocument();
    expect(screen.getByText("React")).toBeInTheDocument();
  });
});

describe("save button", () => {
  const job = { title: "Developer", company: "Acme", location: "Remote", jobType: "Full-time", skillsRequired: [], scamRiskScore: 0 };
  function mockApps(list: any[]) {
    vi.mocked(api.get).mockImplementation(async (path: string) => (path === "/applications" ? list : job) as any);
  }

  beforeEach(() => {
    vi.mocked(api.post).mockReset().mockResolvedValue({});
    (api as any).delete = vi.fn().mockResolvedValue({});
  });

  it("saves the job when it is not tracked yet", async () => {
    mockApps([]);
    renderDetail();
    const button = await screen.findByRole("button", { name: "Save this job" });
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/applications", { jobId: "j1", company: "Acme", role: "Developer", status: "Saved" }));
  });

  it("removes the job from saved when clicked again", async () => {
    mockApps([{ _id: "a1", jobId: "j1", status: "Saved" }]);
    renderDetail();
    const button = await screen.findByRole("button", { name: "Remove this job from saved" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(button);
    await waitFor(() => expect((api as any).delete).toHaveBeenCalledWith("/applications/a1"));
  });

  it("does not let you un-save a job you already applied to", async () => {
    mockApps([{ _id: "a1", jobId: "j1", status: "Applied" }]);
    renderDetail();
    expect(await screen.findByRole("button", { name: "Applied" })).toBeDisabled();
  });
});
