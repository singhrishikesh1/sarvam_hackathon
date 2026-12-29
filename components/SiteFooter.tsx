function buildLabel(): string {
  const stamp = process.env.NEXT_PUBLIC_BUILD_STAMP;
  if (!stamp) return "dev";
  const date = new Date(stamp);
  if (Number.isNaN(date.getTime())) return stamp;
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

export function SiteFooter() {
  return (
    <footer className="mx-auto w-full max-w-3xl px-5 pb-8 pt-12 text-center text-xs text-muted">
      Aangan · build {buildLabel()}
    </footer>
  );
}

