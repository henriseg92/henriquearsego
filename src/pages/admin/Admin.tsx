import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { hasIgnoreChoice, setIgnoreMyVisits } from "@/lib/analytics";
import { ApiError } from "@/lib/painel-api";
import { getStats, login, logout } from "./api";
import Dashboard from "./Dashboard";
import Login from "./Login";

const Admin = () => {
  const client = useQueryClient();
  // A própria consulta inicial diz se há sessão: 401 leva ao login.
  const { error, isPending } = useQuery({
    queryKey: ["admin-stats", 7, "all", "all"],
    queryFn: () => getStats(7, "all", "all"),
    retry: (count, e) => !(e instanceof ApiError && e.status === 401) && count < 1,
  });

  useEffect(() => {
    document.title = "Acessos do site | Henrique Arsego";
  }, []);

  const enter = () => {
    // Quem administra não deve inflar os próprios números; dá para mudar no painel.
    if (!hasIgnoreChoice()) setIgnoreMyVisits(true);
    client.resetQueries({ queryKey: ["admin-stats"] });
  };
  const leave = async () => {
    await logout().catch(() => {});
    client.resetQueries({ queryKey: ["admin-stats"] });
  };

  if (isPending) return null;
  if (error instanceof ApiError && error.status === 401) return <Login title="Painel do site" username="admin" login={login} onSuccess={enter} />;
  return <Dashboard onLogout={leave} />;
};

export default Admin;
