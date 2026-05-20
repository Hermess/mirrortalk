import type { ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { History, LayoutDashboard, LogOut, Settings, UserCircle2 } from "lucide-react";
import { ProductLogo } from "@/components/brand/ProductLogo";
import { cn } from "@/lib/utils";
import { useSessionStore } from "@/store/session-store";

type AppFrameProps = {
  children: ReactNode;
};

export function AppFrame({ children }: AppFrameProps) {
  const navigate = useNavigate();
  const logout = useSessionStore((state) => state.logout);
  const email = useSessionStore((state) => state.email);

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };
  const navItems = [
    { to: "/workspace", label: "工作台", icon: LayoutDashboard },
    { to: "/conversations", label: "对话集锦", icon: History },
    { to: "/settings", label: "模型与热词", icon: Settings },
  ];

  return (
    <div className="relative min-h-screen overflow-hidden bg-paper text-ink">
      <div className="pointer-events-none absolute inset-0 opacity-[0.28] [background-image:linear-gradient(rgba(47,42,36,0.06)_1px,transparent_1px),linear-gradient(90deg,rgba(47,42,36,0.05)_1px,transparent_1px)] [background-size:88px_88px]" />
      <div className="relative mx-auto flex min-h-screen max-w-7xl flex-col px-4 pb-10 pt-4 sm:px-6 lg:px-8">
        <header className="mb-6 grid gap-3 rounded-[22px] border border-stone-300/80 bg-parchment/90 px-4 py-3 shadow-[0_18px_60px_rgba(70,49,31,0.08)] backdrop-blur-xl lg:grid-cols-[1fr_auto_1fr] lg:items-center">
          <ProductLogo markClassName="size-10 rounded-[14px]" />
          <nav aria-label="主导航" className="flex rounded-full border border-stone-300/80 bg-white/45 p-1">
            {navItems.map((item) => {
              const Icon = item.icon;

              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      "inline-flex flex-1 items-center justify-center gap-2 rounded-full px-3 py-2 text-sm font-medium transition sm:flex-none",
                      isActive
                        ? "bg-[#2f2a24] text-[#fffaf3] shadow-sm"
                        : "text-stone-600 hover:bg-white/80 hover:text-ink",
                    )
                  }
                >
                  <Icon className="size-4" />
                  {item.label}
                </NavLink>
              );
            })}
          </nav>
          <div className="flex items-center justify-between gap-3 lg:justify-end">
            <div className="flex min-w-0 items-center gap-2 rounded-full border border-stone-300/70 bg-white/45 px-3 py-2 text-sm text-stone-600">
              <UserCircle2 className="size-4 shrink-0" />
              <span className="truncate">{email ?? "已登录"}</span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="退出登录"
              className={cn(
                "inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-stone-300 bg-white/50 text-stone-500 transition",
                "hover:border-red-200 hover:bg-red-50 hover:text-red-700",
              )}
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </header>
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
