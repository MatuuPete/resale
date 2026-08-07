import { Link } from "react-router-dom";
import { Logo } from "@/components/layout/Logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-white/5 py-14">
      <div className="container">
        <div className="flex flex-col gap-10 md:flex-row md:justify-between">
          <div className="max-w-sm">
            <Logo />
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              Brand-new SRP from Philippine retailers, side by side with what the same
              item actually resells for. So you know the margin before you buy, not after.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-10 text-sm sm:grid-cols-3">
            <div>
              <p className="mb-3 font-medium text-foreground">Product</p>
              <ul className="space-y-2 text-muted-foreground">
                <li><Link to="/truth-table" className="hover:text-foreground">Truth Table</Link></li>
                <li><Link to="/deals" className="hover:text-foreground">Live Deals</Link></li>
                <li><Link to="/app/candidates" className="hover:text-foreground">Candidates</Link></li>
              </ul>
            </div>
            <div>
              <p className="mb-3 font-medium text-foreground">Learn</p>
              <ul className="space-y-2 text-muted-foreground">
                <li><Link to="/how-it-works" className="hover:text-foreground">How it works</Link></li>
                <li><Link to="/pricing" className="hover:text-foreground">Pricing</Link></li>
              </ul>
            </div>
            <div>
              <p className="mb-3 font-medium text-foreground">Account</p>
              <ul className="space-y-2 text-muted-foreground">
                <li><Link to="/login" className="hover:text-foreground">Sign in</Link></li>
                <li><Link to="/signup" className="hover:text-foreground">Create account</Link></li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-white/5 pt-6 text-xs text-muted-foreground sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} ReSALE. Built for the Philippine resale market.</p>
          <p>Prices are estimates. Always verify before you buy.</p>
        </div>
      </div>
    </footer>
  );
}
