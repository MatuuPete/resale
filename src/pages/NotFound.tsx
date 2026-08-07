import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/layout/Logo";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
      <Logo className="text-2xl" />
      <p className="font-display text-6xl font-semibold tracking-tight">404</p>
      <p className="max-w-sm text-muted-foreground">
        Nothing at this address. It may have been renamed, or never existed.
      </p>
      <Button asChild><Link to="/">Back home</Link></Button>
    </div>
  );
}
