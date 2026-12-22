import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BulletReview } from "@/components/resume/BulletReview";
import { api } from "@/lib/api";

vi.mock("@/lib/api", () => ({ api: { post: vi.fn(), patch: vi.fn() } }));

describe("bullet rewrite questions", () => {
  it("asks for facts, shows the suggestion for review and saves only when told to", async () => {
    vi.mocked(api.post).mockResolvedValue({ suggestion: "Rebuilt the dashboard using React", usedAi: false });
    vi.mocked(api.patch).mockResolvedValue({});
    const text = "Responsible for the dashboard";
    const onSaved = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <BulletReview
          resumeId="r1"
          parsedData={{ experience: [{ bullets: [text] }] }}
          review={{ total: 1, clean: 0, items: [{ section: "experience", entryIndex: 0, bulletIndex: 0, entry: "Dev", text, issues: [{ code: "weak-opener", message: "Passive" }] }] }}
          onSaved={onSaved}
        />
      </QueryClientProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Help me rewrite this" }));
    expect(screen.getByRole("button", { name: "Write my bullet" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("What did you do?"), { target: { value: "Rebuilt the dashboard" } });
    fireEvent.click(screen.getByRole("button", { name: "Write my bullet" }));
    await waitFor(() => expect(screen.getByLabelText("Edit bullet")).toHaveValue("Rebuilt the dashboard using React"));
    expect(api.patch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });
});
