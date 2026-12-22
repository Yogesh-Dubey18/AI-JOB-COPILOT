import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KanbanBoard } from "@/components/applications/kanban-board";
import { api } from "@/lib/api";
import { followUpState, stageForStatus, toDateInputValue } from "@/lib/application-stages";

vi.mock("@/lib/api", () => ({ api: { patch: vi.fn(), get: vi.fn(), post: vi.fn() } }));

function renderBoard(applications: any[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><KanbanBoard applications={applications} /></QueryClientProvider>);
}
const column = (name: string) => screen.getByRole("region", { name: `${name} column` });

describe("stage mapping", () => {
  it("puts every real backend status in a sensible column and never loses unknown ones", () => {
    expect(stageForStatus("Saved")).toBe("saved");
    expect(stageForStatus("Resume Viewed")).toBe("applied");
    for (const s of ["Interview Scheduled", "HR Call", "Assignment", "Technical Round 2", "Managerial Round", "HR Round"]) expect(stageForStatus(s), s).toBe("interviewing");
    expect(stageForStatus("Offer")).toBe("offer");
    expect(stageForStatus("Selected")).toBe("offer");
    expect(stageForStatus("Rejected")).toBe("rejected");
    expect(stageForStatus("Withdrawn")).toBe("withdrawn");
    expect(stageForStatus("Discovered")).toBe("saved");
    expect(stageForStatus(undefined)).toBe("saved");
  });

  it("describes follow-ups from the date, not from a stale stored flag", () => {
    const now = new Date(2026, 11, 20, 15, 0, 0);
    expect(followUpState(new Date(2026, 11, 17, 9), "Applied", now)).toEqual({ kind: "overdue", label: "Follow-up overdue by 3 days" });
    expect(followUpState(new Date(2026, 11, 19, 9), "Applied", now).label).toBe("Follow-up was due yesterday");
    expect(followUpState(new Date(2026, 11, 20, 9), "Applied", now)).toEqual({ kind: "soon", label: "Follow up today" });
    expect(followUpState(new Date(2026, 11, 21, 9), "Applied", now).label).toBe("Follow up tomorrow");
    expect(followUpState(new Date(2026, 11, 30, 9), "Applied", now).kind).toBe("scheduled");
    expect(followUpState(new Date(2026, 11, 17, 9), "Rejected", now).kind).toBe("none");
    expect(followUpState(undefined, "Applied", now).kind).toBe("none");
  });

  it("shows the local calendar day in the date input", () => {
    expect(toDateInputValue(new Date(2026, 11, 20, 23, 30))).toBe("2026-12-20");
    expect(toDateInputValue("not a date")).toBe("");
  });
});

describe("application kanban board", () => {
  beforeEach(() => { vi.mocked(api.patch).mockReset().mockResolvedValue({}); });

  it("puts Offer, Rejected and Withdrawn applications in their own columns, not 'Discovered'", () => {
    renderBoard([
      { _id: "a1", role: "Dev A", company: "Acme", status: "Offer" },
      { _id: "a2", role: "Dev B", company: "Beta", status: "Rejected" },
      { _id: "a3", role: "Dev C", company: "Gamma", status: "Withdrawn" },
      { _id: "a4", role: "Dev D", company: "Delta", status: "Technical Round 2" },
    ]);
    expect(within(column("Offer")).getByText("Dev A")).toBeInTheDocument();
    expect(within(column("Rejected")).getByText("Dev B")).toBeInTheDocument();
    expect(within(column("Withdrawn")).getByText("Dev C")).toBeInTheDocument();
    expect(within(column("Interviewing")).getByText("Dev D")).toBeInTheDocument();
    // The card still shows the real, detailed status.
    expect(within(column("Interviewing")).getByText("Technical Round 2")).toBeInTheDocument();
  });

  it("links to the application itself, not to a job with the application's id", () => {
    renderBoard([{ _id: "app-9", role: "Dev", company: "Acme", status: "Applied" }]);
    expect(screen.getByRole("link", { name: "Dev" })).toHaveAttribute("href", "/applications/app-9");
  });

  it("does not invent a match score, role or company", () => {
    renderBoard([{ _id: "a5", status: "Saved" }]);
    expect(screen.getByText("Untitled role")).toBeInTheDocument();
    expect(screen.getByText("Unknown company")).toBeInTheDocument();
    expect(screen.queryByText(/% Match/)).not.toBeInTheDocument();
  });

  it("shows a real match score only when the application has one", () => {
    renderBoard([{ _id: "a6", role: "Dev", company: "Acme", status: "Saved", matchScore: 64 }]);
    expect(screen.getByText("64% Match")).toBeInTheDocument();
  });

  it("moves a card with the stage menu and sends a status the backend understands", async () => {
    renderBoard([{ _id: "a7", role: "Dev", company: "Acme", status: "Saved" }]);
    fireEvent.change(screen.getByLabelText("Move Dev to another stage"), { target: { value: "interviewing" } });
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith("/applications/a7/status", { status: "Interview Scheduled" }));
    expect(within(column("Interviewing")).getByText("Dev")).toBeInTheDocument();
  });

  it("puts the card back and shows an error when the move fails", async () => {
    vi.mocked(api.patch).mockRejectedValue(new Error("Invalid application status."));
    renderBoard([{ _id: "a8", role: "Dev", company: "Acme", status: "Applied" }]);
    fireEvent.change(screen.getByLabelText("Move Dev to another stage"), { target: { value: "offer" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid application status.");
    await waitFor(() => expect(within(column("Applied")).getByText("Dev")).toBeInTheDocument());
    expect(within(column("Offer")).queryByText("Dev")).not.toBeInTheDocument();
  });

  it("saves a follow-up date for the card", async () => {
    renderBoard([{ _id: "a9", role: "Dev", company: "Acme", status: "Applied" }]);
    fireEvent.change(screen.getByLabelText("Follow-up date for Dev"), { target: { value: "2027-01-05" } });
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    const [url, body] = vi.mocked(api.patch).mock.calls[0] as [string, any];
    expect(url).toBe("/applications/a9/follow-up");
    expect(new Date(body.nextFollowUpDate).getFullYear()).toBe(2027);
  });

  it("flags an overdue follow-up on the card", () => {
    renderBoard([{ _id: "a10", role: "Dev", company: "Acme", status: "Applied", nextFollowUpDate: new Date(Date.now() - 4 * 86400000).toISOString() }]);
    expect(screen.getByText(/Follow-up overdue by/)).toBeInTheDocument();
  });
});
