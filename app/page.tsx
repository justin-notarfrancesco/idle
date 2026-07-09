// Server time must be computed per-request, never at build time.
export const dynamic = "force-dynamic";

export default function Home() {
  const now = new Date();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 font-sans">
      <h1 className="text-4xl font-semibold tracking-tight">
        Idle — coming soon
      </h1>
      <p className="text-muted-foreground" data-testid="server-time">
        Server time: {now.toISOString()}
      </p>
    </main>
  );
}
