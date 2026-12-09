import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KanbanBoard } from "@/components/applications/kanban-board";

vi.mock("@/lib/api", () => ({ api: { patch: vi.fn(), get: vi.fn(), post: vi.fn() } }));

function renderBoard(applications: any[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><KanbanBoard applications={applications} /></QueryClientProvider>);
}

describe("application kanban board", () => {
  it("shows a real match score when the application has one", () => {
    renderBoard([{ _id: "a1", role: "Backend Dev", company: "Acme", status: "Saved", matchScore: 64 }]);
    expect(screen.getByText("64% Match")).toBeInTheDocument();
  });

  it("says 'Not rated' instead of inventing 85% when there is no score", () => {
    renderBoard([{ _id: "a2", role: "Backend Dev", company: "Acme", status: "Saved" }]);
    expect(screen.getByText("Not rated")).toBeInTheDocument();
    expect(screen.queryByText(/85% Match/)).not.toBeInTheDocument();
  });

  it("does not invent a role or company name", () => {
    renderBoard([{ _id: "a3", status: "Saved" }]);
    expect(screen.getByText("Untitled role")).toBeInTheDocument();
    expect(screen.getByText("Unknown company")).toBeInTheDocument();
    expect(screen.queryByText("Software Engineer")).not.toBeInTheDocument();
  });
});
