import { beforeEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.fn((url: string) => { throw new Error("NEXT_REDIRECT:" + url); });
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirectMock(url) }));
const fetchPublicPortfolio = vi.fn(async (_slug: string) => null);
vi.mock("@/lib/server-api", () => ({ fetchPublicPortfolio: (slug: string) => fetchPublicPortfolio(slug) }));

import ApplicationKitJobPage from "@/app/application-kit/[jobId]/page";
import JobDetailPage from "@/app/jobs/[jobId]/page";
import PublicPortfolioPage, { generateMetadata } from "@/app/u/[slug]/page";
import { generateMetadata as layoutMetadata } from "@/app/u/[slug]/metadata";

// Next 16 hands server pages their route params as a Promise. Reading `params.jobId` directly gives
// `undefined` (the page then asked the API for /jobs/undefined), so these tests pass a real Promise.
describe("dynamic route params are awaited (Next 16)", () => {
  beforeEach(() => { redirectMock.mockClear(); fetchPublicPortfolio.mockClear(); });

  it("job detail gets the real job id", async () => {
    const element: any = await JobDetailPage({ params: Promise.resolve({ jobId: "abc123" }) });
    expect(element.props.jobId).toBe("abc123");
  });

  it("public portfolio gets the real slug", async () => {
    const element: any = await PublicPortfolioPage({ params: Promise.resolve({ slug: "jane-doe" }) });
    expect(element.props.slug).toBe("jane-doe");
  });

  it("portfolio metadata looks up the real slug, not 'undefined'", async () => {
    await generateMetadata({ params: Promise.resolve({ slug: "jane-doe" }) });
    await layoutMetadata({ params: Promise.resolve({ slug: "jane-doe" }) });
    expect(fetchPublicPortfolio).toHaveBeenCalledTimes(2);
    expect(fetchPublicPortfolio).toHaveBeenNthCalledWith(1, "jane-doe");
    expect(fetchPublicPortfolio).toHaveBeenNthCalledWith(2, "jane-doe");
  });

  it("application-kit redirect carries the real job id", async () => {
    await expect(ApplicationKitJobPage({ params: Promise.resolve({ jobId: "xyz 9" }) })).rejects.toThrow("NEXT_REDIRECT:/apply-assistant?jobId=xyz%209");
  });
});
