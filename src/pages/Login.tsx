import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/layout/Logo";
import { useAuth } from "@/hooks/useAuth";
import { isSupabaseConfigured } from "@/lib/supabase";

export default function Login({ mode = "signin" }: { mode?: "signin" | "signup" }) {
  const { session, signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session) {
    const to = (location.state as { from?: string } | null)?.from ?? "/app";
    return <Navigate to={to} replace />;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === "signup") {
        await signUp(email, password, name || email.split("@")[0]);
        setNotice("Account created. Check your inbox if email confirmation is switched on, then sign in.");
      } else {
        await signIn(email, password);
        navigate("/app", { replace: true });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-5 py-16">
      <div className="pointer-events-none absolute left-1/2 top-0 h-[420px] w-[620px] -translate-x-1/2 rounded-full bg-lime/5 blur-[130px]" />

      <div className="relative w-full max-w-sm">
        <Link to="/" className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>

        <Logo className="text-2xl" />
        <h1 className="mt-6 font-display text-2xl font-semibold tracking-tight">
          {mode === "signup" ? "Create your account" : "Welcome back"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {mode === "signup"
            ? "Your watchlist, SRP captures and candidates, all in one place."
            : "Sign in to pick up where you left off."}
        </p>

        {!isSupabaseConfigured && (
          <div className="mt-6 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-4 text-sm text-muted-foreground">
            Supabase isn't configured yet. Copy <code className="text-foreground">.env.example</code> to{" "}
            <code className="text-foreground">.env</code> and fill in your project URL and anon key.
          </div>
        )}

        <form onSubmit={submit} className="mt-8 space-y-4">
          {mode === "signup" && (
            <div>
              <Label htmlFor="name">Name</Label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Matt" className="mt-1.5" />
            </div>
          )}
          <div>
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
                   placeholder="you@example.com" className="mt-1.5" autoComplete="email" />
          </div>
          <div>
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" required minLength={6} value={password}
                   onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="mt-1.5"
                   autoComplete={mode === "signup" ? "new-password" : "current-password"} />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
          {notice && <p className="text-sm text-lime">{notice}</p>}

          <Button type="submit" className="w-full" disabled={busy || !isSupabaseConfigured}>
            {busy ? "Working…" : mode === "signup" ? "Create account" : "Sign in"}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          {mode === "signup" ? (
            <>Already have one? <Link to="/login" className="text-lime hover:underline">Sign in</Link></>
          ) : (
            <>New here? <Link to="/signup" className="text-lime hover:underline">Create an account</Link></>
          )}
        </p>
      </div>
    </div>
  );
}
