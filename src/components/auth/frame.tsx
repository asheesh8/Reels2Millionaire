/** The frame every sign-in step shares: same glass and serif as the Arkitech sign-in. */
export function AuthFrame({ title, lead, step, children }: { title: string; lead?: React.ReactNode; step?: string; children: React.ReactNode }) {
  return (
    <main className="stagger relative flex min-h-dvh flex-col items-center justify-center gap-8 px-5 py-12">
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="glass neon grid size-16 place-items-center rounded-2xl font-serif text-3xl text-accent">S</span>
        <div>
          <h1 className="glow-text font-serif text-[40px] leading-none tracking-tight">Faceless Studio</h1>
          <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.28em] text-text-muted">Owner sign-in</p>
        </div>
      </div>
      <div className="glass w-full max-w-sm rounded-2xl p-6 sm:p-7">
        {step ? <div className="mb-1 font-mono text-[11px] uppercase tracking-[0.12em] text-text-faint">{step}</div> : null}
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {lead ? <p className="mb-6 mt-1 text-sm text-text-muted">{lead}</p> : <div className="mb-6" />}
        {children}
      </div>
      <p className="text-xs text-text-faint">Private. One owner, password plus authenticator app.</p>
    </main>
  );
}
