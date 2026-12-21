import { lazy, Suspense, useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { startAnalytics } from "@/lib/analytics";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import PoliticaPrivacidade from "./pages/PoliticaPrivacidade";
import Blog from "./pages/Blog";
import Ecommerce from "./pages/Ecommerce";
import BlogPost from "./pages/BlogPost";

// Fora do pacote principal: quem visita o site não baixa o painel.
const Admin = lazy(() => import("./pages/admin/Admin"));
const Pittol = lazy(() => import("./pages/pittol/Pittol"));

const queryClient = new QueryClient();

/** Mede cada página visitada, inclusive ao navegar sem recarregar. */
const Analytics = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!/^\/(admin|dashboard)(\/|$)/i.test(pathname)) return startAnalytics(pathname);
  }, [pathname]);
  return null;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Analytics />
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/politica-de-privacidade" element={<PoliticaPrivacidade />} />
          <Route path="/ecommerce" element={<Ecommerce />} />
          <Route path="/blog" element={<Blog />} />
          <Route path="/blog/:slug" element={<BlogPost />} />
          <Route
            path="/admin"
            element={
              <Suspense fallback={null}>
                <Admin />
              </Suspense>
            }
          />
          <Route
            path="/dashboard/pittol"
            element={
              <Suspense fallback={null}>
                <Pittol />
              </Suspense>
            }
          />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
