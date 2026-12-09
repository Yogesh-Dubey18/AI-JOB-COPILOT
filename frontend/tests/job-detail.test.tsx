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
    vi.mocked(api.post).mockResolvedValue({ matchScore: 0, missingSkills: [] });
  });

  it("shows no made-up score, skills or salary before matching", async () => {
    renderDetail();
    await waitFor(() => expect(screen.getByText("Salary: Not disclosed")).toBeInTheDocument());
    expect(screen.getByText("Not matched yet")).toBeInTheDocument();
    expect(screen.queryByText("88%")).not.toBeInTheDocument();
    expect(screen.queryByText("Missing skills")).not.toBeInTheDocument();
    expect(screen.getByText(/Scam risk 0 • Trust —/)).toBeInTheDocument();
  });

  it("shows a real score of zero after matching", async () => {
    renderDetail();
    fireEvent.click(screen.getByRole("button", { name: /Match/ }));
    await waitFor(() => expect(screen.getByText("0%")).toBeInTheDocument());
    expect(screen.getByText("None reported")).toBeInTheDocument();
  });
});
