/**
 * Credit and link-back required by the job providers' terms. Every board a vacancy was seen on is listed,
 * including ones merged into this job. Adzuna additionally requires a linked "Adzuna" label of at least 116x23px.
 */
type Listing = { source?: string; applyUrl?: string };

export function listJobSources(job: { source?: string; applyUrl?: string; alternateSources?: Listing[] }): Listing[] {
  const seen = new Set<string>();
  return [{ source: job.source, applyUrl: job.applyUrl }, ...(job.alternateSources || [])].filter((item) => {
    const key = (item.source || "").toLowerCase();
    if (!/adzuna|remotive|arbeitnow|jobicy/.test(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const safeHref = (url?: string) => (url && /^https?:\/\//i.test(url) ? url : undefined);

export function SourceAttribution({ job }: { job: { source?: string; applyUrl?: string; alternateSources?: Listing[] } }) {
  const listings = listJobSources(job);
  if (listings.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>Listed on:</span>
      {listings.map((item) => {
        const name = (item.source || "").replace(/ Jobs$/i, "");
        if (/adzuna/i.test(name)) {
          return (
            <a key={name} href="https://www.adzuna.in" target="_blank" rel="noopener" className="inline-flex h-[23px] min-w-[116px] items-center justify-center rounded border px-2 text-sm font-semibold underline">
              Adzuna
            </a>
          );
        }
        // No rel="nofollow": some providers require a followed link back.
        return safeHref(item.applyUrl) ? (
          <a key={name} href={safeHref(item.applyUrl)} target="_blank" rel="noopener" className="font-medium underline">
            {name}
          </a>
        ) : (
          <span key={name} className="font-medium">{name}</span>
        );
      })}
    </div>
  );
}
