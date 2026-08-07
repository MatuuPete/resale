import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/hooks/useAuth";
import { BudgetProvider } from "@/hooks/useBudget";
import { RequireAuth } from "@/components/RequireAuth";
import { AppShell } from "@/components/layout/AppShell";

import Landing from "@/pages/Landing";
import HowItWorks from "@/pages/HowItWorks";
import Pricing from "@/pages/Pricing";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import TruthTable from "@/pages/TruthTable";
import ItemDetail from "@/pages/ItemDetail";
import Deals from "@/pages/Deals";
import Candidates from "@/pages/Candidates";
import Items from "@/pages/Items";
import SrpManager from "@/pages/SrpManager";
import Import from "@/pages/Import";
import NotFound from "@/pages/NotFound";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 60_000 },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <BudgetProvider>
            <Routes>
            {/* public */}
            <Route path="/" element={<Landing />} />
            <Route path="/how-it-works" element={<HowItWorks />} />
            <Route path="/pricing" element={<Pricing />} />
            <Route path="/login" element={<Login mode="signin" />} />
            <Route path="/signup" element={<Login mode="signup" />} />

            {/* deep links from the marketing site land in the app */}
            <Route path="/truth-table" element={<Navigate to="/app/truth-table" replace />} />
            <Route path="/deals" element={<Navigate to="/app/deals" replace />} />

            {/* app */}
            <Route
              path="/app"
              element={<RequireAuth><AppShell /></RequireAuth>}
            >
              <Route index element={<Dashboard />} />
              <Route path="truth-table" element={<TruthTable />} />
              <Route path="items" element={<Items />} />
              <Route path="items/:slug" element={<ItemDetail />} />
              <Route path="deals" element={<Deals />} />
              <Route path="candidates" element={<Candidates />} />
              <Route path="srp" element={<SrpManager />} />
              <Route path="import" element={<Import />} />
            </Route>

            <Route path="*" element={<NotFound />} />
            </Routes>
          </BudgetProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
