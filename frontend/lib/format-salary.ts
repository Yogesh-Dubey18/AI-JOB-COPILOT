type SalaryLike = { salaryMin?: number | null; salaryMax?: number | null; currency?: string | null };

/**
 * Salary text in the job's own currency, or "" when the job does not disclose one.
 * Never assumes a currency: jobs come from boards that pay in INR, USD, EUR and more.
 */
export function formatSalary(job: SalaryLike | null | undefined): string {
  const min = Number(job?.salaryMin) > 0 ? Number(job?.salaryMin) : undefined;
  const max = Number(job?.salaryMax) > 0 ? Number(job?.salaryMax) : undefined;
  if (min === undefined && max === undefined) return "";
  const currency = (job?.currency || "").toUpperCase();
  const number = (value: number) => value.toLocaleString(currency === "INR" ? "en-IN" : "en-US");
  const range =
    min !== undefined && max !== undefined
      ? min === max ? number(min) : `${number(min)} – ${number(max)}`
      : min !== undefined ? `from ${number(min)}` : `up to ${number(max as number)}`;
  return currency ? `${currency} ${range}` : range;
}
