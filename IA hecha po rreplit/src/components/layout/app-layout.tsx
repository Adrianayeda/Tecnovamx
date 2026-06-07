import { Link, useLocation } from "wouter";
import { ScanFace, Users, UserPlus, Settings, Activity } from "lucide-react";
import { useFaceApi } from "@/lib/face-api-context";
import { useGetPeopleStats } from "@workspace/api-client-react";

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { isLoaded, error } = useFaceApi();
  const { data: stats } = useGetPeopleStats({ query: { queryKey: ['/api/people/stats'] } });

  return (
    <div className="flex h-screen w-full bg-background text-foreground overflow-hidden">
      {/* Sidebar */}
      <aside className="w-64 border-r border-border bg-sidebar flex flex-col shrink-0 z-10">
        <div className="p-6 border-b border-border flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-primary/20 flex items-center justify-center text-primary">
            <ScanFace className="w-5 h-5" />
          </div>
          <span className="font-mono font-bold tracking-tight uppercase text-lg text-primary">BIO:SYS</span>
        </div>

        <div className="px-4 py-4 space-y-1 flex-1">
          <NavItem href="/" icon={<Activity />} label="Live Feed" active={location === "/"} />
          <NavItem href="/people" icon={<Users />} label="Directory" active={location === "/people"} />
          <NavItem href="/register" icon={<UserPlus />} label="Register" active={location === "/register"} />
        </div>

        {/* Status Area */}
        <div className="p-4 border-t border-border bg-sidebar-accent/50 space-y-4">
          <div>
            <div className="text-xs font-mono text-muted-foreground uppercase mb-2 flex items-center justify-between">
              <span>System Status</span>
              <span className={`w-2 h-2 rounded-full ${isLoaded ? 'bg-primary shadow-[0_0_8px_var(--primary)]' : error ? 'bg-destructive' : 'bg-muted animate-pulse'}`} />
            </div>
            <div className="text-sm font-medium">
              {error ? (
                <span className="text-destructive">{error}</span>
              ) : isLoaded ? (
                <span className="text-primary">Models Loaded</span>
              ) : (
                <span className="text-muted-foreground">Initializing Core...</span>
              )}
            </div>
          </div>
          
          <div className="space-y-2">
             <div className="text-xs font-mono text-muted-foreground uppercase">DB Stats</div>
             <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="bg-background p-2 rounded border border-border">
                  <div className="text-muted-foreground text-xs">Total</div>
                  <div className="font-mono text-primary">{stats?.total ?? 0}</div>
                </div>
                <div className="bg-background p-2 rounded border border-border">
                  <div className="text-muted-foreground text-xs">Recent</div>
                  <div className="font-mono text-primary">{stats?.recentlyAdded ?? 0}</div>
                </div>
             </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col relative overflow-hidden bg-background grid-bg">
        {children}
      </main>
    </div>
  );
}

function NavItem({ href, icon, label, active }: { href: string, icon: React.ReactNode, label: string, active: boolean }) {
  return (
    <Link href={href} className={`flex items-center gap-3 px-3 py-2 rounded-md transition-colors ${active ? "bg-primary/10 text-primary border border-primary/20" : "text-muted-foreground hover:text-foreground hover:bg-sidebar-accent"}`}>
      <span className="w-4 h-4">{icon}</span>
      <span className="font-medium text-sm">{label}</span>
    </Link>
  );
}
