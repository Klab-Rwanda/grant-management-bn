import type { AuthUserContext } from '@grant-ledger/shared';
import AdminConsole from './admin-console';

const adminSections = [
  ['Overview', '#overview'],
  ['Workspaces', '#workspaces'],
  ['Users & access', '#access'],
  ['Audit & integrity', '#audit'],
  ['Portfolio analytics', '#analytics'],
  ['Integrations', '#integrations'],
] as const;

export default async function AdminDashboard({ user }: { user: AuthUserContext }) {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <a className="flex items-center gap-3 font-semibold tracking-tight" href="/">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-sm text-white">
              G
            </span>
            <span>Grant Ledger</span>
            <span className="hidden rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800 sm:inline">
              Platform
            </span>
          </a>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="max-w-56 truncate text-sm font-medium">{user.email}</p>
              <p className="text-xs text-slate-500">Ecosystem administrator</p>
            </div>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
              {user.role}
            </span>
            <form action="/api/auth/logout" method="post">
              <button
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                type="submit"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-10">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-violet-700">
              Platform administration
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Ecosystem governance</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              Provision startup and institution workspaces, govern access, verify audit trails, and
              review ecosystem-wide counts without accessing private tenant ledgers.
            </p>
          </div>
          <p className="rounded-lg border border-violet-100 bg-violet-50 px-3 py-2 text-xs font-medium text-violet-900">
            Metadata-only governance · Zero access to private ledgers
          </p>
        </div>

        <nav aria-label="Platform administration sections" className="mt-6 flex flex-wrap gap-2">
          {adminSections.map(([label, href]) => (
            <a
              key={href}
              href={href}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              {label}
            </a>
          ))}
        </nav>

        <div className="mt-8">
          <AdminConsole />
        </div>
      </div>
    </main>
  );
}
